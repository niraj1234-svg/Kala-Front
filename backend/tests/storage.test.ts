/**
 * Test Suite for KALA Multi-Layer Custom Apparel: Cloudflare R2 Backend Storage Foundation
 *
 * Covers:
 * 1. Missing environment variables error handling in getS3Client()
 * 2. Presigned URL generation for valid PNG, JPEG, WEBP, and SVG files
 * 3. Rejection of invalid MIME types (e.g. application/pdf, text/html, mismatch)
 * 4. Rejection of unsupported extensions (.exe, .sh, .pdf, none)
 * 5. Rejection of oversized requested uploads (>10MB, 0 bytes, negative)
 * 6. Rejection of unauthorized requests (missing or invalid userId)
 * 7. Asset ownership violations (another user's assetKey, path traversal)
 * 8. Missing uploaded objects (HeadObject returns 404 / NotFound)
 * 9. Incorrect/oversized uploaded actual sizes (purges file and returns 400)
 * 10. Object lifecycle operations (staging key generation, delete, copy)
 */

import { S3Client } from '@aws-sdk/client-s3'
import {
  getStorageConfig,
  getS3Client,
  setStorageClient,
  validateUploadParams,
  generateStagingKey,
  createPresignedUploadUrl,
  getObjectMetadata,
  deleteStorageObject,
  copyStorageObject,
  MAX_UPLOAD_SIZE_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_IMAGE_EXTENSIONS,
} from '../src/services/storageService'
import { presignUpload, verifyUpload } from '../src/controllers/uploadController'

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

// Helpers to create mock Express request and response objects
function createMockReq(options: {
  body?: any
  user?: { userId?: string; role?: string; email?: string }
} = {}) {
  return {
    body: options.body || {},
    user: options.user,
  } as any
}

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(data: any) {
      this.body = data
      return this
    },
  }
  return res
}

// Backup original environment variables
const originalEnv = { ...process.env }

function setupTestEnv() {
  process.env.R2_ACCOUNT_ID = 'test-cf-account-id'
  process.env.R2_ACCESS_KEY_ID = 'test-r2-access-key'
  process.env.R2_SECRET_ACCESS_KEY = 'test-r2-secret-key-1234567890'
  process.env.R2_BUCKET_NAME = 'kala-custom-apparel-bucket'
  process.env.R2_ENDPOINT = 'https://test-cf-account-id.r2.cloudflarestorage.com'
  setStorageClient(null)
}

function clearTestEnv() {
  delete process.env.R2_ACCOUNT_ID
  delete process.env.R2_ACCESS_KEY_ID
  delete process.env.R2_SECRET_ACCESS_KEY
  delete process.env.R2_BUCKET_NAME
  delete process.env.R2_ENDPOINT
  setStorageClient(null)
}

