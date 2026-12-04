/**
 * KALA Step 22B Phase 4B:
 * Integration Test Safety Guards & Environment Isolation Test Suite
 *
 * Environment: Completely hermetic, zero network calls, zero live connections.
 * Tests strictly verify the safety guards that protect production MongoDB Atlas,
 * Cloudflare R2, Razorpay, and customer data from being accidentally contacted or mutated.
 */

import {
  validateIntegrationTestEnvironment,
  createTestRunContext,
  assertSafeTestStorageKey,
  assertSafeTestDatabaseFilter,
  extractDatabaseName,
  maskSecret,
} from '../src/config/integrationTestConfig'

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

console.log('===============================================================')
console.log(' KALA Phase 4B: Integration Safety Guards Test Suite')
console.log('===============================================================\n')

// Baseline valid test environment for isolation tests
function getValidTestEnv(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    MONGODB_TEST_URI: 'mongodb://127.0.0.1:27017/kala_integration_test',
    MONGODB_URI: 'mongodb+srv://prod_user:prod_pass@prod-cluster.mongodb.net/kala',
    R2_TEST_ACCOUNT_ID: 'test-account-id-xyz',
    R2_TEST_ACCESS_KEY_ID: 'test-r2-key-12345',
    R2_TEST_SECRET_ACCESS_KEY: 'test-r2-secret-67890',
    R2_TEST_BUCKET_NAME: 'kala-integration-test-bucket',
    R2_TEST_ENDPOINT: 'https://test-account-id-xyz.r2.cloudflarestorage.com',
    R2_ACCESS_KEY_ID: 'prod-r2-key-different',
    R2_SECRET_ACCESS_KEY: 'prod-r2-secret-different',
    R2_BUCKET_NAME: 'kala-production-bucket',
    JWT_TEST_SECRET: 'test_jwt_secret_must_be_at_least_32_characters_long_for_security',
    JWT_SECRET: 'prod_jwt_secret_completely_different_value_1234567890',
    RAZORPAY_KEY_ID: 'rzp_test_dummy_key_id',
    RAZORPAY_TEST_KEY_ID: 'rzp_test_dummy_key_id',
  }
}

// ---------------------------------------------------------------------------
// 1. NODE_ENV Strict Enforcement
// ---------------------------------------------------------------------------
console.log('--- 1. NODE_ENV Strict Enforcement ---')

{
  const env = getValidTestEnv()
  env.NODE_ENV = 'production'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('NODE_ENV must be strictly set to "test"'), 'Rejects NODE_ENV=production')
  }
  assert(threw, 'NODE_ENV=production threw error')
}

{
  const env = getValidTestEnv()
  env.NODE_ENV = 'development'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('NODE_ENV must be strictly set to "test"'), 'Rejects NODE_ENV=development')
  }
  assert(threw, 'NODE_ENV=development threw error')
}

{
  const env = getValidTestEnv()
  delete env.NODE_ENV
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('NODE_ENV must be strictly set to "test"'), 'Rejects missing NODE_ENV')
  }
  assert(threw, 'Missing NODE_ENV threw error')
}

// ---------------------------------------------------------------------------
// 2. MONGODB_TEST_URI & Database Isolation
// ---------------------------------------------------------------------------
console.log('\n--- 2. MONGODB_TEST_URI & Database Isolation ---')

{
  const env = getValidTestEnv()
  delete env.MONGODB_TEST_URI
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('MONGODB_TEST_URI environment variable is missing'), 'Rejects missing MONGODB_TEST_URI')
    assert(err.message.includes('never fall back to MONGODB_URI'), 'Confirms zero fallback to MONGODB_URI')
  }
  assert(threw, 'Missing MONGODB_TEST_URI threw error')
}

{
  // Test URI equals production URI
  const env = getValidTestEnv()
  env.MONGODB_TEST_URI = env.MONGODB_URI
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('cannot be identical to MONGODB_URI'), 'Rejects MONGODB_TEST_URI identical to MONGODB_URI')
  }
  assert(threw, 'Identical MONGODB_TEST_URI threw error')
}

