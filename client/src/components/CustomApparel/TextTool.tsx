import React from 'react'
import type { ViewPosition } from './ApparelMockup'
import { isLightColor } from './ApparelMockup'
import type { CustomTextConfig } from '../../types/customApparelStudio'

export interface TextToolProps {
  view: ViewPosition
  garmentColor: string
  hasArtwork: boolean
  textConfig: CustomTextConfig | null
  onChangeTextConfig: (config: CustomTextConfig | null) => void
}

export const FONT_FAMILIES: Array<{ id: string; name: string; previewFont: string }> = [
  { id: 'Inter', name: 'Inter (Modern Sans)', previewFont: 'Inter, sans-serif' },
  { id: 'Impact', name: 'Impact (Bold Headline)', previewFont: 'Impact, fantasy' },
  { id: 'Courier New', name: 'Courier (Monospace)', previewFont: '"Courier New", monospace' },
  { id: 'Georgia', name: 'Georgia (Classic Serif)', previewFont: 'Georgia, serif' },
  { id: 'Caveat', name: 'Caveat (Handwritten)', previewFont: 'Caveat, cursive' },
]

export const COLOR_PALETTE: Array<{ hex: string; label: string }> = [
  { hex: '#FFFFFF', label: 'White' },
  { hex: '#111111', label: 'Black' },
  { hex: '#D94700', label: 'KALA Orange' },
  { hex: '#DC2626', label: 'Red' },
  { hex: '#F59E0B', label: 'Amber Gold' },
  { hex: '#2563EB', label: 'Cobalt Blue' },
]

