/**
 * Comprehensive Verification Suite for KALA Webhook-Independent Shiprocket API + Tracking Polling Workflow
 *
 * Verifies:
 * 1. Paid order -> Shiprocket order creation -> AWB generation -> Label -> Invoice -> Pickup.
 * 2. Duplicate prevention across order creation, AWB, pickup, and partial resume.
 * 3. Live Shiprocket tracking response parsing (shipment_track + shipment_track_activities arrays).
 * 4. Periodic tracking polling eligibility (active AWB only, skips delivered/cancelled & fresh syncs).
 * 5. Delivery status synchronization (shipped -> out_for_delivery -> delivered, deduplicated scans, statusHistory).
 * 6. Anti-overlap polling lock and HTTP 429 rate-limit circuit breaker.
 * 7. Tracking API failure preservation & safe recovery on retry.
 * 8. Cron trigger endpoint (POST /api/shipping/cron/sync-tracking) & Admin manual sync fallback.
 * 9. Scheduler opt-in behavior (disabled by default for sleeping Render free services).
 */

import express from 'express'
import http from 'http'
import { AddressInfo } from 'net'
import { Order, IOrder } from '../src/models/Order'
import {
  triggerShipmentWorkflow,
  retryShipmentWorkflow,
} from '../src/services/shipmentAutomationService'
import {
  pollPendingShiprocketTracking,
  resetTrackingPollerForTesting,
  startShiprocketTrackingScheduler,
  stopShiprocketTrackingScheduler,
  syncOrderTrackingById,
} from '../src/services/shiprocketTrackingService'
import { resetShiprocketAuthForTesting } from '../src/services/shiprocketAuthService'
import { trackShipmentByAwb } from '../src/services/shiprocketShipmentService'
import {
  scheduleOrderPickup,
  syncOrdersTracking,
} from '../src/controllers/adminShippingController'
import shippingRouter from '../src/routes/shippingRoutes'

let passed = 0
let failed = 0

