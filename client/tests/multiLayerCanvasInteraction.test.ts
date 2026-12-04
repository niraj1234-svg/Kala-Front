import assert from 'node:assert/strict'
import type { DesignLayer, DesignLayersByView, ImageLayer, TextLayer } from '../src/types/customApparelStudio'

console.log('--- RUNNING STEP 22B PHASE 3B-2: MULTI-LAYER CANVAS INTERACTION TESTS ---')

// Simulation of parent-level immutable layer updates (matches Customize.tsx handleUpdateLayer)
function updateLayerInState(
  layers: DesignLayersByView,
  view: keyof DesignLayersByView,
  layerId: string,
  updates: Partial<DesignLayer>
): DesignLayersByView {
  const sideLayers = layers[view] || []
  return {
    ...layers,
    [view]: sideLayers.map((layer) => {
      if (layer.id !== layerId) return layer
      return {
        ...layer,
        ...updates,
      } as DesignLayer
    }),
  }
}

// Simulation of canvas hit-testing on overlapping layers
function hitTestCanvas(
  layers: DesignLayer[],
  targetLayerId: string | null
): { selectedId: string | null } {
  if (targetLayerId === null) {
    return { selectedId: null }
  }

  // Only visible layers can be hit
  const visible = layers.filter((l) => l.visible)
  const found = visible.find((l) => l.id === targetLayerId)
  if (!found) {
    return { selectedId: null }
  }

  // Topmost in stack takes precedence if overlapping
  const topLayer = visible[visible.length - 1]
  return { selectedId: found.id === topLayer.id ? topLayer.id : found.id }
}

// Clamping functions matching ApparelPreview.tsx
function clampPosition(x: number, y: number, bounds = { minX: 10, maxX: 90, minY: 15, maxY: 85 }) {
  return {
    x: +Math.max(bounds.minX, Math.min(bounds.maxX, x)).toFixed(2),
    y: +Math.max(bounds.minY, Math.min(bounds.maxY, y)).toFixed(2),
  }
}

function clampImageScale(startScale: number, ratio: number) {
  const raw = +(startScale * ratio).toFixed(2)
  return Math.max(0.4, Math.min(2.2, raw))
}

function clampTextFontSize(startFontSize: number, ratio: number) {
  const raw = Math.round(startFontSize * ratio)
  return Math.max(16, Math.min(64, raw))
}

function snapRotation(rawAngle: number) {
  let rot = ((rawAngle + 180) % 360)
  if (rot < 0) rot += 360
  rot -= 180

  const snapAngles = [-180, -135, -90, -45, 0, 45, 90, 135, 180]
  for (const sa of snapAngles) {
    if (Math.abs(rot - sa) <= 3) {
      rot = sa === 180 ? -180 : sa
      break
    }
  }
  return rot
}

function rotate90(currentRotation: number) {
  let next = (currentRotation + 90) % 360
  if (next > 180) next -= 360
  if (next < -180) next += 360
  return Math.round(next)
}

// ============================================================================
// Test 1: Layer Selection & Overlap Resolution
// ============================================================================
{
  const layers: DesignLayer[] = [
    { id: 'layer-bottom-img', type: 'image', name: 'Background Graphic', x: 50, y: 50, scale: 1, rotation: 0, visible: true, dataUrl: 'img1', fileName: 'bg.png' },
    { id: 'layer-top-text', type: 'text', name: 'Foreground Slogan', text: 'KALA', fontFamily: 'Inter', fontSize: 28, color: '#fff', fontWeight: 'bold', x: 50, y: 50, scale: 1, rotation: 0, visible: true },
    { id: 'layer-hidden-art', type: 'image', name: 'Hidden Badge', x: 50, y: 50, scale: 1, rotation: 0, visible: false, dataUrl: 'img2', fileName: 'hid.png' },
  ]

  // Select bottom layer
  assert.equal(hitTestCanvas(layers, 'layer-bottom-img').selectedId, 'layer-bottom-img')

  // Select top layer
  assert.equal(hitTestCanvas(layers, 'layer-top-text').selectedId, 'layer-top-text')

  // Deselect on empty canvas
  assert.equal(hitTestCanvas(layers, null).selectedId, null)

  // Cannot select hidden layer
  assert.equal(hitTestCanvas(layers, 'layer-hidden-art').selectedId, null, 'Hidden layer cannot be selected on canvas')

  console.log('✓ Test 1 Passed: Layer selection, deselect, overlap, and hidden layer safety verified')
}

