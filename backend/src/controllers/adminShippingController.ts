import { Request, Response } from 'express'
import { Order } from '../models/Order'
import {
  retryShipmentWorkflow,
} from '../services/shipmentAutomationService'
import {
  trackShipmentByAwb,
  generateShippingLabel,
  generateInvoice,
  schedulePickup,
  cancelShiprocketOrder,
  fetchShiprocketPickupLocations,
  fetchShiprocketBillingDiscrepancy,
} from '../services/shiprocketShipmentService'
import {
  applyShiprocketTrackingUpdate,
  pollPendingShiprocketTracking,
  syncOrderTrackingById,
} from '../services/shiprocketTrackingService'
import {
  isShiprocketAutoPickupEnabled,
} from '../config/shiprocketConfig'

/**
 * POST /api/admin/shipping/retry/:orderId
 * Explicit manual admin fulfillment endpoint:
 * Allows authenticated administrators to manually fulfill eligible paid orders via Shiprocket
 * even when background automatic fulfillment (SHIPROCKET_AUTO_FULFILLMENT_ENABLED) is disabled.
 */
export const retryOrderShipment = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    if (!orderId) {
      res.status(400).json({ success: false, message: 'Missing orderId parameter.' })
      return
    }

    const order = await Order.findOne({ orderId })
    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    // 1. Order Status Safeguard: Reject cancelled orders
    if (order.status === 'cancelled') {
      res.status(400).json({
        success: false,
        orderId: order.orderId,
        status: 'cancelled',
        message: 'Cannot fulfill a cancelled order.',
      })
      return
    }

    // 2. Payment Status Safeguard: Strictly verify payment from database (never allow unpaid or pending-payment orders)
    const isPaid = order.payment?.status === 'paid' || order.status === 'confirmed' || order.status === 'processing'
    if (!isPaid) {
      res.status(400).json({
        success: false,
        orderId: order.orderId,
        status: order.shiprocketOrder?.status || 'pending',
        message: 'Order is not paid. Shipment fulfillment is only permitted for paid orders.',
      })
      return
    }

    // 3. Idempotency Check: If shipment is already complete for all requested steps, return active status safely
    const forceAwb = req.body?.forceAwb === true ? true : undefined
    const forcePickup = req.body?.forcePickup === true ? true : undefined
    const pickupRequested = isShiprocketAutoPickupEnabled() || Boolean(forcePickup)
    const isShipmentComplete = Boolean(
      order.shiprocketOrder?.shipmentId &&
      order.shiprocketOrder?.awbCode &&
      order.shiprocketOrder?.labelUrl &&
      order.shiprocketOrder?.invoiceUrl &&
      (!pickupRequested || order.shiprocketOrder?.pickupTokenNumber)
    )

    if (isShipmentComplete && order.shiprocketOrder) {
      res.status(200).json({
        success: true,
        orderId: order.orderId,
        shiprocketOrderId: order.shiprocketOrder.orderId,
        shipmentId: order.shiprocketOrder.shipmentId,
        awbCode: order.shiprocketOrder.awbCode,
        status: order.shiprocketOrder.status,
        message: 'Shipment already exists and is active for this order.',
      })
      return
    }

    // Explicit manual admin override: { force: true } creates shipment regardless of SHIPROCKET_AUTO_FULFILLMENT_ENABLED
    const result = await retryShipmentWorkflow(orderId, {
      force: true,
      ...(forceAwb !== undefined ? { forceAwb } : {}),
      ...(forcePickup !== undefined ? { forcePickup } : {}),
    })

    res.status(result.success ? 200 : 400).json({
      success: result.success,
      orderId: result.kalaOrderId,
      shiprocketOrderId: result.shiprocketOrderId,
      shipmentId: result.shipmentId,
      awbCode: result.awbCode,
      status: result.status,
      message: result.message,
    })
  } catch (error: any) {
    console.error('[AdminShippingController] retryOrderShipment error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error retrying shipment.' })
  }
}

/**
 * GET /api/admin/shipping/track/:orderId
 * Queries real-time tracking information from Shiprocket using the order's AWB.
 */
export const trackOrderShipment = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    const order = await Order.findOne({ orderId })

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    const awb = order.shiprocketOrder?.awbCode || order.tracking?.trackingNumber
    if (!awb) {
      res.status(400).json({
        success: false,
        message: 'No AWB assigned to this order yet. Please generate AWB first.',
      })
      return
    }

    const trackResult = await trackShipmentByAwb(awb)

    // Synchronize tracking scans, status, root tracking, and history via shared tracking service
    if (trackResult.success) {
      applyShiprocketTrackingUpdate(order, {
        awbCode: awb,
        srStatus: trackResult.currentStatus,
        statusCode: trackResult.currentStatusId,
        currentLocation: trackResult.currentLocation,
        courierName: trackResult.courierName,
        scans: trackResult.scans,
        source: 'Shiprocket Admin Sync',
      })
      await order.save()
    }

    res.status(trackResult.success ? 200 : 502).json({
      success: trackResult.success,
      orderId: order.orderId,
      awbCode: awb,
      currentStatus: trackResult.currentStatus,
      currentLocation: trackResult.currentLocation,
      etd: trackResult.etd,
      scans: trackResult.scans || [],
      message: trackResult.message,
    })
  } catch (error: any) {
    console.error('[AdminShippingController] trackOrderShipment error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error querying tracking.' })
  }
}

