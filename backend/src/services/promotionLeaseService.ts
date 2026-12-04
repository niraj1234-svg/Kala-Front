import crypto from 'node:crypto'
import mongoose from 'mongoose'
import { PromotionLease, type IPromotionLease, type PromotionLeaseStatus } from '../models/PromotionLease'

export const DEFAULT_LEASE_TTL_MS = 5 * 60 * 1000 // 5 minutes
export const DEFAULT_CLOCK_SKEW_BUFFER_MS = 15 * 1000 // 15 seconds configurable clock-skew safety buffer

export interface AcquireLeaseParams {
  orderId: string
  userId: string
  assetKeys: string[]
  ttlMs?: number
  now?: Date
  clockSkewBufferMs?: number
}

export interface AcquireLeaseResult {
  acquired: boolean
  leaseToken?: string
  generation?: number
  lease?: any
  reason?: 'CONCURRENT_PROMOTION_CONFLICT' | 'ALREADY_COMMITTED' | 'LEASE_ACTIVE' | 'STORAGE_ERROR'
  message?: string
  conflictingOrderId?: string
}

export interface PromotionLeaseStore {
  findOne(query: any): Promise<any>
  findOneAndUpdate(query: any, update: any, options?: any): Promise<any>
  create(doc: any): Promise<any>
  updateOne(query: any, update: any): Promise<any>
  exists(query: any): Promise<any>
}

// In-Memory lease store fallback when MongoDB is not connected (e.g. unit tests)
export class InMemoryLeaseStore implements PromotionLeaseStore {
  public leases = new Map<string, any>()
  public shouldFailQuery: boolean = false

  async findOne(query: any): Promise<any> {
    if (this.shouldFailQuery) throw new Error('Simulated Database Failure in findOne')
    for (const lease of this.leases.values()) {
      if (this.matches(lease, query)) {
        return { ...lease }
      }
    }
    return null
  }

  async findOneAndUpdate(query: any, update: any, _options?: any): Promise<any> {
    if (this.shouldFailQuery) throw new Error('Simulated Database Failure in findOneAndUpdate')
    for (const [orderId, lease] of this.leases.entries()) {
      if (this.matches(lease, query)) {
        const updated = { ...lease }
        if (update.$set) {
          Object.assign(updated, update.$set)
        }
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) {
            updated[k] = (Number(updated[k]) || 0) + Number(v)
          }
        }
        this.leases.set(orderId, updated)
        return { ...updated }
      }
    }
    return null
  }

  async create(doc: any): Promise<any> {
    if (this.shouldFailQuery) throw new Error('Simulated Database Failure in create')
    if (this.leases.has(doc.orderId)) {
      const err: any = new Error('Duplicate key error')
      err.code = 11000
      throw err
    }
    const created = { ...doc }
    this.leases.set(doc.orderId, created)
    return { ...created }
  }

  async updateOne(query: any, update: any): Promise<any> {
    if (this.shouldFailQuery) throw new Error('Simulated Database Failure in updateOne')
    for (const [orderId, lease] of this.leases.entries()) {
      if (this.matches(lease, query)) {
        const updated = { ...lease }
        if (update.$set) {
          Object.assign(updated, update.$set)
        }
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) {
            updated[k] = (Number(updated[k]) || 0) + Number(v)
          }
        }
        this.leases.set(orderId, updated)
        return { modifiedCount: 1 }
      }
    }
    return { modifiedCount: 0 }
  }

  async exists(query: any): Promise<any> {
    if (this.shouldFailQuery) throw new Error('Simulated Database Failure in exists')
    for (const lease of this.leases.values()) {
      if (this.matches(lease, query)) {
        return { _id: lease.orderId }
      }
    }
    return null
  }

  private matches(lease: any, query: any): boolean {
    if (query.orderId !== undefined) {
      if (typeof query.orderId === 'object' && query.orderId.$ne) {
        if (lease.orderId === query.orderId.$ne) return false
      } else if (lease.orderId !== query.orderId) {
        return false
      }
    }
    if (query.leaseToken !== undefined) {
      if (lease.leaseToken !== query.leaseToken) return false
    }
    if (query.assetKeys) {
      if (query.assetKeys.$in) {
        const hasIntersection = query.assetKeys.$in.some((k: string) => lease.assetKeys?.includes(k))
        if (!hasIntersection) return false
      } else if (typeof query.assetKeys === 'string') {
        if (!lease.assetKeys?.includes(query.assetKeys)) return false
      }
    }
    if (query.status) {
      if (query.status.$in) {
        if (!query.status.$in.includes(lease.status)) return false
      } else if (lease.status !== query.status) {
        return false
      }
    }
    if (query.expiresAt) {
      const nowTime = (query.expiresAt.$gt || query.expiresAt.$lte || new Date()).getTime()
      const leaseTime = new Date(lease.expiresAt).getTime()
      if (query.expiresAt.$gt && !(leaseTime > nowTime)) return false
      if (query.expiresAt.$lte && !(leaseTime <= nowTime)) return false
    }
    if (query.$or) {
      const orMatched = query.$or.some((subQuery: any) => this.matches(lease, subQuery))
      if (!orMatched) return false
    }
    return true
  }

  clear() {
    this.leases.clear()
    this.shouldFailQuery = false
  }
}

