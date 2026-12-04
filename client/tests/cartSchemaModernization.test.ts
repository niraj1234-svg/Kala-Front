/**
 * Test Suite for Step 22B Phase 3C-4B: Cart & Checkout Schema Modernization
 *
 * Scenarios Tested:
 * 1. Four-view layer serialization preserves all layers and metadata across views
 * 2. Multi-image and multi-text layers retained in cart customization
 * 3. Stacking order (array index) and visibility preserved across all views
 * 4. Cloudflare R2 references (assetId, assetKey) preserved without any presigned URLs
 * 5. Small thumbnail persistence (raw multi-MB base64 dataUrls stripped, preventing quota overflow)
 * 6. Stable cart item identity and equality (areCartItemsEqual uses designId and layer comparison)
 * 7. Legacy cart item rehydration and backward compatibility (preserves legacy fields and comparison)
 * 8. Ready-made catalog product behavior remains unchanged (standard merging and equality)
 * 9. Pending/failed upload checkout gating (isDesignProductionReady validates completeness)
 * 10. Storage quota simulation: 5 multi-layer items serialize to < 150KB, ensuring zero localStorage QuotaExceededError
 */

import {
  type DesignLayersByView,
  type ImageLayer,
  type TextLayer,
  type StoredPreviewsByView,
  sanitizeLayersForStorage,
  isDesignProductionReady,
  areDesignLayersEqual,
  generateDesignIdentifier,
} from '../src/types/customApparelStudio'
import {
  areCartItemsEqual,
  mergeCartItems,
  type CartItem,
} from '../src/context/CartContext'

let passed = 0
let failed = 0

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passed++
    console.log(`  ✓ PASS: ${testName}`)
  } else {
    failed++
    console.error(`  ✗ FAIL: ${testName}${detail ? ` — ${detail}` : ''}`)
  }
}

// Sample 1x1 png thumbnail
const MOCK_THUMBNAIL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
// Simulated 2MB base64 string
const HEAVY_BASE64_DATA_URL = 'data:image/png;base64,' + 'A'.repeat(2 * 1024 * 1024)

