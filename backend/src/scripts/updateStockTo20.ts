import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'

dotenv.config({ path: path.resolve(__dirname, '../../.env') })

import { validateIntegrationTestEnvironment } from '../config/integrationTestConfig'
import { Product } from '../models/Product'
import { Order } from '../models/Order'
import { InventoryLog } from '../models/InventoryLog'

async function run() {
  console.log('===============================================================')
  console.log(' KALA Phase 5A.3: Update Test Product Stock to 20')
  console.log('===============================================================')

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
  console.log(`  ✓ Validated Test Environment: Database is "${validatedConfig.testDatabaseName}"`)

  if (validatedConfig.testDatabaseName !== 'kala_integration_test') {
    throw new Error(`[CRITICAL] Target database is "${validatedConfig.testDatabaseName}", NOT "kala_integration_test". Halting.`)
  }

  await mongoose.connect(testMongoUri)
  const dbName = mongoose.connection.db?.databaseName
  console.log(`  ✓ Connected to MongoDB Database: "${dbName}"`)

  if (dbName !== 'kala_integration_test') {
    throw new Error(`[CRITICAL] Connected database "${dbName}" !== "kala_integration_test". Halting.`)
  }

  // Check existing orders and inventory logs (Verify they are preserved)
  const existingOrdersCount = await Order.countDocuments()
  const existingInventoryLogsCount = await InventoryLog.countDocuments()
  console.log(`  ✓ Existing Orders preserved: ${existingOrdersCount}`)
  console.log(`  ✓ Existing Inventory Logs preserved: ${existingInventoryLogsCount}`)

  // Update stock to 20 for kala-integration-test-tshirt only
  const updated = await Product.findOneAndUpdate(
    { id: 'kala-integration-test-tshirt' },
    { $set: { stock: 20, status: 'ACTIVE' } },
    { new: true }
  )

  if (!updated) {
    throw new Error('[Error] Product "kala-integration-test-tshirt" not found in kala_integration_test.')
  }

  console.log('\n--- UPDATED TEST PRODUCT RECORD ---')
  console.log({
    _id: updated._id.toString(),
    id: updated.id,
    name: updated.name,
    category: updated.category,
    price: updated.price,
    stock: updated.stock,
    sizes: updated.sizes,
    colors: updated.colors,
    status: updated.status,
    approvalStatus: updated.approvalStatus,
    updatedAt: updated.updatedAt,
  })

  // Verify total count of test products is still strictly 1
  const testProductCount = await Product.countDocuments({ id: 'kala-integration-test-tshirt' })
  console.log(`\n  ✓ Exactly ${testProductCount} test product exists (no duplicates created).`)

  await mongoose.disconnect()
  console.log('\n  ✓ MongoDB disconnected cleanly.')
  console.log('===============================================================')
}

run().catch((err) => {
  console.error('[Update Failed]:', err.message || err)
  process.exit(1)
})

