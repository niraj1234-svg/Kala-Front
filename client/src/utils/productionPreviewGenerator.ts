import { type ApparelType, type ViewPosition, isLightColor } from '../components/CustomApparel/ApparelMockup'
import { type ArtworkTransform } from '../components/CustomApparel/DesignControls'
import type { CustomTextConfig, DesignLayer } from '../types/customApparelStudio'

export interface ProductionPreviewParams {
  apparelType: ApparelType
  view: ViewPosition
  color: string
  layers?: DesignLayer[]
  artworkDataUrl?: string
  transform?: ArtworkTransform
  textConfig?: CustomTextConfig | null
  width?: number
  height?: number
}

export interface PreparedLayerDrawOp {
  layerId: string
  type: 'image' | 'text'
  zIndex: number
  targetX: number
  targetY: number
  rotation: number
  // Image specific
  drawWidth?: number
  drawHeight?: number
  dataUrl?: string
  // Text specific
  text?: string
  font?: string
  color?: string
  scaledFontSize?: number
}

/**
 * Pure helper that prepares and calculates the exact sequential layer draw operations.
 * Usable both in preview generation and by automated unit tests.
 */
export function prepareProductionPreviewLayers(params: {
  layers?: DesignLayer[]
  artworkDataUrl?: string
  transform?: ArtworkTransform
  textConfig?: CustomTextConfig | null
  width: number
  height: number
}): { mode: 'multi-layer' | 'legacy'; operations: PreparedLayerDrawOp[] } {
  const { layers, artworkDataUrl, transform, textConfig, width, height } = params
  const hasLayersMode = Boolean(layers && Array.isArray(layers))

  if (hasLayersMode) {
    const operations: PreparedLayerDrawOp[] = []
    const activeLayers = (layers || []).filter((l) => {
      if (!l.visible) return false
      if (l.type === 'image') {
        return typeof l.dataUrl === 'string' && l.dataUrl.trim().length > 0
      }
      if (l.type === 'text') {
        return typeof l.text === 'string' && l.text.trim().length > 0
      }
      return false
    })

    activeLayers.forEach((layer, index) => {
      const targetX = (layer.x / 100) * width
      const targetY = (layer.y / 100) * height
      const rotation = typeof layer.rotation === 'number' ? layer.rotation : 0
      const zIndex = index + 1

      if (layer.type === 'image') {
        const layerScale = typeof layer.scale === 'number' ? layer.scale : 1.0
        const baseSize = width * 0.28 * layerScale
        const aspect =
          layer.dimensions && layer.dimensions.width && layer.dimensions.height
            ? layer.dimensions.width / layer.dimensions.height
            : 1
        let drawWidth = baseSize
        let drawHeight = baseSize / aspect
        if (aspect < 1) {
          drawHeight = baseSize
          drawWidth = baseSize * aspect
        }
        operations.push({
          layerId: layer.id,
          type: 'image',
          zIndex,
          targetX,
          targetY,
          rotation,
          drawWidth,
          drawHeight,
          dataUrl: layer.dataUrl,
        })
      } else if (layer.type === 'text') {
        const scaledFontSize = Math.round(layer.fontSize * (width / 500))
        const fontStyle = layer.fontWeight === 'bold' ? 'bold ' : ''
        const fontFamily = layer.fontFamily || 'Inter'
        operations.push({
          layerId: layer.id,
          type: 'text',
          zIndex,
          targetX,
          targetY,
          rotation,
          text: layer.text.trim(),
          font: `${fontStyle}${scaledFontSize}px "${fontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`,
          color: layer.color || '#FFFFFF',
          scaledFontSize,
        })
      }
    })

    return { mode: 'multi-layer', operations }
  } else {
    // Legacy single-artwork & single-text mode
    const operations: PreparedLayerDrawOp[] = []
    if (artworkDataUrl && transform) {
      const targetX = (transform.x / 100) * width
      const targetY = (transform.y / 100) * height
      const baseSize = width * 0.28 * transform.scale
      operations.push({
        layerId: 'legacy-artwork',
        type: 'image',
        zIndex: 1,
        targetX,
        targetY,
        rotation: transform.rotation || 0,
        drawWidth: baseSize,
        drawHeight: baseSize,
        dataUrl: artworkDataUrl,
      })
    }
    if (textConfig && textConfig.text && textConfig.text.trim()) {
      const targetX = (textConfig.x / 100) * width
      const targetY = (textConfig.y / 100) * height
      const scaledFontSize = Math.round(textConfig.fontSize * (width / 500))
      const fontStyle = textConfig.fontWeight === 'bold' ? 'bold ' : ''
      operations.push({
        layerId: 'legacy-text',
        type: 'text',
        zIndex: operations.length + 1,
        targetX,
        targetY,
        rotation: textConfig.rotation || 0,
        text: textConfig.text.trim(),
        font: `${fontStyle}${scaledFontSize}px "${textConfig.fontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`,
        color: textConfig.color,
        scaledFontSize,
      })
    }
    return { mode: 'legacy', operations }
  }
}

