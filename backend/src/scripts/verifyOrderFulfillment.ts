import assert from 'node:assert/strict'
import { connectDB } from '../config/db'
import { Order } from '../models/Order'
import mongoose from 'mongoose'
import { isShiprocketAutoFulfillmentEnabled } from '../config/shiprocketConfig'

async function verifyOrderAndFulfillmentState() {
  console.log('--- RUNNING ORDER VERIFICATION SUITE ---')
  
  // 1. Database Connection & Order Fetch
  await connectDB()
  const order = await Order.findOne({ orderId: 'KALA-20261123-30WL5V' }).lean()
  assert.ok(order, 'Order KALA-20261123-30WL5V must exist in MongoDB')
  
  // 2. Customer & Pricing Verification
  assert.strictEqual(order.customer.email, 'niraj01@gmail.com')
  assert.strictEqual(order.pricing?.total, 400, 'Order total must be 400')
  assert.strictEqual(order.payment?.status, 'paid', 'Payment status must be paid')
  assert.strictEqual(order.status, 'confirmed', 'Order status must be confirmed')
  
  // 3. Item & Image Verification
  assert.strictEqual(order.items.length, 1)
  const item = order.items[0]
  assert.strictEqual(item.productId, 'kala-bihari-story-premium-t-shirt')
  assert.strictEqual(item.image, 'kala-bihari-story-front.png')
  assert.strictEqual(item.price, 400)
  assert.strictEqual(item.quantity, 1)
  
  // 4. Shiprocket Safety Gate Verification
  const autoFulfillmentFlag = isShiprocketAutoFulfillmentEnabled()
  console.log(`Shiprocket Auto Fulfillment Enabled: ${autoFulfillmentFlag}`)
  assert.strictEqual(autoFulfillmentFlag, false, 'Auto-fulfillment flag must be false in localhost environment')
  
  // 5. Fulfillment State (Must be held / undefined)
  assert.strictEqual(order.shiprocketOrder, undefined, 'shiprocketOrder must be undefined because safety gate held the order')
  
  // 6. Tracking Integrity Logic Verification
  const sr = order.shiprocketOrder as any
  const rawAwb = sr?.awbCode || (order as any).tracking?.trackingNumber || ''
  const awbCode = rawAwb.trim()
  const courierName = (sr?.courierName || (order as any).tracking?.carrier || '').trim()
  const hasTrackingInfo = Boolean(awbCode || courierName)
  assert.strictEqual(hasTrackingInfo, false, 'hasTrackingInfo must be false when fulfillment has not started')
  
  console.log('✅ ALL LOCALHOST ORDER VERIFICATION ASSERTIONS PASSED!')
  await mongoose.disconnect()
}

verifyOrderAndFulfillmentState().catch((err) => {
  console.error('❌ Verification failed:', err)
  process.exit(1)
})
