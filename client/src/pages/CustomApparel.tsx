import React, { useEffect, useRef } from 'react'
import BulkApparelBuilder from '../components/BulkApparelBuilder/BulkApparelBuilder'
import '../styles/CustomApparel.css'

export const CustomApparel: React.FC = () => {
  const builderSectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.title = 'KALA Custom | Interactive Custom Apparel Studio'
  }, [])

  const scrollToBuilder = () => {
    const target = builderSectionRef.current || document.getElementById('custom-builder-section')
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <main className="kala-custom-apparel-hub" id="main-content">
      {/* ====================================================================
          SECTION A: MINIMAL HERO (Tagline + Button + Atelier Hero Visual)
          ==================================================================== */}
      <section className="kala-custom-hero-section kala-custom-hero-simple" aria-labelledby="custom-hero-title">
        <div className="kala-custom-arch-backdrop" aria-hidden="true" />
        <div className="kala-custom-container">
          <div className="kala-custom-simple-hero-grid">
            <div className="kala-custom-simple-hero-inner">
              <h1 id="custom-hero-title" className="kala-custom-simple-tagline">
                Custom Apparel Crafted Around Your Vision.
              </h1>

              <a
                href="#custom-builder-section"
                onClick={(e) => {
                  e.preventDefault()
                  scrollToBuilder()
                }}
                className="kala-btn-royal kala-custom-simple-btn"
                id="start-project-hero-btn"
              >
                <span>START YOUR CUSTOM PROJECT</span>
                <span className="btn-arrow" aria-hidden="true">→</span>
              </a>
            </div>

            <div className="kala-custom-simple-visual-col">
              <div className="kala-custom-simple-arch-frame">
                <img
                  src="/custom-apparel/custom-hero-studio.jpg"
                  alt="KALA Custom Apparel studio table featuring custom black and ivory tees, deep emerald polo, black fleece hoodie, gold and emerald threads, and fabric swatches"
                  className="kala-custom-simple-hero-img"
                  loading="eager"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION B: INTERACTIVE CUSTOM APPAREL STUDIO (Bulk & Personal Builder)
          ==================================================================== */}
      <section
        className="kala-custom-section"
        id="custom-builder-section"
        ref={builderSectionRef}
        aria-label="Interactive Custom Apparel Studio"
      >
        <div className="kala-custom-container">
          <BulkApparelBuilder />
        </div>
      </section>
    </main>
  )
}

export default CustomApparel
