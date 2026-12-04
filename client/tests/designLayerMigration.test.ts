import assert from 'node:assert/strict'
import {
  createEmptyDesignLayersByView,
  generateLayerId,
  migrateLegacyArtworkToLayer,
  migrateLegacyTextToLayer,
  migrateLegacyStateToLayers,
  migrateLegacyNavStateToLayers,
} from '../src/utils/designLayerMigration'
import type { UploadedArtwork } from '../src/components/CustomApparel/DesignUploader'
import type { ArtworkTransform } from '../src/components/CustomApparel/DesignControls'
import type { CustomTextConfig } from '../src/types/customApparelStudio'

console.log('--- RUNNING DESIGN LAYER MIGRATION UNIT TESTS ---')

// Test 1: createEmptyDesignLayersByView creates isolated empty collections
{
  const empty1 = createEmptyDesignLayersByView()
  const empty2 = createEmptyDesignLayersByView()
  assert.deepEqual(empty1, { front: [], back: [], left: [], right: [] })
  assert.notEqual(empty1, empty2)
  assert.notEqual(empty1.front, empty2.front)
  console.log('✓ Test 1 Passed: createEmptyDesignLayersByView creates isolated empty structures')
}

// Test 2: generateLayerId produces stable IDs with seed, and unique IDs without seed
{
  const idWithSeed1 = generateLayerId('image', 'front', 'item-1')
  const idWithSeed2 = generateLayerId('image', 'front', 'item-1')
  assert.equal(idWithSeed1, idWithSeed2)
  assert.equal(idWithSeed1, 'layer-front-image-item-1')

  const idDynamic1 = generateLayerId('text', 'back')
  const idDynamic2 = generateLayerId('text', 'back')
  assert.notEqual(idDynamic1, idDynamic2)
  assert.match(idDynamic1, /^layer-back-text-[a-z0-9]+$/)
  console.log('✓ Test 2 Passed: generateLayerId generates correct reproducible & unique IDs')
}

// Test 3: migrateLegacyArtworkToLayer preserves all fields and handles missing data
{
  const artwork: UploadedArtwork = {
    file: new File([], 'test-graphic.png', { type: 'image/png' }),
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    name: 'test-graphic.png',
    sizeBytes: 1024,
    sizeFormatted: '1.0 KB',
    dimensions: { width: 500, height: 500 },
  }
  const transform: ArtworkTransform = {
    x: 48.5,
    y: 42.1,
    scale: 1.25,
    rotation: 15,
  }

  const layer = migrateLegacyArtworkToLayer(artwork, transform, 'front', 'art-1')
  assert.ok(layer)
  assert.equal(layer?.type, 'image')
  assert.equal(layer?.id, 'layer-front-image-art-1')
  assert.equal(layer?.name, 'test-graphic.png')
  assert.equal(layer?.dataUrl, artwork.dataUrl)
  assert.equal(layer?.fileName, 'test-graphic.png')
  assert.equal(layer?.x, 48.5)
  assert.equal(layer?.y, 42.1)
  assert.equal(layer?.scale, 1.25)
  assert.equal(layer?.rotation, 15)
  assert.equal(layer?.visible, true)
  assert.deepEqual(layer?.dimensions, { width: 500, height: 500 })

  // Does not create empty layer if artwork is null or dataUrl is empty
  assert.equal(migrateLegacyArtworkToLayer(null), null)
  assert.equal(migrateLegacyArtworkToLayer({ ...artwork, dataUrl: '' }), null)
  assert.equal(migrateLegacyArtworkToLayer({ ...artwork, dataUrl: '   ' }), null)
  console.log('✓ Test 3 Passed: migrateLegacyArtworkToLayer preserves artwork data & rejects empty')
}

// Test 4: migrateLegacyTextToLayer preserves typography properties & rejects empty
{
  const textConfig: CustomTextConfig = {
    text: 'KALA STREETWEAR',
    fontFamily: 'Caveat',
    fontSize: 36,
    color: '#D94700',
    fontWeight: 'bold',
    x: 52,
    y: 68,
    rotation: -5,
  }

  const layer = migrateLegacyTextToLayer(textConfig, 'back', 'txt-1')
  assert.ok(layer)
  assert.equal(layer?.type, 'text')
  assert.equal(layer?.id, 'layer-back-text-txt-1')
  assert.equal(layer?.name, 'Text: KALA STREETWEAR')
  assert.equal(layer?.text, 'KALA STREETWEAR')
  assert.equal(layer?.fontFamily, 'Caveat')
  assert.equal(layer?.fontSize, 36)
  assert.equal(layer?.color, '#D94700')
  assert.equal(layer?.fontWeight, 'bold')
  assert.equal(layer?.x, 52)
  assert.equal(layer?.y, 68)
  assert.equal(layer?.scale, 1.0)
  assert.equal(layer?.rotation, -5)
  assert.equal(layer?.visible, true)

  // Rejects null or whitespace text
  assert.equal(migrateLegacyTextToLayer(null), null)
  assert.equal(migrateLegacyTextToLayer({ ...textConfig, text: '' }), null)
  assert.equal(migrateLegacyTextToLayer({ ...textConfig, text: '   ' }), null)
  console.log('✓ Test 4 Passed: migrateLegacyTextToLayer preserves text styling & rejects whitespace')
}

