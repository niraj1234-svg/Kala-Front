import { Request, Response } from 'express'
import mongoose, { FilterQuery } from 'mongoose'
import { AuthenticatedRequest } from '../middleware/authMiddleware'
import {
  Order,
  IOrder,
  OrderStatus,
  OrderApprovalStatus,
  IOrderApprovalAudit,
  IOrderApprovalHistory,
} from '../models/Order'
import { Product, IProduct } from '../models/Product'
import { User } from '../models/User'
import { sendOrderStatusUpdateNotification } from '../services/notificationService'
import { resolveOrderSecureAssets } from '../services/orderStorageService'
import { cancelShiprocketOrder } from '../services/shiprocketShipmentService'

const ALLOWED_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
]

export const ALLOWED_APPROVAL_STATUSES: OrderApprovalStatus[] = [
  'pending_review',
  'approved',
  'rejected',
  'on_hold',
]

export interface AdminItemMappingEnrichment {
  productId: string
  name: string
  size: string
  color?: string
  quantity: number
  price: number
  hasValidMapping: boolean
  mappingStatus: 'active' | 'inactive' | 'missing'
  lineCustomerPrice: number
  providerCost?: number
  lineProviderCost?: number
  lineProfit?: number
  isPlainProduct?: boolean
  requiresDesignsArray?: boolean
  notes?: string
}

export interface OrderFulfillmentReview {
  approvalStatus: OrderApprovalStatus
  isFulfillmentEligible: boolean
  readyForApproval: boolean
  hasMissingMappings: boolean
  missingMappingsCount: number
  totalCustomerPrice: number
  totalProviderCost: number | null
  estimatedProfit: number | null
  estimatedGrossMargin: number | null
  profitType: 'gross_product_margin'
  isNetProfit: false
  financialDisclaimer: string
  providerCostKnown: boolean
  paymentStatus: 'pending' | 'paid' | 'failed'
  paymentSatisfied: boolean
  isZeroValue: boolean
  isTestOrder: boolean
  testDesignation?: any
  missingAddressFields: string[]
  blockers: string[]
  items: AdminItemMappingEnrichment[]
}

/**
 * Evaluates order fulfillment readiness, validates customer payment and shipping details.
 * Strictly internal for authorized administrators only.
 */
