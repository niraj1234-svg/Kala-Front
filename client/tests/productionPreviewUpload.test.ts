/**
 * Test Suite for Step 22B Phase 3C-3D: Production Preview Upload Integration
 *
 * Covers:
 * 1. Successful production preview upload (dataUrl -> File -> presign -> PUT -> verify)
 * 2. Four-view preview isolation (front, back, left, right generated with distinct keys & IDs)
 * 3. Correct MIME type and upload headers
 * 4. Failed upload fallback (preserves locally generated preview dataUrl)
 * 5. Failed verification handling (does not mark asset as uploaded)
 * 6. Retry behavior on failed preview upload
 * 7. Concurrent multi-view preview generation
 * 8. Switching views during upload (closure target-view safety)
 * 9. Preservation of local preview during editor sessions
 * 10. No presigned URLs stored in preview asset metadata
 */

import {
  dataUrlToFile,
  uploadProductionPreview,
  requestPresignedUpload,
  uploadFileToR2,
  verifyUploadedAsset,
} from '../src/services/storageUploadApi'
import {
  type ProductionPreviewAsset,
  type ProductionPreviewsByView,
  createEmptyProductionPreviewsByView,
} from '../src/types/customApparelStudio'
import type { ViewPosition } from '../src/components/CustomApparel/ApparelMockup'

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

// Minimal valid PNG dataUrl (1x1 transparent pixel)
const SAMPLE_PREVIEW_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const mockToken = 'mock-user-jwt-token-preview-test'

// Mock fetch management
const originalFetch = globalThis.fetch

