import assert from 'node:assert/strict'
import type { DesignLayer, DesignLayersByView, ImageLayer, TextLayer, CustomTextConfig } from '../src/types/customApparelStudio'
import type { UploadedArtwork } from '../src/components/CustomApparel/DesignUploader'
import type { ArtworkTransform } from '../src/components/CustomApparel/DesignControls'
import {
  generateLayerId,
  isLayerValidAndVisible,
  hasAnyVisibleCustomization,
  createEmptyDesignLayersByView,
  DEFAULT_VIEW_TRANSFORMS,
} from '../src/utils/designLayerMigration'

console.log('--- RUNNING STEP 22B PHASE 3B-3: MULTI-IMAGE & MULTI-TEXT CREATION TESTS ---')

// Helper simulating Customize.tsx layer state operations
class CustomizerSimulation {
  layers: DesignLayersByView = createEmptyDesignLayersByView()
  selectedLayerId: string | null = null
  currentPosition: keyof DesignLayersByView = 'front'
  artworks: Record<string, UploadedArtwork | null> = { front: null, back: null, left: null, right: null }
  transforms: Record<string, ArtworkTransform> = {
    front: { ...DEFAULT_VIEW_TRANSFORMS.front },
    back: { ...DEFAULT_VIEW_TRANSFORMS.back },
    left: { ...DEFAULT_VIEW_TRANSFORMS.left },
    right: { ...DEFAULT_VIEW_TRANSFORMS.right },
  }
  texts: Record<string, CustomTextConfig | null> = { front: null, back: null, left: null, right: null }
  errorMessage: string | null = null
  isAddingNewGraphic = false

  get currentLayers(): DesignLayer[] {
    return this.layers[this.currentPosition] || []
  }

  get selectedLayer(): DesignLayer | null {
    return this.currentLayers.find((l) => l.id === this.selectedLayerId) || null
  }

  get activeImageLayer(): ImageLayer | null {
    if (this.selectedLayer?.type === 'image') return this.selectedLayer as ImageLayer
    const images = this.currentLayers.filter((l): l is ImageLayer => l.type === 'image')
    return images.slice(-1)[0] || null
  }

  get activeTextLayer(): TextLayer | null {
    if (this.selectedLayer?.type === 'text') return this.selectedLayer as TextLayer
    const texts = this.currentLayers.filter((l): l is TextLayer => l.type === 'text')
    return texts.slice(-1)[0] || null
  }

  get hasAnyCustomization(): boolean {
    const totalCount = Object.values(this.layers).reduce((acc, side) => acc + (side ? side.length : 0), 0)
    return totalCount > 0 ? hasAnyVisibleCustomization(this.layers) : false
  }

  selectLayer(id: string | null) {
    this.selectedLayerId = id
  }

  handleAddGraphicTrigger() {
    if (this.currentLayers.length >= 6) {
      this.errorMessage = 'Maximum of 6 layers per garment side reached.'
      return false
    }
    this.isAddingNewGraphic = true
    return true
  }

  handleArtworkUpload(artwork: UploadedArtwork, replace = false) {
    const isAddingNew = this.isAddingNewGraphic && !replace
    this.isAddingNewGraphic = false
    const hasExisting = Boolean(this.activeImageLayer)

    if (isAddingNew || !hasExisting) {
      if (this.currentLayers.length >= 6) {
        this.errorMessage = 'Maximum of 6 layers per garment side reached.'
        return null
      }
      const imgCount = this.currentLayers.filter((l) => l.type === 'image').length
      const def = DEFAULT_VIEW_TRANSFORMS[this.currentPosition]
      const stagger = (imgCount % 5) * 3
      const newId = generateLayerId('image', this.currentPosition, Date.now() + imgCount)
      const newLayer: ImageLayer = {
        id: newId,
        type: 'image',
        name: artwork.name.trim() || `Graphic ${imgCount + 1}`,
        dataUrl: artwork.dataUrl,
        fileName: artwork.name,
        dimensions: artwork.dimensions,
        x: Math.min(80, def.x + stagger),
        y: Math.min(80, def.y + stagger),
        scale: def.scale,
        rotation: 0,
        visible: true,
      }
      this.layers[this.currentPosition] = [...this.currentLayers, newLayer]
      this.selectedLayerId = newId
      this.artworks[this.currentPosition] = artwork
      this.transforms[this.currentPosition] = { x: newLayer.x, y: newLayer.y, scale: newLayer.scale, rotation: newLayer.rotation }
      return newLayer
    } else {
      // Replace active
      const target = this.activeImageLayer!
      const updated = {
        ...target,
        dataUrl: artwork.dataUrl,
        fileName: artwork.name,
        name: artwork.name,
        dimensions: artwork.dimensions,
      }
      this.layers[this.currentPosition] = this.currentLayers.map((l) => (l.id === target.id ? updated : l))
      this.artworks[this.currentPosition] = artwork
      return updated
    }
  }

