import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { fetchProducts } from '../services/productApi'
import type { Product } from '../data/products'
import '../styles/SearchModal.css'

export interface SearchModalProps {
  isOpen: boolean
  onClose: () => void
}

const RECENT_SEARCHES_KEY = 'kala_recent_searches'
const MAX_RECENT_SEARCHES = 5

interface PopularCategoryChip {
  id: string
  name: string
  query: string
  icon: React.ReactNode
}

const POPULAR_CATEGORIES: PopularCategoryChip[] = [
  {
    id: 'atelier',
    name: 'Atelier',
    query: 'Atelier',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    ),
  },
  {
    id: 'streetwear',
    name: 'Streetwear',
    query: 'Streetwear',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" />
      </svg>
    ),
  },
  {
    id: 'polos',
    name: 'Polos',
    query: 'Polo',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 4h16l-2 16H6L4 4z" />
        <path d="M9 4v4h6V4" />
      </svg>
    ),
  },
  {
    id: 'embroidery',
    name: 'Embroidery',
    query: 'Embroidery',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M4.93 19.07L19.07 4.93" />
      </svg>
    ),
  },
  {
    id: 'custom',
    name: 'Custom',
    query: 'Custom',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="4" y1="21" x2="4" y2="14" />
        <line x1="4" y1="10" x2="4" y2="3" />
        <line x1="12" y1="21" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12" y2="3" />
        <line x1="20" y1="21" x2="20" y2="16" />
        <line x1="20" y1="12" x2="20" y2="3" />
        <line x1="1" y1="14" x2="7" y2="14" />
        <line x1="9" y1="8" x2="15" y2="8" />
        <line x1="17" y1="16" x2="23" y2="16" />
      </svg>
    ),
  },
  {
    id: 'bespoke',
    name: 'Bespoke',
    query: 'Bespoke',
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6" cy="6" r="3" />
        <circle cx="6" cy="18" r="3" />
        <line x1="20" y1="4" x2="8.12" y2="15.88" />
        <line x1="14.47" y1="14.48" x2="20" y2="20" />
        <line x1="8.12" y1="8.12" x2="12" y2="12" />
      </svg>
    ),
  },
]

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose }) => {
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(RECENT_SEARCHES_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          return parsed.slice(0, MAX_RECENT_SEARCHES)
        }
      }
    } catch {
      // Fallback on corrupt JSON
    }
    return []
  })

  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  // Save term to recent searches in localStorage
  const saveRecentSearch = (term: string) => {
    const clean = term.trim()
    if (!clean) return
    setRecentSearches((prev) => {
      const filtered = prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())
      const updated = [clean, ...filtered].slice(0, MAX_RECENT_SEARCHES)
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated))
      } catch (e) {
        console.warn('[SearchModal] Failed to persist recent search:', e)
      }
      return updated
    })
  }

  // Remove a single recent search item
  const removeRecentSearch = (e: React.MouseEvent, term: string) => {
    e.stopPropagation()
    setRecentSearches((prev) => {
      const updated = prev.filter((item) => item !== term)
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated))
      } catch (e) {
        console.warn('[SearchModal] Failed to update recent searches:', e)
      }
      return updated
    })
  }

  // Clear all recent search history
  const clearAllRecentSearches = () => {
    setRecentSearches([])
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY)
    } catch (e) {
      console.warn('[SearchModal] Failed to clear recent searches:', e)
    }
  }

  // Fetch catalog on modal open if not loaded
  useEffect(() => {
    if (isOpen && catalogProducts.length === 0) {
      setIsLoading(true)
      fetchProducts()
        .then((items) => {
          if (items && items.length > 0) {
            setCatalogProducts(items)
          }
        })
        .catch((err) => {
          console.warn('[SearchModal] Failed to load catalog products:', err)
        })
        .finally(() => {
          setIsLoading(false)
        })
    }
  }, [isOpen, catalogProducts.length])

  // Focus input and lock body scroll on open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      const timer = setTimeout(() => {
        inputRef.current?.focus()
      }, 50)
      return () => {
        clearTimeout(timer)
        document.body.style.overflow = ''
      }
    } else {
      document.body.style.overflow = ''
      setSearchQuery('')
    }
  }, [isOpen])

  // ESC key handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  // Live filtered results
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return []
    return catalogProducts.filter((product) => {
      const nameMatch = product.name.toLowerCase().includes(q)
      const catMatch = product.category.toLowerCase().includes(q)
      const descMatch = product.description.toLowerCase().includes(q)
      return nameMatch || catMatch || descMatch
    })
  }, [searchQuery, catalogProducts])

  // Highlight matching text in string
  const renderHighlightedText = (text: string, query: string) => {
    const trimmed = query.trim()
    if (!trimmed) return text

    // Escape regex special characters
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const regex = new RegExp(`(${escaped})`, 'gi')
    const parts = text.split(regex)

    return parts.map((part, idx) =>
      regex.test(part) ? (
        <mark key={idx} className="kala-search-highlight">
          {part}
        </mark>
      ) : (
        part
      )
    )
  }

  // Form submit (Pressing Enter)
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    if (q) {
      saveRecentSearch(q)
      if (searchResults.length > 0) {
        handleProductSelect(searchResults[0])
      } else {
        navigate('/custom-apparel')
        onClose()
      }
    }
  }

  // Navigate to product detail
  const handleProductSelect = (product: Product) => {
    saveRecentSearch(searchQuery.trim() || product.name)
    navigate(`/product/${product.id}`)
    onClose()
  }

  // Click on a popular category chip
  const handleCategoryClick = (category: PopularCategoryChip) => {
    setSearchQuery(category.query)
    saveRecentSearch(category.name)
  }

  // Click on a recent search history item
  const handleRecentSearchClick = (term: string) => {
    setSearchQuery(term)
  }

  // Close when clicking outside modal panel
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
      onClose()
    }
  }

  if (!isOpen) return null

  return createPortal(
    <div
      className="kala-search-overlay-backdrop"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-label="Search KALA products"
    >
      <div ref={panelRef} className="kala-search-modal-panel">
        {/* Top Search Bar Header */}
        <div className="kala-search-modal-header">
          <div className="kala-search-brand-row">
            <div className="kala-search-brand-tag">
              <svg className="kala-search-brand-sparkle" width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4L12 0Z" />
              </svg>
              <span>SEARCH KALA</span>
            </div>
            <button
              type="button"
              className="kala-search-close-modal-btn"
              onClick={onClose}
              aria-label="Close search"
              title="Close search (Esc)"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <form className="kala-search-input-box" onSubmit={handleSubmit} role="search">
            {/* Minimal Luxury Search Icon */}
            <div className="kala-search-input-icon" aria-hidden="true">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>

            <input
              ref={inputRef}
              type="text"
              className="kala-search-main-input"
              placeholder="Search products, styles, categories..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search products"
              autoComplete="off"
              spellCheck="false"
            />

            <div className="kala-search-actions-right">
              {searchQuery && (
                <button
                  type="button"
                  className="kala-search-clear-action"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search input"
                  title="Clear"
                >
                  ✕
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Popular Categories Row */}
        <div className="kala-search-categories-bar">
          <span className="kala-search-section-label">Popular Categories</span>
          <div className="kala-search-chips-row" role="group" aria-label="Popular Categories">
            {POPULAR_CATEGORIES.map((cat) => {
              const isActive = searchQuery.toLowerCase() === cat.query.toLowerCase()
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`kala-search-chip ${isActive ? 'active' : ''}`}
                  onClick={() => handleCategoryClick(cat)}
                  aria-pressed={isActive}
                >
                  <span className="kala-search-chip-icon">{cat.icon}</span>
                  <span>{cat.name}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="kala-search-modal-body">
          {/* STATE 1: Live Results while typing */}
          {searchQuery.trim() !== '' && (
            <div className="kala-search-results-wrapper">
              {isLoading && (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#6B7280' }}>
                  Loading collection...
                </div>
              )}

              {!isLoading && searchResults.length > 0 && (
                <>
                  <div className="kala-search-results-bar">
                    <span className="kala-search-results-count">
                      {searchResults.length} {searchResults.length === 1 ? 'Product Match' : 'Product Matches'}
                    </span>
                    <button
                      type="button"
                      className="kala-search-view-all-btn"
                      onClick={handleSubmit}
                    >
                      <span>View all in Shop</span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </button>
                  </div>

                  <ul className="kala-search-results-grid" role="listbox">
                    {searchResults.map((product) => (
                      <li key={product.id} role="option" aria-selected="false">
                        <div
                          className="kala-search-card"
                          onClick={() => handleProductSelect(product)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleProductSelect(product)
                          }}
                        >
                          <div className="kala-search-card-left">
                            <div className="kala-search-thumb-wrap">
                              <img
                                src={product.image}
                                alt={product.name}
                                className="kala-search-thumb"
                                loading="lazy"
                              />
                            </div>
                            <div className="kala-search-details">
                              <span className="kala-search-cat-badge">{product.category}</span>
                              <span className="kala-search-product-name">
                                {renderHighlightedText(product.name, searchQuery)}
                              </span>
                            </div>
                          </div>

                          <div className="kala-search-card-right">
                            <div className="kala-search-price-col">
                              <span className="kala-search-price">₹{product.price.toLocaleString('en-IN')}</span>
                              <span className={`kala-search-status-dot ${product.available ? 'in-stock' : 'sold-out'}`}>
                                {product.available ? '● In Stock' : '● Sold Out'}
                              </span>
                            </div>
                            <div className="kala-search-arrow-box" aria-hidden="true">
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="5" y1="12" x2="19" y2="12" />
                                <polyline points="12 5 19 12 12 19" />
                              </svg>
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {!isLoading && searchResults.length === 0 && (
                <div className="kala-search-no-matches">
                  <h3 className="kala-search-no-matches-title">No products found</h3>
                  <p className="kala-search-no-matches-hint">
                    No results for &ldquo;<strong>{searchQuery}</strong>&rdquo;. Try searching for <em>Atelier</em>, <em>Streetwear</em>, <em>Polo</em>, or <em>Custom</em>.
                  </p>
                  <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap', marginTop: '1rem' }}>
                    <button
                      type="button"
                      className="kala-search-browse-shop-btn"
                      onClick={() => {
                        navigate('/shop')
                        onClose()
                      }}
                    >
                      <span>Explore Atelier</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="kala-search-browse-shop-btn"
                      onClick={() => {
                        navigate('/custom-apparel')
                        onClose()
                      }}
                      style={{ background: 'transparent', border: '1px solid var(--kala-gold-hairline)', color: 'var(--kala-antique-gold)' }}
                    >
                      <span>Explore Custom</span>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STATE 2: Recent Searches (When query is empty and history exists) */}
          {searchQuery.trim() === '' && recentSearches.length > 0 && (
            <div className="kala-search-recent-box">
              <div className="kala-search-recent-header">
                <span className="kala-search-recent-title">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span>Recent Searches</span>
                </span>
                <button
                  type="button"
                  className="kala-search-clear-all-btn"
                  onClick={clearAllRecentSearches}
                  aria-label="Clear all recent searches"
                >
                  Clear All
                </button>
              </div>

              <ul className="kala-search-recent-list">
                {recentSearches.map((term, index) => (
                  <li
                    key={term}
                    className="kala-search-recent-item"
                    style={{ animationDelay: `${index * 50}ms` }}
                    onClick={() => handleRecentSearchClick(term)}
                  >
                    <div className="kala-search-recent-left">
                      <svg className="kala-search-recent-clock" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      <span>{term}</span>
                    </div>
                    <button
                      type="button"
                      className="kala-search-recent-remove"
                      onClick={(e) => removeRecentSearch(e, term)}
                      aria-label={`Remove ${term} from recent searches`}
                      title="Remove"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* STATE 3: Empty State (When query is empty and no history) */}
          {searchQuery.trim() === '' && recentSearches.length === 0 && (
            <div className="kala-search-empty-state">
              <div className="kala-search-empty-illustration" aria-hidden="true">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  <path d="M11 8v6M8 11h6" />
                </svg>
              </div>
              <h3 className="kala-search-empty-title">Start discovering KALA</h3>
              <p className="kala-search-empty-desc">
                Search for luxury streetwear, heritage drops, custom apparel, and bespoke commissions.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

export default SearchModal