export async function enrichOrderFulfillmentReview(order: IOrder): Promise<OrderFulfillmentReview> {
  const hasItems = Array.isArray(order.items) && order.items.length > 0

  const enrichedItems: AdminItemMappingEnrichment[] = (order.items || []).map((item) => {
    const linePrice = (item.price || 0) * (item.quantity || 1)
    return {
      productId: item.productId,
      name: item.name || 'Unnamed Product',
      size: item.size || 'Standard',
      color: item.color,
      quantity: item.quantity || 1,
      price: item.price || 0,
      hasValidMapping: true,
      mappingStatus: 'active',
      lineCustomerPrice: linePrice,
    }
  })

  // Shipping address validation
  const missingAddressFields: string[] = []
  const addr = order.shippingAddress
  if (!addr) {
    missingAddressFields.push('Street address', 'City', 'State', 'PIN code')
  } else {
    if (!addr.address || !addr.address.trim()) missingAddressFields.push('Street address')
    if (!addr.city || !addr.city.trim()) missingAddressFields.push('City')
    if (!addr.state || !addr.state.trim()) missingAddressFields.push('State')
    if (!addr.pincode || !addr.pincode.trim()) missingAddressFields.push('PIN code')
  }

  // Payment status check
  const paymentStatus = order.payment?.status || 'pending'
  const isZeroValue = (order.pricing?.total ?? 0) === 0
  const isTestOrderDesignated = Boolean(order.isTestOrder && order.testDesignation?.isTestOrder)

  let paymentSatisfied = false
  let paymentBlockerReason: string | null = null

  if (!isZeroValue) {
    paymentSatisfied = paymentStatus === 'paid'
    if (!paymentSatisfied) {
      paymentBlockerReason = `Customer payment has not been completed (payment status: '${paymentStatus}').`
    }
  } else {
    if (isTestOrderDesignated) {
      paymentSatisfied = true
    } else {
      paymentSatisfied = false
      paymentBlockerReason = 'Zero-value (₹0) order is not eligible for fulfillment without explicit admin test-order designation.'
    }
  }

  const totalCustomerPrice = enrichedItems.reduce((acc, i) => acc + i.lineCustomerPrice, 0)
  const approvalStatus: OrderApprovalStatus = order.approvalStatus || 'pending_review'

  // Blockers calculation
  const blockers: string[] = []
  if (!hasItems) {
    blockers.push('Order does not contain any items.')
  }
  if (!paymentSatisfied) {
    blockers.push(
      paymentBlockerReason ||
        `Customer payment has not been completed (payment status: '${paymentStatus}').`
    )
  }
  if (missingAddressFields.length > 0) {
    blockers.push(`Shipping address is incomplete. Missing: ${missingAddressFields.join(', ')}.`)
  }
  if (approvalStatus === 'pending_review') {
    blockers.push('Order has not been approved by an administrator.')
  } else if (approvalStatus === 'rejected') {
    blockers.push(`Order was rejected${order.approvalAudit?.rejectionReason ? `: "${order.approvalAudit.rejectionReason}"` : '.'}`)
  } else if (approvalStatus === 'on_hold') {
    blockers.push(`Order is on hold${order.approvalAudit?.holdReason ? `: "${order.approvalAudit.holdReason}"` : '.'}`)
  }

  const readyForApproval =
    hasItems &&
    paymentSatisfied &&
    missingAddressFields.length === 0

  const isFulfillmentEligible =
    approvalStatus === 'approved' &&
    hasItems &&
    paymentSatisfied &&
    missingAddressFields.length === 0

  return {
    approvalStatus,
    isFulfillmentEligible,
    readyForApproval,
    hasMissingMappings: false,
    missingMappingsCount: 0,
    totalCustomerPrice,
    totalProviderCost: null,
    estimatedProfit: null,
    estimatedGrossMargin: null,
    profitType: 'gross_product_margin',
    isNetProfit: false,
    financialDisclaimer: 'Fulfillment review reflects order details and payment validation.',
    providerCostKnown: false,
    paymentStatus,
    paymentSatisfied,
    isZeroValue,
    isTestOrder: isTestOrderDesignated,
    testDesignation: order.testDesignation,
    missingAddressFields,
    blockers,
    items: enrichedItems,
  }
}


/**
 * GET /api/admin/orders
 * Retrieves all orders with pagination, status filtering, and search.
 * Protected by requireAuth and requireAdmin.
 */
export const getAdminOrders = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawPage = parseInt(req.query.page as string, 10)
    const rawLimit = parseInt(req.query.limit as string, 10)
    const statusQuery = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : ''
    const approvalStatusQuery = typeof req.query.approvalStatus === 'string' ? req.query.approvalStatus.trim().toLowerCase() : ''
    const searchQuery = typeof req.query.search === 'string' ? req.query.search.trim() : ''

    const page = !isNaN(rawPage) && rawPage > 0 ? rawPage : 1
    const limit = !isNaN(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20
    const skip = (page - 1) * limit

    const filter: FilterQuery<IOrder> = {}

    // Status filter
    if (statusQuery && ALLOWED_ORDER_STATUSES.includes(statusQuery as OrderStatus)) {
      filter.status = statusQuery as OrderStatus
    }

    // Approval status filter
    if (approvalStatusQuery && ALLOWED_APPROVAL_STATUSES.includes(approvalStatusQuery as OrderApprovalStatus)) {
      filter.approvalStatus = approvalStatusQuery as OrderApprovalStatus
    }

    // Search query across orderId and customer details
    if (searchQuery) {
      const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(escaped, 'i')
      filter.$or = [
        { orderId: regex },
        { 'customer.email': regex },
        { 'customer.phone': regex },
        { 'customer.firstName': regex },
        { 'customer.lastName': regex },
      ]
    }

    // High-performance lean projection: omits heavy legacy base64 data URLs and layer blobs from listing view
    const listProjection = {
      orderId: 1,
      userId: 1,
      customer: 1,
      shippingAddress: 1,
      pricing: 1,
      payment: 1,
      status: 1,
      approvalStatus: 1,
      approvalAudit: 1,
      approvalHistory: 1,
      isTestOrder: 1,
      testDesignation: 1,
      tracking: 1,
      shiprocketOrder: 1,
      statusHistory: 1,
      createdAt: 1,
      updatedAt: 1,
      'items.productId': 1,
      'items.name': 1,
      'items.size': 1,
      'items.color': 1,
      'items.quantity': 1,
      'items.price': 1,
    }

    const [total, orders] = await Promise.all([
      Order.countDocuments(filter),
      Order.find(filter, listProjection).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ])

    const totalPages = Math.ceil(total / limit) || 1

    res.status(200).json({
      success: true,
      orders,
      pagination: {
        page,
        limit,
        total,
        pages: totalPages,
      },
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] getAdminOrders error:',
      error instanceof Error ? error.message : 'Unknown query error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while retrieving administrative order list.',
    })
  }
}

