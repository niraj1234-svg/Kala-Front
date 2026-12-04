import React, { useState } from 'react'
import type { BackendOrder, OrderStatusHistoryItem } from '../../services/orderApi'
import '../../styles/OrderTracking.css'

interface OrderTrackingTimelineProps {
  order: BackendOrder
  onRefresh?: () => void
  isRefreshing?: boolean
}

interface MilestoneDef {
  key: string
  label: string
}

const MILESTONES: MilestoneDef[] = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'processing', label: 'Processing' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
]

const STATUS_ORDER = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']

function formatShipmentStatus(status?: string): string {
  if (!status) return 'Preparing'
  switch (status.toLowerCase()) {
    case 'created':
      return 'Shipment Created'
    case 'awb_assigned':
      return 'AWB Assigned'
    case 'label_generated':
      return 'Label Ready'
    case 'pickup_scheduled':
      return 'Pickup Scheduled'
    case 'pickup_completed':
      return 'Pickup Completed'
    case 'in_transit':
      return 'In Transit'
    case 'out_for_delivery':
      return 'Out For Delivery'
    case 'delivered':
      return 'Delivered'
    case 'rto_initiated':
      return 'RTO Initiated'
    case 'rto_delivered':
      return 'RTO Delivered'
    case 'cancelled':
      return 'Cancelled'
    default:
      return status.replace(/_/g, ' ').toUpperCase()
  }
}

