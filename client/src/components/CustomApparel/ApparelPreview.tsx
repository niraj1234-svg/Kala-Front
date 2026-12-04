import React, { useRef, useState, useEffect } from 'react'
import ApparelMockup, {
  type ApparelType,
  type ViewPosition,
  PRINTABLE_AREAS,
} from './ApparelMockup'
import type { UploadedArtwork } from './DesignUploader'
import type { ArtworkTransform } from './DesignControls'
import type { CustomTextConfig, DesignLayer } from '../../types/customApparelStudio'

export interface ApparelPreviewProps {
  apparelType: ApparelType
  view: ViewPosition
  color: string
  artwork?: UploadedArtwork | null
  transform?: ArtworkTransform
  onChangeTransform?: (newTransform: ArtworkTransform) => void
  textConfig?: CustomTextConfig | null
  onChangeTextConfig?: (newTextConfig: CustomTextConfig | null) => void
  showPrintableGuide?: boolean
  className?: string
  previewRef?: React.RefObject<HTMLDivElement | null>
  onDelete?: () => void
  onReset?: () => void

  // Step 22B Phase 3B-1 & Phase 3B-2: Multi-layer props
  layers?: DesignLayer[]
  selectedLayerId?: string | null
  onSelectLayer?: (layerId: string | null) => void
  onUpdateLayer?: (layerId: string, updates: Partial<DesignLayer>) => void
  onDeleteLayer?: (layerId: string) => void
}

