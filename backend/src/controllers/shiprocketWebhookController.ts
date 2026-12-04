import { NextFunction, Request, Response } from 'express'
import crypto from 'crypto'
import { Order, IShiprocketTrackingScan, OrderStatus, ShiprocketShipmentStatus } from '../models/Order'
import { getShiprocketWebhookSecret, sanitizeCredential } from '../config/shiprocketConfig'

export type WebhookAuthFailureReason =
  | 'authenticated'
  | 'missing_server_token'
  | 'missing_incoming_token'
  | 'token_mismatch'

export type WebhookHeaderSource = 'x-api-key' | 'x-shiprocket-token' | 'authorization' | 'none'

export interface WebhookAuthVerificationResult {
  authenticated: boolean
  reason: WebhookAuthFailureReason
  headerSource: WebhookHeaderSource
  configuredTokenPresent: boolean
  headerPresent: boolean
}

function readCaseInsensitiveHeader(req: Request, targetName: string): string {
  const headers = req.headers || {}
  const targetLower = targetName.toLowerCase()
  const matchedKey = Object.keys(headers).find((key) => key.toLowerCase() === targetLower)
  if (!matchedKey) return ''

  const rawValue = headers[matchedKey]
  if (Array.isArray(rawValue)) {
    for (const entry of rawValue) {
      const cleaned = sanitizeCredential(typeof entry === 'string' ? entry : '')
      if (cleaned) return cleaned
    }
    return ''
  }

  return typeof rawValue === 'string' ? sanitizeCredential(rawValue) : ''
}

function extractIncomingWebhookToken(req: Request): {
  token: string
  headerSource: WebhookHeaderSource
} {
  const apiKeyToken = readCaseInsensitiveHeader(req, 'x-api-key')
  if (apiKeyToken) {
    return { token: apiKeyToken, headerSource: 'x-api-key' }
  }

  const shiprocketToken = readCaseInsensitiveHeader(req, 'x-shiprocket-token')
  if (shiprocketToken) {
    return { token: shiprocketToken, headerSource: 'x-shiprocket-token' }
  }

  const rawAuthorization = readCaseInsensitiveHeader(req, 'authorization')
  if (rawAuthorization) {
    const bearerStripped = sanitizeCredential(rawAuthorization.replace(/^Bearer\s+/i, ''))
    if (bearerStripped) {
      return { token: bearerStripped, headerSource: 'authorization' }
    }
  }

  return { token: '', headerSource: 'none' }
}

/**
 * Authenticates an incoming Shiprocket webhook and returns structured diagnostics
 * without ever exposing secret token values.
 */
export function verifyShiprocketWebhookAuth(req: Request): WebhookAuthVerificationResult {
  const configuredSecret = getShiprocketWebhookSecret()
  const { token: incomingToken, headerSource } = extractIncomingWebhookToken(req)

  if (!configuredSecret) {
    console.error(
      '[ShiprocketWebhook] CRITICAL: SHIPROCKET_WEBHOOK_TOKEN is not configured. Rejecting request.'
    )
    return {
      authenticated: false,
      reason: 'missing_server_token',
      headerSource,
      configuredTokenPresent: false,
      headerPresent: Boolean(incomingToken),
    }
  }

  if (!incomingToken) {
    return {
      authenticated: false,
      reason: 'missing_incoming_token',
      headerSource: 'none',
      configuredTokenPresent: true,
      headerPresent: false,
    }
  }

  // Compare fixed-length SHA-256 digests so timingSafeEqual never leaks token length
  const incomingDigest = crypto.createHash('sha256').update(incomingToken, 'utf8').digest()
  const configuredDigest = crypto.createHash('sha256').update(configuredSecret, 'utf8').digest()
  const isMatch = crypto.timingSafeEqual(incomingDigest, configuredDigest)

  return {
    authenticated: isMatch,
    reason: isMatch ? 'authenticated' : 'token_mismatch',
    headerSource,
    configuredTokenPresent: true,
    headerPresent: true,
  }
}

/**
 * Validates the authenticity of an incoming Shiprocket webhook.
 * - Checks x-api-key (primary), x-shiprocket-token, or Authorization Bearer token
 *   against SHIPROCKET_WEBHOOK_TOKEN.
 * - Uses constant-time SHA-256 digest comparison.
 * - Fails closed when SHIPROCKET_WEBHOOK_TOKEN is unset or header does not match.
 */
export function verifyShiprocketWebhookHeader(req: Request): boolean {
  return verifyShiprocketWebhookAuth(req).authenticated
}

