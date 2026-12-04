import mongoose from 'mongoose'
import crypto from 'node:crypto'
import { S3Client } from '@aws-sdk/client-s3'

// Import all transactional checkout models
import { Order } from '../models/Order'
import { PromotionLease } from '../models/PromotionLease'
import { Product } from '../models/Product'
import { Coupon } from '../models/Coupon'
import { User } from '../models/User'
import { SubOrder } from '../models/SubOrder'
import { Transaction } from '../models/Transaction'
import { InventoryLog } from '../models/InventoryLog'
import { PlatformSettings } from '../models/PlatformSettings'

export interface TestStorageConfig {
  accountId?: string
  accessKeyId: string
  secretAccessKey: string
  bucketName: string
  endpoint: string
  region: string
}

export interface IntegrationTestConfig {
  nodeEnv: 'test'
  mongodbTestUri: string
  testDatabaseName: string
  r2: TestStorageConfig
  jwtTestSecret: string
  razorpayMode: 'test_mock'
}

export interface TestRunContext {
  runId: string
  testOrderId: string
  testUserId: string
  testProductId: string
  testCouponCode: string
  trackedOrderIds: Set<string>
  trackedStorageKeys: Set<string>
  trackedUserIds: Set<string>
}

/**
 * Masks sensitive credentials for safe logging and diagnostic output.
 * Never prints passwords, secrets, or full connection URIs.
 */
export function maskSecret(value: string | undefined | null): string {
  if (!value || typeof value !== 'string') return '[not set]'
  const trimmed = value.trim()
  if (trimmed.length <= 6) return '***'
  return `${trimmed.slice(0, 3)}...${trimmed.slice(-3)}`
}

/**
 * Safely extracts the database name from a MongoDB connection string
 * without logging or exposing username, password, or host details.
 */
export function extractDatabaseName(uri: string): string | null {
  if (!uri || typeof uri !== 'string') return null
  const clean = uri.trim()

  // Match: mongodb://[credentials@]host[:port]/[database][?options]
  // or mongodb+srv://[credentials@]host/[database][?options]
  const match = clean.match(/(?:mongodb(?:\+srv)?:\/\/[^\/]+\/)([^?]+)/i)
  if (!match || !match[1]) return null

  const dbName = match[1].trim()
  return dbName || null
}

const FORBIDDEN_TEST_DATABASE_NAMES = new Set([
  'kala',
  'admin',
  'local',
  'config',
  'production',
  'kala_production',
  'kala_live',
])

const FORBIDDEN_TEST_BUCKET_NAMES = new Set([
  'kala-production',
  'kala-apparel',
  'kala-live',
  'kala-prod',
])

/**
 * Validates the integration test environment and safety guards.
 * Throws an explicit error if ANY safety constraint is violated.
 * Never reveals secret values in error messages.
 */
