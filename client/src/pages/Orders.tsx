import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getCustomerOrders, type BackendOrder } from '../services/customerApi'
import { OrderCard } from '../components/order/OrderCard'
import '../styles/OrderDetails.css'

export const Orders: React.FC = () => {
  const { isAuthenticated, isLoading: isAuthLoading } = useAuth()
  const [orders, setOrders] = useState<BackendOrder[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false)

  const loadOrders = async () => {
    try {
      setErrorMessage(null)
      const data = await getCustomerOrders()
      setOrders(data)
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to load orders right now.')
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }

  useEffect(() => {
    if (!isAuthLoading) {
      if (isAuthenticated) {
        loadOrders()
      } else {
        setIsLoading(false)
      }
    }
  }, [isAuthenticated, isAuthLoading])

  const handleRefresh = () => {
    setIsRefreshing(true)
    loadOrders()
  }

  if (isAuthLoading || isLoading) {
    return (
      <main className="kala-order-details-page">
        <div className="kala-order-details-container">
          <div className="kala-order-loading-box">
            <span style={{ fontSize: '1.25rem', color: '#B99A62', display: 'block', marginBottom: '0.75rem' }}>◆</span>
            <div className="kala-order-loading-text">RETRIEVING ORDER ARCHIVE...</div>
          </div>
        </div>
      </main>
    )
  }

  if (!isAuthenticated) {
    return (
      <main className="kala-order-details-page">
        <div className="kala-order-details-container">
          <div className="kala-order-error-box" style={{ background: '#ffffff', border: '1px solid rgba(185, 154, 98, 0.35)', padding: '3.5rem 2rem', textAlign: 'center' }}>
            <span style={{ fontSize: '1.5rem', color: '#B99A62', display: 'block', marginBottom: '0.5rem' }}>◆</span>
            <h1 style={{ fontFamily: 'var(--kala-font-editorial, "Cormorant Garamond", serif)', fontSize: '2rem', color: '#103B35', textTransform: 'uppercase', margin: '0 0 0.5rem 0' }}>
              CLIENT ACCESS REQUIRED
            </h1>
            <p style={{ color: 'rgba(16, 59, 53, 0.75)', maxWidth: '450px', margin: '0 auto 1.75rem auto', fontSize: '0.9rem', lineHeight: 1.6 }}>
              Please sign in to your client account to inspect your acquired garments, tracking telemetry, and tax invoices.
            </p>
            <Link
              to="/account?redirect=/orders"
              style={{
                display: 'inline-block',
                backgroundColor: '#103B35',
                color: '#ffffff',
                padding: '0.85rem 1.75rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                textDecoration: 'none',
              }}
            >
              Sign In to View Archive
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="kala-order-details-page">
      <div className="kala-order-details-container">
        {/* Page Header */}
        <div className="kala-orders-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: '1px solid rgba(185, 154, 98, 0.35)', paddingBottom: '1.25rem', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span style={{ fontFamily: 'var(--kala-font-functional, "Inter", sans-serif)', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#B99A62', display: 'block', marginBottom: '0.25rem' }}>
              CLIENT HISTORY
            </span>
            <h1 style={{ fontFamily: 'var(--kala-font-editorial, "Cormorant Garamond", serif)', fontSize: '2.4rem', fontWeight: 600, color: '#103B35', margin: 0, textTransform: 'uppercase' }}>
              ORDER ARCHIVE ({orders.length})
            </h1>
            <p style={{ fontSize: '0.875rem', color: 'rgba(16, 59, 53, 0.7)', margin: '0.35rem 0 0 0' }}>
              Chronicle of active dispatches, fulfillment telemetry, and historical commissions.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              style={{
                backgroundColor: 'transparent',
                border: '1px solid rgba(16, 59, 53, 0.35)',
                color: '#103B35',
                padding: '0.65rem 1rem',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              {isRefreshing ? 'REFRESHING...' : '↻ SYNC ARCHIVE'}
            </button>
            <Link
              to="/shop"
              style={{
                backgroundColor: '#103B35',
                color: '#ffffff',
                padding: '0.65rem 1.25rem',
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                textDecoration: 'none',
              }}
            >
              EXPLORE ATELIER
            </Link>
          </div>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            style={{
              padding: '1rem',
              marginBottom: '1.5rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              fontSize: '0.875rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{errorMessage}</span>
            <button
              onClick={loadOrders}
              style={{ fontWeight: 700, textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b' }}
            >
              Retry
            </button>
          </div>
        )}

        {/* Orders List or Empty State */}
        {orders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '4.5rem 1.5rem', backgroundColor: '#ffffff', border: '1px solid rgba(185, 154, 98, 0.3)' }}>
            <span style={{ fontSize: '1.5rem', color: '#B99A62', display: 'block', marginBottom: '0.75rem' }}>◆</span>
            <h2 style={{ fontFamily: 'var(--kala-font-editorial, "Cormorant Garamond", serif)', fontSize: '2rem', fontWeight: 600, textTransform: 'uppercase', color: '#103B35', marginBottom: '0.5rem' }}>
              NO ARCHIVED ACQUISITIONS
            </h2>
            <p style={{ fontSize: '0.9rem', color: 'rgba(16, 59, 53, 0.75)', maxWidth: '420px', margin: '0 auto 1.75rem auto', lineHeight: 1.6 }}>
              You have not placed any orders yet. Discover our couture collections or customize bespoke team apparel.
            </p>
            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link
                to="/shop"
                style={{
                  backgroundColor: '#103B35',
                  color: '#ffffff',
                  padding: '0.85rem 1.5rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  textDecoration: 'none',
                }}
              >
                EXPLORE ATELIER
              </Link>
              <Link
                to="/custom-apparel"
                style={{
                  backgroundColor: 'transparent',
                  border: '1px solid rgba(16, 59, 53, 0.4)',
                  color: '#103B35',
                  padding: '0.85rem 1.5rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  textDecoration: 'none',
                }}
              >
                CUSTOM APPAREL
              </Link>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {orders.map((order) => (
              <OrderCard key={order.orderId} order={order} />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}

export default Orders
