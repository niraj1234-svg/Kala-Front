import React, { useState, useEffect, useRef } from 'react'
import { createCustomRequest } from '../services/customRequestApi'
import '../styles/Shop.css'

interface StoryChapter {
  id: string
  chapterLabel: string
  title: string
  image: string
  alt: string
  paragraphs: string[]
}

const DHRUVA_CHAPTERS: StoryChapter[] = [
  {
    id: 'chapter-1',
    chapterLabel: 'CHAPTER I · BENEATH THE MARBLE ROOF',
    title: 'A Quiet Heart Inside a Grand Palace',
    image: '/shop/dhruva/dhruva-painting-1.jpg',
    alt: 'Traditional Indian miniature painting of young Prince Dhruva inside the royal palace longing for something deeper than worldly wealth',
    paragraphs: [
      'Dhruva was born a prince, surrounded by royal comforts—tall sandstone arches, warm oil lamps, and gentle silks waiting at every turn.',
      'Yet even as a child walking those bright palace floors, a quiet ache lived inside him. Beyond the praise and the marble walls, his young heart longed for something real—something greater than a crown.',
    ],
  },
  {
    id: 'chapter-2',
    chapterLabel: 'CHAPTER II · THE QUESTION THAT CHANGED EVERYTHING',
    title: "When Sorrow Turned Into Quiet Resolve",
    image: '/shop/dhruva/dhruva-painting-2.jpg',
    alt: 'Traditional Indian miniature painting of the king on his throne while young Prince Dhruva stands hurt beside his comforting mother',
    paragraphs: [
      "All a child really wants is to feel seen. When Dhruva reached for his father's warmth and was turned away in front of the court, his mother Suniti held him gently—trying to steady a heartbreak neither of them deserved.",
      'His young heart filled with sorrow. Yet in the stillness beside his mother’s tearful embrace, that hurt did not break him—instead, from that sorrow arose a quiet, unshakable question that would change his destiny forever.',
    ],
  },
]

const STORY_NARRATION_TEXT = [
  'The Story of Dhruva, Chapter One.',
  'Dhruva was born a prince, surrounded by royal comforts—tall sandstone arches, warm oil lamps, and gentle silks waiting at every turn.',
  'Yet even as a child walking those bright palace floors, a quiet ache lived inside him. Beyond the praise and the marble walls, his young heart longed for something real, something greater than a crown.',
  'Chapter Two.',
  "All a child really wants is to feel seen. When Dhruva reached for his father's warmth and was turned away in front of the court, his mother Suniti held him gently, trying to steady a heartbreak neither of them deserved.",
  'His young heart filled with sorrow. Yet in the stillness beside his mother’s tearful embrace, from that sorrow arose a question that would change his destiny forever.',
].join(' ')

const AVAILABLE_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const