  handleAddText() {
    if (this.currentLayers.length >= 6) {
      this.errorMessage = 'Maximum of 6 layers per garment side reached.'
      return null
    }
    const txtLayers = this.currentLayers.filter((l): l is TextLayer => l.type === 'text')
    const count = txtLayers.length
    const staggeredY = [35, 48, 62, 75, 82][count % 5] || 50
    const newId = generateLayerId('text', this.currentPosition, Date.now() + count)
    const newLayer: TextLayer = {
      id: newId,
      type: 'text',
      name: `Text ${count + 1}`,
      text: count === 0 ? 'YOUR TEXT HERE' : `CUSTOM TEXT ${count + 1}`,
      fontFamily: 'Inter',
      fontSize: 28,
      color: '#FFFFFF',
      fontWeight: 'bold',
      x: 50,
      y: staggeredY,
      scale: 1.0,
      rotation: 0,
      visible: true,
    }
    this.layers[this.currentPosition] = [...this.currentLayers, newLayer]
    this.selectedLayerId = newId
    this.texts[this.currentPosition] = {
      text: newLayer.text,
      fontFamily: newLayer.fontFamily,
      fontSize: newLayer.fontSize,
      color: newLayer.color,
      fontWeight: newLayer.fontWeight,
      x: newLayer.x,
      y: newLayer.y,
      rotation: newLayer.rotation,
    }
    return newLayer
  }

  handleUpdateLayer(layerId: string, updates: Partial<DesignLayer>) {
    this.layers[this.currentPosition] = this.currentLayers.map((l) => {
      if (l.id !== layerId) return l
      return { ...l, ...updates } as DesignLayer
    })
  }

  handleDeleteLayer(layerId: string) {
    const target = this.currentLayers.find((l) => l.id === layerId)
    if (!target) return

    const remaining = this.currentLayers.filter((l) => l.id !== layerId)
    this.layers[this.currentPosition] = remaining
    if (this.selectedLayerId === layerId) {
      this.selectedLayerId = remaining.length > 0 ? remaining[remaining.length - 1].id : null
    }

    if (target.type === 'image') {
      const remainingImages = remaining.filter((l): l is ImageLayer => l.type === 'image')
      if (remainingImages.length > 0) {
        const top = remainingImages[remainingImages.length - 1]
        this.artworks[this.currentPosition] = {
          dataUrl: top.dataUrl,
          name: top.fileName || top.name,
          file: top.file as File,
          sizeBytes: 1024,
          sizeFormatted: '1.0 KB',
          dimensions: top.dimensions,
        }
        this.transforms[this.currentPosition] = { x: top.x, y: top.y, scale: top.scale, rotation: top.rotation }
      } else {
        this.artworks[this.currentPosition] = null
      }
    } else if (target.type === 'text') {
      const remainingTexts = remaining.filter((l): l is TextLayer => l.type === 'text')
      if (remainingTexts.length > 0) {
        const top = remainingTexts[remainingTexts.length - 1]
        this.texts[this.currentPosition] = {
          text: top.text,
          fontFamily: top.fontFamily,
          fontSize: top.fontSize,
          color: top.color,
          fontWeight: top.fontWeight,
          x: top.x,
          y: top.y,
          rotation: top.rotation,
        }
      } else {
        this.texts[this.currentPosition] = null
      }
    }
  }
}