/**
 * GET /api/admin/shipping/label/:orderId
 * Retrieves or regenerates shipping label URL for an order.
 */
export const getOrderShippingLabel = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    const order = await Order.findOne({ orderId })

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    // If label URL already stored, return directly
    if (order.shiprocketOrder?.labelUrl) {
      res.status(200).json({
        success: true,
        orderId: order.orderId,
        labelUrl: order.shiprocketOrder.labelUrl,
      })
      return
    }

    const shipmentId = order.shiprocketOrder?.shipmentId
    if (!shipmentId) {
      res.status(400).json({
        success: false,
        message: 'No shipment created for this order yet. Cannot generate label.',
      })
      return
    }

    const labelResult = await generateShippingLabel([shipmentId])
    if (labelResult.success && labelResult.labelUrl) {
      if (!order.shiprocketOrder) {
        order.shiprocketOrder = { status: 'created' }
      }
      order.shiprocketOrder.labelUrl = labelResult.labelUrl
      order.shiprocketOrder.labelGeneratedAt = new Date()
      await order.save()

      res.status(200).json({
        success: true,
        orderId: order.orderId,
        labelUrl: labelResult.labelUrl,
      })
      return
    }

    res.status(502).json({
      success: false,
      message: labelResult.message || 'Failed to generate shipping label from Shiprocket.',
    })
  } catch (error: any) {
    console.error('[AdminShippingController] getOrderShippingLabel error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error generating label.' })
  }
}

/**
 * GET /api/admin/shipping/invoice/:orderId
 * Retrieves or regenerates invoice URL for an order.
 */
export const getOrderInvoice = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    const order = await Order.findOne({ orderId })

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    if (order.shiprocketOrder?.invoiceUrl) {
      res.status(200).json({
        success: true,
        orderId: order.orderId,
        invoiceUrl: order.shiprocketOrder.invoiceUrl,
      })
      return
    }

    const shiprocketOrderId = order.shiprocketOrder?.orderId
    if (!shiprocketOrderId) {
      res.status(400).json({
        success: false,
        message: 'No Shiprocket order ID associated with this order.',
      })
      return
    }

    const invResult = await generateInvoice([shiprocketOrderId])
    if (invResult.success && invResult.invoiceUrl) {
      if (!order.shiprocketOrder) {
        order.shiprocketOrder = { status: 'created' }
      }
      order.shiprocketOrder.invoiceUrl = invResult.invoiceUrl
      order.shiprocketOrder.invoiceGeneratedAt = new Date()
      await order.save()

      res.status(200).json({
        success: true,
        orderId: order.orderId,
        invoiceUrl: invResult.invoiceUrl,
      })
      return
    }

    res.status(502).json({
      success: false,
      message: invResult.message || 'Failed to generate invoice from Shiprocket.',
    })
  } catch (error: any) {
    console.error('[AdminShippingController] getOrderInvoice error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error generating invoice.' })
  }
}

/**
 * POST /api/admin/shipping/pickup/:orderId
 * Schedules or reschedules courier pickup for an order.
 */
export const scheduleOrderPickup = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    const { pickupDate } = req.body
    const order = await Order.findOne({ orderId })

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    const shipmentId = order.shiprocketOrder?.shipmentId
    if (!shipmentId) {
      res.status(400).json({
        success: false,
        message: 'No shipment created for this order. Cannot schedule pickup.',
      })
      return
    }

    // Idempotency Check: Avoid duplicate pickup requests unless explicit reschedule=true is supplied
    const allowReschedule = req.body?.reschedule === true
    if (order.shiprocketOrder?.pickupTokenNumber && !allowReschedule) {
      res.status(200).json({
        success: true,
        orderId: order.orderId,
        pickupTokenNumber: order.shiprocketOrder.pickupTokenNumber,
        pickupScheduledDate: order.shiprocketOrder.pickupScheduledDate,
        message: 'Courier pickup is already scheduled for this order.',
      })
      return
    }

    // Production Safety Gate: Disallow live pickup scheduling if safety flag is disabled unless forcePickup is explicitly requested
    const forcePickup = req.body?.forcePickup === true
    if (!isShiprocketAutoPickupEnabled() && !forcePickup) {
      res.status(200).json({
        success: false,
        orderId: order.orderId,
        message:
          'Courier pickup scheduling is disabled by safety flag (SHIPROCKET_AUTO_PICKUP_ENABLED !== true). Enable the environment flag in Render to permit live pickup requests.',
      })
      return
    }

    const pickupResult = await schedulePickup({
      shipmentIds: [shipmentId],
      pickupDate,
    })

    if (pickupResult.success) {
      if (!order.shiprocketOrder) {
        order.shiprocketOrder = { status: 'created' }
      }
      order.shiprocketOrder.pickupTokenNumber = pickupResult.pickupTokenNumber || 'SCHEDULED'
      order.shiprocketOrder.pickupScheduledDate = pickupResult.pickupScheduledDate
      order.shiprocketOrder.pickupGeneratedAt = new Date()
      order.shiprocketOrder.status = 'pickup_scheduled'
      await order.save()

      res.status(200).json({
        success: true,
        orderId: order.orderId,
        pickupStatus: pickupResult.pickupStatus,
        pickupTokenNumber: pickupResult.pickupTokenNumber,
        pickupScheduledDate: pickupResult.pickupScheduledDate,
        message: pickupResult.message,
      })
      return
    }

    res.status(502).json({
      success: false,
      message: pickupResult.message || 'Failed to schedule pickup with Shiprocket.',
    })
  } catch (error: any) {
    console.error('[AdminShippingController] scheduleOrderPickup error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error scheduling pickup.' })
  }
}

