import crypto from 'crypto'
import { Request } from 'express'
import {
  Order,
  IOrder,
  IShiprocketTrackingScan,
  OrderStatus,
  ShiprocketShipmentStatus,
} from '../models/Order'
import {
  getShiprocketTrackingCronSecret,
  getShiprocketTrackingPollIntervalMs,
  isShiprocketTrackingPollingEnabled,
  sanitizeCredential,
} from '../config/shiprocketConfig'
import { ShiprocketApiOptions, trackShipmentByAwb } from './shiprocketShipmentService'

/**
 * Status hierarchy order to detect and prevent out-of-order regression.
 * Higher number indicates a later phase in the shipment lifecycle.
 */
export const STATUS_PRECEDENCE: Record<string, number> = {
  pending: 1,
  created: 2,
  awb_assigned: 3,
  label_generated: 4,
  pickup_scheduled: 5,
  pickup_completed: 6,
  in_transit: 7,
  shipped: 7,
  out_for_delivery: 8,
  rto_initiated: 9,
  rto_delivered: 10,
  delivered: 10,
  cancelled: 10,
}

export interface ShiprocketTrackingUpdatePayload {
  awbCode?: string
  srStatus?: string
  statusCode?: number
  currentLocation?: string
  courierName?: string
  scans?: Array<IShiprocketTrackingScan | Record<string, any>>
  source?: string
}

export interface AppliedTrackingUpdateResult {
  updated: boolean
  statusChanged: boolean
  newScansAdded: number
  kalaStatus: OrderStatus
  shipmentStatus: ShiprocketShipmentStatus
}

export interface OrderTrackingSyncResult {
  success: boolean
  orderId: string
  awbCode?: string
  updated: boolean
  statusChanged: boolean
  kalaStatus?: OrderStatus
  shipmentStatus?: ShiprocketShipmentStatus
  currentTrackingStatus?: string
  newScansAdded: number
  rateLimited?: boolean
  message: string
}

export interface TrackingPollOptions extends ShiprocketApiOptions {
  batchLimit?: number
  minSyncIntervalMs?: number
  delayBetweenRequestsMs?: number
  force?: boolean
  source?: string
}

export interface TrackingPollBatchResult {
  success: boolean
  skipped: boolean
  reason?: string
  eligibleCount: number
  scanned: number
  updated: number
  failed: number
  rateLimited: boolean
  results: OrderTrackingSyncResult[]
}

const DEFAULT_BATCH_LIMIT = 25
const DEFAULT_MIN_SYNC_INTERVAL_MS = 15 * 60 * 1000 // 15 minutes per order
const DEFAULT_REQUEST_DELAY_MS = 250

let inFlightPoll: Promise<TrackingPollBatchResult> | null = null
let activeSchedulerTimer: ReturnType<typeof setInterval> | null = null

/**
 * Maps Shiprocket status strings and status codes to internal KALA OrderStatus.
 */
