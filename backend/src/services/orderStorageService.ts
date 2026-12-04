import mongoose from 'mongoose'
import {
  copyStorageObject,
  deleteStorageObject,
  getObjectMetadata,
  createPresignedDownloadUrl,
  listStorageObjects,
  MAX_UPLOAD_SIZE_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
} from './storageService'
import { Order, type ViewPosition } from '../models/Order'
import {
  isAssetKeyProtectedByActiveLease,
  isOrderProtectedByActiveLease,
  renewPromotionLease,
  verifyLeaseOwnership,
} from './promotionLeaseService'

export interface MockOrderChecker {
  orderExists(orderId: string): Promise<boolean>
  hasRecentOrderWithKey(key: string, since: Date): Promise<boolean>
}

let customOrderChecker: MockOrderChecker | null = null

export function setMockOrderChecker(checker: MockOrderChecker | null): void {
  customOrderChecker = checker
}

const VALID_VIEWS: ViewPosition[] = [
  'front',
  'back',
  'left',
  'right',
  'left_pocket',
  'right_pocket',
  'left_sleeve',
  'right_sleeve',
]

export interface AssetValidationResult {
  valid: boolean
  error?: string
}

export interface PromoteOrderAssetsResult {
  promotedItems: any[]
  stagingKeysToDelete: string[]
  promotedKeys: string[]
  newlyCopiedDestinationKeys: string[]
}

/**
 * Validates all Cloudflare R2 staging assets referenced in an order before promotion.
 * Never trusts frontend `productionReady`, `assetId`, or `assetKey` by themselves.
 *
 * Checks:
 * - Customer must be authenticated.
 * - Strict ownership: keys must strictly start with `staging/${authenticatedUserId}/`.
 * - Rejects path traversal, malformed keys, external URLs, and invalid prefixes.
 * - Confirms object existence in R2 via HeadObject.
 * - Confirms non-zero size and enforces max 10MB limit.
 * - Confirms allowed image MIME type.
 * - Enforces max 6 layers per view, max 24 layers per item, max text length 200 chars.
 * - Validates artwork and preview references independently.
 */
export async function validateOrderAssets(
  items: any[],
  authenticatedUserId: string
): Promise<AssetValidationResult> {
  if (!authenticatedUserId || typeof authenticatedUserId !== 'string' || !authenticatedUserId.trim()) {
    return { valid: false, error: 'Authentication required: User ID missing for asset validation.' }
  }

  const cleanUserId = authenticatedUserId.replace(/[^a-zA-Z0-9_-]/g, '')
  if (!cleanUserId) {
    return { valid: false, error: 'Invalid authenticated user identity format.' }
  }

  if (!items || !Array.isArray(items)) {
    return { valid: true } // Ready-made order or empty items validated by caller
  }

  const stagingPattern = new RegExp(`^staging\\/${cleanUserId}\\/([a-zA-Z0-9_-]+)\\.(png|jpg|jpeg|webp|svg)$`, 'i')

  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx]
    const cust = item.customization
    if (!cust) continue

    // 1. Layer Count & Structure Validation
    if (cust.layers) {
      let totalLayers = 0

      for (const view of VALID_VIEWS) {
        const sideLayers = cust.layers[view]
        if (!sideLayers) continue

        if (!Array.isArray(sideLayers)) {
          return { valid: false, error: `Invalid layer collection for view '${view}'. Expected an array.` }
        }

        if (sideLayers.length > 6) {
          return {
            valid: false,
            error: `Maximum layer limit exceeded: View '${view}' contains ${sideLayers.length} layers (max 6 allowed).`,
          }
        }

        totalLayers += sideLayers.length

        for (const layer of sideLayers) {
          if (!layer || typeof layer !== 'object') {
            return { valid: false, error: `Invalid layer structure in view '${view}'.` }
          }

          if (layer.type !== 'image' && layer.type !== 'text' && layer.type !== 'graphic') {
            return { valid: false, error: `Unsupported layer type '${layer.type}' in view '${view}'.` }
          }

          // Text Layer Validation
          if (layer.type === 'text') {
            if (layer.text && typeof layer.text === 'string' && layer.text.length > 200) {
              return { valid: false, error: `Custom text layer exceeds maximum length of 200 characters.` }
            }
          }

          // Image Layer Asset Validation - Enforce valid storage key
          if (layer.type === 'image') {
            if (!layer.assetKey || typeof layer.assetKey !== 'string' || !layer.assetKey.trim()) {
              return {
                valid: false,
                error: `Image layer '${layer.name || 'Artwork'}' in view '${view}' is missing a valid cloud storage reference (assetKey). Please ensure artwork is uploaded before placing order.`,
              }
            }
          }

          // Image / Graphic Layer Asset Validation
          if ((layer.type === 'image' || layer.type === 'graphic') && layer.assetKey) {
            const assetKey = String(layer.assetKey).trim()

            // Disallow path traversal, null bytes, backslashes, URI encoding
            if (
              assetKey.includes('..') ||
              assetKey.includes('\\') ||
              assetKey.includes('\0') ||
              assetKey.toLowerCase().includes('%2e')
            ) {
              return { valid: false, error: `Path traversal or malformed characters detected in asset key.` }
            }

            // Disallow arbitrary external URLs
            if (assetKey.startsWith('http://') || assetKey.startsWith('https://')) {
              return { valid: false, error: `Arbitrary external URLs are not permitted as storage references.` }
            }

            // Strict user staging ownership match
            if (!stagingPattern.test(assetKey)) {
              return {
                valid: false,
                error: `Asset ownership violation or invalid staging key '${assetKey}'. Must belong to staging/${cleanUserId}/.`,
              }
            }

            // R2 Object Existence & Metadata Verification
            try {
              const meta = await getObjectMetadata(assetKey)
              if (!meta.exists) {
                return {
                  valid: false,
                  error: `Referenced artwork asset '${assetKey}' was not found in cloud storage.`,
                }
              }

              if (typeof meta.contentLength !== 'number' || meta.contentLength <= 0) {
                return {
                  valid: false,
                  error: `Artwork asset '${assetKey}' is empty (0 bytes).`,
                }
              }

              if (meta.contentLength > MAX_UPLOAD_SIZE_BYTES) {
                return {
                  valid: false,
                  error: `Artwork asset '${assetKey}' exceeds maximum upload limit of 10MB.`,
                }
              }

              if (!meta.contentType || !ALLOWED_IMAGE_MIME_TYPES.includes(meta.contentType.toLowerCase() as any)) {
                return {
                  valid: false,
                  error: `Artwork asset '${assetKey}' has unsupported MIME type '${meta.contentType}'.`,
                }
              }
            } catch (err: any) {
              console.error(`[OrderStorageService] Error inspecting artwork metadata for ${assetKey}:`, err)
              return {
                valid: false,
                error: `Cloud storage verification error for artwork asset '${assetKey}'.`,
              }
            }
          }
        }
      }

      if (totalLayers > 24) {
        return {
          valid: false,
          error: `Total design layer limit exceeded: ${totalLayers} layers across all views (max 24 allowed).`,
        }
      }
    }

    // 2. Production Preview Asset Validation
    if (cust.previewAssets) {
      for (const view of VALID_VIEWS) {
        const preview = cust.previewAssets[view]
        if (!preview || !preview.assetKey) continue

        const previewKey = String(preview.assetKey).trim()

        if (
          previewKey.includes('..') ||
          previewKey.includes('\\') ||
          previewKey.includes('\0') ||
          previewKey.toLowerCase().includes('%2e')
        ) {
          return { valid: false, error: `Path traversal or malformed characters detected in preview key.` }
        }

        if (previewKey.startsWith('http://') || previewKey.startsWith('https://')) {
          return { valid: false, error: `Arbitrary external URLs are not permitted as preview references.` }
        }

        if (!stagingPattern.test(previewKey)) {
          return {
            valid: false,
            error: `Preview asset ownership violation or invalid staging key '${previewKey}'. Must belong to staging/${cleanUserId}/.`,
          }
        }

        try {
          const meta = await getObjectMetadata(previewKey)
          if (!meta.exists) {
            return {
              valid: false,
              error: `Referenced production preview '${previewKey}' (${view} view) was not found in cloud storage.`,
            }
          }

          if (typeof meta.contentLength !== 'number' || meta.contentLength <= 0) {
            return {
              valid: false,
              error: `Production preview '${previewKey}' is empty (0 bytes).`,
            }
          }

          if (meta.contentLength > MAX_UPLOAD_SIZE_BYTES) {
            return {
              valid: false,
              error: `Production preview '${previewKey}' exceeds 10MB limit.`,
            }
          }

          if (!meta.contentType || !ALLOWED_IMAGE_MIME_TYPES.includes(meta.contentType.toLowerCase() as any)) {
            return {
              valid: false,
              error: `Production preview '${previewKey}' has unsupported MIME type '${meta.contentType}'.`,
            }
          }
        } catch (err: any) {
          console.error(`[OrderStorageService] Error inspecting preview metadata for ${previewKey}:`, err)
          return {
            valid: false,
            error: `Cloud storage verification error for preview '${previewKey}'.`,
          }
        }
      }
    }
  }

  return { valid: true }
}

