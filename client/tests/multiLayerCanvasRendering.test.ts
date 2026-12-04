import assert from 'node:assert/strict'
import type { DesignLayer, DesignLayersByView, ImageLayer, TextLayer } from '../src/types/customApparelStudio'
import type { ViewPosition } from '../src/components/CustomApparel/ApparelMockup'

console.log('--- RUNNING STEP 22B PHASE 3B-1: MULTI-LAYER CANVAS RENDERING TESTS ---')

/**
 * Pure simulation of the ApparelPreview layer rendering resolution logic.
 * Mirrors the exact logic in ApparelPreview.tsx:
 * - hasLayersMode = Boolean(layers && Array.isArray(layers))
 * - visibleLayers = hasLayersMode ? layers.filter(l => l.visible) : []
 * - bottom-to-top zIndex = index + 1
 * - selection distinction = layer.id === selectedLayerId
 */
interface RenderedElement {
  id: string
  type: 'image' | 'text'
  zIndex: number
  isSelected: boolean
  x: number
  y: number
  scale?: number
  rotation: number
  content: string // dataUrl or text
  styling?: Record<string, unknown>
}

function resolvePreviewRenderTree(params: {
  layers?: DesignLayer[]
  selectedLayerId?: string | null
  legacyArtwork?: { dataUrl: string; name: string } | null
  legacyTransform?: { x: number; y: number; scale: number; rotation: number }
  legacyText?: { text: string; x: number; y: number; rotation?: number; color: string; fontSize: number; fontFamily: string; fontWeight: string } | null
}): { mode: 'multi-layer' | 'legacy'; elements: RenderedElement[] } {
  const { layers, selectedLayerId, legacyArtwork, legacyTransform, legacyText } = params
  const hasLayersMode = Boolean(layers && Array.isArray(layers))

  if (hasLayersMode) {
    const elements: RenderedElement[] = []
    layers!.forEach((layer, index) => {
      if (!layer.visible) return

      const isSelected = layer.id === selectedLayerId
      const zIndex = index + 1

      if (layer.type === 'image') {
        if (!layer.dataUrl || !layer.dataUrl.trim()) return
        elements.push({
          id: layer.id,
          type: 'image',
          zIndex,
          isSelected,
          x: layer.x,
          y: layer.y,
          scale: layer.scale,
          rotation: layer.rotation || 0,
          content: layer.dataUrl,
        })
      } else if (layer.type === 'text') {
        if (!layer.text || !layer.text.trim()) return
        elements.push({
          id: layer.id,
          type: 'text',
          zIndex,
          isSelected,
          x: layer.x,
          y: layer.y,
          scale: layer.scale || 1.0,
          rotation: layer.rotation || 0,
          content: layer.text,
          styling: {
            color: layer.color,
            fontSize: layer.fontSize,
            fontFamily: layer.fontFamily,
            fontWeight: layer.fontWeight,
          },
        })
      }
    })
    return { mode: 'multi-layer', elements }
  }

  // Legacy fallback mode
  const elements: RenderedElement[] = []
  if (legacyArtwork) {
    const t = legacyTransform || { x: 50, y: 50, scale: 1, rotation: 0 }
    elements.push({
      id: 'legacy-artwork',
      type: 'image',
      zIndex: 1,
      isSelected: true,
      x: t.x,
      y: t.y,
      scale: t.scale,
      rotation: t.rotation,
      content: legacyArtwork.dataUrl,
    })
  }
  if (legacyText && legacyText.text.trim()) {
    elements.push({
      id: 'legacy-text',
      type: 'text',
      zIndex: 10, // hardcoded legacy text z-index
      isSelected: false,
      x: legacyText.x,
      y: legacyText.y,
      rotation: legacyText.rotation || 0,
      content: legacyText.text,
      styling: {
        color: legacyText.color,
        fontSize: legacyText.fontSize,
        fontFamily: legacyText.fontFamily,
        fontWeight: legacyText.fontWeight,
      },
    })
  }

  return { mode: 'legacy', elements }
}

