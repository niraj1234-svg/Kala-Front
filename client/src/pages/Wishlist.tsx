import React from 'react'
import { Link } from 'react-router-dom'
import { useWishlist } from '../context/WishlistContext'
import '../styles/Wishlist.css'

export const Wishlist: React.FC = () => {
  const { wishlistItems, wishlistCount, removeFromWishlist } = useWishlist()

  if (wishlistCount === 0) {
    return (
      <main className="kala-wishlist-page">
        <div className="kala-container">
          <div className="kala-wishlist-empty-luxury">
            <span className="kala-wishlist-emblem" aria-hidden="true">◆</span>
            <span className="kala-wishlist-empty-eyebrow">SAVED ITEMS</span>
            <h1 className="kala-wishlist-empty-title">YOUR WISHLIST IS EMPTY</h1>
            <p className="kala-wishlist-empty-desc">
              Explore our collection and save your favorite pieces here to review or add to your shopping bag later.
            </p>
            <div className="kala-wishlist-empty-actions">
              <Link to="/shop" className="kala-wishlist-btn-primary">
                SHOP COLLECTION
              </Link>
              <Link to="/custom-apparel" className="kala-wishlist-btn-secondary">
                CUSTOM APPAREL
              </Link>
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="kala-wishlist-page">
      <div className="kala-container">
        <header className="kala-wishlist-header">
          <div className="kala-wishlist-header-left">
            <span className="kala-wishlist-eyebrow">SAVED ITEMS</span>
            <h1 className="kala-wishlist-title-main">YOUR WISHLIST</h1>
            <p className="kala-wishlist-subtitle">
              Review and manage your saved products.
            </p>
          </div>
          <span className="kala-wishlist-count-badge">
            {wishlistCount} {wishlistCount === 1 ? 'PIECE' : 'PIECES'}
          </span>
        </header>

        <div className="kala-wishlist-grid" role="list">
          {wishlistItems.map((product) => (
            <article key={product.id} className="kala-wishlist-card" role="listitem">
              <div className="kala-wishlist-img-wrap">
                <Link to={`/product/${product.id}`} className="kala-wishlist-img-link" tabIndex={-1}>
                  <img
                    src={product.image}
                    alt={product.name}
                    className="kala-wishlist-img"
                    loading="lazy"
                  />
                </Link>
                <button
                  type="button"
                  className="kala-wishlist-remove-btn"
                  onClick={() => removeFromWishlist(product.id)}
                  aria-label={`Remove ${product.name} from wishlist`}
                  title="Remove from wishlist"
                >
                  <svg
                    width="14"
                    height="14"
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
                </button>
                {product.category && (
                  <span className="kala-wishlist-category-tag">{product.category}</span>
                )}
              </div>

              <div className="kala-wishlist-content">
                <h2 className="kala-wishlist-title" title={product.name}>
                  <Link to={`/product/${product.id}`} className="kala-wishlist-title-link">
                    {product.name}
                  </Link>
                </h2>

                <div className="kala-wishlist-meta-row">
                  <span className="kala-wishlist-price">
                    ₹{product.price.toLocaleString('en-IN')}
                  </span>
                  <span
                    className={`kala-wishlist-stock ${
                      product.available ? 'in-stock' : 'out-of-stock'
                    }`}
                  >
                    {product.available ? '● Available' : '○ Archive'}
                  </span>
                </div>

                <div className="kala-wishlist-card-actions">
                  <Link
                    to={`/product/${product.id}`}
                    className="kala-wishlist-action-btn primary"
                  >
                    SELECT SIZE & ADD
                  </Link>
                  <Link
                    to={`/product/${product.id}`}
                    className="kala-wishlist-action-btn secondary"
                  >
                    VIEW DETAILS
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </main>
  )
}

export default Wishlist