function rejectUnauthenticatedWebhook(res: Response, auth: WebhookAuthVerificationResult): void {
  console.warn(
    `[ShiprocketWebhook] Rejected unauthenticated webhook request (reason=${auth.reason}, header=${auth.headerSource}, configuredTokenPresent=${auth.configuredTokenPresent}, headerPresent=${auth.headerPresent}).`
  )
  res.status(401).json({ success: false, message: 'Unauthorized: Invalid webhook secret token.' })
}

/**
 * Express middleware enforcing Shiprocket webhook token authentication on public webhook routes
 * without requiring normal user JWT authentication.
 */
export const requireShiprocketWebhookAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const auth = verifyShiprocketWebhookAuth(req)
  if (!auth.authenticated) {
    rejectUnauthenticatedWebhook(res, auth)
    return
  }

  if (res.locals) {
    res.locals.shiprocketWebhookVerified = true
  }
  next()
}

/**
 * Status hierarchy order to detect and prevent out-of-order regression.
 * Higher number indicates a later phase in the shipment lifecycle.
 */
const STATUS_PRECEDENCE: Record<string, number> = {
  pending: 1,
  created: 2,
  awb_assigned: 3,
  label_generated: 4,
  pickup_scheduled: 5,
  pickup_completed: 6,
  in_transit: 7,
  shipped: 7,
  out_for_delivery: 8,
  delivered: 10,
  rto_initiated: 9,
  rto_delivered: 10,
  cancelled: 10,
}

/**
 * Maps Shiprocket webhook status strings and status codes to internal KALA OrderStatus.
 */
export function mapShiprocketStatusToKalaStatus(
  srStatus?: string,
  statusCode?: number
): { kalaStatus?: OrderStatus; shipmentStatus: ShiprocketShipmentStatus } {
  const norm = (srStatus || '').trim().toUpperCase()

  // 1. Delivered
  if (statusCode === 7 || norm.includes('DELIVERED') && !norm.includes('RTO')) {
    return { kalaStatus: 'delivered', shipmentStatus: 'delivered' }
  }

  // 2. Out For Delivery
  if (statusCode === 17 || statusCode === 19 || norm.includes('OUT FOR DELIVERY')) {
    return { kalaStatus: 'out_for_delivery', shipmentStatus: 'out_for_delivery' }
  }

  // 3. In Transit / Picked Up
  if (
    statusCode === 6 ||
    statusCode === 18 ||
    norm.includes('IN TRANSIT') ||
    norm.includes('PICKED UP') ||
    norm.includes('SHIPPED') ||
    norm.includes('REACHED AT DESTINATION')
  ) {
    return { kalaStatus: 'shipped', shipmentStatus: 'in_transit' }
  }

  // 4. Pickup Scheduled / Pickup Generated
  if (norm.includes('PICKUP GENERATED') || norm.includes('PICKUP SCHEDULED')) {
    return { shipmentStatus: 'pickup_scheduled' }
  }

  // 5. RTO / Undelivered
  if (statusCode === 9 || norm.includes('RTO INITIATED')) {
    return { shipmentStatus: 'rto_initiated' }
  }
  if (statusCode === 10 || norm.includes('RTO DELIVERED')) {
    return { shipmentStatus: 'rto_delivered' }
  }

  // 6. Canceled
  if (statusCode === 8 || norm.includes('CANCELED') || norm.includes('CANCELLED')) {
    return { kalaStatus: 'cancelled', shipmentStatus: 'cancelled' }
  }

  return { shipmentStatus: 'in_transit' }
}

/**
 * POST /api/shipping/webhook
 *
 * Secure Shiprocket Webhook Receiver:
 * - Authenticates incoming webhook using x-api-key / token header
 * - Idempotently processes shipment tracking updates
 * - Prevents out-of-order status regressions (e.g., delivered -> in transit)
 * - Updates tracking scan history and KALA order state
 */
