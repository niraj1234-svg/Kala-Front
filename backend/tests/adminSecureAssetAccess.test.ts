/**
 * Test Suite for Step 22B Phase 3C-4D: Admin Secure Asset Access & Four-View Presentation
 *
 * Scenarios Tested:
 * 1. Admin authorization (authorized admin token allows access)
 * 2. Non-admin rejection (missing auth header -> 401, customer token -> 403)
 * 3. Missing order handling (non-existent order returns 404 with descriptive error)
 * 4. Arbitrary key injection rejection (browser-supplied query/body keys are strictly ignored; keys strictly sourced from DB)
 * 5. Cross-order asset access rejection (keys outside orders/{orderId}/ are strictly rejected as security violations)
 * 6. Valid four-view URL generation (front, back, left, right previews and image layers get signed GET URLs)
 * 7. Multiple layers per view (preserves stacking order, image/text types, transforms, typography, visibility)
 * 8. Missing R2 object handling (HeadObject 404 sets exists: false, url: null, status: 'missing' without crashing)
 * 9. Expired signed URL handling & expiry configuration (120s short-lived expiration with ISO expiresAt)
 * 10. Existing order details and legacy asset regression (getAdminOrderById and legacy artwork fields)
 */

import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { S3Client } from '@aws-sdk/client-s3'
import {
  resolveOrderSecureAssets,
  type AdminOrderItemAssets,
} from '../src/services/orderStorageService'
import { setStorageClient } from '../src/services/storageService'
import {
  getAdminOrderAssets,
  getAdminOrderById,
} from '../src/controllers/adminOrderController'
import { requireAuth, requireAdmin } from '../src/middleware/authMiddleware'
import { Order } from '../src/models/Order'
import { User } from '../src/models/User'
import { Product } from '../src/models/Product'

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

// Setup test environment variables
process.env.R2_ACCOUNT_ID = 'test-account-id'
process.env.R2_ACCESS_KEY_ID = 'test-key-id'
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key-12345'
process.env.R2_BUCKET_NAME = 'kala-test-bucket'
process.env.R2_ENDPOINT = 'https://test-account-id.r2.cloudflarestorage.com'
process.env.JWT_SECRET = 'test-jwt-secret-key-admin-secure-assets-12345'

// In-memory bucket simulation helper for testing
class MockR2Storage {
  public objects = new Map<string, { contentLength: number; contentType: string }>()
  public presignedGetKeys: string[] = []

  addObject(key: string, sizeBytes = 1024 * 50, mimeType = 'image/png') {
    this.objects.set(key, { contentLength: sizeBytes, contentType: mimeType })
  }

  createClient(): S3Client {
    const client = new S3Client({
      region: 'auto',
      endpoint: 'https://test-account-id.r2.cloudflarestorage.com',
      credentials: {
        accessKeyId: 'test-key-id',
        secretAccessKey: 'test-secret-key-12345',
      },
    })

    client.send = (async (command: any) => {
      const cmdName = command.constructor?.name || ''
      const input = command.input || {}

      // HeadObjectCommand
      if (cmdName === 'HeadObjectCommand' || (input.Key && !input.CopySource && !input.ContentType && !cmdName.includes('Delete') && !cmdName.includes('Get'))) {
        const key = input.Key
        if (!this.objects.has(key)) {
          const err = new Error('NotFound')
          err.name = 'NotFound'
          ;(err as any).$metadata = { httpStatusCode: 404 }
          throw err
        }
        const item = this.objects.get(key)!
        return {
          ContentLength: item.contentLength,
          ContentType: item.contentType,
          ETag: '"etag-123"',
          LastModified: new Date(),
        }
      }

      // GetObjectCommand
      if (cmdName === 'GetObjectCommand' || (input.Key && !input.CopySource && !input.ContentType)) {
        const key = input.Key
        if (!this.objects.has(key)) {
          const err = new Error('NotFound')
          err.name = 'NotFound'
          ;(err as any).$metadata = { httpStatusCode: 404 }
          throw err
        }
        this.presignedGetKeys.push(key)
        return {}
      }

      return {}
    }) as any

    return client
  }
}