export function mapShiprocketStatusToKalaStatus(
  srStatus?: string,
  statusCode?: number
): { kalaStatus?: OrderStatus; shipmentStatus: ShiprocketShipmentStatus } {
  const norm = (srStatus || '').trim().toUpperCase()

  // 1. RTO / Undelivered (check before generic DELIVERED match)
  if (statusCode === 10 || norm.includes('RTO DELIVERED')) {
    return { shipmentStatus: 'rto_delivered' }
  }
  if (statusCode === 9 || norm.includes('RTO INITIATED')) {
    return { shipmentStatus: 'rto_initiated' }
  }

  // 2. Delivered
  if (statusCode === 7 || (norm.includes('DELIVERED') && !norm.includes('RTO'))) {
    return { kalaStatus: 'delivered', shipmentStatus: 'delivered' }
  }

  // 3. Out For Delivery
  if (statusCode === 17 || statusCode === 19 || norm.includes('OUT FOR DELIVERY')) {
    return { kalaStatus: 'out_for_delivery', shipmentStatus: 'out_for_delivery' }
  }

  // 4. Canceled
  if (statusCode === 8 || norm.includes('CANCELED') || norm.includes('CANCELLED')) {
    return { kalaStatus: 'cancelled', shipmentStatus: 'cancelled' }
  }

  // 5. In Transit / Picked Up / Shipped
  if (
    statusCode === 6 ||
    statusCode === 18 ||
    statusCode === 42 ||
    norm.includes('IN TRANSIT') ||
    norm.includes('PICKED UP') ||
    norm.includes('SHIPPED') ||
    norm.includes('REACHED AT DESTINATION')
  ) {
    return { kalaStatus: 'shipped', shipmentStatus: 'in_transit' }
  }

  // 6. Pickup Scheduled / Manifest Generated
  if (
    statusCode === 5 ||
    norm.includes('PICKUP GENERATED') ||
    norm.includes('PICKUP SCHEDULED') ||
    norm.includes('MANIFEST GENERATED')
  ) {
    return { shipmentStatus: 'pickup_scheduled' }
  }

  // 7. New / AWB assigned without movement yet
  if (norm === 'NEW') {
    return { shipmentStatus: 'created' }
  }

  return { shipmentStatus: 'in_transit' }
}

/**
 * Applies a Shiprocket tracking update (from either API polling or webhook)
 * to a KALA Order document idempotently with out-of-order regression protection.
 */
export function applyShiprocketTrackingUpdate(
  order: IOrder,
  update: ShiprocketTrackingUpdatePayload
): AppliedTrackingUpdateResult {
  const prevKalaStatus = order.status
  const prevShipmentStatus = order.shiprocketOrder?.status
  const prevTrackingLabel = order.shiprocketOrder?.currentTrackingStatus

  const { kalaStatus, shipmentStatus } = mapShiprocketStatusToKalaStatus(
    update.srStatus,
    update.statusCode
  )

  const currentPrecedence = STATUS_PRECEDENCE[order.status] || 0
  const targetPrecedence = kalaStatus ? STATUS_PRECEDENCE[kalaStatus] || 0 : 0

  // Progress KALA status forward only; never regress a delivered or cancelled order
  const shouldUpdateKalaStatus = Boolean(
    kalaStatus &&
      targetPrecedence >= currentPrecedence &&
      order.status !== 'delivered' &&
      order.status !== 'cancelled'
  )

  if (shouldUpdateKalaStatus && kalaStatus) {
    order.status = kalaStatus
  }

  const now = new Date()
  if (!order.shiprocketOrder) {
    order.shiprocketOrder = {
      status: shipmentStatus,
      createdAt: now,
      updatedAt: now,
    }
  } else {
    order.shiprocketOrder.status = shipmentStatus
    order.shiprocketOrder.updatedAt = now
  }

  if (update.srStatus !== undefined) {
    order.shiprocketOrder.currentTrackingStatus = update.srStatus
  }
  order.shiprocketOrder.lastTrackingSyncAt = now
  order.shiprocketOrder.lastError = undefined

  if (update.courierName && typeof update.courierName === 'string' && update.courierName.trim()) {
    order.shiprocketOrder.courierName = update.courierName.trim()
  }

  const cleanAwb = update.awbCode ? String(update.awbCode).trim() : ''
  if (cleanAwb && !order.shiprocketOrder.awbCode) {
    order.shiprocketOrder.awbCode = cleanAwb
  }
  const effectiveAwb = cleanAwb || order.shiprocketOrder.awbCode || ''
  if (effectiveAwb && !order.shiprocketOrder.trackingUrl) {
    order.shiprocketOrder.trackingUrl = `https://shiprocket.co/tracking/${effectiveAwb}`
  }

  // Append scans idempotently (deduplicated by date|activity|location)
  let newScansAdded = 0
  if (Array.isArray(update.scans) && update.scans.length > 0) {
    const existingScans = order.shiprocketOrder.trackingScans || []
    const existingScanKeys = new Set(
      existingScans.map((s) => `${s.date}|${s.activity}|${s.location}`)
    )

    for (const s of update.scans as any[]) {
      const date = s.date || now.toISOString()
      const activity = s.activity || ''
      const location = s.location || ''
      const key = `${s.date || ''}|${activity}|${location}`
      if (!existingScanKeys.has(key)) {
        existingScans.push({
          date,
          status: s.status || '',
          activity,
          location,
          srStatus: s.srStatus || s['sr-status'] || '',
        })
        existingScanKeys.add(key)
        newScansAdded++
      }
    }
    order.shiprocketOrder.trackingScans = existingScans
  }

  // Synchronize root tracking summary
  if (effectiveAwb && (!order.tracking || !order.tracking.trackingNumber)) {
    if (!order.tracking) order.tracking = {}
    order.tracking.trackingNumber = effectiveAwb
    order.tracking.updatedAt = now
  }
  if (order.shiprocketOrder.courierName && order.tracking && !order.tracking.carrier) {
    order.tracking.carrier = order.shiprocketOrder.courierName
  }

  const statusChanged =
    prevKalaStatus !== order.status ||
    prevShipmentStatus !== order.shiprocketOrder.status ||
    (Boolean(update.srStatus) && prevTrackingLabel !== update.srStatus)

  // Append status history when status/label changed OR when triggered by webhook event
  const isWebhook = (update.source || '').toLowerCase().includes('webhook')
  if (statusChanged || isWebhook) {
    if (!order.statusHistory) {
      order.statusHistory = []
    }
    order.statusHistory.push({
      status: order.status,
      changedAt: now,
      changedBy: update.source || 'Shiprocket Tracking Sync',
      note: `Tracking status: ${update.srStatus || shipmentStatus}${update.currentLocation ? ` at ${update.currentLocation}` : ''} (AWB: ${effectiveAwb || 'N/A'})`,
    })
  }

  return {
    updated: statusChanged || newScansAdded > 0,
    statusChanged,
    newScansAdded,
    kalaStatus: order.status,
    shipmentStatus: order.shiprocketOrder.status,
  }
}

