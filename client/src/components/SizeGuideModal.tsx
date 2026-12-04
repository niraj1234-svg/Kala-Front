import React, { useState, useEffect } from 'react'
import '../styles/SizeGuideModal.css'

export interface SizeMeasurement {
  size: string
  chestIn: number
  shoulderIn: number
  lengthIn: number
}

export const SIZE_GUIDE_DATA: SizeMeasurement[] = [
  { size: 'XS', chestIn: 36, shoulderIn: 15, lengthIn: 26 },
  { size: 'S', chestIn: 38, shoulderIn: 16, lengthIn: 27 },
  { size: 'M', chestIn: 40, shoulderIn: 17, lengthIn: 28 },
  { size: 'L', chestIn: 42, shoulderIn: 18, lengthIn: 29 },
  { size: 'XL', chestIn: 44, shoulderIn: 19, lengthIn: 30 },
  { size: 'XXL', chestIn: 46, shoulderIn: 20, lengthIn: 31 },
  { size: '3XL', chestIn: 48, shoulderIn: 21, lengthIn: 32 },
]

interface SizeGuideModalProps {
  isOpen: boolean
  onClose: () => void
  productName?: string
  currentSelectedSize?: string
}

export const SizeGuideModal: React.FC<SizeGuideModalProps> = ({
  isOpen,
  onClose,
  productName = 'Custom Apparel Garment',
  currentSelectedSize,
}) => {
  const [unit, setUnit] = useState<'in' | 'cm'>('in')

  // Lock body scroll and listen for ESC key while modal is active
  useEffect(() => {
    if (!isOpen) return

    const originalOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = originalOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const formatValue = (inValue: number): string => {
    if (unit === 'in') {
      return `${inValue}"`
    }
    // 1 inch = 2.54 cm, round to 1 decimal place or whole cm
    const cmValue = inValue * 2.54
    return `${Math.round(cmValue)} cm`
  }

  return (
    <div
      className="kala-size-guide-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="kala-size-guide-title"
    >
      <div
        className="kala-size-guide-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="kala-size-guide-header">
          <div className="kala-size-guide-header-title">
            <span className="kala-size-guide-kicker">KALA FIT &amp; SIZING GUIDE</span>
            <h2 id="kala-size-guide-title" className="kala-size-guide-title">
              {productName}
            </h2>
          </div>

          <button
            type="button"
            className="kala-size-guide-close-btn"
            onClick={onClose}
            aria-label="Close size guide"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Modal Body with Scroll */}
        <div className="kala-size-guide-body">
          {/* Unit Switcher & Fit Notice */}
          <div className="kala-size-guide-controls-row">
            <div className="kala-size-guide-fit-note">
              <span className="kala-fit-badge">Standard Regular Fit</span>
              <span className="kala-fit-subtext">Garment measurements lying flat</span>
            </div>

            {/* Segmented Unit Toggle */}
            <div className="kala-size-unit-toggle" role="radiogroup" aria-label="Measurement units">
              <button
                type="button"
                role="radio"
                aria-checked={unit === 'in'}
                className={`kala-unit-btn ${unit === 'in' ? 'active' : ''}`}
                onClick={() => setUnit('in')}
              >
                Inches (IN)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={unit === 'cm'}
                className={`kala-unit-btn ${unit === 'cm' ? 'active' : ''}`}
                onClick={() => setUnit('cm')}
              >
                Centimeters (CM)
              </button>
            </div>
          </div>

          {/* 2-Column Responsive Layout: Diagram + Table */}
          <div className="kala-size-guide-grid">
            {/* Left: Garment Measurement Diagram Illustration */}
            <div className="kala-size-diagram-card">
              <h3 className="kala-size-card-heading">Measurement Guide</h3>
              
              <div className="kala-size-svg-container" aria-hidden="true">
                <svg
                  viewBox="0 0 320 320"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="kala-size-garment-svg"
                >
                  {/* T-Shirt Outline Path */}
                  <path
                    d="M 110 52 C 125 72, 195 72, 210 52 L 272 90 L 244 140 L 216 124 L 216 270 L 104 270 L 104 124 L 76 140 L 48 90 Z"
                    fill="#FAF9F6"
                    stroke="#111111"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  {/* Neck Ribbing */}
                  <path
                    d="M 110 52 C 128 76, 192 76, 210 52"
                    stroke="#111111"
                    strokeWidth="2.5"
                    fill="none"
                  />
                  <path
                    d="M 116 57 C 132 80, 188 80, 204 57"
                    stroke="#E5E2DD"
                    strokeWidth="1.5"
                    fill="none"
                  />

                  {/* Dimension C: Shoulder Width */}
                  <line
                    x1="70"
                    y1="68"
                    x2="250"
                    y2="68"
                    stroke="#D94700"
                    strokeWidth="1.8"
                    strokeDasharray="4 3"
                  />
                  <circle cx="70" cy="68" r="3.5" fill="#D94700" />
                  <circle cx="250" cy="68" r="3.5" fill="#D94700" />
                  {/* Badge C */}
                  <g transform="translate(160, 68)">
                    <rect x="-14" y="-12" width="28" height="24" rx="12" fill="#D94700" />
                    <text x="0" y="4" fill="#FFFFFF" fontSize="12" fontWeight="700" textAnchor="middle">C</text>
                  </g>

                  {/* Dimension A: Chest Width */}
                  <line
                    x1="95"
                    y1="145"
                    x2="225"
                    y2="145"
                    stroke="#D94700"
                    strokeWidth="2"
                  />
                  <circle cx="95" cy="145" r="4" fill="#D94700" />
                  <circle cx="225" cy="145" r="4" fill="#D94700" />
                  {/* Badge A */}
                  <g transform="translate(160, 145)">
                    <rect x="-14" y="-12" width="28" height="24" rx="12" fill="#D94700" />
                    <text x="0" y="4" fill="#FFFFFF" fontSize="12" fontWeight="700" textAnchor="middle">A</text>
                  </g>

                  {/* Dimension B: Body Length */}
                  <line
                    x1="88"
                    y1="54"
                    x2="88"
                    y2="270"
                    stroke="#D94700"
                    strokeWidth="2"
                  />
                  <circle cx="88" cy="54" r="4" fill="#D94700" />
                  <circle cx="88" cy="270" r="4" fill="#D94700" />
                  {/* Badge B */}
                  <g transform="translate(88, 195)">
                    <rect x="-12" y="-12" width="24" height="24" rx="12" fill="#D94700" />
                    <text x="0" y="4" fill="#FFFFFF" fontSize="12" fontWeight="700" textAnchor="middle">B</text>
                  </g>
                </svg>
              </div>

              {/* Dimension Explanations */}
              <div className="kala-size-diagram-legends">
                <div className="kala-legend-item">
                  <span className="kala-legend-badge">A</span>
                  <div>
                    <strong>Chest / Bust:</strong>
                    <span>Measured across garment from armpit to armpit.</span>
                  </div>
                </div>
                <div className="kala-legend-item">
                  <span className="kala-legend-badge">B</span>
                  <div>
                    <strong>Body Length:</strong>
                    <span>From top shoulder seam down to bottom hem.</span>
                  </div>
                </div>
                <div className="kala-legend-item">
                  <span className="kala-legend-badge">C</span>
                  <div>
                    <strong>Shoulder Width:</strong>
                    <span>Straight across back from shoulder seam to seam.</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Accurate Measurement Table */}
            <div className="kala-size-table-card">
              <div className="kala-size-table-header-row">
                <h3 className="kala-size-card-heading">Garment Sizing Chart</h3>
                <span className="kala-size-current-unit">Unit: {unit.toUpperCase()}</span>
              </div>

              <div className="kala-size-table-responsive">
                <table className="kala-size-table">
                  <thead>
                    <tr>
                      <th scope="col" className="col-size">Size</th>
                      <th scope="col">
                        <span className="th-badge">A</span> Chest
                      </th>
                      <th scope="col">
                        <span className="th-badge">C</span> Shoulder
                      </th>
                      <th scope="col">
                        <span className="th-badge">B</span> Length
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIZE_GUIDE_DATA.map((row) => {
                      const isCurrent =
                        currentSelectedSize &&
                        row.size.toUpperCase() === currentSelectedSize.toUpperCase()
                      return (
                        <tr
                          key={row.size}
                          className={isCurrent ? 'row-selected' : ''}
                        >
                          <td className="col-size">
                            <span className="size-label">{row.size}</span>
                            {isCurrent && (
                              <span className="current-badge">Selected</span>
                            )}
                          </td>
                          <td>{formatValue(row.chestIn)}</td>
                          <td>{formatValue(row.shoulderIn)}</td>
                          <td>{formatValue(row.lengthIn)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Fit Guidance Tip */}
              <div className="kala-size-pro-tip">
                <span className="tip-icon" aria-hidden="true">💡</span>
                <p>
                  <strong>Pro Fit Tip:</strong> If you are between two sizes, choose the smaller size for a more fitted silhouette, or the larger size for a relaxed, modern streetwear drape.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="kala-size-guide-footer">
          <p className="kala-size-footer-disclaimer">
            All garments are manufactured with a ±0.5&quot; (1.2 cm) industry tolerance.
          </p>
          <button
            type="button"
            className="kala-size-guide-confirm-btn"
            onClick={onClose}
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  )
}

export default SizeGuideModal

