/**
 * KALA Cloudflare R2 Orphaned Order Asset Reconciliation CLI Script
 *
 * Scans private R2 bucket for orphaned files under `orders/` older than 24 hours
 * whose parent order was never created in MongoDB and which have no active promotion lease.
 *
 * By default, runs in SAFE DRY-RUN mode. Pass `--execute` to perform live deletions.
 *
 * Usage:
 *   npx tsx backend/src/scripts/reconcileOrphanAssets.ts [--execute] [--hours=24] [--batch=100]
 */

import { loadEnv, validateEnv } from '../config/env'
loadEnv()
validateEnv()

import { connectDB } from '../config/db'
import { reconcileOrphanedOrderAssets } from '../services/orderStorageService'

async function run() {
  const args = process.argv.slice(2)
  const isLiveExecute = args.includes('--execute')
  const isDryRun = !isLiveExecute
  const hoursArg = args.find((a) => a.startsWith('--hours='))
  const olderThanHours = hoursArg ? parseInt(hoursArg.split('=')[1], 10) : 24
  const batchArg = args.find((a) => a.startsWith('--batch='))
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1], 10) : 100

  console.log('===============================================================')
  console.log(' KALA R2 Orphaned Order Asset Reconciliation')
  console.log('===============================================================')
  console.log(` Mode:        ${isDryRun ? 'DRY RUN (safe mode, no deletions)' : 'LIVE EXECUTION (active deletions)'}`)
  console.log(` Cutoff:      >= ${olderThanHours} hours old`)
  console.log(` Batch Size:  ${batchSize}`)
  console.log(' Target:      orders/ prefix only (staging/ is strictly excluded)')
  console.log('---------------------------------------------------------------\n')

  await connectDB()

  const startTime = Date.now()
  const result = await reconcileOrphanedOrderAssets({
    olderThanHours,
    dryRun: isDryRun,
    batchSize,
  })
  const durationMs = Date.now() - startTime

  console.log('Results:')
  console.log(`  Scanned:    ${result.scannedCount} order objects`)
  console.log(`  Preserved:  ${result.preservedCount} (valid orders, active leases, or younger than ${olderThanHours}h)`)
  console.log(`  Candidates: ${result.candidateCount} (confirmed orphaned assets)`)
  if (!isDryRun) {
    console.log(`  Deleted:    ${result.deletedCount}`)
    console.log(`  Failed:     ${result.failedCount}`)
  }
  console.log(`  Duration:   ${durationMs}ms\n`)

  if (result.errors.length > 0) {
    console.warn('Encountered notices during reconciliation:')
    result.errors.forEach((err) => console.warn(`  - ${err}`))
  }

  console.log('===============================================================')
  console.log(' Reconciliation Finished.')
  console.log('===============================================================')
  process.exit(0)
}

run().catch((err) => {
  console.error('[reconcileOrphanAssets] Unexpected error:', err?.message || err)
  process.exit(1)
})