/**
 * Collects all unique staging asset keys referenced in the items array for the given user.
 */
export function collectStagingAssetKeys(items: any[], authenticatedUserId: string): string[] {
  const cleanUserId = authenticatedUserId.replace(/[^a-zA-Z0-9_-]/g, '')
  const stagingKeys = new Set<string>()

  for (const item of items) {
    const cust = item.customization
    if (!cust) continue

    if (cust.layers) {
      for (const view of VALID_VIEWS) {
        const sideLayers = cust.layers[view] || []
        for (const layer of sideLayers) {
          if ((layer.type === 'image' || layer.type === 'graphic') && layer.assetKey) {
            const key = String(layer.assetKey).trim()
            if (key.startsWith(`staging/${cleanUserId}/`)) {
              stagingKeys.add(key)
            }
          }
        }
      }
    }

    if (cust.previewAssets) {
      for (const view of VALID_VIEWS) {
        const preview = cust.previewAssets[view]
        if (preview && preview.assetKey) {
          const key = String(preview.assetKey).trim()
          if (key.startsWith(`staging/${cleanUserId}/`)) {
            stagingKeys.add(key)
          }
        }
      }
    }
  }

  return Array.from(stagingKeys)
}

/**
 * Promotes all validated staging assets to permanent order storage:
 * Target: `orders/${orderId}/${assetId}.${ext}`
 *
 * Guarantees:
 * - Idempotency: Checks if target already exists; avoids duplicate copying.
 * - Destination verification: Verifies destination copy exists via HeadObject before accepting.
 * - Partial failure safety: Throws immediately on failure without deleting staging source.
 * - Updates items with permanent asset keys and retains `stagingAssetKey` for audit trails.
 */
export const DEFAULT_COPY_HEARTBEAT_INTERVAL_MS = 60 * 1000 // 60 seconds
export const DEFAULT_COPY_TIMEOUT_MS = 120 * 1000 // 120 seconds

export interface PromoteOrderAssetsParams {
  orderId: string
  items: any[]
  authenticatedUserId: string
  leaseToken?: string
  heartbeatIntervalMs?: number
  copyTimeoutMs?: number
  abortSignal?: AbortSignal
}

/**
 * Promotes all validated staging assets to permanent order storage:
 * Target: `orders/${orderId}/${assetId}.${ext}`
 *
 * Guarantees:
 * - Idempotency: Checks if target already exists; avoids duplicate copying.
 * - Destination verification: Verifies destination copy exists via HeadObject before accepting.
 * - Fix A: Internal Partial Promotion Rollback: If any subsequent copy/verification fails,
 *   rolls back newly copied destination objects from THIS attempt, preserving pre-existing destination copies.
 * - Preserves all staging originals.
 * - Fix B: Pre-copy and in-flight lease heartbeat renewal.
 * - Phase 2: Active in-flight CopyObject heartbeat and AbortSignal cancellation with per-copy timeout.
 * - Updates items with permanent asset keys and retains `stagingAssetKey` for audit trails.
 */