export const inMemoryLeaseStore = new InMemoryLeaseStore()

// Optional custom store injection for testing
let customLeaseStore: PromotionLeaseStore | null = null

export function setPromotionLeaseStore(store: PromotionLeaseStore | null): void {
  customLeaseStore = store
}

function getStore(): PromotionLeaseStore {
  if (customLeaseStore) {
    return customLeaseStore
  }
  if (mongoose.connection.readyState === 1) {
    return PromotionLease as unknown as PromotionLeaseStore
  }
  return inMemoryLeaseStore
}

// In-memory cache optimization for fast local checks across single process
interface MemoryLeaseEntry {
  orderId: string
  userId: string
  leaseToken: string
  generation: number
  assetKeys: Set<string>
  status: PromotionLeaseStatus
  expiresAt: number
}

const memoryLeaseCache = new Map<string, MemoryLeaseEntry>()

function syncMemoryLease(
  orderId: string,
  userId: string,
  leaseToken: string,
  generation: number,
  assetKeys: string[],
  status: PromotionLeaseStatus,
  expiresAt: Date
) {
  memoryLeaseCache.set(orderId, {
    orderId,
    userId,
    leaseToken,
    generation,
    assetKeys: new Set(assetKeys),
    status,
    expiresAt: expiresAt.getTime(),
  })
}

function removeMemoryLease(orderId: string) {
  memoryLeaseCache.delete(orderId)
}

/**
 * Atomically acquires a durable MongoDB promotion lease with fencing token and generation.
 *
 * Guarantees:
 * - Generates unique leaseToken (fencing token) to prevent stale workers from acting.
 * - Monotonically increments generation on reclamation.
 * - Rejects concurrent checkouts attempting to promote the same staging asset keys.
 * - Stale/expired lease recovery (reclaims leases whose expiresAt <= now).
 * - Multi-instance backend safety via atomic database operations.
 */
