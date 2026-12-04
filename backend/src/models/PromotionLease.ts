import mongoose, { Document, Schema } from 'mongoose'

export type PromotionLeaseStatus =
  | 'acquired'
  | 'copying'
  | 'promoted'
  | 'committed'
  | 'released'
  | 'failed'

export interface IPromotionLease extends Document {
  orderId: string
  userId: string
  leaseToken: string          // Unique fencing token generated on acquisition/reclamation
  generation: number          // Monotonically incremented generation counter
  assetKeys: string[]
  promotedKeys: string[]
  status: PromotionLeaseStatus
  expiresAt: Date
  createdAt: Date
  updatedAt: Date
}

const PromotionLeaseSchema = new Schema<IPromotionLease>(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    userId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    leaseToken: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    generation: {
      type: Number,
      required: true,
      default: 1,
    },
    assetKeys: {
      type: [String],
      required: true,
      default: [],
      index: true,
    },
    promotedKeys: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['acquired', 'copying', 'promoted', 'committed', 'released', 'failed'],
      default: 'acquired',
      index: true,
    },
    /**
     * CRITICAL SCHEMA DOCUMENTATION (Fix D):
     * `expiresAt` is an application-managed lease expiry timestamp used for
     * detecting and recovering stale/crashed workers.
     *
     * It is strictly NOT a MongoDB TTL deletion field.
     * DO NOT add `expireAfterSeconds` or create a MongoDB TTL collection index on this field.
     * Adding a TTL index would cause MongoDB's background thread to automatically purge
     * committed leases, destroying active order references and audit trails after 5 minutes.
     */
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
)

PromotionLeaseSchema.index({ assetKeys: 1, status: 1, expiresAt: 1 })
PromotionLeaseSchema.index({ orderId: 1, status: 1, expiresAt: 1 })
PromotionLeaseSchema.index({ orderId: 1, leaseToken: 1 })

export const PromotionLease =
  mongoose.models.PromotionLease || mongoose.model<IPromotionLease>('PromotionLease', PromotionLeaseSchema)

export default PromotionLease