export const ApparelPreview: React.FC<ApparelPreviewProps> = ({
  apparelType,
  view,
  color,
  artwork = null,
  transform = { x: 50, y: 50, scale: 1.0, rotation: 0 },
  onChangeTransform,
  textConfig,
  onChangeTextConfig,
  showPrintableGuide = true,
  className = '',
  previewRef: externalPreviewRef,
  onDelete,
  onReset,
  layers,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayer,
  onDeleteLayer,
}) => {
  const localContainerRef = useRef<HTMLDivElement>(null)
  const containerRef = externalPreviewRef || localContainerRef
  const artworkLayerRef = useRef<HTMLDivElement>(null)
  const selectedLayerElementRef = useRef<HTMLDivElement>(null)
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [isSelected, setIsSelected] = useState<boolean>(true)
  const [activeDrag, setActiveDrag] = useState<'none' | 'move' | 'resize' | 'rotate' | 'moveText'>('none')
  const [liveBadge, setLiveBadge] = useState<string | null>(null)

  const hasLayersMode = Boolean(layers && Array.isArray(layers))

  const dragMetaRef = useRef<{
    type: 'move' | 'resize' | 'rotate'
    startX: number
    startY: number
    clientX: number
    clientY: number
    centerX: number
    centerY: number
    startScale: number
    startDist: number
    startPointerAngle: number
    startRotation: number
  } | null>(null)

  // Reset selection and drag states when artwork, active layer, or view changes
  useEffect(() => {
    if (hasLayersMode) {
      if (selectedLayerId) {
        setIsSelected(true)
      } else {
        setIsSelected(false)
        setActiveDrag('none')
        setLiveBadge(null)
      }
    } else {
      if (artwork) {
        setIsSelected(true)
      } else {
        setIsSelected(false)
        setActiveDrag('none')
        setLiveBadge(null)
      }
    }
  }, [artwork, view, hasLayersMode, selectedLayerId])

  useEffect(() => {
    return () => {
      if (badgeTimerRef.current) {
        clearTimeout(badgeTimerRef.current)
      }
    }
  }, [])

  const showTemporaryBadge = (text: string) => {
    if (badgeTimerRef.current) {
      clearTimeout(badgeTimerRef.current)
    }
    setLiveBadge(text)
    badgeTimerRef.current = setTimeout(() => {
      setLiveBadge(null)
      badgeTimerRef.current = null
    }, 1200)
  }

  const printBounds = PRINTABLE_AREAS[apparelType][view]
  const paddingX = Math.min(8, printBounds.width * 0.2)
  const paddingY = Math.min(8, printBounds.height * 0.2)
  const minX = printBounds.x + paddingX
  const maxX = printBounds.x + printBounds.width - paddingX
  const minY = printBounds.y + paddingY
  const maxY = printBounds.y + printBounds.height - paddingY

  // 1. Direct Pointer Drag-to-Move
  const handleMoveStart = (e: React.PointerEvent) => {
    if (
      (e.target as HTMLElement).closest(
        '.kala-preview-rotate-handle, .kala-preview-resize-handle, .kala-preview-floating-toolbar'
      )
    ) {
      return
    }
    if (!artwork || !onChangeTransform) return
    e.preventDefault()
    e.stopPropagation()

    setIsSelected(true)
    setActiveDrag('move')
    setLiveBadge('Drag to move')

    const meta = {
      type: 'move' as const,
      startX: transform.x,
      startY: transform.y,
      clientX: e.clientX,
      clientY: e.clientY,
      centerX: 0,
      centerY: 0,
      startScale: transform.scale,
      startDist: 0,
      startPointerAngle: 0,
      startRotation: transform.rotation,
    }
    dragMetaRef.current = meta

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      if (!containerRef.current || !dragMetaRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const deltaXPercent = ((moveEvt.clientX - meta.clientX) / rect.width) * 100
      const deltaYPercent = ((moveEvt.clientY - meta.clientY) / rect.height) * 100

      const targetX = meta.startX + deltaXPercent
      const targetY = meta.startY + deltaYPercent

      const clampedX = Math.max(minX, Math.min(maxX, targetX))
      const clampedY = Math.max(minY, Math.min(maxY, targetY))

      onChangeTransform({
        ...transform,
        x: +clampedX.toFixed(2),
        y: +clampedY.toFixed(2),
      })
      setLiveBadge(`Position: ${Math.round(clampedX)}%, ${Math.round(clampedY)}%`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
      dragMetaRef.current = null
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  // 2. Direct Corner Resize
  const handleResizeStart = (e: React.PointerEvent) => {
    if (!onChangeTransform) return
    e.preventDefault()
    e.stopPropagation()
    setIsSelected(true)
    setActiveDrag('resize')

    const layerEl = artworkLayerRef.current
    if (!layerEl) return
    const rect = layerEl.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY)

    const meta = {
      type: 'resize' as const,
      startX: 0,
      startY: 0,
      clientX: e.clientX,
      clientY: e.clientY,
      centerX,
      centerY,
      startScale: transform.scale,
      startDist: Math.max(10, startDist),
      startPointerAngle: 0,
      startRotation: transform.rotation,
    }
    dragMetaRef.current = meta
    setLiveBadge(`Size: ${Math.round(transform.scale * 100)}%`)

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      if (!dragMetaRef.current) return
      const currentDist = Math.hypot(moveEvt.clientX - meta.centerX, moveEvt.clientY - meta.centerY)
      const ratio = currentDist / meta.startDist
      const rawScale = +(meta.startScale * ratio).toFixed(2)
      // Clamped to 0.4 to 2.2 matching DesignControls
      const clampedScale = Math.max(0.4, Math.min(2.2, rawScale))

      onChangeTransform({
        ...transform,
        scale: clampedScale,
      })
      setLiveBadge(`Size: ${Math.round(clampedScale * 100)}%`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
      dragMetaRef.current = null
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  // 3. Direct Rotation
  const handleRotateStart = (e: React.PointerEvent) => {
    if (!onChangeTransform) return
    e.preventDefault()
    e.stopPropagation()
    setIsSelected(true)
    setActiveDrag('rotate')

    const layerEl = artworkLayerRef.current
    if (!layerEl) return
    const rect = layerEl.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startAngleRad = Math.atan2(e.clientY - centerY, e.clientX - centerX)
    const startPointerAngle = (startAngleRad * 180) / Math.PI

    const meta = {
      type: 'rotate' as const,
      startX: 0,
      startY: 0,
      clientX: e.clientX,
      clientY: e.clientY,
      centerX,
      centerY,
      startScale: transform.scale,
      startDist: 0,
      startPointerAngle,
      startRotation: transform.rotation,
    }
    dragMetaRef.current = meta
    setLiveBadge(`Rotation: ${transform.rotation}°`)

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      if (!dragMetaRef.current) return
      const angleRad = Math.atan2(moveEvt.clientY - meta.centerY, moveEvt.clientX - meta.centerX)
      const currentPointerAngle = (angleRad * 180) / Math.PI
      const deltaAngle = currentPointerAngle - meta.startPointerAngle
      let newRot = Math.round(meta.startRotation + deltaAngle)

      // Normalize to [-180, 180] range
      newRot = ((newRot + 180) % 360)
      if (newRot < 0) newRot += 360
      newRot -= 180

      // Snap to cardinal angles if within +/- 3 degrees
      const snapAngles = [-180, -135, -90, -45, 0, 45, 90, 135, 180]
      for (const sa of snapAngles) {
        if (Math.abs(newRot - sa) <= 3) {
          newRot = sa === 180 ? -180 : sa
          break
        }
      }

      onChangeTransform({
        ...transform,
        rotation: newRot,
      })
      setLiveBadge(`Rotation: ${newRot}°`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
      dragMetaRef.current = null
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  // 4. Floating Toolbar Handlers
  const handleCenterArtwork = (e: React.MouseEvent) => {
    e.stopPropagation()
    const centerX = +(printBounds.x + printBounds.width / 2).toFixed(1)
    onChangeTransform?.({
      ...transform,
      x: centerX,
    })
  }

  const handleRotate90 = (e: React.MouseEvent) => {
    e.stopPropagation()
    let newRot = (transform.rotation + 90) % 360
    if (newRot > 180) newRot -= 360
    if (newRot < -180) newRot += 360
    onChangeTransform?.({
      ...transform,
      rotation: Math.round(newRot),
    })
  }

  const handleResetClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onReset) {
      onReset()
    } else {
      const centerX = +(printBounds.x + printBounds.width / 2).toFixed(1)
      const centerY = +(printBounds.y + printBounds.height / 2).toFixed(1)
      onChangeTransform?.({
        x: centerX,
        y: centerY,
        scale: 1.0,
        rotation: 0,
      })
    }
  }

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (onDelete) {
      onDelete()
    }
  }

  // 5. Direct Pointer Drag-to-Move for Custom Typography
  const handleTextMoveStart = (e: React.PointerEvent) => {
    if (!textConfig || !onChangeTextConfig) return
    e.preventDefault()
    e.stopPropagation()

    setActiveDrag('moveText')
    setLiveBadge('Drag to move text')

    const startX = textConfig.x
    const startY = textConfig.y
    const clientX = e.clientX
    const clientY = e.clientY

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const deltaXPercent = ((moveEvt.clientX - clientX) / rect.width) * 100
      const deltaYPercent = ((moveEvt.clientY - clientY) / rect.height) * 100

      const targetX = startX + deltaXPercent
      const targetY = startY + deltaYPercent

      const clampedX = Math.max(minX, Math.min(maxX, targetX))
      const clampedY = Math.max(minY, Math.min(maxY, targetY))

      onChangeTextConfig({
        ...textConfig,
        x: +clampedX.toFixed(2),
        y: +clampedY.toFixed(2),
      })
      setLiveBadge(`Text: ${Math.round(clampedX)}%, ${Math.round(clampedY)}%`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  // ==========================================================================
  // MULTI-LAYER INTERACTION HANDLERS (STEP 22B PHASE 3B-2)
  // ==========================================================================
  const handleLayerMoveStart = (e: React.PointerEvent, layer: DesignLayer) => {
    if (
      (e.target as HTMLElement).closest(
        '.kala-preview-rotate-handle, .kala-preview-resize-handle, .kala-preview-floating-toolbar'
      )
    ) {
      return
    }
    if (layer.locked) return

    e.preventDefault()
    e.stopPropagation()

    onSelectLayer?.(layer.id)
    setIsSelected(true)
    setActiveDrag('move')
    setLiveBadge('Drag to move')

    const meta = {
      type: 'move' as const,
      layerId: layer.id,
      startX: layer.x,
      startY: layer.y,
      clientX: e.clientX,
      clientY: e.clientY,
    }

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const deltaXPercent = ((moveEvt.clientX - meta.clientX) / rect.width) * 100
      const deltaYPercent = ((moveEvt.clientY - meta.clientY) / rect.height) * 100

      const targetX = meta.startX + deltaXPercent
      const targetY = meta.startY + deltaYPercent

      const clampedX = Math.max(minX, Math.min(maxX, targetX))
      const clampedY = Math.max(minY, Math.min(maxY, targetY))

      const newX = +clampedX.toFixed(2)
      const newY = +clampedY.toFixed(2)

      if (onUpdateLayer) {
        onUpdateLayer(layer.id, { x: newX, y: newY })
      } else if (layer.type === 'image' && onChangeTransform) {
        onChangeTransform({ ...transform, x: newX, y: newY })
      } else if (layer.type === 'text' && onChangeTextConfig && textConfig) {
        onChangeTextConfig({ ...textConfig, x: newX, y: newY })
      }

      setLiveBadge(`Position: ${Math.round(clampedX)}%, ${Math.round(clampedY)}%`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  const handleLayerResizeStart = (e: React.PointerEvent, layer: DesignLayer) => {
    if (layer.locked) return

    e.preventDefault()
    e.stopPropagation()

    onSelectLayer?.(layer.id)
    setIsSelected(true)
    setActiveDrag('resize')

    const layerEl = selectedLayerElementRef.current
    if (!layerEl) return
    const rect = layerEl.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startDist = Math.hypot(e.clientX - centerX, e.clientY - centerY)

    const initialScale = typeof layer.scale === 'number' ? layer.scale : 1.0
    const initialFontSize = layer.type === 'text' ? layer.fontSize : undefined

    const meta = {
      type: 'resize' as const,
      layerId: layer.id,
      layerType: layer.type,
      centerX,
      centerY,
      startScale: initialScale,
      startFontSize: initialFontSize,
      startDist: Math.max(10, startDist),
    }

    if (layer.type === 'text' && initialFontSize) {
      setLiveBadge(`Size: ${initialFontSize}px`)
    } else {
      setLiveBadge(`Size: ${Math.round(initialScale * 100)}%`)
    }

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      const currentDist = Math.hypot(moveEvt.clientX - meta.centerX, moveEvt.clientY - meta.centerY)
      const ratio = currentDist / meta.startDist

      if (meta.layerType === 'text') {
        const baseFontSize = meta.startFontSize || 28
        const rawFontSize = Math.round(baseFontSize * ratio)
        const clampedFontSize = Math.max(16, Math.min(64, rawFontSize))

        if (onUpdateLayer) {
          onUpdateLayer(layer.id, { fontSize: clampedFontSize })
        } else if (onChangeTextConfig && textConfig) {
          onChangeTextConfig({ ...textConfig, fontSize: clampedFontSize })
        }
        setLiveBadge(`Size: ${clampedFontSize}px`)
      } else {
        const rawScale = +(meta.startScale * ratio).toFixed(2)
        const clampedScale = Math.max(0.4, Math.min(2.2, rawScale))

        if (onUpdateLayer) {
          onUpdateLayer(layer.id, { scale: clampedScale })
        } else if (onChangeTransform) {
          onChangeTransform({ ...transform, scale: clampedScale })
        }
        setLiveBadge(`Size: ${Math.round(clampedScale * 100)}%`)
      }
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  const handleLayerRotateStart = (e: React.PointerEvent, layer: DesignLayer) => {
    if (layer.locked) return

    e.preventDefault()
    e.stopPropagation()

    onSelectLayer?.(layer.id)
    setIsSelected(true)
    setActiveDrag('rotate')

    const layerEl = selectedLayerElementRef.current
    if (!layerEl) return
    const rect = layerEl.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startAngleRad = Math.atan2(e.clientY - centerY, e.clientX - centerX)
    const startPointerAngle = (startAngleRad * 180) / Math.PI

    const initialRotation = layer.rotation || 0

    const meta = {
      type: 'rotate' as const,
      layerId: layer.id,
      centerX,
      centerY,
      startPointerAngle,
      startRotation: initialRotation,
    }

    setLiveBadge(`Rotation: ${initialRotation}°`)

    const handlePointerMove = (moveEvt: PointerEvent) => {
      moveEvt.preventDefault()
      const angleRad = Math.atan2(moveEvt.clientY - meta.centerY, moveEvt.clientX - meta.centerX)
      const currentPointerAngle = (angleRad * 180) / Math.PI
      const deltaAngle = currentPointerAngle - meta.startPointerAngle
      let newRot = Math.round(meta.startRotation + deltaAngle)

      // Normalize to [-180, 180]
      newRot = ((newRot + 180) % 360)
      if (newRot < 0) newRot += 360
      newRot -= 180

      // Snap to cardinal angles if within +/- 3 degrees
      const snapAngles = [-180, -135, -90, -45, 0, 45, 90, 135, 180]
      for (const sa of snapAngles) {
        if (Math.abs(newRot - sa) <= 3) {
          newRot = sa === 180 ? -180 : sa
          break
        }
      }

      if (onUpdateLayer) {
        onUpdateLayer(layer.id, { rotation: newRot })
      } else if (layer.type === 'image' && onChangeTransform) {
        onChangeTransform({ ...transform, rotation: newRot })
      } else if (layer.type === 'text' && onChangeTextConfig && textConfig) {
        onChangeTextConfig({ ...textConfig, rotation: newRot })
      }

      setLiveBadge(`Rotation: ${newRot}°`)
    }

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      setActiveDrag('none')
      setLiveBadge(null)
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
  }

  const handleLayerCenter = (e: React.MouseEvent, layer: DesignLayer) => {
    e.stopPropagation()
    const centerX = +(printBounds.x + printBounds.width / 2).toFixed(1)
    if (onUpdateLayer) {
      onUpdateLayer(layer.id, { x: centerX })
    } else if (layer.type === 'image' && onChangeTransform) {
      onChangeTransform({ ...transform, x: centerX })
    } else if (layer.type === 'text' && onChangeTextConfig && textConfig) {
      onChangeTextConfig({ ...textConfig, x: centerX })
    }
    showTemporaryBadge('Centered')
  }

  const handleLayerRotate90 = (e: React.MouseEvent, layer: DesignLayer) => {
    e.stopPropagation()
    let newRot = ((layer.rotation || 0) + 90) % 360
    if (newRot > 180) newRot -= 360
    if (newRot < -180) newRot += 360
    const rounded = Math.round(newRot)
    if (onUpdateLayer) {
      onUpdateLayer(layer.id, { rotation: rounded })
    } else if (layer.type === 'image' && onChangeTransform) {
      onChangeTransform({ ...transform, rotation: rounded })
    } else if (layer.type === 'text' && onChangeTextConfig && textConfig) {
      onChangeTextConfig({ ...textConfig, rotation: rounded })
    }
    showTemporaryBadge(`Rotation: ${rounded}°`)
  }

  const handleLayerReset = (e: React.MouseEvent, layer: DesignLayer) => {
    e.stopPropagation()
    const centerX = +(printBounds.x + printBounds.width / 2).toFixed(1)
    const centerY = +(printBounds.y + printBounds.height / 2).toFixed(1)
    if (onUpdateLayer) {
      if (layer.type === 'image') {
        onUpdateLayer(layer.id, { x: centerX, y: centerY, scale: 1.0, rotation: 0 })
      } else {
        onUpdateLayer(layer.id, { x: centerX, y: centerY, rotation: 0, fontSize: 28 })
      }
    } else if (onReset) {
      onReset()
    } else if (layer.type === 'image' && onChangeTransform) {
      onChangeTransform({ x: centerX, y: centerY, scale: 1.0, rotation: 0 })
    } else if (layer.type === 'text' && onChangeTextConfig && textConfig) {
      onChangeTextConfig({ ...textConfig, x: centerX, y: centerY, rotation: 0, fontSize: 28 })
    }
    showTemporaryBadge('Reset transform')
  }

  const handleLayerDelete = (e: React.MouseEvent, layer: DesignLayer) => {
    e.stopPropagation()
    if (onDeleteLayer) {
      onDeleteLayer(layer.id)
    } else if (onDelete) {
      onDelete()
    }
  }

  const renderLayerControls = (layer: DesignLayer, layerRotation: number) => {
    return (
      <>
        {/* Top Stem & Rotation Handle */}
        <div className="kala-preview-rotate-stem" aria-hidden="true" />
        <button
          type="button"
          className={`kala-preview-rotate-handle ${activeDrag === 'rotate' ? 'active' : ''}`}
          onPointerDown={(e) => handleLayerRotateStart(e, layer)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Rotate layer"
          title="Drag to rotate layer"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21.5 2v6h-6" />
            <path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
          </svg>
        </button>

        {/* 4 Corner Resize Handles */}
        <div
          className="kala-preview-resize-handle handle-tl"
          onPointerDown={(e) => handleLayerResizeStart(e, layer)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize layer"
          aria-label="Resize layer top-left"
        />
        <div
          className="kala-preview-resize-handle handle-tr"
          onPointerDown={(e) => handleLayerResizeStart(e, layer)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize layer"
          aria-label="Resize layer top-right"
        />
        <div
          className="kala-preview-resize-handle handle-bl"
          onPointerDown={(e) => handleLayerResizeStart(e, layer)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize layer"
          aria-label="Resize layer bottom-left"
        />
        <div
          className="kala-preview-resize-handle handle-br"
          onPointerDown={(e) => handleLayerResizeStart(e, layer)}
          onClick={(e) => e.stopPropagation()}
          title="Drag to resize layer"
          aria-label="Resize layer bottom-right"
        />

        {/* Floating Action Toolbar */}
        <div
          className="kala-preview-floating-toolbar"
          style={{
            transform: `translateX(-50%) rotate(-${layerRotation}deg)`,
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="kala-preview-toolbar-btn"
            onClick={(e) => handleLayerCenter(e, layer)}
            title="Center horizontally"
            aria-label="Center layer horizontally"
          >
            Center
          </button>
          <button
            type="button"
            className="kala-preview-toolbar-btn"
            onClick={(e) => handleLayerRotate90(e, layer)}
            title="Rotate 90 degrees"
            aria-label="Rotate 90 degrees"
          >
            90°
          </button>
          <button
            type="button"
            className="kala-preview-toolbar-btn"
            onClick={(e) => handleLayerReset(e, layer)}
            title="Reset position and size"
            aria-label="Reset transform"
          >
            Reset
          </button>
          {(onDeleteLayer || onDelete) && (
            <button
              type="button"
              className="kala-preview-toolbar-btn delete"
              onClick={(e) => handleLayerDelete(e, layer)}
              title="Delete layer"
              aria-label="Delete layer"
            >
              ✕
            </button>
          )}
        </div>

        {/* Live Feedback Tooltip during active drag */}
        {liveBadge && (
          <div
            className="kala-preview-live-badge"
            style={{
              transform: `translateX(-50%) rotate(-${layerRotation}deg)`,
            }}
          >
            {liveBadge}
          </div>
        )}
      </>
    )
  }

  // Calculate default artwork base size inside stage (e.g. ~140px on 500px stage = 28%)
  const baseSizePercent = 28

  const visibleLayers = hasLayersMode ? (layers || []).filter((l) => l.visible) : []
  const hasAnyActiveLayer = hasLayersMode
    ? visibleLayers.length > 0
    : Boolean(artwork || (textConfig && textConfig.text.trim()))

  const hasArtworkLayer = hasLayersMode
    ? visibleLayers.some((l) => l.type === 'image')
    : Boolean(artwork)
  const hasTextLayer = hasLayersMode
    ? visibleLayers.some((l) => l.type === 'text')
    : Boolean(textConfig && textConfig.text.trim())

  return (
    <div
      ref={containerRef}
      className={`kala-apparel-preview-container ${className}`}
    >
      {/* Upper Badge: View & Guide Indicator */}
      <div className="kala-preview-badge-row">
        <span className="kala-preview-view-pill">
          {view} VIEW
        </span>
        {hasAnyActiveLayer && (
          <span className="kala-preview-live-indicator">
            <span className="kala-preview-live-dot" />
            Live Preview
          </span>
        )}
      </div>

      {/* Main Vector Mockup Base Layer */}
      <div
        className="kala-preview-stage-inner"
        onClick={() => {
          setIsSelected(false)
          onSelectLayer?.(null)
        }}
      >
        <ApparelMockup
          apparelType={apparelType}
          view={view}
          color={color}
          showPrintableArea={showPrintableGuide}
        >
          {hasLayersMode ? (
            // ================================================================
            // Step 22B Phase 3B-2: Interactive Multi-Layer Rendering (Bottom-to-Top)
            // ================================================================
            layers?.map((layer, index) => {
              if (!layer.visible) return null

              const isLayerSelected = layer.id === selectedLayerId
              const layerZIndex = index + 1
              const layerRotation = typeof layer.rotation === 'number' ? layer.rotation : 0

              if (layer.type === 'image') {
                if (!layer.dataUrl || !layer.dataUrl.trim()) return null
                const layerScale = typeof layer.scale === 'number' ? layer.scale : 1.0

                return (
                  <div
                    key={layer.id}
                    ref={isLayerSelected ? selectedLayerElementRef : undefined}
                    className={`kala-preview-artwork-box ${isLayerSelected && activeDrag !== 'none' ? 'dragging' : ''} ${isLayerSelected ? 'selected' : ''}`}
                    style={{
                      left: `${layer.x}%`,
                      top: `${layer.y}%`,
                      width: `${baseSizePercent * layerScale}%`,
                      transform: `translate(-50%, -50%) rotate(${layerRotation}deg)`,
                      transformOrigin: 'center center',
                      zIndex: layerZIndex,
                    }}
                    onPointerDown={(e) => handleLayerMoveStart(e, layer)}
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectLayer?.(layer.id)
                      setIsSelected(true)
                    }}
                    title={isLayerSelected ? "Click to select. Drag to move, resize or rotate." : (layer.name || 'Image Layer')}
                    role="img"
                    aria-label={`Uploaded design: ${layer.name || 'Artwork'}`}
                  >
                    {/* Subtle Dashed Box surrounding active artwork */}
                    <div className="kala-preview-artwork-frame">
                      <img
                        src={layer.dataUrl}
                        alt={layer.name || 'Artwork layer'}
                        className="kala-preview-artwork-img"
                        draggable={false}
                      />
                    </div>

                    {/* Transformation Handles for selected image layer */}
                    {isLayerSelected && isSelected && renderLayerControls(layer, layerRotation)}
                  </div>
                )
              }

              if (layer.type === 'text') {
                if (!layer.text || !layer.text.trim()) return null

                return (
                  <div
                    key={layer.id}
                    ref={isLayerSelected ? selectedLayerElementRef : undefined}
                    className={`kala-preview-text-box ${isLayerSelected ? 'selected' : ''} ${isLayerSelected && activeDrag !== 'none' ? 'dragging' : ''}`}
                    style={{
                      left: `${layer.x}%`,
                      top: `${layer.y}%`,
                      color: layer.color,
                      fontFamily: `"${layer.fontFamily}", sans-serif`,
                      fontSize: `${layer.fontSize}px`,
                      fontWeight: layer.fontWeight,
                      transform: `translate(-50%, -50%) rotate(${layerRotation}deg)`,
                      transformOrigin: 'center center',
                      zIndex: layerZIndex,
                      touchAction: 'none',
                    }}
                    onPointerDown={(e) => handleLayerMoveStart(e, layer)}
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectLayer?.(layer.id)
                      setIsSelected(true)
                    }}
                    title={isLayerSelected ? "Drag to reposition text on apparel" : (layer.name || layer.text)}
                    role="img"
                    aria-label={`Custom text: ${layer.text}`}
                  >
                    {layer.text}

                    {/* Transformation Handles for selected text layer */}
                    {isLayerSelected && isSelected && renderLayerControls(layer, layerRotation)}
                  </div>
                )
              }

              return null
            })
          ) : (
            // ================================================================
            // Legacy Single-Artwork / Text Fallback Mode
            // ================================================================
            <>
              {/* Overlay Artwork Layer */}
              {artwork && (
                <div
                  ref={artworkLayerRef}
                  className={`kala-preview-artwork-box ${activeDrag !== 'none' && activeDrag !== 'moveText' ? 'dragging' : ''} ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${transform.x}%`,
                    top: `${transform.y}%`,
                    width: `${baseSizePercent * transform.scale}%`,
                    transform: `translate(-50%, -50%) rotate(${transform.rotation}deg)`,
                    transformOrigin: 'center center',
                  }}
                  onPointerDown={handleMoveStart}
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsSelected(true)
                  }}
                  title="Click to select. Drag to move, resize or rotate."
                  role="img"
                  aria-label={`Uploaded design: ${artwork.name}`}
                >
                  {/* Subtle Dashed Box surrounding active artwork */}
                  <div className="kala-preview-artwork-frame">
                    <img
                      src={artwork.dataUrl}
                      alt={artwork.name}
                      className="kala-preview-artwork-img"
                      draggable={false}
                    />
                  </div>

                  {/* Transformation Handles (active when selected) */}
                  {isSelected && (
                    <>
                      {/* Top Stem & Rotation Handle */}
                      <div className="kala-preview-rotate-stem" aria-hidden="true" />
                      <button
                        type="button"
                        className={`kala-preview-rotate-handle ${activeDrag === 'rotate' ? 'active' : ''}`}
                        onPointerDown={handleRotateStart}
                        onClick={(e) => e.stopPropagation()}
                        aria-label="Rotate artwork"
                        title="Drag to rotate artwork"
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M21.5 2v6h-6" />
                          <path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                        </svg>
                      </button>

                      {/* 4 Corner Resize Handles */}
                      <div
                        className="kala-preview-resize-handle handle-tl"
                        onPointerDown={handleResizeStart}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize artwork"
                        aria-label="Resize artwork top-left"
                      />
                      <div
                        className="kala-preview-resize-handle handle-tr"
                        onPointerDown={handleResizeStart}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize artwork"
                        aria-label="Resize artwork top-right"
                      />
                      <div
                        className="kala-preview-resize-handle handle-bl"
                        onPointerDown={handleResizeStart}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize artwork"
                        aria-label="Resize artwork bottom-left"
                      />
                      <div
                        className="kala-preview-resize-handle handle-br"
                        onPointerDown={handleResizeStart}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize artwork"
                        aria-label="Resize artwork bottom-right"
                      />

                      {/* Floating Action Toolbar */}
                      <div
                        className="kala-preview-floating-toolbar"
                        style={{
                          transform: `translateX(-50%) rotate(-${transform.rotation}deg)`,
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="kala-preview-toolbar-btn"
                          onClick={handleCenterArtwork}
                          title="Center horizontally"
                          aria-label="Center artwork horizontally"
                        >
                          Center
                        </button>
                        <button
                          type="button"
                          className="kala-preview-toolbar-btn"
                          onClick={handleRotate90}
                          title="Rotate 90 degrees"
                          aria-label="Rotate 90 degrees"
                        >
                          90°
                        </button>
                        <button
                          type="button"
                          className="kala-preview-toolbar-btn"
                          onClick={handleResetClick}
                          title="Reset position and size"
                          aria-label="Reset transform"
                        >
                          Reset
                        </button>
                        {onDelete && (
                          <button
                            type="button"
                            className="kala-preview-toolbar-btn delete"
                            onClick={handleDeleteClick}
                            title="Delete artwork"
                            aria-label="Delete artwork"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      {/* Live Feedback Tooltip during active drag */}
                      {liveBadge && (
                        <div
                          className="kala-preview-live-badge"
                          style={{
                            transform: `translateX(-50%) rotate(-${transform.rotation}deg)`,
                          }}
                        >
                          {liveBadge}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Overlay Custom Typography Layer */}
              {textConfig && textConfig.text.trim() && (
                <div
                  className={`kala-preview-text-box ${activeDrag === 'moveText' ? 'dragging' : ''}`}
                  style={{
                    left: `${textConfig.x}%`,
                    top: `${textConfig.y}%`,
                    color: textConfig.color,
                    fontFamily: `"${textConfig.fontFamily}", sans-serif`,
                    fontSize: `${textConfig.fontSize}px`,
                    fontWeight: textConfig.fontWeight,
                    transform: `translate(-50%, -50%) rotate(${textConfig.rotation || 0}deg)`,
                  }}
                  onPointerDown={handleTextMoveStart}
                  onClick={(e) => e.stopPropagation()}
                  title="Drag to reposition text on apparel"
                  role="img"
                  aria-label={`Custom text: ${textConfig.text}`}
                >
                  {textConfig.text}
                </div>
              )}
            </>
          )}

          {/* Global text drag feedback badge */}
          {activeDrag === 'moveText' && liveBadge && (
            <div
              className="kala-preview-live-badge text-drag-badge"
              style={{
                top: '14px',
                left: '50%',
                transform: 'translateX(-50%)',
              }}
            >
              {liveBadge}
            </div>
          )}
        </ApparelMockup>
      </div>

      {/* Subtle Bottom Helper Hint */}
      <div className="kala-preview-hint">
        {hasArtworkLayer && hasTextLayer
          ? 'Drag artwork or text to reposition • Resize and rotate artwork with handles'
          : hasArtworkLayer
          ? 'Drag to move • Drag corner handles to resize • Drag top handle to rotate'
          : hasTextLayer
          ? 'Drag text on preview to reposition • Edit styling in Typography Tool'
          : 'Upload artwork or add custom text on the right to preview on apparel'}
      </div>
    </div>
  )
}

export default ApparelPreview