// -------------------------------------------------------------
// Test 1: Independent Multiple Image Creation
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  const img1: UploadedArtwork = {
    file: {} as File,
    dataUrl: 'data:image/png;base64,art1',
    name: 'Logo Front.png',
    sizeBytes: 1024,
    sizeFormatted: '1.0 KB',
  }
  const l1 = studio.handleArtworkUpload(img1)
  assert.ok(l1, 'First image layer should be created')
  assert.equal(studio.currentLayers.length, 1)
  assert.equal(studio.selectedLayerId, l1.id)

  // Upload second image via "＋ Add Graphic" flow
  studio.handleAddGraphicTrigger()
  const img2: UploadedArtwork = {
    file: {} as File,
    dataUrl: 'data:image/png;base64,art2',
    name: 'Badge Front.png',
    sizeBytes: 2048,
    sizeFormatted: '2.0 KB',
  }
  const l2 = studio.handleArtworkUpload(img2)
  assert.ok(l2, 'Second image layer should be created without replacing the first')
  assert.equal(studio.currentLayers.length, 2)
  assert.equal(studio.selectedLayerId, l2.id)
  assert.notEqual(l1.id, l2.id, 'Layers must have unique IDs')
  assert.equal(studio.currentLayers[0].dataUrl, 'data:image/png;base64,art1', 'First image preserved')
  assert.equal(studio.currentLayers[1].dataUrl, 'data:image/png;base64,art2', 'Second image added')

  // Check staggering
  assert.equal(l2.x, l1.x + 3, 'Second image staggered by +3% horizontally')
  console.log('✓ Test 1: Independent multiple image creation passed.')
}

// -------------------------------------------------------------
// Test 2: Independent Multiple Text Creation with Staggered Defaults
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  const t1 = studio.handleAddText()
  assert.ok(t1)
  assert.equal(t1.y, 35, 'First text layer staggered Y position = 35%')
  assert.equal(t1.text, 'YOUR TEXT HERE')

  const t2 = studio.handleAddText()
  assert.ok(t2)
  assert.equal(t2.y, 48, 'Second text layer staggered Y position = 48%')
  assert.equal(t2.text, 'CUSTOM TEXT 2')
  assert.notEqual(t1.id, t2.id, 'Text layers must have unique IDs')
  assert.equal(studio.selectedLayerId, t2.id, 'New text layer is auto-selected')

  const t3 = studio.handleAddText()
  assert.ok(t3)
  assert.equal(t3.y, 62, 'Third text layer staggered Y position = 62%')
  assert.equal(studio.currentLayers.length, 3)
  console.log('✓ Test 2: Independent multiple text creation with staggered positions passed.')
}

// -------------------------------------------------------------
// Test 3: Selected-Layer Editing Isolation
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  const t1 = studio.handleAddText()!
  const t2 = studio.handleAddText()!

  // Select t1 specifically
  studio.selectLayer(t1.id)
  assert.equal(studio.activeTextLayer?.id, t1.id)

  // Update t1
  studio.handleUpdateLayer(t1.id, { text: 'CHANGED TEXT 1', fontSize: 36, color: '#FF0000' })

  // Verify t1 was updated and t2 remains completely untouched
  const updatedT1 = studio.currentLayers.find((l) => l.id === t1.id) as TextLayer
  const untouchedT2 = studio.currentLayers.find((l) => l.id === t2.id) as TextLayer

  assert.equal(updatedT1.text, 'CHANGED TEXT 1')
  assert.equal(updatedT1.fontSize, 36)
  assert.equal(updatedT1.color, '#FF0000')

  assert.equal(untouchedT2.text, 'CUSTOM TEXT 2')
  assert.equal(untouchedT2.fontSize, 28)
  assert.equal(untouchedT2.color, '#FFFFFF')
  console.log('✓ Test 3: Selected-layer editing isolation passed.')
}

// -------------------------------------------------------------
// Test 4: Selection Switching Between Image and Text Layers
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  const img = studio.handleArtworkUpload({
    file: {} as File,
    dataUrl: 'data:image/png;base64,img',
    name: 'Logo.png',
    sizeBytes: 1000,
    sizeFormatted: '1 KB',
  })!
  const txt = studio.handleAddText()!

  // When txt is added, it is selected
  assert.equal(studio.selectedLayerId, txt.id)
  assert.equal(studio.activeTextLayer?.id, txt.id)

  // Switch selection to img
  studio.selectLayer(img.id)
  assert.equal(studio.selectedLayerId, img.id)
  assert.equal(studio.activeImageLayer?.id, img.id)

  // Deselect on canvas
  studio.selectLayer(null)
  assert.equal(studio.selectedLayerId, null)
  // Fallbacks still resolve to topmost
  assert.equal(studio.activeImageLayer?.id, img.id)
  assert.equal(studio.activeTextLayer?.id, txt.id)
  console.log('✓ Test 4: Selection switching between image and text layers passed.')
}

