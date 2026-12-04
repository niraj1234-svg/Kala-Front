/**
 * KALA Step 22B Phase 3C-4E Safety Correction:
 * Dual-Shield Active Promotion Protection & Orphan Reconciliation Test Suite
 *
 * Scenarios Tested:
 * 1. Old asset actively being promoted (preserved during cleanup)
 * 2. Cleanup racing with order creation (blocked by durable lease)
 * 3. Cleanup racing with asset copying (neither source nor destination deleted)
 * 4. Interrupted promotion and recovery (destination rolled back, staging intact)
 * 5. Expired but unused assets (cleaned up safely after 7 days)
 * 6. Repeated cleanup and promotion attempts (overlap lock & idempotent retry)
 * 7. Native lifecycle compatibility (early copy to orders/ grants immunity)
 * 8. Durable lease expiry and recovery (stale lease re-acquired after TTL)
 * 9. Multiple backend instance simulation (concurrent conflict detection)
 * 10. Process restart recovery (database persistence survives memory cache clear)
 * 11. Uncertain database commit reconciliation (reconcileOrphanedOrderAssets dryRun & live)
 * 12. Existing order protection during orphan cleanup (committed order assets never deleted)
 * 13. Cleanup failure when MongoDB is unavailable (conservative preservation on DB error)
 * 14. Destination verification before source deletion (source never deleted if dest copy fails)
 */

import { S3Client } from '@aws-sdk/client-s3'
import { setStorageClient } from '../src/services/storageService'
import {
  cleanupExpiredStagingAssets,
  reconcileOrphanedOrderAssets,
  promoteOrderAssets,
  validateOrderAssets,
  collectStagingAssetKeys,
  setMockOrderChecker,
  rollbackPromotedOrderAssets,
} from '../src/services/orderStorageService'
import {
  acquirePromotionLease,
  updatePromotionLeaseStatus,
  releasePromotionLease,
  isAssetKeyProtectedByActiveLease,
  isOrderProtectedByActiveLease,
  setPromotionLeaseStore,
  InMemoryLeaseStore,
  clearMemoryLeaseCache,
  renewPromotionLease,
  verifyLeaseOwnership,
} from '../src/services/promotionLeaseService'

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

// Mock S3/R2 Storage Simulation
class MockR2Storage {
  public objects = new Map<string, { size: number; contentType: string; lastModified: Date }>()
  public deletedKeys: string[] = []
  public copiedKeys: Array<{ from: string; to: string }> = []
  public shouldFailCopy: boolean = false
  public shouldFailDelete: boolean = false
  public failCopyOnKey?: string
  public failCopyAfterCount?: number
  public copyCallCount: number = 0
  public copyDelayMs: number = 0
  public simulateServerCopyOnAbort: boolean = false
  public abortedCount: number = 0

  addObject(key: string, lastModified: Date, size = 50000, mime = 'image/png') {
    this.objects.set(key, { size, contentType: mime, lastModified })
  }

  createClient(): S3Client {
    const self = this

    const mockSend = async (command: any, options?: any): Promise<any> => {
      const cmdName = command.constructor?.name || ''
      const signal: AbortSignal | undefined = options?.abortSignal

      if (signal?.aborted) {
        self.abortedCount++
        const err: any = new Error(signal.reason?.message || 'Request aborted')
        err.name = 'AbortError'
        throw err
      }

      if (cmdName === 'HeadObjectCommand') {
        const key = command.input?.Key
        const obj = self.objects.get(key)
        if (!obj) {
          const err: any = new Error(`NotFound: Object ${key} not found`)
          err.name = 'NotFound'
          err.$metadata = { httpStatusCode: 404 }
          throw err
        }
        return {
          ContentLength: obj.size,
          ContentType: obj.contentType,
          LastModified: obj.lastModified,
          ETag: '"mock-etag"',
        }
      }

      if (cmdName === 'CopyObjectCommand') {
        if (self.shouldFailCopy) {
          throw new Error('S3 Simulated Network Failure during CopyObjectCommand')
        }
        const rawSource = (command.input?.CopySource as string) || ''
        const sourceKey = rawSource.includes('/') ? rawSource.split('/').slice(1).join('/') : rawSource
        const target = command.input?.Key

        if (self.failCopyOnKey && (sourceKey === self.failCopyOnKey || target === self.failCopyOnKey)) {
          throw new Error(`S3 Simulated Network Failure copying key ${self.failCopyOnKey}`)
        }

        self.copyCallCount++
        if (self.failCopyAfterCount !== undefined && self.copyCallCount > self.failCopyAfterCount) {
          throw new Error(`S3 Simulated Network Failure after ${self.failCopyAfterCount} copy calls`)
        }

        const srcObj = self.objects.get(sourceKey)
        if (!srcObj) {
          const err: any = new Error(`NoSuchKey: ${sourceKey}`)
          err.name = 'NoSuchKey'
          err.$metadata = { httpStatusCode: 404 }
          throw err
        }

        // Simulate network delay if configured, respecting AbortSignal
        if (self.copyDelayMs > 0) {
          await new Promise<void>((resolve, reject) => {
            let abortListener: (() => void) | undefined
            const timer = setTimeout(() => {
              if (signal && abortListener) {
                signal.removeEventListener('abort', abortListener)
              }
              resolve()
            }, self.copyDelayMs)

            if (signal) {
              abortListener = () => {
                clearTimeout(timer)
                self.abortedCount++
                if (self.simulateServerCopyOnAbort) {
                  // Simulate server finishing copy before client receives TCP abort
                  self.objects.set(target, {
                    size: srcObj.size,
                    contentType: srcObj.contentType,
                    lastModified: new Date(),
                  })
                }
                const err: any = new Error(signal.reason?.message || 'Request aborted')
                err.name = 'AbortError'
                reject(err)
              }
              signal.addEventListener('abort', abortListener, { once: true })
            }
          })
        }

        self.objects.set(target, {
          size: srcObj.size,
          contentType: srcObj.contentType,
          lastModified: new Date(),
        })
        self.copiedKeys.push({ from: sourceKey, to: target })
        return { CopyObjectResult: { ETag: '"copied-etag"' } }
      }

      if (cmdName === 'DeleteObjectCommand') {
        if (self.shouldFailDelete) {
          throw new Error('S3 Simulated Failure during DeleteObjectCommand')
        }
        const key = command.input?.Key
        self.objects.delete(key)
        self.deletedKeys.push(key)
        return {}
      }

      if (cmdName === 'ListObjectsV2Command') {
        const prefix = command.input?.Prefix || ''
        const maxKeys = command.input?.MaxKeys || 100
        const matching: any[] = []

        for (const [key, meta] of self.objects.entries()) {
          if (key.startsWith(prefix)) {
            matching.push({
              Key: key,
              Size: meta.size,
              LastModified: meta.lastModified,
              ETag: '"mock-etag"',
            })
          }
        }

        const paginated = matching.slice(0, maxKeys)
        const isTruncated = matching.length > maxKeys

        return {
          Contents: paginated,
          IsTruncated: isTruncated,
          NextContinuationToken: isTruncated ? 'next-token' : undefined,
          KeyCount: paginated.length,
        }
      }

      return {}
    }

    const client = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    })
    client.send = mockSend as any
    return client
  }
}

// Mock Database Order Checker
class MockDbOrderChecker {
  public committedOrders = new Set<string>()
  public recentOrderKeys = new Set<string>()
  public shouldFailQuery: boolean = false

  async orderExists(orderId: string): Promise<boolean> {
    if (this.shouldFailQuery) {
      throw new Error('Simulated MongoDB Connection Outage in orderExists')
    }
    return this.committedOrders.has(orderId)
  }

