import React from 'react'
import { Link } from 'react-router-dom'
import { HeroShowcase } from '../components/HeroShowcase'
import '../styles/Home.css'

interface DropShowcaseItem {
  id: string
  title: string
  subtitle: string
  image: string
  alt: string
  to: string
}

const LATEST_DROP_CARDS: DropShowcaseItem[] = [
  {
    id: 'warrior-edit',
    title: 'The Warrior Edit',
    subtitle: 'Limited Drop',
    image: '/home/drop-warrior.jpg',
    alt: 'Model wearing KALA black oversized streetwear tee with antique-gold Indian warrior illustration',
    to: '/shop',
  },
  {
    id: 'lotus-bloom',
    title: 'Lotus Bloom',
    subtitle: 'Limited Drop',
    image: '/home/drop-lotus.jpg',
    alt: 'Model wearing KALA cream oversized streetwear tee with blooming peach lotus and foliage print',
    to: '/product/rani-ki-vav',
  },
  {
    id: 'peacock-archive',
    title: 'The Peacock Archive',
    subtitle: 'Limited Drop',
    image: '/home/drop-peacock.jpg',
    alt: 'Model wearing KALA black oversized tee with radiant emerald and gold peacock feather artwork',
    to: '/product/theyyam',
  },
  {
    id: 'heritage-series',
    title: 'Heritage Series',
    subtitle: 'Limited Drop',
    image: '/home/drop-palace.jpg',
    alt: 'Model wearing KALA deep wine oversized tee with gold Indian palace architecture and crescent moon',
    to: '/product/ellora-caves',
  },
]

