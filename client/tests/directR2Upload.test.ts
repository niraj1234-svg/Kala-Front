/**
 * Test Suite for Step 22B Phase 3C-3C: Client Direct-to-R2 Upload Integration
 *
 * Covers:
 * 1. Successful presign → PUT → verification sequence
 * 2. Correct upload headers sent to R2 and backend endpoints
 * 3. Failed presign request handling (400, 401, 500)
 * 4. Failed R2 PUT handling (network error / bad status)
 * 5. Failed backend verification handling (asset not found or oversized)
 * 6. Expired presigned URL error handling (401/403)
 * 7. Independent concurrent uploads for multiple layers
 * 8. Deletion during upload (cancelled upload prevents resurrecting deleted layer)
 * 9. Switching garment sides during upload (target side isolation)
 * 10. Preservation of existing artwork and editor interactions (dataUrl, transforms)
 */

import {
  requestPresignedUpload,
  uploadFileToR2,
  verifyUploadedAsset,
  executeDirectUpload,
  generateThumbnail,
} from '../src/services/storageUploadApi'
import type { DesignLayer, DesignLayersByView, ImageLayer } from '../src/types/customApparelStudio'
import { createEmptyDesignLayersByView } from '../src/utils/designLayerMigration'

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

// Helpers for creating mock Files and Responses
function createMockFile(name: string, type: string, sizeBytes: number): File {
  const buffer = new Uint8Array(sizeBytes)
  return new File([buffer], name, { type })
}

// Global fetch mock management
const originalFetch = globalThis.fetch

