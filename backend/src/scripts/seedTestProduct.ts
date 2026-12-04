/**
 * KALA Phase 5A: Seed Single ₹0 Test T-Shirt in Isolated Integration Database
 *
 * ABSOLUTE SAFETY RULES:
 * 1. Uses ONLY MONGODB_TEST_URI.
 * 2. Runs validateIntegrationTestEnvironment before connecting.
 * 3. Verifies database name is strictly 'kala_integration_test'.
 * 4. Never connects to or modifies the production 'kala' database.
 * 5. Seeds exactly ONE product ('kala-integration-test-tshirt').
 * 6. Idempotent: upserts cleanly without duplicate catalog creation.
 */

import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

// Load environment variables from backend/.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') })

import {
  validateIntegrationTestEnvironment,
  initializeTestIndexes,
} from '../config/integrationTestConfig'
import { Product } from '../models/Product'

export const TEST_PRODUCT_ID = 'kala-integration-test-tshirt'

export const TEST_PRODUCT_DATA = {
  id: TEST_PRODUCT_ID,
  name: 'KALA Integration Test T-Shirt',
  category: 'Test Products',
  price: 0,
  discountPrice: 0,
  image: '/mockups/tshirt-black-front.png',
  description: 'Temporary ₹0 test T-shirt for isolated KALA integration checkout testing.',
  available: true,
  status: 'ACTIVE' as const,
  approvalStatus: 'APPROVED' as const,
  stock: 20,
  vendorId: 'kala-admin',
  sizes: ['M'],
  colors: ['Black'],
  variants: [
    {
      color: 'Black',
      colorName: 'Black',
      image: '/mockups/tshirt-black-front.png',
    },
  ],
}

export async function seedTestProduct(options: { silent?: boolean } = {}) {
  const log = options.silent ? () => {} : console.log

  log('===============================================================')
  log(' KALA Phase 5A: Seed ₹0 Integration Test Product')
  log('===============================================================')

  const prodMongoUri = process.env.MONGODB_URI || ''
  if (!prodMongoUri) {
    throw new Error('[Preflight Error] MONGODB_URI is not configured in backend/.env')
  }

  // Build isolated test URI pointing strictly to 'kala_integration_test'
  const testMongoUri = prodMongoUri.includes('/kala?')
    ? prodMongoUri.replace('/kala?', '/kala_integration_test?')
    : prodMongoUri.replace(/\/kala([/?]|$)/, '/kala_integration_test$1')

  const testEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_TEST_URI: testMongoUri,
    RAZORPAY_KEY_ID: 'rzp_test_dummy_key_id',
    RAZORPAY_KEY_SECRET: 'test_rzp_secret_dummy_123',
    R2_TEST_ACCESS_KEY_ID: 'test_r2_key_dummy_123',
    R2_TEST_SECRET_ACCESS_KEY: 'test_r2_secret_dummy_456',
    R2_TEST_BUCKET_NAME: 'kala-test-sandbox-bucket',
    R2_TEST_ENDPOINT: 'https://test.r2.cloudflarestorage.com',
    JWT_TEST_SECRET: 'test_jwt_secret_min_32_chars_for_isolation_test_12345',
  }

  const validatedConfig = validateIntegrationTestEnvironment(testEnv)
  log(`  ✓ Validated Test Environment: Database is "${validatedConfig.testDatabaseName}"`)

  if (validatedConfig.testDatabaseName !== 'kala_integration_test') {
    throw new Error(`[Preflight Error] Database is "${validatedConfig.testDatabaseName}", expected "kala_integration_test". Aborting.`)
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(testMongoUri)
  }

  const currentDbName = mongoose.connection.db?.databaseName
  if (currentDbName !== 'kala_integration_test') {
    throw new Error(`[CRITICAL] Connected database "${currentDbName}" does not match "kala_integration_test". Halting.`)
  }
  log(`  ✓ Connected to MongoDB: ${currentDbName}`)

  await initializeTestIndexes()
  log('  ✓ Initialized Test Database Indexes.')

  // Upsert the test product idempotently without clobbering existing inventory/stock
  const { stock, ...metadataWithoutStock } = TEST_PRODUCT_DATA
  const product = await Product.findOneAndUpdate(
    { id: TEST_PRODUCT_ID },
    {
      $set: metadataWithoutStock,
      $setOnInsert: { stock: stock ?? 20 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  )

  log(`  ✓ Test Product Seeded: "${product.name}"`)
  log(`    - ID:                       ${product.id}`)
  log(`    - Price:                    ₹${product.price}`)
  log(`    - Stock:                    ${product.stock}`)
  log(`    - Sizes:                    ${product.sizes?.join(', ')}`)
  log(`    - Colors:                   ${product.colors?.join(', ')}`)
  log(`    - Status:                   ${product.status}`)
  log(`    - Approval Status:          ${product.approvalStatus}`)
  log('===============================================================')
  log(' TEST PRODUCT READY FOR STOREFRONT CHECKOUT')
  log('===============================================================')

  return product
}

if (require.main === module) {
  seedTestProduct()
    .then(async () => {
      await mongoose.disconnect()
      process.exit(0)
    })
    .catch((err) => {
      console.error('[Seed Error]:', err.message || err)
      process.exit(1)
    })
}
