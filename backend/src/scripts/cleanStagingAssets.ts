/**
 * KALA Cloudflare R2 Staging Asset Cleanup CLI Script
 *
 * Scans private R2 bucket for abandoned staging uploads under `staging/` older than 7 days
 * and safely purges them. Never touches `orders/` permanent order files.
 *
 * Usage:
 *   npx tsx backend/src/scripts/cleanStagingAssets.ts [--dry-run] [--days=7] [--batch=100]
 */

import { loadEnv, validateEnv } from '../config/env'
loadEnv()
validateEnv()

import { cleanupExpiredStagingAssets } from '../services/orderStorageService'

async function run() {
  const args = process.argv.slice(2)
  const isDryRun = args.includes('--dry-run')
  const daysArg = args.find((a) => a.startsWith('--days='))
  const cutoffDays = daysArg ? parseInt(daysArg.split('=')[1], 10) : 7
  const batchArg = args.find((a) => a.startsWith('--batch='))
  const batchSize = batchArg ? parseInt(batchArg.split('=')[1], 10) : 100

  console.log('===============================================================')
  console.log(' KALA R2 Staging Asset Lifecycle Cleanup')
  console.log('===============================================================')
  console.log(` Mode:        ${isDryRun ? 'DRY RUN (no deletions)' : 'LIVE EXECUTION'}`)
  console.log(` Cutoff:      >= ${cutoffDays} days old`)
  console.log(` Batch Size:  ${batchSize}`)
  console.log(' Target:      staging/ prefix only (orders/ is strictly excluded)')
  console.log('---------------------------------------------------------------\n')

  const startTime = Date.now()
  const result = await cleanupExpiredStagingAssets({
    cutoffDays,
    dryRun: isDryRun,
    batchSize,
  })
  const durationMs = Date.now() - startTime

  console.log('Results:')
  console.log(`  Scanned:    ${result.scannedCount} staging objects`)
  console.log(`  Preserved:  ${result.preservedCount} (younger than ${cutoffDays} days or active)`)
  console.log(`  Expired:    ${result.expiredCount} (eligible for deletion)`)
  if (!isDryRun) {
    console.log(`  Deleted:    ${result.deletedCount}`)
    console.log(`  Failed:     ${result.failedCount}`)
  }
  console.log(`  Duration:   ${durationMs}ms\n`)

  if (result.errors.length > 0) {
    console.warn('Encountered non-fatal notices during cleanup:')
    result.errors.forEach((err) => console.warn(`  - ${err}`))
  }

  console.log('===============================================================')
  console.log(' Cleanup Finished.')
  console.log('===============================================================')
}

run().catch((err) => {
  console.error('[cleanStagingAssets] Unexpected error:', err?.message || err)
  process.exit(1)
})