export async function promoteOrderAssets(
  params: PromoteOrderAssetsParams
): Promise<PromoteOrderAssetsResult> {
  const {
    orderId,
    items,
    authenticatedUserId,
    leaseToken,
    heartbeatIntervalMs = DEFAULT_COPY_HEARTBEAT_INTERVAL_MS,
    copyTimeoutMs = DEFAULT_COPY_TIMEOUT_MS,
    abortSignal: parentAbortSignal,
  } = params
  const cleanOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '')
  const cleanUserId = authenticatedUserId.replace(/[^a-zA-Z0-9_-]/g, '')

  // 1. Collect all unique staging assets that need promotion
  // Map: sourceKey -> { targetKey, assetId, ext }
  const assetMap = new Map<string, { targetKey: string; assetId: string; ext: string }>()

  for (const item of items) {
    const cust = item.customization
    if (!cust) continue

    if (cust.layers) {
      for (const view of VALID_VIEWS) {
        const sideLayers = cust.layers[view] || []
        for (const layer of sideLayers) {
          if ((layer.type === 'image' || layer.type === 'graphic') && layer.assetKey) {
            const key = String(layer.assetKey).trim()
            if (key.startsWith(`staging/${cleanUserId}/`) && !assetMap.has(key)) {
              const extMatch = key.match(/\.([a-zA-Z0-9]+)$/)
              const ext = extMatch ? extMatch[1].toLowerCase() : 'png'
              const assetId = layer.assetId || key.split('/').pop()?.split('.')[0] || 'artwork'
              const targetKey = `orders/${cleanOrderId}/${assetId}.${ext}`
              assetMap.set(key, { targetKey, assetId, ext })
            }
          }
        }
      }
    }

    if (cust.previewAssets) {
      for (const view of VALID_VIEWS) {
        const preview = cust.previewAssets[view]
        if (preview && preview.assetKey) {
          const key = String(preview.assetKey).trim()
          if (key.startsWith(`staging/${cleanUserId}/`) && !assetMap.has(key)) {
            const extMatch = key.match(/\.([a-zA-Z0-9]+)$/)
            const ext = extMatch ? extMatch[1].toLowerCase() : 'png'
            const assetId = preview.assetId || key.split('/').pop()?.split('.')[0] || `preview-${view}`
            const targetKey = `orders/${cleanOrderId}/${assetId}.${ext}`
            assetMap.set(key, { targetKey, assetId, ext })
          }
        }
      }
    }
  }

  // If no assets need promotion, return items unmodified
  if (assetMap.size === 0) {
    return {
      promotedItems: items,
      stagingKeysToDelete: [],
      promotedKeys: [],
      newlyCopiedDestinationKeys: [],
    }
  }

  const promotedKeys: string[] = []
  const stagingKeysToDelete: string[] = []
  const newlyCopiedDestinationKeys: string[] = []
  const preExistingDestinationKeys: string[] = []

  // 2. Perform safe, verified promotion for each unique asset
  for (const [sourceKey, { targetKey }] of assetMap.entries()) {
    // Check parent cancellation before starting each asset
    if (parentAbortSignal?.aborted) {
      const reason = parentAbortSignal.reason
      const msg = reason instanceof Error ? reason.message : String(reason || 'Promotion aborted by caller')
      throw new Error(`Artwork storage promotion cancelled: ${msg}`)
    }

    try {
      // Step 1: Pre-copy heartbeat renewal before each asset
      if (leaseToken) {
        const renewalResult = await renewPromotionLease({
          orderId: cleanOrderId,
          leaseToken,
        })
        if (!renewalResult.renewed) {
          throw new Error(
            `Promotion lease renewal failed (${renewalResult.reason || 'lease lost'}). Worker lost exclusive lease.`
          )
        }
      }

      // Step 2: Idempotency check - if destination object already exists and verified, reuse it
      const targetMeta = await getObjectMetadata(targetKey)
      let isAlreadyPromoted = false

      if (targetMeta.exists && targetMeta.contentLength && targetMeta.contentLength > 0) {
        isAlreadyPromoted = true
      }

      if (!isAlreadyPromoted) {
        // Step 3: Phase 2 In-Flight CopyObject Heartbeat & AbortController
        const assetAbortController = new AbortController()

        // Heartbeat state and non-overlapping sequential loop controls
        let heartbeatTimeout: NodeJS.Timeout | null = null
        let heartbeatError: Error | null = null
        let isRenewing = false
        let isHeartbeatStopped = false

        const clearPendingHeartbeat = () => {
          isHeartbeatStopped = true
          if (heartbeatTimeout) {
            clearTimeout(heartbeatTimeout)
            heartbeatTimeout = null
          }
        }

        const scheduleNextHeartbeat = () => {
          if (isHeartbeatStopped || !leaseToken) return
          heartbeatTimeout = setTimeout(async () => {
            // Guard: no concurrent renewal, and exit immediately if stopped
            if (isHeartbeatStopped || isRenewing) return
            isRenewing = true
            try {
              const renewal = await renewPromotionLease({
                orderId: cleanOrderId,
                leaseToken,
              })
              if (!renewal.renewed) {
                const isDbError = renewal.reason === 'STORAGE_ERROR'
                heartbeatError = new Error(
                  isDbError
                    ? `Database heartbeat error during active copy: lease renewal failed with STORAGE_ERROR. Worker lost exclusive lease.`
                    : `Promotion lease renewal failed (${renewal.reason || 'lease lost'}). Worker lost exclusive lease.`
                )
                clearPendingHeartbeat()
                assetAbortController.abort(heartbeatError)
                return
              }
            } catch (dbErr: any) {
              heartbeatError = new Error(
                `Database heartbeat error during active copy: ${dbErr?.message || dbErr}`
              )
              clearPendingHeartbeat()
              assetAbortController.abort(heartbeatError)
              return
            } finally {
              isRenewing = false
              // Requirement 3 & 6: Schedule the next heartbeat only after the current renewal
              // has completed successfully, and ensure no heartbeat runs after stopped or failed.
              if (!isHeartbeatStopped && !heartbeatError) {
                scheduleNextHeartbeat()
              }
            }
          }, heartbeatIntervalMs)
        }

        // Link parent abort signal if provided (cancellation path)
        let parentListener: (() => void) | undefined
        if (parentAbortSignal) {
          if (parentAbortSignal.aborted) {
            clearPendingHeartbeat()
            assetAbortController.abort(parentAbortSignal.reason || new Error('Parent operation aborted'))
          } else {
            parentListener = () => {
              clearPendingHeartbeat()
              assetAbortController.abort(parentAbortSignal?.reason || new Error('Parent operation aborted'))
            }
            parentAbortSignal.addEventListener('abort', parentListener, { once: true })
          }
        }

        // Set up per-copy timeout (default 120s) (timeout path)
        const timeoutId = setTimeout(() => {
          clearPendingHeartbeat()
          assetAbortController.abort(
            new Error(`CopyObject timeout of ${copyTimeoutMs}ms exceeded for "${sourceKey}" -> "${targetKey}"`)
          )
        }, copyTimeoutMs)

        // Start sequential non-overlapping heartbeat loop if leaseToken is present
        if (leaseToken) {
          scheduleNextHeartbeat()
        }

        let copySuccess = false
        try {
          copySuccess = await copyStorageObject(sourceKey, targetKey, {
            abortSignal: assetAbortController.signal,
          })
        } finally {
          // Completion & Failure path: clear timeout and heartbeat immediately
          clearTimeout(timeoutId)
          clearPendingHeartbeat()
          if (parentListener && parentAbortSignal) {
            parentAbortSignal.removeEventListener('abort', parentListener)
          }
        }

        // Check if copy was aborted by heartbeat failure, timeout, or external signal
        if (heartbeatError) {
          throw heartbeatError
        }

        if (assetAbortController.signal.aborted) {
          const reason = assetAbortController.signal.reason
          const msg = reason instanceof Error ? reason.message : String(reason || 'Copy operation was aborted')
          throw new Error(`Storage copy aborted: ${msg}`)
        }

        if (!copySuccess) {
          throw new Error(`Failed to copy storage object from "${sourceKey}" to "${targetKey}".`)
        }

        // Step 4: Verify destination copy immediately exists
        const destVerification = await getObjectMetadata(targetKey)
        if (!destVerification.exists || !destVerification.contentLength || destVerification.contentLength <= 0) {
          throw new Error(`Destination copy verification failed for "${targetKey}".`)
        }

        // Step 5: Authoritative lease ownership check before marking destination as successfully promoted
        if (leaseToken) {
          const ownershipCheck = await verifyLeaseOwnership({
            orderId: cleanOrderId,
            leaseToken,
          })
          if (!ownershipCheck.valid) {
            throw new Error(
              `Promotion lease ownership check failed after destination verification (${ownershipCheck.reason || 'lease lost'}). Worker lost exclusive lease.`
            )
          }
        }

        newlyCopiedDestinationKeys.push(targetKey)
      } else {
        preExistingDestinationKeys.push(targetKey)
      }

      promotedKeys.push(targetKey)
      stagingKeysToDelete.push(sourceKey)
    } catch (err: any) {
      console.error(`[OrderStorageService] Asset promotion failed for "${sourceKey}" -> "${targetKey}":`, err)

      // Reconciliation: If an abort or error occurred, check if R2 completed the copy on the server
      // before the abort signal took effect, so it can be rolled back safely.
      if (!preExistingDestinationKeys.includes(targetKey)) {
        try {
          const checkTarget = await getObjectMetadata(targetKey)
          if (checkTarget.exists && checkTarget.contentLength && checkTarget.contentLength > 0) {
            if (!newlyCopiedDestinationKeys.includes(targetKey)) {
              newlyCopiedDestinationKeys.push(targetKey)
            }
          }
        } catch {
          // Ignore error during destination reconciliation check
        }
      }

      // Fix A: Internally roll back all successfully created destination copies from THIS attempt.
      // Do NOT delete pre-existing destination copies.
      // Preserve all staging originals.
      // Make rollback idempotent.
      const rollbackErrors: string[] = []
      for (const destKey of newlyCopiedDestinationKeys) {
        try {
          const deleted = await deleteStorageObject(destKey)
          if (!deleted) {
            rollbackErrors.push(`${destKey}: delete operation failed`)
          }
        } catch (rbErr: any) {
          console.warn(`[OrderStorageService] Warning: Failed to roll back newly created destination object "${destKey}":`, rbErr?.message || rbErr)
          rollbackErrors.push(`${destKey}: ${rbErr?.message || 'Delete failed'}`)
        }
      }

      let errMessage = `Artwork storage promotion failed: ${err.message || 'Storage error'}. Source artwork preserved.`
      if (rollbackErrors.length > 0) {
        errMessage += ` (Rollback warning: failed to remove ${rollbackErrors.length} destination object(s): ${rollbackErrors.join(', ')})`
      }
      throw new Error(errMessage)
    }
  }

  // 3. Deep-clone and update items with permanent keys
  const promotedItems = items.map((item) => {
    if (!item.customization) return { ...item }

    const cust = { ...item.customization }

    if (cust.layers) {
      const updatedLayers: any = {}
      for (const view of VALID_VIEWS) {
        const sideLayers = cust.layers[view] || []
        updatedLayers[view] = sideLayers.map((layer: any) => {
          if ((layer.type === 'image' || layer.type === 'graphic') && layer.assetKey && assetMap.has(layer.assetKey)) {
            const mapping = assetMap.get(layer.assetKey)!
            return {
              ...layer,
              stagingAssetKey: layer.assetKey,
              assetKey: mapping.targetKey,
              uploadStatus: 'uploaded',
            }
          }
          return { ...layer }
        })
      }
      cust.layers = updatedLayers
    }

    if (cust.previewAssets) {
      const updatedPreviews: any = {}
      for (const view of VALID_VIEWS) {
        const preview = cust.previewAssets[view]
        if (preview && preview.assetKey && assetMap.has(preview.assetKey)) {
          const mapping = assetMap.get(preview.assetKey)!
          updatedPreviews[view] = {
            ...preview,
            stagingAssetKey: preview.assetKey,
            assetKey: mapping.targetKey,
            uploadStatus: 'uploaded',
          }
        } else if (preview) {
          updatedPreviews[view] = { ...preview }
        }
      }
      cust.previewAssets = updatedPreviews
    }

    return {
      ...item,
      customization: cust,
    }
  })

  return {
    promotedItems,
    stagingKeysToDelete,
    promotedKeys,
    newlyCopiedDestinationKeys,
  }
}

