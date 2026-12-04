import { NextFunction, Request, Response } from 'express'
import crypto from 'crypto'
import { Order } from '../models/Order'
import { getShiprocketWebhookSecret, sanitizeCredential } from '../config/shiprocketConfig'
import {
  applyShiprocketTrackingUpdate,
  mapShiprocketStatusToKalaStatus,
} from '../services/shiprocketTrackingService'

export { mapShiprocketStatusToKalaStatus }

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
  headerNameDetected: string
  configuredTokenPresent: boolean
  incomingHeaderPresent: boolean
}

function readCaseInsensitiveHeader(req: Request, targetName: string): {
  keyPresent: boolean
  value: string
} {
  const headers = req.headers || {}
  const targetLower = targetName.toLowerCase()
  const matchedKey = Object.keys(headers).find((key) => key.toLowerCase() === targetLower)
  if (!matchedKey) return { keyPresent: false, value: '' }

  const rawValue = headers[matchedKey]
  if (Array.isArray(rawValue)) {
    for (const entry of rawValue) {
      const cleaned = sanitizeCredential(typeof entry === 'string' ? entry : '')
      if (cleaned) return { keyPresent: true, value: cleaned }
    }
    return { keyPresent: true, value: '' }
  }

  return {
    keyPresent: true,
    value: typeof rawValue === 'string' ? sanitizeCredential(rawValue) : '',
  }
}

function detectCandidateAuthHeaderName(req: Request): string {
  const keys = Object.keys(req.headers || {}).map((k) => k.toLowerCase())
  const preferredOrder = ['x-api-key', 'x-shiprocket-token', 'authorization']
  for (const preferred of preferredOrder) {
    if (keys.includes(preferred)) {
      return preferred
    }
  }

  const otherAuthHeader = keys.find((k) =>
    /^(x-.*(api|key|token|auth)|api[-_]?key|webhook[-_]?(token|secret)|token)$/i.test(k)
  )
  return otherAuthHeader || 'none'
}

function extractIncomingWebhookToken(req: Request): {
  token: string
  headerSource: WebhookHeaderSource
  headerNameDetected: string
} {
  const apiKey = readCaseInsensitiveHeader(req, 'x-api-key')
  if (apiKey.value) {
    return { token: apiKey.value, headerSource: 'x-api-key', headerNameDetected: 'x-api-key' }
  }

  const shiprocketToken = readCaseInsensitiveHeader(req, 'x-shiprocket-token')
  if (shiprocketToken.value) {
    return {
      token: shiprocketToken.value,
      headerSource: 'x-shiprocket-token',
      headerNameDetected: 'x-shiprocket-token',
    }
  }

  const rawAuthorization = readCaseInsensitiveHeader(req, 'authorization')
  if (rawAuthorization.value) {
    const bearerStripped = sanitizeCredential(rawAuthorization.value.replace(/^Bearer\s+/i, ''))
    if (bearerStripped) {
      return {
        token: bearerStripped,
        headerSource: 'authorization',
        headerNameDetected: 'authorization',
      }
    }
  }

  return {
    token: '',
    headerSource: 'none',
    headerNameDetected: detectCandidateAuthHeaderName(req),
  }
}

/**
 * Authenticates an incoming Shiprocket webhook and returns structured diagnostics
 * without ever exposing secret token values.
 */
export function verifyShiprocketWebhookAuth(req: Request): WebhookAuthVerificationResult {
  const configuredSecret = getShiprocketWebhookSecret()
  const { token: incomingToken, headerSource, headerNameDetected } = extractIncomingWebhookToken(req)
  const incomingHeaderPresent = Boolean(incomingToken)

  if (!configuredSecret) {
    console.error(
      '[ShiprocketWebhook] CRITICAL: SHIPROCKET_WEBHOOK_TOKEN is not configured. Rejecting request.'
    )
    return {
      authenticated: false,
      reason: 'missing_server_token',
      headerSource,
      headerNameDetected,
      configuredTokenPresent: false,
      incomingHeaderPresent,
    }
  }

  if (!incomingToken) {
    return {
      authenticated: false,
      reason: 'missing_incoming_token',
      headerSource: 'none',
      headerNameDetected,
      configuredTokenPresent: true,
      incomingHeaderPresent: false,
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
    headerNameDetected,
    configuredTokenPresent: true,
    incomingHeaderPresent: true,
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
    `[ShiprocketWebhook] Rejected unauthenticated webhook request (reason=${auth.reason}, configuredTokenPresent=${auth.configuredTokenPresent}, incomingHeaderPresent=${auth.incomingHeaderPresent}, headerNameDetected=${auth.headerNameDetected}).`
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

    // 3. Map status, apply out-of-order protection, and record scans/history via shared sync service
    const { shipmentStatus } = applyShiprocketTrackingUpdate(order, {
      awbCode: cleanAwb,
      srStatus,
      statusCode,
      currentLocation,
      courierName,
      scans,
      source: 'Shiprocket Webhook',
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