export const Home: React.FC = () => {
  return (
    <main className="kala-home" id="main-content">
      {/* ====================================================================
          1. ROYAL EMERALD EDITORIAL HERO
          ==================================================================== */}
      <HeroShowcase />

      {/* ====================================================================
          2. WARM IVORY COLLECTOR BAND — "THE LATEST DROP"
          ==================================================================== */}
      <section className="kala-ivory-drop-section" aria-labelledby="latest-drop-heading">
        {/* Rich Botanical Corner Florals */}
        <svg
          className="ivory-floral ivory-floral-left"
          viewBox="0 0 240 360"
          fill="none"
          aria-hidden="true"
        >
          <path d="M-12 310C32 238 66 168 78 72C82 40 68 14 42 -4" stroke="#8C7444" strokeWidth="1.35" strokeOpacity="0.58" />
          <path d="M46 196C92 168 128 122 142 58" stroke="#8C7444" strokeWidth="1.05" strokeOpacity="0.45" />
          <path d="M22 246C54 232 76 240 90 258C66 266 44 262 22 246Z" fill="#788862" fillOpacity="0.38" />
          <path d="M48 182C76 164 104 170 118 186C96 198 68 196 48 182Z" fill="#B99A62" fillOpacity="0.36" />
          <path d="M88 124C114 108 140 116 156 132C132 144 104 140 88 124Z" fill="#637855" fillOpacity="0.32" />
          <path d="M62 84C36 66 28 40 40 14C62 28 72 56 62 84Z" fill="#B99A62" fillOpacity="0.38" />
          <path d="M126 84C144 66 168 68 182 82C162 94 140 94 126 84Z" fill="#788862" fillOpacity="0.3" />
          <circle cx="96" cy="166" r="8" fill="#D58A6C" fillOpacity="0.48" />
          <circle cx="42" cy="140" r="6" fill="#D58A6C" fillOpacity="0.44" />
          <circle cx="136" cy="62" r="6.5" fill="#C97D63" fillOpacity="0.42" />
          <circle cx="24" cy="64" r="5.5" fill="#D58A6C" fillOpacity="0.4" />
        </svg>

        <svg
          className="ivory-floral ivory-floral-right"
          viewBox="0 0 240 360"
          fill="none"
          aria-hidden="true"
        >
          <path d="M252 310C208 238 174 168 162 72C158 40 172 14 198 -4" stroke="#8C7444" strokeWidth="1.35" strokeOpacity="0.58" />
          <path d="M194 196C148 168 112 122 98 58" stroke="#8C7444" strokeWidth="1.05" strokeOpacity="0.45" />
          <path d="M218 246C186 232 164 240 150 258C174 266 196 262 218 246Z" fill="#788862" fillOpacity="0.38" />
          <path d="M192 182C164 164 136 170 122 186C144 198 172 196 192 182Z" fill="#B99A62" fillOpacity="0.36" />
          <path d="M152 124C126 108 100 116 84 132C108 144 136 140 152 124Z" fill="#637855" fillOpacity="0.32" />
          <path d="M178 84C204 66 212 40 200 14C178 28 168 56 178 84Z" fill="#B99A62" fillOpacity="0.38" />
          <path d="M114 84C96 66 72 68 58 82C78 94 100 94 114 84Z" fill="#788862" fillOpacity="0.3" />
          <circle cx="144" cy="166" r="8" fill="#D58A6C" fillOpacity="0.48" />
          <circle cx="198" cy="140" r="6" fill="#D58A6C" fillOpacity="0.44" />
          <circle cx="104" cy="62" r="6.5" fill="#C97D63" fillOpacity="0.42" />
          <circle cx="216" cy="64" r="5.5" fill="#D58A6C" fillOpacity="0.4" />
        </svg>

        <div className="kala-home-container">
          <header className="kala-ivory-drop-header">
            <div className="drop-ornament-title-row">
              <svg className="title-finial title-finial-left" viewBox="0 0 96 18" fill="none" aria-hidden="true">
                <line x1="0" y1="9" x2="74" y2="9" stroke="#B99A62" strokeWidth="1" strokeOpacity="0.72" />
                <path d="M74 9L82 3L92 9L82 15L74 9Z" stroke="#B99A62" strokeWidth="1" fill="rgba(185,154,98,0.18)" />
                <circle cx="82" cy="9" r="1.8" fill="#B99A62" />
              </svg>
              <h2 id="latest-drop-heading" className="kala-ivory-drop-title">
                The Latest Drop
              </h2>
              <svg className="title-finial title-finial-right" viewBox="0 0 96 18" fill="none" aria-hidden="true">
                <line x1="22" y1="9" x2="96" y2="9" stroke="#B99A62" strokeWidth="1" strokeOpacity="0.72" />
                <path d="M4 9L14 3L22 9L14 15L4 9Z" stroke="#B99A62" strokeWidth="1" fill="rgba(185,154,98,0.18)" />
                <circle cx="14" cy="9" r="1.8" fill="#B99A62" />
              </svg>
            </div>
            <p className="kala-ivory-drop-subtitle">
              Limited collections. Thoughtful designs. Made to stand out.
            </p>

            {/* Center Horizontal Floral Filigree Above Cards */}
            <div className="drop-center-filigree" aria-hidden="true">
              <svg viewBox="0 0 220 20" fill="none">
                <line x1="0" y1="10" x2="86" y2="10" stroke="#B99A62" strokeWidth="0.75" strokeOpacity="0.45" />
                <line x1="134" y1="10" x2="220" y2="10" stroke="#B99A62" strokeWidth="0.75" strokeOpacity="0.45" />
                <path d="M92 10C98 4 104 4 110 10C116 4 122 4 128 10C122 16 116 16 110 10C104 16 98 16 92 10Z" stroke="#B99A62" strokeWidth="0.9" fill="rgba(185,154,98,0.16)" />
                <circle cx="110" cy="10" r="2" fill="#B99A62" />
              </svg>
            </div>
          </header>

          <div className="kala-drop-cards-grid">
            {LATEST_DROP_CARDS.map((card) => (
              <Link
                key={card.id}
                to={card.to}
                className="kala-editorial-drop-card"
                aria-label={`${card.title} — ${card.subtitle}`}
              >
                <div className="drop-card-media-box">
                  <img
                    src={card.image}
                    alt={card.alt}
                    className="drop-card-img"
                    loading="eager"
                    decoding="async"
                  />
                </div>

                <div className="drop-card-footer">
                  <div className="drop-card-meta">
                    <h3 className="drop-card-title">{card.title}</h3>
                    <span className="drop-card-sublabel">{card.subtitle}</span>
                  </div>
                  <span className="drop-card-circle-arrow" aria-hidden="true">
                    →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Bottom Horizontal Floral Filigree Separator */}
        <div className="kala-ivory-bottom-ornament" aria-hidden="true">
          <svg viewBox="0 0 260 20" fill="none">
            <line x1="0" y1="10" x2="104" y2="10" stroke="#B99A62" strokeWidth="0.8" strokeOpacity="0.48" />
            <line x1="156" y1="10" x2="260" y2="10" stroke="#B99A62" strokeWidth="0.8" strokeOpacity="0.48" />
            <path d="M110 10C116 4 124 4 130 10C136 4 144 4 150 10C144 16 136 16 130 10C124 16 116 16 110 10Z" stroke="#B99A62" strokeWidth="0.9" fill="rgba(185,154,98,0.18)" />
            <circle cx="130" cy="10" r="2.2" fill="#B99A62" />
          </svg>
        </div>
      </section>

      {/* ====================================================================
          3. MORE THAN APPAREL — CUSTOM & BRANDING PAVILION BANNER
          ==================================================================== */}
      <section className="kala-pavilion-custom-section" aria-labelledby="more-than-apparel-heading">
        <div className="kala-pavilion-bg-wrap" aria-hidden="true">
          <img
            src="/home/pavilion-banner.jpg"
            alt=""
            className="kala-pavilion-bg-img"
            loading="lazy"
          />
          <div className="kala-pavilion-bg-scrim" />
        </div>

        <div className="kala-home-container kala-pavilion-content-wrap">
          <div className="kala-pavilion-text-col">
            <h2 id="more-than-apparel-heading" className="kala-pavilion-title">
              More Than Apparel
            </h2>
            <p className="kala-pavilion-desc">
              Custom Apparel for your team, event or brand.
              <br />
              Bring your idea to fabric with KALA.
            </p>

            <div className="kala-pavilion-actions">
              <Link to="/custom-apparel" className="kala-hero-gold-btn">
                <span>Create Custom Apparel</span>
                <span className="kala-btn-arrow" aria-hidden="true">→</span>
              </Link>

              <Link to="/business-branding" className="kala-hero-emerald-outline-btn">
                <span>Business Branding</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          4. FLOATING WHATSAPP CONCIERGE
          ==================================================================== */}
      <a
        href="https://wa.me/919406030116?text=Hi%20KALA,%20I'd%20like%20to%20know%20more%20about%20your%20Atelier,%20Custom%20apparel,%20or%20Bespoke%20services."
        target="_blank"
        rel="noopener noreferrer"
        className="kala-floating-whatsapp"
        aria-label="Contact KALA on WhatsApp"
        title="Chat with KALA Atelier Concierge on WhatsApp"
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.031 2C6.516 2 2.031 6.484 2.031 12c0 1.984.582 3.832 1.586 5.402L2 22l4.754-1.57A9.972 9.972 0 0012.031 22C17.547 22 22.031 17.516 22.031 12c0-5.516-4.484-10-10-10zm0 18.281c-1.742 0-3.375-.5-4.781-1.371l-.344-.215-2.828.934.95-2.754-.234-.375a8.23 8.23 0 01-1.344-4.496c0-4.57 3.711-8.281 8.281-8.281 4.57 0 8.281 3.711 8.281 8.281 0 4.57-3.711 8.281-8.281 8.281zm4.539-6.203c-.25-.125-1.477-.73-1.707-.812-.23-.086-.398-.125-.566.125-.168.25-.656.812-.805.98-.148.168-.297.188-.547.063-.25-.125-1.055-.39-2.012-1.242-.746-.664-1.25-1.484-1.398-1.734-.148-.25-.016-.387.109-.512.113-.113.25-.297.375-.445.125-.148.168-.25.25-.418.082-.168.043-.316-.02-.441-.063-.125-.566-1.363-.777-1.867-.203-.492-.414-.426-.566-.434l-.484-.008c-.168 0-.441.063-.672.316-.23.25-.883.863-.883 2.105 0 1.242.906 2.441 1.031 2.61.125.168 1.777 2.715 4.309 3.805.602.262 1.07.418 1.437.535.605.191 1.156.164 1.59.1.484-.07 1.477-.605 1.684-1.191.207-.586.207-1.086.145-1.191-.063-.106-.23-.168-.48-.293z" />
        </svg>
      </a>
    </main>
  )
}

export default Home
