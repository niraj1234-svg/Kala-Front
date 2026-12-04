import mongoose from 'mongoose'
import { loadEnv } from './env'

// Ensure environment variables are loaded once
loadEnv()

/**
 * Safely extracts the database name from a MongoDB connection string
 * without logging or exposing credentials.
 */
export function getDatabaseNameFromUri(uri: string): string | null {
  if (!uri || typeof uri !== 'string') return null
  const clean = uri.trim()
  const match = clean.match(/(?:mongodb(?:\+srv)?:\/\/[^\/]+\/)([^?]+)/i)
  if (!match || !match[1]) return null
  return match[1].trim() || null
}

export const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === 'production'
  const isExplicitTest = process.env.NODE_ENV === 'test'

  // Local development and testing must use MONGODB_TEST_URI to guarantee isolation from production
  const useTestDb = (!isProduction && Boolean(process.env.MONGODB_TEST_URI)) || isExplicitTest
  const mongoUri = useTestDb
    ? process.env.MONGODB_TEST_URI?.trim()
    : process.env.MONGODB_URI?.trim()

  if (!mongoUri) {
    console.error('\n[MongoDB] Config Error: MongoDB URI is not set or is empty.')
    console.error('[MongoDB] Please specify a valid connection string in backend/.env:')
    console.error('          Local Test: MONGODB_TEST_URI=.../kala_integration_test\n')
    return
  }

  // Pre-flight fail-fast safety guard: Prohibit connecting to production "kala" in local dev/test when test URI is configured
  const targetDbName = getDatabaseNameFromUri(mongoUri)
  if (useTestDb) {
    if (targetDbName !== 'kala_integration_test') {
      throw new Error(
        `[DatabaseSafetyGuard] CRITICAL: Local test database must be strictly "kala_integration_test". Resolved target was "${targetDbName}". Connection aborted to protect production.`
      )
    }
  }

  if (mongoose.connection.readyState === 1) {
    console.log('[MongoDB] Already connected')
    return
  }

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected. Reconnecting...')
  })

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] Connection event error:', err.message)
  })

  try {
    await mongoose.connect(mongoUri)
    const dbName = mongoose.connection.db?.databaseName || 'unknown'
    console.log(`[MongoDB] Connected successfully to database: ${dbName}`)

    // Post-handshake fail-fast guard
    if (useTestDb && dbName !== 'kala_integration_test') {
      await mongoose.disconnect()
      throw new Error(
        `[DatabaseSafetyGuard] CRITICAL: Connected database "${dbName}" !== "kala_integration_test". Disconnected immediately to protect production.`
      )
    }
  } catch (error) {
    console.error('[MongoDB] Connection error:', error)
    throw error
  }
}