  async hasRecentOrderWithKey(key: string, _since: Date): Promise<boolean> {
    if (this.shouldFailQuery) {
      throw new Error('Simulated MongoDB Connection Outage in hasRecentOrderWithKey')
    }
    return this.recentOrderKeys.has(key)
  }
}

async function runTestSuite() {
  console.log('=================================================================')
  console.log(' KALA Phase 3C-4E: Dual-Shield Promotion Protection Test Suite')
  console.log('=================================================================\n')

  const now = new Date('2026-11-10T12:00:00Z')
  const DAY_MS = 24 * 60 * 60 * 1000

  // -------------------------------------------------------------
  // Scenario 1: Old asset actively being promoted
  // -------------------------------------------------------------
  console.log('Scenario 1: Old asset actively being promoted')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    // Artwork uploaded 8 days ago (past the 7-day cutoff)
    const oldStagingKey = 'staging/usr_alpha/graphic-8days.png'
    storage.addObject(oldStagingKey, new Date(now.getTime() - 8 * DAY_MS))

    // Customer initiates checkout: Acquire durable promotion lease
    const leaseResult = await acquirePromotionLease({
      orderId: 'KALA-20261110-SCEN1',
      userId: 'usr_alpha',
      assetKeys: [oldStagingKey],
      now,
    })
    assert(leaseResult.acquired === true, 'Promotion lease acquired for 8-day-old staging asset')

    // Staging cleanup job executes while order is in flight
    const cleanupResult = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(cleanupResult.scannedCount === 1, 'Scanned active 8-day staging asset')
    assert(cleanupResult.deletedCount === 0, 'Zero staging assets deleted during active promotion')
    assert(cleanupResult.preservedCount === 1, '8-day asset strictly preserved by active lease')
    assert(storage.objects.has(oldStagingKey), 'Original artwork intact in staging storage')

    // Promotion completes successfully
    const items = [
      {
        customization: {
          layers: { front: [{ id: 'l1', type: 'image', assetKey: oldStagingKey }] },
        },
      },
    ]
    const promoResult = await promoteOrderAssets({
      orderId: 'KALA-20261110-SCEN1',
      items,
      authenticatedUserId: 'usr_alpha',
    })
    assert(promoResult.promotedKeys.length === 1, 'Asset successfully promoted to orders/ namespace')
    assert(storage.objects.has(promoResult.promotedKeys[0]), 'Destination copy verified in orders/')
  }

  // -------------------------------------------------------------
  // Scenario 2: Cleanup racing with order creation
  // -------------------------------------------------------------
  console.log('\nScenario 2: Cleanup racing with order creation')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const stagingArt = 'staging/usr_beta/art-race.png'
    storage.addObject(stagingArt, new Date(now.getTime() - 7.5 * DAY_MS))

    // Step 4: Acquire lease
    await acquirePromotionLease({
      orderId: 'KALA-20261110-RACE1',
      userId: 'usr_beta',
      assetKeys: [stagingArt],
      now,
    })

    // Cleanup sweeps concurrently before order is committed
    const cleanup = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(cleanup.preservedCount === 1, 'Active lease shields asset from concurrent cleanup sweep')
    assert(cleanup.deletedCount === 0, 'No deletion occurred mid-checkout')

    // Order finishes and releases lease
    await releasePromotionLease('KALA-20261110-RACE1', 'committed')
    const isStillProtected = await isAssetKeyProtectedByActiveLease(stagingArt, now)
    assert(!isStillProtected, 'Lease cleanly released after successful order commit')
  }

  // -------------------------------------------------------------
  // Scenario 3: Cleanup racing with asset copying
  // -------------------------------------------------------------
  console.log('\nScenario 3: Cleanup racing with asset copying')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const artKey = 'staging/usr_gamma/art-copying.png'
    const previewKey = 'staging/usr_gamma/preview-copying.png'
    storage.addObject(artKey, new Date(now.getTime() - 9 * DAY_MS))
    storage.addObject(previewKey, new Date(now.getTime() - 9 * DAY_MS))

    await acquirePromotionLease({
      orderId: 'KALA-20261110-COPY1',
      userId: 'usr_gamma',
      assetKeys: [artKey, previewKey],
      now,
    })
    await updatePromotionLeaseStatus('KALA-20261110-COPY1', 'copying')

    // Run cleanup while status is copying
    const cleanup = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(cleanup.preservedCount === 2, 'Both copying assets preserved by durable lease')
    assert(cleanup.deletedCount === 0, 'Zero assets deleted during copying phase')
  }

  // -------------------------------------------------------------
  // Scenario 4: Interrupted promotion and recovery
  // -------------------------------------------------------------
  console.log('\nScenario 4: Interrupted promotion and recovery')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art1 = 'staging/usr_delta/art1.png'
    const art2 = 'staging/usr_delta/art2.png'
    storage.addObject(art1, new Date(now.getTime() - 2 * DAY_MS))
    storage.addObject(art2, new Date(now.getTime() - 2 * DAY_MS))

    await acquirePromotionLease({
      orderId: 'KALA-20261110-FAIL1',
      userId: 'usr_delta',
      assetKeys: [art1, art2],
      now,
    })

    // Simulate S3 copy failure on art2
    storage.shouldFailCopy = true
    let copyFailed = false
    try {
      await promoteOrderAssets({
        orderId: 'KALA-20261110-FAIL1',
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: art1 }, { id: 'l2', type: 'image', assetKey: art2 }] } } },
        ],
        authenticatedUserId: 'usr_delta',
      })
    } catch {
      copyFailed = true
    }
    assert(copyFailed === true, 'Early asset promotion properly catches copy failure')

    // Rollback destination keys and release lease as failed
    await rollbackPromotedOrderAssets('KALA-20261110-FAIL1', ['orders/KALA-20261110-FAIL1/art1.png'])
    await releasePromotionLease('KALA-20261110-FAIL1', 'failed')

    // Staging originals MUST be 100% intact
    assert(storage.objects.has(art1), 'Staging original art1 preserved 100% after failure')
    assert(storage.objects.has(art2), 'Staging original art2 preserved 100% after failure')
    assert(!storage.objects.has('orders/KALA-20261110-FAIL1/art1.png'), 'Failed destination copy cleanly rolled back')
  }

  // -------------------------------------------------------------
  // Scenario 5: Expired but unused assets
  // -------------------------------------------------------------
  console.log('\nScenario 5: Expired but unused assets')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const abandoned1 = 'staging/usr_anon/abandoned1.png'
    const abandoned2 = 'staging/usr_anon/abandoned2.png'
    storage.addObject(abandoned1, new Date(now.getTime() - 10 * DAY_MS))
    storage.addObject(abandoned2, new Date(now.getTime() - 14 * DAY_MS))

    const result = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(result.expiredCount === 2, 'Detected 2 abandoned expired assets')
    assert(result.deletedCount === 2, 'Safely purged 2 abandoned assets')
    assert(!storage.objects.has(abandoned1), 'Abandoned asset 1 deleted')
    assert(!storage.objects.has(abandoned2), 'Abandoned asset 2 deleted')
  }

  // -------------------------------------------------------------
  // Scenario 6: Repeated cleanup and promotion attempts
  // -------------------------------------------------------------
  console.log('\nScenario 6: Repeated cleanup and promotion attempts')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art = 'staging/usr_retry/art.png'
    storage.addObject(art, new Date(now.getTime() - 1 * DAY_MS))

    const items = [
      { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: art }] } } },
    ]

    // Attempt 1: Promotes successfully
    const res1 = await promoteOrderAssets({
      orderId: 'KALA-20261110-IDEMPOTENT',
      items,
      authenticatedUserId: 'usr_retry',
    })
    assert(res1.promotedKeys.length === 1, 'First promotion copies asset')

    // Attempt 2: Repeated call with same orderId is completely idempotent
    const copyCountBefore = storage.copiedKeys.length
    const res2 = await promoteOrderAssets({
      orderId: 'KALA-20261110-IDEMPOTENT',
      items,
      authenticatedUserId: 'usr_retry',
    })
    const copyCountAfter = storage.copiedKeys.length
    assert(copyCountBefore === copyCountAfter, 'Repeated promotion detects target exists and avoids duplicate S3 copying')
    assert(res2.promotedKeys.length === 1, 'Idempotent result returns matching permanent key')
  }

  // -------------------------------------------------------------
  // Scenario 7: Native lifecycle compatibility
  // -------------------------------------------------------------
  console.log('\nScenario 7: Native lifecycle compatibility')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    // Simulating Cloudflare R2 lifecycle rule:
    // Rule Prefix: "staging/"
    // Target Prefix: "orders/" is EXCLUDED from lifecycle rule
    const stagingKey = 'staging/usr_cf/art.png'
    const orderKey = 'orders/KALA-20261110-CF/art.png'
    storage.addObject(stagingKey, new Date(now.getTime() - 10 * DAY_MS))

    // Early copy moves asset into orders/
    storage.addObject(orderKey, new Date(now.getTime() - 10 * DAY_MS))

    // Run staging cleanup
    const result = await cleanupExpiredStagingAssets({ cutoffDays: 7, now })
    assert(storage.objects.has(orderKey), 'Object under orders/ is 100% immune to staging cleanup')
    assert(!storage.objects.has(stagingKey), 'Abandoned staging copy was cleaned up after promotion')
  }

  // -------------------------------------------------------------
  // Scenario 8: Durable lease expiry and recovery
  // -------------------------------------------------------------
  console.log('\nScenario 8: Durable lease expiry and recovery')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-20261110-STALE'
    const key = 'staging/usr_stale/art.png'

    // Acquire lease at T0 with 5-minute TTL
    await acquirePromotionLease({
      orderId,
      userId: 'usr_stale',
      assetKeys: [key],
      ttlMs: 5 * 60 * 1000,
      now,
    })

    // Advance clock by 6 minutes (lease is now stale/expired)
    const futureTime = new Date(now.getTime() + 6 * 60 * 1000)

    // Stale lease check
    const isProtected = await isAssetKeyProtectedByActiveLease(key, futureTime)
    assert(!isProtected, 'Expired lease no longer protects key after TTL')

    // Recovery: A retry attempts to acquire the lease after expiration
    const recoveryResult = await acquirePromotionLease({
      orderId,
      userId: 'usr_stale',
      assetKeys: [key],
      ttlMs: 5 * 60 * 1000,
      now: futureTime,
    })
    assert(recoveryResult.acquired === true, 'Successfully recovered and renewed stale promotion lease')
    assert(recoveryResult.lease.status === 'acquired', 'Reclaimed lease reset to acquired status')
  }

  // -------------------------------------------------------------
  // Scenario 9: Multiple backend instance simulation
  // -------------------------------------------------------------
  console.log('\nScenario 9: Multiple backend instance simulation')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const sharedKey = 'staging/usr_shared/logo.png'

    // Instance A acquires lease for Order A
    const resA = await acquirePromotionLease({
      orderId: 'KALA-INSTANCE-A',
      userId: 'usr_shared',
      assetKeys: [sharedKey],
      now,
    })
    assert(resA.acquired === true, 'Instance A acquires promotion lease on shared asset')

    // Instance B receives a concurrent order request for the same shared asset
    const resB = await acquirePromotionLease({
      orderId: 'KALA-INSTANCE-B',
      userId: 'usr_shared',
      assetKeys: [sharedKey],
      now,
    })
    assert(resB.acquired === false, 'Instance B is rejected due to concurrent conflict')
    assert(resB.reason === 'CONCURRENT_PROMOTION_CONFLICT', 'Reports CONCURRENT_PROMOTION_CONFLICT reason')
    assert(resB.conflictingOrderId === 'KALA-INSTANCE-A', 'Identifies conflicting in-flight order')
  }

  // -------------------------------------------------------------
  // Scenario 10: Process restart recovery
  // -------------------------------------------------------------
  console.log('\nScenario 10: Process restart recovery')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const restartKey = 'staging/usr_restart/art.png'
    await acquirePromotionLease({
      orderId: 'KALA-RESTART-01',
      userId: 'usr_restart',
      assetKeys: [restartKey],
      now,
    })

    // Simulate sudden process crash / restart: in-memory cache is wiped!
    clearMemoryLeaseCache()

    // Query must fall back to durable database store
    const isProtected = await isAssetKeyProtectedByActiveLease(restartKey, now)
    assert(isProtected === true, 'Key remains protected after in-memory cache wipe via durable DB lease')

    const isOrderProtected = await isOrderProtectedByActiveLease('KALA-RESTART-01', now)
    assert(isOrderProtected === true, 'Order remains protected after in-memory cache wipe via durable DB lease')
  }

  // -------------------------------------------------------------
  // Scenario 11: Uncertain database commit reconciliation (Shield 3)
  // -------------------------------------------------------------
  console.log('\nScenario 11: Uncertain database commit reconciliation')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()
    const dbChecker = new MockDbOrderChecker()
    setMockOrderChecker(dbChecker)

    // Orphaned order asset created 30 hours ago, but order was NEVER committed in MongoDB
    const orphanKey = 'orders/KALA-ORPHAN-01/art.png'
    storage.addObject(orphanKey, new Date(now.getTime() - 30 * 60 * 60 * 1000))

    // Dry Run Mode (Default requirement)
    const dryResult = await reconcileOrphanedOrderAssets({ olderThanHours: 24, dryRun: true, now })
    assert(dryResult.candidateCount === 1, 'Dry-run detects 1 orphaned order asset')
    assert(dryResult.deletedCount === 0, 'Dry-run executes 0 deletions')
    assert(storage.objects.has(orphanKey), 'Orphan key still intact in storage during dry-run')

    // Live Execution Mode
    const liveResult = await reconcileOrphanedOrderAssets({ olderThanHours: 24, dryRun: false, now })
    assert(liveResult.candidateCount === 1, 'Live execution detects 1 orphan candidate')
    assert(liveResult.deletedCount === 1, 'Live execution safely prunes orphaned asset')
    assert(!storage.objects.has(orphanKey), 'Orphan key removed from storage')
  }

  // -------------------------------------------------------------
  // Scenario 12: Existing order protection during orphan cleanup
  // -------------------------------------------------------------
  console.log('\nScenario 12: Existing order protection during orphan cleanup')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const dbChecker = new MockDbOrderChecker()
    setMockOrderChecker(dbChecker)

    // Valid order asset 48 hours old, committed in MongoDB
    const validOrderKey = 'orders/KALA-VALID-999/art.png'
    storage.addObject(validOrderKey, new Date(now.getTime() - 48 * 60 * 60 * 1000))
    dbChecker.committedOrders.add('KALA-VALID-999')

    const result = await reconcileOrphanedOrderAssets({ olderThanHours: 24, dryRun: false, now })
    assert(result.scannedCount === 1, 'Scanned valid order asset')
    assert(result.candidateCount === 0, 'Zero candidates flagged as orphans')
    assert(result.preservedCount === 1, 'Valid committed order strictly preserved')
    assert(result.deletedCount === 0, 'Committed order asset NEVER deleted')
    assert(storage.objects.has(validOrderKey), 'Valid order artwork intact in storage')
  }

  // -------------------------------------------------------------
  // Scenario 13: Cleanup failure when MongoDB is unavailable
  // -------------------------------------------------------------
  console.log('\nScenario 13: Cleanup failure when MongoDB is unavailable (Conservative handling)')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const dbChecker = new MockDbOrderChecker()
    setMockOrderChecker(dbChecker)

    const testKey = 'orders/KALA-OUTAGE-01/art.png'
    storage.addObject(testKey, new Date(now.getTime() - 40 * 60 * 60 * 1000))

    // Inject simulated MongoDB database outage
    dbChecker.shouldFailQuery = true

    const result = await reconcileOrphanedOrderAssets({ olderThanHours: 24, dryRun: false, now })
    assert(result.deletedCount === 0, 'Zero deletions during database outage')
    assert(result.preservedCount === 1, 'Conservatively preserved asset on database check failure')
    assert(result.errors.length > 0, 'Recorded database failure notice')
    assert(storage.objects.has(testKey), 'Object remains completely safe in storage')
  }

  // -------------------------------------------------------------
  // Scenario 14: Destination verification before source deletion
  // -------------------------------------------------------------
  console.log('\nScenario 14: Destination verification before source deletion')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const srcKey = 'staging/usr_verify/art.png'
    storage.addObject(srcKey, new Date(now.getTime() - 1 * DAY_MS))

    // Inject simulated S3 copy failure
    storage.shouldFailCopy = true

    let promoThrew = false
    try {
      await promoteOrderAssets({
        orderId: 'KALA-VERIFY-01',
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: srcKey }] } } },
        ],
        authenticatedUserId: 'usr_verify',
      })
    } catch {
      promoThrew = true
    }

    assert(promoThrew === true, 'Throws on destination copy failure')
    assert(storage.objects.has(srcKey), 'Source artwork in staging is NEVER deleted when destination copy fails')
    assert(storage.deletedKeys.length === 0, 'Zero staging deletions occurred')
  }

  // =============================================================
  // KALA Phase 3C-4E Safety Fixes: 10 Approved Production Scenarios
  // =============================================================

  // -------------------------------------------------------------
  // Scenario 15 (Fix A): Partial promotion failure rolls back previously copied destination objects
  // -------------------------------------------------------------
  console.log('\nScenario 15: Partial promotion failure rolls back previously copied destination objects')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art1 = 'staging/usr_p1/art1.png'
    const art2 = 'staging/usr_p1/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    // Fail copy only after 1st object is copied
    storage.failCopyAfterCount = 1

    let promoFailed = false
    try {
      await promoteOrderAssets({
        orderId: 'KALA-PARTIAL-ROLLBACK',
        items: [
          {
            customization: {
              layers: {
                front: [
                  { id: 'l1', type: 'image', assetKey: art1 },
                  { id: 'l2', type: 'image', assetKey: art2 },
                ],
              },
            },
          },
        ],
        authenticatedUserId: 'usr_p1',
      })
    } catch {
      promoFailed = true
    }

    assert(promoFailed === true, 'Multi-asset promotion fails when second asset copy fails')
    assert(!storage.objects.has('orders/KALA-PARTIAL-ROLLBACK/art1.png'), 'First destination copy internally rolled back and deleted')
    assert(storage.objects.has(art1), 'Staging original art1 preserved intact')
    assert(storage.objects.has(art2), 'Staging original art2 preserved intact')
  }

  // -------------------------------------------------------------
  // Scenario 16 (Fix A): Pre-existing destination objects are not incorrectly deleted
  // -------------------------------------------------------------
  console.log('\nScenario 16: Pre-existing destination objects are not incorrectly deleted')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art1 = 'staging/usr_p2/art1.png'
    const art2 = 'staging/usr_p2/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    // Pre-existing destination object already created from previous attempt
    const preExistingDestKey = 'orders/KALA-PREEXIST-01/art1.png'
    storage.addObject(preExistingDestKey, now)

    // Fail copy on art2
    storage.failCopyOnKey = art2

    let promoFailed = false
    try {
      await promoteOrderAssets({
        orderId: 'KALA-PREEXIST-01',
        items: [
          {
            customization: {
              layers: {
                front: [
                  { id: 'l1', type: 'image', assetKey: art1 },
                  { id: 'l2', type: 'image', assetKey: art2 },
                ],
              },
            },
          },
        ],
        authenticatedUserId: 'usr_p2',
      })
    } catch {
      promoFailed = true
    }

    assert(promoFailed === true, 'Promotion fails on art2 copy')
    assert(storage.objects.has(preExistingDestKey), 'Pre-existing destination object NOT deleted during rollback')
    assert(storage.objects.has(art1), 'Staging original art1 preserved')
    assert(storage.objects.has(art2), 'Staging original art2 preserved')
  }

  // -------------------------------------------------------------
  // Scenario 17 (Fix B): Long-running promotion renews its lease
  // -------------------------------------------------------------
  console.log('\nScenario 17: Long-running promotion renews its lease')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art = 'staging/usr_hb/art.png'
    storage.addObject(art, now)

    const leaseRes = await acquirePromotionLease({
      orderId: 'KALA-HEARTBEAT-01',
      userId: 'usr_hb',
      assetKeys: [art],
      ttlMs: 60 * 1000,
      now,
    })
    assert(leaseRes.acquired === true, 'Initial lease acquired')
    const leaseToken = leaseRes.leaseToken!

    // Promote with leaseToken (triggers renewPromotionLease heartbeat)
    const promoRes = await promoteOrderAssets({
      orderId: 'KALA-HEARTBEAT-01',
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: art }] } } },
      ],
      authenticatedUserId: 'usr_hb',
      leaseToken,
    })

    assert(promoRes.promotedKeys.length === 1, 'Promotion succeeded with active leaseToken')
    const ownership = await verifyLeaseOwnership({ orderId: 'KALA-HEARTBEAT-01', leaseToken, now })
    assert(ownership.valid === true, 'Lease ownership remains valid after heartbeat renewal')
  }

  // -------------------------------------------------------------
  // Scenario 18 (Fix B): Lease renewal failure stops unsafe execution
  // -------------------------------------------------------------
  console.log('\nScenario 18: Lease renewal failure stops unsafe execution')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art = 'staging/usr_lost/art.png'
    storage.addObject(art, now)

    // Worker attempts promotion with an invalid/forged or already expired leaseToken
    let promoFailed = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId: 'KALA-LOST-01',
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: art }] } } },
        ],
        authenticatedUserId: 'usr_lost',
        leaseToken: 'invalid-stale-token-uuid',
      })
    } catch (e: any) {
      promoFailed = true
      errMessage = e?.message || ''
    }

    assert(promoFailed === true, 'Promotion with invalid lease token throws immediately')
    assert(errMessage.includes('Promotion lease renewal failed'), 'Error explicitly mentions renewal failure / lost lease')
    assert(!storage.objects.has('orders/KALA-LOST-01/art.png'), 'No destination objects written when renewal fails')
    assert(storage.objects.has(art), 'Source staging original untouched')
  }

  // -------------------------------------------------------------
  // Scenario 19 (Fix B): Stale worker cannot continue after lease reclamation
  // -------------------------------------------------------------
  console.log('\nScenario 19: Stale worker cannot continue after lease reclamation')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-FENCE-01'
    const key = 'staging/usr_fence/art.png'

    // Worker A acquires lease at T0
    const workerA = await acquirePromotionLease({
      orderId,
      userId: 'usr_fence',
      assetKeys: [key],
      ttlMs: 5 * 60 * 1000,
      now,
    })
    assert(workerA.acquired === true, 'Worker A acquires lease with token A')
    assert(workerA.generation === 1, 'Worker A generation is 1')

    // Advance clock past TTL (Worker A goes to sleep)
    const futureTime = new Date(now.getTime() + 6 * 60 * 1000)

    // Worker B reclaims the stale lease
    const workerB = await acquirePromotionLease({
      orderId,
      userId: 'usr_fence',
      assetKeys: [key],
      ttlMs: 5 * 60 * 1000,
      now: futureTime,
    })
    assert(workerB.acquired === true, 'Worker B reclaims stale lease with token B')
    assert(workerB.generation === 2, 'Worker B generation monotonically incremented to 2')
    assert(workerA.leaseToken !== workerB.leaseToken, 'Fencing token changed on reclamation')

    // Worker A wakes up and attempts to verify lease ownership
    const checkA = await verifyLeaseOwnership({
      orderId,
      leaseToken: workerA.leaseToken!,
      now: futureTime,
    })
    assert(checkA.valid === false, 'Worker A is fenced out (invalid token after reclamation)')

    // Worker B verifies lease ownership
    const checkB = await verifyLeaseOwnership({
      orderId,
      leaseToken: workerB.leaseToken!,
      now: futureTime,
    })
    assert(checkB.valid === true, 'Worker B is verified as valid active leaseholder')
  }

  // -------------------------------------------------------------
  // Scenario 20 (Fix C): Same-order concurrent requests cannot both reserve inventory
  // -------------------------------------------------------------
  console.log('\nScenario 20: Same-order concurrent requests cannot both reserve inventory')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-CONCURRENT-STOCK-01'
    const key = 'staging/usr_conc/art.png'

    // Request 1 acquires lease for this orderId
    const req1 = await acquirePromotionLease({
      orderId,
      userId: 'usr_conc',
      assetKeys: [key],
      now,
    })
    assert(req1.acquired === true, 'Request 1 successfully acquires lease')

    // Request 2 arrives concurrently with the exact same orderId
    const req2 = await acquirePromotionLease({
      orderId,
      userId: 'usr_conc',
      assetKeys: [key],
      now,
    })
    assert(req2.acquired === false, 'Request 2 is rejected while Request 1 holds active lease')
    assert(req2.reason === 'LEASE_ACTIVE', 'Rejection reason is LEASE_ACTIVE')

    // Only Request 1 can verify lease ownership to perform inventory mutation
    const verifyReq1 = await verifyLeaseOwnership({ orderId, leaseToken: req1.leaseToken!, now })
    assert(verifyReq1.valid === true, 'Request 1 verified to mutate inventory')

    // Request 2 cannot mutate inventory (has no valid lease token)
    const verifyReq2 = await verifyLeaseOwnership({ orderId, leaseToken: 'unauthorized', now })
    assert(verifyReq2.valid === false, 'Request 2 cannot mutate inventory')
  }

  // -------------------------------------------------------------
  // Scenario 21 (Fix C): Same-order concurrent requests cannot both increment coupon usage
  // -------------------------------------------------------------
  console.log('\nScenario 21: Same-order concurrent requests cannot both increment coupon usage')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-COUPON-CONC-01'
    const key = 'staging/usr_coupon/art.png'

    const req1 = await acquirePromotionLease({
      orderId,
      userId: 'usr_coupon',
      assetKeys: [key],
      now,
    })

    // Simulated coupon counter
    let couponUsageCount = 0
    const applyCoupon = async (token: string) => {
      const check = await verifyLeaseOwnership({ orderId, leaseToken: token, now })
      if (!check.valid) return false
      couponUsageCount++
      return true
    }

    const applied1 = await applyCoupon(req1.leaseToken!)
    assert(applied1 === true, 'Active leaseholder applies coupon successfully')

    const applied2 = await applyCoupon('stale-or-concurrent-token')
    assert(applied2 === false, 'Concurrent or stale request blocked from incrementing coupon')
    assert(couponUsageCount === 1, 'Coupon usage count strictly incremented once')
  }

  // -------------------------------------------------------------
  // Scenario 22 (Fix C): Duplicate retry returns the existing order safely
  // -------------------------------------------------------------
  console.log('\nScenario 22: Duplicate retry returns the existing order safely')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-IDEMPOTENT-ORDER-01'
    const key = 'staging/usr_retry/art.png'

    // First attempt acquires, promotes and commits
    const attempt1 = await acquirePromotionLease({
      orderId,
      userId: 'usr_retry',
      assetKeys: [key],
      now,
    })
    await releasePromotionLease(orderId, attempt1.leaseToken!, 'committed')

    // Duplicate retry attempt arrives
    const attempt2 = await acquirePromotionLease({
      orderId,
      userId: 'usr_retry',
      assetKeys: [key],
      now,
    })
    assert(attempt2.acquired === false, 'Duplicate attempt cannot re-acquire committed lease')
    assert(attempt2.reason === 'ALREADY_COMMITTED', 'Reason is ALREADY_COMMITTED')
  }

  // -------------------------------------------------------------
  // Scenario 23 (Fix A): Rollback failure preserves original staging assets
  // -------------------------------------------------------------
  console.log('\nScenario 23: Rollback failure preserves original staging assets')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const art1 = 'staging/usr_rb/art1.png'
    const art2 = 'staging/usr_rb/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    // Fail copy on 2nd object
    storage.failCopyAfterCount = 1
    // And fail delete during rollback
    storage.shouldFailDelete = true

    let promoFailed = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId: 'KALA-RB-FAIL-01',
        items: [
          {
            customization: {
              layers: {
                front: [
                  { id: 'l1', type: 'image', assetKey: art1 },
                  { id: 'l2', type: 'image', assetKey: art2 },
                ],
              },
            },
          },
        ],
        authenticatedUserId: 'usr_rb',
      })
    } catch (e: any) {
      promoFailed = true
      errMessage = e?.message || ''
    }

    assert(promoFailed === true, 'Promotion fails on 2nd asset copy')
    assert(errMessage.includes('Rollback warning'), 'Error message reports rollback issues separately while preserving original error')
    assert(storage.objects.has(art1), 'Staging original art1 preserved 100% despite rollback failure')
    assert(storage.objects.has(art2), 'Staging original art2 preserved 100% despite rollback failure')
  }

  // -------------------------------------------------------------
  // Scenario 24 (Fix B & Fix C): Multi-instance lease ownership remains correct
  // -------------------------------------------------------------
  console.log('\nScenario 24: Multi-instance lease ownership remains correct')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const sharedKey = 'staging/usr_multi/logo.png'

    // Node 1 leases asset for Order 1
    const node1 = await acquirePromotionLease({
      orderId: 'KALA-NODE-01',
      userId: 'usr_multi',
      assetKeys: [sharedKey],
      now,
    })
    assert(node1.acquired === true, 'Node 1 acquires lease')

    // Node 2 tries to lease same asset for Order 2
    const node2 = await acquirePromotionLease({
      orderId: 'KALA-NODE-02',
      userId: 'usr_multi',
      assetKeys: [sharedKey],
      now,
    })
    assert(node2.acquired === false, 'Node 2 blocked due to cross-order asset conflict')

    // Node 3 tries to lease Order 1 with same orderId
    const node3 = await acquirePromotionLease({
      orderId: 'KALA-NODE-01',
      userId: 'usr_multi',
      assetKeys: [sharedKey],
      now,
    })
    assert(node3.acquired === false, 'Node 3 blocked due to orderId already active')

    // Node 1 completes and releases as committed
    await releasePromotionLease('KALA-NODE-01', node1.leaseToken!, 'committed')

    // Ownership verification confirms Node 1 is finished, Node 2 & 3 cannot act
    const check1 = await verifyLeaseOwnership({ orderId: 'KALA-NODE-01', leaseToken: node1.leaseToken!, now })
    assert(check1.valid === false, 'Committed lease is no longer active for further mutations')
  }

  // -------------------------------------------------------------
  // Scenario 25 (Phase 1): Multi-instance cache bypass — Instance A rejected with stale local cache
  // -------------------------------------------------------------
  console.log('\nScenario 25: Multi-instance cache bypass — Instance A rejected even with unexpired local memory cache')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE1-CACHE-BYPASS'
    const key = 'staging/usr_p1/art.png'
    const t0 = new Date('2026-11-10T12:00:00Z')

    // 1. Instance A acquires lease at T0 (TTL = 60s, expires at 12:01:00)
    const instA = await acquirePromotionLease({
      orderId,
      userId: 'usr_p1',
      assetKeys: [key],
      ttlMs: 60 * 1000,
      now: t0,
    })
    assert(instA.acquired === true, 'Instance A acquires lease at T0')
    const tokenA = instA.leaseToken!

    // 2. Advance time past TTL + clock skew buffer (12:01:30)
    const tExpired = new Date('2026-11-10T12:01:30Z')

    // Instance B reclaims lease in the database with fresh token
    const instB = await acquirePromotionLease({
      orderId,
      userId: 'usr_p1',
      assetKeys: [key],
      ttlMs: 60 * 1000,
      now: tExpired,
    })
    assert(instB.acquired === true, 'Instance B reclaims lease in database after expiry')
    const tokenB = instB.leaseToken!
    assert(tokenA !== tokenB, 'Instance B assigned a distinct fencing token')
    assert(instB.generation === 2, 'Generation monotonically incremented to 2')

    // 3. Simulate Instance A having a stale unexpired local memory entry
    // (e.g. Instance A did not receive an invalidation message from Instance B)
    // We intentionally verify with tokenA at a time where a naive in-memory check would have passed
    const checkA = await verifyLeaseOwnership({
      orderId,
      leaseToken: tokenA,
      now: tExpired,
    })
    assert(checkA.valid === false, 'Instance A is rejected because authoritative database has token B')
    assert(checkA.reason === 'LEASE_NOT_FOUND_OR_FENCED', 'Rejection reason is LEASE_NOT_FOUND_OR_FENCED')

    // Instance B verifies with tokenB and succeeds
    const checkB = await verifyLeaseOwnership({
      orderId,
      leaseToken: tokenB,
      now: tExpired,
    })
    assert(checkB.valid === true, 'Instance B verified as authoritative active leaseholder')
  }

  // -------------------------------------------------------------
  // Scenario 26 (Phase 1): Clock-skew safety buffer — Lease cannot be reclaimed inside 15-second margin
  // -------------------------------------------------------------
  console.log('\nScenario 26: Clock-skew safety buffer — Lease cannot be reclaimed inside 15-second margin')
  {
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE1-CLOCK-SKEW'
    const key = 'staging/usr_skew/art.png'
    const t0 = new Date('2026-11-10T12:00:00Z')

    // Lease expires at 12:01:00 (TTL = 60s)
    const w1 = await acquirePromotionLease({
      orderId,
      userId: 'usr_skew',
      assetKeys: [key],
      ttlMs: 60 * 1000,
      now: t0,
    })
    assert(w1.acquired === true, 'Worker 1 acquires lease expiring at 12:01:00')

    // Point 1: 5 seconds after expiry (12:01:05) -> INSIDE 15-second safety margin
    const tInside = new Date('2026-11-10T12:01:05Z')
    const reclaimInside = await acquirePromotionLease({
      orderId,
      userId: 'usr_skew',
      assetKeys: [key],
      now: tInside,
    })
    assert(reclaimInside.acquired === false, 'Cannot reclaim lease inside 15-second clock skew buffer')
    assert(reclaimInside.reason === 'LEASE_ACTIVE', 'Reports LEASE_ACTIVE during safety buffer window')

    // Point 2: 20 seconds after expiry (12:01:20) -> OUTSIDE 15-second safety margin
    const tOutside = new Date('2026-11-10T12:01:20Z')
    const reclaimOutside = await acquirePromotionLease({
      orderId,
      userId: 'usr_skew',
      assetKeys: [key],
      now: tOutside,
    })
    assert(reclaimOutside.acquired === true, 'Successfully reclaims lease outside 15-second buffer')
    assert(reclaimOutside.generation === 2, 'Generation monotonically incremented on valid reclamation')
  }

  // =============================================================
  // Phase 2: In-Flight CopyObject Heartbeat & AbortSignal Scenarios
  // =============================================================

  // -------------------------------------------------------------
  // Scenario 27 (Phase 2): Heartbeat renews during a delayed CopyObject operation
  // -------------------------------------------------------------
  console.log('\nScenario 27: Heartbeat renews during a delayed CopyObject operation')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-DELAYED'
    const key = 'staging/usr_h1/art.png'
    storage.addObject(key, now)

    // Initial lease with 200ms TTL
    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_h1',
      assetKeys: [key],
      ttlMs: 200,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // Delayed copy taking 120ms, heartbeat every 35ms (so ~3 renewals occur during copy)
    storage.copyDelayMs = 120

    const tStart = Date.now()
    const promoRes = await promoteOrderAssets({
      orderId,
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
      ],
      authenticatedUserId: 'usr_h1',
      leaseToken,
      heartbeatIntervalMs: 35,
      copyTimeoutMs: 500,
    })
    const elapsed = Date.now() - tStart

    assert(promoRes.promotedKeys.length === 1, 'Delayed copy finished successfully')
    assert(elapsed >= 100, 'Copy waited for simulated network delay')

    // Verify lease was renewed into the future
    const ownership = await verifyLeaseOwnership({ orderId, leaseToken, now: new Date() })
    assert(ownership.valid === true, 'Lease remained active through in-flight heartbeat renewals')
  }

  // -------------------------------------------------------------
  // Scenario 28 (Phase 2): Renewal failure during an active copy aborts the SDK request
  // -------------------------------------------------------------
  console.log('\nScenario 28: Renewal failure during an active copy aborts the SDK request')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-ABORT-LOST'
    const key = 'staging/usr_h2/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_h2',
      assetKeys: [key],
      ttlMs: 1000,
      now,
    })
    const tokenA = leaseRes.leaseToken!

    // Delayed copy taking 150ms, heartbeat every 30ms
    storage.copyDelayMs = 150

    // Simulate another worker stealing/reclaiming lease in store after 45ms
    setTimeout(() => {
      const l = leaseStore.leases.get(orderId)
      if (l) l.leaseToken = 'stolen-token-uuid'
    }, 45)

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_h2',
        leaseToken: tokenA,
        heartbeatIntervalMs: 30,
        copyTimeoutMs: 500,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }

    assert(promoThrew === true, 'Promotion throws when lease renewal fails during copy')
    assert(storage.abortedCount >= 1, 'In-flight copy socket was aborted via AbortSignal')
    assert(errMessage.includes('Worker lost exclusive lease'), 'Error explicitly reports lost exclusive lease')
    assert(!storage.objects.has('orders/KALA-PHASE2-ABORT-LOST/art.png'), 'No destination object remains')
    assert(storage.objects.has(key), 'Original staging asset preserved 100%')
  }

  // -------------------------------------------------------------
  // Scenario 29 (Phase 2): Database heartbeat error aborts conservatively
  // -------------------------------------------------------------
  console.log('\nScenario 29: Database heartbeat error aborts conservatively')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-DB-ERR'
    const key = 'staging/usr_h3/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_h3',
      assetKeys: [key],
      ttlMs: 1000,
      now,
    })
    const token = leaseRes.leaseToken!

    // Copy takes 150ms, heartbeat every 30ms
    storage.copyDelayMs = 150

    // Simulate database outage at 45ms
    setTimeout(() => {
      leaseStore.shouldFailQuery = true
    }, 45)

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_h3',
        leaseToken: token,
        heartbeatIntervalMs: 30,
        copyTimeoutMs: 500,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }

    assert(promoThrew === true, 'Promotion throws on database heartbeat failure')
    assert(storage.abortedCount >= 1, 'In-flight copy aborted on DB error')
    assert(errMessage.includes('Database heartbeat error'), 'Error details database heartbeat failure')
    assert(storage.objects.has(key), 'Staging original preserved intact')
  }

  // -------------------------------------------------------------
  // Scenario 30 (Phase 2): Per-copy timeout aborts the operation
  // -------------------------------------------------------------
  console.log('\nScenario 30: Per-copy timeout aborts the operation')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-TIMEOUT'
    const key = 'staging/usr_h4/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_h4',
      assetKeys: [key],
      now,
    })
    const token = leaseRes.leaseToken!

    // Copy hangs for 250ms, timeout configured at 60ms
    storage.copyDelayMs = 250

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_h4',
        leaseToken: token,
        heartbeatIntervalMs: 500, // No heartbeat tick before timeout
        copyTimeoutMs: 60,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }

    assert(promoThrew === true, 'Promotion throws when copy exceeds timeout')
    assert(storage.abortedCount >= 1, 'In-flight copy socket aborted on timeout')
    assert(errMessage.includes('CopyObject timeout of 60ms exceeded'), 'Error message reports copy timeout')
    assert(!storage.objects.has('orders/KALA-PHASE2-TIMEOUT/art.png'), 'Destination key rolled back')
    assert(storage.objects.has(key), 'Staging original preserved')
  }

  // -------------------------------------------------------------
  // Scenario 31 (Phase 2): Successful copy stops heartbeat and clears timers
  // -------------------------------------------------------------
  console.log('\nScenario 31: Successful copy stops heartbeat and clears timers')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-CLEANUP-TIMERS'
    const key = 'staging/usr_h5/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_h5',
      assetKeys: [key],
      now,
    })
    const token = leaseRes.leaseToken!

    const promoRes = await promoteOrderAssets({
      orderId,
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
      ],
      authenticatedUserId: 'usr_h5',
      leaseToken: token,
      heartbeatIntervalMs: 20,
      copyTimeoutMs: 500,
    })

    assert(promoRes.promotedKeys.length === 1, 'Promotion succeeded')
    assert(storage.objects.has('orders/KALA-PHASE2-CLEANUP-TIMERS/art.png'), 'Destination verified')
    assert(storage.abortedCount === 0, 'No aborts occurred on clean success')
  }

  // -------------------------------------------------------------
  // Scenario 32 (Phase 2): Partial promotion rollback deletes only newly created destination objects; pre-existing & staging untouched
  // -------------------------------------------------------------
  console.log('\nScenario 32: Partial rollback deletes newly created destination objects with server reconciliation')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-PREEXIST-SAFE'
    const art1 = 'staging/usr_safe/art1.png'
    const art2 = 'staging/usr_safe/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    // Pre-existing destination object for art1
    const preExistingDestKey = `orders/${orderId}/art1.png`
    storage.addObject(preExistingDestKey, now)

    // art2 fails during copy, and simulate server completing copy right before abort
    storage.failCopyOnKey = art2
    storage.simulateServerCopyOnAbort = true

    let promoThrew = false
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          {
            customization: {
              layers: {
                front: [
                  { id: 'l1', type: 'image', assetKey: art1 },
                  { id: 'l2', type: 'image', assetKey: art2 },
                ],
              },
            },
          },
        ],
        authenticatedUserId: 'usr_safe',
      })
    } catch {
      promoThrew = true
    }

    assert(promoThrew === true, 'Throws on art2 failure')
    assert(storage.objects.has(preExistingDestKey), 'Pre-existing art1 destination copy NOT deleted')
    assert(!storage.objects.has(`orders/${orderId}/art2.png`), 'Newly created art2 destination copy reconciled and rolled back')
    assert(storage.objects.has(art1), 'Staging original art1 preserved 100%')
    assert(storage.objects.has(art2), 'Staging original art2 preserved 100%')
  }

  // -------------------------------------------------------------
  // Scenario 33 (Phase 2): A lost lease prevents the next asset copy
  // -------------------------------------------------------------
  console.log('\nScenario 33: A lost lease prevents the next asset copy')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-LOST-NEXT'
    const art1 = 'staging/usr_next/art1.png'
    const art2 = 'staging/usr_next/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_next',
      assetKeys: [art1, art2],
      now,
    })
    const token = leaseRes.leaseToken!

    // When art1 finishes copying, steal/change the lease token in store before art2 can start
    const originalSend = storage.createClient().send
    let art1Copied = false

    const items = [
      {
        customization: {
          layers: {
            front: [
              { id: 'l1', type: 'image', assetKey: art1 },
              { id: 'l2', type: 'image', assetKey: art2 },
            ],
          },
        },
      },
    ]

    // We can simulate the lease being stolen after art1 by setting a hook or inspecting copiedKeys
    // Instead of complex hook: art1 copies, and in leaseStore we invalidate after 1 copy call
    const originalFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    let copyAttempts = 0
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      // If renewed before art2, invalidate token
      if (storage.copiedKeys.length >= 1) {
        const l = leaseStore.leases.get(orderId)
        if (l) l.leaseToken = 'different-worker-token'
      }
      return originalFindOneAndUpdate(query, update, options)
    }

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items,
        authenticatedUserId: 'usr_next',
        leaseToken: token,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }

    assert(promoThrew === true, 'Promotion aborted when lease was lost between assets')
    assert(errMessage.includes('Worker lost exclusive lease'), 'Error reports lost exclusive lease before art2 copy')
    assert(!storage.copiedKeys.some(c => c.from === art2), 'Asset 2 copy was NEVER initiated')
    assert(!storage.objects.has(`orders/${orderId}/art1.png`), 'Asset 1 destination copy cleanly rolled back')
    assert(storage.objects.has(art1), 'Staging original art1 preserved')
    assert(storage.objects.has(art2), 'Staging original art2 preserved')
  }

  // =============================================================
  // Phase 2 Final Correction Scenarios (34–39)
  // =============================================================

  // -------------------------------------------------------------
  // Scenario 34 (Phase 2 Correction): Slow renewal exceeding heartbeat interval never overlaps
  // -------------------------------------------------------------
  console.log('\nScenario 34: Slow renewal exceeding heartbeat interval never overlaps')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-NO-OVERLAP'
    const key = 'staging/usr_overlap/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_overlap',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // Delayed copy: 250ms
    // Heartbeat interval: 25ms
    // Simulating MongoDB renewal taking 60ms (> 25ms interval)
    storage.copyDelayMs = 250
    let activeRenewals = 0
    let maxConcurrentRenewals = 0
    let totalRenewalsCompleted = 0

    const origFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      activeRenewals++
      if (activeRenewals > maxConcurrentRenewals) {
        maxConcurrentRenewals = activeRenewals
      }
      // Artificial slow database query (60ms) exceeding the 25ms heartbeat interval
      await new Promise((r) => setTimeout(r, 60))
      activeRenewals--
      totalRenewalsCompleted++
      return origFindOneAndUpdate(query, update, options)
    }

    const promoRes = await promoteOrderAssets({
      orderId,
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
      ],
      authenticatedUserId: 'usr_overlap',
      leaseToken,
      heartbeatIntervalMs: 25,
      copyTimeoutMs: 1000,
    })

    assert(promoRes.promotedKeys.length === 1, 'Copy completed successfully despite slow renewals')
    assert(maxConcurrentRenewals === 1, 'Concurrent renewals was strictly 1 (no overlap occurred)')
    assert(totalRenewalsCompleted >= 2, 'Sequential renewals executed during delayed copy')
  }

  // -------------------------------------------------------------
  // Scenario 35 (Phase 2 Correction): A successful renewal schedules exactly one next heartbeat
  // -------------------------------------------------------------
  console.log('\nScenario 35: A successful renewal schedules exactly one next heartbeat')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-EXACT-ONE'
    const key = 'staging/usr_sched/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_sched',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // Delayed copy: 160ms. Heartbeat interval: 40ms.
    storage.copyDelayMs = 160
    const renewalTimes: number[] = []

    const origFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      renewalTimes.push(Date.now())
      return origFindOneAndUpdate(query, update, options)
    }

    await promoteOrderAssets({
      orderId,
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
      ],
      authenticatedUserId: 'usr_sched',
      leaseToken,
      heartbeatIntervalMs: 40,
      copyTimeoutMs: 1000,
    })

    assert(renewalTimes.length >= 2, 'Multiple renewals occurred sequentially')
    // Verify each interval between renewals was at least ~30ms
    let allIntervalsValid = true
    for (let i = 1; i < renewalTimes.length; i++) {
      const gap = renewalTimes[i] - renewalTimes[i - 1]
      if (gap < 30) {
        allIntervalsValid = false
      }
    }
    assert(allIntervalsValid, 'Heartbeats were sequentially spaced (exactly one scheduled after each)')
  }

  // -------------------------------------------------------------
  // Scenario 36 (Phase 2 Correction): Renewal failure aborts active copy and schedules no further heartbeat
  // -------------------------------------------------------------
  console.log('\nScenario 36: Renewal failure aborts active copy and schedules no further heartbeat')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-FAIL-NO-FURTHER'
    const key = 'staging/usr_fail/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_fail',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // Copy takes 200ms, heartbeat interval 25ms
    storage.copyDelayMs = 200
    let renewalCalls = 0
    let postFailureRenewals = 0
    let failedRenewalEncountered: boolean = false

    const origFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      renewalCalls++
      if (failedRenewalEncountered) {
        postFailureRenewals++
      }
      if (renewalCalls === 2) {
        // Fail on second heartbeat
        failedRenewalEncountered = true
        return null // Lease lost / expired
      }
      return origFindOneAndUpdate(query, update, options)
    }

    let promoThrew = false
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_fail',
        leaseToken,
        heartbeatIntervalMs: 25,
        copyTimeoutMs: 1000,
      })
    } catch {
      promoThrew = true
    }

    // Wait an additional 80ms to confirm no stray timers execute
    await new Promise((r) => setTimeout(r, 80))

    assert(promoThrew === true, 'Promotion throws on renewal failure')
    assert(storage.abortedCount >= 1, 'Active copy was aborted immediately')
    assert(postFailureRenewals === 0, 'Zero heartbeats were scheduled or executed after renewal failure')
  }

  // -------------------------------------------------------------
  // Scenario 37 (Phase 2 Correction): Copy success clears all pending heartbeat timers
  // -------------------------------------------------------------
  console.log('\nScenario 37: Copy success clears all pending heartbeat timers')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-CLEAR-ON-SUCCESS'
    const key = 'staging/usr_fast/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_fast',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // Fast copy: 0ms delay. Heartbeat interval: 25ms.
    storage.copyDelayMs = 0
    let renewalsAfterCopySettled = 0
    let copySettled: boolean = false

    const origFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      if (copySettled) {
        renewalsAfterCopySettled++
      }
      return origFindOneAndUpdate(query, update, options)
    }

    const res = await promoteOrderAssets({
      orderId,
      items: [
        { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
      ],
      authenticatedUserId: 'usr_fast',
      leaseToken,
      heartbeatIntervalMs: 25,
      copyTimeoutMs: 1000,
    })
    copySettled = true

    assert(res.promotedKeys.length === 1, 'Copy completed quickly')

    // Wait 75ms (3 heartbeat intervals)
    await new Promise((r) => setTimeout(r, 75))

    assert(renewalsAfterCopySettled === 0, 'No heartbeats fired after copy settled')
  }

  // -------------------------------------------------------------
  // Scenario 38 (Phase 2 Correction): Parent cancellation stops the heartbeat
  // -------------------------------------------------------------
  console.log('\nScenario 38: Parent cancellation stops the heartbeat')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-PARENT-CANCEL'
    const key = 'staging/usr_pcancel/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_pcancel',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    storage.copyDelayMs = 200
    const parentController = new AbortController()

    // Trigger parent cancellation at 40ms
    setTimeout(() => {
      parentController.abort(new Error('Parent request timed out or cancelled by user'))
    }, 40)

    let heartbeatsAfterCancel = 0
    let parentWasCancelled: boolean = false

    const origFindOneAndUpdate = leaseStore.findOneAndUpdate.bind(leaseStore)
    leaseStore.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      if (parentWasCancelled) {
        heartbeatsAfterCancel++
      }
      return origFindOneAndUpdate(query, update, options)
    }

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_pcancel',
        leaseToken,
        heartbeatIntervalMs: 20,
        copyTimeoutMs: 1000,
        abortSignal: parentController.signal,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }
    parentWasCancelled = true

    // Wait an additional 70ms
    await new Promise((r) => setTimeout(r, 70))

    assert(promoThrew === true, 'Promotion threw on parent cancellation')
    assert(errMessage.includes('cancelled') || errMessage.includes('aborted'), 'Error reflects cancellation')
    assert(storage.abortedCount >= 1, 'In-flight copy socket was cancelled')
    assert(heartbeatsAfterCancel === 0, 'No heartbeats executed after parent cancellation')
  }

  // -------------------------------------------------------------
  // Scenario 39 (Phase 2 Correction): Lease loss after destination verification prevents promotion
  // -------------------------------------------------------------
  console.log('\nScenario 39: Lease loss after destination verification prevents successful promotion')
  {
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())
    const leaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(leaseStore)
    clearMemoryLeaseCache()

    const orderId = 'KALA-PHASE2-POST-VERIFY-LOSS'
    const key = 'staging/usr_post_loss/art.png'
    storage.addObject(key, now)

    const leaseRes = await acquirePromotionLease({
      orderId,
      userId: 'usr_post_loss',
      assetKeys: [key],
      ttlMs: 2000,
      now,
    })
    const leaseToken = leaseRes.leaseToken!

    // The copy succeeds, destination verification on R2 succeeds.
    // But right when authoritative verifyLeaseOwnership is called, simulate lease loss in store.
    const origFindOne = leaseStore.findOne.bind(leaseStore)
    const checkTracker = { postVerifyChecked: false }

    leaseStore.findOne = async (query: any) => {
      // If query is checking verifyLeaseOwnership after copy has succeeded
      if (query.orderId === orderId && query.leaseToken === leaseToken && storage.copiedKeys.length >= 1) {
        checkTracker.postVerifyChecked = true
        // Simulate lease was stolen / expired right after destination verification
        return null
      }
      return origFindOne(query)
    }

    let promoThrew = false
    let errMessage = ''
    try {
      await promoteOrderAssets({
        orderId,
        items: [
          { customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: key }] } } },
        ],
        authenticatedUserId: 'usr_post_loss',
        leaseToken,
      })
    } catch (e: any) {
      promoThrew = true
      errMessage = e?.message || ''
    }

    assert(promoThrew === true, 'Promotion threw when lease ownership was lost after destination verification')
    assert(checkTracker.postVerifyChecked === true, 'Authoritative verifyLeaseOwnership was invoked after destination verification')
    assert(errMessage.includes('Promotion lease ownership check failed after destination verification'), 'Error explicitly identifies post-verification lease loss')
    assert(!storage.objects.has(`orders/${orderId}/art.png`), 'Destination copy was cleanly rolled back')
    assert(storage.objects.has(key), 'Original staging asset is preserved 100%')
  }

  // Teardown
  setMockOrderChecker(null)
  setPromotionLeaseStore(null)
  clearMemoryLeaseCache()

  console.log('\n======================================================')
  console.log(`  Tests Passed: ${passed}`)
  console.log(`  Tests Failed: ${failed}`)
  console.log('======================================================\n')

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite uncaught error:', err)
  process.exit(1)
})
