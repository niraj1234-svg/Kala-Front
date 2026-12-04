import { loadEnv } from './env'

// Ensure environment variables are loaded once
loadEnv()

/**
 * Sanitizes credentials by:
 * - Trimming leading/trailing whitespace, tabs, and newlines (\r, \n)
 * - Removing zero-width spaces, non-breaking spaces (\u200B-\u200D\uFEFF\u00A0)
 * - Stripping enclosing single quotes ('...') or double quotes ("...")
 * - Stripping escaped quotes (\"...\") commonly introduced by copy-pasting into cloud dashboards
 */
export function sanitizeCredential(val?: string | null): string {
  if (!val) return ''
  let cleaned = String(val)
    .trim()
    .replace(/[\r\n\t]/g, '')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
  if (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  if (cleaned.startsWith("'") && cleaned.endsWith("'") && cleaned.length >= 2) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  if (cleaned.startsWith('\\"') && cleaned.endsWith('\\"') && cleaned.length >= 4) {
    cleaned = cleaned.slice(2, -2).trim()
  }
  return cleaned
}

export interface ShiprocketCredentials {
  email: string
  password: string
}

/**
 * Retrieves sanitized Shiprocket credentials from environment variables.
 * Never logs or exposes password values.
 */
export function getShiprocketCredentials(): ShiprocketCredentials {
  const email = sanitizeCredential(process.env.SHIPROCKET_EMAIL)
  const password = sanitizeCredential(process.env.SHIPROCKET_PASSWORD)
  return { email, password }
}

/**
 * Checks whether both required Shiprocket credentials are configured.
 */
export function isShiprocketConfigured(): boolean {
  const { email, password } = getShiprocketCredentials()
  return Boolean(email && password)
}

/**
 * Safely masks a Shiprocket email address for diagnostics and logging (e.g. "ku***l@kala.com").
 * Returns '(not configured)' if email is absent.
 */
export function getMaskedShiprocketEmail(email?: string): string {
  const cleanEmail = sanitizeCredential(email || process.env.SHIPROCKET_EMAIL)
  if (!cleanEmail) return '(not configured)'

  const atIdx = cleanEmail.indexOf('@')
  if (atIdx <= 0) {
    return '***'
  }

  const localPart = cleanEmail.substring(0, atIdx)
  const domainPart = cleanEmail.substring(atIdx + 1)

  let maskedLocal: string
  if (localPart.length <= 2) {
    maskedLocal = `${localPart[0]}*`
  } else {
    maskedLocal = `${localPart.substring(0, 2)}***${localPart.slice(-1)}`
  }

  return `${maskedLocal}@${domainPart}`
}

/**
 * Shiprocket API base URL for external logistics integration.
 * In local/staging development, points to local mock endpoint if configured via SHIPROCKET_API_BASE_URL.
 */
export const SHIPROCKET_API_BASE_URL =
  sanitizeCredential(process.env.SHIPROCKET_API_BASE_URL) ||
  sanitizeCredential(process.env.SHIPROCKET_BASE_URL) ||
  'https://apiv2.shiprocket.in/v1/external'

/**
 * Package Dimensions Interface for Logistics Rate Calculations
 */
export interface PackageDimensions {
  length: number
  breadth: number
  height: number
}

/**
 * Standard KALA Manufacturing & Fulfillment Pickup Postcode.
 * Warehouse location: Bilaspur, Chhattisgarh, India (495004).
 */
export const SHIPROCKET_PICKUP_POSTCODE = '495004'

/**
 * Retrieves configured Shiprocket pickup pincode from environment or falls back to default.
 */
export function getShiprocketPickupPostcode(): string {
  const envPostcode = sanitizeCredential(process.env.SHIPROCKET_PICKUP_POSTCODE)
  return envPostcode || SHIPROCKET_PICKUP_POSTCODE
}

/**
 * Default shipment weight in kilograms for standard single apparel items (500g).
 */
export const DEFAULT_SHIPMENT_WEIGHT_KG = 0.5

/**
 * Minimum permitted shipment weight in kilograms (100g).
 */
export const MIN_SHIPMENT_WEIGHT_KG = 0.1

/**
 * Maximum permitted single-parcel shipment weight in kilograms for standard apparel (1kg).
 */
export const MAX_SHIPMENT_WEIGHT_KG = 1.0

/**
 * Default package dimensions in centimeters for standard apparel mailer bag (25cm x 20cm x 3cm).
 */
export const DEFAULT_PACKAGE_DIMENSIONS: PackageDimensions = {
  length: 25,
  breadth: 20,
  height: 3,
}

/**
 * Standard Shiprocket Pickup Location nickname.
 * Configured under Shiprocket Dashboard -> Settings -> Pickup Address.
 * Defaults to 'Primary' or warehouse location.
 */
export const DEFAULT_SHIPROCKET_PICKUP_LOCATION = 'work'

/**
 * Retrieves the configured Shiprocket pickup location nickname.
 */
export function getShiprocketPickupLocation(): string {
  const envLocation = sanitizeCredential(process.env.SHIPROCKET_PICKUP_LOCATION)
  return envLocation || DEFAULT_SHIPROCKET_PICKUP_LOCATION
}

/**
 * Retrieves the configured Shiprocket webhook authentication token / secret.
 * Prioritizes SHIPROCKET_WEBHOOK_TOKEN (Render environment variable),
 * with backward-compatible fallback to SHIPROCKET_WEBHOOK_SECRET.
 */
export function getShiprocketWebhookSecret(): string {
  return (
    sanitizeCredential(process.env.SHIPROCKET_WEBHOOK_TOKEN) ||
    sanitizeCredential(process.env.SHIPROCKET_WEBHOOK_SECRET)
  )
}

/**
 * Production Safety Gate: Automatic Shipment Creation.
 * Defaults to FALSE. When false, order payment verification will NOT create
 * a Shiprocket order until explicitly enabled in production.
 */
export function isShiprocketAutoFulfillmentEnabled(): boolean {
  return process.env.SHIPROCKET_AUTO_FULFILLMENT_ENABLED === 'true'
}

/**
 * Production Safety Gate: Automatic AWB Assignment.
 * Defaults to FALSE. When false, AWB is not assigned automatically upon order creation.
 */
export function isShiprocketAutoAwbEnabled(): boolean {
  return process.env.SHIPROCKET_AUTO_AWB_ENABLED === 'true'
}

/**
 * Production Safety Gate: Automatic Courier Pickup Scheduling.
 * Defaults to FALSE. When false, courier pickup is not scheduled automatically.
 */
export function isShiprocketAutoPickupEnabled(): boolean {
  return process.env.SHIPROCKET_AUTO_PICKUP_ENABLED === 'true'
}

/**
 * Retrieves the shared secret used to authenticate external scheduled cron triggers
 * for Shiprocket tracking synchronization (POST /api/shipping/cron/sync-tracking).
 * Prioritizes SHIPROCKET_TRACKING_CRON_SECRET with fallback to webhook token if shared.
 */
export function getShiprocketTrackingCronSecret(): string {
  return (
    sanitizeCredential(process.env.SHIPROCKET_TRACKING_CRON_SECRET) ||
    getShiprocketWebhookSecret()
  )
}

/**
 * Opt-in toggle for the in-process tracking polling scheduler (for always-on servers).
 * Defaults to FALSE because free/sleeping tiers should use an external cron trigger.
 */
export function isShiprocketTrackingPollingEnabled(): boolean {
  return process.env.SHIPROCKET_TRACKING_POLL_ENABLED === 'true'
}

/**
 * Resolves the tracking polling interval in milliseconds (clamped to >= 5 minutes; default 15 minutes).
 */
export function getShiprocketTrackingPollIntervalMs(): number {
  const raw = Number(process.env.SHIPROCKET_TRACKING_POLL_INTERVAL_MS)
  if (!Number.isFinite(raw) || raw <= 0) {
    return 15 * 60 * 1000
  }
  return Math.max(5 * 60 * 1000, Math.floor(raw))
}
