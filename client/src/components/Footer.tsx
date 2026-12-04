import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import logoImg from '../assets/logo.png'
import '../styles/Footer.css'

export const Footer: React.FC = () => {
  // Mobile accordion state for collapsible sections (collapsed by default to prevent mobile text bloat)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    explore: false,
    atelier: false,
    custom: false,
    bespoke: false,
    support: false,
    policies: false,
  })

  const toggleSection = (sectionKey: string) => {
    setOpenSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }))
  }

  return (
    <footer className="kala-footer" role="contentinfo">
      <div className="kala-container kala-footer-container">
        {/* Brand / Logo & Mission */}
        <div className="kala-footer-brand-col">
          <Link to="/" className="kala-footer-logo" aria-label="KALA — Home">
            <img src={logoImg} alt="KALA" className="kala-footer-logo-img" />
            <span className="kala-footer-logo-text">KALA</span>
          </Link>
          <p className="kala-footer-tagline">
            Modern Indian Luxury, authentic heritage storytelling, and contemporary custom streetwear crafted for creators and visionary brands.
          </p>
        </div>

        {/* 1. EXPLORE KALA */}
        <div className={`kala-footer-nav-col ${openSections.explore ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('explore')}
            aria-expanded={openSections.explore}
          >
            <span className="kala-footer-heading">EXPLORE KALA</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.explore ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <Link to="/" className="kala-footer-link">Home</Link>
            </li>
            <li>
              <Link to="/shop" className="kala-footer-link">Shop Collection</Link>
            </li>
            <li>
              <Link to="/designathon" className="kala-footer-link">Designathon in GGV</Link>
            </li>
          </ul>
        </div>

        {/* 2. ATELIER */}
        <div className={`kala-footer-nav-col ${openSections.atelier ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('atelier')}
            aria-expanded={openSections.atelier}
          >
            <span className="kala-footer-heading">ATELIER</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.atelier ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <Link to="/product/kala-bihari-story-premium-t-shirt" className="kala-footer-link">Bihari Heritage Edition</Link>
            </li>
            <li>
              <Link to="/shop" className="kala-footer-link">Explore Atelier</Link>
            </li>
          </ul>
        </div>

        {/* 3. CUSTOM SERVICES */}
        <div className={`kala-footer-nav-col ${openSections.custom ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('custom')}
            aria-expanded={openSections.custom}
          >
            <span className="kala-footer-heading">CUSTOM SERVICES</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.custom ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <Link to="/custom-apparel" className="kala-footer-link">Custom Apparel Studio</Link>
            </li>
            <li>
              <Link to="/business-branding" className="kala-footer-link">Business &amp; Team Branding</Link>
            </li>
          </ul>
        </div>

        {/* 4. BESPOKE */}
        <div className={`kala-footer-nav-col ${openSections.bespoke ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('bespoke')}
            aria-expanded={openSections.bespoke}
          >
            <span className="kala-footer-heading">BESPOKE</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.bespoke ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <Link to="/bespoke" className="kala-footer-link">Private Design Studio</Link>
            </li>
            <li>
              <Link to="/bespoke" className="kala-footer-link">1-on-1 Consultation</Link>
            </li>
          </ul>
        </div>

        {/* 5. CUSTOMER SUPPORT */}
        <div className={`kala-footer-nav-col ${openSections.support ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('support')}
            aria-expanded={openSections.support}
          >
            <span className="kala-footer-heading">CUSTOMER SUPPORT</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.support ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <Link to="/account" className="kala-footer-link">My Account & Orders</Link>
            </li>
            <li>
              <a
                href="https://wa.me/919406030116?text=Hi%20KALA,%20I'd%20like%20to%20inquire%20about%20your%20products%20and%20services."
                target="_blank"
                rel="noopener noreferrer"
                className="kala-footer-link"
              >
                Chat on WhatsApp
              </a>
            </li>
            <li>
              <a href="mailto:KalaOriginals@gmail.com" className="kala-footer-link">
                KalaOriginals@gmail.com
              </a>
            </li>
          </ul>
        </div>

        {/* 6. POLICIES & SOCIAL LINKS */}
        <div className={`kala-footer-nav-col ${openSections.policies ? 'is-open' : ''}`}>
          <button
            type="button"
            className="kala-footer-heading-btn"
            onClick={() => toggleSection('policies')}
            aria-expanded={openSections.policies}
          >
            <span className="kala-footer-heading">POLICIES & SOCIAL</span>
            <span className="kala-footer-toggle-icon" aria-hidden="true">
              {openSections.policies ? '−' : '+'}
            </span>
          </button>
          <ul className="kala-footer-links">
            <li>
              <a
                href="https://www.instagram.com/kala_originals/"
                target="_blank"
                rel="noopener noreferrer"
                className="kala-footer-link"
              >
                Instagram (@kala_originals)
              </a>
            </li>
            <li>
              <span className="kala-footer-static-item">Nationwide Courier Delivery</span>
            </li>
            <li>
              <span className="kala-footer-static-item">Support: KalaOriginals@gmail.com</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Bottom Row */}
      <div className="kala-footer-bottom">
        <div className="kala-container kala-footer-bottom-inner">
          <p className="kala-footer-copy">
            © 2026 KALA. All rights reserved.
          </p>
          <p className="kala-footer-location">
            Crafted with Indian Soul. Shipping Nationwide.
          </p>
        </div>
      </div>
    </footer>
  )
}

export default Footer
