/**
 * KALA Order-to-Delivery Automatic Fulfillment Test Suite
 *
 * Verifies all 15 scenarios specified in Section 12:
 *  1. Successful Razorpay payment triggers fulfillment.
 *  2. Failed payment does not trigger fulfillment.
 *  3. Invalid payment signature is rejected.
 *  4. Duplicate webhook does not create duplicate shipment.
 *  5. Correct order details reach Shiprocket.
 *  6. Correct package weight and dimensions are used.
 *  7. Shipment creation succeeds and IDs persist.
 *  8. AWB assignment succeeds and persists.
 *  9. Pickup scheduling succeeds and persists.
 * 10. Courier unavailability is handled gracefully.
 * 11. Shiprocket API failure can be retried safely.
 * 12. Cancelled orders cannot be fulfilled.
 * 13. Zero-rupee checkout remains functional.
 * 14. Customer tracking displays persisted shipment data.
 * 15. Admin manual retry remains safe and idempotent.
 */

import crypto from 'crypto'
import { Order, IOrder } from '../src/models/Order'
import { NotificationLog } from '../src/models/NotificationLog'
import {
  verifyRazorpayPayment,
  handleRazorpayWebhook,
} from '../src/controllers/paymentController'
import {
  triggerShipmentWorkflow,
  retryShipmentWorkflow,
  calculateOrderPackageSpecs,
} from '../src/services/shipmentAutomationService'
import { retryOrderShipment } from '../src/controllers/adminShippingController'
import { handleShiprocketWebhook } from '../src/controllers/shiprocketWebhookController'
import { resetShiprocketAuthForTesting } from '../src/services/shiprocketAuthService'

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

// In-memory mock stores
const mockOrders = new Map<string, any>()
const mockNotifications = new Map<string, any>()

function createMockOrder(overrides: Partial<any> = {}): any {
  const base: any = {
    orderId: 'KALA-E2E-' + Math.floor(100000 + Math.random() * 900000),
    customer: {
      firstName: 'Rahul',
      lastName: 'Kumar',
      email: 'rahul.kumar@kala.test',
      phone: '9876543210',
    },
    shippingAddress: {
      address: 'B-14 Modern Enclave, Link Road',
      landmark: 'Near Central Park',
      city: 'Bilaspur',
      state: 'Chhattisgarh',
      pincode: '495004',
    },
    items: [
      {
        productId: 'kala-bihari-story-premium-t-shirt',
        name: 'KALA Bihari Story Premium T-Shirt',
        size: 'L',
        price: 400,
        quantity: 2,
        weightKg: 0.28,
      },
    ],
    pricing: {
      subtotal: 800,
      discount: 0,
      shipping: 0,
      total: 800,
    },
    status: 'pending',
    payment: {
      method: 'razorpay',
      status: 'pending',
      razorpayOrderId: 'order_rzp_mock_12345',
    },
    shiprocketOrder: undefined,
    tracking: undefined,
    statusHistory: [],
    save: async function () {
      mockOrders.set(this.orderId, this)
      return this
    },
    ...overrides,
  }
  mockOrders.set(base.orderId, base)
  return base
}

