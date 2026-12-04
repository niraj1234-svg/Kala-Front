import React from 'react'

export interface EmbroideredFloralClusterProps {
  progress: number
  className?: string
  ariaLabel?: string
}

/**
 * Luxury Indian Embroidered Floral Cluster.
 * Opens from a closed silk bud, reveals artisanal leaves, unfurls layered petals,
 * and culminates in a metallic zardozi flower centre.
 * Continuously linked to scroll in both directions.
 */
export const EmbroideredFloralCluster: React.FC<EmbroideredFloralClusterProps> = ({
  progress,
  className = '',
  ariaLabel = 'Indian Heritage Embroidered Floral Cluster Animation',
}) => {
  const p = Math.max(0, Math.min(1, progress))

  const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)

  // Sub-stages
  const stageBud = easeOut(Math.max(0, Math.min(1, p / 0.28)))
  const stageLeaves = easeOut(Math.max(0, Math.min(1, (p - 0.15) / 0.35)))
  const stageOuter = easeOut(Math.max(0, Math.min(1, (p - 0.35) / 0.4)))
  const stageCenter = easeOut(Math.max(0, Math.min(1, (p - 0.65) / 0.35)))

  // Rotation angles for 6 outer rosette petals
  const petalScale = 0.6 + 0.4 * stageOuter
  const outerAngles = [0, 60, 120, 180, 240, 300]

  return (
    <div
      className={`kala-embroidered-cluster-wrap ${className}`}
      role="img"
      aria-label={`${ariaLabel} (${Math.round(p * 100)}% opened)`}
    >
      <svg
        viewBox="0 0 220 220"
        className="kala-embroidered-cluster-svg"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="cluster-gold" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9C7E47" />
            <stop offset="50%" stopColor="#D8BE85" />
            <stop offset="100%" stopColor="#B99A62" />
          </linearGradient>
        </defs>

        {/* Flanking Artisanal Leaves */}
        <g style={{ transform: `scale(${stageLeaves})`, transformOrigin: '110px 110px' }}>
          {/* Top-Left Leaf */}
          <path d="M 110 110 C 85 85 70 60 75 40 C 95 45 105 75 110 110 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1.2" />
          {/* Bottom-Right Leaf */}
          <path d="M 110 110 C 135 135 150 160 145 180 C 125 175 115 145 110 110 Z" fill="#103B35" stroke="#B99A62" strokeWidth="1.2" />
          {/* Bottom-Left Leaf */}
          <path d="M 110 110 C 85 135 70 160 75 180 C 95 175 105 145 110 110 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1.2" />
          {/* Top-Right Leaf */}
          <path d="M 110 110 C 135 85 150 60 145 40 C 125 45 115 75 110 110 Z" fill="#173F52" stroke="#B99A62" strokeWidth="1.2" />
        </g>

        {/* 6 Layered Rosette Petals */}
        <g style={{ transform: `scale(${petalScale})`, transformOrigin: '110px 110px' }}>
          {outerAngles.map((angle) => {
            const rot = angle * stageOuter
            return (
              <g
                key={angle}
                style={{
                  transform: `rotate(${rot}deg)`,
                  transformOrigin: '110px 110px',
                }}
              >
                <path
                  d="M 110 110 C 95 80 100 55 110 50 C 120 55 125 80 110 110 Z"
                  fill="#F2EBDD"
                  stroke="#B99A62"
                  strokeWidth="1.4"
                />
                <path
                  d="M 110 110 L 110 58"
                  stroke="#D94700"
                  strokeWidth="0.9"
                  strokeDasharray="2 1.5"
                  opacity={stageOuter}
                />
              </g>
            )
          })}
        </g>

        {/* Central Closed Silk Bud (Visible early in scroll, transitions to center) */}
        <g
          style={{
            transform: `scale(${stageBud})`,
            transformOrigin: '110px 110px',
            opacity: stageBud,
          }}
        >
          <circle cx="110" cy="110" r="16" fill="#103B35" stroke="url(#cluster-gold)" strokeWidth="1.6" />
        </g>

        {/* Final Gold Flower Centre & Seed Pericarp */}
        <g
          style={{
            transform: `scale(${stageCenter})`,
            transformOrigin: '110px 110px',
            opacity: stageCenter,
          }}
        >
          <circle cx="110" cy="110" r="10" fill="#B99A62" stroke="#103B35" strokeWidth="1.4" />
          <circle cx="110" cy="110" r="4" fill="#D94700" />
          {/* French knot stitch accents */}
          <circle cx="106" cy="107" r="1.2" fill="#F2EBDD" />
          <circle cx="114" cy="107" r="1.2" fill="#F2EBDD" />
          <circle cx="110" cy="114" r="1.2" fill="#F2EBDD" />
        </g>
      </svg>
    </div>
  )
}