/**
 * GET /api/admin/orders/:orderId
 * Retrieves any single order by orderId without customer ownership restriction.
 * Enriches response with SKU mappings and internal profit metrics for authorized admins.
 * Protected by requireAuth and requireAdmin.
 */

/**
 * GET /api/admin/orders/:orderId
 * Retrieves any single order by orderId without customer ownership restriction.
 * Enriches response with fulfillment review for authorized admins.
 * Protected by requireAuth and requireAdmin.
 */
export const getAdminOrderById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params

    if (!orderId || typeof orderId !== 'string') {
      res.status(400).json({
        success: false,
        message: 'Order ID is required.',
      })
      return
    }

    const order = await Order.findOne({ orderId: orderId.trim() })

    if (!order) {
      res.status(404).json({
        success: false,
        message: 'Order not found.',
      })
      return
    }

    const serializedOrder = typeof order.toObject === 'function' ? order.toObject() : order
    const fulfillmentReview = await enrichOrderFulfillmentReview(order)

    res.status(200).json({
      success: true,
      order: serializedOrder,
      fulfillmentReview,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] getAdminOrderById error:',
      error instanceof Error ? error.message : 'Unknown lookup error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while retrieving order details.',
    })
  }
}

/**
 * GET /api/admin/orders/:orderId/assets
 * Securely resolves artwork and preview storage assets for an order
 * and generates short-lived presigned GET URLs for admin viewing.
 * Protected by requireAuth and requireAdmin.
 */
export const getAdminOrderAssets = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params

    if (!orderId || typeof orderId !== 'string' || !orderId.trim()) {
      res.status(400).json({
        success: false,
        message: 'Order ID is required.',
      })
      return
    }

    const cleanOrderId = orderId.trim()
    const order = await Order.findOne({ orderId: cleanOrderId })

    if (!order) {
      res.status(404).json({
        success: false,
        message: `Order '${cleanOrderId}' not found.`,
      })
      return
    }

    const expiresInSeconds = 120 // 2 minutes short-lived URL
    const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString()

    const itemAssets = await resolveOrderSecureAssets({
      orderId: cleanOrderId,
      items: order.items || [],
      expiresInSeconds,
    })

    res.status(200).json({
      success: true,
      orderId: cleanOrderId,
      expiresInSeconds,
      expiresAt,
      items: itemAssets,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] getAdminOrderAssets error:',
      error instanceof Error ? error.message : 'Unknown asset resolution error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while retrieving secure order assets.',
    })
  }
}

/**
 * PATCH /api/admin/orders/:orderId/status
 * Updates the order lifecycle status with state transition rules and status history.
 * Protected by requireAuth and requireAdmin.
 */
