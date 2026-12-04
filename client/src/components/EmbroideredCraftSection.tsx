import React, { useState } from 'react'
import { useScrollProgress } from '../hooks/useScrollProgress'
import { EmbroideredFlower } from './EmbroideredFlower'
import { EmbroideredPeacock } from './EmbroideredPeacock'
import '../styles/EmbroideredArt.css'

export const EmbroideredCraftSection: React.FC = () => {
  // Manual scrubber control for interactive demonstration / audit
  const [manualScrubActive, setManualScrubActive] = useState<boolean>(false)
  const [manualScrubValue, setManualScrubValue] = useState<number>(0.65)

  // Link scroll progress to this section
  const [sectionRef, scrollProgress] = useScrollProgress<HTMLElement>({
    startRatio: 0.88,
    endRatio: 0.2,
    useElementTravel: true,
    manualProgress: manualScrubActive ? manualScrubValue : null,
  })

  const effectiveProgress = manualScrubActive ? manualScrubValue : scrollProgress
  const percentComplete = Math.round(effectiveProgress * 100)

  // Stage badges
  const flowerStageText =
    effectiveProgress < 0.22
      ? '01: Stem & Thread'
      : effectiveProgress < 0.52
      ? '02: Outer Petals'
      : effectiveProgress < 0.78
      ? '03: Inner Needlework'
      : '04: Gold Pericarp'

  const peacockStageText =
    effectiveProgress < 0.22
      ? '01: Neck & Crest'
      : effectiveProgress < 0.48
      ? '02: Quill Shafts'
      : effectiveProgress < 0.72
      ? '03: Ocelli Eyes'
      : '04: Majestic Fan'

  return (
    <section
      ref={sectionRef}
      className="kala-embroidered-craft-section"
      id="heritage-embroidery"
      aria-labelledby="embroidery-section-title"
    >
      <div className="kala-craft-section-container">
        {/* Editorial Section Header */}
        <div className="kala-section-header">
          <span className="kala-section-eyebrow">INDIAN HERITAGE NEEDLEWORK IN MOTION</span>
          <h2 id="embroidery-section-title" className="kala-section-title">
            DISCIPLINE, THREAD &amp; LIVING MOTIFS
          </h2>
          <div className="kala-craft-divider">
            <span className="kala-craft-divider-line" />
            <span className="kala-craft-divider-diamond" aria-hidden="true">&#9670;</span>
            <span className="kala-craft-divider-line" />
          </div>
          <p className="kala-section-desc">
            Centuries of Indian zardozi and satin-stitch craftsmanship brought to life through scroll-linked motion.
            Scroll down to watch each heritage motif unfurl; scroll up to fold it in reverse.
          </p>
        </div>

        {/* Interactive Scroll & Needlework Status Strip */}
        <div className="kala-embroidery-status-strip">
          <div className="kala-status-indicator">
            <span className="kala-status-icon" aria-hidden="true">&#8597;</span>
            <span className="kala-status-text">
              {manualScrubActive ? 'MANUAL INSPECTION ACTIVE' : 'SCROLL-LINKED NEEDLEWORK'}
            </span>
          </div>

          <div className="kala-status-progress-box">
            <span className="kala-status-label">NEEDLEWORK PROGRESS</span>
            <div className="kala-status-progress-track">
              <div
                className="kala-status-progress-fill"
                style={{ width: `${percentComplete}%` }}
              />
            </div>
            <span className="kala-status-percent">{percentComplete}%</span>
          </div>

          <div className="kala-status-controls">
            <button
              type="button"
              className={`kala-scrub-toggle-btn ${manualScrubActive ? 'active' : ''}`}
              onClick={() => setManualScrubActive(!manualScrubActive)}
              aria-pressed={manualScrubActive}
              title="Toggle interactive slider to inspect each stitch stage"
            >
              {manualScrubActive ? 'RESUME SCROLL CONTROL' : 'INSPECT STAGES'}
            </button>
            {manualScrubActive && (
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={manualScrubValue}
                onChange={(e) => setManualScrubValue(parseFloat(e.target.value))}
                className="kala-scrub-slider"
                aria-label="Inspect embroidery progress"
              />
            )}
          </div>
        </div>

        {/* Dual Motif Editorial Cards (Lotus + Peacock) */}
        <div className="kala-embroidery-cards-grid">
          {/* Card 1: The Sacred Lotus */}
          <article className="kala-embroidery-card kala-card-luxury">
            <div className="kala-card-badge-row">
              <span className="kala-badge-gold">HERITAGE LOTUS BLOOM</span>
              <span className="kala-stage-pill">{flowerStageText}</span>
            </div>

            <div className="kala-motif-stage-canvas">
              <EmbroideredFlower progress={effectiveProgress} />
            </div>

            <div className="kala-motif-card-info">
              <h3 className="kala-motif-card-title">THE SACRED LOTUS</h3>
              <p className="kala-motif-card-subtitle">Sahasrara &amp; Rani Ki Vav Stepwell Heritage</p>
              <p className="kala-motif-card-desc">
                Constructed from independent animated vector stitch layers. The foundation stem draws in first,
                followed by opening outer petals, delicate inner vein needling, and a golden zardozi seed pericarp.
              </p>
              <div className="kala-motif-specs-row">
                <span className="kala-motif-spec">&#9670; 4 Layered Stages</span>
                <span className="kala-motif-spec">&#9670; Satin Stitch &amp; Veins</span>
                <span className="kala-motif-spec">&#9670; Metallic Zardozi</span>
              </div>
            </div>
          </article>

          {/* Card 2: The Royal Peacock */}
          <article className="kala-embroidery-card kala-card-luxury">
            <div className="kala-card-badge-row">
              <span className="kala-badge-royal">ROYAL MAYURA FAN</span>
              <span className="kala-stage-pill">{peacockStageText}</span>
            </div>

            <div className="kala-motif-stage-canvas">
              <EmbroideredPeacock progress={effectiveProgress} />
            </div>

            <div className="kala-motif-card-info">
              <h3 className="kala-motif-card-title">THE ROYAL MAYURA</h3>
              <p className="kala-motif-card-subtitle">Peacock Blue, Emerald &amp; Gold Zardozi</p>
              <p className="kala-motif-card-desc">
                An aristocratic Indian couture embroidery motif. The curved neck and aigrette crown are traced with fine
                line motion, while 9 symmetrical tail quills unfold into a majestic fan revealing multi-ringed ocelli eyes.
              </p>
              <div className="kala-motif-specs-row">
                <span className="kala-motif-spec">&#9670; 9 Radiating Feathers</span>
                <span className="kala-motif-spec">&#9670; Staggered Fan Motion</span>
                <span className="kala-motif-spec">&#9670; Jewel-Toned Ocelli</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