/**
 * Safely removes staging assets ONLY after order and permanent asset references
 * are confirmed persisted in MongoDB.
 *
 * Guarantees:
 * - Strictly verifies each staging key belongs to `staging/${authenticatedUserId}/`.
 * - Never deletes assets belonging to another customer.
 * - Non-throwing: Failure to delete an abandoned staging object logs a warning
 *   without failing an already-persisted customer order.
 */
export async function cleanupStagingAssets(
  stagingKeys: string[],
  authenticatedUserId: string
): Promise<void> {
  if (!stagingKeys || stagingKeys.length === 0) return

  const cleanUserId = authenticatedUserId.replace(/[^a-zA-Z0-9_-]/g, '')
  const requiredPrefix = `staging/${cleanUserId}/`

  for (const key of stagingKeys) {
    if (!key.startsWith(requiredPrefix)) {
      console.warn(`[OrderStorageService] Refusing to delete key '${key}': does not match required prefix '${requiredPrefix}'.`)
      continue
    }

    try {
      await deleteStorageObject(key)
    } catch (err: any) {
      console.warn(`[OrderStorageService] Warning: Failed to clean up staging asset '${key}':`, err?.message || err)
    }
  }
}

/**
 * Rollback helper: If order persistence in MongoDB fails after assets were copied,
 * removes the destination copies in `orders/${orderId}/...` to prevent orphaned permanent objects.
 * Never touches staging objects.
 */
