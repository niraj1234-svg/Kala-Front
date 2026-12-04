import React, { useState } from 'react'
import { Link } from 'react-router-dom'

interface HeroSlide {
  id: number
  titleLeading: string
  titleAccent: string
  subtitle: string
  primaryCtaLabel: string
  primaryCtaTo: string
  secondaryCtaLabel?: string
  secondaryCtaTo?: string
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 0,
    titleLeading: 'Where Indian\nHeritage Meets',
    titleAccent: 'Modern Style.',
    subtitle: 'Art, culture and stories of India, reimagined through contemporary apparel.',
    primaryCtaLabel: 'Shop Now',
    primaryCtaTo: '/shop',
  },
  {
    id: 1,
    titleLeading: 'Dhruva Archive:\nStrictly Limited to',
    titleAccent: '100 Pieces.',
    subtitle: 'One numbered story-driven garment crafted once—never restocked once claimed.',
    primaryCtaLabel: 'Pre-Book For Free',
    primaryCtaTo: '/shop',
    secondaryCtaLabel: 'Read His Story',
    secondaryCtaTo: '/shop#dhruva-story-section',
  },
  {
    id: 2,
    titleLeading: 'Custom & Bespoke\nTailored Around',
    titleAccent: 'Your Vision.',
    subtitle: 'Elevated team merch, collegiate kits, and private one-on-one atelier commissions.',
    primaryCtaLabel: 'Start Custom Project',
    primaryCtaTo: '/custom-apparel',
    secondaryCtaLabel: 'Private Bespoke',
    secondaryCtaTo: '/bespoke',
  },
]

export const HeroShowcase: React.FC = () => {
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0)
  const activeSlide = HERO_SLIDES[activeSlideIndex] || HERO_SLIDES[0]

  return (
    <section className="kala-emerald-hero" aria-label="KALA Royal Indian Streetwear Hero">
      {/* Background Editorial Photography + Gradient Blend Veil */}
      <div className="kala-emerald-hero-media" aria-hidden="true">
        <img
          src="/home/heritage-hero-banner.jpg"
          alt="Model wearing KALA peacock and lotus back-print black oversized tee under a sandstone palace arch"
          className="kala-emerald-hero-bg-img"
          loading="eager"
          decoding="async"
        />
        <div className="kala-emerald-hero-scrim" />
      </div>

      {/* Foreground Editorial Typography & CTA Lockup */}
      <div className="kala-home-container kala-emerald-hero-inner">
        <div className="kala-emerald-hero-copy">
          <div className="kala-emerald-eyebrow-row">
            <span className="kala-emerald-eyebrow">K A L A</span>
            <span className="kala-emerald-eyebrow-diamond" aria-hidden="true">◆</span>
            <span className="kala-emerald-eyebrow-rule" aria-hidden="true" />
          </div>

          <h1 className="kala-emerald-hero-title">
            {activeSlide.titleLeading.split('\n').map((line, i) => (
              <React.Fragment key={i}>
                {line}
                <br />
              </React.Fragment>
            ))}
            <em className="kala-emerald-title-accent">{activeSlide.titleAccent}</em>
          </h1>

          <p className="kala-emerald-hero-subtitle">{activeSlide.subtitle}</p>

          <div className="kala-emerald-hero-actions">
            <Link to={activeSlide.primaryCtaTo} className="kala-hero-gold-btn">
              <span>{activeSlide.primaryCtaLabel}</span>
              <span className="kala-btn-arrow" aria-hidden="true">→</span>
            </Link>

            {activeSlide.secondaryCtaLabel && activeSlide.secondaryCtaTo && (
              <Link to={activeSlide.secondaryCtaTo} className="kala-hero-emerald-outline-btn">
                <span>{activeSlide.secondaryCtaLabel}</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Slide Indicator Dots */}
      <div className="kala-emerald-hero-dots" role="tablist" aria-label="Featured hero stories">
        {HERO_SLIDES.map((slide, idx) => (
          <button
            key={slide.id}
            type="button"
            role="tab"
            aria-selected={activeSlideIndex === idx}
            aria-label={`Hero view ${idx + 1}: ${slide.titleAccent}`}
            className={`hero-dot ${activeSlideIndex === idx ? 'active' : ''}`}
            onClick={() => setActiveSlideIndex(idx)}
          />
        ))}
      </div>
    </section>
  )
}

export default HeroShowcase