/**
 * Fetches live Shiprocket tracking for a single order via AWB and persists updates idempotently.
 * Preserves existing state cleanly if Shiprocket API returns an error or rate limit (retries next cycle).
 */
export async function syncOrderTrackingById(
  orderOrId: string | IOrder,
  options: ShiprocketApiOptions & { source?: string } = {}
): Promise<OrderTrackingSyncResult> {
  const order =
    typeof orderOrId === 'string'
      ? await Order.findOne({ orderId: orderOrId.trim() })
      : orderOrId

  if (!order) {
    return {
      success: false,
      orderId: typeof orderOrId === 'string' ? orderOrId.trim() : '',
      updated: false,
      statusChanged: false,
      newScansAdded: 0,
      message: 'Order not found.',
    }
  }

  const awb = (order.shiprocketOrder?.awbCode || order.tracking?.trackingNumber || '').trim()
  if (!awb) {
    return {
      success: false,
      orderId: order.orderId,
      updated: false,
      statusChanged: false,
      newScansAdded: 0,
      message: 'No AWB assigned to this order yet.',
    }
  }

  const trackResult = await trackShipmentByAwb(awb, options)
  if (!trackResult.success) {
    // Record failure notice safely without advancing lastTrackingSyncAt so order stays eligible for retry
    if (order.shiprocketOrder) {
      order.shiprocketOrder.lastError = trackResult.message
      order.shiprocketOrder.updatedAt = new Date()
      await order.save()
    }
    return {
      success: false,
      orderId: order.orderId,
      awbCode: awb,
      updated: false,
      statusChanged: false,
      newScansAdded: 0,
      rateLimited: trackResult.rateLimited,
      message: trackResult.message,
    }
  }

  const applied = applyShiprocketTrackingUpdate(order, {
    awbCode: awb,
    srStatus: trackResult.currentStatus,
    statusCode: trackResult.currentStatusId,
    currentLocation: trackResult.currentLocation,
    courierName: trackResult.courierName,
    scans: trackResult.scans,
    source: options.source || 'Shiprocket Tracking Poll',
  })

  await order.save()

  return {
    success: true,
    orderId: order.orderId,
    awbCode: awb,
    updated: applied.updated,
    statusChanged: applied.statusChanged,
    kalaStatus: applied.kalaStatus,
    shipmentStatus: applied.shipmentStatus,
    currentTrackingStatus: trackResult.currentStatus,
    newScansAdded: applied.newScansAdded,
    message: trackResult.message,
  }
}