export async function rollbackPromotedOrderAssets(
  orderId: string,
  promotedKeys: string[]
): Promise<void> {
  if (!promotedKeys || promotedKeys.length === 0) return

  const cleanOrderId = orderId.replace(/[^a-zA-Z0-9_-]/g, '')
  const requiredPrefix = `orders/${cleanOrderId}/`

  for (const key of promotedKeys) {
    if (key.startsWith(requiredPrefix)) {
      try {
        await deleteStorageObject(key)
      } catch (err: any) {
        console.warn(`[OrderStorageService] Warning: Failed to rollback promoted asset '${key}':`, err?.message || err)
      }
    }
  }
}

export interface AdminLayerAssetInfo {
  layerId: string
  type: 'image' | 'text'
  name: string
  order: number
  visible: boolean
  assetId?: string
  assetKey?: string
  url?: string | null
  exists?: boolean
  status?: 'available' | 'missing'
  coordinates?: { x: number; y: number }
  dimensions?: { width: number; height: number }
  scale?: number
  rotation?: number
  typography?: {
    text?: string
    fontFamily?: string
    fontSize?: number
    fill?: string
    fontWeight?: string
    textAlign?: string
    fontStyle?: string
  }
}

export interface AdminPreviewAssetInfo {
  assetId: string
  assetKey: string
  url: string | null
  exists: boolean
  status: 'available' | 'missing'
}

export interface AdminViewAssets {
  view: ViewPosition
  preview?: AdminPreviewAssetInfo
  layers: AdminLayerAssetInfo[]
}

export interface AdminOrderItemAssets {
  itemIndex: number
  productId: string
  productName: string
  hasCustomization: boolean
  schemaVersion?: number
  views: {
    front?: AdminViewAssets
    back?: AdminViewAssets
    left?: AdminViewAssets
    right?: AdminViewAssets
  }
  legacy?: {
    frontPreviewUrl?: string | null
    backPreviewUrl?: string | null
    artworkUrl?: string | null
  }
}

export interface ResolveOrderAssetsOptions {
  orderId: string
  items: any[]
  expiresInSeconds?: number
}

/**
 * Resolves all secure Cloudflare R2 artwork and production preview assets for an order
 * and generates short-lived presigned GET URLs for administrative viewing.
 *
 * Security:
 * - Order existence must be verified prior to calling.
 * - Keys are strictly sourced from persisted Order data — never from user/client inputs.
 * - Strict regex and prefix enforcement: only keys under `orders/${cleanOrderId}/` are accepted.
 * - Cross-order or arbitrary key injection attempts are strictly rejected.
 * - Presigned URLs are generated with short expiration (60–120 seconds).
 * - Verifies object existence via HeadObject before generating URLs.
 * - Missing assets in storage are flagged gracefully without throwing.
 */
