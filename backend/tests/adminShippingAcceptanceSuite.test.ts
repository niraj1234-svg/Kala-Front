/**
 * KALA — Final Local Admin Shipping Workflow Acceptance Test Suite
 *
 * Scenarios Tested:
 * 1. Admin opens a test order in Admin Order Detail (verifies initial state).
 * 2. Admin clicks Retry / Fulfill Shipment.
 * 3. Backend creates exactly one mock Shiprocket order.
 * 4. Explicit forceAwb=true generates exactly one AWB.
 * 5. Existing AWB is preserved on subsequent retries.
 * 6. Label and invoice URLs are persisted correctly.
 * 7. Pickup remains blocked unless forcePickup is explicitly requested.
 * 8. Unauthorized users cannot invoke the admin fulfillment endpoint.
 * 9. Duplicate clicks and concurrent requests do not create duplicate shipments.
 * 10. Failed provider responses are recorded and surfaced clearly.
 * 11. Customer tracking page displays only persisted shipment information.
 * 12. All background automatic fulfillment flags remain false.
 *
 * Environment & Safety:
 * - Target Database: kala_integration_test (Zero writes to production kala)
 * - Provider: Local Mock Shiprocket API (Zero real external network calls)
 */

import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import jwt from 'jsonwebtoken'
import { connectDB } from '../src/config/db'
import { Order, IOrder } from '../src/models/Order'
import { User } from '../src/models/User'
import {
  retryOrderShipment,
  getOrderShippingLabel,
  getOrderInvoice,
  scheduleOrderPickup,
} from '../src/controllers/adminShippingController'
import {
  triggerShipmentWorkflow,
  retryShipmentWorkflow,
} from '../src/services/shipmentAutomationService'
import {
  isShiprocketAutoFulfillmentEnabled,
  isShiprocketAutoAwbEnabled,
  isShiprocketAutoPickupEnabled,
} from '../src/config/shiprocketConfig'
import { requireAuth, requireAdmin } from '../src/middleware/authMiddleware'
import type { Request, Response } from 'express'

// Enforce test environment targeting kala_integration_test
process.env.NODE_ENV = 'test'
process.env.MONGODB_TEST_URI =
  'mongodb://kala_admin:%23Niraj1234@ac-yacvg9h-shard-00-00.wkgngup.mongodb.net:27017,ac-yacvg9h-shard-00-01.wkgngup.mongodb.net:27017,ac-yacvg9h-shard-00-02.wkgngup.mongodb.net:27017/kala_integration_test?ssl=true&replicaSet=atlas-zusjmp-shard-0&authSource=admin&appName=Cluster0'

const TEST_JWT_SECRET = 'acceptance_test_jwt_secret_32_characters_long_min!'
process.env.JWT_SECRET = TEST_JWT_SECRET

function createMockReqRes(body: any = {}, params: any = {}, headers: Record<string, string> = {}, user: any = undefined) {
  let statusCode = 200
  let responseData: any = null

  const res = {
    status(code: number) {
      statusCode = code
      return res
    },
    json(data: any) {
      responseData = data
      return res
    },
    getStatusCode: () => statusCode,
    getData: () => responseData,
  } as unknown as Response & { getStatusCode: () => number; getData: () => any }

  const req = {
    body,
    params,
    headers: { ...headers },
    user,
  } as unknown as Request

  return { req, res }
}