/**
 * POST /api/admin/shipping/cancel/:orderId
 * Cancels an unshipped Shiprocket order associated with a KALA order.
 */
export const cancelOrderShipment = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    const order = await Order.findOne({ orderId })

    if (!order) {
      res.status(404).json({ success: false, message: 'Order not found.' })
      return
    }

    const shiprocketOrderId = order.shiprocketOrder?.orderId
    if (!shiprocketOrderId) {
      res.status(400).json({
        success: false,
        message: 'No Shiprocket order ID associated with this order.',
      })
      return
    }

    const cancelResult = await cancelShiprocketOrder([shiprocketOrderId])
    if (cancelResult.success) {
      if (!order.shiprocketOrder) {
        order.shiprocketOrder = { status: 'cancelled' }
      } else {
        order.shiprocketOrder.status = 'cancelled'
      }
      order.shiprocketOrder.updatedAt = new Date()
      await order.save()

      res.status(200).json({
        success: true,
        orderId: order.orderId,
        shiprocketOrderId,
        message: cancelResult.message,
      })
      return
    }

    res.status(502).json({
      success: false,
      message: cancelResult.message || 'Failed to cancel order in Shiprocket.',
    })
  } catch (error: any) {
    console.error('[AdminShippingController] cancelOrderShipment error:', error)
    res.status(500).json({ success: false, message: error?.message || 'Server error cancelling Shiprocket order.' })
  }
}

/**
 * GET /api/admin/shipping/pickup-locations
 * Retrieves registered pickup addresses configured under the connected Shiprocket account.
 */
export const getShiprocketPickupAddresses = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await fetchShiprocketPickupLocations()
    res.status(result.success ? 200 : 502).json(result)
  } catch (error: any) {
    console.error('[AdminShippingController] getShiprocketPickupAddresses error:', error)
    res.status(500).json({
      success: false,
      locations: [],
      message: error?.message || 'Server error fetching Shiprocket pickup locations.',
    })
  }
}

/**
 * GET /api/admin/shipping/discrepancy
 * Retrieves weight/billing discrepancy notices from Shiprocket account.
 */
export const getShiprocketDiscrepancyData = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await fetchShiprocketBillingDiscrepancy()
    res.status(result.success ? 200 : 502).json(result)
  } catch (error: any) {
    console.error('[AdminShippingController] getShiprocketDiscrepancyData error:', error)
    res.status(500).json({
      success: false,
      data: [],
      message: error?.message || 'Server error fetching Shiprocket discrepancy data.',
    })
  }
}

/**
 * POST /api/admin/shipping/sync-tracking
 * POST /api/admin/shipping/sync-tracking/:orderId
 * Allows authenticated administrators to manually sync latest Shiprocket tracking for
 * a specific order or run an immediate batch poll across active AWB orders.
 */
export const syncOrdersTracking = async (req: Request, res: Response): Promise<void> => {
  try {
    const orderId = String(req.params.orderId || '').trim()
    if (orderId) {
      const result = await syncOrderTrackingById(orderId, {
        source: 'Shiprocket Admin Sync',
      })
      if (!result.success && result.message === 'Order not found.') {
        res.status(404).json(result)
        return
      }
      res.status(result.success ? 200 : 502).json(result)
      return
    }

    const force = req.body?.force === true
    const batchLimit =
      typeof req.body?.batchLimit === 'number' && Number.isFinite(req.body.batchLimit)
        ? req.body.batchLimit
        : undefined
    const batchResult = await pollPendingShiprocketTracking({
      force,
      batchLimit,
      source: 'Shiprocket Admin Batch Sync',
    })

    res.status(200).json(batchResult)
  } catch (error: any) {
    console.error('[AdminShippingController] syncOrdersTracking error:', error)
    res.status(500).json({
      success: false,
      message: error?.message || 'Server error synchronizing Shiprocket tracking.',
    })
  }
}