// Test 5: migrateLegacyStateToLayers preserves front/back independence & input immutability
{
  const frontArt: UploadedArtwork = {
    file: new File([], 'front.png', { type: 'image/png' }),
    dataUrl: 'data:image/png;base64,FRONT',
    name: 'front.png',
    sizeBytes: 200,
    sizeFormatted: '200 B',
  }
  const backArt: UploadedArtwork = {
    file: new File([], 'back.png', { type: 'image/png' }),
    dataUrl: 'data:image/png;base64,BACK',
    name: 'back.png',
    sizeBytes: 300,
    sizeFormatted: '300 B',
  }
  const frontText: CustomTextConfig = {
    text: 'FRONT SLOGAN',
    fontFamily: 'Inter',
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
    x: 50,
    y: 70,
    rotation: 0,
  }

  const artworks = {
    front: frontArt,
    back: backArt,
    left: null,
    right: null,
  }
  const transforms = {
    front: { x: 50, y: 46, scale: 1.0, rotation: 0 },
    back: { x: 50, y: 45, scale: 1.2, rotation: 90 },
    left: { x: 50, y: 46, scale: 0.9, rotation: 0 },
    right: { x: 50, y: 46, scale: 0.9, rotation: 0 },
  }
  const texts = {
    front: frontText,
    back: null,
    left: null,
    right: null,
  }

  // Deep freeze input snapshot
  const inputSnapshot = JSON.stringify({ artworks, transforms, texts })

  const migrated = migrateLegacyStateToLayers({ artworks, transforms, texts })

  // Verify immutability of inputs
  assert.equal(JSON.stringify({ artworks, transforms, texts }), inputSnapshot)

  // Verify Front layers: has 1 image and 1 text
  assert.equal(migrated.front.length, 2)
  assert.equal(migrated.front[0].type, 'image')
  assert.equal((migrated.front[0] as any).dataUrl, 'data:image/png;base64,FRONT')
  assert.equal(migrated.front[1].type, 'text')
  assert.equal((migrated.front[1] as any).text, 'FRONT SLOGAN')

  // Verify Back layers: has 1 image, NO text
  assert.equal(migrated.back.length, 1)
  assert.equal(migrated.back[0].type, 'image')
  assert.equal((migrated.back[0] as any).dataUrl, 'data:image/png;base64,BACK')
  assert.equal(migrated.back[0].scale, 1.2)
  assert.equal(migrated.back[0].rotation, 90)

  // Verify Left and Right: 0 layers
  assert.equal(migrated.left.length, 0)
  assert.equal(migrated.right.length, 0)

  console.log('✓ Test 5 Passed: migrateLegacyStateToLayers isolates Front/Back and preserves immutability')
}

// Test 6: migrateLegacyNavStateToLayers supports navigation state from /custom-apparel
{
  const navState = {
    frontArtwork: {
      dataUrl: 'data:image/png;base64,NAVFRONT',
      name: 'chest-logo.png',
    },
    customText: {
      front: {
        text: 'INDEPENDENT',
        fontSize: 30,
        fontFamily: 'Impact',
        color: '#111111',
        fontWeight: 'bold',
        x: 50,
        y: 65,
      },
    },
    backArtwork: {
      dataUrl: 'data:image/png;base64,NAVBACK',
      name: 'back-crest.png',
    },
  }

  const layers = migrateLegacyNavStateToLayers(navState)
  assert.equal(layers.front.length, 2)
  assert.equal(layers.front[0].name, 'chest-logo.png')
  assert.equal((layers.front[1] as any).text, 'INDEPENDENT')
  assert.equal(layers.back.length, 1)
  assert.equal(layers.back[0].name, 'back-crest.png')
  assert.equal(layers.left.length, 0)
  assert.equal(layers.right.length, 0)
  console.log('✓ Test 6 Passed: migrateLegacyNavStateToLayers converts navigation state correctly')
}

console.log('--- ALL 6 UNIT TESTS PASSED SUCCESSFULLY! ---')

