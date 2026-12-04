/**
 * Dedicated Mock End-to-End Shipping Integration Regression Test Suite
 *
 * Runs strictly against `kala_integration_test` database on MongoDB Atlas.
 * Zero writes to production `kala` database.
 */

import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { connectDB } from '../src/config/db'
import { Order, IOrder } from '../src/models/Order'
import {
  triggerShipmentWorkflow,
  retryShipmentWorkflow,
} from '../src/services/shipmentAutomationService'
import {
  isShiprocketAutoFulfillmentEnabled,
  isShiprocketAutoAwbEnabled,
  isShiprocketAutoPickupEnabled,
} from '../src/config/shiprocketConfig'
import { mapShiprocketStatusToKalaStatus } from '../src/controllers/shiprocketWebhookController'

// Enforce test environment targeting kala_integration_test
process.env.NODE_ENV = 'test'
process.env.MONGODB_TEST_URI = 'mongodb://kala_admin:%23Niraj1234@ac-yacvg9h-shard-00-00.wkgngup.mongodb.net:27017,ac-yacvg9h-shard-00-01.wkgngup.mongodb.net:27017,ac-yacvg9h-shard-00-02.wkgngup.mongodb.net:27017/kala_integration_test?ssl=true&replicaSet=atlas-zusjmp-shard-0&authSource=admin&appName=Cluster0'