async function runTestSuite() {
  console.log('\n======================================================')
  console.log(' KALA Storage Foundation: Cloudflare R2 Test Suite')
  console.log('======================================================\n')

  // ---------------------------------------------------------
  // Group 1: Configuration & Missing Environment Variables
  // ---------------------------------------------------------
  console.log('Group 1: Configuration & Environment Guards')
  {
    clearTestEnv()

    // 1.1 Throws when credentials are missing
    let errorThrown = false
    let errorMessage = ''
    try {
      getS3Client()
    } catch (err: any) {
      errorThrown = true
      errorMessage = err.message
    }
    assert(
      errorThrown && errorMessage.includes('Missing required environment variables'),
      'getS3Client() throws informative error when env vars are absent',
      `Message was: "${errorMessage}"`
    )

    // 1.2 getStorageConfig returns empty fields safely without crashing
    const config = getStorageConfig()
    assert(
      config.accessKeyId === '' && config.bucketName === '',
      'getStorageConfig() provides fallback empty strings when unset'
    )

    // 1.3 Setup valid test env
    setupTestEnv()
    const validConfig = getStorageConfig()
    assert(
      validConfig.accessKeyId === 'test-r2-access-key' &&
        validConfig.bucketName === 'kala-custom-apparel-bucket' &&
        validConfig.endpoint.includes('test-cf-account-id'),
      'getStorageConfig() correctly parses test environment variables'
    )

    // 1.4 getS3Client initializes with valid credentials
    const client = getS3Client()
    assert(client instanceof S3Client, 'getS3Client() initializes S3Client instance when configured')
  }

  // ---------------------------------------------------------
  // Group 2: Presigned URL Generation for Valid Image Types
  // ---------------------------------------------------------
  console.log('\nGroup 2: Presigned URL Generation for Valid Image Types')
  {
    setupTestEnv()

    const validCases = [
      { file: 'custom-art.png', mime: 'image/png', ext: 'png' },
      { file: 'photo.jpg', mime: 'image/jpeg', ext: 'jpg' },
      { file: 'photo.jpeg', mime: 'image/jpeg', ext: 'jpeg' },
      { file: 'illustration.webp', mime: 'image/webp', ext: 'webp' },
      { file: 'vector-logo.svg', mime: 'image/svg+xml', ext: 'svg' },
    ]

    for (const testCase of validCases) {
      // Direct validation helper check
      const validation = validateUploadParams(testCase.file, testCase.mime, 1024 * 500)
      assert(
        validation.valid && validation.extension === testCase.ext,
        `validateUploadParams approves valid file ${testCase.file} (${testCase.mime})`
      )

      // Direct presigned URL generation (SigV4 in-memory signed URL)
      const stagingKey = `staging/user-123/${Date.now()}.${testCase.ext}`
      const url = await createPresignedUploadUrl({
        key: stagingKey,
        contentType: testCase.mime,
        contentLength: 1024 * 500,
        expiresIn: 300,
      })

      assert(
        (url.includes('kala-custom-apparel-bucket') || url.includes('test-cf-account-id')) &&
          url.includes(`staging/user-123/`) &&
          url.includes('X-Amz-Signature'),
        `createPresignedUploadUrl produces SigV4 signed URL for ${testCase.ext}`,
        `Generated URL: ${url}`
      )
    }

    // Controller endpoint execution for valid request
    const req = createMockReq({
      body: {
        fileName: 'badge-crest.png',
        contentType: 'image/png',
        fileSizeBytes: 2 * 1024 * 1024,
      },
      user: { userId: 'usr-buyer-456' },
    })
    const res = createMockRes()

    await presignUpload(req, res)

    assert(res.statusCode === 200, 'presignUpload returns HTTP 200 for valid image request')
    assert(res.body.success === true, 'presignUpload returns success: true')
    assert(
      res.body.assetKey.startsWith('staging/usr-buyer-456/') && res.body.assetKey.endsWith('.png'),
      'presignUpload generates assetKey properly scoped to staging and customer ID'
    )
    assert(res.body.expiresInSeconds === 300, 'presignUpload specifies 300-second expiration')
    assert(
      res.body.requiredHeaders['Content-Type'] === 'image/png',
      'presignUpload returns required Content-Type header'
    )
  }

  // ---------------------------------------------------------
  // Group 3: Rejection of Invalid MIME Types & Cross-Check
  // ---------------------------------------------------------
  console.log('\nGroup 3: Rejection of Invalid MIME Types & Spoofing Prevention')
  {
    setupTestEnv()

    const invalidMimes = [
      { file: 'malicious.pdf', mime: 'application/pdf' },
      { file: 'phish.html', mime: 'text/html' },
      { file: 'payload.js', mime: 'application/javascript' },
      { file: 'archive.zip', mime: 'application/zip' },
      { file: 'unknown.bin', mime: 'application/octet-stream' },
    ]

    for (const testCase of invalidMimes) {
      const validation = validateUploadParams(testCase.file, testCase.mime, 50000)
      assert(
        !validation.valid && (validation.error?.includes('Unsupported') ?? false),
        `validateUploadParams rejects invalid MIME type "${testCase.mime}"`
      )

      const req = createMockReq({
        body: {
          fileName: testCase.file,
          contentType: testCase.mime,
          fileSizeBytes: 50000,
        },
        user: { userId: 'usr-123' },
      })
      const res = createMockRes()
      await presignUpload(req, res)

      assert(res.statusCode === 400, `presignUpload returns 400 for "${testCase.mime}"`)
      assert(res.body.success === false, 'presignUpload body has success: false')
    }

    // MIME and Extension Mismatch (e.g. executable/HTML renamed to .png)
    const mismatchedCases = [
      { file: 'fake.png', mime: 'image/jpeg' },
      { file: 'script.jpg', mime: 'image/png' },
      { file: 'logo.svg', mime: 'image/webp' },
    ]

    for (const testCase of mismatchedCases) {
      const validation = validateUploadParams(testCase.file, testCase.mime, 50000)
      assert(
        !validation.valid && (validation.error?.includes('does not match') ?? false),
        `validateUploadParams rejects mismatched MIME "${testCase.mime}" for extension in "${testCase.file}"`
      )
    }
  }

  // ---------------------------------------------------------
  // Group 4: Rejection of Unsupported File Extensions
  // ---------------------------------------------------------
  console.log('\nGroup 4: Rejection of Unsupported File Extensions')
  {
    setupTestEnv()

    const dangerousExtensions = [
      'virus.exe',
      'script.sh',
      'document.pdf',
      'archive.tar.gz',
      'code.py',
      'batch.bat',
      'no-extension',
    ]

    for (const fileName of dangerousExtensions) {
      const validation = validateUploadParams(fileName, 'image/png', 50000)
      assert(
        !validation.valid,
        `validateUploadParams rejects disallowed extension in "${fileName}"`
      )

      const req = createMockReq({
        body: { fileName, contentType: 'image/png', fileSizeBytes: 50000 },
        user: { userId: 'usr-123' },
      })
      const res = createMockRes()
      await presignUpload(req, res)

      assert(res.statusCode === 400, `presignUpload returns 400 for disallowed file "${fileName}"`)
    }
  }

  // ---------------------------------------------------------
  // Group 5: Rejection of Oversized / Zero-Byte Uploads (>10MB)
  // ---------------------------------------------------------
  console.log('\nGroup 5: Rejection of Oversized / Zero-Byte Upload Requests')
  {
    setupTestEnv()

    // 10MB + 1 byte
    const oversizedBytes = MAX_UPLOAD_SIZE_BYTES + 1
    const v1 = validateUploadParams('huge.png', 'image/png', oversizedBytes)
    assert(!v1.valid && (v1.error?.includes('exceeds maximum limit') ?? false), 'Rejects size > 10MB (10MB + 1B)')

    // 50MB
    const v2 = validateUploadParams('huge.png', 'image/png', 50 * 1024 * 1024)
    assert(!v2.valid && (v2.error?.includes('exceeds maximum limit') ?? false), 'Rejects 50MB file request')

    // 0 bytes
    const v3 = validateUploadParams('empty.png', 'image/png', 0)
    assert(!v3.valid && (v3.error?.includes('positive integer') ?? false), 'Rejects 0 bytes upload request')

    // Negative bytes
    const v4 = validateUploadParams('negative.png', 'image/png', -100)
    assert(!v4.valid && (v4.error?.includes('positive integer') ?? false), 'Rejects negative size request')

    // Controller endpoint check for oversized
    const req = createMockReq({
      body: {
        fileName: 'huge-graphic.png',
        contentType: 'image/png',
        fileSizeBytes: 12 * 1024 * 1024,
      },
      user: { userId: 'usr-123' },
    })
    const res = createMockRes()
    await presignUpload(req, res)

    assert(res.statusCode === 400, 'presignUpload returns HTTP 400 when requested size > 10MB')
  }

  // ---------------------------------------------------------
  // Group 6: Rejection of Unauthorized Requests (Authentication Gate)
  // ---------------------------------------------------------
  console.log('\nGroup 6: Rejection of Unauthorized Requests')
  {
    setupTestEnv()

    // 6.1 Missing user in presign
    const req1 = createMockReq({
      body: { fileName: 'art.png', contentType: 'image/png', fileSizeBytes: 1000 },
      user: undefined,
    })
    const res1 = createMockRes()
    await presignUpload(req1, res1)
    assert(res1.statusCode === 401, 'presignUpload rejects unauthenticated request with 401')

    // 6.2 Blank userId in presign
    const req2 = createMockReq({
      body: { fileName: 'art.png', contentType: 'image/png', fileSizeBytes: 1000 },
      user: { userId: '   ' },
    })
    const res2 = createMockRes()
    await presignUpload(req2, res2)
    assert(res2.statusCode === 401, 'presignUpload rejects whitespace userId with 401')

    // 6.3 Missing user in verify
    const req3 = createMockReq({
      body: { assetKey: 'staging/usr-123/art.png' },
      user: undefined,
    })
    const res3 = createMockRes()
    await verifyUpload(req3, res3)
    assert(res3.statusCode === 401, 'verifyUpload rejects unauthenticated request with 401')
  }

  // ---------------------------------------------------------
  // Group 7: Asset Ownership Violations & Path Traversal Prevention
  // ---------------------------------------------------------
  console.log('\nGroup 7: Asset Ownership Violations & Path Traversal Prevention')
  {
    setupTestEnv()

    // 7.1 Cross-user verification attempt (Customer A tries to verify Customer B's asset)
    const reqCross = createMockReq({
      body: { assetKey: 'staging/user-victim-999/private-art.png' },
      user: { userId: 'user-attacker-111' },
    })
    const resCross = createMockRes()
    await verifyUpload(reqCross, resCross)
    assert(resCross.statusCode === 403, 'verifyUpload rejects cross-user assetKey with 403 Forbidden')
    assert(
      resCross.body.message.includes('do not have ownership'),
      'verifyUpload returns ownership denied message'
    )

    // 7.2 Directory traversal attempt
    const reqTraversal = createMockReq({
      body: { assetKey: 'staging/user-attacker-111/../../orders/invoice.pdf' },
      user: { userId: 'user-attacker-111' },
    })
    const resTraversal = createMockRes()
    await verifyUpload(reqTraversal, resTraversal)
    assert(resTraversal.statusCode === 403, 'verifyUpload rejects path traversal ("..") with 403 Forbidden')

    // 7.3 Key outside staging prefix
    const reqNonStaging = createMockReq({
      body: { assetKey: 'production/user-attacker-111/artwork.png' },
      user: { userId: 'user-attacker-111' },
    })
    const resNonStaging = createMockRes()
    await verifyUpload(reqNonStaging, resNonStaging)
    assert(resNonStaging.statusCode === 403, 'verifyUpload rejects non-staging key with 403 Forbidden')
  }

  // ---------------------------------------------------------
  // Group 8: Missing Uploaded Objects (HeadObject returns 404)
  // ---------------------------------------------------------
  console.log('\nGroup 8: Missing Uploaded Objects (404 Handling)')
  {
    setupTestEnv()

    // Inject mock S3Client that simulates 404 NotFound on HeadObject
    const mockNotFoundClient: any = {
      send: async (command: any) => {
        const notFoundErr = new Error('NotFound')
        notFoundErr.name = 'NotFound'
        ;(notFoundErr as any).$metadata = { httpStatusCode: 404 }
        throw notFoundErr
      },
    }
    setStorageClient(mockNotFoundClient)

    const meta = await getObjectMetadata('staging/user-123/missing.png')
    assert(meta.exists === false, 'getObjectMetadata returns exists: false on 404 error')

    // Verify upload controller returns 404
    const req = createMockReq({
      body: { assetKey: 'staging/user-123/missing.png' },
      user: { userId: 'user-123' },
    })
    const res = createMockRes()
    await verifyUpload(req, res)

    assert(res.statusCode === 404, 'verifyUpload returns 404 when object was not found in bucket')
    assert(res.body.message.includes('not found in storage'), 'verifyUpload returns clear missing message')
  }

  // ---------------------------------------------------------
  // Group 9: Oversized / Empty Actual Upload Inspection & Auto-Purge
  // ---------------------------------------------------------
  console.log('\nGroup 9: Actual Size Inspection & Automatic Storage Purge')
  {
    setupTestEnv()

    let deleteCalledWithKey: string | null = null

    // Mock client that returns file metadata on HeadObject and captures DeleteObject
    const mockOversizedClient: any = {
      send: async (command: any) => {
        // Check if command is HeadObject (or has HeadObject inputs without Bucket delete)
        const isDelete = command.constructor?.name === 'DeleteObjectCommand' || command.delete !== undefined || (command.input?.Key && !command.input?.ContentType && !command.input?.Range && command.constructor?.name?.includes('Delete'))
        
        if (command.constructor?.name === 'DeleteObjectCommand' || (command.input?.Key && command.constructor?.name !== 'HeadObjectCommand')) {
          deleteCalledWithKey = command.input?.Key
          return {}
        }

        if (command.constructor?.name === 'HeadObjectCommand') {
          if (command.input?.Key?.includes('empty')) {
            return {
              ContentLength: 0,
              ContentType: 'image/png',
            }
          }
          if (command.input?.Key?.includes('wrongmime')) {
            return {
              ContentLength: 1024 * 100,
              ContentType: 'application/pdf',
            }
          }
          return {
            ContentLength: 15 * 1024 * 1024, // 15MB! (client bypassed presigned size)
            ContentType: 'image/png',
          }
        }
        return {}
      },
    }
    setStorageClient(mockOversizedClient)

    // 9.1 Actual size > 10MB -> Purge and reject
    deleteCalledWithKey = null
    const reqOversized = createMockReq({
      body: { assetKey: 'staging/user-123/oversized-payload.png' },
      user: { userId: 'user-123' },
    })
    const resOversized = createMockRes()
    await verifyUpload(reqOversized, resOversized)

    assert(resOversized.statusCode === 400, 'verifyUpload rejects actual oversized upload with 400')
    assert(
      deleteCalledWithKey === 'staging/user-123/oversized-payload.png',
      'verifyUpload immediately calls deleteStorageObject on oversized file'
    )
    assert(
      resOversized.body.message.includes('exceeds the maximum allowed size'),
      'verifyUpload explains that oversized asset was deleted'
    )

    // 9.2 Empty file (0 bytes) -> Purge and reject
    deleteCalledWithKey = null
    const reqEmpty = createMockReq({
      body: { assetKey: 'staging/user-123/empty-file.png' },
      user: { userId: 'user-123' },
    })
    const resEmpty = createMockRes()
    await verifyUpload(reqEmpty, resEmpty)

    assert(resEmpty.statusCode === 400, 'verifyUpload rejects empty 0-byte upload with 400')
    assert(
      deleteCalledWithKey === 'staging/user-123/empty-file.png',
      'verifyUpload purges empty file from storage'
    )

    // 9.3 Invalid actual MIME type reported by storage -> Purge and reject
    deleteCalledWithKey = null
    const reqMime = createMockReq({
      body: { assetKey: 'staging/user-123/wrongmime.png' },
      user: { userId: 'user-123' },
    })
    const resMime = createMockRes()
    await verifyUpload(reqMime, resMime)

    assert(resMime.statusCode === 400, 'verifyUpload rejects actual invalid MIME type with 400')
    assert(
      deleteCalledWithKey === 'staging/user-123/wrongmime.png',
      'verifyUpload purges spoofed/invalid MIME file from storage'
    )

    // 9.4 Successful verification with valid file
    const mockValidClient: any = {
      send: async (command: any) => {
        return {
          ContentLength: 1024 * 350, // 350 KB
          ContentType: 'image/png',
          ETag: '"mock-etag-abc123"',
          LastModified: new Date(),
        }
      },
    }
    setStorageClient(mockValidClient)

    const reqValid = createMockReq({
      body: {
        assetKey: 'staging/user-123/artwork.png',
        expectedContentType: 'image/png',
      },
      user: { userId: 'user-123' },
    })
    const resValid = createMockRes()
    await verifyUpload(reqValid, resValid)

    assert(resValid.statusCode === 200, 'verifyUpload returns 200 for valid confirmed upload')
    assert(resValid.body.verified === true, 'verifyUpload returns verified: true')
    assert(resValid.body.sizeBytes === 1024 * 350, 'verifyUpload reports confirmed file size')
  }

  // ---------------------------------------------------------
  // Group 10: Object Lifecycle & Staging Key Scoping
  // ---------------------------------------------------------
  console.log('\nGroup 10: Object Lifecycle Operations (Keys, Delete, Copy)')
  {
    setupTestEnv()

    // 10.1 Staging Key Scoping and Sanitization
    const staging1 = generateStagingKey('usr_abc-123', 'png')
    assert(
      staging1.assetKey.startsWith('staging/usr_abc-123/') && staging1.assetKey.endsWith('.png'),
      'generateStagingKey generates key scoped to sanitized user ID'
    )

    // Sanitization against path injections in userId
    const staging2 = generateStagingKey('../../../attacker/sub', '.JPG')
    assert(
      !staging2.assetKey.includes('..') && !staging2.assetKey.includes('/attacker/'),
      'generateStagingKey strips malicious traversal characters from userId'
    )
    assert(staging2.assetKey.endsWith('.jpg'), 'generateStagingKey normalizes extension')

    // 10.2 Delete Operation
    let deletedKey = ''
    const mockDeleteClient: any = {
      send: async (command: any) => {
        deletedKey = command.input.Key
        return {}
      },
    }
    setStorageClient(mockDeleteClient)

    const delSuccess = await deleteStorageObject('staging/usr-1/sample.png')
    assert(delSuccess === true, 'deleteStorageObject returns true on success')
    assert(deletedKey === 'staging/usr-1/sample.png', 'deleteStorageObject sent command with correct key')

    // 10.3 Copy / Promotion Operation
    let copySource = ''
    let copyDest = ''
    const mockCopyClient: any = {
      send: async (command: any) => {
        copySource = command.input.CopySource
        copyDest = command.input.Key
        return {}
      },
    }
    setStorageClient(mockCopyClient)

    const copySuccess = await copyStorageObject(
      'staging/usr-1/sample.png',
      'orders/ord-999/artwork.png'
    )
    assert(copySuccess === true, 'copyStorageObject returns true on success')
    assert(
      copySource === 'kala-custom-apparel-bucket/staging/usr-1/sample.png' &&
        copyDest === 'orders/ord-999/artwork.png',
      'copyStorageObject specifies correct CopySource with bucket prefix and target Key'
    )
  }

  // ---------------------------------------------------------
  // Final Results
  // ---------------------------------------------------------
  console.log('\n------------------------------------------------------')
  console.log(`Results: ${passed} passed, ${failed} failed`)
  console.log('------------------------------------------------------\n')

  // Restore original environment
  process.env = { ...originalEnv }
  setStorageClient(null)

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Unhandled test suite error:', err)
  process.exit(1)
})