export const handleShiprocketWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    // 1. Authenticate webhook request (unless already verified by requireShiprocketWebhookAuth middleware)
    if (!res.locals?.shiprocketWebhookVerified) {
      const auth = verifyShiprocketWebhookAuth(req)
      if (!auth.authenticated) {
        rejectUnauthenticatedWebhook(res, auth)
        return
      }
    }

    const payload = req.body || {}
    const rawAwb = payload.awb || payload.awb_code || payload.tracking_number
    const rawShipmentId = payload.shipment_id
    const rawOrderId = payload.order_id
    const rawSrOrderId = payload.sr_order_id
    const srStatus = payload.current_status || payload.status
    const statusCode = payload.current_status_id || payload.status_id
    const currentLocation = payload.current_location || payload.location
    const courierName = payload.courier_name
    const scans = payload.scans || []

    if (!rawAwb && !rawShipmentId && !rawOrderId && !rawSrOrderId) {
      res.status(400).json({ success: false, message: 'Invalid payload: Missing awb, shipment_id, order_id, or sr_order_id.' })
      return
    }

    const cleanAwb = rawAwb ? String(rawAwb).trim() : ''

    // 2. Locate KALA order by awbCode, shipmentId, sr_order_id, or orderId
    const queryConditions: any[] = []
    if (cleanAwb) {
      queryConditions.push({ 'shiprocketOrder.awbCode': cleanAwb })
    }
    if (rawShipmentId) {
      queryConditions.push({ 'shiprocketOrder.shipmentId': rawShipmentId })
    }
    if (rawSrOrderId) {
      queryConditions.push({ 'shiprocketOrder.orderId': rawSrOrderId })
    }
    if (rawOrderId) {
      queryConditions.push({ 'shiprocketOrder.orderId': rawOrderId })
      queryConditions.push({ orderId: String(rawOrderId).trim() })
    }

    const order = await Order.findOne({ $or: queryConditions })

    if (!order) {
      // Return 200 to acknowledge webhook so Shiprocket does not re-send indefinitely
      console.warn(`[ShiprocketWebhook] Order not found for AWB: '${cleanAwb}', shipmentId: '${rawShipmentId}'`)
      res.status(200).json({ success: true, message: 'Order not found in KALA database; webhook acknowledged.' })
      return
    }

    // 3. Map status and apply out-of-order protection
    const { kalaStatus, shipmentStatus } = mapShiprocketStatusToKalaStatus(srStatus, statusCode)

    const currentPrecedence = STATUS_PRECEDENCE[order.status] || 0
    const targetPrecedence = kalaStatus ? (STATUS_PRECEDENCE[kalaStatus] || 0) : 0

    // Only progress KALA status forward; do not regress a delivered or out_for_delivery order
    const shouldUpdateKalaStatus = Boolean(
      kalaStatus &&
      targetPrecedence >= currentPrecedence &&
      order.status !== 'delivered' &&
      order.status !== 'cancelled'
    )

    if (shouldUpdateKalaStatus && kalaStatus) {
      order.status = kalaStatus
    }

    // Update shiprocketOrder tracking subdocument
    if (!order.shiprocketOrder) {
      order.shiprocketOrder = {
        status: shipmentStatus,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
    } else {
      order.shiprocketOrder.status = shipmentStatus
      order.shiprocketOrder.updatedAt = new Date()
    }

    order.shiprocketOrder.currentTrackingStatus = srStatus
    order.shiprocketOrder.lastTrackingSyncAt = new Date()
    if (courierName && typeof courierName === 'string' && courierName.trim()) {
      order.shiprocketOrder.courierName = courierName.trim()
    }

    if (cleanAwb && !order.shiprocketOrder.awbCode) {
      order.shiprocketOrder.awbCode = cleanAwb
    }

    // Append new scans idempotently
    if (Array.isArray(scans) && scans.length > 0) {
      const existingScans = order.shiprocketOrder.trackingScans || []
      const existingScanKeys = new Set(
        existingScans.map((s) => `${s.date}|${s.activity}|${s.location}`)
      )

      for (const s of scans) {
        const key = `${s.date || ''}|${s.activity || ''}|${s.location || ''}`
        if (!existingScanKeys.has(key)) {
          existingScans.push({
            date: s.date || new Date().toISOString(),
            status: s.status || '',
            activity: s.activity || '',
            location: s.location || '',
            srStatus: s['sr-status'] || '',
          })
          existingScanKeys.add(key)
        }
      }
      order.shiprocketOrder.trackingScans = existingScans
    }

    // Synchronize root tracking number
    if (cleanAwb && (!order.tracking || !order.tracking.trackingNumber)) {
      if (!order.tracking) order.tracking = {}
      order.tracking.trackingNumber = cleanAwb
      order.tracking.updatedAt = new Date()
    }

    // Add status history entry
    if (!order.statusHistory) {
      order.statusHistory = []
    }
    order.statusHistory.push({
      status: order.status,
      changedAt: new Date(),
      changedBy: 'Shiprocket Webhook',
      note: `Tracking status: ${srStatus || shipmentStatus}${currentLocation ? ` at ${currentLocation}` : ''} (AWB: ${cleanAwb || order.shiprocketOrder.awbCode || 'N/A'})`,
    })

    await order.save()

    console.log(`[ShiprocketWebhook] Order ${order.orderId} updated to status '${order.status}' via AWB '${cleanAwb}'.`)

    res.status(200).json({
      success: true,
      message: 'Shiprocket webhook processed successfully.',
      orderId: order.orderId,
      status: order.status,
      shipmentStatus,
    })
  } catch (error: any) {
    console.error('[ShiprocketWebhook] Webhook processing exception:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error processing webhook.' })
  }
}