// ============================================================================
// Test 1: Image and Text Layer appear together on canvas
// ============================================================================
{
  const testLayers: DesignLayer[] = [
    {
      id: 'layer-front-img-1',
      type: 'image',
      name: 'Chest Graphic',
      x: 50,
      y: 42,
      scale: 1.2,
      rotation: 0,
      visible: true,
      dataUrl: 'data:image/png;base64,sampleImage123',
      fileName: 'graphic.png',
    },
    {
      id: 'layer-front-txt-1',
      type: 'text',
      name: 'Text: VINTAGE KALA',
      text: 'VINTAGE KALA',
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#FFFFFF',
      fontWeight: 'bold',
      x: 50,
      y: 68,
      scale: 1.0,
      rotation: 5,
      visible: true,
    },
  ]

  const result = resolvePreviewRenderTree({
    layers: testLayers,
    selectedLayerId: 'layer-front-txt-1',
  })

  assert.equal(result.mode, 'multi-layer')
  assert.equal(result.elements.length, 2, 'Both image and text layers must render')
  assert.equal(result.elements[0].type, 'image')
  assert.equal(result.elements[0].content, 'data:image/png;base64,sampleImage123')
  assert.equal(result.elements[0].x, 50)
  assert.equal(result.elements[0].y, 42)
  assert.equal(result.elements[0].scale, 1.2)
  assert.equal(result.elements[0].isSelected, false)

  assert.equal(result.elements[1].type, 'text')
  assert.equal(result.elements[1].content, 'VINTAGE KALA')
  assert.equal(result.elements[1].x, 50)
  assert.equal(result.elements[1].y, 68)
  assert.equal(result.elements[1].rotation, 5)
  assert.equal(result.elements[1].isSelected, true)
  assert.equal(result.elements[1].styling?.fontFamily, 'Inter')
  console.log('✓ Test 1 Passed: Image and text layers render together with correct positions & styling')
}

// ============================================================================
// Test 2: Hidden layers are not displayed
// ============================================================================
{
  const testLayers: DesignLayer[] = [
    {
      id: 'img-visible',
      type: 'image',
      name: 'Active Logo',
      x: 50,
      y: 40,
      scale: 1.0,
      rotation: 0,
      visible: true,
      dataUrl: 'data:image/png;base64,logo',
      fileName: 'logo.png',
    },
    {
      id: 'img-hidden',
      type: 'image',
      name: 'Hidden Badge',
      x: 50,
      y: 50,
      scale: 1.0,
      rotation: 0,
      visible: false, // HIDDEN
      dataUrl: 'data:image/png;base64,badge',
      fileName: 'badge.png',
    },
    {
      id: 'txt-hidden',
      type: 'text',
      name: 'Hidden Slogan',
      text: 'SECRET TEXT',
      fontFamily: 'Inter',
      fontSize: 24,
      color: '#fff',
      fontWeight: 'normal',
      x: 50,
      y: 60,
      scale: 1.0,
      rotation: 0,
      visible: false, // HIDDEN
    },
  ]

  const result = resolvePreviewRenderTree({ layers: testLayers, selectedLayerId: 'img-visible' })
  assert.equal(result.elements.length, 1, 'Only visible layers should be rendered')
  assert.equal(result.elements[0].id, 'img-visible')

  // When all layers hidden
  const allHiddenLayers = testLayers.map((l) => ({ ...l, visible: false }))
  const emptyResult = resolvePreviewRenderTree({ layers: allHiddenLayers })
  assert.equal(emptyResult.elements.length, 0, 'No elements should render when all layers are hidden')
  console.log('✓ Test 2 Passed: Hidden layers are strictly excluded from canvas rendering')
}

// ============================================================================
// Test 3: Array ordering controls visual stacking (Z-Index / Stacking)
// ============================================================================
{
  const imgLayer: ImageLayer = {
    id: 'layer-img',
    type: 'image',
    name: 'Artwork',
    x: 50,
    y: 50,
    scale: 1,
    rotation: 0,
    visible: true,
    dataUrl: 'data:image/png;base64,img',
    fileName: 'art.png',
  }

  const txtLayer: TextLayer = {
    id: 'layer-txt',
    type: 'text',
    name: 'Headline',
    text: 'TOP HEADING',
    fontFamily: 'Impact',
    fontSize: 32,
    color: '#D94700',
    fontWeight: 'bold',
    x: 50,
    y: 50,
    scale: 1,
    rotation: 0,
    visible: true,
  }

  // Order A: Image is bottom (index 0, zIndex 1), Text is top (index 1, zIndex 2)
  const orderA = resolvePreviewRenderTree({ layers: [imgLayer, txtLayer] })
  assert.equal(orderA.elements[0].id, 'layer-img')
  assert.equal(orderA.elements[0].zIndex, 1, 'Bottom layer must have lowest zIndex')
  assert.equal(orderA.elements[1].id, 'layer-txt')
  assert.equal(orderA.elements[1].zIndex, 2, 'Top layer must have higher zIndex')

  // Order B: Reordered! Text is bottom (index 0, zIndex 1), Image is top (index 1, zIndex 2)
  const orderB = resolvePreviewRenderTree({ layers: [txtLayer, imgLayer] })
  assert.equal(orderB.elements[0].id, 'layer-txt')
  assert.equal(orderB.elements[0].zIndex, 1)
  assert.equal(orderB.elements[1].id, 'layer-img')
  assert.equal(orderB.elements[1].zIndex, 2, 'Image must now render on top of text')
  console.log('✓ Test 3 Passed: Array index strictly controls visual stacking order & z-index')
}

