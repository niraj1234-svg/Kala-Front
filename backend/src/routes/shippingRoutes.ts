import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { getServiceability } from '../controllers/shippingController'
import { trackShipmentByAwb } from '../services/shiprocketShipmentService'
import {
  pollPendingShiprocketTracking,
  verifyShiprocketCronAuth,
} from '../services/shiprocketTrackingService'
import shiprocketWebhookRouter from './shiprocketWebhookRoutes'

export const shippingRouter = Router()

/**
 * IP-based rate limiter for public shipping serviceability inquiries.
 * Allows maximum 60 requests per 15 minutes window per IP.
 */
export const shippingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60, // Limit each IP to 60 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    status: 'temporarily_unavailable',
    serviceable: false,
    customerShippingCharge: 0,
    message: 'Too many shipping serviceability checks. Please slow down and try again shortly.',
  },
})

// GET /api/shipping/serviceability (Rate limited public inquiry endpoint)
shippingRouter.get('/serviceability', shippingLimiter, getServiceability)

// GET /api/shipping/tracking/:awb (Customer tracking lookup endpoint)
shippingRouter.get('/tracking/:awb', async (req, res) => {
  try {
    const awb = String(req.params.awb || '').trim()
    const result = await trackShipmentByAwb(awb)
    res.status(200).json({
      success: result.success,
      tracking: result,
      message: result.message,
    })
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Error retrieving tracking information',
    })
  }
})

// POST /api/shipping/cron/sync-tracking (External cron trigger for sleeping/free Render instances)
shippingRouter.post('/cron/sync-tracking', async (req, res) => {
  if (!verifyShiprocketCronAuth(req)) {
    console.warn('[ShiprocketTrackingCron] Rejected unauthorized cron sync trigger.')
    res.status(401).json({
      success: false,
      message: 'Unauthorized: Invalid or missing tracking cron secret.',
    })
    return
  }

  try {
    const force = req.body?.force === true
    const batchLimit =
      typeof req.body?.batchLimit === 'number' && Number.isFinite(req.body.batchLimit)
        ? req.body.batchLimit
        : undefined
    const result = await pollPendingShiprocketTracking({
      force,
      batchLimit,
      source: 'Shiprocket Scheduled Cron',
    })
    res.status(200).json(result)
  } catch (err: any) {
    console.error('[ShiprocketTrackingCron] Sync execution error:', err?.message || err)
    res.status(500).json({
      success: false,
      message: err?.message || 'Error executing scheduled Shiprocket tracking sync.',
    })
  }
})

// POST /api/shipping/webhook (Authenticated Shiprocket webhook endpoint - bypasses IP rate limiter)
shippingRouter.use('/webhook', shiprocketWebhookRouter)

export default shippingRouter
