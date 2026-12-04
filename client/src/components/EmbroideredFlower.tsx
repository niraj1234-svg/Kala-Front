import React, { useMemo } from 'react'

export interface EmbroideredFlowerProps {
  /**
   * Scroll progress from 0.0 (closed bud & initial thread) to 1.0 (fully bloomed embroidery).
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

/**
 * Luxury Indian Heritage Embroidered Lotus / Floral Motif.
 * Constructed from separate animated vector layers with satin-stitch outlines,
 * zardozi gold metallic thread, delicate vein textures, and layered petals.
 *
 * Linked continuously to scroll progress (both scroll DOWN to open and scroll UP to close).
 */
export const EmbroideredFlower: React.FC<EmbroideredFlowerProps> = ({
  progress,
  className = '',
  ariaLabel = 'Indian Heritage Embroidered Lotus Bloom Animation',
}) => {
  // Clamp progress between 0 and 1
  const p = Math.max(0, Math.min(1, progress))

  // Easing helper
  const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)
  const easeInOutQuad = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

  // Sub-stage progress breakdown (smooth overlapping intervals)
  const stage1 = easeOutCubic(Math.max(0, Math.min(1, (p - 0.0) / 0.3))) // Stem & initial thread
  const stage2 = easeInOutQuad(Math.max(0, Math.min(1, (p - 0.18) / 0.42))) // Outer petals opening
  const stage3 = easeInOutQuad(Math.max(0, Math.min(1, (p - 0.42) / 0.38))) // Inner petals & veins
  const stage4 = easeOutCubic(Math.max(0, Math.min(1, (p - 0.68) / 0.32))) // Golden centre & stamens

  // Dynamic transforms for outer petals (base pivot at 180, 240)
  const farLeftRot = -8 + (-62 - -8) * stage2
  const leftOuterRot = -4 + (-42 - -4) * stage2
  const rightOuterRot = 4 + (42 - 4) * stage2
  const farRightRot = 8 + (62 - 8) * stage2

  // Dynamic transforms for inner petals
  const innerLeftRot = -2 + (-24 - -2) * stage3
  const innerRightRot = 2 + (24 - 2) * stage3
  const centerScale = 0.85 + 0.22 * stage3

  // Stem stroke dashoffset (path length ~ 160)
  const stemOffset = 160 * (1 - stage1)

  // Stage description for UI accessibility
  const currentStageName = useMemo(() => {
    if (p < 0.22) return 'Stage 01: Foundation Stem & Satin Thread'
    if (p < 0.52) return 'Stage 02: Outer Petals Unfurling'
    if (p < 0.78) return 'Stage 03: Inner Needlework & Vein Detailing'
    return 'Stage 04: Gold Zardozi Pericarp in Full Bloom'
  }, [p])