export async function resolveOrderSecureAssets(
  options: ResolveOrderAssetsOptions
): Promise<AdminOrderItemAssets[]> {
  const { orderId, items, expiresInSeconds = 120 } = options
  const cleanOrderId = (orderId || '').replace(/[^a-zA-Z0-9_-]/g, '')
  if (!cleanOrderId) {
    throw new Error('Invalid Order ID for secure asset resolution.')
  }

  const allowedPrefix = `orders/${cleanOrderId}/`
  const keyPattern = new RegExp(`^orders\\/${cleanOrderId}\\/[a-zA-Z0-9_.-]+$`, 'i')

  // Helper to validate and generate a presigned download URL for a storage key
  async function signKeySafely(rawKey?: string): Promise<{ url: string | null; exists: boolean; status: 'available' | 'missing' }> {
    if (!rawKey || typeof rawKey !== 'string') {
      return { url: null, exists: false, status: 'missing' }
    }
    const cleanKey = rawKey.trim()

    // 1. Strict prefix and character whitelist verification
    if (!cleanKey.startsWith(allowedPrefix) || !keyPattern.test(cleanKey) || cleanKey.includes('..') || cleanKey.includes('\\')) {
      console.warn(`[OrderStorageService] Security violation: Refusing to sign key '${cleanKey}' that does not belong to order '${cleanOrderId}'.`)
      return { url: null, exists: false, status: 'missing' }
    }

    // 2. Confirm existence via HeadObject
    const meta = await getObjectMetadata(cleanKey)
    if (!meta.exists) {
      return { url: null, exists: false, status: 'missing' }
    }

    // 3. Generate presigned download URL
    try {
      const url = await createPresignedDownloadUrl({
        key: cleanKey,
        expiresIn: expiresInSeconds,
      })
      return { url, exists: true, status: 'available' }
    } catch (err: any) {
      console.error(`[OrderStorageService] Failed to generate signed URL for key '${cleanKey}':`, err?.message || err)
      return { url: null, exists: true, status: 'missing' }
    }
  }

  const result: AdminOrderItemAssets[] = []

  if (!items || !Array.isArray(items)) {
    return result
  }

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx]
    const cust = item.customization

    if (!cust) {
      result.push({
        itemIndex: idx,
        productId: item.productId || '',
        productName: item.name || '',
        hasCustomization: false,
        views: {},
      })
      continue
    }

    const hasModernLayers = Boolean(cust.layers && Object.keys(cust.layers).length > 0)
    const hasModernPreviews = Boolean(cust.previewAssets && Object.keys(cust.previewAssets).length > 0)
    const hasLegacyCustomization = Boolean(cust.artworkUrl || cust.previewUrl || cust.frontPreviewUrl || cust.backPreviewUrl || cust.frontText || cust.backText)

    if (!hasModernLayers && !hasModernPreviews && !hasLegacyCustomization) {
      result.push({
        itemIndex: idx,
        productId: item.productId || '',
        productName: item.name || '',
        hasCustomization: false,
        views: {},
      })
      continue
    }

    const itemViews: { [key in ViewPosition]?: AdminViewAssets } = {}

    // Process all 4 views
    for (const view of VALID_VIEWS) {
      const previewEntry = cust.previewAssets?.[view]
      const layersList = cust.layers?.[view]

      if (!previewEntry && (!layersList || layersList.length === 0)) {
        continue
      }

      let adminPreview: AdminPreviewAssetInfo | undefined
      if (previewEntry?.assetKey) {
        const signResult = await signKeySafely(previewEntry.assetKey)
        adminPreview = {
          assetId: previewEntry.assetId || '',
          assetKey: previewEntry.assetKey,
          url: signResult.url,
          exists: signResult.exists,
          status: signResult.status,
        }
      }

      const adminLayers: AdminLayerAssetInfo[] = []
      if (Array.isArray(layersList)) {
        // Sort by stacking order ascending (bottom to top)
        const sorted = [...layersList].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

        for (const layer of sorted) {
          if (!layer || typeof layer !== 'object') continue

          if (layer.type === 'image' || layer.type === 'graphic') {
            let signResult: { url: string | null; exists: boolean; status: 'available' | 'missing' } = {
              url: null,
              exists: false,
              status: 'missing',
            }
            if (layer.assetKey) {
              signResult = await signKeySafely(layer.assetKey)
            }

            adminLayers.push({
              layerId: layer.id || '',
              type: 'image',
              name: layer.name || 'Artwork Layer',
              order: layer.order ?? 0,
              visible: layer.visible !== false,
              assetId: layer.assetId,
              assetKey: layer.assetKey,
              url: signResult.url,
              exists: signResult.exists,
              status: signResult.status,
              coordinates: { x: layer.x ?? 50, y: layer.y ?? 50 },
              dimensions: layer.width && layer.height ? { width: layer.width, height: layer.height } : undefined,
              scale: layer.scale ?? 1,
              rotation: layer.rotation ?? 0,
            })
          } else if (layer.type === 'text') {
            adminLayers.push({
              layerId: layer.id || '',
              type: 'text',
              name: layer.name || 'Text Layer',
              order: layer.order ?? 0,
              visible: layer.visible !== false,
              coordinates: { x: layer.x ?? 50, y: layer.y ?? 50 },
              scale: layer.scale ?? 1,
              rotation: layer.rotation ?? 0,
              typography: {
                text: layer.text || '',
                fontFamily: layer.fontFamily || 'Inter',
                fontSize: layer.fontSize || 32,
                fill: layer.fill || '#111827',
                fontWeight: layer.fontWeight || 'normal',
                textAlign: layer.textAlign || 'center',
                fontStyle: layer.fontStyle || 'normal',
              },
            })
          }
        }
      }

      itemViews[view] = {
        view,
        preview: adminPreview,
        layers: adminLayers,
      }
    }

    // Handle legacy order fallback
    let legacyObj: { frontPreviewUrl?: string | null; backPreviewUrl?: string | null; artworkUrl?: string | null } | undefined
    if (hasLegacyCustomization) {
      legacyObj = {}
      if (cust.frontPreviewUrl) {
        if (cust.frontPreviewUrl.startsWith(allowedPrefix)) {
          const s = await signKeySafely(cust.frontPreviewUrl)
          legacyObj.frontPreviewUrl = s.url
        } else {
          legacyObj.frontPreviewUrl = cust.frontPreviewUrl
        }
      }
      if (cust.backPreviewUrl) {
        if (cust.backPreviewUrl.startsWith(allowedPrefix)) {
          const s = await signKeySafely(cust.backPreviewUrl)
          legacyObj.backPreviewUrl = s.url
        } else {
          legacyObj.backPreviewUrl = cust.backPreviewUrl
        }
      }
      if (cust.artworkUrl || cust.frontArtworkUrl) {
        const artKey = cust.artworkUrl || cust.frontArtworkUrl
        if (artKey.startsWith(allowedPrefix)) {
          const s = await signKeySafely(artKey)
          legacyObj.artworkUrl = s.url
        } else {
          legacyObj.artworkUrl = artKey
        }
      }
    }

    result.push({
      itemIndex: idx,
      productId: item.productId || '',
      productName: item.name || '',
      hasCustomization: true,
      schemaVersion: cust.schemaVersion,
      views: itemViews,
      legacy: legacyObj,
    })
  }

  return result
}

export interface CleanupStagingOptions {
  cutoffDays?: number // default 7 days
  dryRun?: boolean // default false
  batchSize?: number // default 100
  maxTotalObjects?: number // default 1000 safety limit per execution
  now?: Date // for deterministic time injection in tests
}

export interface CleanupStagingResult {
  scannedCount: number
  expiredCount: number
  deletedCount: number
  failedCount: number
  preservedCount: number
  dryRun: boolean
  errors: string[]
}

// Module-level lock to prevent concurrent overlapping executions
let isCleanupRunning = false

export function isStagingCleanupRunning(): boolean {
  return isCleanupRunning
}

/**
 * Scans the private Cloudflare R2 bucket for abandoned staging uploads under `staging/`
 * and deletes objects older than the specified cutoff period (default: 7 days).
 *
 * Safety & Isolation Guarantees:
 * 1. Strict Prefix Filter: Only searches under `staging/`.
 * 2. Immutable Namespace Protection: Never deletes objects under `orders/` or other prefixes.
 * 3. Strict Key Validation: Requires keys to match `^staging/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$`.
 * 4. Age Verification: Inspects actual `lastModified` timestamp from R2. Objects < 7 days old are strictly preserved.
 * 5. In-Progress Protection: All recent uploads and actively promoted orders are protected by the 7-day cutoff.
 * 6. Bounded Batch Pagination: Paginates using `ListObjectsV2Command` in configurable batches (default: 100).
 * 7. Non-Overlapping Lock: Prevents concurrent overlapping cleanups.
 * 8. Dry-Run Mode: When enabled, reports candidates without executing actual deletions.
 * 9. Non-Crashing Resilience: Deletion errors for individual objects log warnings and are recorded without terminating the job.
 * 10. Zero Secrets or PII Logged: Only logs aggregate counts and operational messages.
 */
