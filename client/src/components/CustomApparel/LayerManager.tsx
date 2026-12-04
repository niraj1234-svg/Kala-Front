import React, { useState } from 'react'
import type { DesignLayer, ViewPosition } from '../../types/customApparelStudio'

export interface LayerManagerProps {
  layers: DesignLayer[]
  selectedLayerId: string | null
  onSelectLayer: (layerId: string | null) => void
  onReorderLayers: (newLayers: DesignLayer[]) => void
  onToggleVisibility: (layerId: string) => void
  onDeleteLayer: (layerId: string) => void
  onRenameLayer: (layerId: string, newName: string) => void
  onAddGraphic: () => void
  onAddText: () => void
  view?: ViewPosition
  maxLayers?: number
}

export const LayerManager: React.FC<LayerManagerProps> = ({
  layers,
  selectedLayerId,
  onSelectLayer,
  onReorderLayers,
  onToggleVisibility,
  onDeleteLayer,
  onRenameLayer,
  onAddGraphic,
  onAddText,
  view = 'front',
  maxLayers = 6,
}) => {
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null)
  const [editNameValue, setEditNameValue] = useState<string>('')

  // Selected layer reference
  const selectedIndex = selectedLayerId
    ? layers.findIndex((l) => l.id === selectedLayerId)
    : -1
  const selectedLayer = selectedIndex !== -1 ? layers[selectedIndex] : null

  // 1. Reordering Handlers (Array convention: index 0 = bottom, last = top)
  const handleBringForward = (layerId: string) => {
    const idx = layers.findIndex((l) => l.id === layerId)
    if (idx === -1 || idx >= layers.length - 1) return
    const next = [...layers]
    const temp = next[idx]
    next[idx] = next[idx + 1]
    next[idx + 1] = temp
    onReorderLayers(next)
  }

  const handleSendBackward = (layerId: string) => {
    const idx = layers.findIndex((l) => l.id === layerId)
    if (idx <= 0) return
    const next = [...layers]
    const temp = next[idx]
    next[idx] = next[idx - 1]
    next[idx - 1] = temp
    onReorderLayers(next)
  }

  const handleBringToFront = (layerId: string) => {
    const idx = layers.findIndex((l) => l.id === layerId)
    if (idx === -1 || idx >= layers.length - 1) return
    const next = [...layers]
    const [item] = next.splice(idx, 1)
    next.push(item)
    onReorderLayers(next)
  }

  const handleSendToBack = (layerId: string) => {
    const idx = layers.findIndex((l) => l.id === layerId)
    if (idx <= 0) return
    const next = [...layers]
    const [item] = next.splice(idx, 1)
    next.unshift(item)
    onReorderLayers(next)
  }

  // 2. Inline Renaming Handlers
  const handleStartRename = (e: React.MouseEvent, layer: DesignLayer) => {
    e.stopPropagation()
    setEditingLayerId(layer.id)
    setEditNameValue(layer.name)
  }

  const handleSaveRename = (layerId: string) => {
    const trimmed = editNameValue.trim()
    if (trimmed) {
      onRenameLayer(layerId, trimmed)
    }
    setEditingLayerId(null)
  }

  const handleRenameKeyDown = (e: React.KeyboardEvent, layerId: string) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSaveRename(layerId)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setEditingLayerId(null)
    }
  }

  const canAddMore = layers.length < maxLayers

  // Reverse array for display so the highest layer renders at the top of the UI list
  const displayItems = layers
    .map((layer, originalIndex) => ({ layer, originalIndex }))
    .reverse()

  return (
    <div className="kala-layer-manager-card">
      {/* Header */}
      <div className="kala-layer-manager-header">
        <div className="kala-layer-manager-title-wrap">
          <svg
            className="kala-layer-manager-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polygon points="12 2 2 7 12 12 22 7 12 2" />
            <polyline points="2 17 12 22 22 17" />
            <polyline points="2 12 12 17 22 12" />
          </svg>
          <span className="kala-layer-manager-title">Layers</span>
          <span className="kala-layer-manager-count">
            ({layers.length}/{maxLayers})
          </span>
        </div>
        <span className="kala-layer-manager-view-badge">
          {view.toUpperCase()}
        </span>
      </div>

      {/* Selected Layer Context Toolbar (visible when a layer is selected) */}
      {selectedLayer && (
        <div className="kala-layer-context-bar" role="toolbar" aria-label="Layer order controls">
          <span className="kala-layer-context-label">
            Layer: <strong>{selectedLayer.name}</strong>
          </span>
          <div className="kala-layer-order-actions">
            <button
              type="button"
              className="kala-layer-order-btn"
              onClick={() => handleBringToFront(selectedLayer.id)}
              disabled={selectedIndex >= layers.length - 1}
              title="Bring to Front (topmost)"
              aria-label="Bring layer to front"
            >
              ⇈ Front
            </button>
            <button
              type="button"
              className="kala-layer-order-btn"
              onClick={() => handleBringForward(selectedLayer.id)}
              disabled={selectedIndex >= layers.length - 1}
              title="Bring Forward (one step up)"
              aria-label="Bring layer forward"
            >
              ↑ Up
            </button>
            <button
              type="button"
              className="kala-layer-order-btn"
              onClick={() => handleSendBackward(selectedLayer.id)}
              disabled={selectedIndex <= 0}
              title="Send Backward (one step down)"
              aria-label="Send layer backward"
            >
              ↓ Down
            </button>
            <button
              type="button"
              className="kala-layer-order-btn"
              onClick={() => handleSendToBack(selectedLayer.id)}
              disabled={selectedIndex <= 0}
              title="Send to Back (bottommost)"
              aria-label="Send layer to back"
            >
              ⇊ Back
            </button>
          </div>
        </div>
      )}

      {/* Layer List or Empty State */}
      {layers.length === 0 ? (
        <div className="kala-layer-empty-state">
          <div className="kala-layer-empty-icon" aria-hidden="true">
            <svg
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9CA3AF"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
          </div>
          <p className="kala-layer-empty-title">No Layers on {view.toUpperCase()} View</p>
          <p className="kala-layer-empty-desc">
            Add a graphic or typography layer below to start customizing this side.
          </p>
        </div>
      ) : (
        <ul className="kala-layer-list" role="listbox" aria-label="Garment design layers">
          {displayItems.map(({ layer, originalIndex }) => {
            const isSelected = layer.id === selectedLayerId
            const isEditing = layer.id === editingLayerId

            return (
              <li
                key={layer.id}
                className={`kala-layer-item ${isSelected ? 'selected' : ''} ${!layer.visible ? 'hidden-layer' : ''}`}
                onClick={() => onSelectLayer(layer.id)}
                role="option"
                aria-selected={isSelected}
              >
                {/* 1. Left Thumbnail / Icon */}
                <div className="kala-layer-thumb-wrap">
                  {layer.type === 'image' ? (
                    <img
                      src={layer.thumbnailUrl || layer.dataUrl}
                      alt={layer.name}
                      className="kala-layer-thumb-img"
                    />
                  ) : (
                    <div
                      className="kala-layer-text-icon"
                      style={{
                        color: layer.color || '#111111',
                        fontFamily: `"${layer.fontFamily}", sans-serif`,
                      }}
                      title={`Text: ${layer.text}`}
                    >
                      T
                    </div>
                  )}
                </div>

                {/* 2. Layer Name & Type Meta */}
                <div className="kala-layer-info">
                  {isEditing ? (
                    <input
                      type="text"
                      className="kala-layer-rename-input"
                      value={editNameValue}
                      onChange={(e) => setEditNameValue(e.target.value)}
                      onBlur={() => handleSaveRename(layer.id)}
                      onKeyDown={(e) => handleRenameKeyDown(e, layer.id)}
                      onClick={(e) => e.stopPropagation()}
                      autoFocus
                      maxLength={32}
                    />
                  ) : (
                    <div className="kala-layer-title-row">
                      <span
                        className="kala-layer-name"
                        title="Click to select, double click to rename"
                        onDoubleClick={(e) => handleStartRename(e, layer)}
                      >
                        {layer.name}
                      </span>
                      <button
                        type="button"
                        className="kala-layer-rename-btn"
                        onClick={(e) => handleStartRename(e, layer)}
                        title="Rename layer"
                        aria-label={`Rename ${layer.name}`}
                      >
                        ✎
                      </button>
                    </div>
                  )}

                  <div className="kala-layer-meta">
                    <span className="kala-layer-type-badge">
                      {layer.type.toUpperCase()}
                    </span>
                    {layer.type === 'image' && layer.uploadStatus === 'pending' && (
                      <span className="text-amber-500 font-semibold text-[10px] flex items-center gap-1" title="Uploading to secure cloud storage...">
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        Saving...
                      </span>
                    )}
                    {layer.type === 'image' && layer.uploadStatus === 'uploaded' && (
                      <span className="text-emerald-600 font-medium text-[10px]" title="Saved to cloud storage">
                        ✓ Cloud
                      </span>
                    )}
                    {layer.type === 'image' && layer.uploadStatus === 'failed' && (
                      <span className="text-amber-700 font-medium text-[10px]" title="Cloud upload failed (local preview active)">
                        ⚠️ Local
                      </span>
                    )}
                    {layer.type === 'image' && layer.fileName && (
                      <span className="kala-layer-subtext" title={layer.fileName}>
                        {layer.fileName}
                      </span>
                    )}
                    {layer.type === 'text' && (
                      <span className="kala-layer-subtext" title={`"${layer.text}"`}>
                        "{layer.text}" ({layer.fontSize}px)
                      </span>
                    )}
                  </div>
                </div>

                {/* 3. Layer Item Action Buttons */}
                <div className="kala-layer-actions">
                  {/* Reorder Buttons (Up = Forward, Down = Backward) */}
                  <div className="kala-layer-stepper">
                    <button
                      type="button"
                      className="kala-layer-stepper-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleBringForward(layer.id)
                      }}
                      disabled={originalIndex >= layers.length - 1}
                      title="Move Forward"
                      aria-label="Move layer up"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className="kala-layer-stepper-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleSendBackward(layer.id)
                      }}
                      disabled={originalIndex <= 0}
                      title="Move Backward"
                      aria-label="Move layer down"
                    >
                      ▼
                    </button>
                  </div>

                  {/* Visibility Toggle Button */}
                  <button
                    type="button"
                    className={`kala-layer-tool-btn ${!layer.visible ? 'dimmed' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onToggleVisibility(layer.id)
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                  >
                    {layer.visible ? (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    ) : (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    )}
                  </button>

                  {/* Delete Button */}
                  <button
                    type="button"
                    className="kala-layer-tool-btn delete"
                    onClick={(e) => {
                      e.stopPropagation()
                      onDeleteLayer(layer.id)
                    }}
                    title="Delete layer"
                    aria-label={`Delete ${layer.name}`}
                  >
                    ✕
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Bottom Quick Add Action Buttons */}
      <div className="kala-layer-bottom-actions">
        <button
          type="button"
          className="kala-layer-add-btn"
          onClick={onAddGraphic}
          disabled={!canAddMore}
          title={canAddMore ? 'Add image graphic layer' : `Maximum ${maxLayers} layers reached`}
        >
          <span style={{ fontSize: '1rem', lineHeight: 1 }}>＋</span>
          <span>Add Graphic</span>
        </button>

        <button
          type="button"
          className="kala-layer-add-btn"
          onClick={onAddText}
          disabled={!canAddMore}
          title={canAddMore ? 'Add custom text layer' : `Maximum ${maxLayers} layers reached`}
        >
          <span style={{ fontSize: '1rem', lineHeight: 1 }}>＋</span>
          <span>Add Text</span>
        </button>
      </div>
    </div>
  )
}

export default LayerManager

