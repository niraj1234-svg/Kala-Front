import React, { useState, useEffect, useRef } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useWishlist } from '../context/WishlistContext'
import SearchModal from './SearchModal'
import logoImg from '../assets/logo.png'
import '../styles/Navbar.css'

export interface NavRoute {
  label: string
  to: string
  end?: boolean
}

const NAV_ROUTES: NavRoute[] = [
  { label: 'Home', to: '/', end: true },
  { label: 'Shop', to: '/shop' },
  { label: 'Custom', to: '/custom-apparel' },
  { label: 'Bespoke', to: '/bespoke' },
]

export const Navbar: React.FC = () => {
  const location = useLocation()
  const isEmeraldHome = location.pathname === '/'
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false)
  const { cartCount } = useCart()
  const { wishlistCount } = useWishlist()
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false)
  const [isCartBumping, setIsCartBumping] = useState<boolean>(false)
  const [isWishlistBumping, setIsWishlistBumping] = useState<boolean>(false)
  const [isScrolled, setIsScrolled] = useState<boolean>(false)
  const prevWishlistCountRef = useRef<number>(wishlistCount)

  // Track window scroll for sticky header elevation & background density
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 18)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // Trigger subtle pop/scale animation whenever wishlist count changes
  useEffect(() => {
    if (prevWishlistCountRef.current !== wishlistCount) {
      prevWishlistCountRef.current = wishlistCount
      setIsWishlistBumping(true)
      const timer = setTimeout(() => setIsWishlistBumping(false), 450)
      return () => clearTimeout(timer)
    }
  }, [wishlistCount])

  // Listen for cart-pop animation impact
  useEffect(() => {
    const handleCartPop = () => {
      setIsCartBumping(true)
      setTimeout(() => setIsCartBumping(false), 500)
    }

    window.addEventListener('kala:cart-pop', handleCartPop)
    return () => window.removeEventListener('kala:cart-pop', handleCartPop)
  }, [])

  // Close mobile menu on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileMenuOpen) {
        setIsMobileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isMobileMenuOpen])

  // Prevent background scrolling when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isMobileMenuOpen])

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false)
  }

  return (
    <header
      className={`kala-header ${isScrolled ? 'is-scrolled' : ''} ${isEmeraldHome ? 'kala-header--emerald' : ''}`}
      role="banner"
    >
      {isEmeraldHome && (
        <div className="kala-navbar-filigree" aria-hidden="true">
          <svg className="nav-corner-scroll nav-corner-tl" viewBox="0 0 96 64" fill="none">
            <path d="M4 58C4 34 12 18 32 8C48 2 68 3 84 6" stroke="#C9A25B" strokeWidth="1.2" strokeOpacity="0.72" />
            <path d="M12 46C12 28 24 14 48 11C35 20 28 32 22 46" stroke="#C9A25B" strokeWidth="0.9" strokeOpacity="0.55" />
            <path d="M6 20C14 14 26 12 36 16C26 22 16 26 6 20Z" fill="#C9A25B" fillOpacity="0.4" />
            <circle cx="48" cy="14" r="2" fill="#E2BE79" fillOpacity="0.75" />
          </svg>
          <svg className="nav-corner-scroll nav-corner-tr" viewBox="0 0 96 64" fill="none">
            <path d="M92 58C92 34 84 18 64 8C48 2 28 3 12 6" stroke="#C9A25B" strokeWidth="1.2" strokeOpacity="0.72" />
            <path d="M84 46C84 28 72 14 48 11C61 20 68 32 74 46" stroke="#C9A25B" strokeWidth="0.9" strokeOpacity="0.55" />
            <path d="M90 20C82 14 70 12 60 16C70 22 80 26 90 20Z" fill="#C9A25B" fillOpacity="0.4" />
            <circle cx="48" cy="14" r="2" fill="#E2BE79" fillOpacity="0.75" />
          </svg>
        </div>
      )}
      <div className="kala-navbar">
        {/* 1. BRAND LOGO (LEFT) */}
        <Link
          to="/"
          className="kala-logo"
          aria-label="KALA — Minimal Luxury Fashion"
          onClick={closeMobileMenu}
        >
          <img src={logoImg} alt="KALA" className="kala-logo-img" />
          <span className="kala-logo-text">KALA</span>
          <span className="kala-logo-accent" aria-hidden="true" />
        </Link>

        {/* 2. DESKTOP CENTER NAVIGATION */}
        <nav className="kala-nav-desktop" aria-label="Main Navigation">
          <ul className="kala-nav-links">
            {NAV_ROUTES.map((route) => (
              <li key={route.to} className="kala-nav-item">
                <NavLink
                  to={route.to}
                  end={route.end}
                  className={({ isActive }) =>
                    `kala-nav-link ${isActive ? 'active' : ''}`
                  }
                >
                  {route.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* 3. RIGHT SIDE CONTROLS */}
        <div className="kala-nav-actions">
          <div className="kala-nav-icons" role="toolbar" aria-label="Customer actions">
            {/* Search Button */}
            <button
              type="button"
              className={`kala-icon-btn kala-nav-search-btn ${isSearchOpen ? 'active' : ''}`}
              aria-label={isSearchOpen ? 'Close search' : 'Search collection'}
              aria-expanded={isSearchOpen}
              title="Search"
              onClick={() => setIsSearchOpen((prev) => !prev)}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>

            {/* Wishlist / Heart Icon */}
            <Link
              to="/wishlist"
              className={`kala-icon-btn kala-nav-wishlist-btn ${isWishlistBumping ? 'wishlist-pop' : ''}`}
              aria-label={`View wishlist${wishlistCount > 0 ? `, ${wishlistCount} items` : ''}`}
              title="Wishlist"
              onClick={closeMobileMenu}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
              </svg>
              {wishlistCount > 0 && (
                <span className={`kala-cart-badge kala-wishlist-badge ${isWishlistBumping ? 'badge-bounce' : ''}`} aria-hidden="true">
                  {wishlistCount}
                </span>
              )}
            </Link>

            {/* Cart / Shopping Bag Icon */}
            <Link
              to="/cart"
              className={`kala-icon-btn ${isCartBumping ? 'cart-pop' : ''}`}
              data-cart-target="true"
              aria-label={`Shopping bag, ${cartCount} items`}
              title="Bag"
              onClick={closeMobileMenu}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                <line x1="3" y1="6" x2="21" y2="6" />
                <path d="M16 10a4 4 0 0 1-8 0" />
              </svg>
              {(cartCount > 0 || isEmeraldHome) && (
                <span
                  className={`kala-cart-badge ${isCartBumping ? 'badge-bounce' : ''}`}
                  aria-hidden="true"
                >
                  {cartCount}
                </span>
              )}
            </Link>

            {/* User Account Icon */}
            <Link
              to="/account"
              className="kala-icon-btn kala-nav-account-btn"
              aria-label="User account"
              title="Account"
              onClick={closeMobileMenu}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </Link>
          </div>



          {/* Mobile Hamburger Toggle Button */}
          <button
            type="button"
            className="kala-hamburger-btn"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="kala-mobile-nav"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
          >
            {isMobileMenuOpen ? (
              <svg
                width="24"
                height="24"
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
            ) : (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* 4. MOBILE NAVIGATION DRAWER & BACKDROP */}
      <div
        className={`kala-mobile-backdrop ${isMobileMenuOpen ? 'open' : ''}`}
        onClick={closeMobileMenu}
        aria-hidden="true"
      />

      <div
        id="kala-mobile-nav"
        className={`kala-mobile-drawer ${isMobileMenuOpen ? 'open' : ''}`}
        aria-hidden={!isMobileMenuOpen}
      >
        <nav aria-label="Mobile Navigation">
          <ul className="kala-mobile-links">
            {NAV_ROUTES.map((route) => (
              <li key={`mobile-${route.to}`}>
                <NavLink
                  to={route.to}
                  end={route.end}
                  className={({ isActive }) =>
                    `kala-mobile-link ${isActive ? 'active' : ''}`
                  }
                  onClick={closeMobileMenu}
                >
                  {({ isActive }) => (
                    <>
                      <span>{route.label}</span>
                      {isActive && <span className="kala-mobile-active-dot" aria-hidden="true" />}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="kala-mobile-actions">
          <Link
            to="/custom-apparel"
            className="kala-create-btn kala-mobile-create-btn"
            onClick={closeMobileMenu}
          >
            <span>CUSTOM APPAREL</span>
            <span className="kala-sparkle-icon" aria-hidden="true">
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M12 0L14.7 9.3L24 12L14.7 14.7L12 24L9.3 14.7L0 12L9.3 9.3L12 0Z" />
              </svg>
            </span>
          </Link>

          <div className="kala-mobile-utility-links">
            <Link
              to="/account"
              className="kala-mobile-util-item"
              onClick={closeMobileMenu}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span>My Account &amp; Orders</span>
            </Link>

            <a
              href="https://wa.me/919406030116?text=Hi%20KALA,%20I'd%20like%20to%20inquire%20about%20your%20products%20and%20services."
              target="_blank"
              rel="noopener noreferrer"
              className="kala-mobile-util-item whatsapp"
              onClick={closeMobileMenu}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              <span>Need Help? Chat on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* 5. FLOATING PREMIUM SEARCH OVERLAY */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </header>
  )
}

export default Navbar