{
  // Prohibited database name 'kala'
  const env = getValidTestEnv()
  env.MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/kala'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('Prohibited database name "kala"'), 'Rejects production database name "kala"')
  }
  assert(threw, 'Prohibited database name "kala" threw error')
}

{
  // Prohibited database name 'admin'
  const env = getValidTestEnv()
  env.MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/admin'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('Prohibited database name "admin"'), 'Rejects database name "admin"')
  }
  assert(threw, 'Prohibited database name "admin" threw error')
}

{
  // Missing database path
  const env = getValidTestEnv()
  env.MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('must specify an explicit database name'), 'Rejects URI with no database name')
  }
  assert(threw, 'Missing database name threw error')
}

{
  // Database name lacks 'test' tag
  const env = getValidTestEnv()
  env.MONGODB_TEST_URI = 'mongodb://127.0.0.1:27017/custom_store_db'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('does not contain the mandatory "test" identifier'), 'Rejects database name without "test" tag')
  }
  assert(threw, 'Database name without test tag threw error')
}

{
  // Valid database names
  assert(extractDatabaseName('mongodb://127.0.0.1:27017/kala_test') === 'kala_test', 'Extracts simple DB name')
  assert(extractDatabaseName('mongodb+srv://user:pass@cluster.mongodb.net/kala_integration_test?retryWrites=true') === 'kala_integration_test', 'Extracts SRV DB name with query params')
}

// ---------------------------------------------------------------------------
// 3. R2 Test Configuration & Bucket Safety
// ---------------------------------------------------------------------------
console.log('\n--- 3. R2 Test Configuration & Bucket Safety ---')

{
  // Missing R2 test variables
  const env = getValidTestEnv()
  delete env.R2_TEST_ACCESS_KEY_ID
  delete env.R2_TEST_BUCKET_NAME
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('R2_TEST_ACCESS_KEY_ID'), 'Identifies missing R2_TEST_ACCESS_KEY_ID')
    assert(err.message.includes('R2_TEST_BUCKET_NAME'), 'Identifies missing R2_TEST_BUCKET_NAME')
  }
  assert(threw, 'Missing R2 test variables threw error')
}

{
  // Prohibited production bucket name 'kala-production'
  const env = getValidTestEnv()
  env.R2_TEST_BUCKET_NAME = 'kala-production'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('Prohibited bucket name "kala-production"'), 'Rejects prohibited bucket "kala-production"')
  }
  assert(threw, 'Prohibited bucket threw error')
}

{
  // R2 test bucket identical to production bucket
  const env = getValidTestEnv()
  env.R2_TEST_BUCKET_NAME = env.R2_BUCKET_NAME
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('cannot match production R2_BUCKET_NAME'), 'Rejects test bucket matching production bucket')
  }
  assert(threw, 'Identical R2 test bucket threw error')
}

{
  // R2 test bucket lacks 'test' or 'sandbox'
  const env = getValidTestEnv()
  env.R2_TEST_BUCKET_NAME = 'my-custom-general-assets'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('must contain "test" or "sandbox"'), 'Rejects bucket without test/sandbox identifier')
  }
  assert(threw, 'Bucket without test tag threw error')
}

{
  // R2 test credentials match production credentials
  const env = getValidTestEnv()
  env.R2_TEST_ACCESS_KEY_ID = env.R2_ACCESS_KEY_ID
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('cannot be identical to production R2_ACCESS_KEY_ID'), 'Rejects test access key matching production')
  }
  assert(threw, 'Identical R2 access key threw error')
}

{
  // R2 test secret matches production secret
  const env = getValidTestEnv()
  env.R2_TEST_SECRET_ACCESS_KEY = env.R2_SECRET_ACCESS_KEY
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('cannot be identical to production R2_SECRET_ACCESS_KEY'), 'Rejects test secret matching production')
  }
  assert(threw, 'Identical R2 secret threw error')
}