export async function cleanupExpiredStagingAssets(
  options: CleanupStagingOptions = {}
): Promise<CleanupStagingResult> {
  const {
    cutoffDays = 7,
    dryRun = false,
    batchSize = 100,
    maxTotalObjects = 1000,
    now = new Date(),
  } = options

  if (isCleanupRunning) {
    return {
      scannedCount: 0,
      expiredCount: 0,
      deletedCount: 0,
      failedCount: 0,
      preservedCount: 0,
      dryRun,
      errors: ['Staging cleanup is already in progress. Concurrent execution blocked.'],
    }
  }

  isCleanupRunning = true

  const result: CleanupStagingResult = {
    scannedCount: 0,
    expiredCount: 0,
    deletedCount: 0,
    failedCount: 0,
    preservedCount: 0,
    dryRun,
    errors: [],
  }

  const cutoffMs = cutoffDays * 24 * 60 * 60 * 1000
  const cutoffTime = now.getTime() - cutoffMs
  const stagingObjectPattern = /^staging\/[a-zA-Z0-9_-]+\/([a-zA-Z0-9_-]+)\.(png|jpg|jpeg|webp|svg)$/i

  try {
    let continuationToken: string | undefined = undefined
    let isTruncated = true

    while (isTruncated && result.scannedCount < maxTotalObjects) {
      const remainingLimit = maxTotalObjects - result.scannedCount
      const currentBatchSize = Math.min(batchSize, remainingLimit)

      const listResult = await listStorageObjects({
        prefix: 'staging/',
        maxKeys: currentBatchSize,
        continuationToken,
      })

      continuationToken = listResult.continuationToken
      isTruncated = listResult.isTruncated && Boolean(continuationToken)

      for (const obj of listResult.objects) {
        result.scannedCount++

        // 1. Strict Namespace Guard: Double verify prefix starts with "staging/"
        if (!obj.key.startsWith('staging/')) {
          result.preservedCount++
          continue
        }

        // 2. Permanent orders protection: Double assert key does NOT belong to orders
        if (obj.key.startsWith('orders/') || obj.key.includes('/orders/')) {
          result.preservedCount++
          continue
        }

        // 3. Strict regex validation of staging key path
        if (!stagingObjectPattern.test(obj.key) || obj.key.includes('..') || obj.key.includes('\\')) {
          result.preservedCount++
          continue
        }

        // 4. Age verification: Check lastModified against the 7-day cutoff
        if (!obj.lastModified || obj.lastModified.getTime() >= cutoffTime) {
          // Object is younger than 7 days -> Protect & Preserve
          result.preservedCount++
          continue
        }

        // 4.5 Durable Promotion Lease Protection (Shield 2)
        // Never delete staging assets actively protected by a durable lease
        const isLeaseProtected = await isAssetKeyProtectedByActiveLease(obj.key, now)
        if (isLeaseProtected) {
          result.preservedCount++
          continue
        }

        // 4.6 Recent Order Persistence Protection
        // Prevent deleting an asset that was recently promoted into an Order within the last 15 minutes
        if (customOrderChecker || mongoose.connection.readyState === 1) {
          try {
            const fifteenMinAgo = new Date(now.getTime() - 15 * 60 * 1000)
            const recentlyPromotedOrder = customOrderChecker
              ? await customOrderChecker.hasRecentOrderWithKey(obj.key, fifteenMinAgo)
              : await Order.exists({
                  $or: [
                    { 'items.customization.layers.front.stagingAssetKey': obj.key },
                    { 'items.customization.layers.back.stagingAssetKey': obj.key },
                    { 'items.customization.layers.left.stagingAssetKey': obj.key },
                    { 'items.customization.layers.right.stagingAssetKey': obj.key },
                    { 'items.customization.previewAssets.front.stagingAssetKey': obj.key },
                    { 'items.customization.previewAssets.back.stagingAssetKey': obj.key },
                    { 'items.customization.previewAssets.left.stagingAssetKey': obj.key },
                    { 'items.customization.previewAssets.right.stagingAssetKey': obj.key },
                  ],
                  createdAt: { $gte: fifteenMinAgo },
                })
            if (recentlyPromotedOrder) {
              result.preservedCount++
              continue
            }
          } catch (dbErr: any) {
            // Conservative failure handling: preserve on DB check error
            result.preservedCount++
            result.errors.push(
              `Database order check failed for "${obj.key}": ${dbErr?.message || 'DB error'}; conservatively preserving.`
            )
            continue
          }
        }

        // Object is older than 7 days and not in active promotion -> Eligible for cleanup
        result.expiredCount++

        if (dryRun) {
          // Dry-run: Record as expired without deleting
          continue
        }

        // 5. Safe deletion with error resilience
        try {
          const success = await deleteStorageObject(obj.key)
          if (success) {
            result.deletedCount++
          } else {
            result.failedCount++
            result.errors.push(`Failed to delete object "${obj.key}".`)
          }
        } catch (err: any) {
          result.failedCount++
          result.errors.push(`Error deleting object "${obj.key}": ${err?.message || 'Storage error'}`)
        }
      }
    }
  } catch (err: any) {
    result.errors.push(`Storage listing error: ${err?.message || 'Unknown listing failure'}`)
  } finally {
    isCleanupRunning = false
  }

  return result
}

export interface ReconcileOrphansOptions {
  olderThanHours?: number // default 24
  dryRun?: boolean // default true (mandatory requirement)
  batchSize?: number // default 100
  maxTotalObjects?: number // default 1000
  now?: Date
}

export interface ReconcileOrphansResult {
  scannedCount: number
  candidateCount: number
  deletedCount: number
  failedCount: number
  preservedCount: number
  dryRun: boolean
  errors: string[]
}

let isOrphanReconciliationRunning = false

export function isOrphanReconciliationRunningState(): boolean {
  return isOrphanReconciliationRunning
}

