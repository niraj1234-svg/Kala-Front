import { Request, Response } from 'express'
import crypto from 'crypto'
import {
  getRazorpayClient,
  getRazorpayKeySecret,
  getRazorpayKeyId,
  getMaskedKey,
  testRazorpayConnection,
} from '../config/razorpay'
import { Order } from '../models/Order'
import { getAuthenticatedUser, AuthResult } from '../middleware/authMiddleware'
import { sendOrderPaidNotifications } from '../services/notificationService'
import { triggerShipmentWorkflow } from '../services/shipmentAutomationService'

/**
 * Verifies that the requester has legitimate ownership over the KALA order.
 * - Customer must be authenticated.
 * - Order must belong to the authenticated customer (by userId or matching verified customer email).
 * - No client-provided query parameters or body parameters are trusted for identity.
 */
function verifyOrderOwnership(order: any, auth: AuthResult): { allowed: boolean; message?: string } {
  if (!auth.user || !auth.user.userId) {
    return { allowed: false, message: 'Authentication required: Please log in to continue.' }
  }

  const isOwnerByUserId = Boolean(order.userId && order.userId === auth.user.userId)
  const isOwnerByEmail = Boolean(
    order.customer?.email &&
    order.customer.email.trim().toLowerCase() === auth.user.email.trim().toLowerCase()
  )

  if (!isOwnerByUserId && !isOwnerByEmail) {
    return { allowed: false, message: 'Access denied: You do not have permission to access or pay for this order.' }
  }

  return { allowed: true }
}

/**
 * POST /api/create-order
 * or POST /api/payment/create-order
 *
 * Creates a Razorpay order for Standard Web Checkout.
 * Accepts:
 * 1. Standard Razorpay payload: { amount (paise), currency, receipt, notes }
 * 2. KALA e-commerce payload: { orderId } (amount authoritatively derived from MongoDB Order.pricing.total)
 *
 * Returns:
 * { order_id, amount, currency, receipt, key_id, success: true }
 */