// ---------------------------------------------------------------------------
// 4. Payment Credentials Guard
// ---------------------------------------------------------------------------
console.log('\n--- 4. Payment Credentials Guard ---')

{
  // Live Razorpay key in environment
  const env = getValidTestEnv()
  env.RAZORPAY_KEY_ID = 'rzp_live_real_merchant_key_12345'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('Live Razorpay API Key (rzp_live_...) detected'), 'Rejects live Razorpay key')
  }
  assert(threw, 'Live Razorpay key threw error')
}

{
  // Live Razorpay key in test variable
  const env = getValidTestEnv()
  env.RAZORPAY_TEST_KEY_ID = 'rzp_live_another_merchant_key'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('Live Razorpay API Key (rzp_live_...) detected'), 'Rejects live Razorpay key in RAZORPAY_TEST_KEY_ID')
  }
  assert(threw, 'Live Razorpay test key threw error')
}

// ---------------------------------------------------------------------------
// 5. JWT Secret Isolation
// ---------------------------------------------------------------------------
console.log('\n--- 5. JWT Secret Isolation ---')

{
  // Short JWT secret
  const env = getValidTestEnv()
  env.JWT_TEST_SECRET = 'short_secret'
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('minimum of 32 characters'), 'Rejects short JWT_TEST_SECRET')
  }
  assert(threw, 'Short JWT secret threw error')
}

{
  // JWT test secret matches production
  const env = getValidTestEnv()
  env.JWT_TEST_SECRET = env.JWT_SECRET
  let threw = false
  try {
    validateIntegrationTestEnvironment(env)
  } catch (err: any) {
    threw = true
    assert(err.message.includes('cannot match production JWT_SECRET'), 'Rejects JWT_TEST_SECRET matching JWT_SECRET')
  }
  assert(threw, 'Identical JWT secret threw error')
}

// ---------------------------------------------------------------------------
// 6. Test Run Context & Identity Isolation
// ---------------------------------------------------------------------------
console.log('\n--- 6. Test Run Context & Identity Isolation ---')

{
  const ctx1 = createTestRunContext()
  const ctx2 = createTestRunContext()

  assert(ctx1.runId !== ctx2.runId, 'Generates unique runIds')
  assert(ctx1.testOrderId !== ctx2.testOrderId, 'Generates unique testOrderIds')
  assert(ctx1.testUserId !== ctx2.testUserId, 'Generates unique testUserIds')
  assert(ctx1.testOrderId.startsWith('KALA-TEST-'), 'Test order ID starts with KALA-TEST-')
  assert(ctx1.testUserId.startsWith('KALA-TEST-USR-'), 'Test user ID starts with KALA-TEST-USR-')
  assert(ctx1.testProductId.startsWith('TEST-PROD-'), 'Test product ID starts with TEST-PROD-')
  assert(ctx1.testCouponCode.startsWith('TEST_'), 'Test coupon code starts with TEST_')
}

// ---------------------------------------------------------------------------
// 7. Storage Key Safety & Wildcard Prohibition
// ---------------------------------------------------------------------------
console.log('\n--- 7. Storage Key Safety & Wildcard Prohibition ---')

