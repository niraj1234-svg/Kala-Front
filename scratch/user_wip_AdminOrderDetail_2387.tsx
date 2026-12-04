import React, { useState, useEffect, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  fetchAdminOrderById,
  fetchAdminOrderAssets,
  updateAdminOrderStatus,
  updateAdminOrderTracking,
  updateAdminOrderApproval,
  updateAdminOrderTestDesignation,
  retryAdminOrderShipment,
  trackAdminOrderShipment,
  getAdminOrderShippingLabel,
  getAdminOrderInvoice,
  scheduleAdminOrderPickup,
  type AdminOrder,
  type AdminOrderStatus,
  type AdminOrderApprovalStatus,
  type AdminOrderFulfillmentReview,
  type AdminOrderAssetsResponse,
  type ViewPosition,
  type ShiprocketShipmentStatus,
  type AdminTrackingScan,
} from '../../services/adminApi'
import '../../styles/Admin.css'

const STATUS_OPTIONS: AdminOrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
]

export const AdminOrderDetail: React.FC = () => {
  const { orderId } = useParams<{ orderId: string }>()
  const [order, setOrder] = useState<AdminOrder | null>(null)
  const [fulfillmentReview, setFulfillmentReview] = useState<AdminOrderFulfillmentReview | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Status form state
  const [selectedStatus, setSelectedStatus] = useState<AdminOrderStatus>('pending')
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false)
  const [statusFeedback, setStatusFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Tracking form state
  const [trackingNumber, setTrackingNumber] = useState<string>('')
  const [carrier, setCarrier] = useState<string>('')
  const [isUpdatingTracking, setIsUpdatingTracking] = useState<boolean>(false)
  const [trackingFeedback, setTrackingFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Approval workflow modal state
  const [pendingApprovalAction, setPendingApprovalAction] = useState<
    'approve' | 'reject' | 'hold' | 'reset_review' | null
  >(null)
  const [actionReason, setActionReason] = useState<string>('')
  const [actionNotes, setActionNotes] = useState<string>('')
  const [isSubmittingApproval, setIsSubmittingApproval] = useState<boolean>(false)
  const [approvalFeedback, setApprovalFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Test designation state
  const [isUpdatingTestDesignation, setIsUpdatingTestDesignation] = useState<boolean>(false)

  // Secure R2 Asset state
  const [assetsData, setAssetsData] = useState<AdminOrderAssetsResponse | null>(null)
  const [isLoadingAssets, setIsLoadingAssets] = useState<boolean>(false)
  const [assetsError, setAssetsError] = useState<string | null>(null)
  const [urlExpiresAt, setUrlExpiresAt] = useState<number | null>(null)
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0)
  const [selectedViewByItem, setSelectedViewByItem] = useState<Record<number, ViewPosition>>({})

  // Shiprocket Shipping state
  const [isRetryingShipment, setIsRetryingShipment] = useState<boolean>(false)
  const [isTrackingLoading, setIsTrackingLoading] = useState<boolean>(false)
  const [isLabelLoading, setIsLabelLoading] = useState<boolean>(false)
  const [isInvoiceLoading, setIsInvoiceLoading] = useState<boolean>(false)
  const [isPickupLoading, setIsPickupLoading] = useState<boolean>(false)
  const [shippingFeedback, setShippingFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [copiedAwb, setCopiedAwb] = useState<boolean>(false)
  const [trackingModalOpen, setTrackingModalOpen] = useState<boolean>(false)
  const [liveTrackingData, setLiveTrackingData] = useState<{
    currentStatus?: string
    currentLocation?: string
    etd?: string
    scans: AdminTrackingScan[]
  } | null>(null)
  const [pickupModalOpen, setPickupModalOpen] = useState<boolean>(false)
  const [pickupDateInput, setPickupDateInput] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d.toISOString().split('T')[0]
  })

  const loadOrder = useCallback(async () => {
    if (!orderId) return
    setIsLoading(true)
    setErrorMessage(null)

    try {
      const data = await fetchAdminOrderById(orderId)
      setOrder(data.order)
      setFulfillmentReview(data.fulfillmentReview || null)
      setSelectedStatus(data.order.status)
      setTrackingNumber(data.order.tracking?.trackingNumber || '')
      setCarrier(data.order.tracking?.carrier || '')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve order details.'
      setErrorMessage(msg)
    } finally {
      setIsLoading(false)
    }
  }, [orderId])

  const loadOrderAssets = useCallback(async () => {
    if (!orderId) return
    setIsLoadingAssets(true)
    setAssetsError(null)

    try {
      const data = await fetchAdminOrderAssets(orderId)
      setAssetsData(data)
      const expiresMs = new Date(data.expiresAt).getTime()
      setUrlExpiresAt(expiresMs)
      setSecondsRemaining(Math.max(0, Math.round((expiresMs - Date.now()) / 1000)))
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve secure design assets.'
      setAssetsError(msg)
    } finally {
      setIsLoadingAssets(false)
    }
  }, [orderId])

  useEffect(() => {
    loadOrder()
  }, [loadOrder])

  // Automatically fetch secure R2 assets when order has custom apparel items
  useEffect(() => {
    if (order?.orderId) {
      const hasCustom = (order.items || []).some(
        (it) =>
          it.customization &&
          (it.customization.layers ||
            it.customization.previewAssets ||
            it.customization.artworkUrl ||
            it.customization.previewUrl ||
            it.customization.frontPreviewUrl ||
            it.customization.backPreviewUrl ||
            it.customization.frontText ||
            it.customization.backText)
      )
      if (hasCustom) {
        loadOrderAssets()
      }
    }
  }, [order, loadOrderAssets])

  // Live countdown timer for short-lived presigned URLs
  useEffect(() => {
    if (!urlExpiresAt) return

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.round((urlExpiresAt - Date.now()) / 1000))
      setSecondsRemaining(remaining)
    }, 1000)

    return () => clearInterval(interval)
  }, [urlExpiresAt])

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!order) return
    setIsUpdatingStatus(true)
    setStatusFeedback(null)

    try {
      const result = await updateAdminOrderStatus(order.orderId, selectedStatus)
      setOrder(result.order)
      setStatusFeedback({ type: 'success', message: 'Order status updated successfully.' })
      // Refresh order details from backend to ensure all side-effects and history are loaded
      await loadOrder()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update order status.'
      setStatusFeedback({ type: 'error', message: msg })
      // On backend rejection, refresh order to reset selectedStatus to actual server status
      await loadOrder()
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  const handleTrackingSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!order) return
    setTrackingFeedback(null)

    const trimmedCarrier = carrier.trim()
    const trimmedTracking = trackingNumber.trim()

    if (!trimmedCarrier) {
      setTrackingFeedback({ type: 'error', message: 'Carrier is required.' })
      return
    }
    if (trimmedCarrier.length > 100) {
      setTrackingFeedback({ type: 'error', message: 'Carrier cannot exceed 100 characters.' })
      return
    }
    if (!trimmedTracking) {
      setTrackingFeedback({ type: 'error', message: 'Tracking number is required.' })
      return
    }
    if (trimmedTracking.length > 100) {
      setTrackingFeedback({ type: 'error', message: 'Tracking number cannot exceed 100 characters.' })
      return
    }

    setIsUpdatingTracking(true)

    try {
      const result = await updateAdminOrderTracking(order.orderId, {
        trackingNumber: trimmedTracking,
        carrier: trimmedCarrier,
      })
      setOrder(result.order)
      setTrackingFeedback({ type: 'success', message: 'Tracking details updated successfully.' })
      await loadOrder()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update tracking details.'
      setTrackingFeedback({ type: 'error', message: msg })
      await loadOrder()
    } finally {
      setIsUpdatingTracking(false)
    }
  }

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(price)
  }

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return dateStr
    }
  }

  const resolveItemImage = (imgSrc?: string) => {
    if (!imgSrc) return ''
    if (imgSrc.startsWith('data:') || imgSrc.startsWith('http://') || imgSrc.startsWith('https://') || imgSrc.startsWith('/')) {
      return imgSrc
    }
    return `/assets/${imgSrc}`
  }

  const handleDownloadFile = async (fileUrl: string, defaultFilename: string) => {
    try {
      const res = await fetch(fileUrl)
      if (!res.ok) throw new Error('Download request failed')
      const blob = await res.blob()
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = defaultFilename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(blobUrl)
    } catch {
      // Fallback for sandboxed or cross-origin restrictions
      const link = document.createElement('a')
      link.href = fileUrl
      link.target = '_blank'
      link.download = defaultFilename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
  }

  const handleDownloadArtwork = (artworkUrl: string, orderId: string, itemIdx: number) => {
    handleDownloadFile(artworkUrl, `KALA-Artwork-${orderId}-Item${itemIdx + 1}.png`)
  }

  const handleDownloadPreview = (previewUrl: string, orderId: string, itemIdx: number) => {
    handleDownloadFile(previewUrl, `KALA-Production-Preview-${orderId}-Item${itemIdx + 1}.png`)
  }

  const getStatusBadgeClass = (status: AdminOrderStatus) => {
    switch (status) {
      case 'confirmed':
      case 'delivered':
        return 'status-badge status-success'
      case 'processing':
      case 'shipped':
        return 'status-badge status-info'
      case 'cancelled':
        return 'status-badge status-danger'
      default:
        return 'status-badge status-warning'
    }
  }

  const getShiprocketStatusBadgeClass = (status?: ShiprocketShipmentStatus) => {
    switch (status) {
      case 'delivered':
        return 'status-badge status-success'
      case 'out_for_delivery':
        return 'status-badge status-cyan'
      case 'in_transit':
      case 'pickup_completed':
        return 'status-badge status-info'
      case 'pickup_scheduled':
        return 'status-badge status-purple'
      case 'awb_assigned':
      case 'label_generated':
      case 'created':
        return 'status-badge status-info'
      case 'rto_initiated':
      case 'rto_delivered':
        return 'status-badge status-orange'
      case 'failed':
        return 'status-badge status-danger'
      default:
        return 'status-badge status-neutral'
    }
  }

  const formatShiprocketStatusDisplay = (status?: ShiprocketShipmentStatus) => {
    switch (status) {
      case 'pending':
        return 'Pending Fulfillment'
      case 'created':
        return 'Order Created in Shiprocket'
      case 'awb_assigned':
        return 'AWB Assigned'
      case 'label_generated':
        return 'Label Generated'
      case 'pickup_scheduled':
        return 'Pickup Scheduled'
      case 'pickup_completed':
        return 'Picked Up'
      case 'in_transit':
        return 'In Transit'
      case 'out_for_delivery':
        return 'Out for Delivery'
      case 'delivered':
        return 'Delivered'
      case 'rto_initiated':
        return 'RTO Initiated'
      case 'rto_delivered':
        return 'RTO Delivered'
      case 'cancelled':
        return 'Shipment Cancelled'
      case 'failed':
        return 'Fulfillment Failed'
      default:
        return 'Not Initiated'
    }
  }

  const handleCopyAwb = (awb: string) => {
    if (!awb) return
    navigator.clipboard.writeText(awb)
    setCopiedAwb(true)
    setTimeout(() => setCopiedAwb(false), 2000)
  }

  const handleRetryShipment = async () => {
    if (!order) return
    setIsRetryingShipment(true)
    setShippingFeedback(null)
    try {
      const res = await retryAdminOrderShipment(order.orderId)
      if (res.success) {
        setShippingFeedback({ type: 'success', message: res.message || 'Shipment fulfillment retried successfully.' })
        await loadOrder()
      } else {
        setShippingFeedback({ type: 'error', message: res.message || 'Failed to retry shipment.' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error retrying shipment.'
      setShippingFeedback({ type: 'error', message: msg })
    } finally {
      setIsRetryingShipment(false)
    }
  }

  const handleTrackShipment = async () => {
    if (!order) return
    setIsTrackingLoading(true)
    setShippingFeedback(null)
    try {
      const res = await trackAdminOrderShipment(order.orderId)
      if (res.success) {
        setLiveTrackingData({
          currentStatus: res.currentStatus,
          currentLocation: res.currentLocation,
          etd: res.etd,
          scans: res.scans || [],
        })
        setTrackingModalOpen(true)
        await loadOrder()
      } else {
        setShippingFeedback({ type: 'error', message: res.message || 'Failed to retrieve tracking data.' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error retrieving tracking data.'
      setShippingFeedback({ type: 'error', message: msg })
    } finally {
      setIsTrackingLoading(false)
    }
  }

  const handleDownloadLabel = async () => {
    if (!order) return
    if (order.shiprocketOrder?.labelUrl) {
      window.open(order.shiprocketOrder.labelUrl, '_blank', 'noopener,noreferrer')
      return
    }
    setIsLabelLoading(true)
    setShippingFeedback(null)
    try {
      const res = await getAdminOrderShippingLabel(order.orderId)
      if (res.success && res.labelUrl) {
        window.open(res.labelUrl, '_blank', 'noopener,noreferrer')
        await loadOrder()
      } else {
        setShippingFeedback({ type: 'error', message: res.message || 'Failed to generate shipping label.' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error generating shipping label.'
      setShippingFeedback({ type: 'error', message: msg })
    } finally {
      setIsLabelLoading(false)
    }
  }

  const handleDownloadInvoice = async () => {
    if (!order) return
    if (order.shiprocketOrder?.invoiceUrl) {
      window.open(order.shiprocketOrder.invoiceUrl, '_blank', 'noopener,noreferrer')
      return
    }
    setIsInvoiceLoading(true)
    setShippingFeedback(null)
    try {
      const res = await getAdminOrderInvoice(order.orderId)
      if (res.success && res.invoiceUrl) {
        window.open(res.invoiceUrl, '_blank', 'noopener,noreferrer')
        await loadOrder()
      } else {
        setShippingFeedback({ type: 'error', message: res.message || 'Failed to generate invoice.' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error generating invoice.'
      setShippingFeedback({ type: 'error', message: msg })
    } finally {
      setIsInvoiceLoading(false)
    }
  }

  const handleSchedulePickup = async () => {
    if (!order) return
    setIsPickupLoading(true)
    setShippingFeedback(null)
    try {
      const res = await scheduleAdminOrderPickup(order.orderId, pickupDateInput || undefined)
      if (res.success) {
        setShippingFeedback({
          type: 'success',
          message: `Pickup scheduled successfully! Token: ${res.pickupTokenNumber || 'Assigned'}${res.pickupScheduledDate ? ` (Date: ${res.pickupScheduledDate})` : ''}`,
        })
        setPickupModalOpen(false)
        await loadOrder()
      } else {
        setShippingFeedback({ type: 'error', message: res.message || 'Failed to schedule pickup.' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error scheduling pickup.'
      setShippingFeedback({ type: 'error', message: msg })
    } finally {
      setIsPickupLoading(false)
    }
  }

  const getApprovalBadgeClass = (status?: AdminOrderApprovalStatus) => {
    switch (status) {
      case 'approved':
        return 'status-badge status-success'
      case 'rejected':
        return 'status-badge status-danger'
      case 'on_hold':
        return 'status-badge status-info'
      case 'pending_review':
      default:
        return 'status-badge status-warning'
    }
  }

  const formatApprovalDisplay = (status?: AdminOrderApprovalStatus) => {
    switch (status) {
      case 'approved':
        return 'Approved for Fulfillment'
      case 'rejected':
        return 'Order Rejected'
      case 'on_hold':
        return 'Placed on Hold'
      case 'pending_review':
      default:
        return 'Pending Admin Review'
    }
  }

  const handleToggleTestDesignation = async () => {
    if (!order?.orderId) return
    const newStatus = !order.isTestOrder
    let promptReason: string | undefined = undefined

    if (newStatus) {
      const input = window.prompt(
        'Enter reason for designating this order as an authorized test order (e.g., Sandbox fulfillment integration test):'
      )
      if (input === null) return // User cancelled prompt
      promptReason = input.trim() || undefined
    }

    setIsUpdatingTestDesignation(true)
    try {
      const res = await updateAdminOrderTestDesignation(order.orderId, {
        isTestOrder: newStatus,
        reason: promptReason,
      })
      setOrder(res.order)
      if (res.fulfillmentReview) {
        setFulfillmentReview(res.fulfillmentReview)
      }
      setApprovalFeedback({
        type: 'success',
        message: res.message,
      })
    } catch (err: unknown) {
      setApprovalFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update test designation.',
      })
    } finally {
      setIsUpdatingTestDesignation(false)
    }
  }

  const handleApprovalActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!orderId || !pendingApprovalAction) return

    if (pendingApprovalAction === 'reject' && (!actionReason || actionReason.trim().length < 3)) {
      setApprovalFeedback({
        type: 'error',
        message: 'A rejection reason of at least 3 characters is required.',
      })
      return
    }

    if (
      pendingApprovalAction === 'hold' &&
      (!actionReason || actionReason.trim().length < 3) &&
      (!actionNotes || actionNotes.trim().length < 3)
    ) {
      setApprovalFeedback({
        type: 'error',
        message: 'A reason or note explaining why the order is placed on hold is required.',
      })
      return
    }

    setIsSubmittingApproval(true)
    setApprovalFeedback(null)

    try {
      const res = await updateAdminOrderApproval(orderId, {
        action: pendingApprovalAction,
        reason: actionReason.trim(),
        notes: actionNotes.trim(),
      })
      setOrder(res.order)
      if (res.fulfillmentReview) {
        setFulfillmentReview(res.fulfillmentReview)
      }
      setApprovalFeedback({
        type: 'success',
        message: res.message || `Order successfully updated to ${res.order.approvalStatus}.`,
      })
      setPendingApprovalAction(null)
      setActionReason('')
      setActionNotes('')
      setTimeout(() => setApprovalFeedback(null), 5000)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update order approval status.'
      setApprovalFeedback({
        type: 'error',
        message: msg,
      })
    } finally {
      setIsSubmittingApproval(false)
    }
  }

  if (isLoading) {
    return (
      <div className="admin-page-container">
        <div className="admin-state-container" role="status">
          <div className="admin-spinner" />
          <p>Loading order details...</p>
        </div>
      </div>
    )
  }

  if (errorMessage || !order) {
    return (
      <div className="admin-page-container">
        <div className="admin-state-container admin-state-error">
          <p className="admin-error-text">{errorMessage || 'Order not found.'}</p>
          <div className="admin-btn-group">
            <button type="button" className="admin-btn admin-btn-primary" onClick={loadOrder}>
              Retry
            </button>
            <Link to="/admin/orders" className="admin-btn admin-btn-secondary">
              Back to Orders
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-page-container">
      {/* Top Breadcrumb / Back Link */}
      <div className="admin-detail-breadcrumb">
        <Link to="/admin/orders" className="admin-back-link">
          ← Back to Orders List
        </Link>
      </div>

      {/* Header with Order ID & Status */}
      <header className="admin-detail-header">
        <div>
          <div className="admin-detail-title-row">
            <h1 className="admin-page-title">Order {order.orderId}</h1>
            <span className={getStatusBadgeClass(order.status)}>
              {order.status.toUpperCase()}
            </span>
          </div>
          <p className="admin-page-subtitle">
            Placed on {formatDate(order.createdAt)} • Customer ID:{' '}
            <span className="font-mono">{order.userId || 'Guest Order'}</span>
          </p>
        </div>
      </header>

      {/* Global Approval Feedback */}
      {approvalFeedback && (
        <div
          className={`admin-feedback-alert ${
            approvalFeedback.type === 'success' ? 'feedback-success' : 'feedback-error'
          }`}
          style={{ marginBottom: '1.25rem' }}
          role="alert"
        >
          {approvalFeedback.message}
        </div>
      )}

      {/* Admin Order Review & Approval Workflow Card */}
      <div className="admin-card-section" style={{ marginBottom: '1.5rem', background: '#121215', borderColor: '#27272a' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#27272a]">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold text-white tracking-wide uppercase font-mono">
                Order Review & Fulfillment Approval
              </h2>
              <span className={getApprovalBadgeClass(order.approvalStatus)}>
                {formatApprovalDisplay(order.approvalStatus)}
              </span>
            </div>
            <p className="text-xs text-[#a1a1aa] mt-1">
              Order Evaluation &amp; Admin Approval Control
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#9ca3af]">Payment:</span>
            <span className={order.payment?.status === 'paid' ? 'payment-badge-paid' : 'payment-badge-pending'}>
              {(order.payment?.status || 'pending').toUpperCase()}
            </span>
            <span className="text-xs text-[#9ca3af] ml-2">Fulfillment:</span>
            <span className={getStatusBadgeClass(order.status)}>
              {order.status.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Financial Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-4 p-4 rounded-xl bg-[#18181b] border border-[#27272a]">
          <div>
            <span className="text-[11px] font-mono uppercase text-[#a1a1aa] block">Customer Total</span>
            <span className="text-lg font-bold text-white font-mono">
              {formatPrice(order.pricing.total)}
            </span>
            <span className="text-[11px] text-[#71717a] block">
              Subtotal: {formatPrice(order.pricing.subtotal)} + Shipping: {formatPrice(order.pricing.shipping)}
            </span>
          </div>

          <div>
            <span className="text-[11px] font-mono uppercase text-[#a1a1aa] block">Payment Details</span>
            <span className="text-lg font-bold text-emerald-400 font-mono">
              {(order.payment?.method || 'Prepaid').toUpperCase()}
            </span>
            <span className="text-[11px] text-[#71717a] block">
              Status: {(order.payment?.status || 'pending').toUpperCase()}
            </span>
          </div>
        </div>

        {/* Fulfillment Readiness Checklist */}
        <div className="p-4 rounded-xl bg-[#18181b] border border-[#27272a] mb-4 space-y-2">
          <span className="text-xs font-mono font-bold uppercase text-[#d4d4d8] tracking-wider block mb-2">
            Fulfillment Eligibility Checklist
          </span>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                fulfillmentReview?.paymentSatisfied ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
              }`}>
                {fulfillmentReview?.paymentSatisfied ? '✓' : '!'}
              </span>
              <span className="text-[#d4d4d8]">
                Payment Status: <strong>{fulfillmentReview?.paymentSatisfied ? 'Verified & Complete' : `Pending (${order.payment?.status || 'pending'})`}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                fulfillmentReview?.missingAddressFields.length === 0 ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
              }`}>
                {fulfillmentReview?.missingAddressFields.length === 0 ? '✓' : '✕'}
              </span>
              <span className="text-[#d4d4d8]">
                Shipping Address: <strong>{fulfillmentReview?.missingAddressFields.length === 0 ? 'Complete Postal Address' : `Incomplete (Missing ${fulfillmentReview?.missingAddressFields.join(', ')})`}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                order.approvalStatus === 'approved' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
              }`}>
                {order.approvalStatus === 'approved' ? '✓' : '!'}
              </span>
              <span className="text-[#d4d4d8]">
                Admin Approval: <strong>{formatApprovalDisplay(order.approvalStatus)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Test Order Designation (Admin Only) */}
        {(fulfillmentReview?.isZeroValue || order.isTestOrder || order.pricing.total === 0) && (
          <div className="p-3 mb-4 rounded-xl bg-[#27272a]/60 border border-[#3f3f46] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#f4f4f5]">Test Order Status:</span>
                {order.isTestOrder ? (
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold">
                    🧪 Authorized Test Order
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    ⚠️ Ordinary Zero-Value Order (Blocked without Test Designation)
                  </span>
                )}
              </div>
              {order.testDesignation?.designatedBy && (
                <p className="text-[11px] text-[#a1a1aa] mt-1">
                  Designated by <strong>{order.testDesignation.designatedBy}</strong> on{' '}
                  {new Date(order.testDesignation.designatedAt).toLocaleString()}
                  {order.testDesignation.reason ? ` — Reason: "${order.testDesignation.reason}"` : ''}
                </p>
              )}
            </div>
            <button
              type="button"
              className="admin-btn admin-btn-secondary text-xs"
              onClick={handleToggleTestDesignation}
              disabled={isUpdatingTestDesignation}
            >
              {isUpdatingTestDesignation
                ? 'Updating...'
                : order.isTestOrder
                ? 'Remove Test Designation'
                : 'Designate as Test Order'}
            </button>
          </div>
        )}

        {/* Fulfillment Blockers Warning */}
        {fulfillmentReview?.blockers && fulfillmentReview.blockers.length > 0 && order.approvalStatus !== 'approved' && (
          <div className="p-3 mb-4 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <span className="font-bold font-mono uppercase block mb-1">
              Fulfillment Blockers ({fulfillmentReview.blockers.length}):
            </span>
            <ul className="list-disc list-inside space-y-0.5">
              {fulfillmentReview.blockers.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Approved banner */}
        {order.approvalStatus === 'approved' && (
          <div className="p-3 mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
            <span className="text-base">✓</span>
            <span>
              <strong>Order Approved for Fulfillment:</strong> Reviewed and approved by{' '}
              {order.approvalAudit?.reviewedBy || 'Admin'}{' '}
              {order.approvalAudit?.reviewedAt ? `on ${formatDate(order.approvalAudit.reviewedAt)}` : ''}.
              This order can now safely transition through packaging and dispatch.
            </span>
          </div>
        )}

        {/* Rejected banner */}
        {order.approvalStatus === 'rejected' && (
          <div className="p-3 mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            <strong>Order Rejected:</strong> {order.approvalAudit?.rejectionReason || 'No reason specified'}{' '}
            (Reviewed by {order.approvalAudit?.reviewedBy || 'Admin'})
          </div>
        )}

        {/* On hold banner */}
        {order.approvalStatus === 'on_hold' && (
          <div className="p-3 mb-4 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs text-blue-300">
            <strong>Order on Hold:</strong> {order.approvalAudit?.holdReason || order.approvalAudit?.notes || 'Pending clarification'}{' '}
            (Placed on hold by {order.approvalAudit?.reviewedBy || 'Admin'})
          </div>
        )}

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            className="admin-btn admin-btn-primary"
            disabled={order.approvalStatus === 'approved' || (fulfillmentReview !== null && !fulfillmentReview.readyForApproval)}
            title={
              order.approvalStatus === 'approved'
                ? 'Order is already approved'
                : fulfillmentReview && !fulfillmentReview.readyForApproval
                ? `Approval blocked: ${fulfillmentReview.blockers.join(' ')}`
                : 'Approve order for fulfillment'
            }
            onClick={() => {
              setPendingApprovalAction('approve')
              setActionReason('')
              setActionNotes('')
            }}
          >
            {order.approvalStatus === 'approved'
              ? '✓ Already Approved'
              : fulfillmentReview && !fulfillmentReview.readyForApproval
              ? 'Approval Blocked (Readiness Failed)'
              : 'Approve Order for Fulfillment'}
          </button>

          <button
            type="button"
            className="admin-btn admin-btn-secondary"
            onClick={() => {
              setPendingApprovalAction('hold')
              setActionReason('')
              setActionNotes('')
            }}
          >
            Place On Hold
          </button>

          <button
            type="button"
            className="admin-btn"
            style={{
              background: '#991b1b',
              color: '#ffffff',
              borderColor: '#b91c1c',
            }}
            onClick={() => {
              setPendingApprovalAction('reject')
              setActionReason('')
              setActionNotes('')
            }}
          >
            Reject Order
          </button>

          {(order.approvalStatus === 'rejected' || order.approvalStatus === 'on_hold') && (
            <button
              type="button"
              className="admin-btn admin-btn-secondary"
              onClick={() => {
                setPendingApprovalAction('reset_review')
                setActionReason('')
                setActionNotes('')
              }}
            >
              Reset to Pending Review
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Details on Left, Actions on Right */}
      <div className="admin-detail-grid">
        {/* Left Column: Line Items + Addresses + Totals */}
        <div className="admin-detail-main">
          {/* Items Table */}
          <div className="admin-card-section">
            <h2 className="admin-section-title">Purchased Items ({order.items.length})</h2>
            <div className="admin-table-wrapper">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Item Details</th>
                    <th>Size</th>
                    <th>Price</th>
                    <th>Qty</th>
                    <th className="text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item, idx) => (
                    <tr key={`${item.productId}-${item.size}-${idx}`}>
                      <td>
                        <div className="admin-item-cell">
                          {item.image && (
                            <img
                              src={resolveItemImage(item.image)}
                              alt={item.name}
                              className="admin-item-thumb"
                              onError={(e) => {
                                ;(e.currentTarget as HTMLElement).style.display = 'none'
                              }}
                            />
                          )}
                          <div className="admin-item-info">
                            <span className="item-name font-medium text-white">{item.name}</span>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5">
                              <span className="item-id font-mono text-muted text-xs">{item.productId}</span>
                              {item.color && (
                                <span className="text-xs text-[#9CA3AF]">
                                  Color: <strong className="text-white">{item.color}</strong>
                                </span>
                              )}
                              {item.customization?.position && (
                                <span className="text-[11px] font-mono font-bold text-[#FF7A33] bg-[#D94700]/20 px-1.5 py-0.5 rounded border border-[#D94700]/30 uppercase">
                                  {item.customization.position} Print
                                </span>
                              )}
                              {item.customization?.frontText && (
                                <span className="text-[11px] font-mono font-bold text-white bg-[#374151] px-1.5 py-0.5 rounded border border-[#4B5563]">
                                  Front: "{item.customization.frontText}"
                                </span>
                              )}
                              {item.customization?.backText && (
                                <span className="text-[11px] font-mono font-bold text-white bg-[#374151] px-1.5 py-0.5 rounded border border-[#4B5563]">
                                  Back: &quot;{item.customization.backText}&quot;
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="font-mono">{item.size}</td>
                      <td>{formatPrice(item.price)}</td>
                      <td className="font-medium">{item.quantity}</td>
                      <td className="text-right font-medium text-white">
                        {formatPrice(item.price * item.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Custom Customer Artwork & Production Specifications (Modern 4-View & Legacy Compatible) */}
            {order.items.some((it) => Boolean(it.customization && (it.customization.layers || it.customization.previewAssets || it.customization.artworkUrl || it.customization.previewUrl || it.customization.frontPreviewUrl || it.customization.backPreviewUrl || it.customization.position || it.customization.frontText || it.customization.backText))) && (
              <div className="admin-custom-artwork-section p-5 bg-[#1F2937] rounded-2xl border border-[#374151] shadow-md space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#374151]">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-[#D94700] ring-4 ring-[#D94700]/20 animate-pulse" />
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                        Custom Apparel Production Artwork & Design
                      </h3>
                      <span className="text-[11px] font-mono text-[#9CA3AF]">
                        Direct Multi-Layer Customer Configuration & Stored Assets
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* R2 Secure Storage Status Indicator */}
                    {isLoadingAssets ? (
                      <span className="flex items-center gap-1.5 text-xs font-mono text-[#FF7A33]">
                        <svg className="animate-spin w-3.5 h-3.5" viewBox="0 0 24 24" fill="none">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                        </svg>
                        <span>Signing R2 Assets...</span>
                      </span>
                    ) : assetsError ? (
                      <span className="text-xs font-mono text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded border border-rose-500/20">
                        Asset Sync Error
                      </span>
                    ) : urlExpiresAt ? (
                      secondsRemaining > 0 ? (
                        <span className="flex items-center gap-1.5 text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded border border-emerald-500/20">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                          </svg>
                          <span>Private R2 Active: {Math.floor(secondsRemaining / 60)}m {(secondsRemaining % 60).toString().padStart(2, '0')}s</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-xs font-mono text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded border border-amber-500/20">
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <span>Presigned URLs Expired</span>
                        </span>
                      )
                    ) : null}

                    {/* Refresh Button */}
                    <button
                      type="button"
                      onClick={() => loadOrderAssets()}
                      disabled={isLoadingAssets}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm ${
                        secondsRemaining <= 0 && urlExpiresAt
                          ? 'bg-[#D94700] hover:bg-[#BF3E00] text-white animate-pulse'
                          : 'bg-[#374151] hover:bg-[#4B5563] text-white'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                      title="Generate fresh 120-second presigned URLs for private R2 assets"
                    >
                      <svg className={`w-3.5 h-3.5 ${isLoadingAssets ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                      </svg>
                      <span>{isLoadingAssets ? 'REFRESHING...' : 'REFRESH SECURE URLS'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-6">
                  {order.items.map((item, idx) => {
                    const cust = item.customization
                    if (!cust || (!cust.layers && !cust.previewAssets && !cust.artworkUrl && !cust.previewUrl && !cust.frontPreviewUrl && !cust.backPreviewUrl && !cust.position && !cust.frontText && !cust.backText)) {
                      return null
                    }

                    const itemAssets = assetsData?.items.find((it) => it.itemIndex === idx) || assetsData?.items[idx]
                    const hasModern = Boolean(cust.layers || cust.previewAssets || (itemAssets && itemAssets.views && Object.keys(itemAssets.views).length > 0))
                    const ALL_VIEWS: ViewPosition[] = ['front', 'back', 'left', 'right']

                    // Default to first view with layers/previews or 'front'
                    const defaultView = ALL_VIEWS.find((v) => Boolean(itemAssets?.views?.[v]?.preview?.url || (itemAssets?.views?.[v]?.layers && itemAssets.views[v]!.layers.length > 0))) || 'front'
                    const activeView = selectedViewByItem[idx] || defaultView

                    return (
                      <div
                        key={`custom-${idx}`}
                        className="bg-[#111827] rounded-xl p-4 sm:p-5 border border-[#374151] space-y-5"
                      >
                        {/* Item Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1F2937]">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#D94700]/20 text-[#FF7A33] border border-[#D94700]/30 uppercase">
                              Item #{idx + 1}
                            </span>
                            <span className="text-white font-medium text-sm">{item.name}</span>
                            <span className="text-xs text-[#9CA3AF]">({item.size})</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#D1D5DB]">
                            <span>Apparel: <strong className="text-white uppercase">{cust.apparelType || 'T-Shirt'}</strong></span>
                            <span>•</span>
                            <span>Color: <strong className="text-white">{cust.color || item.color || 'Standard'}</strong></span>
                            <span>•</span>
                            <span>Placement: <strong className="text-[#D94700] uppercase font-bold">{cust.position || 'Front'}</strong></span>
                            {cust.designId && (
                              <>
                                <span>•</span>
                                <span className="text-[#9CA3AF]">Design: <code className="text-emerald-400 bg-[#1F2937] px-1 py-0.5 rounded">{cust.designId.substring(0, 12)}...</code></span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Customer Requirement Details if present */}
                        {cust.requirementDetails && (
                          <div className="p-3 bg-[#1F2937] rounded-lg border border-[#374151] text-xs font-mono text-[#D1D5DB]">
                            <span className="text-[#FF7A33] font-bold uppercase tracking-wider block mb-1">Requirement Notes:</span>
                            <p className="text-white italic whitespace-pre-wrap">{cust.requirementDetails}</p>
                          </div>
                        )}

                        {hasModern ? (
                          <>
                            {/* SECTION A: Production Preview Composites (Front, Back, Left, Right) */}
                            <div>
                              <div className="flex items-center justify-between pb-2 mb-3 border-b border-[#374151]/60">
                                <span className="text-xs font-bold text-[#FF7A33] uppercase tracking-wider font-mono">
                                  Four-View Production Preview Composites (Mockups)
                                </span>
                                <span className="text-[11px] font-mono text-[#9CA3AF]">
                                  Private Cloudflare R2 Composites
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                {ALL_VIEWS.map((view) => {
                                  const viewData = itemAssets?.views?.[view]
                                  const previewAsset = viewData?.preview
                                  const layerCount = viewData?.layers?.length ?? cust.layers?.[view]?.length ?? 0
                                  const previewUrl = previewAsset?.url
                                  const isMissing = previewAsset?.status === 'missing'
                                  const isExpired = Boolean(urlExpiresAt && secondsRemaining <= 0)

                                  return (
                                    <div
                                      key={`prev-${idx}-${view}`}
                                      className={`p-3.5 rounded-xl border flex flex-col justify-between transition-all ${
                                        activeView === view
                                          ? 'bg-[#1F2937] border-[#D94700]/70 ring-1 ring-[#D94700]/30'
                                          : 'bg-[#1F2937]/70 border-[#374151]'
                                      }`}
                                    >
                                      <div>
                                        <div className="flex items-center justify-between mb-2">
                                          <span className="text-xs font-mono font-bold text-white uppercase tracking-wide">
                                            {view} View
                                          </span>
                                          {layerCount > 0 || previewUrl ? (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                              {layerCount} {layerCount === 1 ? 'LAYER' : 'LAYERS'}
                                            </span>
                                          ) : (
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-[#6B7280] bg-[#111827]">
                                              EMPTY
                                            </span>
                                          )}
                                        </div>

                                        {/* Preview image box */}
                                        <div className="relative w-full aspect-square bg-[#FAF9F6] rounded-lg border border-[#374151] overflow-hidden flex items-center justify-center p-2 mb-3 shadow-inner">
                                          {isLoadingAssets ? (
                                            <div className="flex flex-col items-center gap-2 text-xs text-[#6B7280]">
                                              <svg className="animate-spin w-5 h-5 text-[#D94700]" viewBox="0 0 24 24" fill="none">
                                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                                              </svg>
                                              <span>Loading...</span>
                                            </div>
                                          ) : previewUrl && !isExpired ? (
                                            <img
                                              src={previewUrl}
                                              alt={`${view} production preview`}
                                              className="w-full h-full object-contain cursor-pointer hover:scale-105 transition-transform duration-200"
                                              onClick={() => window.open(previewUrl, '_blank')}
                                              title="Click to view full resolution"
                                            />
                                          ) : isExpired ? (
                                            <div className="text-center p-2 text-xs text-amber-400">
                                              <span className="block font-bold mb-1">URL Expired</span>
                                              <span className="text-[10px] text-[#9CA3AF]">Click 'Refresh Secure URLs'</span>
                                            </div>
                                          ) : isMissing ? (
                                            <div className="text-center p-2 text-xs text-rose-400">
                                              <span className="block font-bold">Missing in Storage</span>
                                              <span className="text-[10px] text-[#9CA3AF]">R2 Key not found</span>
                                            </div>
                                          ) : (
                                            <span className="text-xs text-[#9CA3AF] text-center px-2">No customization on this view</span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="space-y-1.5">
                                        {previewUrl && !isExpired && (
                                          <button
                                            type="button"
                                            className="w-full py-2 px-3 rounded-lg bg-[#374151] hover:bg-[#4B5563] text-white text-[11px] font-bold font-mono uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                                            onClick={() => handleDownloadFile(previewUrl, `KALA-Preview-${order.orderId}-${view}.png`)}
                                          >
                                            <svg className="w-3.5 h-3.5 text-[#D94700]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                            </svg>
                                            <span>DOWNLOAD PREVIEW</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          className={`w-full py-1.5 px-3 rounded-lg text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                                            activeView === view
                                              ? 'bg-[#D94700]/20 text-[#FF7A33] border border-[#D94700]/40'
                                              : 'bg-[#111827] text-[#9CA3AF] hover:text-white border border-[#374151]'
                                          }`}
                                          onClick={() => setSelectedViewByItem((prev) => ({ ...prev, [idx]: view }))}
                                        >
                                          {activeView === view ? '✓ VIEWING STACK' : 'INSPECT STACK'}
                                        </button>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>

                            {/* SECTION B: Layer Stack & Original Customer Artwork for Active View */}
                            <div className="bg-[#111827] rounded-xl p-4 border border-[#374151] space-y-4">
                              {/* View Tabs */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1F2937]">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-white uppercase font-mono tracking-wider">
                                    LAYER STACK:
                                  </span>
                                  <div className="flex rounded-lg bg-[#1F2937] p-1 border border-[#374151]">
                                    {ALL_VIEWS.map((view) => {
                                      const viewLayerCount = itemAssets?.views?.[view]?.layers.length ?? cust.layers?.[view]?.length ?? 0
                                      const isActive = activeView === view
                                      return (
                                        <button
                                          key={`tab-${idx}-${view}`}
                                          type="button"
                                          onClick={() => setSelectedViewByItem((prev) => ({ ...prev, [idx]: view }))}
                                          className={`px-3 py-1 rounded-md text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer ${
                                            isActive
                                              ? 'bg-[#D94700] text-white shadow-sm'
                                              : 'text-[#9CA3AF] hover:text-white hover:bg-[#374151]/50'
                                          }`}
                                        >
                                          <span>{view}</span>
                                          {viewLayerCount > 0 && (
                                            <span className={`text-[10px] px-1 rounded ${isActive ? 'bg-black/30 text-white' : 'bg-[#111827] text-[#D1D5DB]'}`}>
                                              {viewLayerCount}
                                            </span>
                                          )}
                                        </button>
                                      )
                                    })}
                                  </div>
                                </div>

                                <span className="text-xs font-mono text-[#9CA3AF]">
                                  Stacking Order: Index 0 (Bottom) → Index N (Top)
                                </span>
                              </div>

                              {/* Layers in Stacking Order */}
                              {(!itemAssets?.views?.[activeView]?.layers || itemAssets.views[activeView]!.layers.length === 0) ? (
                                <div className="py-8 text-center text-xs font-mono text-[#6B7280]">
                                  No design layers configured for {activeView.toUpperCase()} view.
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  {itemAssets.views[activeView]!.layers.map((layer, layerIdx) => {
                                    const isImage = layer.type === 'image'
                                    const isText = layer.type === 'text'

                                    return (
                                      <div
                                        key={layer.layerId || `layer-${layerIdx}`}
                                        className="p-3.5 bg-[#1F2937] rounded-xl border border-[#374151] space-y-3 hover:border-[#4B5563] transition-colors"
                                      >
                                        {/* Layer Header */}
                                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#374151]/60">
                                          <div className="flex items-center gap-2">
                                            <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-[#111827] text-white border border-[#4B5563]">
                                              Stack #{layer.order + 1} {layer.order === 0 ? '(Bottom)' : layer.order === itemAssets!.views[activeView]!.layers.length - 1 ? '(Top)' : ''}
                                            </span>

                                            {isImage ? (
                                              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
                                                <span>🖼️</span>
                                                <span>IMAGE LAYER</span>
                                              </span>
                                            ) : (
                                              <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1">
                                                <span>🔤</span>
                                                <span>TEXT LAYER</span>
                                              </span>
                                            )}

                                            <span className="text-sm font-semibold text-white">{layer.name}</span>
                                          </div>

                                          <div className="flex items-center gap-2">
                                            {layer.visible ? (
                                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                                <span>VISIBLE</span>
                                              </span>
                                            ) : (
                                              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-gray-500/10 text-gray-400 border border-gray-500/30 flex items-center gap-1">
                                                <span>HIDDEN</span>
                                              </span>
                                            )}
                                            {layer.layerId && (
                                              <span className="text-[10px] font-mono text-[#6B7280]">
                                                ID: {layer.layerId.substring(0, 16)}...
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        {/* Layer Body */}
                                        {isImage ? (
                                          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                                            {/* Artwork Thumbnail Box */}
                                            <div className="w-24 h-24 shrink-0 bg-[#0B0F19] rounded-lg border border-[#374151] overflow-hidden flex items-center justify-center p-2 shadow-inner">
                                              {layer.url ? (
                                                <img
                                                  src={layer.url}
                                                  alt={layer.name}
                                                  className="w-full h-full object-contain cursor-pointer hover:scale-110 transition-transform"
                                                  onClick={() => window.open(layer.url!, '_blank')}
                                                  title="Click to view full resolution artwork"
                                                />
                                              ) : layer.status === 'missing' ? (
                                                <span className="text-[10px] text-rose-400 text-center">Missing in R2</span>
                                              ) : (
                                                <span className="text-[10px] text-[#6B7280] text-center">Expired URL</span>
                                              )}
                                            </div>

                                            {/* Metadata & Actions */}
                                            <div className="flex-1 space-y-2 text-xs font-mono">
                                              {layer.assetKey && (
                                                <div className="text-[#9CA3AF] flex flex-wrap items-center gap-2">
                                                  <span>R2 Permanent Key:</span>
                                                  <code className="text-emerald-400 bg-[#111827] px-2 py-0.5 rounded border border-[#374151] text-[11px]">
                                                    {layer.assetKey}
                                                  </code>
                                                </div>
                                              )}

                                              {/* Transforms */}
                                              <div className="flex flex-wrap items-center gap-3 text-[#D1D5DB]">
                                                <span>Center: <strong className="text-white">X: {layer.coordinates?.x ?? 50}% | Y: {layer.coordinates?.y ?? 50}%</strong></span>
                                                <span>•</span>
                                                <span>Scale: <strong className="text-white">{Math.round((layer.scale ?? 1) * 100)}%</strong></span>
                                                <span>•</span>
                                                <span>Rotation: <strong className="text-white">{layer.rotation ?? 0}°</strong></span>
                                                {layer.dimensions && (
                                                  <>
                                                    <span>•</span>
                                                    <span>Size: <strong className="text-white">{Math.round(layer.dimensions.width)}×{Math.round(layer.dimensions.height)}px</strong></span>
                                                  </>
                                                )}
                                              </div>

                                              {/* Download Button */}
                                              {layer.url && (
                                                <div className="pt-1">
                                                  <button
                                                    type="button"
                                                    onClick={() => handleDownloadFile(layer.url!, `KALA-Artwork-${order.orderId}-${layer.assetId || layer.name}.png`)}
                                                    className="py-1.5 px-3 rounded-lg bg-[#D94700] hover:bg-[#BF3E00] text-white text-[11px] font-bold font-mono uppercase tracking-wider transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                                                  >
                                                    <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                                    </svg>
                                                    <span>DOWNLOAD ORIGINAL ARTWORK</span>
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        ) : isText ? (
                                          <div className="space-y-3">
                                            {/* Visual Text Preview Banner */}
                                            <div className="p-3 bg-[#0B0F19] rounded-lg border border-[#374151] flex items-center justify-center overflow-x-auto">
                                              <span
                                                style={{
                                                  fontFamily: layer.typography?.fontFamily || 'sans-serif',
                                                  color: layer.typography?.fill || '#ffffff',
                                                  fontSize: `${Math.min(32, Math.max(14, layer.typography?.fontSize ? layer.typography.fontSize * 0.4 : 20))}px`,
                                                  fontWeight: layer.typography?.fontWeight || 'normal',
                                                  textAlign: (layer.typography?.textAlign as any) || 'center',
                                                  fontStyle: layer.typography?.fontStyle || 'normal',
                                                }}
                                              >
                                                "{layer.typography?.text}"
                                              </span>
                                            </div>

                                            {/* Typography specs */}
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono text-[#9CA3AF] bg-[#111827] p-3 rounded-lg border border-[#374151]">
                                              <div>
                                                <span>Font: </span>
                                                <strong className="text-white">{layer.typography?.fontFamily || 'Inter'}</strong>
                                              </div>
                                              <div>
                                                <span>Size: </span>
                                                <strong className="text-[#FF7A33]">{layer.typography?.fontSize || 32}px</strong>
                                              </div>
                                              <div className="flex items-center gap-1.5">
                                                <span>Color: </span>
                                                <span
                                                  className="w-3 h-3 rounded-full border border-white/30 shrink-0 inline-block"
                                                  style={{ backgroundColor: layer.typography?.fill || '#ffffff' }}
                                                />
                                                <strong className="text-white">{layer.typography?.fill || '#ffffff'}</strong>
                                              </div>
                                              <div>
                                                <span>Weight: </span>
                                                <strong className="text-white">{layer.typography?.fontWeight || 'normal'}</strong>
                                              </div>
                                              <div>
                                                <span>Align: </span>
                                                <strong className="text-white uppercase">{layer.typography?.textAlign || 'center'}</strong>
                                              </div>
                                              <div>
                                                <span>Position: </span>
                                                <strong className="text-white">X:{layer.coordinates?.x ?? 50}% Y:{layer.coordinates?.y ?? 50}%</strong>
                                              </div>
                                              <div>
                                                <span>Rotation: </span>
                                                <strong className="text-white">{layer.rotation ?? 0}°</strong>
                                              </div>
                                              <div>
                                                <span>Scale: </span>
                                                <strong className="text-white">{Math.round((layer.scale ?? 1) * 100)}%</strong>
                                              </div>
                                            </div>
                                          </div>
                                        ) : null}
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          </>
                        ) : (
                          /* LEGACY CUSTOM APPAREL PRESENTATION FALLBACK */
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {/* 1. FRONT PREVIEW */}
                              <div className="p-4 bg-[#1F2937] rounded-xl border border-[#374151] flex flex-col items-center">
                                <span className="text-xs font-mono font-semibold text-[#D1D5DB] mb-2 uppercase tracking-wide">
                                  FRONT PREVIEW
                                </span>
                                <div className="w-full aspect-square max-w-[260px] bg-[#FAF9F6] rounded-xl border border-[#374151] overflow-hidden flex items-center justify-center p-2 mb-3 shadow-inner">
                                  {(itemAssets?.legacy?.frontPreviewUrl || cust.frontPreviewUrl || cust.previewUrl) ? (
                                    <img
                                      src={resolveItemImage(itemAssets?.legacy?.frontPreviewUrl || cust.frontPreviewUrl || cust.previewUrl)}
                                      alt="Front Production Preview"
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-xs text-[#6B7280]">Front preview not available</span>
                                  )}
                                </div>
                                {(itemAssets?.legacy?.frontPreviewUrl || cust.frontPreviewUrl || cust.previewUrl) && (
                                  <button
                                    type="button"
                                    className="w-full py-2.5 px-4 rounded-lg bg-[#374151] hover:bg-[#4B5563] text-white text-xs font-bold font-mono uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                    onClick={() => handleDownloadPreview((itemAssets?.legacy?.frontPreviewUrl || cust.frontPreviewUrl || cust.previewUrl)!, order.orderId, idx)}
                                  >
                                    <svg className="w-4 h-4 text-[#D94700]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                    </svg>
                                    <span>DOWNLOAD FRONT PREVIEW</span>
                                  </button>
                                )}
                              </div>

                              {/* 2. BACK PREVIEW */}
                              <div className="p-4 bg-[#1F2937] rounded-xl border border-[#374151] flex flex-col items-center">
                                <span className="text-xs font-mono font-semibold text-[#D1D5DB] mb-2 uppercase tracking-wide">
                                  BACK PREVIEW
                                </span>
                                <div className="w-full aspect-square max-w-[260px] bg-[#FAF9F6] rounded-xl border border-[#374151] overflow-hidden flex items-center justify-center p-2 mb-3 shadow-inner">
                                  {(itemAssets?.legacy?.backPreviewUrl || cust.backPreviewUrl) ? (
                                    <img
                                      src={resolveItemImage(itemAssets?.legacy?.backPreviewUrl || cust.backPreviewUrl)}
                                      alt="Back Production Preview"
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-xs text-[#6B7280]">Back preview not configured</span>
                                  )}
                                </div>
                                {(itemAssets?.legacy?.backPreviewUrl || cust.backPreviewUrl) && (
                                  <button
                                    type="button"
                                    className="w-full py-2.5 px-4 rounded-lg bg-[#374151] hover:bg-[#4B5563] text-white text-xs font-bold font-mono uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                    onClick={() => handleDownloadPreview((itemAssets?.legacy?.backPreviewUrl || cust.backPreviewUrl)!, `${order.orderId}-Back`, idx)}
                                  >
                                    <svg className="w-4 h-4 text-[#D94700]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                    </svg>
                                    <span>DOWNLOAD BACK PREVIEW</span>
                                  </button>
                                )}
                              </div>

                              {/* 3. Original Uploaded Customer Artwork */}
                              <div className="p-4 bg-[#1F2937] rounded-xl border border-[#374151] flex flex-col items-center">
                                <span className="text-xs font-mono font-semibold text-[#D1D5DB] mb-2 uppercase tracking-wide">
                                  Original Customer Artwork
                                </span>
                                <div className="w-full aspect-square max-w-[260px] bg-[#0B0F19] rounded-xl border border-[#374151] overflow-hidden flex items-center justify-center p-3 mb-3 shadow-inner">
                                  {(itemAssets?.legacy?.artworkUrl || cust.artworkUrl || cust.frontArtworkUrl) ? (
                                    <img
                                      src={resolveItemImage(itemAssets?.legacy?.artworkUrl || cust.artworkUrl || cust.frontArtworkUrl)}
                                      alt="Original Uploaded Artwork"
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-xs text-[#6B7280]">Original artwork file not available</span>
                                  )}
                                </div>
                                {(itemAssets?.legacy?.artworkUrl || cust.artworkUrl || cust.frontArtworkUrl) && (
                                  <button
                                    type="button"
                                    className="w-full py-2.5 px-4 rounded-lg bg-[#D94700] hover:bg-[#BF3E00] text-white text-xs font-bold font-mono uppercase tracking-wider transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                                    onClick={() => handleDownloadArtwork((itemAssets?.legacy?.artworkUrl || cust.artworkUrl || cust.frontArtworkUrl)!, order.orderId, idx)}
                                  >
                                    <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                    </svg>
                                    <span>DOWNLOAD ARTWORK</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Exact Placement Coordinates Specs */}
                            {cust.artwork && (
                              <div className="p-3 bg-[#1F2937] rounded-lg text-xs font-mono text-[#D1D5DB] flex flex-wrap items-center justify-between gap-3 border border-[#374151]">
                                <span>Placement: <strong className="text-white uppercase font-bold">{cust.position}</strong></span>
                                <span>Center X: <strong className="text-white">{cust.artwork.x}%</strong></span>
                                <span>Center Y: <strong className="text-white">{cust.artwork.y}%</strong></span>
                                <span>Scale: <strong className="text-white">{Math.round((cust.artwork.scale || 1) * 100)}%</strong></span>
                                <span>Rotation: <strong className="text-white">{cust.artwork.rotation || 0}°</strong></span>
                              </div>
                            )}

                            {/* Legacy Custom Print Typography */}
                            {(cust.frontText || cust.backText) && (
                              <div className="p-4 bg-[#1F2937] rounded-xl border border-[#374151] space-y-4">
                                <div className="flex items-center justify-between border-b border-[#374151] pb-2">
                                  <span className="text-xs font-bold text-[#FF7A33] uppercase tracking-wide">
                                    Custom Print Typography & Live Previews
                                  </span>
                                  <span className="text-[11px] font-mono text-[#9CA3AF]">
                                    {item.name} • {item.color || 'Standard'} • Size: {item.size} • Qty: {item.quantity}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  {/* Front Preview */}
                                  <div className="p-3 bg-[#111827] rounded-xl border border-[#374151] flex flex-col items-center">
                                    <span className="text-xs font-mono font-bold text-[#D1D5DB] mb-2 uppercase tracking-wider">
                                      Front Preview
                                    </span>
                                    <div className="relative w-full aspect-square max-w-[240px] bg-[#FAF9F6] rounded-xl border border-[#374151] overflow-hidden flex items-center justify-center p-2 mb-3 shadow-inner">
                                      <img
                                        src={resolveItemImage(item.image) || '/images/products/kala-bihari-story-front.png'}
                                        alt="Front Preview"
                                        className="w-full h-full object-contain"
                                      />
                                      {cust.frontText && (
                                        <div
                                          className="absolute pointer-events-none"
                                          style={{
                                            left: `${cust.frontPosition?.x ?? 50}%`,
                                            top: `${cust.frontPosition?.y ?? 52}%`,
                                            transform: `translate(-50%, -50%) rotate(${cust.frontRotation ?? 0}deg)`,
                                          }}
                                        >
                                          <span
                                            className="font-extrabold uppercase tracking-wider text-white bg-[#111111]/90 px-2 py-0.5 rounded shadow border border-white/40 whitespace-nowrap"
                                            style={{
                                              fontSize: `${Math.max(10, Math.min(22, Math.round((cust.frontFontSize || 32) * 0.42)))}px`,
                                            }}
                                          >
                                            {cust.frontText}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="w-full text-xs font-mono text-[#9CA3AF] space-y-1">
                                      <div>Front Text: <strong className="text-white">{cust.frontText ? `"${cust.frontText}"` : 'None'}</strong></div>
                                      {cust.frontText && (
                                        <>
                                          <div>Position: <strong className="text-white">X: {cust.frontPosition?.x ?? 50}% | Y: {cust.frontPosition?.y ?? 52}%</strong></div>
                                          <div>Text Size: <strong className="text-[#FF7A33]">{cust.frontFontSize || 32}px</strong></div>
                                          {cust.frontRotation !== undefined && cust.frontRotation !== 0 && (
                                            <div>Rotation: <strong className="text-[#FF7A33]">{cust.frontRotation}°</strong></div>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  {/* Back Preview */}
                                  <div className="p-3 bg-[#111827] rounded-xl border border-[#374151] flex flex-col items-center">
                                    <span className="text-xs font-mono font-bold text-[#D1D5DB] mb-2 uppercase tracking-wider">
                                      Back Preview
                                    </span>
                                    <div className="relative w-full aspect-square max-w-[240px] bg-[#FAF9F6] rounded-xl border border-[#374151] overflow-hidden flex items-center justify-center p-2 mb-3 shadow-inner">
                                      <img
                                        src="/images/products/kala-bihari-story-back.png"
                                        alt="Back Preview"
                                        className="w-full h-full object-contain"
                                        onError={(e) => {
                                          ;(e.currentTarget as HTMLImageElement).src = '/assets/kala-bihari-story-back.png'
                                        }}
                                      />
                                      {cust.backText && (
                                        <div
                                          className="absolute pointer-events-none"
                                          style={{
                                            left: `${cust.backPosition?.x ?? 50}%`,
                                            top: `${cust.backPosition?.y ?? 44}%`,
                                            transform: `translate(-50%, -50%) rotate(${cust.backRotation ?? 0}deg)`,
                                          }}
                                        >
                                          <span
                                            className="font-extrabold uppercase tracking-wider text-white bg-[#111111]/90 px-2 py-0.5 rounded shadow border border-white/40 whitespace-nowrap"
                                            style={{
                                              fontSize: `${Math.max(10, Math.min(22, Math.round((cust.backFontSize || 32) * 0.42)))}px`,
                                            }}
                                          >
                                            {cust.backText}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="w-full text-xs font-mono text-[#9CA3AF] space-y-1">
                                      <div>Back Text: <strong className="text-white">{cust.backText ? `"${cust.backText}"` : 'None'}</strong></div>
                                      {cust.backText && (
                                        <>
                                          <div>Position: <strong className="text-white">X: {cust.backPosition?.x ?? 50}% | Y: {cust.backPosition?.y ?? 44}%</strong></div>
                                          <div>Text Size: <strong className="text-[#FF7A33]">{cust.backFontSize || 32}px</strong></div>
                                          {cust.backRotation !== undefined && cust.backRotation !== 0 && (
                                            <div>Rotation: <strong className="text-[#FF7A33]">{cust.backRotation}°</strong></div>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Pricing Summary Breakdown */}
            <div className="admin-pricing-breakdown">
              <div className="pricing-row">
                <span className="text-muted">Items Subtotal</span>
                <span className="font-medium">{formatPrice(order.pricing.subtotal)}</span>
              </div>
              <div className="pricing-row">
                <span className="text-muted">Standard Express Shipping</span>
                <span className="font-medium">{formatPrice(order.pricing.shipping)}</span>
              </div>
              {order.payment?.method === 'zero_value_checkout' && (
                <div className="pricing-row">
                  <span className="text-muted">Payment Method</span>
                  <span className="font-mono text-emerald-400 font-bold text-xs uppercase bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    ZERO VALUE CHECKOUT (₹0 TEST)
                  </span>
                </div>
              )}
              <div className="pricing-row pricing-total">
                <span className="text-white font-bold">Total Amount Paid</span>
                <span className="text-white font-bold text-lg">
                  {formatPrice(order.pricing.total)}
                </span>
              </div>
            </div>
          </div>

          {/* Customer & Shipping Address Info */}
          <div className="admin-info-columns">
            <div className="admin-card-section">
              <h3 className="admin-section-title">Customer Information</h3>
              <div className="admin-kv-list">
                <div className="kv-row">
                  <span className="kv-label">Name</span>
                  <span className="kv-val font-medium text-white">
                    {order.customer.firstName} {order.customer.lastName}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Email</span>
                  <span className="kv-val font-mono">{order.customer.email}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-label">Phone</span>
                  <span className="kv-val font-mono">{order.customer.phone}</span>
                </div>
              </div>
            </div>

            <div className="admin-card-section">
              <h3 className="admin-section-title">Shipping Address</h3>
              <div className="admin-address-block">
                <p className="font-medium text-white">{order.shippingAddress.address}</p>
                <p className="text-muted">
                  {order.shippingAddress.city}, {order.shippingAddress.state} —{' '}
                  <span className="font-mono">{order.shippingAddress.pincode}</span>
                </p>
                <p className="text-muted">India</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Administrative Actions & Controls */}
        <aside className="admin-detail-sidebar">
          {/* Shiprocket Logistics & Fulfillment Section */}
          <div className="admin-card-section admin-shiprocket-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <h3 className="admin-section-title" style={{ margin: 0 }}>
                Shiprocket Fulfillment
              </h3>
              <span className={`status-badge ${getShiprocketStatusBadgeClass(order.shiprocketOrder?.status)}`}>
                {formatShiprocketStatusDisplay(order.shiprocketOrder?.status)}
              </span>
            </div>

            {shippingFeedback && (
              <div
                className={`admin-feedback-alert ${
                  shippingFeedback.type === 'success' ? 'feedback-success' : 'feedback-error'
                }`}
                role="alert"
                style={{ marginBottom: '0.75rem' }}
              >
                {shippingFeedback.message}
              </div>
            )}

            {order.shiprocketOrder?.lastError && (
              <div className="admin-feedback-alert feedback-error" role="alert" style={{ marginBottom: '0.75rem' }}>
                <strong>Logistics Error:</strong> {order.shiprocketOrder.lastError}
              </div>
            )}

            <div className="admin-shiprocket-meta-grid">
              <div className="admin-meta-row">
                <span className="text-muted">Shiprocket Order ID:</span>
                <span className="font-mono text-white font-medium">
                  {order.shiprocketOrder?.orderId ? `#${order.shiprocketOrder.orderId}` : 'Not created'}
                </span>
              </div>
              <div className="admin-meta-row">
                <span className="text-muted">Shipment ID:</span>
                <span className="font-mono text-white font-medium">
                  {order.shiprocketOrder?.shipmentId ? `#${order.shiprocketOrder.shipmentId}` : 'Not assigned'}
                </span>
              </div>
              <div className="admin-meta-row">
                <span className="text-muted">Courier Partner:</span>
                <span className="font-medium text-white">
                  {order.shiprocketOrder?.courierName || 'Not assigned'}
                </span>
              </div>
              <div className="admin-meta-row">
                <span className="text-muted">AWB Code:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span className="font-mono text-white font-bold">
                    {order.shiprocketOrder?.awbCode || order.tracking?.trackingNumber || 'Pending'}
                  </span>
                  {(order.shiprocketOrder?.awbCode || order.tracking?.trackingNumber) && (
                    <button
                      type="button"
                      className="admin-btn-copy"
                      onClick={() => handleCopyAwb(order.shiprocketOrder?.awbCode || order.tracking?.trackingNumber || '')}
                      title="Copy AWB code"
                    >
                      {copiedAwb ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              </div>
              {order.shiprocketOrder?.weightKg && (
                <div className="admin-meta-row">
                  <span className="text-muted">Package Specs:</span>
                  <span className="text-white text-xs">
                    {order.shiprocketOrder.weightKg} kg ({order.shiprocketOrder.dimensions?.length || 25}×{order.shiprocketOrder.dimensions?.breadth || 20}×{order.shiprocketOrder.dimensions?.height || 3} cm)
                  </span>
                </div>
              )}
              <div className="admin-meta-row">
                <span className="text-muted">Pickup Status:</span>
                <span className="text-white text-xs">
                  {order.shiprocketOrder?.pickupTokenNumber
                    ? `Token: ${order.shiprocketOrder.pickupTokenNumber}${order.shiprocketOrder.pickupScheduledDate ? ` (${order.shiprocketOrder.pickupScheduledDate})` : ''}`
                    : 'Not scheduled'}
                </span>
              </div>
              {order.shiprocketOrder?.currentTrackingStatus && (
                <div className="admin-meta-row">
                  <span className="text-muted">Live Tracking:</span>
                  <span className="text-white text-xs font-semibold">
                    {order.shiprocketOrder.currentTrackingStatus}
                    {order.shiprocketOrder.lastTrackingSyncAt && (
                      <span className="text-muted" style={{ display: 'block', fontSize: '0.68rem', fontWeight: 'normal' }}>
                        (Synced {formatDate(order.shiprocketOrder.lastTrackingSyncAt)})
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>

            {/* Action Buttons Grid */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.85rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={handleTrackShipment}
                  disabled={isTrackingLoading || (!order.shiprocketOrder?.awbCode && !order.tracking?.trackingNumber)}
                  title={(!order.shiprocketOrder?.awbCode && !order.tracking?.trackingNumber) ? 'Assign AWB first to track' : 'Sync live tracking from Shiprocket'}
                >
                  {isTrackingLoading ? 'Syncing...' : 'Sync Tracking'}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={handleDownloadLabel}
                  disabled={isLabelLoading || !order.shiprocketOrder?.shipmentId}
                  title={!order.shiprocketOrder?.shipmentId ? 'Create shipment first to generate label' : 'View or download shipping label'}
                >
                  {isLabelLoading ? 'Generating...' : order.shiprocketOrder?.labelUrl ? 'View Label' : 'Generate Label'}
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={handleDownloadInvoice}
                  disabled={isInvoiceLoading || !order.shiprocketOrder?.orderId}
                  title={!order.shiprocketOrder?.orderId ? 'Create order first to generate invoice' : 'View or download invoice'}
                >
                  {isInvoiceLoading ? 'Generating...' : order.shiprocketOrder?.invoiceUrl ? 'View Invoice' : 'Generate Invoice'}
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => setPickupModalOpen(true)}
                  disabled={isPickupLoading || !order.shiprocketOrder?.shipmentId || Boolean(order.shiprocketOrder?.pickupTokenNumber)}
                  title={
                    !order.shiprocketOrder?.shipmentId
                      ? 'Shipment must exist before scheduling pickup'
                      : order.shiprocketOrder?.pickupTokenNumber
                        ? 'Pickup already scheduled'
                        : 'Schedule courier pickup'
                  }
                >
                  {order.shiprocketOrder?.pickupTokenNumber ? 'Pickup Scheduled' : 'Schedule Pickup'}
                </button>
              </div>

              {(!order.shiprocketOrder?.awbCode || order.shiprocketOrder?.status === 'failed') && (
                <button
                  type="button"
                  className="admin-btn admin-btn-primary full-width"
                  onClick={handleRetryShipment}
                  disabled={isRetryingShipment || order.payment?.status !== 'paid'}
                  title={order.payment?.status !== 'paid' ? 'Order must be paid before fulfilling' : 'Retry order creation & AWB assignment'}
                  style={{ marginTop: '0.2rem' }}
                >
                  {isRetryingShipment ? 'Fulfilling...' : 'Retry / Fulfill Shipment'}
                </button>
              )}
            </div>
          </div>

          {/* Order Fulfillment Section */}
          <div className="admin-card-section">
            <h3 className="admin-section-title">Order Fulfillment</h3>
            {statusFeedback && (
              <div
                className={`admin-feedback-alert ${
                  statusFeedback.type === 'success' ? 'feedback-success' : 'feedback-error'
                }`}
                role="alert"
              >
                {statusFeedback.message}
              </div>
            )}
            <form onSubmit={handleStatusSubmit} className="admin-action-form">
              <div className="admin-form-group">
                <label htmlFor="order-status-select" className="admin-form-label">
                  Current Status
                </label>
                <select
                  id="order-status-select"
                  className="admin-select"
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value as AdminOrderStatus)}
                  disabled={isUpdatingStatus}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="admin-btn admin-btn-primary full-width"
                disabled={isUpdatingStatus || selectedStatus === order.status}
              >
                {isUpdatingStatus ? 'Updating...' : 'UPDATE STATUS'}
              </button>
            </form>
          </div>

          {/* Tracking Information Form */}
          <div className="admin-card-section">
            <h3 className="admin-section-title">Tracking Information</h3>
            {trackingFeedback && (
              <div
                className={`admin-feedback-alert ${
                  trackingFeedback.type === 'success' ? 'feedback-success' : 'feedback-error'
                }`}
                role="alert"
              >
                {trackingFeedback.message}
              </div>
            )}
            <form onSubmit={handleTrackingSubmit} className="admin-action-form">
              <div className="admin-form-group">
                <label htmlFor="carrier-input" className="admin-form-label">
                  Carrier
                </label>
                <input
                  id="carrier-input"
                  type="text"
                  className="admin-form-input"
                  placeholder="e.g. BlueDart, Delhivery, DTDC"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  disabled={isUpdatingTracking}
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="tracking-input" className="admin-form-label">
                  Tracking Number
                </label>
                <input
                  id="tracking-input"
                  type="text"
                  className="admin-form-input font-mono"
                  placeholder="e.g. ABC123456789"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  disabled={isUpdatingTracking}
                />
              </div>

              {order.tracking?.updatedAt && (
                <p className="admin-tracking-meta text-muted">
                  Last updated: {formatDate(order.tracking.updatedAt)}
                </p>
              )}

              <button
                type="submit"
                className="admin-btn admin-btn-secondary full-width"
                disabled={isUpdatingTracking}
              >
                {isUpdatingTracking ? 'Updating...' : 'UPDATE TRACKING'}
              </button>
            </form>
          </div>

          {/* Status History Audit Trail */}
          {order.statusHistory && order.statusHistory.length > 0 && (
            <div className="admin-card-section">
              <h3 className="admin-section-title">Status History</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {order.statusHistory.map((item, idx) => (
                  <div
                    key={`${item.status}-${item.changedAt}-${idx}`}
                    style={{
                      padding: '0.6rem 0.75rem',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.2rem',
                      }}
                    >
                      <span
                        className={getStatusBadgeClass(item.status)}
                        style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}
                      >
                        {item.status.toUpperCase()}
                      </span>
                      <span style={{ color: '#9ca3af', fontSize: '0.72rem' }}>
                        {formatDate(item.changedAt)}
                      </span>
                    </div>
                    {item.note && (
                      <p
                        style={{
                          color: '#d1d5db',
                          margin: '0.25rem 0 0 0',
                          fontSize: '0.75rem',
                          lineHeight: '1.3',
                        }}
                      >
                        {item.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Approval Audit Trail */}
          {order.approvalHistory && order.approvalHistory.length > 0 && (
            <div className="admin-card-section">
              <h3 className="admin-section-title">Approval Audit Trail</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {order.approvalHistory.map((item, idx) => (
                  <div
                    key={`approval-${item.status}-${item.changedAt}-${idx}`}
                    style={{
                      padding: '0.6rem 0.75rem',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: '4px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.2rem',
                      }}
                    >
                      <span
                        className={getApprovalBadgeClass(item.status)}
                        style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}
                      >
                        {formatApprovalDisplay(item.status).toUpperCase()}
                      </span>
                      <span style={{ color: '#9ca3af', fontSize: '0.72rem' }}>
                        {formatDate(item.changedAt)}
                      </span>
                    </div>
                    <p style={{ color: '#a1a1aa', margin: '0.2rem 0 0 0', fontSize: '0.72rem' }}>
                      By: <strong className="text-white">{item.changedBy}</strong>
                    </p>
                    {item.reason && (
                      <p style={{ color: '#f87171', margin: '0.2rem 0 0 0', fontSize: '0.75rem' }}>
                        Reason: {item.reason}
                      </p>
                    )}
                    {item.notes && item.notes !== item.reason && (
                      <p style={{ color: '#d1d5db', margin: '0.2rem 0 0 0', fontSize: '0.75rem' }}>
                        Note: {item.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Approval Action Confirmation Modal */}
      {pendingApprovalAction && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card">
            <h3 className="admin-modal-title">
              {pendingApprovalAction === 'approve' && 'Confirm Order Approval'}
              {pendingApprovalAction === 'reject' && 'Confirm Order Rejection'}
              {pendingApprovalAction === 'hold' && 'Place Order On Hold'}
              {pendingApprovalAction === 'reset_review' && 'Reset to Pending Review'}
            </h3>

            <form onSubmit={handleApprovalActionSubmit}>
              <div className="admin-modal-body space-y-3">
                <p>
                  You are changing the approval status for order{' '}
                  <span style={{ color: '#d94700', fontFamily: 'monospace', fontWeight: 'bold' }}>
                    {order.orderId}
                  </span>
                  .
                </p>

                {pendingApprovalAction === 'approve' && (
                  <p className="text-xs text-[#a1a1aa]">
                    Approving this order confirms that customer artwork, shipping address, and product variants have been reviewed. This allows the order to move into processing and fulfillment.
                  </p>
                )}

                {pendingApprovalAction === 'reject' && (
                  <div className="admin-form-group">
                    <label htmlFor="rejection-reason" className="admin-form-label">
                      Rejection Reason (Required) *
                    </label>
                    <textarea
                      id="rejection-reason"
                      className="admin-form-input"
                      rows={3}
                      placeholder="e.g. Inappropriate artwork, customer requested cancellation, invalid delivery address..."
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      required
                      minLength={3}
                    />
                  </div>
                )}

                {pendingApprovalAction === 'hold' && (
                  <div className="admin-form-group">
                    <label htmlFor="hold-reason" className="admin-form-label">
                      Reason for Hold (Required) *
                    </label>
                    <textarea
                      id="hold-reason"
                      className="admin-form-input"
                      rows={3}
                      placeholder="e.g. Awaiting customer confirmation on design artwork position..."
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                      required
                      minLength={3}
                    />
                  </div>
                )}

                <div className="admin-form-group">
                  <label htmlFor="action-notes" className="admin-form-label">
                    Internal Note (Optional)
                  </label>
                  <input
                    id="action-notes"
                    type="text"
                    className="admin-form-input"
                    placeholder="Optional reviewer notes..."
                    value={actionNotes}
                    onChange={(e) => setActionNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="admin-modal-actions mt-4">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => {
                    setPendingApprovalAction(null)
                    setActionReason('')
                    setActionNotes('')
                  }}
                  disabled={isSubmittingApproval}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`admin-btn ${
                    pendingApprovalAction === 'reject'
                      ? 'bg-rose-700 hover:bg-rose-800 text-white'
                      : 'admin-btn-primary'
                  }`}
                  disabled={isSubmittingApproval}
                >
                  {isSubmittingApproval
                    ? 'Processing...'
                    : pendingApprovalAction === 'approve'
                    ? 'Confirm Approval'
                    : pendingApprovalAction === 'reject'
                    ? 'Confirm Rejection'
                    : pendingApprovalAction === 'hold'
                    ? 'Confirm Put On Hold'
                    : 'Confirm Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shiprocket Tracking Modal */}
      {trackingModalOpen && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card" style={{ maxWidth: '600px', width: '92%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <h3 className="admin-modal-title" style={{ margin: 0 }}>
                Real-Time Tracking Scans
              </h3>
              <button
                type="button"
                className="admin-btn-action"
                onClick={() => setTrackingModalOpen(false)}
                style={{ padding: '0.2rem 0.6rem' }}
              >
                ✕ Close
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.65rem', marginBottom: '1rem', background: '#121214', padding: '0.75rem', borderRadius: '6px' }}>
              <div>
                <span className="text-muted text-xs block">Current Status</span>
                <span className="font-semibold text-white text-sm">
                  {liveTrackingData?.currentStatus || order?.shiprocketOrder?.currentTrackingStatus || 'In Progress'}
                </span>
              </div>
              <div>
                <span className="text-muted text-xs block">Current Location</span>
                <span className="font-medium text-white text-sm">
                  {liveTrackingData?.currentLocation || 'In Transit'}
                </span>
              </div>
              {liveTrackingData?.etd && (
                <div>
                  <span className="text-muted text-xs block">Estimated Delivery</span>
                  <span className="font-medium text-emerald-400 text-sm">{liveTrackingData.etd}</span>
                </div>
              )}
            </div>

            <h4 style={{ fontSize: '0.82rem', fontWeight: 600, color: '#d4d4d8', marginBottom: '0.5rem' }}>
              Activity Scan History ({liveTrackingData?.scans?.length || 0})
            </h4>

            {(!liveTrackingData?.scans || liveTrackingData.scans.length === 0) ? (
              <p className="text-muted text-sm" style={{ padding: '1rem 0', textAlign: 'center' }}>
                No tracking scans recorded yet by the courier partner.
              </p>
            ) : (
              <div className="admin-tracking-scans-timeline">
                {liveTrackingData.scans.map((scan, idx) => (
                  <div key={idx} className="admin-scan-card">
                    <div className="admin-scan-activity">{scan.activity}</div>
                    <div className="admin-scan-meta">
                      <span>{scan.location || 'Hub / Sorting Center'}</span>
                      <span>{formatDate(scan.date)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="admin-modal-actions" style={{ marginTop: '1.25rem' }}>
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => setTrackingModalOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shiprocket Courier Pickup Confirmation Modal */}
      {pickupModalOpen && (
        <div className="admin-modal-overlay" role="dialog" aria-modal="true">
          <div className="admin-modal-card" style={{ maxWidth: '520px', width: '92%' }}>
            <h3 className="admin-modal-title">Schedule Courier Pickup</h3>
            <p className="admin-modal-body">
              Confirm courier pickup request for Order{' '}
              <strong className="text-white font-mono">{order?.orderId}</strong> (Shipment ID:{' '}
              <strong className="text-white font-mono">#{order?.shiprocketOrder?.shipmentId}</strong>).
            </p>

            <div style={{ background: '#121214', padding: '0.85rem', borderRadius: '6px', margin: '0.85rem 0', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.82rem' }}>
              <div className="admin-meta-row">
                <span className="text-muted">Courier:</span>
                <span className="text-white font-medium">{order?.shiprocketOrder?.courierName || 'Auto-Assigned Courier'}</span>
              </div>
              <div className="admin-meta-row">
                <span className="text-muted">AWB Code:</span>
                <span className="font-mono text-white">{order?.shiprocketOrder?.awbCode || order?.tracking?.trackingNumber}</span>
              </div>
              <div className="admin-meta-row">
                <span className="text-muted">Pickup Postcode:</span>
                <span className="text-white">495004 (Bilaspur Warehouse)</span>
              </div>
            </div>

            <div className="admin-form-group" style={{ marginBottom: '1rem' }}>
              <label htmlFor="pickup-date-input" className="admin-form-label">
                Scheduled Pickup Date
              </label>
              <input
                id="pickup-date-input"
                type="date"
                className="admin-form-input"
                value={pickupDateInput}
                onChange={(e) => setPickupDateInput(e.target.value)}
                disabled={isPickupLoading}
              />
              <span className="text-muted text-xs" style={{ marginTop: '0.25rem', display: 'block' }}>
                Couriers typically pick up between 11:00 AM and 6:00 PM on the scheduled date.
              </span>
            </div>

            <div className="admin-feedback-alert feedback-error" style={{ marginBottom: '1rem', fontSize: '0.78rem' }}>
              <strong>Notice:</strong> This action notifies Shiprocket and creates a live pickup token with the assigned courier partner.
            </div>

            <div className="admin-modal-actions">
              <button
                type="button"
                className="admin-btn admin-btn-secondary"
                onClick={() => setPickupModalOpen(false)}
                disabled={isPickupLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="admin-btn admin-btn-primary"
                onClick={handleSchedulePickup}
                disabled={isPickupLoading}
              >
                {isPickupLoading ? 'Scheduling...' : 'Confirm & Schedule Pickup'}
              </button>
            </div>
          </div>
        </div>
      )}

          </div>
  )
}

export default AdminOrderDetail