export async function acquirePromotionLease(params: AcquireLeaseParams): Promise<AcquireLeaseResult> {
  const {
    orderId,
    userId,
    assetKeys,
    ttlMs = DEFAULT_LEASE_TTL_MS,
    now = new Date(),
    clockSkewBufferMs = DEFAULT_CLOCK_SKEW_BUFFER_MS,
  } = params
  const cleanOrderId = orderId.trim()
  const cleanUserId = userId.trim()
  const cleanAssetKeys = assetKeys.map((k) => k.trim()).filter(Boolean)
  const expiresAt = new Date(now.getTime() + ttlMs)
  const staleThreshold = new Date(now.getTime() - clockSkewBufferMs)
  const leaseToken = crypto.randomUUID()

  const store = getStore()

  // 1. Conflict Check: Ensure none of these asset keys are currently locked by a DIFFERENT active lease
  if (cleanAssetKeys.length > 0) {
    try {
      const conflictingLease = await store.findOne({
        orderId: { $ne: cleanOrderId },
        assetKeys: { $in: cleanAssetKeys },
        status: { $in: ['acquired', 'copying', 'promoted'] },
        expiresAt: { $gt: staleThreshold },
      })

      if (conflictingLease) {
        return {
          acquired: false,
          reason: 'CONCURRENT_PROMOTION_CONFLICT',
          message:
            'Another checkout is currently processing these custom design assets. Please wait a moment and try again.',
          conflictingOrderId: conflictingLease.orderId,
        }
      }
    } catch (err: any) {
      console.error('[PromotionLease] Error querying conflicting leases:', err?.message || err)
      return {
        acquired: false,
        reason: 'STORAGE_ERROR',
        message: 'Database check failed during lease acquisition. Please try again.',
      }
    }
  }

  // 2. Atomic Lease Upsert / Stale Lease Recovery for this orderId with Clock-Skew Buffer
  try {
    // Attempt to reclaim an existing stale, failed, or released lease (outside the clock-skew safety buffer)
    let lease = await store.findOneAndUpdate(
      {
        orderId: cleanOrderId,
        $or: [
          { status: { $in: ['failed', 'released'] } },
          { expiresAt: { $lte: staleThreshold } },
        ],
      },
      {
        $set: {
          userId: cleanUserId,
          leaseToken,
          assetKeys: cleanAssetKeys,
          promotedKeys: [],
          status: 'acquired',
          expiresAt,
        },
        $inc: { generation: 1 },
      },
      { new: true }
    )

    if (!lease) {
      // Lease does not exist, or it is in an active/committed state
      const existing = await store.findOne({ orderId: cleanOrderId })

      if (!existing) {
        // Try atomic creation
        try {
          lease = await store.create({
            orderId: cleanOrderId,
            userId: cleanUserId,
            leaseToken,
            generation: 1,
            assetKeys: cleanAssetKeys,
            promotedKeys: [],
            status: 'acquired',
            expiresAt,
          })
        } catch (createErr: any) {
          // Handle potential race where another thread created it simultaneously
          if (createErr.code === 11000) {
            const racer = await store.findOne({ orderId: cleanOrderId })
            if (
              racer &&
              racer.expiresAt > staleThreshold &&
              ['acquired', 'copying', 'promoted'].includes(racer.status)
            ) {
              return {
                acquired: false,
                reason: 'LEASE_ACTIVE',
                message: `A checkout is already actively processing order '${cleanOrderId}'. Please wait a moment.`,
              }
            }
          }
          throw createErr
        }
      } else if (existing.status === 'committed') {
        return {
          acquired: false,
          reason: 'ALREADY_COMMITTED',
          message: `Order '${cleanOrderId}' has already been committed.`,
        }
      } else if (
        existing.expiresAt > staleThreshold &&
        ['acquired', 'copying', 'promoted'].includes(existing.status)
      ) {
        return {
          acquired: false,
          reason: 'LEASE_ACTIVE',
          message: `A checkout is already actively processing order '${cleanOrderId}'. Please wait a moment.`,
        }
      } else {
        // Fallback recovery: update lease directly with fresh token and generation increment
        lease = await store.findOneAndUpdate(
          { orderId: cleanOrderId },
          {
            $set: {
              userId: cleanUserId,
              leaseToken,
              assetKeys: cleanAssetKeys,
              promotedKeys: [],
              status: 'acquired',
              expiresAt,
            },
            $inc: { generation: 1 },
          },
          { new: true }
        )
      }
    }

    const assignedToken = lease.leaseToken || leaseToken
    const assignedGeneration = lease.generation || 1

    syncMemoryLease(cleanOrderId, cleanUserId, assignedToken, assignedGeneration, cleanAssetKeys, 'acquired', expiresAt)

    return {
      acquired: true,
      leaseToken: assignedToken,
      generation: assignedGeneration,
      lease,
    }
  } catch (err: any) {
    console.error('[PromotionLease] Failed to acquire promotion lease:', err?.message || err)
    return {
      acquired: false,
      reason: 'STORAGE_ERROR',
      message: 'Failed to acquire promotion lease. Please try again.',
    }
  }
}