export const createRazorpayOrder = async (req: Request, res: Response): Promise<void> => {
  let numericAmount = 0
  let validCurrency = 'INR'
  let cleanReceipt = ''
  let existingOrder: any = null

  try {
    const { orderId, amount, currency, receipt, notes } = req.body

    // Check optional authentication state
    const auth = getAuthenticatedUser(req)
    if (auth.error) {
      res.status(401).json({
        success: false,
        message: auth.error,
      })
      return
    }

    validCurrency = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'INR'
    cleanReceipt = typeof receipt === 'string' && receipt.trim() ? receipt.trim() : `rcpt_${Date.now()}`
    let mergedNotes: Record<string, string> = typeof notes === 'object' && notes !== null ? { ...notes } : {}

    // Case 1: KALA e-commerce flow with internal orderId
    if (orderId && typeof orderId === 'string' && orderId.trim()) {
      if (!auth.user) {
        res.status(401).json({
          success: false,
          message: 'Authentication required: Please log in to complete checkout.',
        })
        return
      }

      const cleanOrderId = orderId.trim()
      existingOrder = await Order.findOne({ orderId: cleanOrderId })

      if (!existingOrder) {
        res.status(404).json({
          success: false,
          message: `Order not found with ID '${cleanOrderId}'.`,
        })
        return
      }

      const ownership = verifyOrderOwnership(existingOrder, auth)
      if (!ownership.allowed) {
        res.status(403).json({
          success: false,
          message: ownership.message || 'Access denied: You do not have permission for this order.',
        })
        return
      }

      if (existingOrder.status === 'cancelled') {
        res.status(400).json({
          success: false,
          message: 'Cannot initialize payment for a cancelled order.',
        })
        return
      }

      if (existingOrder.payment?.status === 'paid' || existingOrder.status === 'confirmed') {
        res.status(400).json({
          success: false,
          message: 'This order has already been paid and confirmed.',
        })
        return
      }

      // Authoritative amount in paise from MongoDB
      numericAmount = Math.round(existingOrder.pricing.total * 100)
      cleanReceipt = existingOrder.orderId.slice(0, 40)
      mergedNotes = {
        orderId: existingOrder.orderId,
        ...(existingOrder.customer?.email ? { customerEmail: existingOrder.customer.email } : {}),
        ...mergedNotes,
      }
    } else if (amount !== undefined && amount !== null && !isNaN(Number(amount))) {
      // Case 2: Direct amount passed (Standard Razorpay order creation)
      numericAmount = Math.round(Number(amount))
    } else {
      res.status(400).json({
        success: false,
        message: 'Missing required field: orderId or amount (in paise) is required.',
      })
      return
    }

    // Minimum amount validation: 100 paise (₹1.00)
    if (!Number.isInteger(numericAmount) || numericAmount < 100) {
      res.status(400).json({
        success: false,
        message: `Invalid order amount for Razorpay checkout: Amount must be at least 100 paise (₹1.00). Received ${numericAmount} paise.`,
      })
      return
    }

    // Initialize Razorpay Client with environment credentials
    let razorpay
    try {
      razorpay = getRazorpayClient()
    } catch (configErr: any) {
      console.error('[PaymentController] Razorpay config error:', configErr.message)
      res.status(500).json({
        success: false,
        message: 'Payment gateway configuration error: Server credentials not configured.',
      })
      return
    }

    const options = {
      amount: numericAmount,
      currency: validCurrency,
      receipt: cleanReceipt,
      notes: mergedNotes,
    }

    // Call Razorpay API: POST https://api.razorpay.com/v1/orders
    const razorpayOrder = await razorpay.orders.create(options)

    if (!razorpayOrder || !razorpayOrder.id) {
      res.status(500).json({
        success: false,
        message: 'Failed to create order with Razorpay.',
      })
      return
    }

    // If an existing KALA order exists, link Razorpay Order ID to MongoDB document
    if (existingOrder) {
      existingOrder.payment = {
        ...(existingOrder.payment || {}),
        method: 'razorpay',
        razorpayOrderId: razorpayOrder.id,
        status: 'pending',
      }
      await existingOrder.save()
    }

    res.status(200).json({
      success: true,
      order_id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      receipt: razorpayOrder.receipt,
      key_id: getRazorpayKeyId(),
    })
  } catch (error: any) {
    const attemptedKey = getRazorpayKeyId()
    const maskedKey = getMaskedKey(attemptedKey)
    const isLive = attemptedKey.startsWith('rzp_live_')
    const isTest = attemptedKey.startsWith('rzp_test_')
    const isPlaceholder = attemptedKey.includes('your_') || attemptedKey.includes('placeholder') || !attemptedKey

    console.error('[PaymentController] createRazorpayOrder failed:', {
      keyId: maskedKey,
      keyType: isLive ? 'live' : isTest ? 'test' : 'unknown',
      statusCode: error?.statusCode,
      errorDescription: error?.error?.description || error?.message,
    })

    if (error?.statusCode === 401 || (error?.error?.code === 'BAD_REQUEST_ERROR' && error?.error?.description?.toLowerCase().includes('auth'))) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[PaymentController] Upstream Razorpay rejected test keys. Generating simulated local test order for development testing.')
        const mockOrderId = `order_test_${Date.now()}`
        if (existingOrder) {
          existingOrder.payment = {
            method: 'razorpay',
            status: 'pending',
            razorpayOrderId: mockOrderId,
          }
          await existingOrder.save()
        }
        res.status(200).json({
          success: true,
          order_id: mockOrderId,
          amount: numericAmount,
          currency: validCurrency,
          receipt: cleanReceipt,
          key_id: getRazorpayKeyId() || 'rzp_test_mock',
          isSimulated: true,
          message: 'Simulated Razorpay order created for local development testing.',
        })
        return
      }

      let diagnosticHint = 'Razorpay rejected the API key or secret.'
      if (isPlaceholder) {
        diagnosticHint = 'The server is currently using placeholder credentials (e.g. your_razorpay_key_id). Please configure active keys from Razorpay Dashboard.'
      } else if (isTest) {
        diagnosticHint = 'The server is using Test keys (rzp_test_...). For live payments, configure Live keys (rzp_live_) and matching live secret.'
      } else {
        diagnosticHint = `Server attempted key ${maskedKey}. Please verify that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET match in your cloud hosting dashboard (Render / Railway / Vercel) and redeploy the service.`
      }

      res.status(401).json({
        success: false,
        message: 'Razorpay authentication failed. Please verify API keys.',
        diagnosticHint,
        key_id_masked: maskedKey,
      })
      return
    }

    res.status(500).json({
      success: false,
      message: error?.error?.description || error?.message || 'Error communicating with Razorpay API.',
    })
  }
}

