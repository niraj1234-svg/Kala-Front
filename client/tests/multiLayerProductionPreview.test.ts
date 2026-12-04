import assert from 'node:assert/strict'
import type { DesignLayer, ImageLayer, TextLayer } from '../src/types/customApparelStudio'
import {
  prepareProductionPreviewLayers,
  generateProductionPreview,
} from '../src/utils/productionPreviewGenerator'

console.log('--- RUNNING STEP 22B PHASE 3C-2: MULTI-LAYER PRODUCTION PREVIEW TESTS ---')

// --------------------------------------------------------------------------
// Setup Lightweight Mock DOM Canvas & Image for Node Test Environment
// --------------------------------------------------------------------------
interface CanvasCall {
  method: string
  args: any[]
}

class MockCanvasContext {
  calls: CanvasCall[] = []
  fillStyle = '#000000'
  strokeStyle = '#000000'
  lineWidth = 1
  font = '10px sans-serif'
  textAlign = 'start'
  textBaseline = 'alphabetic'
  shadowColor = 'transparent'
  shadowBlur = 0
  shadowOffsetY = 0

  fillRect(...args: any[]) { this.calls.push({ method: 'fillRect', args }) }
  beginPath(...args: any[]) { this.calls.push({ method: 'beginPath', args }) }
  moveTo(...args: any[]) { this.calls.push({ method: 'moveTo', args }) }
  lineTo(...args: any[]) { this.calls.push({ method: 'lineTo', args }) }
  bezierCurveTo(...args: any[]) { this.calls.push({ method: 'bezierCurveTo', args }) }
  arcTo(...args: any[]) { this.calls.push({ method: 'arcTo', args }) }
  closePath(...args: any[]) { this.calls.push({ method: 'closePath', args }) }
  stroke(...args: any[]) { this.calls.push({ method: 'stroke', args }) }
  fill(...args: any[]) { this.calls.push({ method: 'fill', args }) }
  save(...args: any[]) { this.calls.push({ method: 'save', args }) }
  restore(...args: any[]) { this.calls.push({ method: 'restore', args }) }
  translate(...args: any[]) { this.calls.push({ method: 'translate', args }) }
  rotate(...args: any[]) { this.calls.push({ method: 'rotate', args }) }
  scale(...args: any[]) { this.calls.push({ method: 'scale', args }) }
  drawImage(...args: any[]) { this.calls.push({ method: 'drawImage', args }) }
  fillText(...args: any[]) { this.calls.push({ method: 'fillText', args }) }
  createLinearGradient() {
    return {
      addColorStop: () => {},
    }
  }
}

let activeMockContext: MockCanvasContext | null = null

// Mock Image class
class MockImage {
  crossOrigin = ''
  naturalWidth = 400
  naturalHeight = 400
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  private _src = ''

  get src() {
    return this._src
  }

  set src(val: string) {
    this._src = val
    // Simulate async load
    setTimeout(() => {
      if (val.includes('corrupted') || val.includes('fail-image')) {
        this.onerror?.()
      } else {
        this.onload?.()
      }
    }, 5)
  }
}

// Attach mocks to global scope for testing
;(globalThis as any).Image = MockImage
;(globalThis as any).document = {
  createElement: (tagName: string) => {
    if (tagName === 'canvas') {
      activeMockContext = new MockCanvasContext()
      return {
        width: 1000,
        height: 1000,
        getContext: () => activeMockContext,
        toDataURL: (mime: string, quality: number) => `data:image/png;base64,rendered_${mime}_q${quality}`,
      }
    }
    return {}
  },
}