export function validateIntegrationTestEnvironment(
  targetEnv: NodeJS.ProcessEnv = process.env
): IntegrationTestConfig {
  // 1. Strict NODE_ENV=test enforcement
  const normalizedNodeEnv = targetEnv.NODE_ENV?.trim()
  if (normalizedNodeEnv !== 'test') {
    throw new Error(
      `[TestSafetyGuard] NODE_ENV must be strictly set to "test". Current NODE_ENV is "${targetEnv.NODE_ENV || 'undefined'}". Aborting execution.`
    )
  }

  // 2. Dedicated MONGODB_TEST_URI validation
  const testMongoUri = targetEnv.MONGODB_TEST_URI?.trim()
  if (!testMongoUri) {
    throw new Error(
      '[TestSafetyGuard] MONGODB_TEST_URI environment variable is missing. Integration tests will never fall back to MONGODB_URI or default databases.'
    )
  }

  // 3. Strict isolation from MONGODB_URI (never use production connection string)
  const prodMongoUri = targetEnv.MONGODB_URI?.trim()
  if (prodMongoUri && testMongoUri === prodMongoUri) {
    throw new Error(
      '[TestSafetyGuard] MONGODB_TEST_URI cannot be identical to MONGODB_URI. Integration tests require a dedicated, separate database connection.'
    )
  }

  // 4. Test database name isolation
  const dbName = extractDatabaseName(testMongoUri)
  if (!dbName) {
    throw new Error(
      '[TestSafetyGuard] MONGODB_TEST_URI must specify an explicit database name (e.g. mongodb://localhost:27017/kala_integration_test). Missing database path.'
    )
  }

  const normalizedDb = dbName.toLowerCase()
  if (FORBIDDEN_TEST_DATABASE_NAMES.has(normalizedDb)) {
    throw new Error(
      `[TestSafetyGuard] Prohibited database name "${dbName}" in MONGODB_TEST_URI. Test database cannot be "kala", "admin", "config", "local", or "production".`
    )
  }

  if (!/(?:_test|test_|^test$|kala_test)/i.test(normalizedDb)) {
    throw new Error(
      `[TestSafetyGuard] Test database name "${dbName}" does not contain the mandatory "test" identifier. Allowed examples: "kala_integration_test", "kala_test".`
    )
  }

  // 5. Dedicated Cloudflare R2 Test Configuration
  const r2TestAccessKeyId = targetEnv.R2_TEST_ACCESS_KEY_ID?.trim()
  const r2TestSecretAccessKey = targetEnv.R2_TEST_SECRET_ACCESS_KEY?.trim()
  const r2TestBucketName = targetEnv.R2_TEST_BUCKET_NAME?.trim()
  const r2TestEndpoint = targetEnv.R2_TEST_ENDPOINT?.trim()
  const r2TestAccountId = targetEnv.R2_TEST_ACCOUNT_ID?.trim()

  if (!r2TestAccessKeyId || !r2TestSecretAccessKey || !r2TestBucketName || !r2TestEndpoint) {
    const missing: string[] = []
    if (!r2TestAccessKeyId) missing.push('R2_TEST_ACCESS_KEY_ID')
    if (!r2TestSecretAccessKey) missing.push('R2_TEST_SECRET_ACCESS_KEY')
    if (!r2TestBucketName) missing.push('R2_TEST_BUCKET_NAME')
    if (!r2TestEndpoint) missing.push('R2_TEST_ENDPOINT')
    throw new Error(
      `[TestSafetyGuard] Missing required dedicated R2 test configuration variable(s): ${missing.join(', ')}. Integration tests will never fall back to production R2 credentials.`
    )
  }

  // 6. R2 Bucket Name Isolation
  const normalizedBucket = r2TestBucketName.toLowerCase()
  if (FORBIDDEN_TEST_BUCKET_NAMES.has(normalizedBucket)) {
    throw new Error(
      `[TestSafetyGuard] Prohibited bucket name "${r2TestBucketName}". Integration tests cannot target production buckets.`
    )
  }

  if (targetEnv.R2_BUCKET_NAME && r2TestBucketName === targetEnv.R2_BUCKET_NAME.trim()) {
    throw new Error(
      '[TestSafetyGuard] R2_TEST_BUCKET_NAME cannot match production R2_BUCKET_NAME. A dedicated test bucket is mandatory.'
    )
  }

  if (!/(?:test|sandbox)/i.test(normalizedBucket)) {
    throw new Error(
      `[TestSafetyGuard] R2_TEST_BUCKET_NAME "${r2TestBucketName}" must contain "test" or "sandbox" (e.g. "kala-integration-test", "kala-sandbox").`
    )
  }

  // 7. R2 Credentials Isolation
  if (targetEnv.R2_ACCESS_KEY_ID && r2TestAccessKeyId === targetEnv.R2_ACCESS_KEY_ID.trim()) {
    throw new Error(
      '[TestSafetyGuard] R2_TEST_ACCESS_KEY_ID cannot be identical to production R2_ACCESS_KEY_ID.'
    )
  }

  if (targetEnv.R2_SECRET_ACCESS_KEY && r2TestSecretAccessKey === targetEnv.R2_SECRET_ACCESS_KEY.trim()) {
    throw new Error(
      '[TestSafetyGuard] R2_TEST_SECRET_ACCESS_KEY cannot be identical to production R2_SECRET_ACCESS_KEY.'
    )
  }

  // 8. Razorpay Live Key Prohibition
  const rzpKeyId = targetEnv.RAZORPAY_KEY_ID?.trim() || ''
  const rzpTestKeyId = targetEnv.RAZORPAY_TEST_KEY_ID?.trim() || ''
  if (rzpKeyId.startsWith('rzp_live_') || rzpTestKeyId.startsWith('rzp_live_')) {
    throw new Error(
      '[TestSafetyGuard] Live Razorpay API Key (rzp_live_...) detected in environment! Integration tests must never execute with live payment credentials.'
    )
  }

  // 9. Dedicated JWT Test Secret
  const jwtTestSecret = targetEnv.JWT_TEST_SECRET?.trim()
  if (!jwtTestSecret || jwtTestSecret.length < 32) {
    throw new Error(
      '[TestSafetyGuard] JWT_TEST_SECRET must be configured with a minimum of 32 characters for integration testing.'
    )
  }

  if (targetEnv.JWT_SECRET && jwtTestSecret === targetEnv.JWT_SECRET.trim()) {
    throw new Error(
      '[TestSafetyGuard] JWT_TEST_SECRET cannot match production JWT_SECRET.'
    )
  }

  return {
    nodeEnv: 'test',
    mongodbTestUri: testMongoUri,
    testDatabaseName: dbName,
    r2: {
      accountId: r2TestAccountId,
      accessKeyId: r2TestAccessKeyId,
      secretAccessKey: r2TestSecretAccessKey,
      bucketName: r2TestBucketName,
      endpoint: r2TestEndpoint,
      region: 'auto',
    },
    jwtTestSecret,
    razorpayMode: 'test_mock',
  }
}