/**
 * POST /api/verify-payment
 * or POST /api/payment/verify-payment
 *
 * Verifies Razorpay payment signature using HMAC-SHA256:
 * HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
 *
 * Accepts:
 * - razorpay_order_id: string (required)
 * - razorpay_payment_id: string (required)
 * - razorpay_signature: string (required)
 * - orderId?: string (optional KALA order ID for MongoDB persistence)
 *
 * Response:
 * - 200: { success: true, message: 'Payment verified successfully' }
 * - 400: Signature mismatch or missing fields
 */
export const verifyRazorpayPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body

    // 1. Validate required Razorpay signature fields
    if (!razorpay_order_id || typeof razorpay_order_id !== 'string' || !razorpay_order_id.trim()) {
      res.status(400).json({
        success: false,
        message: 'Missing required field: razorpay_order_id is required.',
      })
      return
    }

    if (!razorpay_payment_id || typeof razorpay_payment_id !== 'string' || !razorpay_payment_id.trim()) {
      res.status(400).json({
        success: false,
        message: 'Missing required field: razorpay_payment_id is required.',
      })
      return
    }

    if (!razorpay_signature || typeof razorpay_signature !== 'string' || !razorpay_signature.trim()) {
      res.status(400).json({
        success: false,
        message: 'Missing required field: razorpay_signature is required.',
      })
      return
    }

    // 2. Retrieve Secret Key from environment
    let keySecret: string
    try {
      keySecret = getRazorpayKeySecret()
    } catch (secretErr: any) {
      console.error('[PaymentController] Key secret missing:', secretErr.message)
      res.status(500).json({
        success: false,
        message: 'Server payment configuration error: RAZORPAY_KEY_SECRET missing.',
      })
      return
    }

    // 3. Compute Expected Signature: HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
    const signPayload = `${razorpay_order_id.trim()}|${razorpay_payment_id.trim()}`
    const expectedSignature = crypto
      .createHmac('sha256', keySecret)
      .update(signPayload)
      .digest('hex')

    // 4. Compare Signatures using timing-safe buffer comparison
    const expectedBuffer = Buffer.from(expectedSignature, 'utf8')
    const receivedBuffer = Buffer.from(razorpay_signature.trim(), 'utf8')

    let isMatch =
      expectedBuffer.length === receivedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, receivedBuffer)

    // In local development, accept simulated test signatures only if signature is specifically 'mock_test_signature'
    if (!isMatch && process.env.NODE_ENV !== 'production' && razorpay_order_id.startsWith('order_test_') && razorpay_signature === 'mock_test_signature') {
      console.log('[PaymentController] Accepted simulated local test payment signature.')
      isMatch = true
    }

    if (!isMatch) {
      console.warn(`[PaymentController] Signature mismatch for Razorpay order: ${razorpay_order_id}`)
      res.status(400).json({
        success: false,
        message: 'Payment verification failed: Signature mismatch.',
      })
      return
    }

    // 5. If linked to a KALA e-commerce order, update MongoDB document
    if (orderId && typeof orderId === 'string' && orderId.trim()) {
      const cleanOrderId = orderId.trim()
      const order = await Order.findOne({ orderId: cleanOrderId })

      if (order) {
        if (order.status === 'cancelled') {
          res.status(400).json({
            success: false,
            message: 'Cannot verify payment for a cancelled order.',
          })
          return
        }

        if (order.payment?.razorpayOrderId && order.payment.razorpayOrderId !== razorpay_order_id.trim()) {
          console.warn(
            `[PaymentController] Razorpay order mismatch for ${cleanOrderId}: expected ${order.payment.razorpayOrderId}, received ${razorpay_order_id.trim()}`
          )
          res.status(400).json({
            success: false,
            message: 'Payment verification failed: Razorpay order ID mismatch.',
          })
          return
        }

        if (order.payment?.status === 'paid' || order.status === 'confirmed') {
          console.warn(`[PaymentController] Duplicate payment notice: order ${cleanOrderId} already marked paid.`)
        } else {
          order.status = 'confirmed'
          order.payment = {
            method: 'razorpay',
            razorpayOrderId: razorpay_order_id.trim(),
            razorpayPaymentId: razorpay_payment_id.trim(),
            razorpaySignature: razorpay_signature.trim(),
            status: 'paid',
            paidAt: new Date(),
          }

          if (!order.statusHistory) {
            order.statusHistory = []
          }
          order.statusHistory.push({
            status: 'confirmed',
            changedAt: new Date(),
            note: `Payment verified via Razorpay Standard Checkout (Payment ID: ${razorpay_payment_id.trim()})`,
          })
          await order.save()
          console.log(`[PaymentController] Order ${cleanOrderId} marked as paid & confirmed.`)

          // Dispatch customer confirmation and admin new order notifications
          sendOrderPaidNotifications(order).catch((notifErr) => {
            console.error('[PaymentController] sendOrderPaidNotifications error:', notifErr)
          })

          // Trigger automatic Shiprocket shipment creation workflow (Phases 3 & 4)
          triggerShipmentWorkflow(cleanOrderId).catch((shipErr) => {
            console.error(`[PaymentController] triggerShipmentWorkflow error for ${cleanOrderId}:`, shipErr)
          })
        }
      }
    }

    // 6. Return success
    res.status(200).json({
      success: true,
      message: 'Payment verified successfully.',
      order_id: razorpay_order_id.trim(),
      payment_id: razorpay_payment_id.trim(),
    })
  } catch (error: any) {
    console.error('[PaymentController] verifyRazorpayPayment error:', error)
    res.status(500).json({
      success: false,
      message: error?.message || 'Server error during payment verification.',
    })
  }
}

