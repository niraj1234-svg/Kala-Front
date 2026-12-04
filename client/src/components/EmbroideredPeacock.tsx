import React, { useMemo } from 'react'

export interface EmbroideredPeacockProps {
  /**
   * Scroll progress from 0.0 (closed feathers & outline) to 1.0 (majestic fan unfolded).
   */
  progress: number
  /**
   * Optional custom CSS class name.
   */
  className?: string
  /**
   * Optional accessible label.
   */
  ariaLabel?: string
}

interface FeatherConfig {
  id: number
  closedAngle: number
  openAngle: number
  length: number
  staggerDelay: number
}

const FEATHERS: FeatherConfig[] = [
  { id: -4, closedAngle: -6.0, openAngle: -65.0, length: 122, staggerDelay: 0.12 },
  { id: -3, closedAngle: -4.5, openAngle: -49.0, length: 134, staggerDelay: 0.08 },
  { id: -2, closedAngle: -3.0, openAngle: -33.0, length: 144, staggerDelay: 0.04 },
  { id: -1, closedAngle: -1.5, openAngle: -17.0, length: 152, staggerDelay: 0.01 },
  { id: 0, closedAngle: 0.0, openAngle: 0.0, length: 156, staggerDelay: 0.0 },
  { id: 1, closedAngle: 1.5, openAngle: 17.0, length: 152, staggerDelay: 0.01 },
  { id: 2, closedAngle: 3.0, openAngle: 33.0, length: 144, staggerDelay: 0.04 },
  { id: 3, closedAngle: 4.5, openAngle: 49.0, length: 134, staggerDelay: 0.08 },
  { id: 4, closedAngle: 6.0, openAngle: 65.0, length: 122, staggerDelay: 0.12 },
]

/**
 * Luxury Indian Heritage Embroidered Peacock Motif.
 * Designed with separate vector layers:
 * 1. Body & Crest drawing (Peacock Blue & Gold zardozi)
 * 2. Quill shafts & barb branching
 * 3. Multi-ringed Peacock Ocelli (Feather Eyes)
 * 4. Graceful symmetrical fan unfolding linked continuously to scroll
 * 5. Final gold-thread highlights
 */