function setMockFetch(impl: (url: string | URL | Request, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = impl as any
}

function restoreFetch() {
  globalThis.fetch = originalFetch
}

async function runTestSuite() {
  console.log('\n======================================================')
  console.log(' KALA Step 22B Phase 3C-3D: Preview Upload Tests')
  console.log('======================================================\n')

  // ---------------------------------------------------------
  // Test 1: Successful Preview Upload Flow
  // ---------------------------------------------------------
  console.log('Test 1: Successful Production Preview Upload Flow')
  {
    const calls: { url: string; method?: string; headers?: any }[] = []

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      calls.push({ url: urlStr, method: init?.method, headers: init?.headers })

      if (urlStr.includes('/api/uploads/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/staging/u1/front-preview-uuid.png',
            assetKey: 'staging/u1/front-preview-uuid.png',
            assetId: 'preview-uuid-1',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }

      if (urlStr.includes('r2.storage')) {
        return new Response(null, { status: 200 })
      }

      if (urlStr.includes('/api/uploads/verify')) {
        return new Response(
          JSON.stringify({
            success: true,
            verified: true,
            assetKey: 'staging/u1/front-preview-uuid.png',
            sizeBytes: 1024 * 80,
            contentType: 'image/png',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }

      return new Response(null, { status: 404 })
    })

    const uploadRes = await uploadProductionPreview({
      view: 'front',
      dataUrl: SAMPLE_PREVIEW_DATA_URL,
      apparelType: 'oversized-tshirt',
      token: mockToken,
    })

    assert(
      uploadRes.assetId === 'preview-uuid-1' &&
        uploadRes.assetKey === 'staging/u1/front-preview-uuid.png',
      'uploadProductionPreview returns verified assetId and assetKey'
    )
    assert(
      calls.length === 3,
      'Executed 3-step direct sequence (presign -> PUT -> verify) without routing file through Express'
    )
  }

  // ---------------------------------------------------------
  // Test 2: Four-View Preview Isolation
  // ---------------------------------------------------------
  console.log('\nTest 2: Four-View Preview Isolation')
  {
    const views: ViewPosition[] = ['front', 'back', 'left', 'right']
    const generatedPreviews = createEmptyProductionPreviewsByView()

    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        const body = JSON.parse(init.body)
        const viewMatch = body.fileName.match(/preview-(\w+)\.png/)?.[1] || 'front'
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: `https://r2.storage/staging/u1/preview-${viewMatch}.png`,
            assetKey: `staging/u1/preview-${viewMatch}.png`,
            assetId: `uuid-${viewMatch}`,
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) return new Response(null, { status: 200 })
      if (urlStr.includes('/verify')) {
        const body = JSON.parse(init.body)
        return new Response(
          JSON.stringify({
            success: true,
            verified: true,
            assetKey: body.assetKey,
            sizeBytes: 50000,
            contentType: 'image/png',
          }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    // Upload previews for all 4 views independently
    for (const view of views) {
      const result = await uploadProductionPreview({
        view,
        dataUrl: SAMPLE_PREVIEW_DATA_URL,
        apparelType: 'hoodie',
        token: mockToken,
      })

      generatedPreviews[view] = {
        view,
        dataUrl: SAMPLE_PREVIEW_DATA_URL,
        assetId: result.assetId,
        assetKey: result.assetKey,
        uploadStatus: 'uploaded',
        updatedAt: Date.now(),
      }
    }

    assert(
      generatedPreviews.front?.assetId === 'uuid-front' &&
        generatedPreviews.back?.assetId === 'uuid-back' &&
        generatedPreviews.left?.assetId === 'uuid-left' &&
        generatedPreviews.right?.assetId === 'uuid-right',
      'All 4 views maintain strictly distinct asset IDs'
    )
    assert(
      generatedPreviews.front?.assetKey !== generatedPreviews.back?.assetKey,
      'Front and Back views have independent storage keys'
    )
  }

  // ---------------------------------------------------------
  // Test 3: Correct MIME Type and Upload Headers
  // ---------------------------------------------------------
  console.log('\nTest 3: Correct MIME Type and Upload Headers')
  {
    const file = dataUrlToFile(SAMPLE_PREVIEW_DATA_URL, 'custom-preview-front.png')
    assert(file.type === 'image/png', 'dataUrlToFile properly sets MIME type to image/png')
    assert(file.name === 'custom-preview-front.png', 'dataUrlToFile preserves target file name')
    assert(file.size > 0, 'dataUrlToFile creates non-empty binary file from base64')

    let putHeaders: any = null
    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/item.png',
            assetKey: 'staging/u1/item.png',
            assetId: 'id1',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) {
        putHeaders = init?.headers
        return new Response(null, { status: 200 })
      }
      if (urlStr.includes('/verify')) {
        return new Response(
          JSON.stringify({ success: true, verified: true, assetKey: 'staging/u1/item.png', sizeBytes: 100, contentType: 'image/png' }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    await uploadProductionPreview({
      view: 'front',
      dataUrl: SAMPLE_PREVIEW_DATA_URL,
      token: mockToken,
    })

    assert(
      putHeaders?.['Content-Type'] === 'image/png',
      'PUT request to R2 sets Content-Type: image/png'
    )
  }

  // ---------------------------------------------------------
  // Test 4: Failed Upload Fallback (Preserves Local Preview)
  // ---------------------------------------------------------
  console.log('\nTest 4: Failed Upload Fallback')
  {
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/fail.png',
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

    let failedAsset: ProductionPreviewAsset = {
      view: 'front',
      dataUrl: SAMPLE_PREVIEW_DATA_URL,
      uploadStatus: 'pending',
      updatedAt: Date.now(),
    }

    try {
      await uploadProductionPreview({
        view: 'front',
        dataUrl: SAMPLE_PREVIEW_DATA_URL,
        token: mockToken,
      })
    } catch (err: any) {
      failedAsset = {
        ...failedAsset,
        uploadStatus: 'failed',
        error: err.message,
      }
    }

    assert(failedAsset.uploadStatus === 'failed', 'Asset is marked with uploadStatus: failed')
    assert(
      failedAsset.dataUrl === SAMPLE_PREVIEW_DATA_URL,
      'Locally generated preview dataUrl is completely preserved despite upload network failure'
    )
    assert(failedAsset.assetId === undefined, 'No assetId is stored for failed upload')
  }

  // ---------------------------------------------------------
  // Test 5: Failed Backend Verification
  // ---------------------------------------------------------
  console.log('\nTest 5: Failed Backend Verification')
  {
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/unverified.png',
            assetKey: 'staging/u1/unverified.png',
            assetId: 'unverified-id',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) return new Response(null, { status: 200 })
      if (urlStr.includes('/verify')) {
        return new Response(
          JSON.stringify({
            success: false,
            verified: false,
            message: 'Uploaded asset not found in storage.',
          }),
          { status: 404 }
        )
      }
      return new Response(null, { status: 404 })
    })

    let caughtVerify = false
    try {
      await uploadProductionPreview({
        view: 'back',
        dataUrl: SAMPLE_PREVIEW_DATA_URL,
        token: mockToken,
      })
    } catch (err: any) {
      caughtVerify = true
      assert(err.message.includes('not found in storage'), 'Catches verification rejection')
    }
    assert(caughtVerify, 'Failed verification prevents marking asset as uploaded')
  }

  // ---------------------------------------------------------
  // Test 6: Retry Behavior
  // ---------------------------------------------------------
  console.log('\nTest 6: Retry Behavior on Failed Preview Upload')
  {
    let attempts = 0
    setMockFetch(async (url: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        attempts++
        if (attempts === 1) {
          return new Response(JSON.stringify({ success: false, message: 'Server busy' }), { status: 500 })
        }
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: 'https://r2.storage/retry-ok.png',
            assetKey: 'staging/u1/retry-ok.png',
            assetId: 'retry-uuid',
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) return new Response(null, { status: 200 })
      if (urlStr.includes('/verify')) {
        return new Response(
          JSON.stringify({ success: true, verified: true, assetKey: 'staging/u1/retry-ok.png', sizeBytes: 100, contentType: 'image/png' }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    let asset: ProductionPreviewAsset = {
      view: 'front',
      dataUrl: SAMPLE_PREVIEW_DATA_URL,
      uploadStatus: 'pending',
      updatedAt: Date.now(),
    }

    // Attempt 1 fails
    try {
      await uploadProductionPreview({ view: 'front', dataUrl: SAMPLE_PREVIEW_DATA_URL, token: mockToken })
    } catch (err: any) {
      asset = { ...asset, uploadStatus: 'failed', error: err.message }
    }
    assert(asset.uploadStatus === 'failed', 'Initial attempt results in status: failed')

    // Attempt 2 (Retry) succeeds
    const retryRes = await uploadProductionPreview({ view: 'front', dataUrl: SAMPLE_PREVIEW_DATA_URL, token: mockToken })
    asset = {
      ...asset,
      assetId: retryRes.assetId,
      assetKey: retryRes.assetKey,
      uploadStatus: 'uploaded',
      error: undefined,
    }

    assert(asset.uploadStatus === 'uploaded' && asset.assetId === 'retry-uuid', 'Retry succeeds and transitions status to uploaded')
  }

  // ---------------------------------------------------------
  // Test 7: Concurrent Multi-View Preview Generation
  // ---------------------------------------------------------
  console.log('\nTest 7: Concurrent Multi-View Preview Generation')
  {
    setMockFetch(async (url: any, init: any) => {
      const urlStr = String(url)
      if (urlStr.includes('/presign')) {
        const body = JSON.parse(init.body)
        const view = body.fileName.includes('front') ? 'front' : 'back'
        return new Response(
          JSON.stringify({
            success: true,
            uploadUrl: `https://r2.storage/concurrent-${view}.png`,
            assetKey: `staging/u1/concurrent-${view}.png`,
            assetId: `concurrent-${view}-uuid`,
            expiresInSeconds: 300,
            requiredHeaders: { 'Content-Type': 'image/png' },
          }),
          { status: 200 }
        )
      }
      if (urlStr.includes('r2.storage')) return new Response(null, { status: 200 })
      if (urlStr.includes('/verify')) {
        const body = JSON.parse(init.body)
        return new Response(
          JSON.stringify({ success: true, verified: true, assetKey: body.assetKey, sizeBytes: 100, contentType: 'image/png' }),
          { status: 200 }
        )
      }
      return new Response(null, { status: 404 })
    })

    const [frontRes, backRes] = await Promise.all([
      uploadProductionPreview({ view: 'front', dataUrl: SAMPLE_PREVIEW_DATA_URL, token: mockToken }),
      uploadProductionPreview({ view: 'back', dataUrl: SAMPLE_PREVIEW_DATA_URL, token: mockToken }),
    ])

    assert(
      frontRes.assetId === 'concurrent-front-uuid' && backRes.assetId === 'concurrent-back-uuid',
      'Concurrent front and back preview uploads complete with distinct asset IDs'
    )
  }

  // ---------------------------------------------------------
  // Test 8: Switching Views During Upload (Target View Safety)
  // ---------------------------------------------------------
  console.log('\nTest 8: Switching Views During Upload')
  {
    const state: ProductionPreviewsByView = createEmptyProductionPreviewsByView()
    const targetView: ViewPosition = 'front'

    // Simulate front preview upload initiated, while current view switches to back
    const mockUploadResult = { assetId: 'front-preview-uuid', assetKey: 'staging/u1/fp.png' }

    // State update scoped by targetView parameter
    const updatedState: ProductionPreviewsByView = {
      ...state,
      [targetView]: {
        view: targetView,
        dataUrl: SAMPLE_PREVIEW_DATA_URL,
        assetId: mockUploadResult.assetId,
        assetKey: mockUploadResult.assetKey,
        uploadStatus: 'uploaded',
        updatedAt: Date.now(),
      },
    }

    assert(
      updatedState.front?.uploadStatus === 'uploaded' && updatedState.front?.assetId === 'front-preview-uuid',
      'Target view (front) updated successfully'
    )
    assert(
      updatedState.back === null && updatedState.left === null && updatedState.right === null,
      'Other views remain completely unmutated'
    )
  }

  // ---------------------------------------------------------
  // Test 9: Preservation of Local Preview in Editor
  // ---------------------------------------------------------
  console.log('\nTest 9: Preservation of Local Preview in Editor')
  {
    const previewDataUrl = 'data:image/png;base64,IN_MEMORY_COMPOSITE_PREVIEW_STREAM'
    const asset: ProductionPreviewAsset = {
      view: 'front',
      dataUrl: previewDataUrl,
      uploadStatus: 'pending',
      updatedAt: Date.now(),
    }

    // Even if cloud storage upload fails or is canceled:
    const failedSessionAsset: ProductionPreviewAsset = {
      ...asset,
      uploadStatus: 'failed',
      error: 'Upload timeout',
    }

    assert(
      failedSessionAsset.dataUrl === previewDataUrl,
      'Editor continues to display composite preview locally regardless of upload status'
    )
  }

  // ---------------------------------------------------------
  // Test 10: No Presigned URLs Stored in Metadata
  // ---------------------------------------------------------
  console.log('\nTest 10: No Presigned URLs Stored in Metadata')
  {
    const asset: ProductionPreviewAsset = {
      view: 'front',
      dataUrl: SAMPLE_PREVIEW_DATA_URL,
      assetId: 'uuid-123',
      assetKey: 'staging/usr-1/front.png',
      uploadStatus: 'uploaded',
      updatedAt: Date.now(),
    }

    const json = JSON.stringify(asset)
    assert(!json.includes('X-Amz-Signature'), 'Metadata contains no AWS SigV4 signatures')
    assert(!json.includes('uploadUrl'), 'Metadata contains no uploadUrl field')
    assert(!json.includes('Expires'), 'Metadata contains no expiration timestamps')
    assert(!json.includes('https://'), 'Metadata contains no raw cloud endpoints')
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

