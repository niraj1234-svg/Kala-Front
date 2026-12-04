import { Router } from 'express'
import {
  handleShiprocketWebhook,
  requireShiprocketWebhookAuth,
} from '../controllers/shiprocketWebhookController'

const router = Router()

/**
 * POST /api/shipping/webhook
 * Primary Shiprocket webhook receiver for tracking and fulfillment updates.
 * Publicly reachable without user JWT auth, guarded strictly by webhook-token auth.
 */
router.use(requireShiprocketWebhookAuth)
router.post('/', handleShiprocketWebhook)
router.post('/shiprocket', handleShiprocketWebhook)
router.post('/tracking', handleShiprocketWebhook)

export default router