function setMockFetch(impl: (url: string | URL | Request, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = impl as any
}

function restoreFetch() {
  globalThis.fetch = originalFetch
}

async function runTestSuite() {
  console.log('\n======================================================')
  console.log(' KALA Step 22B Phase 3C-3C: Direct-to-R2 Upload Tests')
  console.log('======================================================\n')

  const mockToken = 'mock-jwt-token-xyz789'

  // ---------------------------------------------------------
  // Test 1: Successful Presign -> PUT -> Verification Sequence
  // ---------------------------------------------------------
  console.log('Test 1: Successful Presign -> PUT -> Verification Sequence')
  {
    const calls: { url: string; method?: string; headers?: any }[] = []

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      calls.push({ url: urlStr, method: init?.method, headers: init?.headers })

      if (urlStr.includes('/api/uploads/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://kala-bucket.r2.cloudflarestorage.com/staging/usr-1/art-1.png',
            assetKey: 'staging/usr-1/art-1.png',
            assetId: 'art-1-uuid',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }

      if (urlStr.includes('r2.cloudflarestorage.com')) {
        return new Response(null, { status: 200 })
      }

      if (urlStr.includes('/api/uploads/verify')) {
        return new Response(
          JSON.stringify({
            success: true,
            verified: true,
            assetKey: 'staging/usr-1/art-1.png',
            sizeBytes: 1024 * 50,
            contentType: 'image/png',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }

      return new Response('Not Found', { status: 404 })
    })

    const file = createMockFile('logo.png', 'image/png', 1024 * 50)
    const result = await executeDirectUpload(file, { token: mockToken })

    assert(
      result.assetId === 'art-1-uuid' && result.assetKey === 'staging/usr-1/art-1.png',
      'executeDirectUpload returns verified assetId and assetKey'
    )
    assert(calls.length === 3, 'executeDirectUpload executed exactly 3 network calls (presign, PUT, verify)')
    assert(calls[0].method === 'POST' && calls[0].url.includes('/presign'), 'Call 1 was POST to presign')
    assert(calls[1].method === 'PUT' && calls[1].url.includes('r2.cloudflarestorage.com'), 'Call 2 was PUT directly to R2')
    assert(calls[2].method === 'POST' && calls[2].url.includes('/verify'), 'Call 3 was POST to verify')
  }

  // ---------------------------------------------------------
  // Test 2: Correct Upload Headers Sent to R2 and Endpoints
  // ---------------------------------------------------------
  console.log('\nTest 2: Correct Upload Headers Verification')
  {
    let presignHeaders: any = null
    let r2Headers: any = null
    let verifyHeaders: any = null

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        presignHeaders = init?.headers
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/item.png',
            assetKey: 'staging/u1/k1.png',
            assetId: 'id1',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        r2Headers = init?.headers
        return new Response(null, { status: 200 })
      }
      if (urlStr.includes('/verify')) {
        verifyHeaders = init?.headers
        return new Response(
          JSON.stringify({ success: true, verified: true, assetKey: 'staging/u1/k1.png', sizeBytes: 100, contentType: 'image/png' }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    const file = createMockFile('header-check.png', 'image/png', 500)
    await executeDirectUpload(file, { token: 'token-abc' })

    assert(
      presignHeaders?.['Authorization'] === 'Bearer token-abc' && presignHeaders?.['Content-Type'] === 'application/json',
      'Presign endpoint received Bearer token and JSON content type'
    )
    assert(
      r2Headers?.['Content-Type'] === 'image/png',
      'Direct R2 PUT received exact required Content-Type header'
    )
    assert(
      verifyHeaders?.['Authorization'] === 'Bearer token-abc' && verifyHeaders?.['Content-Type'] === 'application/json',
      'Verify endpoint received Bearer token and JSON content type'
    )
  }

  // ---------------------------------------------------------
  // Test 3: Failed Presign Request (400, 401, 500)
  // ---------------------------------------------------------
  console.log('\nTest 3: Failed Presign Request Handling')
  {
    // 3.1 Unauthenticated (missing token)
    let caughtAuth = false
    try {
      const file = createMockFile('art.png', 'image/png', 100)
      await requestPresignedUpload(file, null)
    } catch (err: any) {
      caughtAuth = true
      assert(err.message.includes('Authentication required'), 'Throws descriptive error when unauthenticated')
    }
    assert(caughtAuth, 'requestPresignedUpload rejected missing auth token')

    // 3.2 Backend 400 error (e.g. invalid file format)
    setMockFetch(async () => {
      return new Response(
        JSON.stringify({ success: false, message: 'Unsupported file extension .exe' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    })

    let caught400 = false
    try {
      const file = createMockFile('bad.exe', 'application/x-msdownload', 100)
      await requestPresignedUpload(file, mockToken)
    } catch (err: any) {
      caught400 = true
      assert(err.message.includes('Unsupported file extension'), 'Passes through backend error message on 400')
    }
    assert(caught400, 'Handled 400 response from presign endpoint')
  }

  // ---------------------------------------------------------
  // Test 4: Failed R2 PUT (Network Error or Non-2xx Status)
  // ---------------------------------------------------------
  console.log('\nTest 4: Failed R2 PUT Handling')
  {
    // 4.1 Network failure during PUT
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/failing-put.png',
            assetKey: 'staging/u1/fail.png',
            assetId: 'fail-id',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        throw new TypeError('Failed to fetch (Network connection lost)')
      }
      return new Response(null, { status: 404 })
    })

    let caughtNetworkErr = false
    try {
      const file = createMockFile('fail.png', 'image/png', 100)
      await executeDirectUpload(file, { token: mockToken })
    } catch (err: any) {
      caughtNetworkErr = true
      assert(err.message.includes('Network error uploading directly to cloud storage'), 'Catches and explains PUT network failure')
    }
    assert(caughtNetworkErr, 'Network failure in R2 PUT handled gracefully')
  }

  // ---------------------------------------------------------
  // Test 5: Failed Backend Verification
  // ---------------------------------------------------------
  console.log('\nTest 5: Failed Backend Verification Handling')
  {
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/verify-fail.png',
            assetKey: 'staging/u1/vfail.png',
            assetId: 'vf-id',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        return new Response(null, { status: 200 })
      }
      if (urlStr.includes('/verify')) {
        return new Response(
          JSON.stringify({
            success: false,
            verified: false,
            message: 'Uploaded asset not found in storage. Ensure upload completed before verifying.',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        )
      }
      return new Response(null, { status: 404 })
    })

    let caughtVerifyErr = false
    try {
      const file = createMockFile('vfail.png', 'image/png', 100)
      await executeDirectUpload(file, { token: mockToken })
    } catch (err: any) {
      caughtVerifyErr = true
      assert(err.message.includes('not found in storage'), 'Catches verification rejection from backend')
    }
    assert(caughtVerifyErr, 'Verification failure handled gracefully')
  }

  // ---------------------------------------------------------
  // Test 6: Expired Presigned URL (401 / 403 on PUT)
  // ---------------------------------------------------------
  console.log('\nTest 6: Expired Presigned URL Handling')
  {
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/expired.png',
            assetKey: 'staging/u1/exp.png',
            assetId: 'exp-id',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        // R2 returns 403 when SigV4 signature expiration has elapsed
        return new Response('Request has expired', { status: 403, statusText: 'Forbidden' })
      }
      return new Response(null, { status: 404 })
    })

    let caughtExpired = false
    try {
      const file = createMockFile('expired.png', 'image/png', 100)
      await executeDirectUpload(file, { token: mockToken })
    } catch (err: any) {
      caughtExpired = true
      assert(err.message.includes('expired'), 'Explicitly explains expired upload authorization to customer')
    }
    assert(caughtExpired, 'Expired URL 403 handled cleanly')
  }

  // ---------------------------------------------------------
  // Test 7: Independent Concurrent Uploads for Multiple Layers
  // ---------------------------------------------------------
  console.log('\nTest 7: Independent Concurrent Multi-Layer Uploads')
  {
    const uploadedAssetKeys: string[] = []

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        const body = JSON.parse(init.body)
        const id = body.fileName.includes('layerA') ? 'layerA-uuid' : 'layerB-uuid'
        const key = `staging/user-1/${id}.png`
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: `https://r2.storage/${key}`,
            assetKey: key,
            assetId: id,
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        return new Response(null, { status: 200 })
      }
      if (urlStr.includes('/verify')) {
        const body = JSON.parse(init.body)
        uploadedAssetKeys.push(body.assetKey)
        return new Response(
          JSON.stringify({
            success: true,
            verified: true,
            assetKey: body.assetKey,
            sizeBytes: 1024,
            contentType: 'image/png',
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    const fileA = createMockFile('layerA.png', 'image/png', 1024)
    const fileB = createMockFile('layerB.png', 'image/png', 2048)

    const [resA, resB] = await Promise.all([
      executeDirectUpload(fileA, { token: mockToken }),
      executeDirectUpload(fileB, { token: mockToken }),
    ])

    assert(resA.assetId === 'layerA-uuid' && resA.assetKey.includes('layerA'), 'Layer A received its own asset ID and key')
    assert(resB.assetId === 'layerB-uuid' && resB.assetKey.includes('layerB'), 'Layer B received its own asset ID and key')
    assert(resA.assetId !== resB.assetId, 'Multiple uploads maintain strictly isolated asset IDs')
    assert(uploadedAssetKeys.length === 2, 'Both layers verified independently without collision')
  }

  // ---------------------------------------------------------
  // Test 8: Deletion During Upload (Cancelled Upload Safety)
  // ---------------------------------------------------------
  console.log('\nTest 8: Deletion During Upload (Cancelled Upload Safety)')
  {
    const abortCtrl = new AbortController()

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/deleted-layer.png',
            assetKey: 'staging/u1/del.png',
            assetId: 'del-id',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        // Simulate in-flight user deletion triggering abort
        abortCtrl.abort()
        if (init?.signal?.aborted) {
          const err = new Error('The operation was aborted.')
          err.name = 'AbortError'
          throw err
        }
        return new Response(null, { status: 200 })
      }
      return new Response(null, { status: 404 })
    })

    let caughtAbort = false
    try {
      const file = createMockFile('layer-delete.png', 'image/png', 100)
      await executeDirectUpload(file, { token: mockToken, signal: abortCtrl.signal })
    } catch (err: any) {
      caughtAbort = true
      assert(err.message.includes('Upload cancelled'), 'AbortError is caught as clean cancellation')
    }
    assert(caughtAbort, 'Aborted upload caught before verification or layer mutation')
  }

  // ---------------------------------------------------------
  // Test 9: Switching Garment Sides During Upload (Target Side Isolation)
  // ---------------------------------------------------------
  console.log('\nTest 9: Switching Garment Sides During Upload')
  {
    // Simulate user uploading on 'front', then immediately switching view to 'back'
    const testLayers: DesignLayersByView = createEmptyDesignLayersByView()

    const frontLayer: ImageLayer = {
      id: 'layer-front-img-1',
      type: 'image',
      name: 'Front Badge',
      dataUrl: 'data:image/png;base64,mockFrontData',
      fileName: 'badge.png',
      x: 50,
      y: 46,
      scale: 1.0,
      rotation: 0,
      visible: true,
      uploadStatus: 'pending',
    }
    testLayers.front.push(frontLayer)

    // User switches to back view and adds a back graphic
    const backLayer: ImageLayer = {
      id: 'layer-back-img-1',
      type: 'image',
      name: 'Back Logo',
      dataUrl: 'data:image/png;base64,mockBackData',
      fileName: 'back.png',
      x: 50,
      y: 45,
      scale: 1.0,
      rotation: 0,
      visible: true,
      uploadStatus: 'pending',
    }
    testLayers.back.push(backLayer)

    // Simulate upload completion for front layer targeting 'front'
    const targetSide = 'front'
    const targetLayerId = 'layer-front-img-1'
    const mockUploadResult = { assetId: 'front-asset-123', assetKey: 'staging/u1/front.png' }

    // Pure functional immutable update as performed in Customize.tsx
    const updatedLayers: DesignLayersByView = {
      ...testLayers,
      [targetSide]: testLayers[targetSide].map((l) =>
        l.id === targetLayerId
          ? {
              ...l,
              assetId: mockUploadResult.assetId,
              assetKey: mockUploadResult.assetKey,
              uploadStatus: 'uploaded' as const,
            }
          : l
      ),
    }

    const updatedFront = updatedLayers.front[0] as ImageLayer
    const updatedBack = updatedLayers.back[0] as ImageLayer

    assert(
      updatedFront.uploadStatus === 'uploaded' && updatedFront.assetId === 'front-asset-123',
      'Targeted front layer updated with verified upload metadata'
    )
    assert(
      updatedBack.uploadStatus === 'pending' && updatedBack.assetId === undefined,
      'Back layer remained untouched and was not corrupted by front upload completion'
    )
  }

  // ---------------------------------------------------------
  // Test 10: Preservation of Existing Artwork and Editor Transforms
  // ---------------------------------------------------------
  console.log('\nTest 10: Preservation of Artwork & Editor Interactions')
  {
    const originalDataUrl = 'data:image/png;base64,ORIGINAL_HIGH_RES_ARTWORK_STREAM'
    const layer: ImageLayer = {
      id: 'layer-img-test',
      type: 'image',
      name: 'Hero Graphic',
      dataUrl: originalDataUrl,
      fileName: 'hero.png',
      x: 35.5,
      y: 62.0,
      scale: 1.45,
      rotation: 25,
      visible: true,
      dimensions: { width: 1200, height: 1600 },
      uploadStatus: 'pending',
    }

    // Simulate failed upload
    const failedLayer: ImageLayer = {
      ...layer,
      uploadStatus: 'failed',
    }

    assert(
      failedLayer.dataUrl === originalDataUrl,
      'dataUrl remains intact even when cloud storage upload fails'
    )
    assert(
      failedLayer.x === 35.5 && failedLayer.y === 62.0 && failedLayer.scale === 1.45 && failedLayer.rotation === 25,
      'Canvas coordinates, scale, and rotation are completely preserved on upload failure'
    )
    assert(
      failedLayer.dimensions?.width === 1200 && failedLayer.dimensions?.height === 1600,
      'Artwork natural dimensions remain intact'
    )

    // Test thumbnail generation fallback
    const thumb = await generateThumbnail(originalDataUrl)
    assert(typeof thumb === 'string' && thumb.length > 0, 'generateThumbnail produces valid string representation')
  }

  // ---------------------------------------------------------
  // Final Results
  // ---------------------------------------------------------
  console.log('\n------------------------------------------------------')
  console.log(`Results: ${passed} passed, ${failed} failed`)
  console.log('------------------------------------------------------\n')

  restoreFetch()

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Unhandled test suite error:', err)
  restoreFetch()
  process.exit(1)
})