// -------------------------------------------------------------
// Test 5: 6-Layer Limit Enforcement
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  // Add 6 layers
  for (let i = 0; i < 6; i++) {
    const res = studio.handleAddText()
    assert.ok(res, `Layer ${i + 1} should be created`)
  }
  assert.equal(studio.currentLayers.length, 6)

  // Attempt to add 7th text layer
  const t7 = studio.handleAddText()
  assert.equal(t7, null, '7th text layer must be rejected')
  assert.equal(studio.errorMessage, 'Maximum of 6 layers per garment side reached.')

  // Attempt to add graphic
  const canAddGraphic = studio.handleAddGraphicTrigger()
  assert.equal(canAddGraphic, false, 'Add graphic trigger must be rejected when side has 6 layers')
  console.log('✓ Test 5: 6-layer limit enforcement passed.')
}

// -------------------------------------------------------------
// Test 6: Checkout Gating Validation
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  assert.equal(studio.hasAnyCustomization, false, 'Empty customizer must not qualify for checkout')

  // Add a text layer with valid text
  const t1 = studio.handleAddText()!
  assert.equal(studio.hasAnyCustomization, true, 'Visible valid text layer qualifies for checkout')

  // Toggle visibility to hidden
  studio.handleUpdateLayer(t1.id, { visible: false })
  assert.equal(studio.hasAnyCustomization, false, 'Hidden text layer must NOT qualify for checkout')

  // Make visible again but with whitespace-only text
  studio.handleUpdateLayer(t1.id, { visible: true, text: '    ' })
  assert.equal(studio.hasAnyCustomization, false, 'Whitespace-only text layer must NOT qualify for checkout')

  // Add an image layer that is visible
  const img1 = studio.handleArtworkUpload({
    file: {} as File,
    dataUrl: 'data:image/png;base64,data',
    name: 'art.png',
    sizeBytes: 100,
    sizeFormatted: '100 B',
  })!
  assert.equal(studio.hasAnyCustomization, true, 'Visible valid image layer qualifies for checkout')

  // Hide image layer
  studio.handleUpdateLayer(img1.id, { visible: false })
  assert.equal(studio.hasAnyCustomization, false, 'When all layers are hidden/whitespace, checkout must be blocked')
  console.log('✓ Test 6: Checkout gating validation passed.')
}

// -------------------------------------------------------------
// Test 7: Safe Legacy Deletion Fallback
// -------------------------------------------------------------
{
  const studio = new CustomizerSimulation()
  // Add two image layers
  const img1 = studio.handleArtworkUpload({
    file: {} as File,
    dataUrl: 'data:image/png;base64,img1',
    name: 'First.png',
    sizeBytes: 100,
    sizeFormatted: '100 B',
  })!
  studio.handleAddGraphicTrigger()
  const img2 = studio.handleArtworkUpload({
    file: {} as File,
    dataUrl: 'data:image/png;base64,img2',
    name: 'Second.png',
    sizeBytes: 200,
    sizeFormatted: '200 B',
  })!

  assert.equal(studio.currentLayers.length, 2)
  assert.equal(studio.artworks.front?.name, 'Second.png')

  // Delete the top image (img2)
  studio.handleDeleteLayer(img2.id)

  assert.equal(studio.currentLayers.length, 1)
  assert.ok(studio.artworks.front, 'Legacy artwork must NOT be null because img1 remains')
  assert.equal(studio.artworks.front?.name, 'First.png', 'Legacy artwork safely fell back to img1')
  assert.equal(studio.selectedLayerId, img1.id, 'Selection safely reconciled to remaining img1')

  // Now delete img1
  studio.handleDeleteLayer(img1.id)
  assert.equal(studio.currentLayers.length, 0)
  assert.equal(studio.artworks.front, null, 'Legacy artwork is null now that no image layers remain')
  assert.equal(studio.selectedLayerId, null)
  console.log('✓ Test 7: Safe legacy deletion fallback passed.')
}

console.log('ALL STEP 22B PHASE 3B-3 TESTS PASSED SUCCESFULLY!')