async function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Finds orders that have an active AWB, are not in a terminal status,
 * and have not been synced within minSyncIntervalMs.
 */
export async function findOrdersEligibleForTrackingSync(options: {
  batchLimit?: number
  minSyncIntervalMs?: number
  force?: boolean
} = {}): Promise<IOrder[]> {
  const batchLimit = Math.max(1, Math.min(options.batchLimit ?? DEFAULT_BATCH_LIMIT, 100))
  const minSyncIntervalMs = options.minSyncIntervalMs ?? DEFAULT_MIN_SYNC_INTERVAL_MS
  const cutoffDate = new Date(Date.now() - minSyncIntervalMs)

  const filter: Record<string, any> = {
    status: { $nin: ['delivered', 'cancelled'] },
    $and: [
      {
        $or: [
          { 'shiprocketOrder.status': { $exists: false } },
          { 'shiprocketOrder.status': { $nin: ['delivered', 'rto_delivered', 'cancelled'] } },
        ],
      },
      {
        $or: [
          { 'shiprocketOrder.awbCode': { $exists: true, $nin: ['', null] } },
          { 'tracking.trackingNumber': { $exists: true, $nin: ['', null] } },
        ],
      },
    ],
  }

  if (!options.force && minSyncIntervalMs > 0) {
    filter.$and.push({
      $or: [
        { 'shiprocketOrder.lastTrackingSyncAt': { $exists: false } },
        { 'shiprocketOrder.lastTrackingSyncAt': null },
        { 'shiprocketOrder.lastTrackingSyncAt': { $lt: cutoffDate } },
      ],
    })
  }

  const queryOrList: any = Order.find(filter)
  if (queryOrList && typeof queryOrList.sort === 'function') {
    const sorted = queryOrList.sort({ 'shiprocketOrder.lastTrackingSyncAt': 1, updatedAt: 1 })
    if (sorted && typeof sorted.limit === 'function') {
      return sorted.limit(batchLimit)
    }
    return sorted
  }

  const rows: IOrder[] = await Promise.resolve(queryOrList)
  return Array.isArray(rows) ? rows.slice(0, batchLimit) : []
}

/**
 * Polls Shiprocket tracking APIs for eligible active orders with:
 * - Overlap protection (in-flight lock prevents concurrent polling batches)
 * - Per-order staleness check (avoids duplicate calls inside minSyncIntervalMs)
 * - Inter-request spacing & HTTP 429 rate-limit circuit breaker
 */