// Mock HTTP Request/Response helpers
function createMockReqRes(params: {
  params?: Record<string, string>
  query?: Record<string, any>
  body?: Record<string, any>
  headers?: Record<string, string>
  user?: any
}) {
  const req: any = {
    params: params.params || {},
    query: params.query || {},
    body: params.body || {},
    headers: params.headers || {},
    user: params.user,
  }

  let statusCode = 200
  let jsonBody: any = null

  const res: any = {
    status: (code: number) => {
      statusCode = code
      return res
    },
    json: (data: any) => {
      jsonBody = data
      return res
    },
  }

  return {
    req,
    res,
    getStatusCode: () => statusCode,
    getJsonBody: () => jsonBody,
  }
}

async function runTestSuite() {
  console.log('\n=================================================================')
  console.log(' KALA Step 22B Phase 3C-4D: Admin Secure Asset Access Test Suite')
  console.log('=================================================================\n')

  const mockStorage = new MockR2Storage()
  setStorageClient(mockStorage.createClient() as any)

  const TEST_ORDER_ID = 'KALA-20261110-SECURE1'
  const ADMIN_USER_ID = 'usr_admin_master_001'
  const CUSTOMER_USER_ID = 'usr_customer_regular_002'

  const adminToken = jwt.sign(
    { userId: ADMIN_USER_ID, email: 'admin@kala.in' },
    process.env.JWT_SECRET!
  )

  const customerToken = jwt.sign(
    { userId: CUSTOMER_USER_ID, email: 'customer@kala.in' },
    process.env.JWT_SECRET!
  )

  // Seed sample assets in mock R2 storage
  const previewKeys = {
    front: `orders/${TEST_ORDER_ID}/preview-front.png`,
    back: `orders/${TEST_ORDER_ID}/preview-back.png`,
    left: `orders/${TEST_ORDER_ID}/preview-left.png`,
    right: `orders/${TEST_ORDER_ID}/preview-right.png`,
  }

  const artworkKeys = {
    artFront1: `orders/${TEST_ORDER_ID}/art-graphic-01.png`,
    artFront2: `orders/${TEST_ORDER_ID}/art-badge-02.png`,
    artBack1: `orders/${TEST_ORDER_ID}/art-logo-03.png`,
    artLeft1: `orders/${TEST_ORDER_ID}/art-sleeve-04.png`,
  }

  mockStorage.addObject(previewKeys.front, 250000, 'image/png')
  mockStorage.addObject(previewKeys.back, 240000, 'image/png')
  mockStorage.addObject(previewKeys.left, 180000, 'image/png')
  mockStorage.addObject(previewKeys.right, 190000, 'image/png')

  mockStorage.addObject(artworkKeys.artFront1, 500000, 'image/png')
  mockStorage.addObject(artworkKeys.artFront2, 300000, 'image/png')
  mockStorage.addObject(artworkKeys.artBack1, 450000, 'image/png')
  mockStorage.addObject(artworkKeys.artLeft1, 200000, 'image/png')

  // Sample order item with full 4-view multi-layer customization
  const sampleFourViewItem = {
    productId: 'prod_custom_hoodie_01',
    name: 'KALA Heavyweight Custom Hoodie',
    size: 'L',
    color: 'Onyx Black',
    price: 2499,
    quantity: 1,
    customization: {
      schemaVersion: 2,
      designId: 'dsn_kala_hoodie_complete_99',
      apparelType: 'hoodie',
      color: 'black',
      position: 'front',
      productionReady: true,
      previewAssets: {
        front: { view: 'front', assetId: 'prev-front', assetKey: previewKeys.front, uploadStatus: 'verified' },
        back: { view: 'back', assetId: 'prev-back', assetKey: previewKeys.back, uploadStatus: 'verified' },
        left: { view: 'left', assetId: 'prev-left', assetKey: previewKeys.left, uploadStatus: 'verified' },
        right: { view: 'right', assetId: 'prev-right', assetKey: previewKeys.right, uploadStatus: 'verified' },
      },
      layers: {
        front: [
          {
            id: 'layer-front-img-1',
            type: 'image',
            name: 'Center Streetwear Graphic',
            order: 0,
            visible: true,
            assetId: 'art-front-1',
            assetKey: artworkKeys.artFront1,
            stagingAssetKey: `staging/usr_789/art-front-1.png`,
            uploadStatus: 'verified',
            x: 50,
            y: 45,
            scale: 1.2,
            rotation: 0,
            width: 800,
            height: 800,
          },
          {
            id: 'layer-front-txt-2',
            type: 'text',
            name: 'Front Arc Title',
            order: 1,
            visible: true,
            x: 50,
            y: 20,
            scale: 1,
            rotation: -5,
            text: 'ROOTED IN BIHAR',
            fontFamily: 'Cinzel',
            fontSize: 42,
            fill: '#FFFFFF',
            fontWeight: 'bold',
            textAlign: 'center',
          },
          {
            id: 'layer-front-img-3',
            type: 'image',
            name: 'Chest Brand Badge',
            order: 2,
            visible: true,
            assetId: 'art-front-2',
            assetKey: artworkKeys.artFront2,
            stagingAssetKey: `staging/usr_789/art-front-2.png`,
            uploadStatus: 'verified',
            x: 80,
            y: 15,
            scale: 0.5,
            rotation: 12,
            width: 300,
            height: 300,
          },
        ],
        back: [
          {
            id: 'layer-back-img-1',
            type: 'image',
            name: 'Large Back Logo',
            order: 0,
            visible: true,
            assetId: 'art-back-1',
            assetKey: artworkKeys.artBack1,
            stagingAssetKey: `staging/usr_789/art-back-1.png`,
            uploadStatus: 'verified',
            x: 50,
            y: 50,
            scale: 1.5,
            rotation: 0,
            width: 1000,
            height: 1000,
          },
        ],
        left: [
          {
            id: 'layer-left-img-1',
            type: 'image',
            name: 'Left Sleeve Insignia',
            order: 0,
            visible: false, // hidden layer
            assetId: 'art-left-1',
            assetKey: artworkKeys.artLeft1,
            stagingAssetKey: `staging/usr_789/art-left-1.png`,
            uploadStatus: 'verified',
            x: 50,
            y: 50,
            scale: 0.8,
            rotation: 90,
            width: 400,
            height: 400,
          },
        ],
        right: [],
      },
    },
  }

  // -------------------------------------------------------------
  // Scenario 1: Admin authorization
  // -------------------------------------------------------------
  console.log('Scenario 1: Admin authorization')
  {
    // Mock User.findOne for requireAdmin
    const originalFindOne = (User as any).findOne
    ;(User as any).findOne = () => Promise.resolve({ userId: ADMIN_USER_ID, role: 'admin' })

    const { req, res, getStatusCode, getJsonBody } = createMockReqRes({
      headers: { authorization: `Bearer ${adminToken}` },
    })

    let authPassed = false
    requireAuth(req, res, () => {
      authPassed = true
    })
    assert(authPassed, 'requireAuth permits valid admin token')
    assert(req.user?.userId === ADMIN_USER_ID, 'requireAuth attaches verified user ID')

    let adminPassed = false
    await requireAdmin(req, res, () => {
      adminPassed = true
    })
    assert(adminPassed, 'requireAdmin permits authorized admin role')
    assert(getStatusCode() === 200, 'Admin request status remains 200')

    ;(User as any).findOne = originalFindOne
  }

  // -------------------------------------------------------------
  // Scenario 2: Non-admin rejection
  // -------------------------------------------------------------
  console.log('\nScenario 2: Non-admin rejection')
  {
    // A: Missing auth header
    const { req: reqNoAuth, res: resNoAuth, getStatusCode: getCodeNoAuth, getJsonBody: getBodyNoAuth } = createMockReqRes({})
    let nextCalledA = false
    requireAuth(reqNoAuth, resNoAuth, () => { nextCalledA = true })
    assert(!nextCalledA, 'requireAuth blocks unauthenticated request')
    assert(getCodeNoAuth() === 401, 'Returns 401 for missing authorization')
    assert(getBodyNoAuth()?.message === 'Authentication required.', 'Explains authentication required')

    // B: Customer token trying to access admin
    const originalFindOne = (User as any).findOne
    ;(User as any).findOne = () => Promise.resolve({ userId: CUSTOMER_USER_ID, role: 'customer' })

    const { req: reqCust, res: resCust, getStatusCode: getCodeCust, getJsonBody: getBodyCust } = createMockReqRes({
      headers: { authorization: `Bearer ${customerToken}` },
    })

    let custAuthPassed = false
    requireAuth(reqCust, resCust, () => { custAuthPassed = true })
    assert(custAuthPassed, 'Customer token validates in requireAuth')

    let custAdminPassed = false
    await requireAdmin(reqCust, resCust, () => { custAdminPassed = true })
    assert(!custAdminPassed, 'requireAdmin strictly blocks customer identity')
    assert(getCodeCust() === 403, 'Returns 403 Forbidden for non-admin role')
    assert(getBodyCust()?.message?.includes('Admin access required'), 'Explains admin access required')

    ;(User as any).findOne = originalFindOne
  }

  // -------------------------------------------------------------
  // Scenario 3: Missing order handling
  // -------------------------------------------------------------
  console.log('\nScenario 3: Missing order handling')
  {
    const originalFindOne = (Order as any).findOne
    ;(Order as any).findOne = () => Promise.resolve(null)

    const { req, res, getStatusCode, getJsonBody } = createMockReqRes({
      params: { orderId: 'KALA-NONEXISTENT-999' },
    })

    await getAdminOrderAssets(req, res)
    assert(getStatusCode() === 404, 'Returns 404 for non-existent order ID')
    assert(getJsonBody()?.message?.includes('not found'), 'Returns descriptive order not found message')
    assert(getJsonBody()?.success === false, 'Returns success: false')

    ;(Order as any).findOne = originalFindOne
  }

  // -------------------------------------------------------------
  // Scenario 4: Arbitrary key injection rejection
  // -------------------------------------------------------------
  console.log('\nScenario 4: Arbitrary key injection rejection')
  {
    // Attacker passes arbitrary R2 keys in query string or body
    const originalFindOne = (Order as any).findOne
    ;(Order as any).findOne = () => Promise.resolve({
      orderId: TEST_ORDER_ID,
      items: [sampleFourViewItem],
    })

    const { req, res, getStatusCode, getJsonBody } = createMockReqRes({
      params: { orderId: TEST_ORDER_ID },
      query: {
        key: 'orders/OTHER-CUSTOMER-ORDER/secret.png',
        assetKey: '../../etc/shadow',
        bucket: 'kala-private-admin',
      },
      body: {
        key: 'orders/OTHER-CUSTOMER-ORDER/secret.png',
      },
    })

    await getAdminOrderAssets(req, res)
    assert(getStatusCode() === 200, 'Order assets request succeeds')
    const body = getJsonBody()

    // Verify returned keys belong ONLY to TEST_ORDER_ID and never the injected parameters
    const allSignedUrls = JSON.stringify(body)
    assert(!allSignedUrls.includes('OTHER-CUSTOMER-ORDER'), 'Injected arbitrary key was completely ignored')
    assert(!allSignedUrls.includes('shadow'), 'Injected path traversal was completely ignored')
    assert(!allSignedUrls.includes('kala-private-admin'), 'Injected bucket parameter was completely ignored')

    ;(Order as any).findOne = originalFindOne
  }

  // -------------------------------------------------------------
  // Scenario 5: Cross-order asset access rejection
  // -------------------------------------------------------------
  console.log('\nScenario 5: Cross-order asset access rejection')
  {
    // Order document contains an asset key belonging to another order
    const tamperedOrder = {
      orderId: TEST_ORDER_ID,
      items: [
        {
          productId: 'prod_hacked_item',
          name: 'Hacked Item',
          customization: {
            previewAssets: {
              front: { view: 'front', assetKey: 'orders/KALA-DIFFERENT-ORDER/art.png' },
            },
            layers: {
              front: [
                {
                  id: 'tampered-layer',
                  type: 'image',
                  name: 'Cross Order Image',
                  assetKey: 'orders/KALA-DIFFERENT-ORDER/victim-art.png',
                },
                {
                  id: 'traversal-layer',
                  type: 'image',
                  name: 'Traversal Image',
                  assetKey: `orders/${TEST_ORDER_ID}/../../root-secret.png`,
                },
              ],
            },
          },
        },
      ],
    }

    const resolved = await resolveOrderSecureAssets({
      orderId: TEST_ORDER_ID,
      items: tamperedOrder.items,
    })

    const frontView = resolved[0].views.front!
    assert(frontView.preview?.url === null, 'Rejects cross-order preview key without generating signed URL')
    assert(frontView.preview?.status === 'missing', 'Marks cross-order preview status as missing')
    assert(frontView.layers[0].url === null, 'Rejects cross-order layer key without generating signed URL')
    assert(frontView.layers[0].status === 'missing', 'Marks cross-order layer status as missing')
    assert(frontView.layers[1].url === null, 'Rejects path-traversal layer key without generating signed URL')
    assert(frontView.layers[1].status === 'missing', 'Marks path-traversal layer status as missing')
  }

  // -------------------------------------------------------------
  // Scenario 6: Valid four-view URL generation
  // -------------------------------------------------------------
  console.log('\nScenario 6: Valid four-view URL generation')
  {
    const resolved = await resolveOrderSecureAssets({
      orderId: TEST_ORDER_ID,
      items: [sampleFourViewItem],
      expiresInSeconds: 120,
    })

    assert(resolved.length === 1, 'Resolves 1 customized item')
    const item = resolved[0]
    assert(item.hasCustomization === true, 'Marks hasCustomization: true')

    // Check Front Preview
    const frontView = item.views.front!
    assert(Boolean(frontView.preview?.url), 'Front view has presigned preview URL')
    assert(frontView.preview?.exists === true, 'Front preview exists in R2')
    assert(frontView.preview?.status === 'available', 'Front preview status is available')

    // Check Back Preview
    const backView = item.views.back!
    assert(Boolean(backView.preview?.url), 'Back view has presigned preview URL')
    assert(backView.preview?.status === 'available', 'Back preview status is available')

    // Check Left Preview
    const leftView = item.views.left!
    assert(Boolean(leftView.preview?.url), 'Left view has presigned preview URL')
    assert(leftView.preview?.status === 'available', 'Left preview status is available')

    // Check Right Preview
    const rightView = item.views.right!
    assert(Boolean(rightView.preview?.url), 'Right view has presigned preview URL')
    assert(rightView.preview?.status === 'available', 'Right preview status is available')
  }

  // -------------------------------------------------------------
  // Scenario 7: Multiple layers per view
  // -------------------------------------------------------------
  console.log('\nScenario 7: Multiple layers per view')
  {
    const resolved = await resolveOrderSecureAssets({
      orderId: TEST_ORDER_ID,
      items: [sampleFourViewItem],
    })

    const frontLayers = resolved[0].views.front!.layers
    assert(frontLayers.length === 3, 'Front view has all 3 layers')

    // Layer 0: Image Layer
    const layer0 = frontLayers[0]
    assert(layer0.type === 'image', 'Layer 0 is an image layer')
    assert(layer0.order === 0, 'Layer 0 order is 0 (bottom)')
    assert(layer0.visible === true, 'Layer 0 is visible')
    assert(Boolean(layer0.url), 'Layer 0 has signed download URL for raw artwork')
    assert(layer0.assetKey === artworkKeys.artFront1, 'Layer 0 preserves permanent assetKey')
    assert(layer0.dimensions?.width === 800, 'Layer 0 width preserved: 800px')
    assert(layer0.scale === 1.2, 'Layer 0 scale preserved: 1.2')

    // Layer 1: Text Layer
    const layer1 = frontLayers[1]
    assert(layer1.type === 'text', 'Layer 1 is a text layer')
    assert(layer1.order === 1, 'Layer 1 order is 1')
    assert(layer1.typography?.text === 'ROOTED IN BIHAR', 'Layer 1 typography text preserved')
    assert(layer1.typography?.fontFamily === 'Cinzel', 'Layer 1 fontFamily preserved')
    assert(layer1.typography?.fontSize === 42, 'Layer 1 fontSize preserved')
    assert(layer1.typography?.fill === '#FFFFFF', 'Layer 1 fill preserved')
    assert(layer1.rotation === -5, 'Layer 1 rotation preserved: -5°')

    // Layer 2: Image Layer
    const layer2 = frontLayers[2]
    assert(layer2.type === 'image', 'Layer 2 is an image layer')
    assert(layer2.order === 2, 'Layer 2 order is 2 (top)')
    assert(layer2.rotation === 12, 'Layer 2 rotation preserved: 12°')

    // Left View Hidden Layer
    const leftLayers = resolved[0].views.left!.layers
    assert(leftLayers.length === 1, 'Left view has 1 layer')
    assert(leftLayers[0].visible === false, 'Left layer visibility: false preserved')
    assert(leftLayers[0].rotation === 90, 'Left layer 90° rotation preserved')
  }

  // -------------------------------------------------------------
  // Scenario 8: Missing R2 object handling
  // -------------------------------------------------------------
  console.log('\nScenario 8: Missing R2 object handling')
  {
    const missingAssetOrder = {
      orderId: TEST_ORDER_ID,
      items: [
        {
          productId: 'prod_missing_asset',
          name: 'Missing Asset Product',
          customization: {
            previewAssets: {
              front: { view: 'front', assetKey: `orders/${TEST_ORDER_ID}/non-existent-preview.png` },
            },
            layers: {
              front: [
                {
                  id: 'missing-layer-1',
                  type: 'image',
                  name: 'Deleted Image',
                  assetKey: `orders/${TEST_ORDER_ID}/deleted-art.png`,
                },
              ],
            },
          },
        },
      ],
    }

    let errorThrown = false
    let resolved: AdminOrderItemAssets[] = []
    try {
      resolved = await resolveOrderSecureAssets({
        orderId: TEST_ORDER_ID,
        items: missingAssetOrder.items,
      })
    } catch {
      errorThrown = true
    }

    assert(!errorThrown, 'Does not throw exception when R2 object is missing')
    assert(resolved[0].views.front?.preview?.exists === false, 'Flags missing preview exists: false')
    assert(resolved[0].views.front?.preview?.url === null, 'Missing preview URL is null')
    assert(resolved[0].views.front?.preview?.status === 'missing', 'Missing preview status is "missing"')
    assert(resolved[0].views.front?.layers[0].exists === false, 'Flags missing layer exists: false')
    assert(resolved[0].views.front?.layers[0].url === null, 'Missing layer URL is null')
    assert(resolved[0].views.front?.layers[0].status === 'missing', 'Missing layer status is "missing"')
  }

  // -------------------------------------------------------------
  // Scenario 9: Expired signed URL handling & Expiry configuration
  // -------------------------------------------------------------
  console.log('\nScenario 9: Expired signed URL handling & Expiry configuration')
  {
    const originalFindOne = (Order as any).findOne
    ;(Order as any).findOne = () => Promise.resolve({
      orderId: TEST_ORDER_ID,
      items: [sampleFourViewItem],
    })

    const { req, res, getStatusCode, getJsonBody } = createMockReqRes({
      params: { orderId: TEST_ORDER_ID },
    })

    await getAdminOrderAssets(req, res)
    assert(getStatusCode() === 200, 'getAdminOrderAssets succeeds')
    const body = getJsonBody()

    assert(body.expiresInSeconds === 120, 'Configured with 120s short expiration')
    assert(typeof body.expiresAt === 'string', 'Returns ISO expiresAt string')
    const expireTimestamp = new Date(body.expiresAt).getTime()
    const now = Date.now()
    assert(expireTimestamp > now, 'expiresAt is in the future')
    assert(expireTimestamp - now <= 125000, 'expiresAt matches ~120s from invocation')

    ;(Order as any).findOne = originalFindOne
  }

  // -------------------------------------------------------------
  // Scenario 10: Existing order details & legacy asset regression
  // -------------------------------------------------------------
  console.log('\nScenario 10: Existing order details & legacy asset regression')
  {
    const originalOrderFindOne = (Order as any).findOne
    const originalProductFind = (Product as any).find
    ;(Order as any).findOne = () => Promise.resolve({
      orderId: 'KALA-TEST-DETAIL-01',
      status: 'pending',
      items: [{ productId: 'prod_local_1', price: 999, quantity: 1 }],
      toObject: function () { return { ...this } },
    })
    ;(Product as any).find = () => ({
      select: () => Promise.resolve([]),
    })

    const { req, res, getStatusCode, getJsonBody } = createMockReqRes({
      params: { orderId: 'KALA-TEST-DETAIL-01' },
    })

    await getAdminOrderById(req, res)
    assert(getStatusCode() === 200, 'getAdminOrderById succeeds')
    const detailBody = getJsonBody()
    assert(detailBody.order?.orderId === 'KALA-TEST-DETAIL-01', 'Preserves order ID in detail response')

    // Legacy orders with single frontText/artworkUrl resolve safely
    const legacyItem = {
      productId: 'prod_legacy_shirt',
      name: 'Legacy Bihari Story Tee',
      customization: {
        frontText: 'PATNA CITY',
        artworkUrl: `orders/${TEST_ORDER_ID}/legacy-art.png`,
        frontPreviewUrl: `orders/${TEST_ORDER_ID}/legacy-front.png`,
      },
    }
    mockStorage.addObject(`orders/${TEST_ORDER_ID}/legacy-art.png`, 100000, 'image/png')
    mockStorage.addObject(`orders/${TEST_ORDER_ID}/legacy-front.png`, 120000, 'image/png')

    const legacyResolved = await resolveOrderSecureAssets({
      orderId: TEST_ORDER_ID,
      items: [legacyItem],
    })
    assert(legacyResolved.length === 1, 'Resolves legacy order item')
    assert(Boolean(legacyResolved[0].legacy?.artworkUrl), 'Generates signed URL for legacy artworkUrl')
    assert(Boolean(legacyResolved[0].legacy?.frontPreviewUrl), 'Generates signed URL for legacy frontPreviewUrl')

    ;(Order as any).findOne = originalOrderFindOne
    ;(Product as any).find = originalProductFind
  }

  // -------------------------------------------------------------
  // Test Summary
  // -------------------------------------------------------------
  console.log('\n======================================================')
  console.log(`  Tests Passed: ${passed}`)
  console.log(`  Tests Failed: ${failed}`)
  console.log('======================================================\n')

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite failed unexpectedly:', err)
  process.exit(1)
})