/**
 * Generates an isolated test run context with cryptographically unpredictable
 * IDs scoped strictly to this single test execution.
 */
export function createTestRunContext(): TestRunContext {
  const timestamp = Date.now().toString(36).toUpperCase()
  const randSuffix = crypto.randomBytes(3).toString('hex').toUpperCase()
  const runId = `test_run_${timestamp}_${randSuffix}`

  const testOrderId = `KALA-TEST-${timestamp.slice(-4)}-${randSuffix.slice(-4)}`
  const testUserId = `KALA-TEST-USR-${randSuffix}`
  const testProductId = `TEST-PROD-${randSuffix.toLowerCase()}`
  const testCouponCode = `TEST_${randSuffix}`

  const trackedOrderIds = new Set<string>([testOrderId])
  const trackedStorageKeys = new Set<string>()
  const trackedUserIds = new Set<string>([testUserId])

  return {
    runId,
    testOrderId,
    testUserId,
    testProductId,
    testCouponCode,
    trackedOrderIds,
    trackedStorageKeys,
    trackedUserIds,
  }
}

/**
 * Validates that an S3/R2 storage key belongs strictly to an authorized test run.
 * Strictly prevents broad wildcard patterns, path traversals, or non-test keys.
 */
export function assertSafeTestStorageKey(key: string, context?: TestRunContext): void {
  if (!key || typeof key !== 'string' || !key.trim()) {
    throw new Error('[TestSafetyGuard] Storage key cannot be empty.')
  }
  const cleanKey = key.trim()

  if (cleanKey.includes('..') || cleanKey.includes('\\')) {
    throw new Error(`[TestSafetyGuard] Path traversal detected in test storage key: "${cleanKey}".`)
  }

  // Forbidden broad prefix patterns
  if (
    cleanKey === 'staging/' ||
    cleanKey === 'orders/' ||
    cleanKey === 'staging' ||
    cleanKey === 'orders' ||
    cleanKey === '*' ||
    cleanKey.endsWith('/')
  ) {
    throw new Error(`[TestSafetyGuard] Broad deletion/access pattern prohibited: "${cleanKey}".`)
  }

  // Must strictly start with test-scoped prefixes
  const isTestStaging = cleanKey.startsWith('staging/KALA-TEST-USR-') || cleanKey.startsWith('staging/test_usr_')
  const isTestOrder = cleanKey.startsWith('orders/KALA-TEST-') || cleanKey.startsWith('orders/test_order_')

  if (!isTestStaging && !isTestOrder) {
    throw new Error(
      `[TestSafetyGuard] Refusing to touch non-test storage key: "${cleanKey}". Must start with "staging/KALA-TEST-USR-" or "orders/KALA-TEST-".`
    )
  }

  // If a context is provided, verify it belongs to this test execution's tracked scope
  if (context) {
    const belongsToRun =
      cleanKey.includes(context.testUserId) ||
      cleanKey.includes(context.testOrderId) ||
      context.trackedStorageKeys.has(cleanKey)

    if (!belongsToRun) {
      throw new Error(
        `[TestSafetyGuard] Storage key "${cleanKey}" does not belong to the active test run context "${context.runId}".`
      )
    }
  }
}