export const OrderTrackingTimeline: React.FC<OrderTrackingTimelineProps> = ({
  order,
  onRefresh,
  isRefreshing = false,
}) => {
  const [copied, setCopied] = useState<boolean>(false)
  const [showAllScans, setShowAllScans] = useState<boolean>(false)

  const normalizedStatus = (order.status || 'pending').toLowerCase()
  const isCancelled = normalizedStatus === 'cancelled'

  const sr = order.shiprocketOrder
  const rawAwb = sr?.awbCode || order.tracking?.trackingNumber || ''
  const awbCode = rawAwb.trim()
  const courierName = (sr?.courierName || order.tracking?.carrier || '').trim()
  const trackingUrl = sr?.trackingUrl || (awbCode ? `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}` : '')
  const hasTrackingInfo = Boolean(awbCode || courierName)
  const isPaid = order.payment?.status === 'paid' || (order.pricing && order.pricing.total === 0)

  const scans = sr?.trackingScans || []
  const latestScan = scans.length > 0 ? scans[scans.length - 1] : null

  const formatTimestamp = (dateStr?: string): string => {
    if (!dateStr) return ''
    try {
      const d = new Date(dateStr)
      if (isNaN(d.getTime())) return ''
      return d.toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  const handleCopyTracking = async (trackingNum: string) => {
    if (!trackingNum) return
    let copiedSuccess = false
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(trackingNum)
        copiedSuccess = true
      }
    } catch {
      // Clipboard API restricted or document not focused
    }

    if (!copiedSuccess) {
      try {
        const textArea = document.createElement('textarea')
        textArea.value = trackingNum
        textArea.style.position = 'fixed'
        textArea.style.left = '-999999px'
        textArea.style.top = '-999999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
        copiedSuccess = true
      } catch {
        // Fallback execution
      }
    }

    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Find history entry for each status
  const getHistoryEntry = (statusKey: string): OrderStatusHistoryItem | undefined => {
    if (!order.statusHistory || !Array.isArray(order.statusHistory)) {
      return undefined
    }
    const matching = order.statusHistory.filter(
      (h) => (h.status || '').toLowerCase() === statusKey.toLowerCase()
    )
    return matching[matching.length - 1]
  }

  const cancellationEntry = getHistoryEntry('cancelled')

  // Calculate milestone index
  const currentIndex = STATUS_ORDER.indexOf(normalizedStatus)
  const trackFillPercent = isCancelled
    ? 0
    : currentIndex >= 0
    ? Math.round((currentIndex / (STATUS_ORDER.length - 1)) * 100)
    : 0

  const statusLabel =
    normalizedStatus === 'pending'
      ? 'Pending'
      : normalizedStatus === 'confirmed'
      ? 'Confirmed'
      : normalizedStatus === 'processing'
      ? 'Processing'
      : normalizedStatus === 'shipped'
      ? 'Shipped'
      : normalizedStatus === 'delivered'
      ? 'Delivered'
      : normalizedStatus === 'cancelled'
      ? 'Cancelled'
      : order.status.toUpperCase()

  return (
    <section className="kala-tracking-card" aria-label="Order Tracking and Fulfillment Status">
      {/* Top Bar: Title & Current Status Badge */}
      <div className="kala-tracking-topbar">
        <div className="kala-tracking-title-wrap">
          <div className="kala-tracking-meta-badges">
            <span className="kala-tracking-tag">Live Fulfillment Status</span>
            {isPaid ? (
              <span className="kala-pill-badge kala-pill-paid">Payment Verified · PAID</span>
            ) : (
              <span className="kala-pill-badge kala-pill-unpaid">Payment Pending</span>
            )}
            {sr?.status && (
              <span className="kala-pill-badge kala-pill-logistics">
                {formatShipmentStatus(sr.status)}
              </span>
            )}
          </div>
          <h2 className="kala-tracking-title">Track Order #{order.orderId}</h2>
        </div>

        <div className="kala-tracking-controls">
          <span
            className={`kala-status-badge ${normalizedStatus}`}
            aria-label={`Current order status: ${statusLabel}`}
          >
            {statusLabel}
          </span>

          {onRefresh && (
            <button
              type="button"
              className="kala-tracking-refresh-btn"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh order status"
              title="Refresh order status from server"
            >
              <span aria-hidden="true">{isRefreshing ? '⟳' : '↻'}</span>
              <span>{isRefreshing ? 'REFRESHING...' : 'REFRESH'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Cancelled Notice */}
      {isCancelled && (
        <div className="kala-cancelled-alert" role="alert">
          <div className="kala-cancelled-icon" aria-hidden="true">
            ✕
          </div>
          <div>
            <h3 className="kala-cancelled-title">Order Cancelled</h3>
            <p className="kala-cancelled-desc">
              {cancellationEntry?.note ||
                'This order was cancelled. Please contact customer care if you have any questions.'}
              {cancellationEntry?.changedAt && (
                <> · Cancelled on {formatTimestamp(cancellationEntry.changedAt)}</>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Fulfillment Sequence Timeline Stepper */}
      <div className="kala-timeline-wrap">
        <div className="kala-timeline-stepper" role="list">
          {/* Background Connecting Track */}
          <div className="kala-timeline-track" aria-hidden="true">
            <div
              className="kala-timeline-track-fill"
              style={{ width: `${trackFillPercent}%` }}
            />
          </div>

          {MILESTONES.map((milestone, idx) => {
            const historyItem = getHistoryEntry(milestone.key)

            let isCompleted = false
            let isCurrent = false

            if (!isCancelled && currentIndex >= 0) {
              if (idx < currentIndex) {
                isCompleted = true
              } else if (idx === currentIndex) {
                isCurrent = true
              }
            } else if (isCancelled) {
              if (historyItem) {
                isCompleted = true
              }
            }

            const stepClass = isCompleted
              ? 'completed'
              : isCurrent
              ? 'current'
              : 'upcoming'

            const timestamp = historyItem?.changedAt
              ? formatTimestamp(historyItem.changedAt)
              : ''

            return (
              <div
                key={milestone.key}
                className={`kala-timeline-step ${stepClass}`}
                role="listitem"
                aria-current={isCurrent ? 'step' : undefined}
              >
                <div className="kala-timeline-node" aria-hidden="true">
                  {isCompleted ? '✓' : isCurrent ? '●' : '○'}
                </div>

                <div className="kala-timeline-step-info">
                  <div className="kala-timeline-step-label">{milestone.label}</div>
                  {timestamp && (
                    <div className="kala-timeline-step-time">{timestamp}</div>
                  )}
                  {historyItem?.note && (
                    <div className="kala-timeline-step-note">{historyItem.note}</div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Shipping / Logistics Information Card */}
      <div className="kala-shipping-card" aria-labelledby="shipping-info-heading">
        <div className="kala-shipping-header">
          <h3 id="shipping-info-heading" className="kala-shipping-title">
            <span>📦</span> Shipment & Logistics Details
          </h3>
          {trackingUrl && (
            <a
              href={trackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="kala-tracking-ext-btn"
              title="Open real-time tracking on carrier website"
            >
              <span>Track Live Package</span>
              <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>

        {hasTrackingInfo ? (
          <div className="kala-shipping-grid">
            <div>
              <div className="kala-shipping-field-label">Courier Partner</div>
              <div className="kala-shipping-field-val">
                {courierName || 'Shiprocket Express'}
              </div>
            </div>

            <div>
              <div className="kala-shipping-field-label">AWB Tracking Number</div>
              <div className="kala-shipping-field-val">
                {awbCode ? (
                  <div className="kala-tracking-num-wrap">
                    <span className="kala-tracking-code">{awbCode}</span>
                    <button
                      type="button"
                      className={`kala-copy-btn ${copied ? 'copied' : ''}`}
                      onClick={() => handleCopyTracking(awbCode)}
                      aria-label={
                        copied
                          ? 'Tracking number copied to clipboard'
                          : 'Copy tracking number'
                      }
                    >
                      {copied ? 'Copied ✓' : 'Copy'}
                    </button>
                  </div>
                ) : (
                  <span style={{ color: '#9ca3af' }}>Pending Assignment</span>
                )}
              </div>
            </div>

            <div>
              <div className="kala-shipping-field-label">Pickup Status</div>
              <div className="kala-shipping-field-val" style={{ fontSize: '0.875rem' }}>
                {sr?.pickupTokenNumber ? (
                  <span className="kala-pickup-status-scheduled">
                    Scheduled (Token #{sr.pickupTokenNumber})
                    {sr.pickupScheduledDate && ` · ${sr.pickupScheduledDate}`}
                  </span>
                ) : sr?.status === 'awb_assigned' ? (
                  <span style={{ color: '#0369a1' }}>AWB Assigned · Awaiting Pickup</span>
                ) : (
                  <span style={{ color: '#6b7280' }}>Preparing Warehouse Pickup</span>
                )}
              </div>
            </div>

            {sr?.currentTrackingStatus && (
              <div>
                <div className="kala-shipping-field-label">Carrier Status</div>
                <div className="kala-shipping-field-val" style={{ fontSize: '0.875rem' }}>
                  {sr.currentTrackingStatus}
                </div>
              </div>
            )}

            <div>
              <div className="kala-shipping-field-label">Last Synchronization</div>
              <div className="kala-shipping-field-val" style={{ fontSize: '0.875rem' }}>
                {formatTimestamp(
                  sr?.lastTrackingSyncAt ||
                    order.tracking?.updatedAt ||
                    order.updatedAt ||
                    order.createdAt
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="kala-shipping-pending-wrap">
            <div className="kala-pending-indicator" aria-hidden="true">⏱</div>
            <p className="kala-shipping-empty-note">
              <strong>Order Confirmed & Queued for Fulfillment:</strong> Your package is being prepared at our Bilaspur facility. Real-time courier assignment, AWB number, and live tracking will update automatically right here once scheduled.
            </p>
          </div>
        )}

        {/* Real-time Tracking Activity Scans (if available) */}
        {latestScan && (
          <div className="kala-scans-section">
            <div className="kala-scans-header">
              <span className="kala-scans-title">Latest Transit Activity</span>
              {scans.length > 1 && (
                <button
                  type="button"
                  className="kala-scans-toggle-btn"
                  onClick={() => setShowAllScans((prev) => !prev)}
                >
                  {showAllScans ? 'Hide Activity History' : `View Full History (${scans.length} updates)`}
                </button>
              )}
            </div>

            <div className="kala-latest-scan-item">
              <div className="kala-scan-dot" />
              <div className="kala-scan-details">
                <div className="kala-scan-activity">{latestScan.activity || latestScan.status}</div>
                <div className="kala-scan-meta">
                  {latestScan.location && <span>{latestScan.location} · </span>}
                  <span>{formatTimestamp(latestScan.date)}</span>
                </div>
              </div>
            </div>

            {showAllScans && scans.length > 1 && (
              <div className="kala-scans-history-list">
                {scans
                  .slice(0, -1)
                  .reverse()
                  .map((scan, sIdx) => (
                    <div key={sIdx} className="kala-scan-history-item">
                      <div className="kala-scan-subdot" />
                      <div className="kala-scan-details">
                        <div className="kala-scan-activity">{scan.activity || scan.status}</div>
                        <div className="kala-scan-meta">
                          {scan.location && <span>{scan.location} · </span>}
                          <span>{formatTimestamp(scan.date)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

export default OrderTrackingTimeline