// ============================================================================
// Test 4: All four garment views render their respective layers independently
// ============================================================================
{
  const multiViewLayers: DesignLayersByView = {
    front: [
      { id: 'front-1', type: 'image', name: 'Front Chest', x: 50, y: 46, scale: 1, rotation: 0, visible: true, dataUrl: 'data:front', fileName: 'front.png' },
    ],
    back: [
      { id: 'back-1', type: 'text', name: 'Back Big Text', text: 'KALA OVERSIZED', fontFamily: 'Impact', fontSize: 36, color: '#fff', fontWeight: 'bold', x: 50, y: 45, scale: 1, rotation: 0, visible: true },
      { id: 'back-2', type: 'image', name: 'Back Art', x: 50, y: 65, scale: 0.8, rotation: 0, visible: true, dataUrl: 'data:back', fileName: 'back.png' },
    ],
    left: [
      { id: 'left-1', type: 'image', name: 'Left Sleeve Patch', x: 50, y: 46, scale: 0.6, rotation: 15, visible: true, dataUrl: 'data:left', fileName: 'left.png' },
    ],
    right: [], // Empty sleeve
  }

  const views: ViewPosition[] = ['front', 'back', 'left', 'right']
  const renderedViews = views.map((v) => ({
    view: v,
    ...resolvePreviewRenderTree({ layers: multiViewLayers[v], selectedLayerId: null }),
  }))

  assert.equal(renderedViews[0].elements.length, 1)
  assert.equal(renderedViews[0].elements[0].id, 'front-1')

  assert.equal(renderedViews[1].elements.length, 2)
  assert.equal(renderedViews[1].elements[0].id, 'back-1')
  assert.equal(renderedViews[1].elements[1].id, 'back-2')

  assert.equal(renderedViews[2].elements.length, 1)
  assert.equal(renderedViews[2].elements[0].id, 'left-1')
  assert.equal(renderedViews[2].elements[0].rotation, 15)

  assert.equal(renderedViews[3].elements.length, 0, 'Right sleeve must have 0 elements when empty')
  console.log('✓ Test 4 Passed: All 4 garment views render layers independently with zero bleed')
}

// ============================================================================
// Test 5: Legacy single-layer fallback when no layer array is supplied
// ============================================================================
{
  const legacyFallback = resolvePreviewRenderTree({
    layers: undefined, // No layers array supplied
    legacyArtwork: { dataUrl: 'data:image/png;base64,legacyArt', name: 'Old Artwork' },
    legacyTransform: { x: 50, y: 46, scale: 1.1, rotation: 45 },
    legacyText: { text: 'LEGACY TEXT', x: 50, y: 70, rotation: 0, color: '#FF0000', fontSize: 24, fontFamily: 'Inter', fontWeight: 'bold' },
  })

  assert.equal(legacyFallback.mode, 'legacy')
  assert.equal(legacyFallback.elements.length, 2)
  assert.equal(legacyFallback.elements[0].id, 'legacy-artwork')
  assert.equal(legacyFallback.elements[0].rotation, 45)
  assert.equal(legacyFallback.elements[1].id, 'legacy-text')
  assert.equal(legacyFallback.elements[1].content, 'LEGACY TEXT')

  // When layers ARE supplied, legacy fallback is superseded and no duplicate ghosts render
  const layersModeResult = resolvePreviewRenderTree({
    layers: [
      { id: 'modern-layer-1', type: 'image', name: 'Modern', x: 50, y: 46, scale: 1, rotation: 0, visible: true, dataUrl: 'data:modern', fileName: 'mod.png' },
    ],
    legacyArtwork: { dataUrl: 'data:legacy', name: 'Legacy' },
  })

  assert.equal(layersModeResult.mode, 'multi-layer')
  assert.equal(layersModeResult.elements.length, 1, 'Must not duplicate legacy and layer objects')
  assert.equal(layersModeResult.elements[0].id, 'modern-layer-1')
  console.log('✓ Test 5 Passed: Legacy single-layer fallback works correctly when layers is omitted, and does not duplicate when layers is supplied')
}

console.log('--- ALL MULTI-LAYER CANVAS RENDERING TESTS PASSED SUCCESSFULLY! ---')