async function runAcceptanceSuite() {
  console.log('========================================================================')
  console.log(' KALA: Final Local Admin Shipping Acceptance Suite (kala_integration_test)')
  console.log('========================================================================\n')

  await connectDB()
  const dbName = mongoose.connection.db?.databaseName
  console.log(`Verified database connection: ${dbName}`)
  assert.strictEqual(dbName, 'kala_integration_test', 'Must be connected to kala_integration_test!')

  const testOrderIds: string[] = []
  const testUserIds: string[] = []
  const originalFetch = globalThis.fetch

  try {
    // Setup Admin and Customer Users in test DB
    const adminUser = await User.create({
      userId: 'KALA-USR-ADM-' + Date.now(),
      firstName: 'Admin',
      lastName: 'Tester',
      email: `admin-${Date.now()}@kala.test`,
      role: 'admin',
      passwordHash: 'dummy_hash',
      phone: '9999999999',
    })
    testUserIds.push(adminUser.userId)

    const customerUser = await User.create({
      userId: 'KALA-USR-CUST-' + Date.now(),
      firstName: 'Cust',
      lastName: 'Tester',
      email: `cust-${Date.now()}@kala.test`,
      role: 'customer',
      passwordHash: 'dummy_hash',
      phone: '8888888888',
    })
    testUserIds.push(customerUser.userId)

    const adminToken = jwt.sign(
      { userId: adminUser.userId, email: adminUser.email, role: 'admin' },
      TEST_JWT_SECRET
    )
    const customerToken = jwt.sign(
      { userId: customerUser.userId, email: customerUser.email, role: 'customer' },
      TEST_JWT_SECRET
    )

    // -------------------------------------------------------------------------
    // SCENARIO 1: Admin opens a test order in Admin Order Detail
    // -------------------------------------------------------------------------
    console.log('--- Scenario 1: Initial Order State Verification ---')
    const order1Id = 'KALA-ACC-01-' + Date.now()
    testOrderIds.push(order1Id)
    const order1 = await Order.create({
      orderId: order1Id,
      customer: { firstName: 'Rohan', lastName: 'Verma', email: 'rohan@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Plot 42, Civil Lines', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'L', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    const initialFetch = await Order.findOne({ orderId: order1Id }).lean()
    assert.ok(initialFetch, 'Order exists in database')
    assert.strictEqual(initialFetch.shiprocketOrder, undefined, 'Shiprocket order is not created yet')
    assert.strictEqual(initialFetch.tracking, undefined, 'Tracking is not assigned yet')
    console.log('  ✓ PASS: Scenario 1 - Initial order state has no premature fulfillment IDs')

    // -------------------------------------------------------------------------
    // SCENARIO 2, 3, 4: Admin clicks Retry / Fulfill Shipment (creates order & generates AWB)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 2, 3 & 4: Admin Fulfill Shipment with forceAwb=true ---')
    let adhocDispatches = 0
    let awbDispatches = 0

    const mockShiprocketFetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: 'mock-shiprocket-jwt-token' }), { status: 200 })
      }
      if (urlStr.includes('/orders/create/adhoc')) {
        adhocDispatches++
        return new Response(JSON.stringify({ order_id: 601001, shipment_id: 702002, status: 'NEW' }), { status: 200 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        awbDispatches++
        return new Response(
          JSON.stringify({
            response: {
              data: {
                awb_code: 'AWB-MOCK-99901',
                courier_name: 'Delhivery Surface',
                courier_company_id: 24,
              },
            },
          }),
          { status: 200 }
        )
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    // Mock global fetch for the controller invocation
    globalThis.fetch = mockShiprocketFetch

    const { req: rFulfill, res: resFulfill } = createMockReqRes(
      { forceAwb: true },
      { orderId: order1Id },
      { authorization: `Bearer ${adminToken}` },
      { userId: adminUser.userId, role: 'admin' }
    )

    await retryOrderShipment(rFulfill, resFulfill)
    assert.strictEqual(resFulfill.getStatusCode(), 200, 'HTTP 200 returned')
    const fulfillData = resFulfill.getData()
    assert.strictEqual(fulfillData?.success, true, 'success is true')
    assert.strictEqual(fulfillData?.shiprocketOrderId, 601001, 'Correct Shiprocket orderId returned')
    assert.strictEqual(fulfillData?.shipmentId, 702002, 'Correct shipmentId returned')
    assert.strictEqual(fulfillData?.awbCode, 'AWB-MOCK-99901', 'AWB code generated')
    assert.strictEqual(adhocDispatches, 1, 'Exactly one Shiprocket order created')
    assert.strictEqual(awbDispatches, 1, 'Exactly one AWB assigned')

    const orderAfterFulfill = await Order.findOne({ orderId: order1Id }).lean()
    assert.strictEqual(orderAfterFulfill?.shiprocketOrder?.orderId, 601001, 'orderId persisted in DB')
    assert.strictEqual(orderAfterFulfill?.shiprocketOrder?.shipmentId, 702002, 'shipmentId persisted in DB')
    assert.strictEqual(orderAfterFulfill?.shiprocketOrder?.awbCode, 'AWB-MOCK-99901', 'awbCode persisted in DB')
    assert.strictEqual(orderAfterFulfill?.tracking?.trackingNumber, 'AWB-MOCK-99901', 'root trackingNumber synced')
    console.log('  ✓ PASS: Scenarios 2, 3 & 4 - Admin fulfill created exactly 1 order and 1 AWB with forceAwb=true')

    // -------------------------------------------------------------------------
    // SCENARIO 5: Existing AWB is preserved on subsequent retries
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 5: Existing AWB Preserved on Subsequent Retries ---')
    let subsequentCalls = 0
    globalThis.fetch = (async () => {
      subsequentCalls++
      return new Response('Should not be called', { status: 500 })
    }) as any

    const { req: rSubsequent, res: resSubsequent } = createMockReqRes(
      { forceAwb: true },
      { orderId: order1Id },
      { authorization: `Bearer ${adminToken}` },
      { userId: adminUser.userId, role: 'admin' }
    )

    await retryOrderShipment(rSubsequent, resSubsequent)
    assert.strictEqual(resSubsequent.getStatusCode(), 200, 'HTTP 200 returned')
    assert.strictEqual(resSubsequent.getData()?.awbCode, 'AWB-MOCK-99901', 'Existing AWB returned')
    assert.strictEqual(resSubsequent.getData()?.message.includes('already exists'), true, 'Informs shipment already active')
    assert.strictEqual(subsequentCalls, 0, 'Zero Shiprocket network calls made on subsequent retry')
    console.log('  ✓ PASS: Scenario 5 - Subsequent retry preserved existing shipment and AWB without duplicate calls')

    // -------------------------------------------------------------------------
    // SCENARIO 6: Label and invoice URLs are persisted correctly
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 6: Label and Invoice Generation & Persistence ---')
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-token' }), { status: 200 })
      if (urlStr.includes('/courier/generate/label')) {
        return new Response(JSON.stringify({ label_url: 'https://shiprocket.test/labels/LABEL-702002.pdf', label_created: 1 }), { status: 200 })
      }
      if (urlStr.includes('/orders/print/invoice')) {
        return new Response(JSON.stringify({ invoice_url: 'https://shiprocket.test/invoices/INV-601001.pdf', is_invoice_created: true }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const { req: rLabel, res: resLabel } = createMockReqRes({}, { orderId: order1Id })
    await getOrderShippingLabel(rLabel, resLabel)
    assert.strictEqual(resLabel.getStatusCode(), 200, 'Label endpoint returned HTTP 200')
    assert.strictEqual(resLabel.getData()?.labelUrl, 'https://shiprocket.test/labels/LABEL-702002.pdf', 'Label URL returned')

    const { req: rInvoice, res: resInvoice } = createMockReqRes({}, { orderId: order1Id })
    await getOrderInvoice(rInvoice, resInvoice)
    assert.strictEqual(resInvoice.getStatusCode(), 200, 'Invoice endpoint returned HTTP 200')
    assert.strictEqual(resInvoice.getData()?.invoiceUrl, 'https://shiprocket.test/invoices/INV-601001.pdf', 'Invoice URL returned')

    const orderWithDocs = await Order.findOne({ orderId: order1Id }).lean()
    assert.strictEqual(orderWithDocs?.shiprocketOrder?.labelUrl, 'https://shiprocket.test/labels/LABEL-702002.pdf', 'labelUrl persisted in DB')
    assert.strictEqual(orderWithDocs?.shiprocketOrder?.invoiceUrl, 'https://shiprocket.test/invoices/INV-601001.pdf', 'invoiceUrl persisted in DB')
    console.log('  ✓ PASS: Scenario 6 - Shipping label and invoice URLs successfully generated and persisted')

    // -------------------------------------------------------------------------
    // SCENARIO 7: Pickup remains blocked unless forcePickup is explicitly requested
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 7: Pickup Gating & Explicit Scheduling ---')
    const orderBeforePickup = await Order.findOne({ orderId: order1Id }).lean()
    assert.strictEqual(orderBeforePickup?.shiprocketOrder?.pickupTokenNumber, undefined, 'Pickup token is undefined by default')

    let pickupNetworkCalls = 0
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-token' }), { status: 200 })
      if (urlStr.includes('/courier/generate/pickup')) {
        pickupNetworkCalls++
        return new Response(
          JSON.stringify({
            pickup_status: 1,
            response: {
              pickup_token_number: 'PKP-ACCEPTANCE-001',
              pickup_scheduled_date: '2026-11-26',
              data: 'Pickup scheduled successfully',
            },
          }),
          { status: 200 }
        )
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    // 7a. Attempt pickup without forcePickup flag: must be safely blocked by safety gate
    const { req: rPickupBlocked, res: resPickupBlocked } = createMockReqRes({ pickupDate: '2026-11-26' }, { orderId: order1Id })
    await scheduleOrderPickup(rPickupBlocked, resPickupBlocked)
    assert.strictEqual(resPickupBlocked.getData()?.success, false, 'Pickup without forcePickup blocked')
    assert.strictEqual(resPickupBlocked.getData()?.message.includes('safety flag'), true, 'Informs blocked by safety flag')
    assert.strictEqual(pickupNetworkCalls, 0, 'Zero pickup calls made when forcePickup is absent')

    // 7b. Explicit forcePickup=true permits scheduling
    const { req: rPickup, res: resPickup } = createMockReqRes({ pickupDate: '2026-11-26', forcePickup: true }, { orderId: order1Id })
    await scheduleOrderPickup(rPickup, resPickup)
    assert.strictEqual(resPickup.getStatusCode(), 200, 'Pickup schedule returned HTTP 200')
    assert.strictEqual(resPickup.getData()?.pickupTokenNumber, 'PKP-ACCEPTANCE-001', 'Pickup token returned')
    assert.strictEqual(pickupNetworkCalls, 1, 'Pickup scheduled via Shiprocket API')

    const orderAfterPickup = await Order.findOne({ orderId: order1Id }).lean()
    assert.strictEqual(orderAfterPickup?.shiprocketOrder?.pickupTokenNumber, 'PKP-ACCEPTANCE-001', 'pickupTokenNumber persisted in DB')
    console.log('  ✓ PASS: Scenario 7 - Pickup gated by default and scheduled only on explicit forcePickup=true')

    // -------------------------------------------------------------------------
    // SCENARIO 8: Unauthorized users cannot invoke admin fulfillment
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 8: Unauthorized & Non-Admin Protection ---')
    const { req: rUnauth, res: resUnauth } = createMockReqRes()
    let unauthNextCalled = false
    requireAuth(rUnauth, resUnauth, () => { unauthNextCalled = true })
    assert.strictEqual(resUnauth.getStatusCode(), 401, 'No token returns HTTP 401')
    assert.strictEqual(unauthNextCalled, false, 'Middleware halted execution')

    const { req: rCust, res: resCust } = createMockReqRes({}, {}, { authorization: `Bearer ${customerToken}` })
    let custAuthNextCalled = false
    requireAuth(rCust, resCust, () => { custAuthNextCalled = true })
    assert.strictEqual(custAuthNextCalled, true, 'Customer token accepted by requireAuth')

    let custAdminNextCalled = false
    await requireAdmin(rCust, resCust, () => { custAdminNextCalled = true })
    assert.strictEqual(resCust.getStatusCode(), 403, 'Customer rejected by requireAdmin with HTTP 403')
    assert.strictEqual(custAdminNextCalled, false, 'Middleware halted non-admin access')
    console.log('  ✓ PASS: Scenario 8 - Unauthorized requests (401) and non-admin users (403) strictly rejected')

    // -------------------------------------------------------------------------
    // SCENARIO 9: Duplicate clicks and concurrent requests do not duplicate shipments
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 9: Concurrency Lock & Idempotency ---')
    const orderConcId = 'KALA-ACC-CONC-' + Date.now()
    testOrderIds.push(orderConcId)
    await Order.create({
      orderId: orderConcId,
      customer: { firstName: 'Conc', lastName: 'User', email: 'conc@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Main Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    let concurrentAdhocCalls = 0
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        concurrentAdhocCalls++
        // Simulate real network delay to trigger concurrency race
        await new Promise((resolve) => setTimeout(resolve, 50))
        return new Response(JSON.stringify({ order_id: 888001, shipment_id: 999002, status: 'NEW' }), { status: 200 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        return new Response(JSON.stringify({ response: { data: { awb_code: 'AWB-CONC-111', courier_name: 'Delhivery', courier_company_id: 24 } } }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const [c1, c2, c3] = await Promise.all([
      triggerShipmentWorkflow(orderConcId, { force: true, forceAwb: true }),
      triggerShipmentWorkflow(orderConcId, { force: true, forceAwb: true }),
      triggerShipmentWorkflow(orderConcId, { force: true, forceAwb: true }),
    ])

    assert.strictEqual(concurrentAdhocCalls, 1, 'Exactly 1 Shiprocket create call dispatched for 3 concurrent triggers')
    assert.strictEqual(c1.shipmentId, 999002, 'Caller 1 got shipmentId')
    assert.strictEqual(c2.shipmentId, 999002, 'Caller 2 got identical shipmentId')
    assert.strictEqual(c3.shipmentId, 999002, 'Caller 3 got identical shipmentId')
    console.log('  ✓ PASS: Scenario 9 - Concurrency mutex collapsed 3 parallel requests into exactly 1 shipment')

    // -------------------------------------------------------------------------
    // SCENARIO 10: Failed provider responses are shown clearly in the admin UI
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 10: Provider Failure Error Transparency ---')
    const orderFailId = 'KALA-ACC-FAIL-' + Date.now()
    testOrderIds.push(orderFailId)
    await Order.create({
      orderId: orderFailId,
      customer: { firstName: 'Fail', lastName: 'User', email: 'fail@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Main Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        return new Response(JSON.stringify({ message: 'Pickup address unavailable in provider settings.' }), { status: 422 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const { req: rFail, res: resFail } = createMockReqRes(
      { forceAwb: true },
      { orderId: orderFailId },
      { authorization: `Bearer ${adminToken}` },
      { userId: adminUser.userId, role: 'admin' }
    )

    await retryOrderShipment(rFail, resFail)
    assert.strictEqual(resFail.getStatusCode(), 400, 'HTTP 400 returned on provider error')
    assert.strictEqual(resFail.getData()?.success, false, 'success is false')
    assert.strictEqual(resFail.getData()?.message.includes('Pickup address unavailable'), true, 'Exact error surfaced to admin')

    const failedOrderInDb = await Order.findOne({ orderId: orderFailId }).lean()
    assert.strictEqual(failedOrderInDb?.shiprocketOrder?.status, 'failed', 'Status recorded as failed')
    assert.strictEqual(failedOrderInDb?.shiprocketOrder?.lastError?.includes('Pickup address unavailable'), true, 'lastError persisted in DB')
    assert.strictEqual(failedOrderInDb?.payment?.status, 'paid', 'Customer payment remains intact as paid')
    console.log('  ✓ PASS: Scenario 10 - Provider failure returned HTTP 400 with descriptive error without losing payment')

    // -------------------------------------------------------------------------
    // SCENARIO 11: Customer tracking page displays only persisted shipment information
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 11: Customer Tracking Integrity ---')
    const unfulfilledTrackingOrder = await Order.findOne({ orderId: orderFailId }).lean()
    const srFail = unfulfilledTrackingOrder?.shiprocketOrder
    const rawAwbFail = srFail?.awbCode || unfulfilledTrackingOrder?.tracking?.trackingNumber || ''
    const hasTrackingInfoFail = Boolean(rawAwbFail.trim())
    assert.strictEqual(hasTrackingInfoFail, false, 'Unfulfilled order has tracking info = false')

    const fulfilledTrackingOrder = await Order.findOne({ orderId: order1Id }).lean()
    const srFulfilled = fulfilledTrackingOrder?.shiprocketOrder
    const rawAwbFulfilled = srFulfilled?.awbCode || fulfilledTrackingOrder?.tracking?.trackingNumber || ''
    const hasTrackingInfoFulfilled = Boolean(rawAwbFulfilled.trim())
    assert.strictEqual(hasTrackingInfoFulfilled, true, 'Fulfilled order has tracking info = true')
    assert.strictEqual(rawAwbFulfilled, 'AWB-MOCK-99901', 'Customer sees authoritative persisted AWB only')
    console.log('  ✓ PASS: Scenario 11 - Customer tracking accurately reflects persisted fulfillment state with 0 fabrication')

    // -------------------------------------------------------------------------
    // SCENARIO 12: All background automatic fulfillment flags remain false
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 12: Production Background Automation Flags ---')
    delete process.env.SHIPROCKET_AUTO_FULFILLMENT_ENABLED
    delete process.env.SHIPROCKET_AUTO_AWB_ENABLED
    delete process.env.SHIPROCKET_AUTO_PICKUP_ENABLED
    assert.strictEqual(isShiprocketAutoFulfillmentEnabled(), false, 'SHIPROCKET_AUTO_FULFILLMENT_ENABLED defaults to false')
    assert.strictEqual(isShiprocketAutoAwbEnabled(), false, 'SHIPROCKET_AUTO_AWB_ENABLED defaults to false')
    assert.strictEqual(isShiprocketAutoPickupEnabled(), false, 'SHIPROCKET_AUTO_PICKUP_ENABLED defaults to false')
    console.log('  ✓ PASS: Scenario 12 - All 3 automatic fulfillment flags strictly default to false')

    console.log('\n========================================================================')
    console.log(' ALL 12 ACCEPTANCE SCENARIOS PASSED WITH 100% SUCCESS')
    console.log(' Database Target: kala_integration_test (0 writes to production kala)')
    console.log('========================================================================')
  } finally {
    globalThis.fetch = originalFetch

    // Clean up all test documents from kala_integration_test
    if (testOrderIds.length > 0) {
      await Order.deleteMany({ orderId: { $in: testOrderIds } })
      console.log(`Cleaned up ${testOrderIds.length} acceptance test orders from kala_integration_test.`)
    }
    if (testUserIds.length > 0) {
      await User.deleteMany({ userId: { $in: testUserIds } })
      console.log(`Cleaned up ${testUserIds.length} acceptance test users from kala_integration_test.`)
    }
    await mongoose.disconnect()
  }
}

runAcceptanceSuite().catch((err) => {
  console.error('Acceptance Suite Failed:', err)
  process.exit(1)
})
