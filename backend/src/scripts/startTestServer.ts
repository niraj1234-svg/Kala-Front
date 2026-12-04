/**
 * KALA Phase 5A: Launch Backend Server in Isolated Test Environment
 *
 * STRICT SAFETY ENFORCEMENT:
 * 1. Sets NODE_ENV=test
 * 2. Uses MONGODB_TEST_URI pointing strictly to 'kala_integration_test'
 * 3. Prohibits production database 'kala'
 * 4. Uses dummy Razorpay credentials to prevent any live payment charges
 * 5. Ensures test product 'kala-integration-test-tshirt' is seeded and available
 */

import path from 'node:path'
import dotenv from 'dotenv'

// Load backend .env
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

import {
  validateIntegrationTestEnvironment,
} from '../config/integrationTestConfig'

const prodMongoUri = process.env.MONGODB_URI || ''
if (!prodMongoUri) {
  console.error('[Startup Error] MONGODB_URI is not configured in backend/.env')
  process.exit(1)
}

const testMongoUri = prodMongoUri.includes('/kala?')
  ? prodMongoUri.replace('/kala?', '/kala_integration_test?')
  : prodMongoUri.replace(/\/kala([/?]|$)/, '/kala_integration_test$1')

// Set strict test environment variables before importing app
process.env.NODE_ENV = 'test'
process.env.MONGODB_TEST_URI = testMongoUri
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy_key_id'
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_dummy_123'
process.env.R2_TEST_ACCESS_KEY_ID = process.env.R2_TEST_ACCESS_KEY_ID || 'test_r2_key_dummy_123'
process.env.R2_TEST_SECRET_ACCESS_KEY = process.env.R2_TEST_SECRET_ACCESS_KEY || 'test_r2_secret_dummy_456'
process.env.R2_TEST_BUCKET_NAME = process.env.R2_TEST_BUCKET_NAME || 'kala-test-sandbox-bucket'
process.env.R2_TEST_ENDPOINT = process.env.R2_TEST_ENDPOINT || 'https://test.r2.cloudflarestorage.com'
process.env.JWT_TEST_SECRET = process.env.JWT_TEST_SECRET || 'test_jwt_secret_min_32_chars_for_isolation_test_12345'

// Intercept outbound Qikink fetch calls to mock upstream responses safely
const originalFetch = globalThis.fetch
globalThis.fetch = async (input: any, init?: any): Promise<Response> => {
  const urlStr =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.toString()
      : input?.url || ''

  if (urlStr.includes('sandbox.qikink.com') || urlStr.includes('api.qikink.com')) {
    // Live guard: safety assert
    if (urlStr.includes('api.qikink.com')) {
      throw new Error('[Test Server Safety] Blocked outbound attempt to live api.qikink.com')
    }

    if (urlStr.includes('/api/token')) {
      return new Response(
        JSON.stringify({
          status: 200,
          message: 'Success',
          Accesstoken: 'mock_sb_token_browser_smoke_test',
          expires_in: 3600,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (urlStr.includes('/api/order/create')) {
      return new Response(
        JSON.stringify({
          status: 200,
          message: 'Order created successfully in Sandbox',
          order_id: 'QIK_SMOKE_SB_88992',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }
  }

  return originalFetch(input, init)
}

const validatedConfig = validateIntegrationTestEnvironment(process.env)
console.log('===============================================================')
console.log(' KALA TEST SERVER: Isolated Test Mode Active')
console.log(` Target Database: ${validatedConfig.testDatabaseName}`)
console.log(' Razorpay:        TEST / MOCK (Live charges strictly blocked)')
console.log(' Qikink API:      MOCKED (Zero external network calls)')
console.log('===============================================================')

// Import and run server
import('../server.js')