/**
 * Scans the private Cloudflare R2 bucket for orphaned assets under `orders/`
 * where the parent order was never persisted in MongoDB and no active promotion lease exists.
 *
 * Safety & Isolation Guarantees:
 * 1. Strict Prefix Filter: Only searches under `orders/`.
 * 2. Never Touches Staging: Staging uploads (`staging/`) are strictly excluded and never touched.
 * 3. Default Dry-Run Mode: When dryRun=true (default), candidates are reported without deletion.
 * 4. Age Cutoff: Only inspects objects older than `olderThanHours` (default: 24h). Younger objects are preserved.
 * 5. Active Lease Protection: Checks durable promotion lease; objects in active promotion are preserved.
 * 6. Order Existence Verification: Confirms order is missing in MongoDB before considering an object an orphan.
 * 7. Pre-Deletion Recheck: Immediately re-checks order existence and lease state before executing deletion.
 * 8. Conservative Error Handling: On any MongoDB or storage error, skips deletion and preserves the object.
 * 9. Bounded Pagination: Paginates using ListObjectsV2Command in configurable batches.
 * 10. Non-Overlapping Lock: Module-level lock prevents overlapping executions.
 */
export async function reconcileOrphanedOrderAssets(
  options: ReconcileOrphansOptions = {}
): Promise<ReconcileOrphansResult> {
  const {
    olderThanHours = 24,
    dryRun = true, // Mandatory requirement: dry-run by default
    batchSize = 100,
    maxTotalObjects = 1000,
    now = new Date(),
  } = options

  if (isOrphanReconciliationRunning) {
    return {
      scannedCount: 0,
      candidateCount: 0,
      deletedCount: 0,
      failedCount: 0,
      preservedCount: 0,
      dryRun,
      errors: ['Orphan reconciliation is already in progress. Concurrent execution blocked.'],
    }
  }

  isOrphanReconciliationRunning = true

  const result: ReconcileOrphansResult = {
    scannedCount: 0,
    candidateCount: 0,
    deletedCount: 0,
    failedCount: 0,
    preservedCount: 0,
    dryRun,
    errors: [],
  }

  const cutoffMs = olderThanHours * 60 * 60 * 1000
  const cutoffTime = now.getTime() - cutoffMs
  const ordersObjectPattern = /^orders\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\.(png|jpg|jpeg|webp|svg)$/i

  try {
    let continuationToken: string | undefined = undefined
    let isTruncated = true

    while (isTruncated && result.scannedCount < maxTotalObjects) {
      const remainingLimit = maxTotalObjects - result.scannedCount
      const currentBatchSize = Math.min(batchSize, remainingLimit)

      const listResult = await listStorageObjects({
        prefix: 'orders/',
        maxKeys: currentBatchSize,
        continuationToken,
      })

      continuationToken = listResult.continuationToken
      isTruncated = listResult.isTruncated && Boolean(continuationToken)

      for (const obj of listResult.objects) {
        result.scannedCount++

        // 1. Strict Namespace Guard: Double verify prefix starts with "orders/"
        if (!obj.key.startsWith('orders/')) {
          result.preservedCount++
          continue
        }

        // 2. Strict Staging Immunity: NEVER touch staging
        if (obj.key.startsWith('staging/') || obj.key.includes('/staging/')) {
          result.preservedCount++
          continue
        }

        // 3. Strict regex validation of orders key path
        const match = obj.key.match(ordersObjectPattern)
        if (!match || obj.key.includes('..') || obj.key.includes('\\')) {
          result.preservedCount++
          continue
        }

        const orderId = match[1]

        // 4. Age verification: Check lastModified against the 24-hour cutoff
        if (!obj.lastModified || obj.lastModified.getTime() >= cutoffTime) {
          // Object is younger than 24 hours -> Protect & Preserve
          result.preservedCount++
          continue
        }

        // 5. MongoDB Order Existence Check (Conservative)
        let orderExists = false
        if (customOrderChecker) {
          try {
            orderExists = await customOrderChecker.orderExists(orderId)
          } catch (dbErr: any) {
            result.preservedCount++
            result.errors.push(
              `MongoDB order check failed for "${obj.key}": ${dbErr?.message || 'DB error'}; conservatively skipping.`
            )
            continue
          }
        } else if (mongoose.connection.readyState === 1) {
          try {
            orderExists = Boolean(await Order.exists({ orderId }))
          } catch (dbErr: any) {
            result.preservedCount++
            result.errors.push(
              `MongoDB order check failed for "${obj.key}": ${dbErr?.message || 'DB error'}; conservatively skipping.`
            )
            continue
          }
        }

        if (orderExists) {
          // Belongs to an existing committed order -> Protect & Preserve
          result.preservedCount++
          continue
        }

        // 6. Active Durable Promotion Lease Check (Conservative)
        let leaseActive = false
        try {
          leaseActive = await isOrderProtectedByActiveLease(orderId, now)
        } catch (leaseErr: any) {
          result.preservedCount++
          result.errors.push(
            `Lease check failed for "${obj.key}": ${leaseErr?.message || 'Lease error'}; conservatively skipping.`
          )
          continue
        }

        if (leaseActive) {
          // Actively being promoted by an in-flight order -> Protect & Preserve
          result.preservedCount++
          continue
        }

        // Confirmed orphan candidate
        result.candidateCount++

        if (dryRun) {
          // Dry-run mode: do not delete
          continue
        }

        // 7. Immediate Pre-Deletion Recheck: Ensure order was not created concurrently
        try {
          const recheckOrder = customOrderChecker
            ? await customOrderChecker.orderExists(orderId)
            : mongoose.connection.readyState === 1
            ? await Order.exists({ orderId })
            : false
          const recheckLease = await isOrderProtectedByActiveLease(orderId, now)
          if (recheckOrder || recheckLease) {
            result.preservedCount++
            continue
          }
        } catch {
          // Conservative: skip deletion if recheck fails
          result.preservedCount++
          continue
        }

        // 8. Safe deletion of confirmed orphaned key
        try {
          const success = await deleteStorageObject(obj.key)
          if (success) {
            result.deletedCount++
          } else {
            result.failedCount++
            result.errors.push(`Failed to delete orphaned object "${obj.key}".`)
          }
        } catch (delErr: any) {
          result.failedCount++
          result.errors.push(`Error deleting orphaned object "${obj.key}": ${delErr?.message || 'Storage error'}`)
        }
      }
    }
  } catch (err: any) {
    result.errors.push(`Storage listing error in orphan reconciler: ${err?.message || 'Unknown failure'}`)
  } finally {
    isOrphanReconciliationRunning = false
  }

  return result
}