export async function pollPendingShiprocketTracking(
  options: TrackingPollOptions = {}
): Promise<TrackingPollBatchResult> {
  if (inFlightPoll) {
    return {
      success: true,
      skipped: true,
      reason: 'already_in_progress',
      eligibleCount: 0,
      scanned: 0,
      updated: 0,
      failed: 0,
      rateLimited: false,
      results: [],
    }
  }

  const runPromise = (async (): Promise<TrackingPollBatchResult> => {
    const eligibleOrders = await findOrdersEligibleForTrackingSync({
      batchLimit: options.batchLimit,
      minSyncIntervalMs: options.minSyncIntervalMs,
      force: options.force,
    })

    const delayMs = options.delayBetweenRequestsMs ?? DEFAULT_REQUEST_DELAY_MS
    const results: OrderTrackingSyncResult[] = []
    let updated = 0
    let failed = 0
    let rateLimited = false

    for (let i = 0; i < eligibleOrders.length; i++) {
      if (i > 0 && delayMs > 0) {
        await sleepMs(delayMs)
      }

      const order = eligibleOrders[i]
      const syncRes = await syncOrderTrackingById(order, options)
      results.push(syncRes)

      if (syncRes.success) {
        if (syncRes.updated) updated++
      } else {
        failed++
        if (syncRes.rateLimited) {
          rateLimited = true
          console.warn(
            `[ShiprocketTrackingPoll] Rate limit (HTTP 429) hit at order ${order.orderId}; stopping batch safely.`
          )
          break
        }
      }
    }

    return {
      success: !rateLimited,
      skipped: false,
      eligibleCount: eligibleOrders.length,
      scanned: results.length,
      updated,
      failed,
      rateLimited,
      results,
    }
  })()

  inFlightPoll = runPromise
  try {
    return await runPromise
  } finally {
    inFlightPoll = null
  }
}

export function isTrackingPollInProgress(): boolean {
  return inFlightPoll !== null
}

/**
 * Starts the optional in-process tracking polling scheduler when
 * SHIPROCKET_TRACKING_POLL_ENABLED === 'true' (intended for always-on instances).
 * Free sleeping tiers should use POST /api/shipping/cron/sync-tracking instead.
 */
export function startShiprocketTrackingScheduler(): boolean {
  if (!isShiprocketTrackingPollingEnabled()) {
    console.log(
      '[ShiprocketTrackingScheduler] In-process scheduler disabled (SHIPROCKET_TRACKING_POLL_ENABLED != "true"). Use external cron POST /api/shipping/cron/sync-tracking or admin manual sync.'
    )
    return false
  }

  if (activeSchedulerTimer) {
    return true
  }

  const intervalMs = getShiprocketTrackingPollIntervalMs()
  activeSchedulerTimer = setInterval(() => {
    pollPendingShiprocketTracking().catch((err) => {
      console.error('[ShiprocketTrackingScheduler] Polling run error:', err?.message || err)
    })
  }, intervalMs)

  if (typeof activeSchedulerTimer.unref === 'function') {
    activeSchedulerTimer.unref()
  }

  console.log(
    `[ShiprocketTrackingScheduler] In-process tracking poller started (intervalMs=${intervalMs}).`
  )
  return true
}

export function stopShiprocketTrackingScheduler(): void {
  if (activeSchedulerTimer) {
    clearInterval(activeSchedulerTimer)
    activeSchedulerTimer = null
  }
}

export function resetTrackingPollerForTesting(): void {
  stopShiprocketTrackingScheduler()
  inFlightPoll = null
}

/**
 * Verifies external tracking cron requests using constant-time SHA-256 comparison
 * against SHIPROCKET_TRACKING_CRON_SECRET (or shared webhook token). Fails closed when unset.
 */
export function verifyShiprocketCronAuth(req: Request): boolean {
  const configuredSecret = getShiprocketTrackingCronSecret()
  if (!configuredSecret) {
    return false
  }

  const headers = req.headers || {}
  const readHeader = (name: string): string => {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name)
    if (!key) return ''
    const raw = headers[key]
    if (Array.isArray(raw)) {
      for (const entry of raw) {
        const cleaned = sanitizeCredential(typeof entry === 'string' ? entry : '')
        if (cleaned) return cleaned
      }
      return ''
    }
    return typeof raw === 'string' ? sanitizeCredential(raw) : ''
  }

  const candidate =
    readHeader('x-cron-secret') ||
    readHeader('x-api-key') ||
    sanitizeCredential(readHeader('authorization').replace(/^Bearer\s+/i, ''))

  if (!candidate) {
    return false
  }

  const incomingDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest()
  const configuredDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest()
  return crypto.timingSafeEqual(incomingDigest, configuredDigest)
}