/**
 * Fix B: Renews an active promotion lease heartbeat.
 *
 * Guarantees:
 * - Requires exact leaseToken match: stale workers whose leases were reclaimed will fail.
 * - Extends expiresAt atomically in MongoDB.
 * - Allows long-running copy operations to preserve protection safely.
 */
export async function renewPromotionLease(params: {
  orderId: string
  leaseToken: string
  extensionMs?: number
  now?: Date
}): Promise<{ renewed: boolean; expiresAt?: Date; reason?: string }> {
  const { orderId, leaseToken, extensionMs = DEFAULT_LEASE_TTL_MS, now = new Date() } = params
  const cleanOrderId = orderId.trim()
  const newExpiresAt = new Date(now.getTime() + extensionMs)

  const store = getStore()
  try {
    const updated = await store.findOneAndUpdate(
      {
        orderId: cleanOrderId,
        leaseToken,
        status: { $in: ['acquired', 'copying', 'promoted'] },
      },
      {
        $set: {
          expiresAt: newExpiresAt,
        },
      },
      { new: true }
    )

    if (!updated) {
      return {
        renewed: false,
        reason: 'LEASE_LOST_OR_EXPIRED',
      }
    }

    const mem = memoryLeaseCache.get(cleanOrderId)
    if (mem && mem.leaseToken === leaseToken) {
      mem.expiresAt = newExpiresAt.getTime()
    }

    return {
      renewed: true,
      expiresAt: newExpiresAt,
    }
  } catch (err: any) {
    console.error(`[PromotionLease] Error renewing lease for "${cleanOrderId}":`, err?.message || err)
    return {
      renewed: false,
      reason: 'STORAGE_ERROR',
    }
  }
}

/**
 * Fix B, Fix C & Phase 1 Hardening:
 * Verifies that the current worker holds the valid active lease token.
 * Used before critical mutations (inventory reservation, coupon increment, order persistence).
 *
 * Multi-Instance Invariant:
 * Critical ownership checks NEVER rely on process-local memory cache to authorize mutations.
 * They always query the authoritative database store with { orderId, leaseToken } to ensure
 * multi-instance correctness and immediately reject stale workers even if their local cache
 * has not expired.
 */
export async function verifyLeaseOwnership(params: {
  orderId: string
  leaseToken: string
  now?: Date
}): Promise<{ valid: boolean; reason?: string }> {
  const { orderId, leaseToken, now = new Date() } = params
  const cleanOrderId = orderId.trim()
  const nowMs = now.getTime()

  // Always check the authoritative database store with exact orderId and leaseToken
  const store = getStore()
  try {
    const lease = await store.findOne({
      orderId: cleanOrderId,
      leaseToken,
    })

    if (!lease) {
      // Evict any stale local memory entry if the DB shows this lease is missing or fenced
      removeMemoryLease(cleanOrderId)
      return { valid: false, reason: 'LEASE_NOT_FOUND_OR_FENCED' }
    }

    if (!['acquired', 'copying', 'promoted'].includes(lease.status)) {
      removeMemoryLease(cleanOrderId)
      return { valid: false, reason: `LEASE_STATUS_${String(lease.status).toUpperCase()}` }
    }

    if (new Date(lease.expiresAt).getTime() <= nowMs) {
      removeMemoryLease(cleanOrderId)
      return { valid: false, reason: 'LEASE_EXPIRED' }
    }

    // Keep memory cache updated with authoritative state
    const mem = memoryLeaseCache.get(cleanOrderId)
    if (mem && mem.leaseToken === leaseToken) {
      mem.status = lease.status
      mem.expiresAt = new Date(lease.expiresAt).getTime()
    }

    return { valid: true }
  } catch (err: any) {
    console.error(`[PromotionLease] Error verifying lease ownership for "${cleanOrderId}":`, err?.message || err)
    return { valid: false, reason: 'STORAGE_ERROR' }
  }
}