// ==========================================================================
// Test 1: Multiple Image Layers
// ==========================================================================
{
  const img1: ImageLayer = {
    id: 'layer-img-1',
    type: 'image',
    name: 'Logo 1',
    dataUrl: 'data:image/png;base64,img1',
    fileName: 'logo1.png',
    dimensions: { width: 500, height: 500 },
    x: 50,
    y: 35,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const img2: ImageLayer = {
    id: 'layer-img-2',
    type: 'image',
    name: 'Logo 2',
    dataUrl: 'data:image/png;base64,img2',
    fileName: 'logo2.png',
    dimensions: { width: 400, height: 200 }, // 2:1 aspect ratio
    x: 50,
    y: 65,
    scale: 1.2,
    rotation: 15,
    visible: true,
  }

  const prep = prepareProductionPreviewLayers({
    layers: [img1, img2],
    width: 1000,
    height: 1000,
  })

  assert.equal(prep.mode, 'multi-layer')
  assert.equal(prep.operations.length, 2)
  assert.equal(prep.operations[0].layerId, 'layer-img-1')
  assert.equal(prep.operations[0].targetX, 500)
  assert.equal(prep.operations[0].targetY, 350)
  assert.equal(prep.operations[0].drawWidth, 280) // 1000 * 0.28 * 1.0
  assert.equal(prep.operations[0].drawHeight, 280)

  assert.equal(prep.operations[1].layerId, 'layer-img-2')
  assert.equal(prep.operations[1].targetX, 500)
  assert.equal(prep.operations[1].targetY, 650)
  assert.equal(prep.operations[1].rotation, 15)
  assert.equal(prep.operations[1].drawWidth, 336) // 1000 * 0.28 * 1.2
  assert.equal(prep.operations[1].drawHeight, 168) // 336 / 2
  console.log('✓ Test 1: Multiple image layers verified.')
}

// ==========================================================================
// Test 2: Multiple Text Layers
// ==========================================================================
{
  const txt1: TextLayer = {
    id: 'layer-txt-1',
    type: 'text',
    name: 'Title Text',
    text: 'KALA HERITAGE',
    fontFamily: 'Inter',
    fontSize: 32,
    color: '#D94700',
    fontWeight: 'bold',
    x: 50,
    y: 30,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const txt2: TextLayer = {
    id: 'layer-txt-2',
    type: 'text',
    name: 'Subtitle Text',
    text: 'EST. 2026',
    fontFamily: 'Bebas Neue',
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'normal',
    x: 50,
    y: 40,
    scale: 1.0,
    rotation: -5,
    visible: true,
  }

  const prep = prepareProductionPreviewLayers({
    layers: [txt1, txt2],
    width: 1200,
    height: 1200,
  })

  assert.equal(prep.operations.length, 2)
  assert.equal(prep.operations[0].text, 'KALA HERITAGE')
  assert.equal(prep.operations[0].color, '#D94700')
  assert.equal(prep.operations[0].scaledFontSize, Math.round(32 * (1200 / 500))) // 77px

  assert.equal(prep.operations[1].text, 'EST. 2026')
  assert.equal(prep.operations[1].rotation, -5)
  assert.equal(prep.operations[1].scaledFontSize, Math.round(24 * (1200 / 500))) // 58px
  assert.ok(prep.operations[1].font?.includes('Bebas Neue'))
  console.log('✓ Test 2: Multiple text layers verified.')
}

// ==========================================================================
// Test 3: Mixed Image and Text Layers
// ==========================================================================
{
  const img: ImageLayer = {
    id: 'layer-img',
    type: 'image',
    name: 'Emblem',
    dataUrl: 'data:image/png;base64,emblem',
    fileName: 'emblem.png',
    x: 50,
    y: 45,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const txt: TextLayer = {
    id: 'layer-txt',
    type: 'text',
    name: 'Brand Name',
    text: 'KALA',
    fontFamily: 'Inter',
    fontSize: 30,
    color: '#111111',
    fontWeight: 'bold',
    x: 50,
    y: 70,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }

  const prep = prepareProductionPreviewLayers({
    layers: [img, txt],
    width: 1000,
    height: 1000,
  })

  assert.equal(prep.operations.length, 2)
  assert.equal(prep.operations[0].type, 'image')
  assert.equal(prep.operations[1].type, 'text')
  console.log('✓ Test 3: Mixed image and text layers verified.')
}

// ==========================================================================
// Test 4: Correct Stacking Order (Array Index Preservation)
// ==========================================================================
{
  // Test case A: Text below Image
  const txtBottom: TextLayer = {
    id: 'txt-bottom',
    type: 'text',
    name: 'Background Text',
    text: 'BACKGROUND',
    fontFamily: 'Inter',
    fontSize: 20,
    color: '#888888',
    fontWeight: 'normal',
    x: 50,
    y: 50,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const imgTop: ImageLayer = {
    id: 'img-top',
    type: 'image',
    name: 'Foreground Image',
    dataUrl: 'data:image/png;base64,foreground',
    fileName: 'fg.png',
    x: 50,
    y: 50,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }

  const prepA = prepareProductionPreviewLayers({
    layers: [txtBottom, imgTop],
    width: 1000,
    height: 1000,
  })

  assert.equal(prepA.operations[0].layerId, 'txt-bottom', 'Text must render first (bottom)')
  assert.equal(prepA.operations[0].zIndex, 1)
  assert.equal(prepA.operations[1].layerId, 'img-top', 'Image must render second (top)')
  assert.equal(prepA.operations[1].zIndex, 2)

  // Test case B: Image below Text
  const prepB = prepareProductionPreviewLayers({
    layers: [imgTop, txtBottom],
    width: 1000,
    height: 1000,
  })
  assert.equal(prepB.operations[0].layerId, 'img-top', 'Image must render first (bottom)')
  assert.equal(prepB.operations[1].layerId, 'txt-bottom', 'Text must render second (top)')
  console.log('✓ Test 4: Correct stacking order verified.')
}

// ==========================================================================
// Test 5: Hidden and Empty Layers Excluded
// ==========================================================================
{
  const visibleImg: ImageLayer = {
    id: 'visible-img',
    type: 'image',
    name: 'Visible Img',
    dataUrl: 'data:image/png;base64,valid',
    fileName: 'v.png',
    x: 50,
    y: 50,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const hiddenImg: ImageLayer = {
    id: 'hidden-img',
    type: 'image',
    name: 'Hidden Img',
    dataUrl: 'data:image/png;base64,hidden',
    fileName: 'h.png',
    x: 50,
    y: 50,
    scale: 1.0,
    rotation: 0,
    visible: false, // HIDDEN
  }
  const emptyImg: ImageLayer = {
    id: 'empty-img',
    type: 'image',
    name: 'Empty Img',
    dataUrl: '', // EMPTY
    fileName: 'e.png',
    x: 50,
    y: 50,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const whitespaceTxt: TextLayer = {
    id: 'ws-txt',
    type: 'text',
    name: 'Whitespace Text',
    text: '   ', // WHITESPACE
    fontFamily: 'Inter',
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
    x: 50,
    y: 70,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const hiddenTxt: TextLayer = {
    id: 'hidden-txt',
    type: 'text',
    name: 'Hidden Text',
    text: 'VALID TEXT BUT HIDDEN',
    fontFamily: 'Inter',
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
    x: 50,
    y: 70,
    scale: 1.0,
    rotation: 0,
    visible: false, // HIDDEN
  }

  const prep = prepareProductionPreviewLayers({
    layers: [hiddenImg, emptyImg, visibleImg, whitespaceTxt, hiddenTxt],
    width: 1000,
    height: 1000,
  })

  assert.equal(prep.operations.length, 1, 'Only visibleImg should pass filtering')
  assert.equal(prep.operations[0].layerId, 'visible-img')
  console.log('✓ Test 5: Hidden and empty layers excluded.')
}

// ==========================================================================
// Test 6: Center-Based Rotation and Positioning
// ==========================================================================
{
  const layer: ImageLayer = {
    id: 'rotated-layer',
    type: 'image',
    name: 'Rotated Graphic',
    dataUrl: 'data:image/png;base64,rot',
    fileName: 'rot.png',
    dimensions: { width: 300, height: 300 },
    x: 40, // 40% of 1000 = 400px
    y: 60, // 60% of 1000 = 600px
    scale: 1.5,
    rotation: 45, // 45 degrees
    visible: true,
  }

  const prep = prepareProductionPreviewLayers({
    layers: [layer],
    width: 1000,
    height: 1000,
  })

  assert.equal(prep.operations[0].targetX, 400)
  assert.equal(prep.operations[0].targetY, 600)
  assert.equal(prep.operations[0].rotation, 45)
  assert.equal(prep.operations[0].drawWidth, 420) // 1000 * 0.28 * 1.5
  assert.equal(prep.operations[0].drawHeight, 420)
  console.log('✓ Test 6: Center-based rotation and positioning verified.')
}

// ==========================================================================
// Test 7: Independent Four-View Rendering (Front, Back, Left, Right)
// ==========================================================================
async function testFourViewRendering() {
  const frontLayer: ImageLayer = {
    id: 'front-1',
    type: 'image',
    name: 'Front Art',
    dataUrl: 'data:image/png;base64,front',
    x: 50,
    y: 45,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const backLayer: TextLayer = {
    id: 'back-1',
    type: 'text',
    name: 'Back Text',
    text: 'BACK PRINT',
    fontFamily: 'Inter',
    fontSize: 30,
    color: '#FFFFFF',
    fontWeight: 'bold',
    x: 50,
    y: 40,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const leftLayer: ImageLayer = {
    id: 'left-1',
    type: 'image',
    name: 'Left Sleeve Badge',
    dataUrl: 'data:image/png;base64,left',
    x: 50,
    y: 46,
    scale: 0.8,
    rotation: 0,
    visible: true,
  }
  const rightLayer: TextLayer = {
    id: 'right-1',
    type: 'text',
    name: 'Right Sleeve Text',
    text: '07',
    fontFamily: 'Inter',
    fontSize: 28,
    color: '#D94700',
    fontWeight: 'bold',
    x: 50,
    y: 46,
    scale: 0.8,
    rotation: 0,
    visible: true,
  }

  // 1. Front Preview
  const frontUrl = await generateProductionPreview({
    apparelType: 'tshirt',
    view: 'front',
    color: '#111111',
    layers: [frontLayer],
    width: 1000,
    height: 1000,
  })
  assert.ok(frontUrl.startsWith('data:image/png;base64,'))

  // 2. Back Preview
  const backUrl = await generateProductionPreview({
    apparelType: 'tshirt',
    view: 'back',
    color: '#111111',
    layers: [backLayer],
    width: 1000,
    height: 1000,
  })
  assert.ok(backUrl.startsWith('data:image/png;base64,'))

  // 3. Left Sleeve Preview (uses vector contour directly)
  const leftUrl = await generateProductionPreview({
    apparelType: 'tshirt',
    view: 'left',
    color: '#111111',
    layers: [leftLayer],
    width: 1000,
    height: 1000,
  })
  assert.ok(leftUrl.startsWith('data:image/png;base64,'))

  // 4. Right Sleeve Preview
  const rightUrl = await generateProductionPreview({
    apparelType: 'tshirt',
    view: 'right',
    color: '#111111',
    layers: [rightLayer],
    width: 1000,
    height: 1000,
  })
  assert.ok(rightUrl.startsWith('data:image/png;base64,'))
  console.log('✓ Test 7: Independent four-view rendering passed.')
}

// ==========================================================================
// Test 8: Legacy Fallback when layers is Omitted
// ==========================================================================
async function testLegacyFallback() {
  const prep = prepareProductionPreviewLayers({
    artworkDataUrl: 'data:image/png;base64,legacyArt',
    transform: { x: 50, y: 46, scale: 1.0, rotation: 10 },
    textConfig: {
      text: 'LEGACY TEXT',
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#FFFFFF',
      fontWeight: 'bold',
      x: 50,
      y: 72,
      rotation: 0,
    },
    width: 1000,
    height: 1000,
  })

  assert.equal(prep.mode, 'legacy')
  assert.equal(prep.operations.length, 2)
  assert.equal(prep.operations[0].layerId, 'legacy-artwork')
  assert.equal(prep.operations[0].rotation, 10)
  assert.equal(prep.operations[1].layerId, 'legacy-text')
  assert.equal(prep.operations[1].text, 'LEGACY TEXT')

  // Run actual generation with legacy parameters
  const legacyUrl = await generateProductionPreview({
    apparelType: 'tshirt',
    view: 'front',
    color: '#000000',
    artworkDataUrl: 'data:image/png;base64,legacyArt',
    transform: { x: 50, y: 46, scale: 1.0, rotation: 10 },
    textConfig: {
      text: 'LEGACY TEXT',
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#FFFFFF',
      fontWeight: 'bold',
      x: 50,
      y: 72,
      rotation: 0,
    },
  })
  assert.ok(legacyUrl.startsWith('data:image/png;base64,'))
  console.log('✓ Test 8: Legacy fallback verified.')
}

// ==========================================================================
// Test 9: Image-Loading Failure Handling
// ==========================================================================
async function testImageLoadingFailureHandling() {
  const brokenImg: ImageLayer = {
    id: 'broken-img',
    type: 'image',
    name: 'Broken Image',
    dataUrl: 'fail-image-network-timeout',
    x: 50,
    y: 40,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }
  const validTxt: TextLayer = {
    id: 'surviving-txt',
    type: 'text',
    name: 'Valid Text',
    text: 'SURVIVES FAILURE',
    fontFamily: 'Inter',
    fontSize: 26,
    color: '#FFFFFF',
    fontWeight: 'bold',
    x: 50,
    y: 60,
    scale: 1.0,
    rotation: 0,
    visible: true,
  }

  // Must not reject; must gracefully complete and render surviving layers
  const previewUrl = await generateProductionPreview({
    apparelType: 'hoodie',
    view: 'front',
    color: '#111111',
    layers: [brokenImg, validTxt],
    width: 1000,
    height: 1000,
  })

  assert.ok(previewUrl.startsWith('data:image/png;base64,'), 'Preview must resolve successfully even if image fails')
  console.log('✓ Test 9: Image-loading failure handling verified.')
}

// Run async tests
async function runAll() {
  await testFourViewRendering()
  await testLegacyFallback()
  await testImageLoadingFailureHandling()
  console.log('\n--- ALL STEP 22B PHASE 3C-2 PRODUCTION PREVIEW TESTS PASSED SUCCESSFULLY! ---')
}

runAll().catch((err) => {
  console.error('Test suite failed:', err)
  process.exit(1)
})

