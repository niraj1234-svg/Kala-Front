import React from 'react'

export interface EmbroideredVineProps {
  /**
   * Scroll progress 0.0 to 1.0.
   */
  progress: number
  /**
   * Layout orientation: 'horizontal' (default for dividers/headers) or 'vertical' (for cards/sidebars).
   */
  orientation?: 'horizontal' | 'vertical'
  /**
   * Optional custom CSS class.
   */
  className?: string
  /**
   * Accessible description.
   */
  ariaLabel?: string
}

/**
 * Luxury Indian Embroidered Floral Vine.
 * Draws along an S-curved path, reveals leaves sequentially, unfurls delicate buds,
 * and blossoms into miniature embroidered rosettes.
 * Fully scroll-linked in both directions.
 */
export const EmbroideredVine: React.FC<EmbroideredVineProps> = ({
  progress,
  orientation = 'horizontal',
  className = '',
  ariaLabel = 'Indian Heritage Embroidered Vine Animation',
}) => {
  const p = Math.max(0, Math.min(1, progress))

  // Easing helpers
  const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)

  // Sub-stages
  const stemStage = easeOut(Math.max(0, Math.min(1, p / 0.45)))
  const leafStage1 = easeOut(Math.max(0, Math.min(1, (p - 0.2) / 0.35)))
  const leafStage2 = easeOut(Math.max(0, Math.min(1, (p - 0.35) / 0.35)))
  const flowerStage = easeOut(Math.max(0, Math.min(1, (p - 0.55) / 0.45)))

  // Stem stroke dashoffset (length ~ 440)
  const stemOffset = 440 * (1 - stemStage)

  if (orientation === 'vertical') {
    return (
      <div
        className={`kala-embroidered-vine-wrap kala-vine-vertical ${className}`}
        role="img"
        aria-label={`${ariaLabel} (${Math.round(p * 100)}% unfurled)`}
      >
        <svg
          viewBox="0 0 100 360"
          className="kala-embroidered-vine-svg"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="vine-gold-grad-v" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#D8BE85" />
              <stop offset="50%" stopColor="#B99A62" />
              <stop offset="100%" stopColor="#9C7E47" />
            </linearGradient>
          </defs>

          {/* S-Curved Vertical Stem */}
          <path
            d="M 50 10 C 25 70 75 130 50 180 C 25 230 75 290 50 350"
            fill="none"
            stroke="#103B35"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="440"
            strokeDashoffset={stemOffset}
          />
          <path
            d="M 50 10 C 25 70 75 130 50 180 C 25 230 75 290 50 350"
            fill="none"
            stroke="url(#vine-gold-grad-v)"
            strokeWidth="1"
            strokeLinecap="round"
            strokeDasharray="4 2"
            strokeDashoffset={stemOffset}
          />

          {/* Pair 1 Leaves (Upper) */}
          <g style={{ transform: `scale(${leafStage1})`, transformOrigin: '38px 90px' }}>
            <path d="M 38 90 C 20 80 12 60 22 50 C 35 62 38 80 38 90 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1" />
          </g>
          <g style={{ transform: `scale(${leafStage1})`, transformOrigin: '62px 140px' }}>
            <path d="M 62 140 C 80 130 88 110 78 100 C 65 112 62 130 62 140 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1" />
          </g>

          {/* Pair 2 Leaves (Lower) */}
          <g style={{ transform: `scale(${leafStage2})`, transformOrigin: '38px 230px' }}>
            <path d="M 38 230 C 20 220 12 200 22 190 C 35 202 38 220 38 230 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1" />
          </g>
          <g style={{ transform: `scale(${leafStage2})`, transformOrigin: '62px 280px' }}>
            <path d="M 62 280 C 80 270 88 250 78 240 C 65 252 62 270 62 280 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1" />
          </g>

          {/* Blossoms at Inflection Points */}
          <g style={{ transform: `scale(${flowerStage})`, transformOrigin: '50px 180px', opacity: flowerStage }}>
            <circle cx="50" cy="180" r="5" fill="#D94700" stroke="#B99A62" strokeWidth="1.2" />
            <circle cx="50" cy="180" r="2.2" fill="#F2EBDD" />
          </g>
          <g style={{ transform: `scale(${flowerStage})`, transformOrigin: '50px 350px', opacity: flowerStage }}>
            <circle cx="50" cy="350" r="4.5" fill="#B99A62" stroke="#103B35" strokeWidth="1.2" />
          </g>
        </svg>
      </div>
    )
  }

  // Horizontal Layout
  return (
    <div
      className={`kala-embroidered-vine-wrap kala-vine-horizontal ${className}`}
      role="img"
      aria-label={`${ariaLabel} (${Math.round(p * 100)}% unfurled)`}
    >
      <svg
        viewBox="0 0 460 90"
        className="kala-embroidered-vine-svg"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="vine-gold-grad-h" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9C7E47" />
            <stop offset="50%" stopColor="#DFBF7E" />
            <stop offset="100%" stopColor="#9C7E47" />
          </linearGradient>
        </defs>

        {/* Central S-Curved Flowing Vine */}
        <path
          d="M 20 45 C 90 20 150 70 230 45 C 310 20 370 70 440 45"
          fill="none"
          stroke="#103B35"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="440"
          strokeDashoffset={stemOffset}
        />
        <path
          d="M 20 45 C 90 20 150 70 230 45 C 310 20 370 70 440 45"
          fill="none"
          stroke="url(#vine-gold-grad-h)"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeDasharray="4 2.5"
          strokeDashoffset={stemOffset}
        />

        {/* Left Flank Leaves */}
        <g style={{ transform: `scale(${leafStage1})`, transformOrigin: '95px 32px' }}>
          <path d="M 95 32 C 85 18 68 15 62 25 C 72 32 88 33 95 32 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1" />
        </g>
        <g style={{ transform: `scale(${leafStage1})`, transformOrigin: '155px 58px' }}>
          <path d="M 155 58 C 165 72 182 75 188 65 C 178 58 162 57 155 58 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1" />
        </g>

        {/* Center Floral Rosette */}
        <g style={{ transform: `scale(${flowerStage})`, transformOrigin: '230px 45px', opacity: flowerStage }}>
          {/* Petal Radiations */}
          <circle cx="230" cy="37" r="4" fill="#F2EBDD" stroke="#B99A62" strokeWidth="1" />
          <circle cx="238" cy="45" r="4" fill="#F2EBDD" stroke="#B99A62" strokeWidth="1" />
          <circle cx="230" cy="53" r="4" fill="#F2EBDD" stroke="#B99A62" strokeWidth="1" />
          <circle cx="222" cy="45" r="4" fill="#F2EBDD" stroke="#B99A62" strokeWidth="1" />
          {/* Core Ochre Node */}
          <circle cx="230" cy="45" r="4.2" fill="#D94700" stroke="#103B35" strokeWidth="1.2" />
          <circle cx="230" cy="45" r="1.8" fill="#F2EBDD" />
        </g>

        {/* Right Flank Leaves */}
        <g style={{ transform: `scale(${leafStage2})`, transformOrigin: '305px 32px' }}>
          <path d="M 305 32 C 295 18 278 15 272 25 C 282 32 298 33 305 32 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1" />
        </g>
        <g style={{ transform: `scale(${leafStage2})`, transformOrigin: '365px 58px' }}>
          <path d="M 365 58 C 375 72 392 75 398 65 C 388 58 372 57 365 58 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1" />
        </g>

        {/* Flanking Flower Buds at Terminals */}
        <g style={{ transform: `scale(${flowerStage})`, transformOrigin: '20px 45px', opacity: flowerStage }}>
          <circle cx="20" cy="45" r="3.5" fill="#B99A62" stroke="#103B35" strokeWidth="1" />
        </g>
        <g style={{ transform: `scale(${flowerStage})`, transformOrigin: '440px 45px', opacity: flowerStage }}>
          <circle cx="440" cy="45" r="3.5" fill="#B99A62" stroke="#103B35" strokeWidth="1" />
        </g>
      </svg>
    </div>
  )
}
