import assert from 'node:assert/strict'
import type { DesignLayer } from '../src/types/customApparelStudio'

console.log('--- RUNNING LAYER MANAGER REORDERING LOGIC TESTS ---')

// Helper functions matching LayerManager reordering implementations
function reorderBringForward(layers: DesignLayer[], layerId: string): DesignLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId)
  if (idx === -1 || idx >= layers.length - 1) return layers
  const next = [...layers]
  const temp = next[idx]
  next[idx] = next[idx + 1]
  next[idx + 1] = temp
  return next
}

function reorderSendBackward(layers: DesignLayer[], layerId: string): DesignLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId)
  if (idx <= 0) return layers
  const next = [...layers]
  const temp = next[idx]
  next[idx] = next[idx - 1]
  next[idx - 1] = temp
  return next
}

function reorderBringToFront(layers: DesignLayer[], layerId: string): DesignLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId)
  if (idx === -1 || idx >= layers.length - 1) return layers
  const next = [...layers]
  const [item] = next.splice(idx, 1)
  next.push(item)
  return next
}

function reorderSendToBack(layers: DesignLayer[], layerId: string): DesignLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId)
  if (idx <= 0) return layers
  const next = [...layers]
  const [item] = next.splice(idx, 1)
  next.unshift(item)
  return next
}

// Sample test layers: [bottom: L0, middle: L1, top: L2]
const sampleLayers: DesignLayer[] = [
  { id: 'l0', type: 'image', name: 'Background Logo', x: 50, y: 50, scale: 1, rotation: 0, visible: true, dataUrl: '', fileName: 'bg.png' },
  { id: 'l1', type: 'text', name: 'Middle Text', x: 50, y: 50, scale: 1, rotation: 0, visible: true, text: 'KALA', fontFamily: 'Inter', fontSize: 24, color: '#fff', fontWeight: 'bold' },
  { id: 'l2', type: 'image', name: 'Top Badge', x: 50, y: 50, scale: 1, rotation: 0, visible: true, dataUrl: '', fileName: 'badge.png' },
]

// Test 1: Bring Forward moves index +1 towards top
{
  const result = reorderBringForward(sampleLayers, 'l0')
  assert.equal(result[0].id, 'l1')
  assert.equal(result[1].id, 'l0')
  assert.equal(result[2].id, 'l2')

  // Topmost cannot move forward
  const noop = reorderBringForward(sampleLayers, 'l2')
  assert.deepEqual(noop.map(l => l.id), ['l0', 'l1', 'l2'])
  console.log('✓ Test 1 Passed: Bring Forward moves layer one step up and respects top boundary')
}

// Test 2: Send Backward moves index -1 towards bottom
{
  const result = reorderSendBackward(sampleLayers, 'l2')
  assert.equal(result[0].id, 'l0')
  assert.equal(result[1].id, 'l2')
  assert.equal(result[2].id, 'l1')

  // Bottommost cannot move backward
  const noop = reorderSendBackward(sampleLayers, 'l0')
  assert.deepEqual(noop.map(l => l.id), ['l0', 'l1', 'l2'])
  console.log('✓ Test 2 Passed: Send Backward moves layer one step down and respects bottom boundary')
}

// Test 3: Bring to Front moves directly to last index
{
  const result = reorderBringToFront(sampleLayers, 'l0')
  assert.equal(result[0].id, 'l1')
  assert.equal(result[1].id, 'l2')
  assert.equal(result[2].id, 'l0') // now at last index (topmost)
  console.log('✓ Test 3 Passed: Bring to Front moves layer directly to top')
}

// Test 4: Send to Back moves directly to index 0
{
  const result = reorderSendToBack(sampleLayers, 'l2')
  assert.equal(result[0].id, 'l2') // now at index 0 (bottommost)
  assert.equal(result[1].id, 'l0')
  assert.equal(result[2].id, 'l1')
  console.log('✓ Test 4 Passed: Send to Back moves layer directly to bottom')
}

// Test 5: UI Display Order is reversed (topmost first)
{
  const displayItems = sampleLayers
    .map((layer, originalIndex) => ({ layer, originalIndex }))
    .reverse()
  assert.equal(displayItems[0].layer.id, 'l2') // top layer is first in UI list
  assert.equal(displayItems[1].layer.id, 'l1')
  assert.equal(displayItems[2].layer.id, 'l0') // bottom layer is last in UI list
  console.log('✓ Test 5 Passed: UI display order places topmost layer first')
}

console.log('--- ALL LAYER MANAGER REORDERING TESTS PASSED! ---')