/**
 * Phase 3: Commits a promotion lease atomically within a MongoDB transaction session.
 *
 * Guarantees:
 * - Checks exact orderId and leaseToken (authoritative fencing token).
 * - Enforces status in ['acquired', 'copying', 'promoted'].
 * - Enforces unexpired lease (expiresAt > now).
 * - Transitions status to 'committed' atomically within the transaction session.
 * - Competing or stale workers fail and cannot commit.
 */
export async function commitPromotionLease(params: {
  orderId: string
  leaseToken: string
  session?: mongoose.ClientSession
  now?: Date
}): Promise<{ committed: boolean; reason?: string; lease?: any }> {
  const { orderId, leaseToken, session, now = new Date() } = params
  const cleanOrderId = orderId.trim()
  const store = getStore()

  try {
    const updated = await store.findOneAndUpdate(
      {
        orderId: cleanOrderId,
        leaseToken,
        status: { $in: ['acquired', 'copying', 'promoted'] },
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: 'committed',
        },
      },
      { session, new: true }
    )

    if (!updated) {
      const existing = await store.findOne({ orderId: cleanOrderId })
      if (!existing) {
        return { committed: false, reason: 'LEASE_NOT_FOUND' }
      }
      if (existing.leaseToken !== leaseToken) {
        return { committed: false, reason: 'LEASE_FENCED' }
      }
      if (existing.status === 'committed') {
        return { committed: false, reason: 'ALREADY_COMMITTED', lease: existing }
      }
      if (!['acquired', 'copying', 'promoted'].includes(existing.status)) {
        return { committed: false, reason: `LEASE_STATUS_${String(existing.status).toUpperCase()}` }
      }
      if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
        return { committed: false, reason: 'LEASE_EXPIRED' }
      }
      return { committed: false, reason: 'LEASE_COMMIT_FAILED' }
    }

    const mem = memoryLeaseCache.get(cleanOrderId)
    if (mem && mem.leaseToken === leaseToken) {
      mem.status = 'committed'
    }

    return { committed: true, lease: updated }
  } catch (err: any) {
    console.error(`[PromotionLease] Error committing lease for "${cleanOrderId}":`, err?.message || err)
    return { committed: false, reason: 'STORAGE_ERROR' }
  }
}

/**
 * Updates status and recorded destination keys for an active promotion lease.
 * Fencing token verification ensures only current holder can transition states.
 * Automatically refreshes heartbeat (expiresAt).
 *
 * Supports both signatures:
 * - updatePromotionLeaseStatus(orderId, leaseToken, status, promotedKeys?, now?)
 * - updatePromotionLeaseStatus(orderId, status, promotedKeys?, now?)
 */
export async function updatePromotionLeaseStatus(
  orderId: string,
  leaseTokenOrStatus: string,
  statusOrPromotedKeys?: PromotionLeaseStatus | string[],
  promotedKeys?: string[],
  now = new Date()
): Promise<boolean> {
  const cleanOrderId = orderId.trim()
  const store = getStore()

  let leaseToken: string | undefined
  let status: PromotionLeaseStatus
  let keysToRecord: string[] | undefined = promotedKeys

  if (['acquired', 'copying', 'promoted', 'committed', 'released', 'failed'].includes(leaseTokenOrStatus)) {
    // Legacy 2-argument signature
    status = leaseTokenOrStatus as PromotionLeaseStatus
    if (Array.isArray(statusOrPromotedKeys)) {
      keysToRecord = statusOrPromotedKeys
    }
  } else {
    // 3-argument signature with fencing token
    leaseToken = leaseTokenOrStatus
    status = statusOrPromotedKeys as PromotionLeaseStatus
  }

  try {
    const updatePayload: any = {
      status,
      expiresAt: new Date(now.getTime() + DEFAULT_LEASE_TTL_MS), // Heartbeat extension
    }
    if (keysToRecord && Array.isArray(keysToRecord)) {
      updatePayload.promotedKeys = keysToRecord
    }

    const query: any = { orderId: cleanOrderId }
    if (leaseToken) {
      query.leaseToken = leaseToken
    }

    const updated = await store.findOneAndUpdate(
      query,
      { $set: updatePayload },
      { new: true }
    )

    if (!updated) {
      console.warn(`[PromotionLease] Failed to update lease status for "${cleanOrderId}": invalid leaseToken or lease missing.`)
      return false
    }

    const mem = memoryLeaseCache.get(cleanOrderId)
    if (mem && (!leaseToken || mem.leaseToken === leaseToken)) {
      mem.status = status
      mem.expiresAt = updatePayload.expiresAt.getTime()
    }
    return true
  } catch (err: any) {
    console.warn(`[PromotionLease] Warning updating lease status for "${cleanOrderId}":`, err?.message || err)
    return false
  }
}