function createMockReqRes(body: any = {}, params: any = {}, headers: any = {}) {
  let statusCode = 200
  let responseData: any = null

  const req: any = {
    body,
    params,
    headers,
    user: undefined,
  }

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

async function runTestSuite() {
  console.log('========================================================================')
  console.log(' KALA: End-to-End Automatic Shiprocket Fulfillment Test Suite (15 Scenarios)')
  console.log('========================================================================\n')

  const TEST_SECRET = 'rzp_test_secret_for_automated_verification_12345'
  process.env.RAZORPAY_KEY_SECRET = TEST_SECRET
  process.env.RAZORPAY_WEBHOOK_SECRET = TEST_SECRET
  process.env.SHIPROCKET_EMAIL = 'shipping@kala.com'
  process.env.SHIPROCKET_PASSWORD = 'mock_password_123'
  process.env.SHIPROCKET_WEBHOOK_TOKEN = 'mock_sr_webhook_token_999'

  // Turn on automatic flags for testing the complete automatic order-to-delivery pipeline
  process.env.SHIPROCKET_AUTO_FULFILLMENT_ENABLED = 'true'
  process.env.SHIPROCKET_AUTO_AWB_ENABLED = 'true'
  process.env.SHIPROCKET_AUTO_PICKUP_ENABLED = 'true'

  // Patch Order.findOne
  Order.findOne = ((query: any) => {
    if (query?.orderId) {
      return Promise.resolve(mockOrders.get(query.orderId) || null)
    }
    if (query?.['payment.razorpayOrderId']) {
      for (const ord of mockOrders.values()) {
        if (ord.payment?.razorpayOrderId === query['payment.razorpayOrderId']) {
          return Promise.resolve(ord)
        }
      }
    }
    if (query?.$or && Array.isArray(query.$or)) {
      for (const cond of query.$or) {
        if (cond.orderId && mockOrders.has(cond.orderId)) {
          return Promise.resolve(mockOrders.get(cond.orderId))
        }
        if (cond['payment.razorpayOrderId']) {
          for (const ord of mockOrders.values()) {
            if (ord.payment?.razorpayOrderId === cond['payment.razorpayOrderId']) {
              return Promise.resolve(ord)
            }
          }
        }
        if (cond['shiprocketOrder.awbCode']) {
          for (const ord of mockOrders.values()) {
            if (ord.shiprocketOrder?.awbCode === cond['shiprocketOrder.awbCode']) {
              return Promise.resolve(ord)
            }
          }
        }
        if (cond['shiprocketOrder.shipmentId']) {
          for (const ord of mockOrders.values()) {
            if (ord.shiprocketOrder?.shipmentId === cond['shiprocketOrder.shipmentId']) {
              return Promise.resolve(ord)
            }
          }
        }
      }
    }
    return Promise.resolve(null)
  }) as any

  // Patch NotificationLog
  NotificationLog.findOne = ((query: any) => {
    return Promise.resolve(mockNotifications.get(query?.eventId) || null)
  }) as any

  NotificationLog.findOneAndUpdate = ((filter: any, update: any, options: any) => {
    const existing = mockNotifications.get(filter?.eventId)
    if (existing) {
      return Promise.resolve(existing)
    }
    const created = {
      eventId: filter?.eventId,
      status: 'pending',
      processedAt: new Date(),
      ...update?.$setOnInsert,
    }
    mockNotifications.set(filter?.eventId, created)
    return Promise.resolve(null) // null indicates no existing doc was found, so insert happened
  }) as any

  let fetchCalls: { url: string; body?: any }[] = []
  let awbCounter = 1000

  function createStandardMockFetch() {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      let body: any = null
      if (init?.body) {
        try {
          body = JSON.parse(String(init.body))
        } catch {}
      }
      fetchCalls.push({ url, body })

      if (url.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: 'mock-sr-auth-jwt' }), { status: 200 })
      }
      if (url.includes('/orders/create/adhoc')) {
        return new Response(
          JSON.stringify({ order_id: 881001, shipment_id: 992002, status: 'NEW' }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/serviceability')) {
        return new Response(
          JSON.stringify({
            status: 200,
            data: {
              available_courier_companies: [
                {
                  courier_company_id: 42,
                  courier_name: 'Delhivery Surface',
                  rate: 55,
                  etd: '3-4 days',
                },
              ],
            },
          }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/assign/awb')) {
        awbCounter++
        return new Response(
          JSON.stringify({
            awb_assign_status: 1,
            response: {
              data: {
                awb_code: `DEL${awbCounter}8899`,
                courier_name: 'Delhivery Surface',
                courier_company_id: 42,
              },
            },
          }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/generate/label')) {
        return new Response(
          JSON.stringify({ label_created: 1, label_url: 'https://shiprocket.co/label/mock.pdf' }),
          { status: 200 }
        )
      }
      if (url.includes('/orders/print/invoice')) {
        return new Response(
          JSON.stringify({ is_invoice_created: true, invoice_url: 'https://shiprocket.co/invoice/mock.pdf' }),
          { status: 200 }
        )
      }
      if (url.includes('/courier/generate/pickup')) {
        return new Response(
          JSON.stringify({
            pickup_status: 1,
            response: {
              pickup_token_number: 'PKP-99220011',
              pickup_scheduled_date: '2026-11-24',
              data: 'Pickup scheduled successfully.',
            },
          }),
          { status: 200 }
        )
      }
      return new Response('Mock not found', { status: 404 })
    }) as any
  }

  global.fetch = createStandardMockFetch()

  resetShiprocketAuthForTesting()

  // =========================================================================
  // SCENARIO 1: Successful Razorpay payment triggers fulfillment
  // =========================================================================
  console.log('--- Scenario 1: Successful Razorpay Payment Triggers Fulfillment ---')
  fetchCalls = []
  const order1 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-1',
    pricing: { subtotal: 800, discount: 0, shipping: 0, total: 800 },
    payment: { method: 'razorpay', status: 'pending', razorpayOrderId: 'order_rzp_sc1' },
  })

  const validSig1 = crypto
    .createHmac('sha256', TEST_SECRET)
    .update('order_rzp_sc1|pay_mock_sc1')
    .digest('hex')

  const { req: req1, res: res1 } = createMockReqRes({
    orderId: order1.orderId,
    razorpay_order_id: 'order_rzp_sc1',
    razorpay_payment_id: 'pay_mock_sc1',
    razorpay_signature: validSig1,
  })

  await verifyRazorpayPayment(req1, res1)
  await new Promise((r) => setTimeout(r, 60)) // Allow asynchronous fulfillment workflow to settle
  assert(res1.getStatusCode() === 200, 'Payment verification returned HTTP 200')
  assert(res1.getData()?.success === true, 'Payment verification succeeded')
  assert(order1.payment.status === 'paid', 'Order marked as paid')
  assert(order1.status === 'processing', 'Order status moved to processing after AWB generation')

  // Check that all 5 Shiprocket calls were made: adhoc create -> serviceability -> awb -> label -> pickup
  const hasCreate = fetchCalls.some((c) => c.url.includes('/orders/create/adhoc'))
  const hasAwb = fetchCalls.some((c) => c.url.includes('/courier/assign/awb'))
  const hasPickup = fetchCalls.some((c) => c.url.includes('/courier/generate/pickup'))
  assert(hasCreate, 'Shiprocket order creation dispatched')
  assert(hasAwb, 'Courier assignment and AWB generation dispatched')
  assert(hasPickup, 'Courier pickup scheduling dispatched')
  assert(order1.shiprocketOrder?.pickupTokenNumber === 'PKP-99220011', 'Pickup token number persisted')

  // =========================================================================
  // SCENARIO 2: Failed payment does not trigger fulfillment
  // =========================================================================
  console.log('\n--- Scenario 2: Failed Payment Does Not Trigger Fulfillment ---')
  fetchCalls = []
  const order2 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-2',
    status: 'pending',
    payment: { method: 'razorpay', status: 'pending', razorpayOrderId: 'order_rzp_sc2' },
  })

  // Simulate payment.failed webhook
  const { req: req2, res: res2 } = createMockReqRes({
    event: 'payment.failed',
    payload: {
      payment: {
        entity: {
          id: 'pay_failed_sc2',
          order_id: 'order_rzp_sc2',
          amount: 80000,
          status: 'failed',
          error_description: 'Payment was declined by customer bank.',
        },
      },
    },
  }, {}, {
    'x-razorpay-signature': crypto
      .createHmac('sha256', TEST_SECRET)
      .update(JSON.stringify({
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: 'pay_failed_sc2',
              order_id: 'order_rzp_sc2',
              amount: 80000,
              status: 'failed',
              error_description: 'Payment was declined by customer bank.',
            },
          },
        },
      }))
      .digest('hex'),
  })

  await handleRazorpayWebhook(req2, res2)
  assert(order2.payment.status === 'failed', 'Order payment marked failed')
  assert(order2.shiprocketOrder === undefined, 'No Shiprocket order created for failed payment')
  assert(fetchCalls.filter((c) => c.url.includes('/orders/create/adhoc')).length === 0, 'Zero Shiprocket calls for failed payment')

  // =========================================================================
  // SCENARIO 3: Invalid payment signature is rejected
  // =========================================================================
  console.log('\n--- Scenario 3: Invalid Payment Signature Is Rejected ---')
  fetchCalls = []
  const order3 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-3',
    status: 'pending',
    payment: { method: 'razorpay', status: 'pending', razorpayOrderId: 'order_rzp_sc3' },
  })

  const { req: req3, res: res3 } = createMockReqRes({
    orderId: order3.orderId,
    razorpay_order_id: 'order_rzp_sc3',
    razorpay_payment_id: 'pay_fraud_sc3',
    razorpay_signature: 'invalid_forged_signature_0000000000000000',
  })

  await verifyRazorpayPayment(req3, res3)
  assert(res3.getStatusCode() === 400, 'Invalid signature rejected with HTTP 400')
  assert(res3.getData()?.success === false, 'Verification returned success: false')
  assert(order3.payment.status === 'pending', 'Order payment remains pending')
  assert(order3.shiprocketOrder === undefined, 'Zero fulfillment for forged signature')

  // =========================================================================
  // SCENARIO 4: Duplicate webhook does not create duplicate shipment
  // =========================================================================
  console.log('\n--- Scenario 4: Duplicate Webhook Does Not Create Duplicate Shipment ---')
  fetchCalls = []
  const order4 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-4',
    pricing: { subtotal: 800, discount: 0, shipping: 0, total: 800 },
    payment: { method: 'razorpay', status: 'pending', razorpayOrderId: 'order_rzp_sc4' },
  })

  const webhookPayload4 = {
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_sc4_captured',
          order_id: 'order_rzp_sc4',
          amount: 80000,
          status: 'captured',
        },
      },
    },
  }
  const rawBody4 = JSON.stringify(webhookPayload4)
  const sig4 = crypto.createHmac('sha256', TEST_SECRET).update(rawBody4).digest('hex')

  const { req: req4a, res: res4a } = createMockReqRes(webhookPayload4, {}, { 'x-razorpay-signature': sig4 })
  await handleRazorpayWebhook(req4a, res4a)
  await new Promise((r) => setTimeout(r, 60))
  assert(res4a.getStatusCode() === 200, 'First webhook accepted with HTTP 200')
  const initialAdhocCalls = fetchCalls.filter((c) => c.url.includes('/orders/create/adhoc')).length
  assert(initialAdhocCalls === 1, 'Shiprocket creation called once on first webhook')

  // Send duplicate webhook with identical eventId/paymentId
  const { req: req4b, res: res4b } = createMockReqRes(webhookPayload4, {}, { 'x-razorpay-signature': sig4 })
  await handleRazorpayWebhook(req4b, res4b)
  await new Promise((r) => setTimeout(r, 60))
  assert(res4b.getStatusCode() === 200, 'Duplicate webhook returns HTTP 200 (idempotent acknowledgement)')
  const secondAdhocCalls = fetchCalls.filter((c) => c.url.includes('/orders/create/adhoc')).length
  assert(secondAdhocCalls === 1, 'Duplicate webhook did NOT create second shipment')

  // =========================================================================
  // SCENARIO 5: Correct order details reach Shiprocket
  // =========================================================================
  console.log('\n--- Scenario 5: Correct Order Details Reach Shiprocket ---')
  fetchCalls = []
  const order5 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-5',
    customer: { firstName: 'Aditi', lastName: 'Singh', email: 'aditi@kala.test', phone: '9123456780' },
    shippingAddress: { address: 'Flat 402 Crystal Tower', landmark: 'Near Mall', city: 'Patna', state: 'Bihar', pincode: '800001' },
    pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
    payment: { status: 'paid', method: 'razorpay' },
    status: 'confirmed',
  })

  await triggerShipmentWorkflow(order5.orderId)
  const adhocCall5 = fetchCalls.find((c) => c.url.includes('/orders/create/adhoc'))
  assert(Boolean(adhocCall5), 'Adhoc order request sent')
  assert(adhocCall5?.body?.order_id === order5.orderId, 'Correct order_id passed')
  assert(adhocCall5?.body?.billing_customer_name === 'Aditi', 'Customer first name passed')
  assert(adhocCall5?.body?.billing_last_name === 'Singh', 'Customer last name passed')
  assert(adhocCall5?.body?.billing_address === 'Flat 402 Crystal Tower', 'Customer address passed')
  assert(adhocCall5?.body?.billing_pincode === '800001', 'Destination pincode passed')
  assert(adhocCall5?.body?.pickup_location === 'work' || adhocCall5?.body?.pickup_location === 'Primary', 'Warehouse pickup location passed')

  // =========================================================================
  // SCENARIO 6: Correct package weight and dimensions are used
  // =========================================================================
  console.log('\n--- Scenario 6: Correct Package Weight and Dimensions Used ---')
  const specsSingle = calculateOrderPackageSpecs([
    { productId: 't1', name: 'Tee', size: 'M', quantity: 1, price: 400, weightKg: 0.28 },
  ])
  assert(specsSingle.weightKg === 0.28, 'Single item weightKg matches item snapshot (0.28kg)')
  assert(specsSingle.dimensions.length === 25, 'Standard parcel length is 25cm')
  assert(specsSingle.dimensions.breadth === 20, 'Standard parcel breadth is 20cm')
  assert(specsSingle.dimensions.height === 3, 'Single item package height is 3cm')

  const specsMulti = calculateOrderPackageSpecs([
    { productId: 't1', name: 'Tee', size: 'M', quantity: 3, price: 400, weightKg: 0.25 },
  ])
  assert(specsMulti.weightKg === 0.75, 'Multi-quantity total weight multiplies quantity once (3 * 0.25 = 0.75kg)')
  assert(specsMulti.dimensions.height === 9, 'Package height scales with unit count: 3 * 3 = 9cm')

  // =========================================================================
  // SCENARIO 7: Shipment creation succeeds and IDs persist
  // =========================================================================
  console.log('\n--- Scenario 7: Shipment Creation Succeeds and IDs Persist ---')
  const order7 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-7',
    payment: { status: 'paid', method: 'razorpay' },
    status: 'confirmed',
  })
  await triggerShipmentWorkflow(order7.orderId)
  assert(order7.shiprocketOrder?.orderId === 881001, 'Shiprocket order ID 881001 persisted in database')
  assert(order7.shiprocketOrder?.shipmentId === 992002, 'Shipment ID 992002 persisted in database')

  // =========================================================================
  // SCENARIO 8: AWB assignment succeeds and persists
  // =========================================================================
  console.log('\n--- Scenario 8: AWB Assignment Succeeds and Persists ---')
  assert(Boolean(order7.shiprocketOrder?.awbCode), 'AWB Code persisted in database')
  assert(order7.shiprocketOrder?.courierName === 'Delhivery Surface', 'Courier name persisted')
  assert(order7.tracking?.trackingNumber === order7.shiprocketOrder?.awbCode, 'Root tracking.trackingNumber synchronized')
  assert(order7.tracking?.carrier === 'Delhivery Surface', 'Root tracking.carrier synchronized')
  assert(
    order7.shiprocketOrder?.trackingUrl === `https://shiprocket.co/tracking/${order7.shiprocketOrder?.awbCode}`,
    'Direct tracking URL generated and persisted'
  )

  // =========================================================================
  // SCENARIO 9: Pickup scheduling succeeds and persists
  // =========================================================================
  console.log('\n--- Scenario 9: Pickup Scheduling Succeeds and Persists ---')
  assert(order7.shiprocketOrder?.pickupTokenNumber === 'PKP-99220011', 'Pickup token PKP-99220011 persisted')
  assert(order7.shiprocketOrder?.pickupScheduledDate === '2026-11-24', 'Pickup scheduled date 2026-11-24 persisted')
  assert(order7.shiprocketOrder?.status === 'pickup_scheduled', 'Shipment status updated to pickup_scheduled')

  // =========================================================================
  // SCENARIO 10: Courier unavailability is handled gracefully
  // =========================================================================
  console.log('\n--- Scenario 10: Courier Unavailability Handled Gracefully ---')
  const order10 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-10',
    payment: { status: 'paid', method: 'razorpay' },
    status: 'confirmed',
  })

  // Override fetch for this test: serviceability returns 0 couriers, but adhoc create succeeds
  const origFetch = global.fetch
  global.fetch = (async (input: any) => {
    const url = String(input)
    if (url.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
    if (url.includes('/orders/create/adhoc')) {
      return new Response(JSON.stringify({ order_id: 11111, shipment_id: 22222, status: 'NEW' }), { status: 200 })
    }
    if (url.includes('/courier/serviceability')) {
      return new Response(JSON.stringify({ status: 200, data: { available_courier_companies: [] } }), { status: 200 })
    }
    if (url.includes('/courier/assign/awb')) {
      // Shiprocket fails AWB when no courier
      return new Response(JSON.stringify({ message: 'No couriers serviceable for destination' }), { status: 400 })
    }
    return new Response('Not found', { status: 404 })
  }) as any

  const result10 = await triggerShipmentWorkflow(order10.orderId)
  assert(result10.success === false, 'Returned safe failure when courier unavailable')
  assert(order10.shiprocketOrder?.shipmentId === 22222, 'Shipment ID was preserved so AWB can be retried later')
  assert(order10.status === 'confirmed', 'Order status remains confirmed (not corrupted or lost)')
  assert(order10.shiprocketOrder?.lastError?.includes('No couriers serviceable'), 'Exact error message preserved in lastError')
  global.fetch = createStandardMockFetch() // Restore mock fetch

  // =========================================================================
  // SCENARIO 11: Shiprocket API failure can be retried safely
  // =========================================================================
  console.log('\n--- Scenario 11: Shiprocket API Failure Can Be Retried Safely ---')
  const order11 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-11',
    payment: { status: 'paid', method: 'razorpay' },
    status: 'confirmed',
  })

  // First attempt: Shiprocket is down (503 Service Unavailable)
  global.fetch = (async (input: any) => {
    const url = String(input)
    if (url.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
    if (url.includes('/orders/create/adhoc')) {
      return new Response('Shiprocket Service Unavailable', { status: 503 })
    }
    return new Response('Not found', { status: 404 })
  }) as any

  const attempt1 = await triggerShipmentWorkflow(order11.orderId)
  assert(attempt1.success === false, 'First attempt failed safely')
  assert(order11.shiprocketOrder?.status === 'failed', 'Status recorded as failed')
  assert(order11.shiprocketOrder?.retryCount === 1, 'Retry count incremented to 1')
  assert(order11.payment.status === 'paid', 'Customer payment remains intact as paid')

  // Second attempt: Shiprocket is back online -> retryShipmentWorkflow succeeds
  global.fetch = createStandardMockFetch()
  const attempt2 = await retryShipmentWorkflow(order11.orderId)
  assert(attempt2.success === true, 'Retry succeeded once Shiprocket recovered')
  assert(order11.shiprocketOrder?.shipmentId === 992002, 'Shipment created and persisted on retry')
  assert(Boolean(order11.shiprocketOrder?.awbCode), 'AWB generated on retry')

  // =========================================================================
  // SCENARIO 12: Cancelled orders cannot be fulfilled
  // =========================================================================
  console.log('\n--- Scenario 12: Cancelled Orders Cannot Be Fulfilled ---')
  const order12 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-12',
    status: 'cancelled',
    payment: { status: 'paid', method: 'razorpay' },
  })

  const result12 = await triggerShipmentWorkflow(order12.orderId)
  assert(result12.success === false, 'Workflow rejected for cancelled order')
  assert(result12.message.includes('cancelled'), 'Rejection message explains order is cancelled')
  assert(order12.shiprocketOrder === undefined, 'No Shiprocket order created for cancelled order')

  const retry12 = await retryShipmentWorkflow(order12.orderId)
  assert(retry12.success === false, 'Admin retry rejected for cancelled order')

  // =========================================================================
  // SCENARIO 13: Zero-rupee checkout remains functional
  // =========================================================================
  console.log('\n--- Scenario 13: Zero-Rupee Checkout Bypass Remains Functional ---')
  const order13 = createMockOrder({
    orderId: 'KALA-ORD-SCENARIO-13',
    pricing: { subtotal: 400, discount: 400, shipping: 0, total: 0 },
    payment: { method: 'free', status: 'paid' },
    status: 'confirmed',
  })

  // Zero rupee orders bypass Razorpay payment and directly enter confirmed/paid state
  const result13 = await triggerShipmentWorkflow(order13.orderId)
  assert(result13.success === true, 'Zero-rupee order fulfills automatically without Razorpay')
  assert(order13.shiprocketOrder?.shipmentId === 992002, 'Shiprocket shipment created for zero-rupee order')
  assert(Boolean(order13.shiprocketOrder?.awbCode), 'AWB assigned for zero-rupee order')

  // =========================================================================
  // SCENARIO 14: Customer tracking displays persisted shipment data
  // =========================================================================
  console.log('\n--- Scenario 14: Customer Tracking & Webhook Sync ---')
  const awbForSync = order7.shiprocketOrder?.awbCode
  const webhookBody14 = {
    awb: awbForSync,
    current_status: 'OUT FOR DELIVERY',
    current_status_id: 17,
    current_location: 'Bilaspur Delivery Hub',
    scans: [
      {
        date: '2026-11-24 08:30:00',
        status: 'OUT FOR DELIVERY',
        activity: 'Package out for delivery with courier agent',
        location: 'Bilaspur Delivery Hub',
      },
    ],
  }

  const { req: req14, res: res14 } = createMockReqRes(webhookBody14, {}, {
    'x-api-key': 'mock_sr_webhook_token_999',
  })

  await handleShiprocketWebhook(req14, res14)
  assert(res14.getStatusCode() === 200, 'Shiprocket tracking webhook returned HTTP 200')
  assert(order7.status === 'out_for_delivery', 'Customer order status transitioned to out_for_delivery')
  assert(order7.shiprocketOrder?.status === 'out_for_delivery', 'Shiprocket shipmentStatus updated to out_for_delivery')
  assert(order7.shiprocketOrder?.trackingScans?.length === 1, 'Tracking scan added to history')
  assert(order7.shiprocketOrder?.trackingScans[0].activity.includes('out for delivery'), 'Activity details available for customer tracking UI')

  // =========================================================================
  // SCENARIO 15: Admin manual retry remains safe and idempotent
  // =========================================================================
  console.log('\n--- Scenario 15: Admin Manual Retry Safe and Idempotent ---')
  const { req: req15, res: res15 } = createMockReqRes({}, { orderId: order7.orderId })
  await retryOrderShipment(req15, res15)
  assert(res15.getStatusCode() === 200, 'Admin retry returns HTTP 200 for active shipment')
  assert(res15.getData()?.success === true, 'Returns success: true')
  assert(res15.getData()?.message.includes('already exists and is active'), 'Explains shipment is already active without duplication')
  assert(res15.getData()?.awbCode === awbForSync, 'Returns existing AWB code without regenerating')

  console.log('\n========================================================================')
  console.log(` RESULTS: ${passed} PASSED, ${failed} FAILED`)
  console.log('========================================================================')

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err)
  process.exit(1)
})