export const updateAdminOrderStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params
    const { status, note, trackingNumber, carrier } = req.body

    if (!orderId || typeof orderId !== 'string' || !orderId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid Order ID is required.',
      })
      return
    }

    if (!status || typeof status !== 'string' || !status.trim()) {
      res.status(400).json({
        success: false,
        message: 'Order status is required and must be a string.',
      })
      return
    }

    const normalizedStatus = status.trim().toLowerCase()
    if (!ALLOWED_ORDER_STATUSES.includes(normalizedStatus as OrderStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid order status. Allowed values: ${ALLOWED_ORDER_STATUSES.join(', ')}`,
      })
      return
    }

    const cleanOrderId = orderId.trim()
    const order = await Order.findOne({ orderId: cleanOrderId })

    if (!order) {
      res.status(404).json({
        success: false,
        message: `Order '${cleanOrderId}' not found.`,
      })
      return
    }

    // 1. State Transition Validation Rules
    // Rule A: Cancelled orders cannot be transitioned back into active fulfillment
    if (order.status === 'cancelled' && normalizedStatus !== 'cancelled') {
      res.status(400).json({
        success: false,
        message: 'Cannot transition a cancelled order back into active fulfillment.',
      })
      return
    }

    // Rule B: Delivered orders cannot be regressed to earlier fulfillment stages
    if (
      order.status === 'delivered' &&
      normalizedStatus !== 'delivered' &&
      normalizedStatus !== 'cancelled'
    ) {
      res.status(400).json({
        success: false,
        message: 'Delivered orders cannot be regressed to earlier fulfillment stages.',
      })
      return
    }

    // Rule C: Active fulfillment progression requires prior administrative approval
    const FULFILLMENT_STAGES: OrderStatus[] = [
      'processing',
      'packed',
      'shipped',
      'out_for_delivery',
      'delivered',
    ]
    if (FULFILLMENT_STAGES.includes(normalizedStatus as OrderStatus)) {
      const currentApproval = order.approvalStatus || 'pending_review'
      if (currentApproval !== 'approved') {
        res.status(400).json({
          success: false,
          message: `Order fulfillment cannot proceed. The order has not been approved (current approval status: '${currentApproval}'). Admin approval is required before moving to fulfillment.`,
        })
        return
      }
    }

    // If identical status and no tracking updates, return current order cleanly
    if (order.status === normalizedStatus && !trackingNumber && !carrier) {
      res.status(200).json({
        success: true,
        message: `Order is already in '${normalizedStatus}' status.`,
        order,
      })
      return
    }

    // 2. Prepare Updates
    const updateQuery: Record<string, any> = {
      $set: {
        status: normalizedStatus as OrderStatus,
      },
    }

    // If tracking info is provided alongside status (especially when moving to shipped)
    if (trackingNumber !== undefined || carrier !== undefined) {
      if (trackingNumber !== undefined) {
        if (typeof trackingNumber !== 'string' || !trackingNumber.trim()) {
          res.status(400).json({
            success: false,
            message: 'Tracking number must be a non-empty string when provided.',
          })
          return
        }
        if (trackingNumber.trim().length > 100) {
          res.status(400).json({
            success: false,
            message: 'Tracking number cannot exceed 100 characters.',
          })
          return
        }
      }

      if (carrier !== undefined) {
        if (typeof carrier !== 'string' || !carrier.trim()) {
          res.status(400).json({
            success: false,
            message: 'Carrier must be a non-empty string when provided.',
          })
          return
        }
        if (carrier.trim().length > 100) {
          res.status(400).json({
            success: false,
            message: 'Carrier cannot exceed 100 characters.',
          })
          return
        }
      }

      updateQuery.$set.tracking = {
        trackingNumber: trackingNumber !== undefined ? trackingNumber.trim() : (order.tracking?.trackingNumber || ''),
        carrier: carrier !== undefined ? carrier.trim() : (order.tracking?.carrier || ''),
        updatedAt: new Date(),
      }
    }

    // 3. Append Status History Entry with Server Timestamp
    const changedBy = (req as any).user?.email || (req as any).user?.name || 'Admin'
    const historyEntry = {
      status: normalizedStatus as OrderStatus,
      changedAt: new Date(),
      note: typeof note === 'string' && note.trim() ? note.trim() : `Status updated to ${normalizedStatus}`,
      changedBy,
    }

    updateQuery.$push = {
      statusHistory: historyEntry,
    }

    const updatedOrder = await Order.findOneAndUpdate(
      { orderId: cleanOrderId },
      updateQuery,
      { new: true }
    )

    if (!updatedOrder) {
      res.status(404).json({
        success: false,
        message: 'Order not found.',
      })
      return
    }

    // Sync cancellation with Shiprocket if order transitions to cancelled cleanly
    if (
      normalizedStatus === 'cancelled' &&
      updatedOrder.shiprocketOrder?.orderId &&
      updatedOrder.shiprocketOrder.status !== 'cancelled'
    ) {
      cancelShiprocketOrder([updatedOrder.shiprocketOrder.orderId])
        .then(async (resCancel) => {
          if (resCancel.success && updatedOrder.shiprocketOrder) {
            updatedOrder.shiprocketOrder.status = 'cancelled'
            updatedOrder.shiprocketOrder.updatedAt = new Date()
            await updatedOrder.save()
          }
        })
        .catch((err) => {
          console.warn('[AdminOrderController] Shiprocket cancel sync warning:', err?.message)
        })
    }

    // Dispatch status update notification to customer (idempotent, fail-safe)
    sendOrderStatusUpdateNotification(updatedOrder, order.status, normalizedStatus).catch((notifErr) => {
      console.error('[AdminOrderController] sendOrderStatusUpdateNotification error:', notifErr)
    })

    res.status(200).json({
      success: true,
      message: `Order status updated to '${normalizedStatus}' successfully.`,
      order: updatedOrder,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] updateAdminOrderStatus error:',
      error instanceof Error ? error.message : 'Unknown status update error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while updating order status.',
    })
  }
}

/**
 * PATCH /api/admin/orders/:orderId/tracking
 * Updates carrier and tracking number for an order with strict validation.
 * Protected by requireAuth and requireAdmin.
 */
export const updateAdminOrderTracking = async (req: Request, res: Response): Promise<void> => {
  try {
    const { orderId } = req.params
    const { trackingNumber, carrier } = req.body

    if (!orderId || typeof orderId !== 'string' || !orderId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid Order ID is required.',
      })
      return
    }

    // 1. Validate Tracking Number
    if (trackingNumber === undefined || typeof trackingNumber !== 'string') {
      res.status(400).json({
        success: false,
        message: 'Tracking number is required and must be a string.',
      })
      return
    }

    const cleanTrackingNumber = trackingNumber.trim()
    if (!cleanTrackingNumber) {
      res.status(400).json({
        success: false,
        message: 'Tracking number cannot be empty.',
      })
      return
    }

    if (cleanTrackingNumber.length > 100) {
      res.status(400).json({
        success: false,
        message: 'Tracking number cannot exceed 100 characters.',
      })
      return
    }

    // 2. Validate Carrier
    if (carrier === undefined || typeof carrier !== 'string') {
      res.status(400).json({
        success: false,
        message: 'Carrier is required and must be a string.',
      })
      return
    }

    const cleanCarrier = carrier.trim()
    if (!cleanCarrier) {
      res.status(400).json({
        success: false,
        message: 'Carrier cannot be empty.',
      })
      return
    }

    if (cleanCarrier.length > 100) {
      res.status(400).json({
        success: false,
        message: 'Carrier cannot exceed 100 characters.',
      })
      return
    }

    const cleanOrderId = orderId.trim()
    const order = await Order.findOne({ orderId: cleanOrderId })

    if (!order) {
      res.status(404).json({
        success: false,
        message: `Order '${cleanOrderId}' not found.`,
      })
      return
    }

    // 3. Save Server-Generated Timestamp
    const tracking = {
      trackingNumber: cleanTrackingNumber,
      carrier: cleanCarrier,
      updatedAt: new Date(),
    }

    const updatedOrder = await Order.findOneAndUpdate(
      { orderId: cleanOrderId },
      { $set: { tracking } },
      { new: true }
    )

    if (!updatedOrder) {
      res.status(404).json({
        success: false,
        message: 'Order not found.',
      })
      return
    }

    res.status(200).json({
      success: true,
      message: 'Tracking information updated successfully.',
      order: updatedOrder,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] updateAdminOrderTracking error:',
      error instanceof Error ? error.message : 'Unknown tracking update error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while updating order tracking.',
    })
  }
}

/**
 * POST /api/admin/orders/:orderId/approval
 * Transitions the order approval status (approve, reject, hold, reset_review)
 * Records reviewer identity, timestamp, reasons, and audit history.
 * Strictly prevents duplicate approvals and invalid transitions.
 * Does NOT call external fulfillment APIs or charge customer payments.
 */
export const updateAdminOrderApproval = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    // 1. Role verification check if user context is present
    if (req.user?.role && req.user.role !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Access denied: Administrator privileges required.',
      })
      return
    }

    // 2. Authenticated reviewer identity resolution (strictly derived from authenticated server context)
    const reviewer = typeof req.user?.email === 'string' ? req.user.email.trim() : ''
    if (!reviewer) {
      res.status(401).json({
        success: false,
        message: 'Authenticated admin reviewer identity is required. Approval action rejected.',
      })
      return
    }

    const { orderId } = req.params
    const { action, reason, notes } = req.body

    if (!orderId || typeof orderId !== 'string' || !orderId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid Order ID is required.',
      })
      return
    }

    if (!action || typeof action !== 'string' || !['approve', 'reject', 'hold', 'reset_review'].includes(action.trim().toLowerCase())) {
      res.status(400).json({
        success: false,
        message: "Action is required and must be one of: 'approve', 'reject', 'hold', 'reset_review'.",
      })
      return
    }

    const normalizedAction = action.trim().toLowerCase()
    const cleanOrderId = orderId.trim()
    const order = await Order.findOne({ orderId: cleanOrderId })

    if (!order) {
      res.status(404).json({
        success: false,
        message: `Order '${cleanOrderId}' not found.`,
      })
      return
    }

    const currentStatus: OrderApprovalStatus = order.approvalStatus || 'pending_review'

    // Duplicate and redundant transition checks
    if (normalizedAction === 'approve' && currentStatus === 'approved') {
      res.status(400).json({
        success: false,
        message: 'Order is already approved. Duplicate approval is prevented.',
      })
      return
    }

    if (normalizedAction === 'reject' && currentStatus === 'rejected') {
      res.status(400).json({
        success: false,
        message: 'Order is already rejected.',
      })
      return
    }

    if (normalizedAction === 'hold' && currentStatus === 'on_hold') {
      res.status(400).json({
        success: false,
        message: 'Order is already on hold.',
      })
      return
    }

    // Fulfillment readiness check enforcement prior to approval
    if (normalizedAction === 'approve') {
      const review = await enrichOrderFulfillmentReview(order)

      const approvalBlockers: string[] = []
      if (!review.paymentSatisfied) {
        approvalBlockers.push(
          `Customer payment is not completed (current payment status: '${review.paymentStatus}'). Unpaid orders cannot be approved.`
        )
      }
      if (review.missingAddressFields.length > 0) {
        approvalBlockers.push(
          `Shipping address is incomplete. Missing: ${review.missingAddressFields.join(', ')}.`
        )
      }
      if (!order.items || order.items.length === 0) {
        approvalBlockers.push('Order does not contain any items.')
      }

      if (approvalBlockers.length > 0) {
        res.status(400).json({
          success: false,
          message: `Cannot approve order. Fulfillment readiness checks failed: ${approvalBlockers.join(' ')}`,
          blockers: approvalBlockers,
          fulfillmentReview: review,
        })
        return
      }
    }

    // Reason validation
    const cleanReason = typeof reason === 'string' ? reason.trim() : ''
    const cleanNotes = typeof notes === 'string' ? notes.trim() : ''

    if (normalizedAction === 'reject' && cleanReason.length < 3) {
      res.status(400).json({
        success: false,
        message: 'A specific rejection reason (at least 3 characters) is required when rejecting an order.',
      })
      return
    }

    if (normalizedAction === 'hold' && cleanReason.length < 3 && cleanNotes.length < 3) {
      res.status(400).json({
        success: false,
        message: 'A reason or note explaining why the order is placed on hold is required.',
      })
      return
    }

    let targetStatus: OrderApprovalStatus
    if (normalizedAction === 'approve') targetStatus = 'approved'
    else if (normalizedAction === 'reject') targetStatus = 'rejected'
    else if (normalizedAction === 'hold') targetStatus = 'on_hold'
    else targetStatus = 'pending_review'

    const now = new Date()

    order.approvalStatus = targetStatus
    order.approvalAudit = {
      status: targetStatus,
      reviewedBy: reviewer,
      reviewedAt: now,
      rejectionReason: normalizedAction === 'reject' ? cleanReason : undefined,
      holdReason: normalizedAction === 'hold' ? (cleanReason || cleanNotes) : undefined,
      notes: cleanNotes || (normalizedAction === 'approve' ? 'Approved for fulfillment' : cleanReason),
    }

    if (!order.approvalHistory) {
      order.approvalHistory = []
    }
    order.approvalHistory.push({
      status: targetStatus,
      changedAt: now,
      changedBy: reviewer,
      reason: cleanReason || undefined,
      notes: cleanNotes || undefined,
    })

    await order.save()

    const fulfillmentReview = await enrichOrderFulfillmentReview(order)

    res.status(200).json({
      success: true,
      message: `Order approval status successfully updated to '${targetStatus}'.`,
      order,
      fulfillmentReview,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] updateAdminOrderApproval error:',
      error instanceof Error ? error.message : 'Unknown approval update error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while updating order approval status.',
    })
  }
}

/**
 * POST /api/admin/orders/:orderId/test-designation
 * Explicitly designates or removes test-order status on an order.
 * Restricted strictly to authorized administrators.
 * Persists test designation audit details without modifying customer payment status.
 */
export const updateAdminOrderTestDesignation = async (req: Request, res: Response): Promise<void> => {
  try {
    if ((req as any).user?.role && (req as any).user.role !== 'admin') {
      res.status(403).json({
        success: false,
        message: 'Access denied: Administrator privileges required.',
      })
      return
    }

    const { orderId } = req.params
    const { isTestOrder, reason } = req.body

    if (!orderId || typeof orderId !== 'string' || !orderId.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid Order ID is required.',
      })
      return
    }

    if (typeof isTestOrder !== 'boolean') {
      res.status(400).json({
        success: false,
        message: 'Field "isTestOrder" must be a boolean (true or false).',
      })
      return
    }

    const cleanOrderId = orderId.trim()
    const order = await Order.findOne({ orderId: cleanOrderId })

    if (!order) {
      res.status(404).json({
        success: false,
        message: `Order '${cleanOrderId}' not found.`,
      })
      return
    }

    const adminUser = (req as any).user?.email || (req as any).user?.name || 'Admin'
    const now = new Date()

    order.isTestOrder = isTestOrder
    order.testDesignation = {
      isTestOrder,
      designatedBy: adminUser,
      designatedAt: now,
      reason: typeof reason === 'string' ? reason.trim() : undefined,
    }

    // Persist without modifying customer payment status or pricing
    await order.save()

    const review = await enrichOrderFulfillmentReview(order)

    res.status(200).json({
      success: true,
      message: isTestOrder
        ? `Order '${cleanOrderId}' successfully designated as an authorized test order.`
        : `Test order designation removed from order '${cleanOrderId}'.`,
      isTestOrder: order.isTestOrder,
      testDesignation: order.testDesignation,
      fulfillmentReview: review,
      order,
    })
  } catch (error: unknown) {
    console.error(
      '[AdminOrderController] updateAdminOrderTestDesignation error:',
      error instanceof Error ? error.message : 'Server error'
    )
    res.status(500).json({
      success: false,
      message: 'Server error while updating test order designation.',
    })
  }
}