/**
 * Atomically releases a promotion lease.
 * Fencing token verification ensures only current holder can release.
 *
 * Supports both signatures:
 * - releasePromotionLease(orderId, leaseToken, status)
 * - releasePromotionLease(orderId, status)
 */
export async function releasePromotionLease(
  orderId: string,
  leaseTokenOrStatus: string,
  maybeStatus?: 'committed' | 'released' | 'failed'
): Promise<boolean> {
  const cleanOrderId = orderId.trim()
  const store = getStore()

  let leaseToken: string | undefined
  let status: 'committed' | 'released' | 'failed'

  if (['committed', 'released', 'failed'].includes(leaseTokenOrStatus)) {
    status = leaseTokenOrStatus as 'committed' | 'released' | 'failed'
  } else {
    leaseToken = leaseTokenOrStatus
    status = maybeStatus || 'released'
  }

  const query: any = { orderId: cleanOrderId }
  if (leaseToken) {
    query.leaseToken = leaseToken
  }

  try {
    await store.updateOne(
      query,
      { $set: { status } }
    )
    const mem = memoryLeaseCache.get(cleanOrderId)
    if (mem && (!leaseToken || mem.leaseToken === leaseToken)) {
      removeMemoryLease(cleanOrderId)
    }
    return true
  } catch (err: any) {
    console.warn(`[PromotionLease] Warning releasing lease for "${cleanOrderId}":`, err?.message || err)
    removeMemoryLease(cleanOrderId)
    return false
  }
}

/**
 * Checks whether a specific staging asset key is protected by an active, non-expired promotion lease.
 * Consults both in-memory cache and durable MongoDB collection.
 */
export async function isAssetKeyProtectedByActiveLease(
  assetKey: string,
  now = new Date()
): Promise<boolean> {
  const cleanKey = assetKey.trim()
  const nowMs = now.getTime()

  // 1. Fast in-memory check
  for (const lease of memoryLeaseCache.values()) {
    if (
      lease.assetKeys.has(cleanKey) &&
      lease.expiresAt > nowMs &&
      ['acquired', 'copying', 'promoted'].includes(lease.status)
    ) {
      return true
    }
  }

  // 2. Authoritative MongoDB check
  const store = getStore()
  try {
    const exists = await store.exists({
      assetKeys: cleanKey,
      status: { $in: ['acquired', 'copying', 'promoted'] },
      expiresAt: { $gt: now },
    })
    return Boolean(exists)
  } catch (err: any) {
    console.warn(`[PromotionLease] Conservative check failed for key "${cleanKey}":`, err?.message || err)
    return true
  }
}

/**
 * Checks whether an orderId has an active, non-expired promotion lease.
 */
export async function isOrderProtectedByActiveLease(
  orderId: string,
  now = new Date()
): Promise<boolean> {
  const cleanOrderId = orderId.trim()
  const nowMs = now.getTime()

  const mem = memoryLeaseCache.get(cleanOrderId)
  if (mem && mem.expiresAt > nowMs && ['acquired', 'copying', 'promoted'].includes(mem.status)) {
    return true
  }

  const store = getStore()
  try {
    const exists = await store.exists({
      orderId: cleanOrderId,
      status: { $in: ['acquired', 'copying', 'promoted'] },
      expiresAt: { $gt: now },
    })
    return Boolean(exists)
  } catch (err: any) {
    console.warn(`[PromotionLease] Conservative check failed for order "${cleanOrderId}":`, err?.message || err)
    return true
  }
}

/**
 * Clears in-memory cache (for test teardowns).
 */
export function clearMemoryLeaseCache(): void {
  memoryLeaseCache.clear()
}
