import React from 'react'
import type { CustomApparelConfig } from '../../types/customApparelStudio'

interface GarmentSummaryCardProps {
  config: CustomApparelConfig
  onChangeGarment: () => void
}

/**
 * Format apparel type id into a clean readable label
 */
function formatApparelType(type: string): string {
  switch (type) {
    case 'tshirt':
      return 'T-Shirt'
    case 'polo':
      return 'Polo'
    case 'hoodie':
      return 'Hoodie'
    case 'jersey':
      return 'Jersey'
    default:
      return type.charAt(0).toUpperCase() + type.slice(1)
  }
}

export const GarmentSummaryCard: React.FC<GarmentSummaryCardProps> = ({
  config,
  onChangeGarment,
}) => {
  const isBulk = config.orderMode === 'bulk'
  const activeSizes = Object.entries(config.sizes || {}).filter(([_, qty]) => qty > 0)

  return (
    <section className="kala-garment-summary-card" aria-label="Selected garment specifications">
      <div className="kala-garment-summary-header">
        <div className="kala-garment-summary-title-wrap">
          <span className="kala-garment-summary-badge">CONFIGURED</span>
          <h2 className="kala-garment-summary-title">Selected Garment</h2>
        </div>

        <button
          type="button"
          className="kala-garment-summary-change-btn"
          onClick={onChangeGarment}
          aria-label="Change garment specifications"
        >
          <span>←</span>
          <span>Change Garment</span>
        </button>
      </div>

      <div className="kala-garment-summary-model">
        {config.modelName}
      </div>

      <div className="kala-garment-summary-grid">
        {/* Apparel Type */}
        <div className="kala-garment-summary-item">
          <span className="kala-garment-summary-label">Apparel Type</span>
          <span className="kala-garment-summary-val">{formatApparelType(config.apparelType)}</span>
        </div>

        {/* Fabric / GSM */}
        <div className="kala-garment-summary-item">
          <span className="kala-garment-summary-label">Fabric / Weight</span>
          <span className="kala-garment-summary-val">{config.gsm || 'Standard GSM'}</span>
        </div>

        {/* Selected Colour */}
        <div className="kala-garment-summary-item">
          <span className="kala-garment-summary-label">Colour</span>
          <span className="kala-garment-summary-val">
            <span
              className="kala-garment-summary-color-dot"
              style={{ backgroundColor: config.color }}
              aria-hidden="true"
            />
            <span>{config.colorName}</span>
          </span>
        </div>

        {/* Unit Price */}
        <div className="kala-garment-summary-item">
          <span className="kala-garment-summary-label">Unit Price</span>
          <span className="kala-garment-summary-val kala-garment-summary-price">
            ₹{config.unitPrice} <span style={{ fontSize: '0.68rem', fontWeight: 600, color: '#6B7280' }}>/ PC</span>
          </span>
        </div>

        {/* Size or Bulk Size Breakdown */}
        <div className="kala-garment-summary-item-full">
          <span className="kala-garment-summary-label">
            {isBulk ? 'Size Breakdown' : 'Selected Size'}
          </span>
          {isBulk && activeSizes.length > 0 ? (
            <div className="kala-garment-summary-size-chips">
              {activeSizes.map(([sizeKey, count]) => (
                <span key={sizeKey} className="kala-garment-summary-chip">
                  <strong>{sizeKey}</strong>: {count}
                </span>
              ))}
            </div>
          ) : (
            <div className="kala-garment-summary-size-chips">
              <span className="kala-garment-summary-chip">
                Size: <strong>{config.size}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Total Quantity & Order Mode */}
        <div className="kala-garment-summary-item-full" style={{ borderTop: '1px solid #E5E7EB', paddingTop: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kala-garment-summary-label">
              Total Quantity ({isBulk ? 'Bulk Mode' : 'Personal Mode'})
            </span>
            <span className="kala-garment-summary-val" style={{ fontFamily: 'var(--kala-font-mono, monospace)', fontWeight: 800 }}>
              {config.quantity} {config.quantity === 1 ? 'PC' : 'PCS'}
            </span>
          </div>
        </div>
      </div>

      <div className="kala-garment-summary-footer">
        <span>✓ Specifications locked from configurator</span>
      </div>
    </section>
  )
}

export default GarmentSummaryCard

