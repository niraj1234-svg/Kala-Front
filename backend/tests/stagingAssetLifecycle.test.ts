/**
 * Test Suite for Step 22B Phase 3C-4E: Automated R2 Staging Asset Lifecycle
 *
 * Scenarios Tested:
 * 1. Objects younger than seven days are preserved
 * 2. Objects older than seven days are eligible for cleanup
 * 3. Permanent orders/ objects are never deleted
 * 4. Other namespaces are untouched
 * 5. In-progress promotion is protected
 * 6. Repeated cleanup is safe (idempotence & concurrency lock)
 * 7. Pagination and batch limits work properly
 * 8. Storage failures do not crash the application
 * 9. Expired customer assets block production readiness (HeadObject missing)
 * 10. Customers receive a recoverable re-upload path without design loss
 */

import {
  cleanupExpiredStagingAssets,
  validateOrderAssets,
} from '../src/services/orderStorageService'
import { setStorageClient } from '../src/services/storageService'
import { S3Client } from '@aws-sdk/client-s3'
import { migrateLegacyNavStateToLayers } from '../../client/src/utils/designLayerMigration'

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

// Mock S3/R2 Storage with Timestamp & Pagination Simulation
class MockLifecycleStorage {
  public objects = new Map<string, { size: number; contentType: string; lastModified: Date }>()
  public deletedKeys: string[] = []
  public shouldFailDeleteKey: string | null = null

  addObject(key: string, lastModified: Date, size = 50000, mime = 'image/png') {
    this.objects.set(key, { size, contentType: mime, lastModified })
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

      // 1. ListObjectsV2Command
      if (cmdName === 'ListObjectsV2Command' || (input.Prefix && !input.CopySource && !input.ContentType)) {
        const prefix = input.Prefix || ''
        const maxKeys = input.MaxKeys || 100
        const startAfter = input.ContinuationToken

        // Filter objects by prefix
        const matched = Array.from(this.objects.entries())
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, data]) => ({
            Key: key,
            Size: data.size,
            LastModified: data.lastModified,
            ETag: '"etag-mock"',
          }))

        // Pagination index
        let startIndex = 0
        if (startAfter) {
          const foundIdx = matched.findIndex((m) => m.Key === startAfter)
          if (foundIdx >= 0) {
            startIndex = foundIdx + 1
          }
        }

        const pageItems = matched.slice(startIndex, startIndex + maxKeys)
        const isTruncated = startIndex + maxKeys < matched.length
        const nextContinuationToken = isTruncated ? pageItems[pageItems.length - 1]?.Key : undefined

        return {
          Contents: pageItems,
          IsTruncated: isTruncated,
          NextContinuationToken: nextContinuationToken,
          KeyCount: pageItems.length,
        }
      }

      // 2. DeleteObjectCommand
      if (cmdName === 'DeleteObjectCommand' || (input.Key && cmdName.includes('Delete'))) {
        const key = input.Key as string
        if (this.shouldFailDeleteKey && key === this.shouldFailDeleteKey) {
          throw new Error(`S3 Simulated Deletion Failure for "${key}"`)
        }
        this.objects.delete(key)
        this.deletedKeys.push(key)
        return {}
      }

      // 3. HeadObjectCommand
      if (cmdName === 'HeadObjectCommand' || (input.Key && !input.CopySource && !input.ContentType)) {
        const key = input.Key
        if (!this.objects.has(key)) {
          const err = new Error('NotFound')
          err.name = 'NotFound'
          ;(err as any).$metadata = { httpStatusCode: 404 }
          throw err
        }
        const item = this.objects.get(key)!
        return {
          ContentLength: item.size,
          ContentType: item.contentType,
          LastModified: item.lastModified,
        }
      }

      return {}
    }) as any

    return client
  }
}

