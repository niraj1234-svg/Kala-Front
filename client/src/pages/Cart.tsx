import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useAuth } from '../context/AuthContext'
import '../styles/Cart.css'

export const Cart: React.FC = () => {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const { cartItems, cartCount, cartSubtotal, isCartLoading, removeFromCart, updateQuantity } = useCart()

  const handleProceedToCheckout = () => {
    // Check if any customized item is not production ready (pending, failed, or expired uploads)
    const notReadyItem = cartItems.find((item) => {
      if (item.customization?.productionReady === false) return true
      if (item.customization?.layers) {
        const layers = item.customization.layers as any
        for (const view of Object.keys(layers)) {
          const list = layers[view]
          if (Array.isArray(list)) {
            for (const layer of list) {
              if (layer.type === 'image' && layer.visible !== false) {
                if (!layer.assetKey || layer.uploadStatus === 'pending' || layer.uploadStatus === 'failed') {
                  return true
                }
              }
            }
          }
        }
      }
      return false
    })

    if (notReadyItem) {
      alert(`The customized design for "${notReadyItem.name}" has pending artwork. Please click "Custom Apparel" to re-verify your file before checkout. All your design positioning, typography, and layout are preserved!`)
      return
    }

    if (!isAuthenticated) {
      navigate('/account?redirect=/checkout&message=Please%20log%20in%20or%20create%20an%20account%20to%20continue%20with%20your%20purchase.')
      return
    }
    navigate('/checkout')
  }

  if (isCartLoading) {
    return (
      <main className="kala-cart-page">
        <div className="kala-container kala-cart-loading-state">
          <span className="kala-cart-emblem" aria-hidden="true">◆</span>
          <p className="kala-cart-loading-text">RETRIEVING YOUR SHOPPING BAG...</p>
        </div>
      </main>
    )
  }

  if (cartItems.length === 0) {
    return (
      <main className="kala-cart-page">
        <div className="kala-container">
          <div className="kala-cart-empty-luxury">
            <span className="kala-cart-emblem" aria-hidden="true">◆</span>
            <span className="kala-cart-empty-eyebrow">KALA COLLECTION</span>
            <h1 className="kala-cart-empty-title">YOUR SHOPPING BAG IS EMPTY</h1>
            <p className="kala-cart-empty-desc">
              Your shopping bag is currently empty. Explore our collection of heritage-inspired apparel or create a custom piece.
            </p>
            <div className="kala-cart-empty-actions">
              <Link to="/shop" className="kala-cart-btn-primary">
                SHOP COLLECTION
              </Link>
              <Link to="/custom-apparel" className="kala-cart-btn-secondary">
                CUSTOM APPAREL
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  // Universal Free Shipping alignment matching backend orderController.ts and Checkout.tsx
  const finalTotal = cartSubtotal

  return (
    <main className="kala-cart-page">
      <div className="kala-container">
        {/* Page Header */}
        <header className="kala-cart-header">
          <div className="kala-cart-header-left">
            <span className="kala-cart-eyebrow">ACQUISITIONS</span>
            <h1 className="kala-cart-title-main">YOUR SHOPPING BAG</h1>
            <p className="kala-cart-subtitle">
              Courier delivery across India. Shipping details verified at checkout.
            </p>
          </div>
          <span className="kala-cart-count-badge">
            {cartCount} {cartCount === 1 ? 'PIECE' : 'PIECES'}
          </span>
        </header>

        <div className="kala-cart-layout">
          {/* Cart Line Items */}
          <div className="kala-cart-items-list" role="list">
            {cartItems.map((item, idx) => {
              const itemSubtotal = item.price * item.quantity
              const itemKey = item.id || `${item.productId}-${item.size}-${item.customization?.designId || `${item.customization?.frontText || ''}-${item.customization?.backText || ''}`}-${idx}`

              return (
                <div key={itemKey} className="kala-cart-item-card" role="listitem">
                  <div className="kala-cart-item-img-wrap">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="kala-cart-item-img"
                    />
                  </div>

                  <div className="kala-cart-item-details">
                    <div className="kala-cart-item-top">
                      {item.productId.startsWith('custom-') ? (
                        <Link
                          to="/custom-apparel"
                          className="kala-cart-item-title"
                        >
                          {item.name}
                        </Link>
                      ) : (
                        <Link
                          to={`/product/${item.productId}`}
                          className="kala-cart-item-title"
                        >
                          {item.name}
                        </Link>
                      )}
                      <button
                        type="button"
                        className="kala-cart-item-remove-btn"
                        onClick={() => removeFromCart(item.productId, item.size, item.image, item.customization?.backText, item.id)}
                        aria-label={`Remove ${item.name} size ${item.size} from bag`}
                        title="Remove item"
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="kala-cart-item-specs">
                      <span className="kala-cart-spec-item">
                        Size: <strong>{item.size}</strong>
                      </span>
                      {item.color && (
                        <span className="kala-cart-spec-item">
                          Color: <strong>{item.color.toUpperCase()}</strong>
                        </span>
                      )}
                    </div>

                    {/* Customization Details Box */}
                    {item.customization?.layers ? (
                      <div className="kala-cart-item-custom-box">
                        <div className="kala-cart-custom-header-row">
                          <span className="kala-cart-custom-badge">
                            Multi-Layer Custom Design
                            {item.customization.productionReady === false ? ' (Upload Pending)' : ''}
                          </span>
                          <Link to="/custom-apparel" className="kala-cart-custom-edit-link">
                            ✎ Custom Studio
                          </Link>
                        </div>
                        {(() => {
                          const layersByView = item.customization.layers as any
                          const views = ['front', 'back', 'left', 'right', 'left_pocket', 'right_pocket', 'left_sleeve', 'right_sleeve']
                          const activeViews = views.filter((v) => (layersByView[v] || []).some((l: any) => l.visible))
                          const formattedViews = activeViews
                            .map((v) => v.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()))
                            .join(', ')
                          const method = (item.customization as any)?.printingMethod

                          return (
                            <div className="kala-cart-custom-body">
                              <div className="kala-cart-custom-row">
                                <span className="kala-cart-custom-label">Placements:</span>
                                <strong className="kala-cart-custom-value">
                                  {formattedViews || (item.customization.position ? item.customization.position.toUpperCase() : 'Blank Garment')}
                                </strong>
                              </div>
                              {method && (
                                <div className="kala-cart-custom-row">
                                  <span className="kala-cart-custom-label">Method:</span>
                                  <strong className="kala-cart-custom-value" style={{ textTransform: 'uppercase' }}>
                                    {method}
                                  </strong>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                      </div>
                    ) : (item.customization?.frontText || item.customization?.backText) ? (
                      <div className="kala-cart-item-custom-box">
                        <span className="kala-cart-custom-badge">Personalized Monogram / Text</span>
                        {item.customization.frontText && (
                          <div className="kala-cart-custom-row">
                            <span className="kala-cart-custom-label">Chest:</span>
                            <strong className="kala-cart-custom-value">"{item.customization.frontText}"</strong>
                          </div>
                        )}
                        {item.customization.backText && (
                          <div className="kala-cart-custom-row">
                            <span className="kala-cart-custom-label">Back:</span>
                            <strong className="kala-cart-custom-value">"{item.customization.backText}"</strong>
                          </div>
                        )}
                      </div>
                    ) : item.customization?.position ? (
                      <div className="kala-cart-item-custom-box">
                        <span className="kala-cart-custom-label">Embellishment:</span>
                        <strong className="kala-cart-custom-value" style={{ textTransform: 'uppercase' }}>
                          {item.customization.position}
                        </strong>
                      </div>
                    ) : null}

                    <div className="kala-cart-item-bottom">
                      {/* Quantity Stepper */}
                      <div className="kala-cart-stepper" aria-label={`Quantity for ${item.name}`}>
                        <button
                          type="button"
                          className="kala-cart-stepper-btn"
                          onClick={() =>
                            updateQuantity(item.productId, item.size, item.quantity - 1, item.image, item.customization?.backText, item.id)
                          }
                          aria-label={item.quantity === 1 ? `Remove ${item.name}` : 'Decrease quantity'}
                        >
                          −
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          className="kala-cart-stepper-input"
                          value={item.quantity}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '')
                            if (val) {
                              updateQuantity(
                                item.productId,
                                item.size,
                                Math.max(1, parseInt(val, 10)),
                                item.image,
                                item.customization?.backText,
                                item.id
                              )
                            }
                          }}
                          onBlur={(e) => {
                            const val = parseInt(e.target.value, 10)
                            if (!val || val < 1) {
                              updateQuantity(
                                item.productId,
                                item.size,
                                1,
                                item.image,
                                item.customization?.backText,
                                item.id
                              )
                            }
                          }}
                          aria-label={`Quantity for ${item.name}`}
                        />
                        <button
                          type="button"
                          className="kala-cart-stepper-btn"
                          onClick={() =>
                            updateQuantity(item.productId, item.size, item.quantity + 1, item.image, item.customization?.backText, item.id)
                          }
                          aria-label="Increase quantity"
                        >
                          +
                        </button>
                      </div>

                      <div className="kala-cart-item-price-block">
                        <span className="kala-cart-unit-price">
                          ₹{item.price.toLocaleString('en-IN')} each
                        </span>
                        <span className="kala-cart-total-price">
                          ₹{itemSubtotal.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Architectural Order Summary Card */}
          <aside className="kala-cart-summary">
            {/* Shipping Policy Banner */}
            <div className="kala-cart-shipping-status" role="status">
              <div className="kala-shipping-status-unlocked">
                <span className="kala-shipping-bullet">◆</span>
                <span>NATIONWIDE COURIER DELIVERY · SECURE DISPATCH</span>
              </div>
            </div>

            <h2 className="kala-summary-title">ORDER SUMMARY</h2>

            <div className="kala-summary-row">
              <span>Subtotal ({cartCount} {cartCount === 1 ? 'piece' : 'pieces'})</span>
              <span>₹{cartSubtotal.toLocaleString('en-IN')}</span>
            </div>

            <div className="kala-summary-row">
              <span>Shipping</span>
              <span className="kala-shipping-free">FREE</span>
            </div>

            <div className="kala-summary-divider" />

            <div className="kala-summary-row total">
              <span>Total Amount</span>
              <span className="kala-summary-total-val">₹{finalTotal.toLocaleString('en-IN')}</span>
            </div>

            <p className="kala-summary-tax-note">Inclusive of all duties, GST, and packaging.</p>

            <button
              type="button"
              onClick={handleProceedToCheckout}
              className="kala-checkout-btn-luxury"
            >
              PROCEED TO SECURE CHECKOUT
            </button>

            {/* Quiet Luxury Trust Markers */}
            <div className="kala-cart-trust-section">
              <div className="kala-cart-trust-row">
                <span className="kala-trust-icon">◆</span>
                <span>Nationwide Courier Delivery</span>
              </div>
              <div className="kala-cart-trust-row">
                <span className="kala-trust-icon">◆</span>
                <span>Made with Attention to Detail</span>
              </div>
              <div className="kala-cart-trust-row">
                <span className="kala-trust-icon">◆</span>
                <span>Secure Payments Powered by Razorpay</span>
              </div>
              <div className="kala-cart-payment-methods-text">
                UPI • Credit / Debit Cards • NetBanking • EMI
              </div>
            </div>

            <Link to="/" className="kala-continue-link">
              ← Return to Catalogue
            </Link>
          </aside>
        </div>
      </div>
    </main>
  )
}

export default Cart