export const EmbroideredPeacock: React.FC<EmbroideredPeacockProps> = ({
  progress,
  className = '',
  ariaLabel = 'Indian Heritage Embroidered Peacock Feather Fan Animation',
}) => {
  const p = Math.max(0, Math.min(1, progress))

  // Easing helpers
  const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)
  const easeInOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

  // Stage progress calculations
  const stage1 = easeOutCubic(Math.max(0, Math.min(1, (p - 0.0) / 0.28))) // Body outline & neck
  const stage2 = easeInOutQuad(Math.max(0, Math.min(1, (p - 0.18) / 0.38))) // Quill shafts & barbs
  const stage3 = easeInOutQuad(Math.max(0, Math.min(1, (p - 0.42) / 0.36))) // Feather eyes (ocelli)
  const stage4 = easeInOutQuad(Math.max(0, Math.min(1, (p - 0.52) / 0.42))) // Fan opening rotation
  const stage5 = easeOutCubic(Math.max(0, Math.min(1, (p - 0.78) / 0.22))) // Gold stitch highlights

  // Body path stroke dashoffset (length ~ 220)
  const bodyOffset = 220 * (1 - stage1)

  // Stage description for UI accessibility
  const currentStageName = useMemo(() => {
    if (p < 0.22) return 'Stage 01: Regal Neck & Embroidered Crest'
    if (p < 0.48) return 'Stage 02: Radiating Quill Shafts & Barbs'
    if (p < 0.72) return 'Stage 03: Emerald & Gold Ocelli Eyes'
    if (p < 0.92) return 'Stage 04: Graceful Tail Fan Unfolding'
    return 'Stage 05: Poised Heritage Couture Embroidery'
  }, [p])

  return (
    <div
      className={`kala-embroidered-peacock-wrap ${className}`}
      role="img"
      aria-label={`${ariaLabel} — ${currentStageName} (${Math.round(p * 100)}% complete)`}
    >
      <svg
        viewBox="0 0 420 400"
        className="kala-embroidered-peacock-svg"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          {/* Thread depth shadow */}
          <filter id="peacock-stitch-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#173F52" floodOpacity="0.22" />
          </filter>

          {/* Luxury Metallic Gold Thread */}
          <linearGradient id="peacock-gold-thread" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8C6E38" />
            <stop offset="40%" stopColor="#DFBF7E" />
            <stop offset="70%" stopColor="#B99A62" />
            <stop offset="100%" stopColor="#F4E5B8" />
          </linearGradient>

          {/* Deep Royal Peacock Blue to Emerald Gradient */}
          <linearGradient id="peacock-body-silk" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#173F52" />
            <stop offset="60%" stopColor="#103B35" />
            <stop offset="100%" stopColor="#0B2622" />
          </linearGradient>

          {/* Feather Eye Jewel Gradient */}
          <radialGradient id="peacock-eye-iris" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#D94700" />
            <stop offset="45%" stopColor="#173F52" />
            <stop offset="85%" stopColor="#103B35" />
            <stop offset="100%" stopColor="#B99A62" />
          </radialGradient>
        </defs>

        {/* ====================================================================
            STAGE 4 & 2 & 3: TAIL FEATHERS FAN (BACKGROUND LAYER)
            ==================================================================== */}
        <g id="peacock-fan-layer" filter="url(#peacock-stitch-shadow)">
          {FEATHERS.map((f) => {
            // Compute interpolated angle with individual stagger
            const individualStage4 = Math.max(
              0,
              Math.min(1, (stage4 - f.staggerDelay) / (1 - f.staggerDelay || 1))
            )
            const currentAngle = f.closedAngle + (f.openAngle - f.closedAngle) * individualStage4
            const quillLength = f.length * stage2
            const eyeY = 260 - f.length

            return (
              <g
                key={f.id}
                style={{
                  transform: `rotate(${currentAngle}deg)`,
                  transformOrigin: '210px 260px',
                  transition: 'transform 0.08s linear',
                }}
              >
                {/* 1. Quill Shaft Line */}
                <line
                  x1="210"
                  y1="260"
                  x2="210"
                  y2={260 - quillLength}
                  stroke="url(#peacock-gold-thread)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />

                {/* 2. Embroidered Lateral Barbs (Needlework Veins) */}
                {stage2 > 0.3 && (
                  <g
                    stroke="#103B35"
                    strokeWidth="1"
                    strokeLinecap="round"
                    strokeDasharray="2 1.5"
                    opacity={Math.min(1, (stage2 - 0.3) * 2)}
                  >
                    {/* Left & Right Vein Pairs Along Upper Shaft */}
                    <line x1="210" y1={260 - f.length * 0.45} x2="200" y2={260 - f.length * 0.52} />
                    <line x1="210" y1={260 - f.length * 0.45} x2="220" y2={260 - f.length * 0.52} />

                    <line x1="210" y1={260 - f.length * 0.6} x2="198" y2={260 - f.length * 0.68} />
                    <line x1="210" y1={260 - f.length * 0.6} x2="222" y2={260 - f.length * 0.68} />

                    <line x1="210" y1={260 - f.length * 0.75} x2="197" y2={260 - f.length * 0.83} />
                    <line x1="210" y1={260 - f.length * 0.75} x2="223" y2={260 - f.length * 0.83} />
                  </g>
                )}

                {/* 3. Distinctive Feather Eye (Ocellus) */}
                <g
                  style={{
                    transform: `scale(${stage3})`,
                    transformOrigin: `210px ${eyeY}px`,
                    opacity: stage3,
                  }}
                >
                  {/* Outer Teardrop Feather Blade Frame */}
                  <path
                    d={`M 210 ${eyeY - 14} C 196 ${eyeY - 6} 196 ${eyeY + 10} 210 ${eyeY + 16} C 224 ${eyeY + 10} 224 ${eyeY - 6} 210 ${eyeY - 14} Z`}
                    fill="#F2EBDD"
                    stroke="#173F52"
                    strokeWidth="1.2"
                  />
                  {/* Outer Gold Satin-Stitch Ring */}
                  <ellipse
                    cx="210"
                    cy={eyeY + 1}
                    rx="11"
                    ry="13"
                    fill="none"
                    stroke="url(#peacock-gold-thread)"
                    strokeWidth="1.8"
                    strokeDasharray="3 1.5"
                  />
                  {/* Ochre / Heritage Wine Middle Accent Ring */}
                  <ellipse
                    cx="210"
                    cy={eyeY + 2}
                    rx="8"
                    ry="9.5"
                    fill="none"
                    stroke="#D94700"
                    strokeWidth="1.2"
                  />
                  {/* Deep Blue / Emerald Core Eye */}
                  <ellipse
                    cx="210"
                    cy={eyeY + 3}
                    rx="5.5"
                    ry="6.5"
                    fill="url(#peacock-eye-iris)"
                    stroke="#173F52"
                    strokeWidth="0.8"
                  />
                  {/* Central Gold Shimmer Dot */}
                  <circle cx="210" cy={eyeY + 2.5} r="1.5" fill="#F4E5B8" />
                </g>
              </g>
            )
          })}
        </g>

        {/* ====================================================================
            STAGE 1: PEACOCK BODY, S-CURVED NECK & REGAL CREST
            ==================================================================== */}
        <g id="peacock-body-layer" filter="url(#peacock-stitch-shadow)">
          {/* Perched Body Base Platform Silhouette */}
          <path
            d="M 185 272 C 195 264 225 264 235 272 C 228 284 192 284 185 272 Z"
            fill="#103B35"
            stroke="url(#peacock-gold-thread)"
            strokeWidth="1.6"
            strokeDasharray="3 1.5"
            opacity={stage1}
          />

          {/* Peacock Torso & Breast Silhouette */}
          <path
            d="M 210 262 C 192 250 188 220 200 195 C 205 185 204 175 198 160 C 194 150 196 140 205 135 C 214 130 220 138 218 148 C 215 162 216 172 222 185 C 230 205 232 235 210 262 Z"
            fill="url(#peacock-body-silk)"
            stroke="#173F52"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeDasharray="220"
            strokeDashoffset={bodyOffset}
          />

          {/* Embroidered Gold Breast Plumage Chevrons */}
          <g
            stroke="url(#peacock-gold-thread)"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
            opacity={stage1 > 0.4 ? (stage1 - 0.4) * 1.6 : 0}
          >
            <path d="M 205 205 Q 212 210 219 205" />
            <path d="M 204 218 Q 212 224 220 218" />
            <path d="M 203 231 Q 211 238 221 231" />
            <path d="M 205 244 Q 211 250 219 244" />
          </g>

          {/* Peacock Head & Eye Detail */}
          <g opacity={stage1}>
            {/* Beak */}
            <path d="M 196 137 L 186 140 L 197 142 Z" fill="#B99A62" stroke="#8C6E38" strokeWidth="0.6" />
            {/* White/Ivory Eye Surround */}
            <ellipse cx="203" cy="138" rx="2.5" ry="1.8" fill="#F2EBDD" />
            {/* Dark Eye Pupil */}
            <circle cx="203" cy="138" r="1.1" fill="#103B35" />
          </g>

          {/* Regal 3-Plume Aigrette Crest (Crown) */}
          <g
            id="peacock-crest"
            style={{
              transform: `scale(${stage1})`,
              transformOrigin: '208px 132px',
            }}
          >
            {/* Plume Stems */}
            <line x1="207" y1="133" x2="198" y2="114" stroke="url(#peacock-gold-thread)" strokeWidth="1.2" />
            <line x1="208" y1="133" x2="208" y2="110" stroke="url(#peacock-gold-thread)" strokeWidth="1.2" />
            <line x1="209" y1="133" x2="218" y2="114" stroke="url(#peacock-gold-thread)" strokeWidth="1.2" />

            {/* Crest Plume Fan Tips / Emerald Jewels */}
            <circle cx="198" cy="114" r="2.8" fill="#103B35" stroke="#B99A62" strokeWidth="0.9" />
            <circle cx="208" cy="110" r="3.2" fill="#173F52" stroke="#B99A62" strokeWidth="0.9" />
            <circle cx="218" cy="114" r="2.8" fill="#103B35" stroke="#B99A62" strokeWidth="0.9" />
          </g>

          {/* ====================================================================
              STAGE 5: FINAL ZARDOZI HIGHLIGHTS & STARBURST NEEDLEWORK
              ==================================================================== */}
          <g
            id="peacock-final-highlights"
            style={{
              opacity: stage5,
              transform: `scale(${0.9 + 0.1 * stage5})`,
              transformOrigin: '210px 200px',
            }}
          >
            {/* Ornamental Starburst Accent Stitches */}
            <g stroke="url(#peacock-gold-thread)" strokeWidth="1.2" strokeLinecap="round">
              <line x1="172" y1="170" x2="178" y2="170" />
              <line x1="175" y1="167" x2="175" y2="173" />

              <line x1="242" y1="170" x2="248" y2="170" />
              <line x1="245" y1="167" x2="245" y2="173" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  )
}