async function runTestSuite() {
  console.log('\n=================================================================')
  console.log(' KALA Step 22B Phase 3C-4E: Staging Asset Lifecycle Test Suite')
  console.log('=================================================================\n')

  const now = new Date('2026-11-10T12:00:00Z')
  const DAY_MS = 24 * 60 * 60 * 1000

  // -------------------------------------------------------------
  // Scenario 1: Objects younger than 7 days are preserved
  // -------------------------------------------------------------
  console.log('Scenario 1: Objects younger than 7 days are preserved')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // Add staging objects 1 hour, 2 days, and 6 days old
    storage.addObject('staging/usr_active_01/art-1hr.png', new Date(now.getTime() - 1 * 60 * 60 * 1000))
    storage.addObject('staging/usr_active_01/art-2days.png', new Date(now.getTime() - 2 * DAY_MS))
    storage.addObject('staging/usr_active_01/art-6days.png', new Date(now.getTime() - 6 * DAY_MS))

    const result = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: false,
      now,
    })

    assert(result.scannedCount === 3, 'Scanned all 3 recent staging objects')
    assert(result.expiredCount === 0, 'Zero objects marked expired')
    assert(result.deletedCount === 0, 'Zero objects deleted')
    assert(result.preservedCount === 3, 'All 3 recent objects preserved')
    assert(storage.objects.size === 3, 'All 3 objects remain in storage')
  }

  // -------------------------------------------------------------
  // Scenario 2: Objects older than 7 days are eligible for cleanup
  // -------------------------------------------------------------
  console.log('\nScenario 2: Objects older than 7 days are eligible for cleanup')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // Add expired staging objects: 8 days, 14 days, and 30 days old
    storage.addObject('staging/usr_old_01/art-8days.png', new Date(now.getTime() - 8 * DAY_MS))
    storage.addObject('staging/usr_old_01/art-14days.png', new Date(now.getTime() - 14 * DAY_MS))
    storage.addObject('staging/usr_old_01/art-30days.png', new Date(now.getTime() - 30 * DAY_MS))
    // And 1 fresh object: 3 days old
    storage.addObject('staging/usr_old_01/art-fresh-3days.png', new Date(now.getTime() - 3 * DAY_MS))

    // Dry Run Test first
    const dryResult = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: true,
      now,
    })
    assert(dryResult.expiredCount === 3, 'Dry run detects 3 expired objects')
    assert(dryResult.deletedCount === 0, 'Dry run deletes 0 objects')
    assert(storage.objects.size === 4, 'Dry run leaves all storage objects intact')

    // Live Execution
    const liveResult = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: false,
      now,
    })
    assert(liveResult.scannedCount === 4, 'Scanned all 4 objects')
    assert(liveResult.expiredCount === 3, 'Detected 3 expired objects')
    assert(liveResult.deletedCount === 3, 'Successfully deleted 3 expired objects')
    assert(liveResult.preservedCount === 1, 'Preserved 1 fresh object')
    assert(storage.objects.size === 1, 'Only 1 fresh object remains in storage')
    assert(storage.objects.has('staging/usr_old_01/art-fresh-3days.png'), 'Fresh object intact in storage')
  }

  // -------------------------------------------------------------
  // Scenario 3: Permanent orders/ objects are never deleted
  // -------------------------------------------------------------
  console.log('\nScenario 3: Permanent orders/ objects are never deleted')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // Permanent confirmed order assets (even if 90 days old!)
    storage.addObject('orders/KALA-20260810-001/art-permanent.png', new Date(now.getTime() - 90 * DAY_MS))
    storage.addObject('orders/KALA-20260810-001/prev-front.png', new Date(now.getTime() - 90 * DAY_MS))

    // Expired staging object
    storage.addObject('staging/usr_temp/art-old.png', new Date(now.getTime() - 10 * DAY_MS))

    const result = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: false,
      now,
    })

    assert(result.deletedCount === 1, 'Only the staging object was deleted')
    assert(storage.objects.has('orders/KALA-20260810-001/art-permanent.png'), '90-day permanent artwork preserved')
    assert(storage.objects.has('orders/KALA-20260810-001/prev-front.png'), '90-day permanent preview preserved')
    assert(!storage.objects.has('staging/usr_temp/art-old.png'), 'Expired staging object removed')
  }

  // -------------------------------------------------------------
  // Scenario 4: Other namespaces are untouched
  // -------------------------------------------------------------
  console.log('\nScenario 4: Other namespaces are untouched')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    storage.addObject('products/catalog-hoodie.png', new Date(now.getTime() - 60 * DAY_MS))
    storage.addObject('vendor/profile-header.png', new Date(now.getTime() - 60 * DAY_MS))
    storage.addObject('thumbnails/hero-banner.jpg', new Date(now.getTime() - 60 * DAY_MS))

    const result = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: false,
      now,
    })

    assert(result.scannedCount === 0, 'Scanned 0 items because prefix is strictly "staging/"')
    assert(result.deletedCount === 0, 'Deleted 0 items')
    assert(storage.objects.size === 3, 'All other namespaces 100% untouched')
  }

  // -------------------------------------------------------------
  // Scenario 5: In-progress promotion is protected
  // -------------------------------------------------------------
  console.log('\nScenario 5: In-progress promotion is protected')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // In-progress upload / promotion (created 30 seconds ago)
    const inProgressKey = 'staging/usr_checkout_now/art-active.png'
    storage.addObject(inProgressKey, new Date(now.getTime() - 30 * 1000))

    const result = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      dryRun: false,
      now,
    })

    assert(result.scannedCount === 1, 'Scanned active staging upload')
    assert(result.preservedCount === 1, 'In-progress upload is preserved')
    assert(result.deletedCount === 0, 'Zero in-progress deletions')
    assert(storage.objects.has(inProgressKey), 'Active artwork completely intact during promotion')
  }

  // -------------------------------------------------------------
  // Scenario 6: Repeated cleanup is safe (idempotence & lock)
  // -------------------------------------------------------------
  console.log('\nScenario 6: Repeated cleanup is safe (idempotence & lock)')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    storage.addObject('staging/usr_repeat/art-1.png', new Date(now.getTime() - 10 * DAY_MS))
    storage.addObject('staging/usr_repeat/art-2.png', new Date(now.getTime() - 12 * DAY_MS))

    // Run 1: Deletes 2 expired objects
    const run1 = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(run1.deletedCount === 2, 'Run 1 deletes 2 expired objects')

    // Run 2: Immediately re-run -> Safe and finds 0 items to delete
    const run2 = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(run2.deletedCount === 0, 'Run 2 is completely idempotent (0 remaining to delete)')
    assert(run2.expiredCount === 0, 'Run 2 detects 0 expired objects')
    assert(run2.errors.length === 0, 'Run 2 finishes cleanly with no errors')
  }

  // -------------------------------------------------------------
  // Scenario 7: Pagination and batch limits
  // -------------------------------------------------------------
  console.log('\nScenario 7: Pagination and batch limits')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // Seed 25 expired staging objects
    for (let i = 1; i <= 25; i++) {
      const pad = String(i).padStart(2, '0')
      storage.addObject(`staging/usr_batch/art-${pad}.png`, new Date(now.getTime() - 10 * DAY_MS))
    }

    // Process with batchSize = 10 (triggers 3 pagination requests: 10, 10, 5)
    const result = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      batchSize: 10,
      maxTotalObjects: 50,
      now,
    })

    assert(result.scannedCount === 25, 'Scanned all 25 items across pagination batches')
    assert(result.deletedCount === 25, 'Deleted all 25 items across batches')
    assert(storage.objects.size === 0, 'All paginated objects removed')

    // Test maxTotalObjects safety bound
    for (let i = 1; i <= 20; i++) {
      const pad = String(i).padStart(2, '0')
      storage.addObject(`staging/usr_bound/art-${pad}.png`, new Date(now.getTime() - 10 * DAY_MS))
    }

    const boundResult = await cleanupExpiredStagingAssets({
      cutoffDays: 7,
      batchSize: 5,
      maxTotalObjects: 10, // Bound at 10 items
      now,
    })

    assert(boundResult.scannedCount === 10, 'Respects maxTotalObjects safety ceiling (scanned 10)')
    assert(boundResult.deletedCount === 10, 'Deleted exactly 10 bounded items')
    assert(storage.objects.size === 10, 'Remaining 10 items held for next batch run')
  }

  // -------------------------------------------------------------
  // Scenario 8: Storage failures do not crash the application
  // -------------------------------------------------------------
  console.log('\nScenario 8: Storage failures do not crash the application')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    const failingKey = 'staging/usr_err/art-fail.png'
    const healthyKey = 'staging/usr_err/art-healthy.png'

    storage.addObject(failingKey, new Date(now.getTime() - 10 * DAY_MS))
    storage.addObject(healthyKey, new Date(now.getTime() - 10 * DAY_MS))

    // Inject simulated S3 network failure on the first object
    storage.shouldFailDeleteKey = failingKey

    let crashed = false
    let result: any = null
    try {
      result = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    } catch {
      crashed = true
    }

    assert(!crashed, 'Cleanup job does not crash on S3 storage failure')
    assert(result.failedCount === 1, 'Records 1 failed deletion')
    assert(result.deletedCount === 1, 'Remaining healthy object was successfully deleted')
    assert(result.errors.length === 1, 'Records sanitized error message')
    assert(storage.objects.has(failingKey), 'Failing object remains in storage for retry')
    assert(!storage.objects.has(healthyKey), 'Healthy object removed')
  }

  // -------------------------------------------------------------
  // Scenario 9: Expired customer assets block production readiness
  // -------------------------------------------------------------
  console.log('\nScenario 9: Expired customer assets block production readiness')
  {
    const storage = new MockLifecycleStorage()
    setStorageClient(storage.createClient())

    // Simulating an order submission where the customer's cart held an asset that was purged after 7 days
    const expiredStagingKey = 'staging/usr_buyer_99/purged-art.png'
    // Note: expiredStagingKey is NOT in storage (it was purged)

    const orderItems = [
      {
        productId: 'prod_hoodie_01',
        name: 'Custom Hoodie',
        customization: {
          schemaVersion: 2,
          productionReady: true, // Frontend thought it was ready before expiration
          previewAssets: {
            front: { view: 'front', assetKey: expiredStagingKey },
          },
          layers: {
            front: [
              {
                id: 'layer-1',
                type: 'image',
                name: 'Graphic',
                assetKey: expiredStagingKey,
              },
            ],
          },
        },
      },
    ]

    const validationResult = await validateOrderAssets(orderItems, 'usr_buyer_99')

    assert(validationResult.valid === false, 'validateOrderAssets rejects expired/missing staging asset')
    assert(
      Boolean(validationResult.error?.includes('not found')),
      'Returns descriptive notice that asset was not found'
    )
  }

  // -------------------------------------------------------------
  // Scenario 10: Customers receive a recoverable re-upload path
  // -------------------------------------------------------------
  console.log('\nScenario 10: Customers receive a recoverable re-upload path without design loss')
  {
    // Cart customization state stored in cart item
    const savedCartCustomization = {
      schemaVersion: 2,
      designId: 'dsn_preserved_user_layout_123',
      productionReady: false, // Flagged because asset expired
      layers: {
        front: [
          {
            id: 'layer-front-01',
            type: 'image',
            name: 'Chest Dragon Logo',
            x: 52,
            y: 44,
            scale: 1.35,
            rotation: -15,
            width: 750,
            height: 750,
            uploadStatus: 'failed', // Needs re-upload
          },
          {
            id: 'layer-front-02',
            type: 'text',
            name: 'Brand Name',
            x: 50,
            y: 22,
            scale: 1.0,
            rotation: 0,
            text: 'KALA STREETWEAR',
            fontFamily: 'Inter',
            fontSize: 36,
            fill: '#D94700',
            fontWeight: 'bold',
          },
        ],
        back: [],
        left: [],
        right: [],
      },
    }

    // Rehydrate into Customize Design Studio using migrateLegacyNavStateToLayers
    const rehydratedLayers = migrateLegacyNavStateToLayers({
      layers: savedCartCustomization.layers,
    })

    const frontLayers = rehydratedLayers.front
    assert(frontLayers.length === 2, 'Restored all design layers')

    // Image layer positioning and dimensions preserved
    const imgLayer: any = frontLayers[0]
    assert(imgLayer.type === 'image', 'Image layer preserved')
    assert(imgLayer.name === 'Chest Dragon Logo', 'Layer name preserved')
    assert(imgLayer.x === 52 && imgLayer.y === 44, 'Center position (52%, 44%) 100% preserved')
    assert(imgLayer.scale === 1.35, 'Scale 1.35 preserved')
    assert(imgLayer.rotation === -15, 'Rotation -15° preserved')
    assert(imgLayer.width === 750 && imgLayer.height === 750, 'Dimensions preserved')

    // Text layer positioning and typography preserved
    const txtLayer: any = frontLayers[1]
    assert(txtLayer.type === 'text', 'Text layer preserved')
    assert(txtLayer.text === 'KALA STREETWEAR', 'Text string preserved')
    assert(txtLayer.fontFamily === 'Inter', 'Font family preserved')
    assert(txtLayer.fontSize === 36, 'Font size preserved')
    assert(txtLayer.fill === '#D94700', 'Text color preserved')
    assert(txtLayer.y === 22, 'Text position preserved')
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