function valueMatchesTestId(val: any, context: TestRunContext): boolean {
  if (typeof val === 'string') {
    return (
      val.includes(context.testOrderId) ||
      val.includes(context.testUserId) ||
      val.includes(context.testProductId) ||
      val.includes(context.testCouponCode) ||
      val.startsWith('KALA-TEST-') ||
      val.startsWith('TEST-PROD-')
    )
  }
  if (val instanceof RegExp) {
    return (
      val.source.includes('KALA-TEST-') ||
      val.source.includes('TEST-PROD-') ||
      val.source.includes(context.testOrderId) ||
      val.source.includes(context.runId)
    )
  }
  if (Array.isArray(val)) {
    return val.some((v) => valueMatchesTestId(v, context))
  }
  if (val && typeof val === 'object') {
    return Object.values(val).some((v) => valueMatchesTestId(v, context))
  }
  return false
}

/**
 * Validates that database mutation or deletion filters in tests target ONLY test records.
 * Rejects empty filters ({}) or broad unindexed queries.
 */
export function assertSafeTestDatabaseFilter(
  filter: Record<string, any>,
  context: TestRunContext
): void {
  if (!filter || typeof filter !== 'object' || Object.keys(filter).length === 0) {
    throw new Error('[TestSafetyGuard] Refusing to execute empty database filter {} in test environment.')
  }

  const isTargetedTestId = Object.entries(filter).some(
    ([key, val]) =>
      key === 'orderId' ||
      key === 'userId' ||
      key === 'id' ||
      key === 'code' ||
      valueMatchesTestId(val, context)
  ) && valueMatchesTestId(filter, context)

  if (!isTargetedTestId) {
    throw new Error(
      `[TestSafetyGuard] Database filter does not contain authorized test IDs for context "${context.runId}": ${JSON.stringify(filter)}`
    )
  }
}

/**
 * Awaits schema index initialization on all models participating in checkout mutations.
 * Ensures unique constraints and compound indexes exist before concurrency tests execute.
 */
export async function initializeTestIndexes(): Promise<void> {
  const models = [
    Order,
    PromotionLease,
    Product,
    Coupon,
    User,
    SubOrder,
    Transaction,
    InventoryLog,
    PlatformSettings,
  ]

  await Promise.all(models.map((model) => model.init()))
}

/**
 * Verifies that the connected MongoDB instance is a replica set capable of multi-document transactions.
 * Returns true if a replica set setName is detected, false otherwise.
 */
export async function verifyReplicaSetCapability(
  mongooseInstance: typeof mongoose = mongoose
): Promise<boolean> {
  if (mongooseInstance.connection.readyState !== 1) {
    throw new Error('[TestSafetyGuard] MongoDB is not connected.')
  }

  const adminDb = mongooseInstance.connection.db?.admin()
  if (!adminDb) {
    throw new Error('[TestSafetyGuard] Unable to access MongoDB admin database interface.')
  }

  try {
    const hello = await adminDb.command({ hello: 1 })
    return Boolean(hello?.setName)
  } catch {
    const isMaster = await adminDb.command({ isMaster: 1 })
    return Boolean(isMaster?.setName)
  }
}

/**
 * Creates an isolated AWS SDK S3Client configured strictly with test credentials.
 */
export function createTestS3Client(config: TestStorageConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  })
}
