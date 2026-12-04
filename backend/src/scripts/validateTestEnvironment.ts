/**
 * KALA Integration Test Environment & Safety Guard Validation CLI
 *
 * Validates integration test environment configuration and isolation guarantees
 * WITHOUT contacting production MongoDB or production R2 buckets.
 *
 * Usage:
 *   npx tsx backend/src/scripts/validateTestEnvironment.ts
 */

import {
  validateIntegrationTestEnvironment,
  maskSecret,
} from '../config/integrationTestConfig'

function run() {
  console.log('===============================================================')
  console.log(' KALA Integration Test Environment Safety Validation')
  console.log('===============================================================')

  try {
    const config = validateIntegrationTestEnvironment(process.env)

    console.log('\nSafety Guard Checks:')
    console.log(`  ✓ NODE_ENV:                 ${config.nodeEnv} (strictly enforced)`)
    console.log(`  ✓ MongoDB Test DB:          ${config.testDatabaseName} (isolated test database)`)
    console.log(`  ✓ MONGODB_TEST_URI:         [Configured & Validated: ${maskSecret(config.mongodbTestUri)}]`)
    console.log(`  ✓ R2 Test Bucket:           ${config.r2.bucketName} (isolated test/sandbox bucket)`)
    console.log(`  ✓ R2 Test Access Key:       ${maskSecret(config.r2.accessKeyId)}`)
    console.log(`  ✓ R2 Test Endpoint:         ${config.r2.endpoint}`)
    console.log(`  ✓ JWT Test Secret:          [Configured: ${config.jwtTestSecret.length} chars]`)
    console.log(`  ✓ Razorpay Safety:          test_mock (live credentials prohibited)`)

    console.log('\n===============================================================')
    console.log(' ALL SAFETY GUARDS PASSED — Test Environment is Strictly Isolated')
    console.log('===============================================================')
    process.exit(0)
  } catch (err: any) {
    console.error('\nSAFETY VALIDATION FAILED:')
    console.error(`  ✗ ${err?.message || err}`)
    console.error('\nAborting. Correct test environment variables before proceeding.')
    console.log('===============================================================')
    process.exit(1)
  }
}

run()