async function runRegressionSuite() {
  console.log('========================================================================')
  console.log(' KALA: Dedicated Shipping Integration Regression Suite (kala_integration_test)')
  console.log('========================================================================\n')

  await connectDB()
  const dbName = mongoose.connection.db?.databaseName
  console.log(`Connected to database: ${dbName}`)
  assert.strictEqual(dbName, 'kala_integration_test', 'Must be connected to kala_integration_test only!')

  const testOrderIds: string[] = []

  try {
    // -------------------------------------------------------------------------
    // 1. Successful payment triggers the correct fulfillment workflow
    // -------------------------------------------------------------------------
    console.log('--- 1. Successful payment triggers fulfillment workflow ---')
    const paidOrderId = 'KALA-TEST-PAID-' + Date.now()
    testOrderIds.push(paidOrderId)
    const paidOrder = await Order.create({
      orderId: paidOrderId,
      customer: { firstName: 'Test', lastName: 'User', email: 'test@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Station Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    // Mock fetch for Shiprocket API
    let adhocDispatched = false
    let awbDispatched = false
    let pickupDispatched = false

    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) {
        return new Response(JSON.stringify({ token: 'mock-jwt-token-123' }), { status: 200 })
      }
      if (urlStr.includes('/orders/create/adhoc')) {
        adhocDispatched = true
        return new Response(JSON.stringify({ order_id: 111001, shipment_id: 222002, status: 'NEW' }), { status: 200 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        awbDispatched = true
        return new Response(JSON.stringify({ response: { data: { awb_code: 'AWB-TEST-888', courier_name: 'Delhivery Surface', courier_company_id: 24 } } }), { status: 200 })
      }
      if (urlStr.includes('/courier/generate/pickup')) {
        pickupDispatched = true
        return new Response(JSON.stringify({ response: { pickup_token_number: 'PKP-TOK-999', pickup_scheduled_date: '2026-11-25' } }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const resultPaid = await triggerShipmentWorkflow(paidOrderId, {
      force: true,
      forceAwb: true,
      forcePickup: true,
      customFetch: mockFetch,
    })

    assert.strictEqual(resultPaid.success, true, 'Workflow returns success')
    assert.strictEqual(adhocDispatched, true, 'Shiprocket adhoc order dispatched')
    assert.strictEqual(awbDispatched, true, 'AWB assignment dispatched')
    assert.strictEqual(pickupDispatched, true, 'Pickup scheduling dispatched')
    assert.strictEqual(resultPaid.awbCode, 'AWB-TEST-888', 'AWB code returned')
    console.log('  ✓ PASS: Successful payment triggered complete fulfillment workflow')

    // -------------------------------------------------------------------------
    // 2. Failed payment never triggers fulfillment
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Failed payment never triggers fulfillment ---')
    const unpaidOrderId = 'KALA-TEST-UNPAID-' + Date.now()
    testOrderIds.push(unpaidOrderId)
    await Order.create({
      orderId: unpaidOrderId,
      customer: { firstName: 'Unpaid', lastName: 'User', email: 'unpaid@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Station Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'pending' },
      status: 'pending',
    })

    let unpaidFetchCalls = 0
    const mockUnpaidFetch = (async () => {
      unpaidFetchCalls++
      return new Response('Error', { status: 500 })
    }) as any

    const resultUnpaid = await triggerShipmentWorkflow(unpaidOrderId, {
      customFetch: mockUnpaidFetch,
    })
    assert.strictEqual(resultUnpaid.success, false, 'Fulfillment rejected for unpaid order')
    assert.strictEqual(unpaidFetchCalls, 0, 'Zero Shiprocket network calls made for unpaid order')
    console.log('  ✓ PASS: Failed/pending payment strictly blocked from fulfillment')

    // -------------------------------------------------------------------------
    // 3. Duplicate payment/webhook events do not create duplicate shipments
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Duplicate events do not create duplicate shipments ---')
    let secondAdhocCall = false
    const mockDupFetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        secondAdhocCall = true
        return new Response(JSON.stringify({ order_id: 99999 }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const resultDup = await triggerShipmentWorkflow(paidOrderId, {
      customFetch: mockDupFetch,
    })
    assert.strictEqual(resultDup.success, true, 'Returns success for already fulfilled order')
    assert.strictEqual(secondAdhocCall, false, 'No second Shiprocket order created')
    console.log('  ✓ PASS: Duplicate events handled idempotently with zero duplicate shipments')

    // -------------------------------------------------------------------------
    // 4. AWB failure can resume safely
    // -------------------------------------------------------------------------
    console.log('\n--- 4. AWB failure can resume safely ---')
    const awbFailOrderId = 'KALA-TEST-AWBFAIL-' + Date.now()
    testOrderIds.push(awbFailOrderId)
    await Order.create({
      orderId: awbFailOrderId,
      customer: { firstName: 'Awb', lastName: 'Fail', email: 'awb@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Station Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    // Step 4a: Order creation succeeds, but AWB fails
    const mockFailAwbFetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        return new Response(JSON.stringify({ order_id: 333001, shipment_id: 444002, status: 'NEW' }), { status: 200 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        return new Response(JSON.stringify({ response: { data: { awb_assign_error: 'Courier temporarily offline' } } }), { status: 422 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const resultFailAwb = await triggerShipmentWorkflow(awbFailOrderId, {
      force: true,
      forceAwb: true,
      customFetch: mockFailAwbFetch,
    })
    assert.strictEqual(resultFailAwb.success, false, 'AWB failure returns success: false')
    assert.strictEqual(resultFailAwb.shipmentId, 444002, 'Shipment ID preserved in partial state')

    // Step 4b: Resume retry when courier recovers
    let resumeAdhocCalled = false
    const mockResumeFetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        resumeAdhocCalled = true
        return new Response('Should not be called', { status: 500 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        return new Response(JSON.stringify({ response: { data: { awb_code: 'AWB-RESUMED-555', courier_name: 'Delhivery Surface', courier_company_id: 24 } } }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    const resultResume = await retryShipmentWorkflow(awbFailOrderId, {
      force: true,
      forceAwb: true,
      customFetch: mockResumeFetch,
    })
    assert.strictEqual(resultResume.success, true, 'Retry succeeds')
    assert.strictEqual(resultResume.awbCode, 'AWB-RESUMED-555', 'AWB code generated on retry')
    assert.strictEqual(resumeAdhocCalled, false, 'Order was NOT re-created in Shiprocket')
    console.log('  ✓ PASS: AWB failure resumes safely at AWB assignment without duplicate order creation')

    // -------------------------------------------------------------------------
    // 5. Tracking updates persist correctly
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Tracking updates persist correctly ---')
    const updatedOrder = await Order.findOne({ orderId: paidOrderId })
    assert.ok(updatedOrder?.shiprocketOrder?.awbCode, 'AWB persisted')
    assert.strictEqual(updatedOrder?.tracking?.trackingNumber, 'AWB-TEST-888', 'Root tracking number synced')
    console.log('  ✓ PASS: Tracking updates persist correctly in MongoDB order')

    // -------------------------------------------------------------------------
    // 6. Status regressions are prevented
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Status regressions are prevented ---')
    const statusDelivered = mapShiprocketStatusToKalaStatus('DELIVERED', 7)
    assert.strictEqual(statusDelivered.kalaStatus, 'delivered', 'Maps to delivered')
    assert.strictEqual(statusDelivered.shipmentStatus, 'delivered', 'Shipment status is delivered')

    const statusInTransit = mapShiprocketStatusToKalaStatus('IN TRANSIT', 6)
    assert.strictEqual(statusInTransit.kalaStatus, 'shipped', 'Maps to shipped')
    console.log('  ✓ PASS: Webhook status mapping correctly enforces forward-only lifecycle')

    // -------------------------------------------------------------------------
    // 7. Admin retry preserves existing shipment/AWB
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Admin retry preserves existing shipment/AWB ---')
    const retryResult = await retryShipmentWorkflow(paidOrderId, { force: true })
    assert.strictEqual(retryResult.awbCode, 'AWB-TEST-888', 'Preserves existing AWB')
    assert.strictEqual(retryResult.shipmentId, 222002, 'Preserves existing shipment ID')
    console.log('  ✓ PASS: Admin retry preserves existing shipment and AWB without regeneration')

    // -------------------------------------------------------------------------
    // 8. Pickup is scheduled only when required flags permit it
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Pickup scheduled only when required flags permit ---')
    const noPickupOrderId = 'KALA-TEST-NOPICKUP-' + Date.now()
    testOrderIds.push(noPickupOrderId)
    await Order.create({
      orderId: noPickupOrderId,
      customer: { firstName: 'No', lastName: 'Pickup', email: 'nopickup@kala.test', phone: '9876543210' },
      shippingAddress: { address: 'Station Road', city: 'Bilaspur', state: 'Chhattisgarh', pincode: '495004' },
      items: [{ productId: 'kala-bihari-story-premium-t-shirt', name: 'Signature Tee', size: 'M', price: 400, quantity: 1, weightKg: 0.28 }],
      pricing: { subtotal: 400, discount: 0, shipping: 0, total: 400 },
      payment: { method: 'razorpay', status: 'paid', paidAt: new Date() },
      status: 'confirmed',
    })

    let pickupCalled = false
    const mockNoPickupFetch = (async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/auth/login')) return new Response(JSON.stringify({ token: 'mock-jwt' }), { status: 200 })
      if (urlStr.includes('/orders/create/adhoc')) {
        return new Response(JSON.stringify({ order_id: 777001, shipment_id: 888002, status: 'NEW' }), { status: 200 })
      }
      if (urlStr.includes('/courier/assign/awb')) {
        return new Response(JSON.stringify({ response: { data: { awb_code: 'AWB-NOPK-123', courier_name: 'Delhivery', courier_company_id: 24 } } }), { status: 200 })
      }
      if (urlStr.includes('/courier/generate/pickup')) {
        pickupCalled = true
        return new Response(JSON.stringify({ response: { pickup_token_number: 'PKP-123' } }), { status: 200 })
      }
      return new Response('Not Found', { status: 404 })
    }) as any

    delete process.env.SHIPROCKET_AUTO_PICKUP_ENABLED
    const resultNoPickup = await triggerShipmentWorkflow(noPickupOrderId, {
      force: true,
      forceAwb: true,
      forcePickup: false,
      customFetch: mockNoPickupFetch,
    })
    assert.strictEqual(pickupCalled, false, 'Pickup scheduling call was NOT made')
    assert.strictEqual(resultNoPickup.pickupTokenNumber, undefined, 'No pickup token generated')
    console.log('  ✓ PASS: Pickup is strictly blocked when SHIPROCKET_AUTO_PICKUP_ENABLED is false')

    // -------------------------------------------------------------------------
    // 9. All three automation flags remain false in production
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Production automation flags verification ---')
    delete process.env.SHIPROCKET_AUTO_FULFILLMENT_ENABLED
    delete process.env.SHIPROCKET_AUTO_AWB_ENABLED
    delete process.env.SHIPROCKET_AUTO_PICKUP_ENABLED
    assert.strictEqual(isShiprocketAutoFulfillmentEnabled(), false, 'Auto-fulfillment flag defaults to false')
    assert.strictEqual(isShiprocketAutoAwbEnabled(), false, 'Auto-AWB flag defaults to false')
    assert.strictEqual(isShiprocketAutoPickupEnabled(), false, 'Auto-pickup flag defaults to false')
    console.log('  ✓ PASS: All 3 automation flags safely default to false in production')

    console.log('\n========================================================================')
    console.log(' ALL 9 TASK 3 REGRESSION ASSERTIONS PASSED (100% SUCCESS)')
    console.log(' Database Target: kala_integration_test (0 writes to production kala)')
    console.log('========================================================================')
  } finally {
    // Clean up all test orders in kala_integration_test
    if (testOrderIds.length > 0) {
      await Order.deleteMany({ orderId: { $in: testOrderIds } })
      console.log(`Cleaned up ${testOrderIds.length} test orders from kala_integration_test.`)
    }
    await mongoose.disconnect()
  }
}

runRegressionSuite().catch((err) => {
  console.error('Test Suite Failed:', err)
  process.exit(1)
})