function assert(condition: boolean, msg: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${msg}`)
    passed++
  } else {
    console.error(`  ✗ FAIL: ${msg}`)
    failed++
  }
}

const mockOrderMap = new Map<string, any>()

function createMockOrder(overrides: Partial<IOrder> = {}): any {
  const base: any = {
    orderId: 'KALA-POLL-001',
    customer: { firstName: 'Riya', lastName: 'Verma', email: 'riya@kala.test', phone: '9876543210' },
    shippingAddress: { address: '42 Mall Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
    items: [{ productId: 'PROD-1', name: 'Heritage Tee', size: 'M', price: 1199, quantity: 1, weightKg: 0.3 }],
    pricing: { subtotal: 1199, shipping: 0, total: 1199 },
    payment: { method: 'razorpay', status: 'paid', razorpayPaymentId: 'pay_poll_1' },
    status: 'confirmed',
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    save: async function () {
      mockOrderMap.set(this.orderId, this)
      return this
    },
    ...overrides,
  }
  mockOrderMap.set(base.orderId, base)
  return base
}

function createMockReqRes(body: any = {}, params: any = {}, headers: any = {}) {
  const req: any = { body, params, headers }
  let statusCode = 200
  let responseData: any = null
  const res: any = {
    status(code: number) {
      statusCode = code
      return this
    },
    json(data: any) {
      responseData = data
      return this
    },
    getStatusCode: () => statusCode,
    getData: () => responseData,
  }
  return { req, res }
}

function createMockJwt(): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')
  return `${header}.${payload}.sig`
}

async function runTests() {
  console.log('========================================================================')
  console.log(' KALA Shiprocket API + Tracking Polling Workflow Verification Suite')
  console.log('========================================================================\n')

  const origEnv = { ...process.env }
  const origFindOne = Order.findOne
  const origFind = Order.find
  const origFetch = global.fetch

  process.env.SHIPROCKET_EMAIL = 'shipping@kala.com'
  process.env.SHIPROCKET_PASSWORD = 'mock_password_123'
  process.env.SHIPROCKET_TRACKING_CRON_SECRET = 'cron_secret_test_777'
  process.env.SHIPROCKET_AUTO_FULFILLMENT_ENABLED = 'true'
  process.env.SHIPROCKET_AUTO_AWB_ENABLED = 'true'
  process.env.SHIPROCKET_AUTO_PICKUP_ENABLED = 'true'
  delete process.env.SHIPROCKET_TRACKING_POLL_ENABLED

  resetShiprocketAuthForTesting()
  resetTrackingPollerForTesting()

  // Patch Order.findOne & Order.find
  Order.findOne = ((query: any) => {
    if (query?.orderId) {
      return Promise.resolve(mockOrderMap.get(query.orderId) || null)
    }
    return Promise.resolve(null)
  }) as any

  Order.find = ((filter: any) => {
    const excludedStatuses = filter?.status?.$nin || []
    const rows = Array.from(mockOrderMap.values()).filter((ord) => {
      if (excludedStatuses.includes(ord.status)) return false
      const srStatus = ord.shiprocketOrder?.status
      if (srStatus && ['delivered', 'rto_delivered', 'cancelled'].includes(srStatus)) return false
      const awb = (ord.shiprocketOrder?.awbCode || ord.tracking?.trackingNumber || '').trim()
      if (!awb) return false
      // Enforce minSyncInterval filter when present in $and
      const cutoffClause = filter?.$and?.find((c: any) =>
        Array.isArray(c.$or) && c.$or.some((sub: any) => sub['shiprocketOrder.lastTrackingSyncAt']?.$lt)
      )
      if (cutoffClause) {
        const ltCond = cutoffClause.$or.find((sub: any) => sub['shiprocketOrder.lastTrackingSyncAt']?.$lt)
        const cutoff: Date = ltCond['shiprocketOrder.lastTrackingSyncAt'].$lt
        const lastSync = ord.shiprocketOrder?.lastTrackingSyncAt
        if (lastSync && new Date(lastSync).getTime() >= cutoff.getTime()) {
          return false
        }
      }
      return true
    })
    return {
      sort: () => ({
        limit: (n: number) => Promise.resolve(rows.slice(0, n)),
      }),
    } as any
  }) as any

  try {
    // -----------------------------------------------------------------------
    // Group 1: Full Fulfillment Lifecycle + Duplicate Prevention
    // -----------------------------------------------------------------------
    console.log('--- Group 1: Paid Order -> Order, AWB, Label, Invoice, Pickup + Duplicate Prevention ---')
    createMockOrder({ orderId: 'KALA-FLOW-1' })

    const apiCalls: Record<string, number> = {
      order: 0,
      serviceability: 0,
      awb: 0,
      label: 0,
      invoice: 0,
      pickup: 0,
    }

    const fulfillmentFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: createMockJwt() }), { status: 200 })
      }
      if (url.includes('/orders/create/adhoc')) {
        apiCalls.order++
        return new Response(JSON.stringify({ order_id: 7001, shipment_id: 8001, status: 'NEW' }), { status: 200 })
      }
      if (url.includes('/courier/serviceability')) {
        apiCalls.serviceability++
        return new Response(
          JSON.stringify({
            status: 200,
            data: { available_courier_companies: [{ courier_company_id: 24, courier_name: 'Delhivery Surface', freight_charge: 65, etd: '3 days' }] },
          }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/assign/awb')) {
        apiCalls.awb++
        return new Response(
          JSON.stringify({
            awb_assign_status: 1,
            response: { data: { awb_code: 'AWB-FLOW-9001', courier_name: 'Delhivery Surface', courier_company_id: 24, shipment_id: 8001 } },
          }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/generate/label')) {
        apiCalls.label++
        return new Response(JSON.stringify({ label_created: 1, label_url: 'https://cdn.shiprocket.in/label-8001.pdf' }), { status: 200 })
      }
      if (url.includes('/orders/print/invoice')) {
        apiCalls.invoice++
        return new Response(JSON.stringify({ is_invoice_created: true, invoice_url: 'https://cdn.shiprocket.in/inv-7001.pdf' }), { status: 200 })
      }
      if (url.includes('/courier/generate/pickup')) {
        apiCalls.pickup++
        return new Response(
          JSON.stringify({
            pickup_status: 1,
            response: { pickup_token_number: 'PKP-FLOW-1', pickup_scheduled_date: '2026-12-05', data: 'Pickup scheduled' },
          }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    }

    const flowRes = await triggerShipmentWorkflow('KALA-FLOW-1', { customFetch: fulfillmentFetch })
    assert(flowRes.success === true, 'Full workflow succeeded')
    assert(flowRes.shiprocketOrderId === 7001 && flowRes.shipmentId === 8001, 'Order and shipment created')
    assert(flowRes.awbCode === 'AWB-FLOW-9001', 'AWB generated and returned')
    assert(flowRes.labelUrl?.includes('label-8001.pdf') === true, 'Shipping label URL saved')
    assert(flowRes.invoiceUrl?.includes('inv-7001.pdf') === true, 'Invoice URL saved')
    assert(flowRes.pickupTokenNumber === 'PKP-FLOW-1', 'Pickup scheduled and token saved')

    // Re-run retryShipmentWorkflow -> zero duplicate API calls
    const beforeRetryCalls = { ...apiCalls }
    const dupRetryRes = await retryShipmentWorkflow('KALA-FLOW-1', { customFetch: fulfillmentFetch })
    assert(dupRetryRes.success === true && dupRetryRes.message.includes('already exists'), 'Idempotent retry returns active shipment')
    assert(
      apiCalls.order === beforeRetryCalls.order &&
        apiCalls.awb === beforeRetryCalls.awb &&
        apiCalls.label === beforeRetryCalls.label &&
        apiCalls.invoice === beforeRetryCalls.invoice &&
        apiCalls.pickup === beforeRetryCalls.pickup,
      'Duplicate workflow invocation dispatches ZERO redundant Shiprocket API calls'
    )

    // Duplicate pickup safeguard on scheduleOrderPickup
    const { req: dupPickupReq, res: dupPickupRes } = createMockReqRes({ forcePickup: true }, { orderId: 'KALA-FLOW-1' })
    global.fetch = fulfillmentFetch as any
    await scheduleOrderPickup(dupPickupReq, dupPickupRes)
    assert(dupPickupRes.getStatusCode() === 200 && apiCalls.pickup === beforeRetryCalls.pickup, 'Duplicate pickup call blocked cleanly without hitting API')

    // Partial resume: AWB exists, label/invoice/pickup missing -> only missing steps run
    createMockOrder({
      orderId: 'KALA-PARTIAL-1',
      shiprocketOrder: {
        orderId: 7002,
        shipmentId: 8002,
        awbCode: 'AWB-PARTIAL-2',
        courierName: 'Delhivery Surface',
        status: 'awb_assigned',
      },
    })
    const partialRes = await retryShipmentWorkflow('KALA-PARTIAL-1', { customFetch: fulfillmentFetch, force: true, forcePickup: true })
    assert(partialRes.success === true, 'Partial resume succeeded')
    assert(apiCalls.order === beforeRetryCalls.order && apiCalls.awb === beforeRetryCalls.awb, 'Partial resume skipped order creation and AWB assignment')
    assert(apiCalls.label === beforeRetryCalls.label + 1 && apiCalls.invoice === beforeRetryCalls.invoice + 1 && apiCalls.pickup === beforeRetryCalls.pickup + 1, 'Partial resume executed only missing label, invoice, and pickup')

    // -----------------------------------------------------------------------
    // Group 2: Live Shiprocket Tracking Format Parsing
    // -----------------------------------------------------------------------
    console.log('\n--- Group 2: Live Shiprocket Tracking API Parsing ---')
    const liveFormatFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: createMockJwt() }), { status: 200 })
      }
      if (url.includes('/courier/track/awb/AWB-LIVE-FORMAT')) {
        return new Response(
          JSON.stringify({
            tracking_data: {
              track_status: 1,
              shipment_status: 7,
              shipment_track: [
                {
                  awb_code: 'AWB-LIVE-FORMAT',
                  courier_name: 'Blue Dart Air',
                  current_status: 'Delivered',
                  current_location: 'Mumbai Hub',
                  edd: '2026-12-06 18:00:00',
                },
              ],
              shipment_track_activities: [
                {
                  date: '2026-12-05 14:20:00',
                  status: 'DLVD',
                  activity: 'Shipment delivered to customer',
                  location: 'Mumbai',
                  'sr-status': '7',
                  'sr-status-label': 'DELIVERED',
                },
                {
                  date: '2026-12-05 09:00:00',
                  status: 'OFD',
                  activity: 'Out for delivery',
                  location: 'Mumbai',
                  'sr-status': '17',
                  'sr-status-label': 'OUT FOR DELIVERY',
                },
              ],
            },
          }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    }

    const parsedLive = await trackShipmentByAwb('AWB-LIVE-FORMAT', { customFetch: liveFormatFetch })
    assert(parsedLive.success === true, 'Live tracking format parsed successfully')
    assert(parsedLive.currentStatus === 'Delivered', 'Extracted string currentStatus (not numeric track_status)')
    assert(parsedLive.courierName === 'Blue Dart Air', 'Extracted courierName from shipment_track[0]')
    assert(parsedLive.etd === '2026-12-06 18:00:00', 'Extracted edd fallback into etd')
    assert(Array.isArray(parsedLive.scans) && parsedLive.scans.length === 2, 'Parsed live shipment_track_activities array into 2 scans')

    // -----------------------------------------------------------------------
    // Group 3: Polling Eligibility, Delivery Sync & History Deduplication
    // -----------------------------------------------------------------------
    console.log('\n--- Group 3: Polling Eligibility, Delivery Sync & Dedup ---')
    mockOrderMap.clear()

    // Active eligible order
    createMockOrder({
      orderId: 'KALA-ACTIVE-1',
      status: 'processing',
      shiprocketOrder: {
        orderId: 9101,
        shipmentId: 9201,
        awbCode: 'AWB-POLL-101',
        status: 'pickup_scheduled',
        trackingScans: [],
      },
    })
    // Recently synced order (should be skipped unless force=true)
    createMockOrder({
      orderId: 'KALA-FRESH-1',
      status: 'shipped',
      shiprocketOrder: {
        orderId: 9102,
        shipmentId: 9202,
        awbCode: 'AWB-POLL-FRESH',
        status: 'in_transit',
        lastTrackingSyncAt: new Date(),
      },
    })
    // Delivered order (must NEVER be polled)
    createMockOrder({
      orderId: 'KALA-DONE-1',
      status: 'delivered',
      shiprocketOrder: {
        orderId: 9103,
        shipmentId: 9203,
        awbCode: 'AWB-POLL-DONE',
        status: 'delivered',
      },
    })
    // Cancelled order (must NEVER be polled)
    createMockOrder({
      orderId: 'KALA-CANC-1',
      status: 'cancelled',
      shiprocketOrder: {
        orderId: 9104,
        shipmentId: 9204,
        awbCode: 'AWB-POLL-CANC',
        status: 'cancelled',
      },
    })

    let pollStatusPhase = 'IN TRANSIT'
    let pollPhaseCode = 18
    const polledAwbs: string[] = []

    const pollingFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: createMockJwt() }), { status: 200 })
      }
      if (url.includes('/courier/track/awb/')) {
        const awb = decodeURIComponent(url.split('/courier/track/awb/')[1])
        polledAwbs.push(awb)
        return new Response(
          JSON.stringify({
            tracking_data: {
              track_status: 1,
              shipment_status: pollPhaseCode,
              shipment_track: [
                {
                  awb_code: awb,
                  courier_name: 'Delhivery Surface',
                  current_status: pollStatusPhase,
                  current_status_id: pollPhaseCode,
                  current_location: 'Raipur Hub',
                },
              ],
              shipment_track_activities: [
                {
                  date: `2026-12-05 ${pollStatusPhase === 'DELIVERED' ? '18:00' : '12:00'}`,
                  status: pollStatusPhase,
                  activity: `Order ${pollStatusPhase}`,
                  location: 'Raipur Hub',
                  'sr-status': String(pollPhaseCode),
                },
              ],
            },
          }),
          { status: 200 }
        )
      }
      return new Response('{}', { status: 404 })
    }

    const batch1 = await pollPendingShiprocketTracking({
      customFetch: pollingFetch,
      delayBetweenRequestsMs: 0,
      minSyncIntervalMs: 15 * 60 * 1000,
    })
    assert(batch1.skipped === false && batch1.scanned === 1, 'Polled exactly 1 stale active AWB order')
    assert(polledAwbs.length === 1 && polledAwbs[0] === 'AWB-POLL-101', 'Skipped delivered, cancelled, and recently-synced orders')

    const active1 = mockOrderMap.get('KALA-ACTIVE-1')
    assert(active1.status === 'shipped', 'Polled tracking transitioned order to shipped')
    assert(active1.shiprocketOrder.trackingScans.length === 1, 'Recorded 1 tracking scan')
    assert(active1.statusHistory.length === 1, 'Recorded 1 statusHistory entry')

    // Re-polling immediately with minSyncIntervalMs=0 and unchanged status does NOT spam statusHistory
    const batchSameStatus = await syncOrderTrackingById('KALA-ACTIVE-1', { customFetch: pollingFetch })
    assert(batchSameStatus.success === true && batchSameStatus.statusChanged === false, 'Unchanged tracking poll reports statusChanged=false')
    assert(active1.statusHistory.length === 1, 'Does not duplicate statusHistory entry when status is unchanged')

    // Next phase: DELIVERED
    pollStatusPhase = 'DELIVERED'
    pollPhaseCode = 7
    const deliveredSync = await syncOrderTrackingById('KALA-ACTIVE-1', { customFetch: pollingFetch })
    assert(deliveredSync.success === true && deliveredSync.kalaStatus === 'delivered', 'Synchronized delivery status via API polling')
    assert(active1.status === 'delivered' && active1.shiprocketOrder.status === 'delivered', 'Order marked delivered on root and shiprocketOrder')
    assert(active1.shiprocketOrder.trackingScans.length === 2, 'Appended delivered scan without duplicating prior scan')

    // Subsequent batch poll skips newly delivered order
    const batchAfterDelivered = await pollPendingShiprocketTracking({
      customFetch: pollingFetch,
      delayBetweenRequestsMs: 0,
      force: true,
    })
    assert(
      !batchAfterDelivered.results.some((r) => r.orderId === 'KALA-ACTIVE-1'),
      'Delivered order is excluded from future tracking polls even on force batch'
    )

    // -----------------------------------------------------------------------
    // Group 4: Anti-Overlap Lock, API Failures, 429 Circuit Breaker & Retry
    // -----------------------------------------------------------------------
    console.log('\n--- Group 4: Overlap Protection, API Failure Retry & Rate Limit 429 ---')
    createMockOrder({
      orderId: 'KALA-RETRY-1',
      status: 'shipped',
      shiprocketOrder: {
        orderId: 9105,
        shipmentId: 9205,
        awbCode: 'AWB-RETRY-1',
        status: 'in_transit',
      },
    })
    createMockOrder({
      orderId: 'KALA-RL-2',
      status: 'shipped',
      shiprocketOrder: {
        orderId: 9106,
        shipmentId: 9206,
        awbCode: 'AWB-RL-2',
        status: 'in_transit',
      },
    })

    // 4a. Overlap protection while slow poll is running
    const slowFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: createMockJwt() }), { status: 200 })
      }
      await new Promise((r) => setTimeout(r, 80))
      return new Response(JSON.stringify({ message: 'Upstream 503' }), { status: 503 })
    }

    const p1 = pollPendingShiprocketTracking({ customFetch: slowFetch, delayBetweenRequestsMs: 0, force: true })
    const p2 = pollPendingShiprocketTracking({ customFetch: slowFetch, delayBetweenRequestsMs: 0, force: true })
    const [resP1, resP2] = await Promise.all([p1, p2])
    assert(resP1.skipped === false && resP2.skipped === true && resP2.reason === 'already_in_progress', 'Prevented overlapping tracking poll job cleanly')
    assert(resP1.failed > 0 && !mockOrderMap.get('KALA-RETRY-1').shiprocketOrder.lastTrackingSyncAt, 'Failed API poll leaves lastTrackingSyncAt unset for retry')

    // 4b. Retry recovers cleanly after upstream failure
    const recoverySync = await syncOrderTrackingById('KALA-RETRY-1', { customFetch: pollingFetch })
    assert(recoverySync.success === true && mockOrderMap.get('KALA-RETRY-1').status === 'delivered', 'Order tracking recovered on retry after transient 503')

    // 4c. Rate limit 429 halts batch cleanly
    let rlCalls = 0
    const rateLimitFetch: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: createMockJwt() }), { status: 200 })
      }
      rlCalls++
      return new Response(JSON.stringify({ message: 'Too Many Requests' }), { status: 429 })
    }
    createMockOrder({
      orderId: 'KALA-RL-3',
      status: 'shipped',
      shiprocketOrder: { orderId: 9107, shipmentId: 9207, awbCode: 'AWB-RL-3', status: 'in_transit' },
    })
    const rlBatch = await pollPendingShiprocketTracking({ customFetch: rateLimitFetch, delayBetweenRequestsMs: 0, force: true })
    assert(rlBatch.rateLimited === true && rlCalls === 1, 'HTTP 429 rate limit stops remaining batch calls immediately')

    // -----------------------------------------------------------------------
    // Group 5: Cron Endpoint, Admin Sync Controller & Opt-In Scheduler
    // -----------------------------------------------------------------------
    console.log('\n--- Group 5: Cron Endpoint, Admin Manual Sync & Scheduler ---')
    assert(startShiprocketTrackingScheduler() === false, 'In-process scheduler remains disabled by default (safe for Render free tier)')

    process.env.SHIPROCKET_TRACKING_POLL_ENABLED = 'true'
    assert(startShiprocketTrackingScheduler() === true, 'In-process scheduler starts when explicitly opted in')
    stopShiprocketTrackingScheduler()
    delete process.env.SHIPROCKET_TRACKING_POLL_ENABLED

    // HTTP test for POST /api/shipping/cron/sync-tracking
    global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith('http://127.0.0.1:')) {
        return origFetch(input, init)
      }
      return pollingFetch(input, init)
    }) as any

    const app = express()
    app.use(express.json())
    app.use('/api/shipping', shippingRouter)
    const server = http.createServer(app)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const port = (server.address() as AddressInfo).port
    const baseUrl = `http://127.0.0.1:${port}`

    try {
      const unauthCron = await origFetch(`${baseUrl}/api/shipping/cron/sync-tracking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
      assert(unauthCron.status === 401, 'Cron tracking sync rejects unauthenticated request with 401')

      const validCron = await origFetch(`${baseUrl}/api/shipping/cron/sync-tracking`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': 'cron_secret_test_777',
        },
        body: JSON.stringify({ force: true }),
      })
      const validCronData: any = await validCron.json()
      assert(validCron.status === 200 && validCronData.scanned >= 1, 'Authenticated cron trigger polls active orders with HTTP 200')
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }

    // Admin manual sync endpoint fallback
    createMockOrder({
      orderId: 'KALA-ADMIN-SYNC-1',
      status: 'shipped',
      shiprocketOrder: { orderId: 9109, shipmentId: 9209, awbCode: 'AWB-ADMIN-SYNC-1', status: 'in_transit' },
    })
    const { req: admSyncReq, res: admSyncRes } = createMockReqRes({}, { orderId: 'KALA-ADMIN-SYNC-1' })
    await syncOrdersTracking(admSyncReq, admSyncRes)
    assert(admSyncRes.getStatusCode() === 200 && mockOrderMap.get('KALA-ADMIN-SYNC-1').status === 'delivered', 'Admin manual sync fallback updates order tracking directly')

    console.log('\n========================================================================')
    console.log(` RESULTS: ${passed} PASSED, ${failed} FAILED`)
    console.log('========================================================================')

    if (failed > 0) {
      process.exit(1)
    }
  } finally {
    global.fetch = origFetch
    Order.findOne = origFindOne
    Order.find = origFind
    resetTrackingPollerForTesting()
    process.env = origEnv
  }
}

runTests().catch((err) => {
  console.error('Fatal polling workflow test error:', err)
  process.exit(1)
})