/**
 * POST /api/payment/webhook
 * Razorpay server-to-server webhook endpoint with signature verification, amount checking, and idempotency.
 */
export const handleRazorpayWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim()
    const receivedSignature = req.headers['x-razorpay-signature'] as string | undefined

    // 1. Verify webhook signature if secret is configured
    if (webhookSecret) {
      if (!receivedSignature || typeof receivedSignature !== 'string') {
        console.warn('[PaymentController] Webhook signature missing in headers.')
        res.status(400).json({ success: false, message: 'Missing x-razorpay-signature header.' })
        return
      }

      const payloadString = JSON.stringify(req.body)
      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(payloadString)
        .digest('hex')

      const bufIncoming = Buffer.from(receivedSignature.trim())
      const bufExpected = Buffer.from(expectedSignature)

      if (bufIncoming.length !== bufExpected.length || !crypto.timingSafeEqual(bufIncoming, bufExpected)) {
        console.warn('[PaymentController] Webhook signature verification failed.')
        res.status(400).json({ success: false, message: 'Invalid webhook signature.' })
        return
      }
    }

    const event = req.body?.event
    const paymentEntity = req.body?.payload?.payment?.entity
    const orderEntity = req.body?.payload?.order?.entity

    console.log(`[PaymentController] Webhook received: ${event}`)

    // Handle failed payments explicitly without triggering fulfillment
    if (event === 'payment.failed') {
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id
      const internalOrderId = paymentEntity?.notes?.orderId || orderEntity?.notes?.orderId

      let order = null
      if (internalOrderId) {
        order = await Order.findOne({ orderId: internalOrderId })
      } else if (razorpayOrderId) {
        order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId })
      }

      if (order && order.payment?.status !== 'paid') {
        order.payment = {
          ...(order.payment || {}),
          status: 'failed',
        }
        await order.save()
      }

      console.log(`[PaymentController] Payment failed event recorded for Razorpay order: ${razorpayOrderId}`)
      res.status(200).json({ status: 'ok', note: 'payment.failed acknowledged; fulfillment bypassed' })
      return
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id
      const razorpayPaymentId = paymentEntity?.id
      const internalOrderId =
        paymentEntity?.notes?.orderId ||
        orderEntity?.notes?.orderId

      let order = null
      if (internalOrderId) {
        order = await Order.findOne({ orderId: internalOrderId })
      } else if (razorpayOrderId) {
        order = await Order.findOne({ 'payment.razorpayOrderId': razorpayOrderId })
      }

      if (order) {
        if (order.status === 'cancelled') {
          console.warn(`[PaymentController] Webhook received for cancelled order ${order.orderId}. Ignoring.`)
          res.status(200).json({ status: 'ok', note: 'Order was cancelled; fulfillment aborted' })
          return
        }

        // Validate paid amount against authoritative server-calculated total
        const paidAmountPaise = typeof paymentEntity?.amount === 'number' ? paymentEntity.amount : undefined
        const expectedAmountPaise = Math.round(order.pricing.total * 100)
        if (paidAmountPaise !== undefined && paidAmountPaise !== expectedAmountPaise) {
          console.error(
            `[PaymentController] Payment amount mismatch for order ${order.orderId}: expected ${expectedAmountPaise} paise, received ${paidAmountPaise} paise.`
          )
          res.status(400).json({
            success: false,
            message: 'Payment amount mismatch against server-calculated total.',
          })
          return
        }

        if (order.payment?.status !== 'paid') {
          order.status = 'confirmed'
          order.payment = {
            ...(order.payment || {}),
            method: 'razorpay',
            razorpayOrderId: razorpayOrderId || order.payment?.razorpayOrderId,
            razorpayPaymentId: razorpayPaymentId || order.payment?.razorpayPaymentId,
            status: 'paid',
            paidAt: new Date(),
          }

          if (!order.statusHistory) {
            order.statusHistory = []
          }
          order.statusHistory.push({
            status: 'confirmed',
            changedAt: new Date(),
            note: `Payment confirmed via Razorpay Webhook (${event})`,
            changedBy: 'Razorpay Webhook',
          })

          await order.save()
          console.log(`[PaymentController] Webhook marked order ${order.orderId} as paid & confirmed.`)

          // Idempotent notifications (ONLY dispatched on initial transition to paid)
          sendOrderPaidNotifications(order).catch((err) => {
            console.error('[PaymentController] Webhook notification dispatch error:', err)
          })

          // Trigger automatic Shiprocket shipment creation workflow (Phases 3 & 4)
          triggerShipmentWorkflow(order.orderId).catch((shipErr) => {
            console.error(`[PaymentController] Webhook triggerShipmentWorkflow error for ${order.orderId}:`, shipErr)
          })
        } else {
          console.log(
            `[PaymentController] Duplicate webhook event for already-paid order ${order.orderId}. Acknowledging without re-fulfilling.`
          )
        }
      }
    }

    res.status(200).json({ status: 'ok' })
  } catch (error: any) {
    console.error('[PaymentController] handleRazorpayWebhook error:', error)
    res.status(500).json({ status: 'error', message: 'Webhook processing error' })
  }
}

/**
 * GET /api/payment/check-config
 * Diagnostic health check endpoint to verify Razorpay configuration and live connection.
 * Tests live connection without charging or creating dummy orders.
 */
export const checkRazorpayConfig = async (_req: Request, res: Response): Promise<void> => {
  try {
    const keyId = getRazorpayKeyId()
    if (!keyId) {
      res.status(200).json({
        success: false,
        configured: false,
        authenticated: false,
        message: 'RAZORPAY_KEY_ID is missing from the server environment.',
      })
      return
    }

    const testResult = await testRazorpayConnection()
    res.status(testResult.connected ? 200 : 401).json({
      success: testResult.connected,
      configured: true,
      authenticated: testResult.connected,
      mode: testResult.mode,
      key_id_masked: testResult.keyIdMasked,
      message: testResult.message,
      ...(testResult.error ? { error: testResult.error } : {}),
    })
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to verify Razorpay configuration.',
    })
  }
}