  return (
    <div
      className={`kala-embroidered-flower-wrap ${className}`}
      role="img"
      aria-label={`${ariaLabel} — ${currentStageName} (${Math.round(p * 100)}% complete)`}
    >
      <svg
        viewBox="0 0 360 380"
        className="kala-embroidered-flower-svg"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          {/* Subtle thread texture drop-shadow */}
          <filter id="kala-stitch-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#103B35" floodOpacity="0.18" />
          </filter>

          {/* Luxury Metallic Antique Gold Gradient */}
          <linearGradient id="kala-gold-thread" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9C7E47" />
            <stop offset="35%" stopColor="#D8BE85" />
            <stop offset="70%" stopColor="#B99A62" />
            <stop offset="100%" stopColor="#E9D7A5" />
          </linearGradient>

          {/* Silk Petal Subtle Gradient (Warm Ivory to Heritage Wine blush) */}
          <linearGradient id="kala-petal-silk-outer" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#E6DCBF" />
            <stop offset="75%" stopColor="#F9F5EC" />
            <stop offset="100%" stopColor="#F2EBDD" />
          </linearGradient>

          <linearGradient id="kala-petal-silk-inner" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#D5C4A1" />
            <stop offset="60%" stopColor="#FAF7F0" />
            <stop offset="100%" stopColor="#4C2934" stopOpacity="0.25" />
          </linearGradient>

          <linearGradient id="kala-stem-gradient" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#103B35" />
            <stop offset="50%" stopColor="#173F52" />
            <stop offset="100%" stopColor="#B99A62" />
          </linearGradient>
        </defs>

        {/* ====================================================================
            STAGE 1: EMBROIDERED STEM & SEPAL FOUNDATION
            ==================================================================== */}
        <g id="flower-stem-group" filter="url(#kala-stitch-shadow)">
          {/* Main Stem with Satin-Stitch Appearance */}
          <path
            d="M 180 365 C 180 320 178 280 180 240"
            fill="none"
            stroke="url(#kala-stem-gradient)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="160"
            strokeDashoffset={stemOffset}
          />
          {/* Secondary Stem Accent Thread */}
          <path
            d="M 178 360 C 178 322 176 285 178 245"
            fill="none"
            stroke="url(#kala-gold-thread)"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray="4 2"
            strokeDashoffset={stemOffset}
            opacity={stage1}
          />

          {/* Flanking Calyx / Sepal Leaves */}
          <g
            style={{
              transform: `scale(${stage1})`,
              transformOrigin: '180px 242px',
              transition: 'transform 0.1s linear',
            }}
          >
            {/* Left Calyx Leaf */}
            <path
              d="M 180 242 C 160 250 145 268 135 285 C 150 282 170 268 180 242 Z"
              fill="#103B35"
              opacity="0.85"
            />
            <path
              d="M 180 242 C 160 250 145 268 135 285 C 150 282 170 268 180 242 Z"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="3 1.5"
            />

            {/* Right Calyx Leaf */}
            <path
              d="M 180 242 C 200 250 215 268 225 285 C 210 282 190 268 180 242 Z"
              fill="#103B35"
              opacity="0.85"
            />
            <path
              d="M 180 242 C 200 250 215 268 225 285 C 210 282 190 268 180 242 Z"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="3 1.5"
            />
          </g>
        </g>

        {/* ====================================================================
            STAGE 2: OUTER PETALS (ROTATING OUTWARD FROM BASE)
            ==================================================================== */}
        <g id="flower-outer-petals-group" filter="url(#kala-stitch-shadow)">
          {/* Far Left Petal */}
          <g
            style={{
              transform: `rotate(${farLeftRot}deg) scale(${0.7 + 0.3 * stage2})`,
              transformOrigin: '180px 240px',
              opacity: stage1 > 0.4 ? 1 : stage1 * 2,
            }}
          >
            <path
              d="M 180 240 C 155 210 120 185 110 140 C 135 155 165 195 180 240 Z"
              fill="url(#kala-petal-silk-outer)"
              stroke="#B99A62"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            {/* Satin stitch dashed border */}
            <path
              d="M 180 240 C 155 210 120 185 110 140 C 135 155 165 195 180 240 Z"
              fill="none"
              stroke="#103B35"
              strokeWidth="0.8"
              strokeDasharray="3 2"
            />
          </g>

          {/* Far Right Petal */}
          <g
            style={{
              transform: `rotate(${farRightRot}deg) scale(${0.7 + 0.3 * stage2})`,
              transformOrigin: '180px 240px',
              opacity: stage1 > 0.4 ? 1 : stage1 * 2,
            }}
          >
            <path
              d="M 180 240 C 205 210 240 185 250 140 C 225 155 195 195 180 240 Z"
              fill="url(#kala-petal-silk-outer)"
              stroke="#B99A62"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M 180 240 C 205 210 240 185 250 140 C 225 155 195 195 180 240 Z"
              fill="none"
              stroke="#103B35"
              strokeWidth="0.8"
              strokeDasharray="3 2"
            />
          </g>

          {/* Left Mid-Outer Petal */}
          <g
            style={{
              transform: `rotate(${leftOuterRot}deg) scale(${0.8 + 0.2 * stage2})`,
              transformOrigin: '180px 240px',
              opacity: stage1 > 0.2 ? 1 : stage1 * 3,
            }}
          >
            <path
              d="M 180 240 C 160 190 135 150 140 100 C 160 135 175 185 180 240 Z"
              fill="url(#kala-petal-silk-outer)"
              stroke="#103B35"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            {/* Internal embroidered rib */}
            <path
              d="M 180 240 C 168 195 155 160 140 100"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="4 2"
            />
          </g>

          {/* Right Mid-Outer Petal */}
          <g
            style={{
              transform: `rotate(${rightOuterRot}deg) scale(${0.8 + 0.2 * stage2})`,
              transformOrigin: '180px 240px',
              opacity: stage1 > 0.2 ? 1 : stage1 * 3,
            }}
          >
            <path
              d="M 180 240 C 200 190 225 150 220 100 C 200 135 185 185 180 240 Z"
              fill="url(#kala-petal-silk-outer)"
              stroke="#103B35"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M 180 240 C 192 195 205 160 220 100"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="4 2"
            />
          </g>
        </g>

        {/* ====================================================================
            STAGE 3: INNER PETALS & EMBROIDERED VEIN STITCHING
            ==================================================================== */}
        <g id="flower-inner-petals-group" filter="url(#kala-stitch-shadow)">
          {/* Central Back Petal (Majestic upright petal) */}
          <g
            style={{
              transform: `scaleY(${centerScale}) scaleX(${0.88 + 0.12 * stage3})`,
              transformOrigin: '180px 240px',
            }}
          >
            <path
              d="M 180 240 C 162 180 160 120 180 65 C 200 120 198 180 180 240 Z"
              fill="url(#kala-petal-silk-inner)"
              stroke="#B99A62"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            {/* Satin edge outline */}
            <path
              d="M 180 240 C 162 180 160 120 180 65 C 200 120 198 180 180 240 Z"
              fill="none"
              stroke="#D94700"
              strokeWidth="0.8"
              strokeDasharray="3 1.5"
              opacity="0.85"
            />
            {/* Center Quill Thread */}
            <path
              d="M 180 240 L 180 72"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.5"
              strokeDasharray="5 2.5"
            />
            {/* Radiating Vein Needling */}
            <path
              d="M 180 200 Q 170 175 165 145 M 180 200 Q 190 175 195 145"
              fill="none"
              stroke="#B99A62"
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity={stage3}
            />
            <path
              d="M 180 160 Q 172 135 168 110 M 180 160 Q 188 135 192 110"
              fill="none"
              stroke="#B99A62"
              strokeWidth="1"
              strokeDasharray="2 2"
              opacity={stage3}
            />
          </g>

          {/* Inner Left Petal */}
          <g
            style={{
              transform: `rotate(${innerLeftRot}deg) scale(${0.85 + 0.15 * stage3})`,
              transformOrigin: '180px 240px',
              opacity: stage2 > 0.3 ? 1 : stage2 * 3,
            }}
          >
            <path
              d="M 180 240 C 168 180 152 135 162 85 C 178 125 180 180 180 240 Z"
              fill="url(#kala-petal-silk-inner)"
              stroke="#103B35"
              strokeWidth="1.6"
            />
            <path
              d="M 180 240 C 174 185 162 140 162 85"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="3 1.5"
            />
          </g>

          {/* Inner Right Petal */}
          <g
            style={{
              transform: `rotate(${innerRightRot}deg) scale(${0.85 + 0.15 * stage3})`,
              transformOrigin: '180px 240px',
              opacity: stage2 > 0.3 ? 1 : stage2 * 3,
            }}
          >
            <path
              d="M 180 240 C 192 180 208 135 198 85 C 182 125 180 180 180 240 Z"
              fill="url(#kala-petal-silk-inner)"
              stroke="#103B35"
              strokeWidth="1.6"
            />
            <path
              d="M 180 240 C 186 185 198 140 198 85"
              fill="none"
              stroke="url(#kala-gold-thread)"
              strokeWidth="1.2"
              strokeDasharray="3 1.5"
            />
          </g>
        </g>

        {/* ====================================================================
            STAGE 4: FLOWER CENTRE (GOLD SEED POD & EMBROIDERED STAMENS)
            ==================================================================== */}
        <g
          id="flower-centre-group"
          style={{
            transform: `scale(${stage4})`,
            transformOrigin: '180px 215px',
            opacity: stage4,
            transition: 'opacity 0.15s ease',
          }}
          filter="url(#kala-stitch-shadow)"
        >
          {/* Radiating Gold Stamen Filaments */}
          <g stroke="url(#kala-gold-thread)" strokeWidth="1.3" strokeLinecap="round">
            <line x1="180" y1="215" x2="162" y2="182" />
            <line x1="180" y1="215" x2="171" y2="176" />
            <line x1="180" y1="215" x2="180" y2="172" />
            <line x1="180" y1="215" x2="189" y2="176" />
            <line x1="180" y1="215" x2="198" y2="182" />
          </g>

          {/* Golden Stamen Tips / French Knots */}
          <circle cx="162" cy="182" r="2.5" fill="#B99A62" stroke="#103B35" strokeWidth="0.8" />
          <circle cx="171" cy="176" r="2.5" fill="#B99A62" stroke="#103B35" strokeWidth="0.8" />
          <circle cx="180" cy="172" r="3" fill="#D94700" stroke="#B99A62" strokeWidth="0.9" />
          <circle cx="189" cy="176" r="2.5" fill="#B99A62" stroke="#103B35" strokeWidth="0.8" />
          <circle cx="198" cy="182" r="2.5" fill="#B99A62" stroke="#103B35" strokeWidth="0.8" />

          {/* Lotus Pericarp / Center Receptacle Pod */}
          <ellipse
            cx="180"
            cy="216"
            rx="18"
            ry="11"
            fill="#B99A62"
            stroke="#103B35"
            strokeWidth="1.8"
          />
          <ellipse
            cx="180"
            cy="216"
            rx="14"
            ry="8"
            fill="#F2EBDD"
            stroke="#B99A62"
            strokeWidth="1"
            strokeDasharray="2 1.5"
          />

          {/* Small Seed Embellishments / Zardozi Beads */}
          <circle cx="174" cy="214" r="1.5" fill="#103B35" />
          <circle cx="180" cy="213" r="1.8" fill="#D94700" />
          <circle cx="186" cy="214" r="1.5" fill="#103B35" />
          <circle cx="177" cy="218" r="1.5" fill="#103B35" />
          <circle cx="183" cy="218" r="1.5" fill="#103B35" />

          {/* Central Gold Starburst Accent */}
          <path
            d="M 180 208 L 180 224 M 172 216 L 188 216"
            stroke="url(#kala-gold-thread)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  )
}