/**
 * Generates a high-resolution production preview PNG combining the apparel mockup
 * with customer layers (or legacy artwork/typography) at exact coordinates, scale and rotation.
 */
export async function generateProductionPreview({
  apparelType,
  view,
  color,
  layers,
  artworkDataUrl,
  transform,
  textConfig,
  width = 1000,
  height = 1000,
}: ProductionPreviewParams): Promise<string> {
  return new Promise((resolve) => {
    try {
      if (typeof document === 'undefined') {
        resolve(artworkDataUrl || '')
        return
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')

      if (!ctx) {
        resolve(artworkDataUrl || '')
        return
      }

      // 1. Clean Studio Background
      ctx.fillStyle = '#FAF9F6'
      ctx.fillRect(0, 0, width, height)

      const hasLayersMode = Boolean(layers && Array.isArray(layers))

      // Helper to render layers and resolve composite dataUrl
      const renderLayersAndFinish = async () => {
        try {
          if (hasLayersMode) {
            // ================================================================
            // MULTI-LAYER MODE: Sequential Bottom-to-Top Rendering
            // ================================================================
            const activeLayers = (layers || []).filter((l) => {
              if (!l.visible) return false
              if (l.type === 'image') {
                return typeof l.dataUrl === 'string' && l.dataUrl.trim().length > 0
              }
              if (l.type === 'text') {
                return typeof l.text === 'string' && l.text.trim().length > 0
              }
              return false
            })

            // Preload all visible image assets in parallel
            const imageLoadPromises = activeLayers.map((layer) => {
              if (layer.type !== 'image' || !layer.dataUrl) {
                return Promise.resolve<HTMLImageElement | null>(null)
              }
              return new Promise<HTMLImageElement | null>((resolveImg) => {
                try {
                  const img = new Image()
                  img.crossOrigin = 'anonymous'
                  img.onload = () => resolveImg(img)
                  img.onerror = () => {
                    console.warn(`[productionPreviewGenerator] Failed loading image layer: ${layer.name || layer.id}`)
                    resolveImg(null)
                  }
                  img.src = layer.dataUrl
                } catch {
                  resolveImg(null)
                }
              })
            })

            const loadedImages = await Promise.all(imageLoadPromises)

            // Render active layers sequentially (index 0 is at bottom, last index at top)
            for (let i = 0; i < activeLayers.length; i++) {
              const layer = activeLayers[i]

              if (layer.type === 'image') {
                const artImg = loadedImages[i]
                if (!artImg) continue

                try {
                  ctx.save()
                  const targetX = (layer.x / 100) * width
                  const targetY = (layer.y / 100) * height
                  const layerScale = typeof layer.scale === 'number' ? layer.scale : 1.0
                  const baseSize = width * 0.28 * layerScale
                  const naturalAspect =
                    artImg.naturalWidth && artImg.naturalHeight
                      ? artImg.naturalWidth / artImg.naturalHeight
                      : 1

                  let drawWidth = baseSize
                  let drawHeight = baseSize / naturalAspect
                  if (naturalAspect < 1) {
                    drawHeight = baseSize
                    drawWidth = baseSize * naturalAspect
                  }

                  ctx.translate(targetX, targetY)
                  const rotation = typeof layer.rotation === 'number' ? layer.rotation : 0
                  if (rotation) {
                    ctx.rotate((rotation * Math.PI) / 180)
                  }
                  ctx.drawImage(artImg, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
                  ctx.restore()
                } catch (err) {
                  console.warn(`[productionPreviewGenerator] Failed drawing image layer ${layer.id}:`, err)
                }
              } else if (layer.type === 'text') {
                try {
                  ctx.save()
                  const targetX = (layer.x / 100) * width
                  const targetY = (layer.y / 100) * height
                  const scaledFontSize = Math.round(layer.fontSize * (width / 500))
                  const fontStyle = layer.fontWeight === 'bold' ? 'bold ' : ''
                  const fontFamily = layer.fontFamily || 'Inter'
                  ctx.font = `${fontStyle}${scaledFontSize}px "${fontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
                  ctx.fillStyle = layer.color || '#FFFFFF'
                  ctx.textAlign = 'center'
                  ctx.textBaseline = 'middle'
                  ctx.translate(targetX, targetY)
                  const rotation = typeof layer.rotation === 'number' ? layer.rotation : 0
                  if (rotation) {
                    ctx.rotate((rotation * Math.PI) / 180)
                  }
                  ctx.fillText(layer.text.trim(), 0, 0)
                  ctx.restore()
                } catch (err) {
                  console.warn(`[productionPreviewGenerator] Failed drawing text layer ${layer.id}:`, err)
                }
              }
            }

            resolve(canvas.toDataURL('image/png', 0.95))
          } else {
            // ================================================================
            // LEGACY SINGLE-ARTWORK / TEXT FALLBACK MODE
            // ================================================================
            const drawTextLayer = () => {
              if (textConfig && textConfig.text && textConfig.text.trim()) {
                try {
                  ctx.save()
                  const targetX = (textConfig.x / 100) * width
                  const targetY = (textConfig.y / 100) * height
                  const scaledFontSize = Math.round(textConfig.fontSize * (width / 500))
                  const fontStyle = textConfig.fontWeight === 'bold' ? 'bold ' : ''
                  ctx.font = `${fontStyle}${scaledFontSize}px "${textConfig.fontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
                  ctx.fillStyle = textConfig.color
                  ctx.textAlign = 'center'
                  ctx.textBaseline = 'middle'
                  ctx.translate(targetX, targetY)
                  if (textConfig.rotation) {
                    ctx.rotate((textConfig.rotation * Math.PI) / 180)
                  }
                  ctx.fillText(textConfig.text.trim(), 0, 0)
                  ctx.restore()
                } catch (err) {
                  console.warn('[productionPreviewGenerator] Failed drawing text layer:', err)
                }
              }
            }

            if (artworkDataUrl && transform) {
              const artImg = new Image()
              artImg.crossOrigin = 'anonymous'
              artImg.onload = () => {
                try {
                  ctx.save()
                  const targetX = (transform.x / 100) * width
                  const targetY = (transform.y / 100) * height
                  const baseSize = width * 0.28 * transform.scale
                  const naturalAspect =
                    artImg.naturalWidth && artImg.naturalHeight
                      ? artImg.naturalWidth / artImg.naturalHeight
                      : 1

                  let drawWidth = baseSize
                  let drawHeight = baseSize / naturalAspect
                  if (naturalAspect < 1) {
                    drawHeight = baseSize
                    drawWidth = baseSize * naturalAspect
                  }

                  ctx.translate(targetX, targetY)
                  ctx.rotate((transform.rotation * Math.PI) / 180)
                  ctx.drawImage(artImg, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)
                  ctx.restore()
                } catch (err) {
                  console.warn('[productionPreviewGenerator] Failed drawing artwork image:', err)
                }
                drawTextLayer()
                resolve(canvas.toDataURL('image/png', 0.95))
              }
              artImg.onerror = () => {
                drawTextLayer()
                resolve(canvas.toDataURL('image/png', 0.95))
              }
              artImg.src = artworkDataUrl
            } else {
              drawTextLayer()
              resolve(canvas.toDataURL('image/png', 0.95))
            }
          }
        } catch (err) {
          console.error('[productionPreviewGenerator] Error rendering layers:', err)
          resolve(artworkDataUrl || '')
        }
      }

      // Garment Mockup Rendering:
      // Side views (left & right) use vector silhouette; front & back attempt PNG with vector fallback
      if (view === 'left' || view === 'right') {
        drawGarmentMockup(ctx, apparelType, view, color, width, height)
        renderLayersAndFinish()
      } else {
        const isBlack = color === 'black' || color === '#18181B' || color.toLowerCase().includes('black')
        const colorKey = isBlack ? 'black' : 'white'
        const viewKey = view === 'front' ? 'front' : 'back'
        const typeKey = apparelType.toLowerCase().includes('hoodie')
          ? 'hoodie'
          : apparelType.toLowerCase().includes('jersey')
          ? 'jersey'
          : 'tshirt'
        const mockupSrc = `/mockups/${typeKey}-${colorKey}-${viewKey}.png`

        const mockupImg = new Image()
        mockupImg.crossOrigin = 'anonymous'
        mockupImg.onload = () => {
          try {
            ctx.drawImage(mockupImg, 0, 0, width, height)
            renderLayersAndFinish()
          } catch {
            drawGarmentMockup(ctx, apparelType, view, color, width, height)
            renderLayersAndFinish()
          }
        }
        mockupImg.onerror = () => {
          drawGarmentMockup(ctx, apparelType, view, color, width, height)
          renderLayersAndFinish()
        }
        mockupImg.src = mockupSrc
      }
    } catch {
      resolve(artworkDataUrl || '')
    }
  })
}

/**
 * Draws the vector contours of the plain garment onto the 2D canvas context
 */
function drawGarmentMockup(
  ctx: CanvasRenderingContext2D,
  apparelType: ApparelType,
  view: ViewPosition,
  color: string,
  w: number,
  h: number
) {
  const isLight = isLightColor(color)
  const seamStroke = isLight ? '#C5CAD1' : '#2D3748'
  const shadowAlpha = isLight ? 0.12 : 0.40

  ctx.save()
  // Scale canvas context to 500x500 reference vector coordinate system
  ctx.scale(w / 500, h / 500)

  // Soft garment drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.12)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 12

  // Silhouette Path
  ctx.beginPath()

  if (apparelType === 'tshirt') {
    if (view === 'front') {
      ctx.moveTo(175, 68)
      ctx.bezierCurveTo(195, 95, 305, 95, 325, 68)
      ctx.lineTo(425, 115)
      ctx.lineTo(375, 198)
      ctx.lineTo(330, 174)
      ctx.lineTo(335, 432)
      ctx.arcTo(335, 440, 326, 440, 5)
      ctx.lineTo(174, 440)
      ctx.arcTo(165, 440, 165, 432, 5)
      ctx.lineTo(170, 174)
      ctx.lineTo(125, 198)
      ctx.lineTo(75, 115)
      ctx.closePath()
    } else if (view === 'back') {
      ctx.moveTo(175, 64)
      ctx.bezierCurveTo(210, 75, 290, 75, 325, 64)
      ctx.lineTo(425, 115)
      ctx.lineTo(375, 198)
      ctx.lineTo(330, 174)
      ctx.lineTo(335, 432)
      ctx.arcTo(335, 440, 326, 440, 5)
      ctx.lineTo(174, 440)
      ctx.arcTo(165, 440, 165, 432, 5)
      ctx.lineTo(170, 174)
      ctx.lineTo(125, 198)
      ctx.lineTo(75, 115)
      ctx.closePath()
    } else {
      // Side view
      ctx.moveTo(215, 68)
      ctx.bezierCurveTo(230, 68, 250, 78, 275, 88)
      ctx.lineTo(320, 180)
      ctx.lineTo(275, 220)
      ctx.lineTo(260, 175)
      ctx.lineTo(275, 432)
      ctx.lineTo(194, 440)
      ctx.lineTo(180, 170)
      ctx.closePath()
    }
  } else if (apparelType === 'hoodie') {
    ctx.moveTo(180, 78)
    ctx.lineTo(215, 48)
    ctx.bezierCurveTo(235, 44, 265, 44, 285, 48)
    ctx.lineTo(320, 78)
    ctx.lineTo(435, 125)
    ctx.lineTo(395, 240)
    ctx.lineTo(345, 200)
    ctx.lineTo(345, 420)
    ctx.lineTo(155, 420)
    ctx.lineTo(155, 200)
    ctx.lineTo(105, 240)
    ctx.lineTo(65, 125)
    ctx.closePath()
  } else {
    // Jersey
    ctx.moveTo(180, 65)
    ctx.lineTo(250, 115)
    ctx.lineTo(320, 65)
    ctx.lineTo(420, 110)
    ctx.lineTo(375, 190)
    ctx.lineTo(332, 165)
    ctx.lineTo(336, 435)
    ctx.lineTo(172, 442)
    ctx.lineTo(168, 165)
    ctx.lineTo(125, 190)
    ctx.lineTo(80, 110)
    ctx.closePath()
  }

  // Fill Base Garment Color
  ctx.fillStyle = color
  ctx.fill()

  // Reset shadow for inner strokes and shading
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  ctx.strokeStyle = seamStroke
  ctx.lineWidth = 1.4
  ctx.stroke()

  // Subtle Torso Contour Shade
  const gradient = ctx.createLinearGradient(0, 0, 500, 0)
  gradient.addColorStop(0, `rgba(0, 0, 0, ${shadowAlpha})`)
  gradient.addColorStop(0.2, 'rgba(0, 0, 0, 0.02)')
  gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)')
  gradient.addColorStop(0.8, 'rgba(0, 0, 0, 0.02)')
  gradient.addColorStop(1, `rgba(0, 0, 0, ${shadowAlpha})`)
  ctx.fillStyle = gradient
  ctx.fill()

  // Collar Outline for Front T-Shirt
  if (apparelType === 'tshirt' && view === 'front') {
    ctx.beginPath()
    ctx.moveTo(175, 68)
    ctx.bezierCurveTo(200, 102, 300, 102, 325, 68)
    ctx.bezierCurveTo(305, 84, 195, 84, 175, 68)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = seamStroke
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  // Hood for Hoodie
  if (apparelType === 'hoodie') {
    ctx.beginPath()
    ctx.moveTo(195, 82)
    ctx.bezierCurveTo(195, 40, 230, 24, 250, 24)
    ctx.bezierCurveTo(270, 24, 305, 40, 305, 82)
    ctx.bezierCurveTo(285, 96, 215, 96, 195, 82)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = seamStroke
    ctx.lineWidth = 1.6
    ctx.stroke()
  }

  ctx.restore()
}