async function runTests() {
  console.log('\n--- Step 22B Phase 3C-4B: Cart & Checkout Schema Modernization Test Suite ---')

  // =========================================================================
  // Test 1: Four-view layer serialization preserves all layers and metadata
  // =========================================================================
  console.log('\nScenario 1: Four-view layer serialization preserves all layers and metadata')
  {
    const mockLayers: DesignLayersByView = {
      front: [
        {
          id: 'layer-front-img-1',
          type: 'image',
          name: 'Front Logo',
          x: 50,
          y: 40,
          scale: 1.2,
          rotation: 0,
          visible: true,
          locked: false,
          fileName: 'front-logo.png',
          thumbnailUrl: MOCK_THUMBNAIL,
          dataUrl: HEAVY_BASE64_DATA_URL,
          assetId: 'asset-front-1',
          assetKey: 'staging/user1/asset-front-1.png',
          uploadStatus: 'uploaded',
        },
      ],
      back: [
        {
          id: 'layer-back-txt-1',
          type: 'text',
          name: 'Back Slogan',
          text: 'ROOTED IN BIHAR',
          fontFamily: 'Inter',
          fontSize: 32,
          color: '#FFFFFF',
          fontWeight: 'bold',
          x: 50,
          y: 30,
          scale: 1.0,
          rotation: 0,
          visible: true,
        },
      ],
      left: [
        {
          id: 'layer-left-img-1',
          type: 'image',
          name: 'Sleeve Badge Left',
          x: 45,
          y: 50,
          scale: 0.8,
          rotation: -10,
          visible: true,
          fileName: 'sleeve-l.png',
          thumbnailUrl: MOCK_THUMBNAIL,
          dataUrl: HEAVY_BASE64_DATA_URL,
          assetId: 'asset-left-1',
          assetKey: 'staging/user1/asset-left-1.png',
          uploadStatus: 'uploaded',
        },
      ],
      right: [
        {
          id: 'layer-right-img-1',
          type: 'image',
          name: 'Sleeve Badge Right',
          x: 55,
          y: 50,
          scale: 0.8,
          rotation: 10,
          visible: true,
          fileName: 'sleeve-r.png',
          thumbnailUrl: MOCK_THUMBNAIL,
          dataUrl: HEAVY_BASE64_DATA_URL,
          assetId: 'asset-right-1',
          assetKey: 'staging/user1/asset-right-1.png',
          uploadStatus: 'uploaded',
        },
      ],
    }

    const sanitized = sanitizeLayersForStorage(mockLayers)

    assert(sanitized.front.length === 1, 'Front view preserved 1 layer')
    assert(sanitized.back.length === 1, 'Back view preserved 1 layer')
    assert(sanitized.left.length === 1, 'Left view preserved 1 layer')
    assert(sanitized.right.length === 1, 'Right view preserved 1 layer')

    const frontImg = sanitized.front[0] as any
    assert(frontImg.id === 'layer-front-img-1' && frontImg.name === 'Front Logo', 'Layer ID and name preserved')
    assert(frontImg.x === 50 && frontImg.y === 40 && frontImg.scale === 1.2, 'Transforms (x, y, scale) preserved')
    assert(frontImg.assetId === 'asset-front-1' && frontImg.assetKey === 'staging/user1/asset-front-1.png', 'Cloudflare R2 keys preserved')
  }

  // =========================================================================
  // Test 2: Multi-image and multi-text layers retained in cart customization
  // =========================================================================
  console.log('\nScenario 2: Multi-image and multi-text layers retained in cart customization')
  {
    const multiLayers: DesignLayersByView = {
      front: [
        {
          id: 'img-1',
          type: 'image',
          name: 'Main Graphic',
          x: 50,
          y: 40,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'graphic.png',
          assetKey: 'staging/u1/graphic.png',
          uploadStatus: 'uploaded',
          dataUrl: MOCK_THUMBNAIL,
        },
        {
          id: 'img-2',
          type: 'image',
          name: 'Sponsor Logo',
          x: 75,
          y: 20,
          scale: 0.5,
          rotation: 5,
          visible: true,
          fileName: 'sponsor.png',
          assetKey: 'staging/u1/sponsor.png',
          uploadStatus: 'uploaded',
          dataUrl: MOCK_THUMBNAIL,
        },
        {
          id: 'txt-1',
          type: 'text',
          name: 'Top Header',
          text: 'PATNA SQUAD',
          fontFamily: 'Impact',
          fontSize: 36,
          color: '#FF4400',
          fontWeight: 'bold',
          x: 50,
          y: 15,
          scale: 1.0,
          rotation: 0,
          visible: true,
        },
        {
          id: 'txt-2',
          type: 'text',
          name: 'Sub-Text',
          text: 'EST. 2026',
          fontFamily: 'Courier New',
          fontSize: 18,
          color: '#AAAAAA',
          fontWeight: 'normal',
          x: 50,
          y: 70,
          scale: 1.0,
          rotation: 0,
          visible: true,
        },
      ],
      back: [],
      left: [],
      right: [],
    }

    const sanitized = sanitizeLayersForStorage(multiLayers)
    assert(sanitized.front.length === 4, 'All 4 layers (2 images, 2 texts) preserved on front view')

    const types = sanitized.front.map((l) => l.type)
    assert(types.filter((t) => t === 'image').length === 2, '2 image layers retained')
    assert(types.filter((t) => t === 'text').length === 2, '2 text layers retained')

    const txt1 = sanitized.front.find((l) => l.id === 'txt-1') as TextLayer
    assert(txt1.text === 'PATNA SQUAD' && txt1.fontFamily === 'Impact' && txt1.color === '#FF4400', 'Text typography fully preserved')
  }

  // =========================================================================
  // Test 3: Stacking order (array index) and visibility preserved
  // =========================================================================
  console.log('\nScenario 3: Stacking order (array index) and visibility preserved')
  {
    const orderedLayers: DesignLayersByView = {
      front: [
        {
          id: 'layer-bottom',
          type: 'image',
          name: 'Background Graphic',
          x: 50,
          y: 50,
          scale: 1.5,
          rotation: 0,
          visible: true,
          fileName: 'bg.png',
          dataUrl: MOCK_THUMBNAIL,
        },
        {
          id: 'layer-middle',
          type: 'text',
          name: 'Hidden Text Draft',
          text: 'DRAFT ONLY',
          fontFamily: 'Inter',
          fontSize: 24,
          color: '#999999',
          fontWeight: 'normal',
          x: 50,
          y: 60,
          scale: 1.0,
          rotation: 0,
          visible: false, // Hidden
        },
        {
          id: 'layer-top',
          type: 'image',
          name: 'Foreground Badge',
          x: 50,
          y: 40,
          scale: 0.6,
          rotation: 12,
          visible: true,
          fileName: 'badge.png',
          dataUrl: MOCK_THUMBNAIL,
        },
      ],
      back: [],
      left: [],
      right: [],
    }

    const sanitized = sanitizeLayersForStorage(orderedLayers)
    assert(sanitized.front[0].id === 'layer-bottom', 'Stacking order 0 (bottom) maintained')
    assert(sanitized.front[1].id === 'layer-middle', 'Stacking order 1 (middle) maintained')
    assert(sanitized.front[2].id === 'layer-top', 'Stacking order 2 (top) maintained')
    assert(sanitized.front[1].visible === false, 'Layer visibility: false preserved in serialization')
    assert(sanitized.front[0].visible === true, 'Layer visibility: true preserved in serialization')
  }

  // =========================================================================
  // Test 4: R2 references (assetId, assetKey) preserved without presigned URLs
  // =========================================================================
  console.log('\nScenario 4: Cloudflare R2 references preserved without presigned URLs')
  {
    const mockLayers: DesignLayersByView = {
      front: [
        {
          id: 'img-r2',
          type: 'image',
          name: 'Cloud Logo',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'logo.png',
          assetId: '550e8400-e29b-41d4-a716-446655440000',
          assetKey: 'staging/usr_4829/550e8400-e29b-41d4-a716-446655440000.png',
          uploadStatus: 'uploaded',
          thumbnailUrl: MOCK_THUMBNAIL,
          dataUrl: MOCK_THUMBNAIL,
        },
      ],
      back: [],
      left: [],
      right: [],
    }

    const mockPreviews: StoredPreviewsByView = {
      front: {
        view: 'front',
        assetId: 'preview-uuid-999',
        assetKey: 'staging/usr_4829/previews/preview-front-999.png',
        thumbnailUrl: MOCK_THUMBNAIL,
        uploadStatus: 'uploaded',
        updatedAt: Date.now(),
      },
    }

    const sanitized = sanitizeLayersForStorage(mockLayers)
    const serializedJson = JSON.stringify({ layers: sanitized, previews: mockPreviews })

    assert(serializedJson.includes('staging/usr_4829/550e8400-e29b-41d4-a716-446655440000.png'), 'Artwork assetKey preserved')
    assert(serializedJson.includes('staging/usr_4829/previews/preview-front-999.png'), 'Preview assetKey preserved')

    // Ensure no presigned URLs or credential leaks are stored
    assert(!serializedJson.includes('X-Amz-Signature'), 'No presigned signature serialized')
    assert(!serializedJson.includes('X-Amz-Credential'), 'No presigned credential serialized')
    assert(!serializedJson.includes('uploadUrl'), 'No uploadUrl property serialized')
  }

  // =========================================================================
  // Test 5: Small thumbnail persistence (raw multi-MB base64 dataUrls stripped)
  // =========================================================================
  console.log('\nScenario 5: Small thumbnail persistence (multi-MB base64 stripped)')
  {
    const heavyLayers: DesignLayersByView = {
      front: [
        {
          id: 'heavy-img-1',
          type: 'image',
          name: 'Heavy High-Res Graphic',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'huge.png',
          thumbnailUrl: MOCK_THUMBNAIL, // Small 100-byte thumbnail
          dataUrl: HEAVY_BASE64_DATA_URL, // 2MB string
          assetId: 'asset-heavy-1',
          assetKey: 'staging/u1/heavy.png',
          uploadStatus: 'uploaded',
        },
      ],
      back: [],
      left: [],
      right: [],
    }

    const inMemorySize = JSON.stringify(heavyLayers).length
    assert(inMemorySize > 2 * 1024 * 1024, `In-memory raw layer exceeds 2MB (${Math.round(inMemorySize / 1024)} KB)`)

    const sanitized = sanitizeLayersForStorage(heavyLayers)
    const sanitizedSize = JSON.stringify(sanitized).length

    assert(sanitizedSize < 2000, `Sanitized layer payload is lightweight (${sanitizedSize} bytes, < 2KB)`)
    assert((sanitized.front[0] as any).dataUrl === MOCK_THUMBNAIL, 'High-res base64 was replaced by thumbnail')
  }

  // =========================================================================
  // Test 6: Stable cart item identity and equality
  // =========================================================================
  console.log('\nScenario 6: Stable cart item identity and equality')
  {
    const baseLayers: DesignLayersByView = {
      front: [
        {
          id: 'l1',
          type: 'image',
          name: 'Artwork A',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'art-a.png',
          assetKey: 'staging/u1/art-a.png',
          dataUrl: MOCK_THUMBNAIL,
        },
      ],
      back: [],
      left: [],
      right: [],
    }

    const designId1 = generateDesignIdentifier({
      apparelType: 'classic-tee',
      color: 'Black',
      layers: baseLayers,
    })

    const designId2 = generateDesignIdentifier({
      apparelType: 'classic-tee',
      color: 'Black',
      layers: baseLayers,
    })

    assert(designId1 === designId2, 'generateDesignIdentifier is deterministic for identical parameters')

    const itemA: CartItem = {
      id: `item-${designId1}-m`,
      productId: 'custom-classic-tee',
      name: 'Custom Classic Tee',
      image: MOCK_THUMBNAIL,
      price: 799,
      size: 'M',
      color: 'Black',
      quantity: 1,
      customization: {
        schemaVersion: 2,
        designId: designId1,
        layers: baseLayers,
      },
    }

    const itemB: CartItem = {
      id: `item-${designId2}-m`,
      productId: 'custom-classic-tee',
      name: 'Custom Classic Tee',
      image: MOCK_THUMBNAIL,
      price: 799,
      size: 'M',
      color: 'Black',
      quantity: 2,
      customization: {
        schemaVersion: 2,
        designId: designId2,
        layers: baseLayers,
      },
    }

    assert(areCartItemsEqual(itemA, itemB), 'areCartItemsEqual matches identical designId and product specs')

    // Different size -> Should not be equal
    const itemDifferentSize: CartItem = { ...itemB, size: 'XL' }
    assert(!areCartItemsEqual(itemA, itemDifferentSize), 'areCartItemsEqual returns false for different sizes')

    // Different rotation -> Different designId and structural inequality
    const modifiedLayers: DesignLayersByView = {
      front: [{ ...baseLayers.front[0], rotation: 45 }],
      back: [],
      left: [],
      right: [],
    }
    const designIdModified = generateDesignIdentifier({
      apparelType: 'classic-tee',
      color: 'Black',
      layers: modifiedLayers,
    })

    const itemModified: CartItem = {
      ...itemB,
      customization: {
        schemaVersion: 2,
        designId: designIdModified,
        layers: modifiedLayers,
      },
    }

    assert(designId1 !== designIdModified, 'Changing layer rotation generates distinct designId')
    assert(!areCartItemsEqual(itemA, itemModified), 'areCartItemsEqual returns false for modified layer properties')
    assert(!areDesignLayersEqual(baseLayers, modifiedLayers), 'areDesignLayersEqual detects transform differences')
  }

  // =========================================================================
  // Test 7: Legacy cart item rehydration and backward compatibility
  // =========================================================================
  console.log('\nScenario 7: Legacy cart item rehydration and backward compatibility')
  {
    const legacyItem1: CartItem = {
      productId: 'custom-oversized-tee',
      name: 'KALA Custom Oversized Tee',
      image: 'https://cdn.kala.in/mockups/legacy-front.png',
      price: 899,
      size: 'L',
      color: 'Off-White',
      quantity: 1,
      customization: {
        frontText: 'VINTAGE KALA',
        frontFontSize: 24,
        position: 'front',
        artworkUrl: 'https://cdn.kala.in/artworks/art-1.png',
        artwork: { x: 50, y: 50, scale: 1.0, rotation: 0 },
      },
    }

    const legacyItem2: CartItem = {
      productId: 'custom-oversized-tee',
      name: 'KALA Custom Oversized Tee',
      image: 'https://cdn.kala.in/mockups/legacy-front.png',
      price: 899,
      size: 'L',
      color: 'Off-White',
      quantity: 2,
      customization: {
        frontText: 'VINTAGE KALA',
        frontFontSize: 24,
        position: 'front',
        artworkUrl: 'https://cdn.kala.in/artworks/art-1.png',
        artwork: { x: 50, y: 50, scale: 1.0, rotation: 0 },
      },
    }

    assert(areCartItemsEqual(legacyItem1, legacyItem2), 'Legacy cart items equal comparison succeeds without schemaVersion/layers')

    const merged = mergeCartItems([legacyItem1], [legacyItem2])
    assert(merged.length === 1, 'Merging identical legacy items combines quantity into single row')
    assert(merged[0].quantity === 3, 'Combined quantity is 3')

    // Different legacy text -> Not equal
    const legacyItemDifferentText: CartItem = {
      ...legacyItem2,
      customization: { ...legacyItem2.customization, frontText: 'MODERN KALA' },
    }
    assert(!areCartItemsEqual(legacyItem1, legacyItemDifferentText), 'Legacy items with different text remain distinct rows')
  }

  // =========================================================================
  // Test 8: Ready-made catalog product behavior remains unchanged
  // =========================================================================
  console.log('\nScenario 8: Ready-made catalog product behavior remains unchanged')
  {
    const catalogItemA: CartItem = {
      productId: 'kala-relentless-hoodie',
      name: 'Relentless Heavyweight Hoodie',
      image: '/assets/relentless-hoodie.png',
      price: 1999,
      size: 'M',
      color: 'Black',
      quantity: 1,
    }

    const catalogItemB: CartItem = {
      productId: 'kala-relentless-hoodie',
      name: 'Relentless Heavyweight Hoodie',
      image: '/assets/relentless-hoodie.png',
      price: 1999,
      size: 'M',
      color: 'Black',
      quantity: 2,
    }

    const catalogItemC: CartItem = {
      productId: 'kala-relentless-hoodie',
      name: 'Relentless Heavyweight Hoodie',
      image: '/assets/relentless-hoodie.png',
      price: 1999,
      size: 'XL',
      color: 'Black',
      quantity: 1,
    }

    assert(areCartItemsEqual(catalogItemA, catalogItemB), 'Identical catalog items match')
    assert(!areCartItemsEqual(catalogItemA, catalogItemC), 'Different sizes do not match')

    const merged = mergeCartItems([catalogItemA], [catalogItemB, catalogItemC])
    assert(merged.length === 2, 'Catalog merge creates 2 line items for distinct sizes')
    assert(merged[0].quantity === 3, 'Matching size quantity merged (1 + 2 = 3)')
    assert(merged[1].quantity === 1, 'Distinct size kept separate (qty = 1)')
  }

  // =========================================================================
  // Test 9: Pending/failed upload checkout gating (isDesignProductionReady)
  // =========================================================================
  console.log('\nScenario 9: Pending/failed upload checkout gating')
  {
    // Case 9A: Upload actively pending
    const pendingLayers: DesignLayersByView = {
      front: [
        {
          id: 'l-pending',
          type: 'image',
          name: 'Artwork In Progress',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'art.png',
          dataUrl: MOCK_THUMBNAIL,
          uploadStatus: 'pending',
        },
      ],
      back: [],
      left: [],
      right: [],
    }
    const resPending = isDesignProductionReady(pendingLayers)
    assert(!resPending.ready, 'Pending upload marks design as not production ready')
    assert(resPending.reason?.includes('in progress'), 'Returns informative in-progress reason')

    // Case 9B: Upload failed
    const failedLayers: DesignLayersByView = {
      front: [
        {
          id: 'l-failed',
          type: 'image',
          name: 'Failed Graphic',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'art.png',
          dataUrl: MOCK_THUMBNAIL,
          uploadStatus: 'failed',
        },
      ],
      back: [],
      left: [],
      right: [],
    }
    const resFailed = isDesignProductionReady(failedLayers)
    assert(!resFailed.ready, 'Failed upload marks design as not production ready')

    // Case 9C: Upload failed on HIDDEN layer -> Should NOT block production
    const hiddenFailedLayers: DesignLayersByView = {
      front: [
        {
          id: 'l-hidden-failed',
          type: 'image',
          name: 'Hidden Layer',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: false, // Hidden
          fileName: 'hidden.png',
          dataUrl: MOCK_THUMBNAIL,
          uploadStatus: 'failed',
        },
      ],
      back: [],
      left: [],
      right: [],
    }
    const resHidden = isDesignProductionReady(hiddenFailedLayers)
    assert(resHidden.ready, 'Failed upload on hidden layer does not block production readiness')

    // Case 9D: Valid uploaded layers and previews
    const readyLayers: DesignLayersByView = {
      front: [
        {
          id: 'l-ready',
          type: 'image',
          name: 'Verified Logo',
          x: 50,
          y: 50,
          scale: 1.0,
          rotation: 0,
          visible: true,
          fileName: 'verified.png',
          assetId: 'uuid-1',
          assetKey: 'staging/u1/uuid-1.png',
          uploadStatus: 'uploaded',
          dataUrl: MOCK_THUMBNAIL,
        },
      ],
      back: [],
      left: [],
      right: [],
    }
    const readyPreviews: StoredPreviewsByView = {
      front: {
        view: 'front',
        assetId: 'prev-uuid-1',
        assetKey: 'staging/u1/preview-1.png',
        uploadStatus: 'uploaded',
        updatedAt: Date.now(),
      },
    }
    const resReady = isDesignProductionReady(readyLayers, readyPreviews as any)
    assert(resReady.ready, 'Verified artwork and preview pass production readiness')
  }

  // =========================================================================
  // Test 10: Storage quota simulation (5 multi-layer items in localStorage)
  // =========================================================================
  console.log('\nScenario 10: Storage quota simulation for 5 multi-layer items in localStorage')
  {
    const items: CartItem[] = []

    for (let i = 1; i <= 5; i++) {
      const layers: DesignLayersByView = {
        front: [
          {
            id: `img-${i}`,
            type: 'image',
            name: `Graphic ${i}`,
            x: 50,
            y: 40,
            scale: 1.1,
            rotation: i * 5,
            visible: true,
            fileName: `artwork-${i}.png`,
            thumbnailUrl: MOCK_THUMBNAIL,
            assetId: `asset-${i}`,
            assetKey: `staging/u1/asset-${i}.png`,
            uploadStatus: 'uploaded',
            dataUrl: HEAVY_BASE64_DATA_URL, // In-memory heavy base64
          },
        ],
        back: [
          {
            id: `txt-${i}`,
            type: 'text',
            name: `Slogan ${i}`,
            text: `KALA EDITION #${i}`,
            fontFamily: 'Inter',
            fontSize: 28,
            color: '#111111',
            fontWeight: 'bold',
            x: 50,
            y: 50,
            scale: 1.0,
            rotation: 0,
            visible: true,
          },
        ],
        left: [],
        right: [],
      }

      const sanitizedLayers = sanitizeLayersForStorage(layers)

      const storedPreviews: StoredPreviewsByView = {
        front: {
          view: 'front',
          assetId: `preview-front-${i}`,
          assetKey: `staging/u1/preview-front-${i}.png`,
          thumbnailUrl: MOCK_THUMBNAIL,
          uploadStatus: 'uploaded',
          updatedAt: Date.now(),
        },
        back: {
          view: 'back',
          assetId: `preview-back-${i}`,
          assetKey: `staging/u1/preview-back-${i}.png`,
          thumbnailUrl: MOCK_THUMBNAIL,
          uploadStatus: 'uploaded',
          updatedAt: Date.now(),
        },
      }

      const designId = generateDesignIdentifier({
        apparelType: 'classic-tee',
        color: 'Black',
        layers: sanitizedLayers,
        previewAssets: storedPreviews,
      })

      items.push({
        id: `item-${designId}-m`,
        productId: 'custom-classic-tee',
        name: `Custom Tee #${i}`,
        image: MOCK_THUMBNAIL, // Lightweight thumbnail
        price: 799,
        size: 'M',
        color: 'Black',
        quantity: 1,
        customization: {
          schemaVersion: 2,
          designId,
          layers: sanitizedLayers,
          previewAssets: storedPreviews,
          productionReady: true,
          position: 'front & back',
          artworkUrl: MOCK_THUMBNAIL,
          previewUrl: MOCK_THUMBNAIL,
        },
      })
    }

    const serializedCart = JSON.stringify(items)
    const totalBytes = new TextEncoder().encode(serializedCart).length
    const totalKB = +(totalBytes / 1024).toFixed(2)

    console.log(`  -> 5 multi-layer customized cart items serialized size: ${totalKB} KB`)

    assert(
      totalBytes < 150 * 1024,
      '5 multi-layer customized cart items occupy < 150KB (safe for 5MB localStorage quota)',
      `Actual: ${totalKB} KB`
    )

    // Verify round-trip parse fidelity
    const parsed = JSON.parse(serializedCart)
    assert(parsed.length === 5, 'Parsed cart retains all 5 items')
    assert(parsed[0].customization.schemaVersion === 2, 'Preserves schemaVersion: 2')
    assert(parsed[0].customization.layers.front.length === 1, 'Preserves serialized front layer')
    assert(parsed[0].customization.layers.back.length === 1, 'Preserves serialized back layer')
    assert(parsed[0].customization.previewAssets.front.assetKey.startsWith('staging/'), 'Preserves front preview assetKey')
  }

  // =========================================================================
  // Summary
  // =========================================================================
  console.log('\n======================================================')
  console.log(`  Tests Passed: ${passed}`)
  console.log(`  Tests Failed: ${failed}`)
  console.log('======================================================')

  if (failed > 0) {
    process.exit(1)
  }
}

runTests().catch((err) => {
  console.error('Test execution error:', err)
  process.exit(1)
})