{
  const ctx = createTestRunContext()
  const safeStagingKey = `staging/${ctx.testUserId}/sample-artwork.png`
  const safeOrderKey = `orders/${ctx.testOrderId}/sample-artwork.png`

  // Valid keys pass
  let passedValid = true
  try {
    assertSafeTestStorageKey(safeStagingKey, ctx)
    assertSafeTestStorageKey(safeOrderKey, ctx)
  } catch {
    passedValid = false
  }
  assert(passedValid, 'Valid test staging and order keys pass safety check')

  // Broad prefixes rejected
  const broadKeys = ['staging/', 'orders/', 'staging', 'orders', '*', 'staging/all/', '']
  for (const bk of broadKeys) {
    let threw = false
    try {
      assertSafeTestStorageKey(bk, ctx)
    } catch {
      threw = true
    }
    assert(threw, `Rejects broad/empty key pattern "${bk}"`)
  }

  // Non-test production keys rejected
  const prodKeys = [
    'orders/KALA-20261110-A1B2/art.png',
    'staging/real_customer_123/art.png',
    'avatars/admin.jpg',
  ]
  for (const pk of prodKeys) {
    let threw = false
    try {
      assertSafeTestStorageKey(pk, ctx)
    } catch {
      threw = true
    }
    assert(threw, `Rejects non-test storage key "${pk}"`)
  }

  // Path traversal rejected
  let threwTraversal = false
  try {
    assertSafeTestStorageKey(`staging/${ctx.testUserId}/../../etc/passwd`, ctx)
  } catch {
    threwTraversal = true
  }
  assert(threwTraversal, 'Rejects path traversal in storage key')

  // Unrelated test context key rejected
  const otherCtx = createTestRunContext()
  let threwUnrelated = false
  try {
    assertSafeTestStorageKey(`staging/${otherCtx.testUserId}/art.png`, ctx)
  } catch {
    threwUnrelated = true
  }
  assert(threwUnrelated, 'Rejects storage key belonging to a different test run context')
}

// ---------------------------------------------------------------------------
// 8. Database Filter Safety
// ---------------------------------------------------------------------------
console.log('\n--- 8. Database Filter Safety ---')

{
  const ctx = createTestRunContext()

  // Empty filter rejected
  let threwEmpty = false
  try {
    assertSafeTestDatabaseFilter({}, ctx)
  } catch {
    threwEmpty = true
  }
  assert(threwEmpty, 'Rejects empty filter {} to prevent broad table deletions')

  // Untargeted filter rejected
  let threwUntargeted = false
  try {
    assertSafeTestDatabaseFilter({ status: 'pending' }, ctx)
  } catch {
    threwUntargeted = true
  }
  assert(threwUntargeted, 'Rejects untargeted non-test filter { status: "pending" }')

  // Valid targeted filter passes
  let passedTargeted = true
  try {
    assertSafeTestDatabaseFilter({ orderId: ctx.testOrderId }, ctx)
    assertSafeTestDatabaseFilter({ userId: ctx.testUserId }, ctx)
    assertSafeTestDatabaseFilter({ orderId: /^KALA-TEST-/ }, ctx)
  } catch {
    passedTargeted = false
  }
  assert(passedTargeted, 'Accepts strictly targeted test database filter')
}

// ---------------------------------------------------------------------------
// 9. Secret Masking & Diagnostic Safety
// ---------------------------------------------------------------------------
console.log('\n--- 9. Secret Masking & Diagnostic Safety ---')

{
  assert(maskSecret('super_secret_password_12345') === 'sup...345', 'Masks long secret safely')
  assert(maskSecret('short') === '***', 'Masks short secret safely')
  assert(maskSecret(undefined) === '[not set]', 'Handles undefined gracefully')
  assert(maskSecret('') === '[not set]', 'Handles empty string gracefully')
}

// ---------------------------------------------------------------------------
// 10. Valid Environment Complete Pass
// ---------------------------------------------------------------------------
console.log('\n--- 10. Valid Environment Complete Pass ---')

{
  const env = getValidTestEnv()
  let config: any = null
  let threw = false
  try {
    config = validateIntegrationTestEnvironment(env)
  } catch {
    threw = true
  }
  assert(!threw, 'Valid environment passes all safety checks')
  assert(config?.nodeEnv === 'test', 'Config has nodeEnv="test"')
  assert(config?.testDatabaseName === 'kala_integration_test', 'Config has isolated test database name')
  assert(config?.r2.bucketName === 'kala-integration-test-bucket', 'Config has isolated test bucket name')
  assert(config?.razorpayMode === 'test_mock', 'Config sets razorpayMode="test_mock"')
}

console.log('\n===============================================================')
console.log(` Results: ${passed} Passed, ${failed} Failed`)
console.log('===============================================================')

if (failed > 0) {
  process.exit(1)
}