export const TextTool: React.FC<TextToolProps> = ({
  view,
  garmentColor,
  hasArtwork,
  textConfig,
  onChangeTextConfig,
}) => {
  const isLight = isLightColor(garmentColor)
  const defaultTextColor = isLight ? '#111111' : '#FFFFFF'

  const handleAddText = () => {
    // If artwork exists on this side, place text slightly below it (y: 72), otherwise center (y: 50)
    onChangeTextConfig({
      text: 'YOUR TEXT HERE',
      fontFamily: 'Inter',
      fontSize: 28,
      color: defaultTextColor,
      fontWeight: 'bold',
      x: 50,
      y: hasArtwork ? 72 : 50,
      rotation: 0,
    })
  }

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!textConfig) return
    onChangeTextConfig({
      ...textConfig,
      text: e.target.value,
    })
  }

  const handleFontFamilyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (!textConfig) return
    onChangeTextConfig({
      ...textConfig,
      fontFamily: e.target.value,
    })
  }

  const handleFontSizeChange = (newSize: number) => {
    if (!textConfig) return
    const clamped = Math.max(16, Math.min(64, newSize))
    onChangeTextConfig({
      ...textConfig,
      fontSize: clamped,
    })
  }

  const handleFontWeightToggle = (weight: 'normal' | 'bold') => {
    if (!textConfig) return
    onChangeTextConfig({
      ...textConfig,
      fontWeight: weight,
    })
  }

  const handleColorChange = (hex: string) => {
    if (!textConfig) return
    onChangeTextConfig({
      ...textConfig,
      color: hex,
    })
  }

  const handlePresetPosition = (preset: 'chest' | 'center' | 'bottom') => {
    if (!textConfig) return
    let targetY = 50
    if (preset === 'chest') targetY = 32
    if (preset === 'bottom') targetY = 72

    onChangeTextConfig({
      ...textConfig,
      x: 50,
      y: targetY,
    })
  }

  const handleRemoveText = () => {
    onChangeTextConfig(null)
  }

  return (
    <div className="kala-text-tool-card">
      <div className="kala-text-tool-header">
        <div className="kala-text-tool-title-wrap">
          <svg
            className="kala-text-tool-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="4 7 4 4 20 4 20 7" />
            <line x1="9" y1="20" x2="15" y2="20" />
            <line x1="12" y1="4" x2="12" y2="20" />
          </svg>
          <span className="kala-text-tool-title">Custom Typography</span>
        </div>
        <span className="kala-text-tool-side-badge">
          {view.toUpperCase()}
        </span>
      </div>

      {!textConfig ? (
        <div className="kala-text-tool-empty">
          <p className="kala-text-tool-desc">
            Add slogans, names, or typography directly to your garment.
          </p>
          <button
            type="button"
            className="kala-text-tool-add-btn"
            onClick={handleAddText}
          >
            <span style={{ fontSize: '1.1rem', lineHeight: 1 }}>＋</span>
            <span>ADD TEXT TO {view.toUpperCase()}</span>
          </button>
        </div>
      ) : (
        <div className="kala-text-tool-form">
          {/* 1. Text Input Field */}
          <div className="kala-text-tool-field">
            <div className="kala-text-tool-label-row">
              <label htmlFor="kala-text-input" className="kala-text-tool-label">
                Text Content
              </label>
              <span className="kala-text-tool-char-count">
                {textConfig.text.length}/40
              </span>
            </div>
            <input
              id="kala-text-input"
              type="text"
              maxLength={40}
              className="kala-text-tool-input"
              value={textConfig.text}
              onChange={handleTextChange}
              placeholder="e.g. STREET CULTURE"
            />
          </div>

          {/* 2. Font Family Dropdown */}
          <div className="kala-text-tool-field">
            <label htmlFor="kala-font-family" className="kala-text-tool-label">
              Font Style
            </label>
            <select
              id="kala-font-family"
              className="kala-text-tool-select"
              value={textConfig.fontFamily}
              onChange={handleFontFamilyChange}
            >
              {FONT_FAMILIES.map((font) => (
                <option
                  key={font.id}
                  value={font.id}
                  style={{ fontFamily: font.previewFont }}
                >
                  {font.name}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Font Size & Weight Row */}
          <div className="kala-text-tool-row">
            {/* Font Size Stepper */}
            <div className="kala-text-tool-field" style={{ flex: 1.2 }}>
              <label className="kala-text-tool-label">
                Size: <span className="kala-text-tool-val">{textConfig.fontSize}px</span>
              </label>
              <div className="kala-text-tool-stepper">
                <button
                  type="button"
                  className="kala-text-tool-stepper-btn"
                  onClick={() => handleFontSizeChange(textConfig.fontSize - 2)}
                  disabled={textConfig.fontSize <= 16}
                  aria-label="Decrease font size"
                >
                  −
                </button>
                <input
                  type="range"
                  min={16}
                  max={64}
                  step={2}
                  value={textConfig.fontSize}
                  onChange={(e) => handleFontSizeChange(Number(e.target.value))}
                  className="kala-text-tool-slider"
                  aria-label="Font size slider"
                />
                <button
                  type="button"
                  className="kala-text-tool-stepper-btn"
                  onClick={() => handleFontSizeChange(textConfig.fontSize + 2)}
                  disabled={textConfig.fontSize >= 64}
                  aria-label="Increase font size"
                >
                  +
                </button>
              </div>
            </div>

            {/* Font Weight Toggle */}
            <div className="kala-text-tool-field" style={{ flex: 0.9 }}>
              <label className="kala-text-tool-label">Weight</label>
              <div className="kala-text-tool-weight-toggle">
                <button
                  type="button"
                  className={`kala-text-weight-btn ${textConfig.fontWeight === 'normal' ? 'active' : ''}`}
                  onClick={() => handleFontWeightToggle('normal')}
                >
                  Regular
                </button>
                <button
                  type="button"
                  className={`kala-text-weight-btn ${textConfig.fontWeight === 'bold' ? 'active' : ''}`}
                  onClick={() => handleFontWeightToggle('bold')}
                  style={{ fontWeight: 800 }}
                >
                  Bold
                </button>
              </div>
            </div>
          </div>

          {/* 4. Text Color Swatches */}
          <div className="kala-text-tool-field">
            <div className="kala-text-tool-label-row">
              <label className="kala-text-tool-label">Text Color</label>
              <span className="kala-text-tool-val" style={{ textTransform: 'uppercase' }}>
                {textConfig.color}
              </span>
            </div>
            <div className="kala-text-tool-color-palette">
              {COLOR_PALETTE.map((swatch) => {
                const isSelected = textConfig.color.toUpperCase() === swatch.hex.toUpperCase()
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    className={`kala-text-color-swatch ${isSelected ? 'active' : ''}`}
                    style={{ backgroundColor: swatch.hex }}
                    onClick={() => handleColorChange(swatch.hex)}
                    title={swatch.label}
                    aria-label={`Select text color ${swatch.label}`}
                  />
                )
              })}

              {/* Native Color Picker for custom colors */}
              <label
                className="kala-text-custom-color-label"
                title="Choose custom color"
              >
                <input
                  type="color"
                  value={textConfig.color}
                  onChange={(e) => handleColorChange(e.target.value)}
                  className="kala-text-custom-color-input"
                  aria-label="Pick custom text color"
                />
                <span className="kala-text-custom-color-pill">Custom</span>
              </label>
            </div>
          </div>

          {/* 5. Preset Positions */}
          <div className="kala-text-tool-field">
            <label className="kala-text-tool-label">Placement Presets</label>
            <div className="kala-text-tool-presets-row">
              <button
                type="button"
                className="kala-text-preset-btn"
                onClick={() => handlePresetPosition('chest')}
                title="Place on upper chest"
              >
                Top Chest
              </button>
              <button
                type="button"
                className="kala-text-preset-btn"
                onClick={() => handlePresetPosition('center')}
                title="Place in center"
              >
                Center
              </button>
              <button
                type="button"
                className="kala-text-preset-btn"
                onClick={() => handlePresetPosition('bottom')}
                title="Place on bottom"
              >
                Bottom
              </button>
            </div>
          </div>

          {/* 6. Footer: Reposition hint & Remove Text Action */}
          <div className="kala-text-tool-footer">
            <span className="kala-text-tool-hint">
              Tip: Drag text on preview stage to freely reposition
            </span>
            <button
              type="button"
              className="kala-text-tool-remove-btn"
              onClick={handleRemoveText}
              title="Remove text from this side"
            >
              ✕ Remove Text
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default TextTool