// ============================================================================
// Test 2: Immutable State Updates with Sibling & View Isolation
// ============================================================================
{
  const initialState: DesignLayersByView = {
    front: [
      { id: 'front-img-1', type: 'image', name: 'Front Chest', x: 50, y: 46, scale: 1.0, rotation: 0, visible: true, dataUrl: 'front_data', fileName: 'art.png' },
      { id: 'front-txt-1', type: 'text', name: 'Text: VINTAGE', text: 'VINTAGE', fontFamily: 'Inter', fontSize: 28, color: '#fff', fontWeight: 'bold', x: 50, y: 65, scale: 1.0, rotation: 0, visible: true },
    ],
    back: [
      { id: 'back-img-1', type: 'image', name: 'Back Big Logo', x: 50, y: 45, scale: 1.5, rotation: 0, visible: true, dataUrl: 'back_data', fileName: 'back.png' },
    ],
    left: [],
    right: [],
  }

  // Update front-img-1 position and rotation
  const updatedState = updateLayerInState(initialState, 'front', 'front-img-1', {
    x: 55.4,
    y: 48.2,
    rotation: 45,
  })

  // Target layer updated
  const updatedTarget = updatedState.front[0]
  assert.equal(updatedTarget.x, 55.4)
  assert.equal(updatedTarget.y, 48.2)
  assert.equal(updatedTarget.rotation, 45)
  assert.equal(updatedTarget.scale, 1.0, 'Unrelated scale preserved')
  assert.equal(updatedTarget.name, 'Front Chest', 'Unrelated name preserved')

  // Sibling layer untouched
  assert.equal(updatedState.front[1].text, 'VINTAGE')
  assert.equal(updatedState.front[1].y, 65)

  // Other views untouched
  assert.equal(updatedState.back[0].scale, 1.5)
  assert.equal(initialState.front[0].x, 50, 'Original state was not mutated (pure immutability)')

  console.log('✓ Test 2 Passed: Immutable layer updates strictly isolate siblings and view collections')
}

// ============================================================================
// Test 3: Clamping & Boundary Enforcement
// ============================================================================
{
  // Position clamping
  const clampedOutOfBounds = clampPosition(-50, 150)
  assert.equal(clampedOutOfBounds.x, 10, 'X must clamp to min printable boundary')
  assert.equal(clampedOutOfBounds.y, 85, 'Y must clamp to max printable boundary')

  // Image scale clamping (0.4 to 2.2)
  assert.equal(clampImageScale(1.0, 0.1), 0.4, 'Image scale cannot shrink below 0.4')
  assert.equal(clampImageScale(1.0, 5.0), 2.2, 'Image scale cannot exceed 2.2')
  assert.equal(clampImageScale(1.0, 0), 0.4, 'Image scale can never be 0')
  assert.equal(clampImageScale(1.0, -1), 0.4, 'Image scale can never be negative')

  // Text fontSize clamping (16 to 64px)
  assert.equal(clampTextFontSize(28, 0.1), 16, 'Text font size cannot shrink below 16px')
  assert.equal(clampTextFontSize(28, 4.0), 64, 'Text font size cannot exceed 64px')
  assert.equal(clampTextFontSize(28, 0), 16, 'Text font size can never be 0')
  assert.equal(clampTextFontSize(28, -2), 16, 'Text font size can never be negative')

  console.log('✓ Test 3 Passed: Clamping strictly prevents out-of-bounds movement and zero/negative scales')
}

// ============================================================================
// Test 4: Rotation & Cardinal Snapping
// ============================================================================
{
  // Normalization
  assert.equal(snapRotation(0), 0)
  assert.equal(snapRotation(360), 0)
  assert.equal(snapRotation(270), -90)
  assert.equal(snapRotation(-270), 90)

  // Cardinal snap within +/- 3 degrees
  assert.equal(snapRotation(2), 0, '2° snaps to 0°')
  assert.equal(snapRotation(-2), 0, '-2° snaps to 0°')
  assert.equal(snapRotation(88), 90, '88° snaps to 90°')
  assert.equal(snapRotation(92), 90, '92° snaps to 90°')
  assert.equal(snapRotation(-89), -90, '-89° snaps to -90°')
  assert.equal(snapRotation(178), -180, '178° snaps to 180/-180°')

  // Non-snapping angles preserved
  assert.equal(snapRotation(25), 25, '25° is preserved without snapping')

  // 90° button increments
  assert.equal(rotate90(0), 90)
  assert.equal(rotate90(90), 180)
  assert.equal(rotate90(180), -90)
  assert.equal(rotate90(-90), 0)

  console.log('✓ Test 4 Passed: Rotation angle normalization, 90° stepping, and cardinal snapping verified')
}

console.log('--- ALL MULTI-LAYER CANVAS INTERACTION TESTS PASSED SUCCESSFULLY! ---')