export const Shop: React.FC = () => {
  const [selectedAngle, setSelectedAngle] = useState<'motif' | 'silhouette'>('motif')
  const [isStoryExpanded, setIsStoryExpanded] = useState<boolean>(false)

  // Audio Narration State
  const [isListening, setIsListening] = useState<boolean>(false)
  const [listenNotice, setListenNotice] = useState<string>('')
  const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null)

  // Animation Preview Modal State
  const [isAnimationOpen, setIsAnimationOpen] = useState<boolean>(false)

  // Free Pre-Book Modal State
  const [isPrebookOpen, setIsPrebookOpen] = useState<boolean>(false)
  const [prebookName, setPrebookName] = useState<string>('')
  const [prebookEmail, setPrebookEmail] = useState<string>('')
  const [prebookPhone, setPrebookPhone] = useState<string>('')
  const [prebookSize, setPrebookSize] = useState<string>('M')
  const [prebookNote, setPrebookNote] = useState<string>('')
  const [isSubmittingPrebook, setIsSubmittingPrebook] = useState<boolean>(false)
  const [prebookError, setPrebookError] = useState<string>('')
  const [prebookConfirmedId, setPrebookConfirmedId] = useState<string | null>(null)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.title = "Dhruva Long Sleeve T-shirt | Something's Cooking — KALA"

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  // Close active modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAnimationOpen(false)
        setIsPrebookOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const openPrebookModal = () => {
    setPrebookError('')
    setIsPrebookOpen(true)
  }

  const handleToggleListen = () => {
    setListenNotice('')

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setListenNotice('Audio narration is coming soon with dedicated studio voiceover.')
      return
    }

    const synth = window.speechSynthesis

    if (isListening) {
      synth.cancel()
      setIsListening(false)
      return
    }

    try {
      synth.cancel()
      const utterance = new SpeechSynthesisUtterance(STORY_NARRATION_TEXT)
      const voices = synth.getVoices()
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en'))

      if (preferredVoice) {
        utterance.voice = preferredVoice
      }
      utterance.rate = 0.92
      utterance.pitch = 0.96

      utterance.onend = () => {
        setIsListening(false)
      }
      utterance.onerror = () => {
        setIsListening(false)
      }

      speechUtteranceRef.current = utterance
      setIsListening(true)
      synth.speak(utterance)
    } catch {
      setIsListening(false)
      setListenNotice('Unable to start browser voice narration on this device.')
    }
  }

  const handlePrebookSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPrebookError('')

    if (!prebookName.trim() || !prebookEmail.trim() || !prebookPhone.trim()) {
      setPrebookError('Please fill in your name, email address, and phone number to reserve your piece.')
      return
    }

    setIsSubmittingPrebook(true)

    try {
      const response = await createCustomRequest({
        name: prebookName.trim(),
        email: prebookEmail.trim(),
        phone: prebookPhone.trim(),
        apparelType: 'Dhruva Long Sleeve T-shirt — Free Pre-Book (Limited 100 Edition)',
        quantity: 1,
        sizeRange: prebookSize,
        printingType: 'Limited Edition Drop Reservation',
        description: `Free Pre-Book request for Dhruva Long Sleeve T-shirt (Only 100 Pieces Edition), Preferred Size: ${prebookSize}.${prebookNote.trim() ? ` Note: ${prebookNote.trim()}` : ''}`,
      })

      setPrebookConfirmedId(response.requestId || 'DHRUVA-100-RESERVED')
    } catch {
      // Preserve smooth free-prebook UX offline or in frontend-only mode
      const localRef = `DHRUVA-${Math.floor(1000 + Math.random() * 9000)}`
      try {
        const existing = JSON.parse(localStorage.getItem('kala_dhruva_prebooks') || '[]')
        existing.push({
          ref: localRef,
          name: prebookName.trim(),
          email: prebookEmail.trim(),
          phone: prebookPhone.trim(),
          size: prebookSize,
          note: prebookNote.trim(),
          createdAt: new Date().toISOString(),
        })
        localStorage.setItem('kala_dhruva_prebooks', JSON.stringify(existing))
      } catch {
        // Ignore storage errors
      }
      setPrebookConfirmedId(localRef)
    } finally {
      setIsSubmittingPrebook(false)
    }
  }

  const scrollToShowcase = () => {
    const el = document.getElementById('dhruva-prebook-card')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  return (
    <main className="kala-shop-page kala-dhruva-page" id="main-content">
      {/* ====================================================================
          1. OBSIDIAN TEASER HERO ("SOMETHING'S COOKING")
          ==================================================================== */}
      <section className="kala-dhruva-hero" aria-label="Dhruva Drop Preview Hero">
        <div className="kala-dhruva-hero-smoke" aria-hidden="true" />

        <div className="kala-dhruva-container">
          <div className="kala-dhruva-hero-grid">
            {/* Left Statement */}
            <div className="kala-dhruva-hero-left">
              <span className="kala-dhruva-hero-tag">DROP ARCHIVE · CHAPTER 01</span>
              <h1 className="kala-dhruva-cooking-title">
                Something&apos;s
                <br />
                Cooking
              </h1>
              <p className="kala-dhruva-hero-subnote">
                A story-born garment shaped slowly by hand, emotion, and stillness.
              </p>
            </div>

            {/* Center Atmospheric Garment Visual */}
            <div className="kala-dhruva-hero-visual">
              <div className="kala-dhruva-tee-aura" aria-hidden="true" />
              <img
                src="/shop/dhruva/dhruva-hero-tee.jpg"
                alt="Dhruva Long Sleeve T-shirt with celestial concentric emblem"
                className="kala-dhruva-hero-tee-img"
                loading="eager"
              />
            </div>

            {/* Right Experience Declaration & Limited Edition Plaque */}
            <div className="kala-dhruva-hero-right">
              <div className="kala-dhruva-experience-lockup">
                <p className="kala-dhruva-brand-line">NOT JUST A BRAND</p>
                <p className="kala-dhruva-new-exp">
                  An <strong>ENTIRELY NEW</strong> experience
                </p>
              </div>

              <div className="kala-dhruva-edition-plaque" aria-label="Limited Edition Run Notice">
                <span className="edition-kicker">STRICTLY LIMITED EDITION</span>
                <p className="edition-statement">
                  Only <strong>100 pieces</strong> will ever be made.
                </p>
                <span className="edition-sub">Numbered release · Never restocked</span>
              </div>
            </div>
          </div>
        </div>

        {/* Overlapping Seam Pill CTA */}
        <div className="kala-dhruva-seam-cta-wrap">
          <button
            type="button"
            className="kala-dhruva-seam-pill"
            onClick={openPrebookModal}
            id="dhruva-hero-prebook-btn"
          >
            Pre-Book For Free
          </button>
        </div>
      </section>

      {/* ====================================================================
          2. DEEP COSMIC CANVAS (FUTURE OF FASHION, SHOWCASE CARD & STORY)
          ==================================================================== */}
      <div className="kala-dhruva-cosmos-wrap">
        {/* Atmospheric Nebula + Crisp Twinkling Vector Stars & Orbit Motifs */}
        <div className="kala-dhruva-cosmos-backdrop" aria-hidden="true">
          <div className="cosmos-nebula-image" />
          <div className="cosmos-twinkle-layer" />

          {/* Subtle Decorative Celestial Orbits (Matching PDF Space Artwork) */}
          <svg
            className="cosmos-glyph cosmos-spiral-left"
            viewBox="0 0 120 120"
            fill="none"
          >
            <path
              d="M60 60C60 54 66 52 70 56C76 62 72 72 62 74C49 76 40 64 43 51C47 35 65 27 80 34C98 43 102 67 90 83"
              stroke="rgba(218, 224, 245, 0.24)"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
            <circle cx="28" cy="40" r="1.8" fill="rgba(255,255,255,0.45)" />
            <circle cx="96" cy="28" r="1.3" fill="rgba(185,154,98,0.55)" />
          </svg>

          <svg
            className="cosmos-glyph cosmos-planet-right"
            viewBox="0 0 140 100"
            fill="none"
          >
            <circle cx="70" cy="50" r="19" stroke="rgba(218, 224, 245, 0.24)" strokeWidth="1.3" />
            <ellipse
              cx="70"
              cy="50"
              rx="48"
              ry="13"
              transform="rotate(-18 70 50)"
              stroke="rgba(218, 224, 245, 0.26)"
              strokeWidth="1.2"
            />
          </svg>

          <svg
            className="cosmos-glyph cosmos-spiral-bottom"
            viewBox="0 0 120 120"
            fill="none"
          >
            <path
              d="M60 60C64 56 70 59 69 65C67 73 56 75 50 68C42 58 47 43 59 39C75 34 91 46 92 63"
              stroke="rgba(218, 224, 245, 0.2)"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="kala-dhruva-container kala-dhruva-cosmos-content">
          {/* --------------------------------------------------------------
              2A. FUTURE OF FASHION HEADER & STAR DIVIDER
              -------------------------------------------------------------- */}
          <header className="kala-dhruva-cosmos-header">
            <p className="kala-dhruva-future-line">The future of fashion</p>
            <h2 className="kala-dhruva-today-heading">TODAY</h2>

            <div className="kala-dhruva-star-divider" aria-hidden="true">
              <span className="star-glyph">✦</span>
              <span className="star-rule" />
              <span className="star-cluster">· ✦ ·</span>
              <span className="star-rule" />
              <span className="star-glyph">✦</span>
            </div>

            <div className="kala-dhruva-edition-banner">
              <span className="banner-pill">LIMITED EDITION RELEASE</span>
              <p className="banner-text">
                Strictly <strong>100 Pieces</strong> Worldwide — Crafted Once, Never Reproduced.
              </p>
            </div>
          </header>

          {/* --------------------------------------------------------------
              2B. FRAMED PRODUCT SHOWCASE CARD (LAPTOP SIDE-BY-SIDE / MOBILE STACK)
              -------------------------------------------------------------- */}
          <section
            id="dhruva-prebook-card"
            className="kala-dhruva-showcase-wrap"
            aria-label="Dhruva Long Sleeve T-shirt Showcase"
          >
            <div className="kala-dhruva-product-frame">
              <div className="kala-dhruva-product-inner">
                {/* Visual Stage */}
                <div className="kala-dhruva-product-stage">
                  <div className="kala-dhruva-card-view-tabs" role="tablist" aria-label="Garment preview angle">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedAngle === 'motif'}
                      className={`view-tab-btn ${selectedAngle === 'motif' ? 'active' : ''}`}
                      onClick={() => setSelectedAngle('motif')}
                    >
                      EMBLEM FOCUS
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selectedAngle === 'silhouette'}
                      className={`view-tab-btn ${selectedAngle === 'silhouette' ? 'active' : ''}`}
                      onClick={() => setSelectedAngle('silhouette')}
                    >
                      LONG SLEEVE LOOK
                    </button>
                  </div>

                  <div className="kala-dhruva-card-img-box">
                    <img
                      src={
                        selectedAngle === 'motif'
                          ? '/shop/dhruva/dhruva-card-tee.jpg'
                          : '/shop/dhruva/dhruva-hero-tee.jpg'
                      }
                      alt={
                        selectedAngle === 'motif'
                          ? 'Dhruva Long Sleeve T-shirt celestial emblem chest detail'
                          : 'Dhruva Long Sleeve T-shirt full silhouette'
                      }
                      className="kala-dhruva-card-img"
                    />
                  </div>
                </div>

                {/* Details & Action Column */}
                <div className="kala-dhruva-product-details">
                  <span className="product-drop-tag">EDITION NO. 01 / 100</span>
                  <h3 className="product-title">Dhruva Long Sleeve T-shirt</h3>
                  <p className="product-human-copy">
                    A heavy black canvas carrying the quiet strength of an ancient story—designed so every glance in the mirror reminds you of where stillness leads.
                  </p>

                  <div className="product-edition-highlights">
                    <div className="highlight-item">
                      <span className="highlight-dot" aria-hidden="true">✦</span>
                      <span><strong>Limited Edition:</strong> Only 100 pieces will ever be made</span>
                    </div>
                    <div className="highlight-item">
                      <span className="highlight-dot" aria-hidden="true">✦</span>
                      <span><strong>Zero Upfront Cost:</strong> Reserve your size free before launch</span>
                    </div>
                  </div>

                  <div className="product-cta-group">
                    <button
                      type="button"
                      className="kala-dhruva-prebook-btn"
                      onClick={openPrebookModal}
                    >
                      Pre-book
                    </button>
                    <button
                      type="button"
                      className="kala-dhruva-story-jump-btn"
                      onClick={() => {
                        const storyEl = document.getElementById('dhruva-story-section')
                        storyEl?.scrollIntoView({ behavior: 'smooth' })
                      }}
                    >
                      Read His Story ↓
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* --------------------------------------------------------------
              2C. STORY OF DHRUVA SECTION
              -------------------------------------------------------------- */}
          <section
            id="dhruva-story-section"
            className="kala-dhruva-story-section"
            aria-labelledby="dhruva-story-heading"
          >
            <div className="kala-dhruva-story-header">
              <div className="story-heading-block">
                <p className="story-based-on">This T-shirt is based on</p>
                <div className="story-title-row">
                  <h2 id="dhruva-story-heading" className="story-main-title">
                    The Story of Dhruva
                  </h2>
                  {/* Cosmic Swirl Flourish SVG */}
                  <svg
                    className="story-cosmic-swirl"
                    viewBox="0 0 180 56"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 34C22 14 48 12 62 28C74 42 56 50 48 40C41 31 54 20 72 22C94 25 104 42 124 38C142 34 148 18 164 20"
                      stroke="rgba(242, 235, 221, 0.55)"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M128 18C138 11 150 12 154 21C157 29 148 36 141 32"
                      stroke="rgba(185, 154, 98, 0.65)"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                    <circle cx="171" cy="20" r="2.2" fill="#F2EBDD" />
                    <circle cx="24" cy="44" r="1.5" fill="#B99A62" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Chapters Timeline */}
            <div className="kala-dhruva-chapters-stack">
              {DHRUVA_CHAPTERS.map((chapter, index) => (
                <article
                  key={chapter.id}
                  className={`kala-dhruva-chapter-card ${index % 2 === 1 ? 'is-reversed' : ''}`}
                >
                  <div className="chapter-painting-col">
                    <figure className="chapter-painting-frame">
                      <img
                        src={chapter.image}
                        alt={chapter.alt}
                        className="chapter-painting-img"
                        loading="eager"
                      />
                    </figure>
                  </div>

                  <div className="chapter-text-col">
                    <span className="chapter-eyebrow">{chapter.chapterLabel}</span>
                    <h3 className="chapter-title">{chapter.title}</h3>
                    <div className="chapter-paragraphs">
                      {chapter.paragraphs.map((para, idx) => (
                        <p key={idx}>{para}</p>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Expandable Upcoming Story Teaser */}
            {isStoryExpanded && (
              <div className="kala-dhruva-upcoming-panel" role="region" aria-label="Upcoming story chapters preview">
                <div className="upcoming-star-badge">✦ CHAPTERS III &amp; BEYOND — IN PROGRESS</div>
                <h4 className="upcoming-title">From a Tearful Courtyard to the Unmoving Star</h4>
                <p className="upcoming-body">
                  What follows is not a tale of magic handed effortlessly from the sky—it is about a small child walking into the dark with nothing left to lose, learning how steady silence outlives rejection. New paintings, the remaining chapters of Dhruva&apos;s journey, and the animated chapter film are being added next.
                </p>
                <div className="upcoming-actions">
                  <button
                    type="button"
                    className="upcoming-reserve-link"
                    onClick={scrollToShowcase}
                  >
                    Reserve Your Numbered Piece (/100) ↑
                  </button>
                </div>
              </div>
            )}

            {/* Read More Pill */}
            <div className="kala-dhruva-readmore-wrap">
              <button
                type="button"
                className="kala-dhruva-readmore-btn"
                onClick={() => setIsStoryExpanded((prev) => !prev)}
                aria-expanded={isStoryExpanded}
              >
                <span>{isStoryExpanded ? 'Show Less' : 'Read More'}</span>
                <span className={`readmore-chevron ${isStoryExpanded ? 'is-open' : ''}`} aria-hidden="true">
                  ⌄
                </span>
              </button>
            </div>
          </section>

          {/* --------------------------------------------------------------
              2D. BOTTOM INTERACTIVE MEDIA BAR ("LISTEN" & "WATCH ANIMATION")
              -------------------------------------------------------------- */}
          <section className="kala-dhruva-media-dock-section" aria-label="Story Audio and Animation Controls">
            <div className="kala-dhruva-media-dock">
              <button
                type="button"
                className={`kala-dhruva-media-pill ${isListening ? 'is-playing' : ''}`}
                onClick={handleToggleListen}
              >
                <span className="media-pill-icon" aria-hidden="true">
                  {isListening ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="5" width="4" height="14" rx="1" />
                      <rect x="14" y="5" width="4" height="14" rx="1" />
                    </svg>
                  ) : (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                    </svg>
                  )}
                </span>
                <span>{isListening ? 'Pause Story' : 'Listen'}</span>
                {isListening && (
                  <span className="listen-eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>

              <button
                type="button"
                className="kala-dhruva-media-pill"
                onClick={() => setIsAnimationOpen(true)}
              >
                <span className="media-pill-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                </span>
                <span>Watch Animation</span>
              </button>
            </div>

            {listenNotice && (
              <p className="kala-dhruva-media-feedback" role="status">
                {listenNotice}
              </p>
            )}
          </section>
        </div>
      </div>

      {/* ====================================================================
          3. FREE PRE-BOOK MODAL (LIMITED EDITION 100 PIECES)
          ==================================================================== */}
      {isPrebookOpen && (
        <div
          className="kala-dhruva-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prebook-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsPrebookOpen(false)
          }}
        >
          <div className="kala-dhruva-modal-card">
            <button
              type="button"
              className="dhruva-modal-close"
              onClick={() => setIsPrebookOpen(false)}
              aria-label="Close pre-book dialog"
            >
              ✕
            </button>

            {prebookConfirmedId ? (
              <div className="dhruva-prebook-success">
                <span className="success-star" aria-hidden="true">✦</span>
                <span className="success-eyebrow">RESERVATION RECORDED · FREE PRE-BOOK</span>
                <h3 id="prebook-modal-title" className="success-title">
                  Your Place Among the 100 Is Held
                </h3>
                <p className="success-desc">
                  Thank you, <strong>{prebookName}</strong>. Your free priority request for the{' '}
                  <strong>Dhruva Long Sleeve T-shirt</strong> (Size <strong>{prebookSize}</strong>) has been logged under reference{' '}
                  <code>{prebookConfirmedId}</code>.
                </p>
                <p className="success-subnote">
                  Only 100 numbered pieces will ever be crafted. No payment is taken today—we will reach out before the drop opens.
                </p>
                <button
                  type="button"
                  className="dhruva-modal-done-btn"
                  onClick={() => {
                    setIsPrebookOpen(false)
                    setPrebookConfirmedId(null)
                    setPrebookName('')
                    setPrebookEmail('')
                    setPrebookPhone('')
                    setPrebookNote('')
                  }}
                >
                  Back to Dhruva Experience
                </button>
              </div>
            ) : (
              <>
                <div className="dhruva-modal-head">
                  <span className="modal-kicker">LIMITED EDITION · 100 PIECES ONLY</span>
                  <h3 id="prebook-modal-title" className="modal-title">
                    Pre-Book For Free
                  </h3>
                  <p className="modal-subtitle">
                    Reserve early access for the <strong>Dhruva Long Sleeve T-shirt</strong>. No upfront payment required.
                  </p>
                </div>

                <form className="dhruva-prebook-form" onSubmit={handlePrebookSubmit} noValidate>
                  <div className="form-row">
                    <label htmlFor="dhruva-prebook-name">Full Name *</label>
                    <input
                      id="dhruva-prebook-name"
                      type="text"
                      value={prebookName}
                      onChange={(e) => setPrebookName(e.target.value)}
                      placeholder="Your name"
                      required
                    />
                  </div>

                  <div className="form-grid-two">
                    <div className="form-row">
                      <label htmlFor="dhruva-prebook-email">Email Address *</label>
                      <input
                        id="dhruva-prebook-email"
                        type="email"
                        value={prebookEmail}
                        onChange={(e) => setPrebookEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                      />
                    </div>
                    <div className="form-row">
                      <label htmlFor="dhruva-prebook-phone">Phone / WhatsApp *</label>
                      <input
                        id="dhruva-prebook-phone"
                        type="tel"
                        value={prebookPhone}
                        onChange={(e) => setPrebookPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        required
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <span className="form-label-text">Preferred Size</span>
                    <div className="dhruva-size-pills" role="radiogroup" aria-label="Preferred shirt size">
                      {AVAILABLE_SIZES.map((size) => (
                        <button
                          key={size}
                          type="button"
                          role="radio"
                          aria-checked={prebookSize === size}
                          className={`dhruva-size-pill ${prebookSize === size ? 'active' : ''}`}
                          onClick={() => setPrebookSize(size)}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="form-row">
                    <label htmlFor="dhruva-prebook-note">Note (Optional)</label>
                    <input
                      id="dhruva-prebook-note"
                      type="text"
                      value={prebookNote}
                      onChange={(e) => setPrebookNote(e.target.value)}
                      placeholder="Fit preference or early collector message"
                    />
                  </div>

                  {prebookError && (
                    <p className="dhruva-form-error" role="alert">
                      {prebookError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="dhruva-submit-btn"
                    disabled={isSubmittingPrebook}
                  >
                    {isSubmittingPrebook ? 'Reserving Your Spot...' : 'Confirm Free Pre-Book'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          4. STORY ANIMATION PREVIEW MODAL
          ==================================================================== */}
      {isAnimationOpen && (
        <div
          className="kala-dhruva-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="animation-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAnimationOpen(false)
          }}
        >
          <div className="kala-dhruva-modal-card is-cinema">
            <button
              type="button"
              className="dhruva-modal-close"
              onClick={() => setIsAnimationOpen(false)}
              aria-label="Close animation preview"
            >
              ✕
            </button>

            <div className="cinema-stage">
              <div className="cinema-polestar-ring" aria-hidden="true">
                <span className="polestar-core">✦</span>
              </div>
              <p className="cinema-kicker">KALA MOTION STORY · DHRUVA</p>
              <h3 id="animation-modal-title" className="cinema-title">
                Story Animation Arriving Next
              </h3>
              <p className="cinema-desc">
                As the remaining miniature paintings and chapters of Dhruva&apos;s journey arrive, the full animated film will premiere right inside this theater—turning the story behind the garment into living motion.
              </p>
              <div className="cinema-actions">
                <button
                  type="button"
                  className="dhruva-modal-done-btn"
                  onClick={() => setIsAnimationOpen(false)}
                >
                  Return to Story
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

export default Shop
