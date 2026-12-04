import mongoose, { Document, Schema } from 'mongoose'

export type LayerType = 'image' | 'text' | 'graphic'
export type ViewPosition =
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'left_pocket'
  | 'right_pocket'
  | 'left_sleeve'
  | 'right_sleeve'

export interface IBaseDesignLayer {
  id: string
  type: LayerType
  name: string
  x: number
  y: number
  scale: number
  rotation: number
  visible: boolean
  locked?: boolean
}

export interface IImageDesignLayer extends IBaseDesignLayer {
  type: 'image'
  fileName: string
  thumbnailUrl?: string
  dimensions?: { width: number; height: number }
  assetId?: string
  assetKey?: string           // Permanent key once promoted: orders/{orderId}/{assetId}.ext
  stagingAssetKey?: string    // Preserved staging reference for audit trail: staging/{userId}/{assetId}.ext
  uploadStatus?: 'pending' | 'uploaded' | 'failed'
}

export interface ITextDesignLayer extends IBaseDesignLayer {
  type: 'text'
  text: string
  fontFamily: string
  fontSize: number
  color: string
  fontWeight: 'normal' | 'bold'
}

export interface IGraphicDesignLayer extends IBaseDesignLayer {
  type: 'graphic'
  fileName?: string
  thumbnailUrl?: string
  dataUrl?: string
  svg?: string
  dimensions?: { width: number; height: number }
  assetId?: string
  assetKey?: string
  stagingAssetKey?: string
  uploadStatus?: 'pending' | 'uploaded' | 'failed'
}

export type IDesignLayer = IImageDesignLayer | ITextDesignLayer | IGraphicDesignLayer

export interface IDesignLayersByView {
  front?: IDesignLayer[]
  back?: IDesignLayer[]
  left?: IDesignLayer[]
  right?: IDesignLayer[]
  left_pocket?: IDesignLayer[]
  right_pocket?: IDesignLayer[]
  left_sleeve?: IDesignLayer[]
  right_sleeve?: IDesignLayer[]
}

export interface IStoredPreviewAsset {
  view: ViewPosition
  assetId?: string
  assetKey?: string           // Permanent key once promoted: orders/{orderId}/{assetId}.ext
  stagingAssetKey?: string    // Preserved staging reference: staging/{userId}/{assetId}.ext
  thumbnailUrl?: string
  uploadStatus: 'pending' | 'uploaded' | 'failed'
  updatedAt?: number
}

export interface IStoredPreviewsByView {
  front?: IStoredPreviewAsset
  back?: IStoredPreviewAsset
  left?: IStoredPreviewAsset
  right?: IStoredPreviewAsset
  left_pocket?: IStoredPreviewAsset
  right_pocket?: IStoredPreviewAsset
  left_sleeve?: IStoredPreviewAsset
  right_sleeve?: IStoredPreviewAsset
}

export interface ICustomArtworkCoordinates {
  x?: number
  y?: number
  width?: number
  height?: number
  rotation?: number
  scale?: number
}

export interface ICustomDesignDetails {
  schemaVersion?: number
  designId?: string
  layers?: IDesignLayersByView
  previewAssets?: IStoredPreviewsByView
  productionReady?: boolean
  frontText?: string
  backText?: string
  frontPosition?: { x?: number; y?: number }
  backPosition?: { x?: number; y?: number }
  frontFontSize?: number
  backFontSize?: number
  frontRotation?: number
  backRotation?: number
  customText?: {
    front?: { text: string; x: number; y: number; fontSize: number; rotation?: number }
    back?: { text: string; x: number; y: number; fontSize: number; rotation?: number }
  }
  price?: number
  apparelType?: string
  color?: string
  position?: 'front' | 'back' | 'left' | 'right' | string
  artworkUrl?: string
  previewUrl?: string
  frontPreviewUrl?: string
  backPreviewUrl?: string
  frontArtworkUrl?: string
  backArtworkUrl?: string
  requirementDetails?: string
  artwork?: ICustomArtworkCoordinates
  frontArtwork?: {
    x?: number
    y?: number
    scale?: number
    fileName?: string
  }
  backArtwork?: {
    x?: number
    y?: number
    scale?: number
    fileName?: string
  }
}

export interface IOrderItem {
  productId: string
  vendorId?: string
  shopId?: string
  name: string
  image: string
  size: string
  color?: string
  quantity: number
  price: number
  weightKg?: number
  customization?: ICustomDesignDetails
}

export interface ICustomer {
  firstName: string
  lastName: string
  email: string
  phone: string
}

export interface IShippingAddress {
  address: string
  city: string
  state: string
  pincode: string
  landmark?: string
}

export interface IOrderCoupon {
  code: string
  discountType: 'percentage' | 'fixed'
  discountValue: number
  discountAmount: number
}

export interface IPricing {
  subtotal: number
  discount?: number
  shipping: number
  total: number
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'

export type OrderApprovalStatus = 'pending_review' | 'approved' | 'rejected' | 'on_hold'

export interface IOrderApprovalHistory {
  status: OrderApprovalStatus
  changedAt: Date
  changedBy: string
  reason?: string
  notes?: string
}

export interface IOrderApprovalAudit {
  status: OrderApprovalStatus
  reviewedBy?: string
  reviewedAt?: Date
  rejectionReason?: string
  holdReason?: string
  notes?: string
}

export type QikinkSubmissionStatus = 'pending' | 'processing' | 'submitted' | 'failed' | 'uncertain'

export interface IQikinkReconciliationEvidence {
  verified: boolean
  verificationMethod: 'merchant_portal_audit' | 'provider_support_confirmation' | 'api_query' | 'manual_audit'
  evidenceReference?: string
  confirmedNotCreated: boolean
  verificationNotes: string
  verifiedAt: Date
  verifiedBy: string
}

export interface IQikinkDualApprovalAudit {
  firstApprover: {
    email: string
    reviewedAt: Date
  }
  secondApprover: {
    email: string
    authorizedAt: Date
  }
}

export interface IQikinkOrderRecord {
  submissionStatus: QikinkSubmissionStatus
  environment: 'sandbox' | 'live'
  orderNumber: string
  internalOrderId?: string
  qikinkOrderId?: string | number
  submittedAt?: Date
  submittedBy?: string
  requestPayload?: any
  responsePayload?: any
  errorMessage?: string
  uncertainAt?: Date
  reconciledAt?: Date
  reconciledBy?: string
  reconciliationNotes?: string
  reconciliationEvidence?: IQikinkReconciliationEvidence
  retryAuthorized?: boolean
  dualApproval?: IQikinkDualApprovalAudit
  lastSyncAt?: Date
  lastSyncStatus?: 'success' | 'failed' | 'not_found'
  lastSyncError?: string
  rawProviderStatus?: string
  providerFulfillmentStatus?: string
  carrier?: string
  trackingNumber?: string
  trackingUrl?: string
  shippedAt?: Date
  deliveredAt?: Date
  updatedAt?: Date
}

export interface IQikinkFulfillmentRecords {
  sandbox?: IQikinkOrderRecord
  live?: IQikinkOrderRecord
}

export interface IOrderTestDesignation {
  isTestOrder: boolean
  designatedBy: string
  designatedAt: Date
  reason?: string
}

export interface ITracking {
  trackingNumber?: string
  carrier?: string
  updatedAt?: Date
}

export interface IOrderStatusHistory {
  status: OrderStatus
  changedAt: Date
  note?: string
  changedBy?: string
}

export interface IOrderPayment {
  method?: string
  razorpayOrderId?: string
  razorpayPaymentId?: string
  razorpaySignature?: string
  status?: 'pending' | 'paid' | 'failed'
  paidAt?: Date
}

export interface IOrderBundle {
  type: string
  name: string
  price: number
  slotCount: number
}

export type ShiprocketShipmentStatus =
  | 'pending'
  | 'created'
  | 'awb_assigned'
  | 'label_generated'
  | 'pickup_scheduled'
  | 'pickup_completed'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'rto_initiated'
  | 'rto_delivered'
  | 'cancelled'
  | 'failed'

export interface IShiprocketTrackingScan {
  date: string
  status: string
  activity: string
  location: string
  srStatus?: string
}

export interface IShiprocketOrderRecord {
  orderId?: number | string
  shipmentId?: number | string
  status: ShiprocketShipmentStatus
  statusCode?: number
  channelOrderId?: string
  courierId?: number
  courierName?: string
  awbCode?: string
  awbAssignedAt?: Date
  labelUrl?: string
  labelGeneratedAt?: Date
  invoiceUrl?: string
  invoiceGeneratedAt?: Date
  pickupTokenNumber?: string
  pickupScheduledDate?: string
  pickupStatus?: string
  pickupGeneratedAt?: Date
  routingError?: string
  lastError?: string
  retryCount?: number
  lastAttemptAt?: Date
  dimensions?: {
    length: number
    breadth: number
    height: number
  }
  weightKg?: number
  pickupLocation?: string
  trackingUrl?: string
  currentTrackingStatus?: string
  trackingScans?: IShiprocketTrackingScan[]
  lastTrackingSyncAt?: Date
  createdAt?: Date
  updatedAt?: Date
}

export interface IOrder extends Document {
  orderId: string
  userId?: string
  customerName?: string
  customer: ICustomer
  contactVerified?: boolean
  verifiedContactType?: 'phone' | 'email'
  verifiedContactTarget?: string
  shippingAddress: IShippingAddress
  items: IOrderItem[]
  pricing: IPricing
  bundle?: IOrderBundle
  coupon?: IOrderCoupon
  payment?: IOrderPayment
  status: OrderStatus
  approvalStatus?: OrderApprovalStatus
  approvalAudit?: IOrderApprovalAudit
  approvalHistory?: IOrderApprovalHistory[]
  isTestOrder?: boolean
  testDesignation?: IOrderTestDesignation
  qikinkOrder?: IQikinkOrderRecord
  qikinkFulfillment?: IQikinkFulfillmentRecords
  shiprocketOrder?: IShiprocketOrderRecord
  tracking?: ITracking
  statusHistory?: IOrderStatusHistory[]
  createdAt: Date
  updatedAt: Date
}

const DesignLayerSchema = new Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: ['image', 'text', 'graphic'], required: true },
    name: { type: String, default: '' },
    x: { type: Number, default: 50 },
    y: { type: Number, default: 50 },
    scale: { type: Number, default: 1 },
    rotation: { type: Number, default: 0 },
    visible: { type: Boolean, default: true },
    locked: { type: Boolean, default: false },
    fileName: { type: String },
    thumbnailUrl: { type: String },
    dataUrl: { type: String },
    svg: { type: String },
    dimensions: {
      width: { type: Number },
      height: { type: Number },
    },
    assetId: { type: String },
    assetKey: { type: String },
    stagingAssetKey: { type: String },
    uploadStatus: { type: String, enum: ['pending', 'uploaded', 'failed'] },
    text: { type: String },
    fontFamily: { type: String },
    fontSize: { type: Number },
    color: { type: String },
    fontWeight: { type: String },
  },
  { _id: false }
)

const StoredPreviewAssetSchema = new Schema(
  {
    view: {
      type: String,
      enum: ['front', 'back', 'left', 'right', 'left_pocket', 'right_pocket', 'left_sleeve', 'right_sleeve'],
      required: true,
    },
    assetId: { type: String },
    assetKey: { type: String },
    stagingAssetKey: { type: String },
    thumbnailUrl: { type: String },
    uploadStatus: { type: String, enum: ['pending', 'uploaded', 'failed'] },
    updatedAt: { type: Number },
  },
  { _id: false }
)

const OrderItemSchema = new Schema<IOrderItem>(
  {
    productId: {
      type: String,
      required: true,
      trim: true,
    },
    vendorId: {
      type: String,
      trim: true,
      index: true,
    },
    shopId: {
      type: String,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    image: {
      type: String,
      default: '',
    },
    size: {
      type: String,
      required: true,
      trim: true,
    },
    color: {
      type: String,
      trim: true,
      default: '',
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    weightKg: {
      type: Number,
      min: 0,
    },
    customization: {
      type: {
        schemaVersion: { type: Number, default: 1 },
        designId: { type: String, trim: true },
        productionReady: { type: Boolean, default: false },
        layers: {
          front: { type: [DesignLayerSchema], default: undefined },
          back: { type: [DesignLayerSchema], default: undefined },
          left: { type: [DesignLayerSchema], default: undefined },
          right: { type: [DesignLayerSchema], default: undefined },
          left_pocket: { type: [DesignLayerSchema], default: undefined },
          right_pocket: { type: [DesignLayerSchema], default: undefined },
          left_sleeve: { type: [DesignLayerSchema], default: undefined },
          right_sleeve: { type: [DesignLayerSchema], default: undefined },
        },
        previewAssets: {
          front: { type: StoredPreviewAssetSchema, default: undefined },
          back: { type: StoredPreviewAssetSchema, default: undefined },
          left: { type: StoredPreviewAssetSchema, default: undefined },
          right: { type: StoredPreviewAssetSchema, default: undefined },
          left_pocket: { type: StoredPreviewAssetSchema, default: undefined },
          right_pocket: { type: StoredPreviewAssetSchema, default: undefined },
          left_sleeve: { type: StoredPreviewAssetSchema, default: undefined },
          right_sleeve: { type: StoredPreviewAssetSchema, default: undefined },
        },
        frontText: { type: String, trim: true, maxlength: 100 },
        backText: { type: String, trim: true, maxlength: 100 },
        frontPosition: {
          x: { type: Number },
          y: { type: Number },
        },
        backPosition: {
          x: { type: Number },
          y: { type: Number },
        },
        frontFontSize: { type: Number, default: 32 },
        backFontSize: { type: Number, default: 32 },
        frontRotation: { type: Number, default: 0 },
        backRotation: { type: Number, default: 0 },
        customText: {
          front: {
            text: { type: String },
            x: { type: Number },
            y: { type: Number },
            fontSize: { type: Number },
            rotation: { type: Number },
          },
          back: {
            text: { type: String },
            x: { type: Number },
            y: { type: Number },
            fontSize: { type: Number },
            rotation: { type: Number },
          },
        },
        price: { type: Number, default: 0 },
        apparelType: { type: String, trim: true },
        color: { type: String, trim: true },
        position: { type: String, trim: true },
        artworkUrl: { type: String },
        previewUrl: { type: String },
        frontPreviewUrl: { type: String },
        backPreviewUrl: { type: String },
        frontArtworkUrl: { type: String },
        backArtworkUrl: { type: String },
        requirementDetails: { type: String, trim: true },
        artwork: {
          x: { type: Number },
          y: { type: Number },
          width: { type: Number },
          height: { type: Number },
          rotation: { type: Number },
          scale: { type: Number },
        },
        frontArtwork: {
          x: { type: Number },
          y: { type: Number },
          scale: { type: Number },
          fileName: { type: String },
        },
        backArtwork: {
          x: { type: Number },
          y: { type: Number },
          scale: { type: Number },
          fileName: { type: String },
        },
      },
      required: false,
      _id: false,
    },
  },
  { _id: false }
)

const CustomerSchema = new Schema<ICustomer>(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
)

const ShippingAddressSchema = new Schema<IShippingAddress>(
  {
    address: {
      type: String,
      required: true,
      trim: true,
    },
    city: {
      type: String,
      required: true,
      trim: true,
    },
    state: {
      type: String,
      required: true,
      trim: true,
    },
    pincode: {
      type: String,
      required: true,
      trim: true,
    },
    landmark: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
)

const PricingSchema = new Schema<IPricing>(
  {
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    shipping: {
      type: Number,
      required: true,
      min: 0,
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
)

const BundleSchema = new Schema(
  {
    type: { type: String, trim: true },
    name: { type: String, trim: true },
    price: { type: Number, min: 0 },
    slotCount: { type: Number, min: 1 },
  },
  { _id: false }
)

const QikinkOrderRecordSchema = new Schema(
  {
    submissionStatus: {
      type: String,
      enum: ['pending', 'processing', 'submitted', 'failed', 'uncertain'],
      default: 'pending',
    },
    environment: {
      type: String,
      enum: ['sandbox', 'live'],
      default: 'sandbox',
    },
    orderNumber: { type: String, trim: true },
    internalOrderId: { type: String, trim: true },
    qikinkOrderId: { type: Schema.Types.Mixed },
    submittedAt: { type: Date },
    submittedBy: { type: String, trim: true },
    requestPayload: { type: Schema.Types.Mixed },
    responsePayload: { type: Schema.Types.Mixed },
    errorMessage: { type: String, trim: true },
    uncertainAt: { type: Date },
    reconciledAt: { type: Date },
    reconciledBy: { type: String, trim: true },
    reconciliationNotes: { type: String, trim: true },
    reconciliationEvidence: {
      type: {
        verified: { type: Boolean, default: false },
        verificationMethod: {
          type: String,
          enum: ['merchant_portal_audit', 'provider_support_confirmation', 'api_query', 'manual_audit'],
        },
        evidenceReference: { type: String, trim: true },
        confirmedNotCreated: { type: Boolean, default: false },
        verificationNotes: { type: String, trim: true },
        verifiedAt: { type: Date },
        verifiedBy: { type: String, trim: true },
      },
      required: false,
      _id: false,
    },
    retryAuthorized: { type: Boolean, default: false },
    dualApproval: {
      type: {
        firstApprover: {
          email: { type: String, trim: true },
          reviewedAt: { type: Date },
        },
        secondApprover: {
          email: { type: String, trim: true },
          authorizedAt: { type: Date },
        },
      },
      required: false,
      _id: false,
    },
    lastSyncAt: { type: Date },
    lastSyncStatus: { type: String, enum: ['success', 'failed', 'not_found'], required: false },
    lastSyncError: { type: String, trim: true },
    rawProviderStatus: { type: String, trim: true },
    providerFulfillmentStatus: { type: String, trim: true },
    carrier: { type: String, trim: true },
    trackingNumber: { type: String, trim: true },
    trackingUrl: { type: String, trim: true },
    shippedAt: { type: Date },
    deliveredAt: { type: Date },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
)

const ShiprocketOrderRecordSchema = new Schema(
  {
    orderId: { type: Schema.Types.Mixed },
    shipmentId: { type: Schema.Types.Mixed },
    status: {
      type: String,
      enum: [
        'pending',
        'created',
        'awb_assigned',
        'label_generated',
        'pickup_scheduled',
        'pickup_completed',
        'in_transit',
        'out_for_delivery',
        'delivered',
        'rto_initiated',
        'rto_delivered',
        'cancelled',
        'failed',
      ],
      default: 'pending',
    },
    statusCode: { type: Number },
    channelOrderId: { type: String, trim: true },
    courierId: { type: Number },
    courierName: { type: String, trim: true },
    awbCode: { type: String, trim: true },
    awbAssignedAt: { type: Date },
    labelUrl: { type: String, trim: true },
    labelGeneratedAt: { type: Date },
    invoiceUrl: { type: String, trim: true },
    invoiceGeneratedAt: { type: Date },
    pickupTokenNumber: { type: String, trim: true },
    pickupScheduledDate: { type: String, trim: true },
    pickupStatus: { type: String, trim: true },
    pickupGeneratedAt: { type: Date },
    routingError: { type: String, trim: true },
    lastError: { type: String, trim: true },
    retryCount: { type: Number, default: 0 },
    lastAttemptAt: { type: Date },
    dimensions: {
      type: {
        length: { type: Number },
        breadth: { type: Number },
        height: { type: Number },
      },
      required: false,
      _id: false,
    },
    weightKg: { type: Number },
    pickupLocation: { type: String, trim: true },
    trackingUrl: { type: String, trim: true },
    currentTrackingStatus: { type: String, trim: true },
    trackingScans: {
      type: [
        {
          date: { type: String },
          status: { type: String },
          activity: { type: String },
          location: { type: String },
          srStatus: { type: String },
        },
      ],
      required: false,
      _id: false,
      default: [],
    },
    lastTrackingSyncAt: { type: Date },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
)

const OrderSchema = new Schema<IOrder>(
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
      required: false,
      trim: true,
      index: true,
    },
    customerName: {
      type: String,
      trim: true,
    },
    customer: {
      type: CustomerSchema,
      required: true,
    },
    contactVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    verifiedContactType: {
      type: String,
      enum: ['phone', 'email'],
    },
    verifiedContactTarget: {
      type: String,
      trim: true,
    },
    shippingAddress: {
      type: ShippingAddressSchema,
      required: true,
    },
    items: {
      type: [OrderItemSchema],
      required: true,
      validate: [
        (val: IOrderItem[]) => val.length > 0,
        'Order must contain at least one item',
      ],
    },
    pricing: {
      type: PricingSchema,
      required: true,
    },
    bundle: {
      type: BundleSchema,
      default: undefined,
    },
    coupon: {
      type: {
        code: { type: String, required: true, trim: true, uppercase: true },
        discountType: { type: String, required: true, enum: ['percentage', 'fixed'] },
        discountValue: { type: Number, required: true, min: 0 },
        discountAmount: { type: Number, required: true, min: 0 },
      },
      required: false,
      _id: false,
    },
    payment: {
      type: {
        method: { type: String, default: 'razorpay' },
        razorpayOrderId: { type: String, trim: true },
        razorpayPaymentId: { type: String, trim: true },
        razorpaySignature: { type: String, trim: true },
        status: { type: String, enum: ['pending', 'paid', 'failed'], default: 'pending' },
        paidAt: { type: Date },
      },
      required: false,
      _id: false,
    },
    status: {
      type: String,
      required: true,
      enum: [
        'pending',
        'confirmed',
        'processing',
        'packed',
        'shipped',
        'out_for_delivery',
        'delivered',
        'cancelled',
      ],
      default: 'pending',
      index: true,
    },
    approvalStatus: {
      type: String,
      enum: ['pending_review', 'approved', 'rejected', 'on_hold'],
      default: 'pending_review',
      index: true,
    },
    approvalAudit: {
      type: {
        status: {
          type: String,
          enum: ['pending_review', 'approved', 'rejected', 'on_hold'],
          default: 'pending_review',
        },
        reviewedBy: { type: String, trim: true },
        reviewedAt: { type: Date },
        rejectionReason: { type: String, trim: true },
        holdReason: { type: String, trim: true },
        notes: { type: String, trim: true },
      },
      required: false,
      _id: false,
    },
    approvalHistory: {
      type: [
        {
          status: {
            type: String,
            required: true,
            enum: ['pending_review', 'approved', 'rejected', 'on_hold'],
          },
          changedAt: {
            type: Date,
            default: Date.now,
          },
          changedBy: {
            type: String,
            required: true,
            trim: true,
          },
          reason: {
            type: String,
            trim: true,
          },
          notes: {
            type: String,
            trim: true,
          },
        },
      ],
      required: false,
      _id: false,
      default: [],
    },
    tracking: {
      type: {
        trackingNumber: { type: String, trim: true, default: '' },
        carrier: { type: String, trim: true, default: '' },
        updatedAt: { type: Date, default: Date.now },
      },
      required: false,
      _id: false,
    },
    statusHistory: {
      type: [
        {
          status: {
            type: String,
            required: true,
            enum: [
              'pending',
              'confirmed',
              'processing',
              'packed',
              'shipped',
              'out_for_delivery',
              'delivered',
              'cancelled',
            ],
          },
          changedAt: {
            type: Date,
            default: Date.now,
          },
          note: {
            type: String,
            trim: true,
            default: '',
          },
          changedBy: {
            type: String,
            trim: true,
            default: 'Admin',
          },
        },
      ],
      required: false,
      _id: false,
    },
    qikinkOrder: {
      type: QikinkOrderRecordSchema,
      required: false,
      _id: false,
    },
    qikinkFulfillment: {
      type: {
        sandbox: { type: QikinkOrderRecordSchema, required: false },
        live: { type: QikinkOrderRecordSchema, required: false },
      },
      required: false,
      _id: false,
    },
    shiprocketOrder: {
      type: ShiprocketOrderRecordSchema,
      required: false,
      _id: false,
    },
    isTestOrder: {
      type: Boolean,
      default: false,
      index: true,
    },
    testDesignation: {
      type: {
        isTestOrder: { type: Boolean, required: true },
        designatedBy: { type: String, required: true, trim: true },
        designatedAt: { type: Date, default: Date.now },
        reason: { type: String, trim: true },
      },
      required: false,
      _id: false,
    },
  },
  {
    timestamps: true,
  }
)

// Index definitions for high-performance order retrieval
OrderSchema.index({ 'coupon.code': 1 })
OrderSchema.index({ 'payment.razorpayPaymentId': 1 })
OrderSchema.index({ 'payment.razorpayOrderId': 1 })
OrderSchema.index({ 'qikinkOrder.orderNumber': 1 })
OrderSchema.index({ 'qikinkOrder.qikinkOrderId': 1 })
OrderSchema.index({ 'qikinkFulfillment.sandbox.orderNumber': 1 })
OrderSchema.index({ 'qikinkFulfillment.sandbox.qikinkOrderId': 1 })
OrderSchema.index({ 'qikinkFulfillment.live.orderNumber': 1 })
OrderSchema.index({ 'qikinkFulfillment.live.qikinkOrderId': 1 })
OrderSchema.index({ 'shiprocketOrder.orderId': 1 })
OrderSchema.index({ 'shiprocketOrder.shipmentId': 1 })
OrderSchema.index({ 'shiprocketOrder.awbCode': 1 })
OrderSchema.index({ 'shiprocketOrder.status': 1 })
OrderSchema.index({ createdAt: -1 })

/**
 * Resolves the Qikink fulfillment record for a target environment ('sandbox' | 'live').
 *
 * Environment Discrimination & Backward Compatibility Strategy:
 * 1. Checks dedicated environment-isolated storage in order.qikinkFulfillment[env].
 * 2. If absent and env matches order.qikinkOrder?.environment, falls back to legacy order.qikinkOrder.
 * 3. If target is 'sandbox' and no live record exists, treats legacy untagged qikinkOrder as sandbox.
 * 4. Ensures Sandbox and Live records can never overwrite each other.
 */
export function getQikinkFulfillmentRecord(
  order: unknown,
  env: 'sandbox' | 'live'
): IQikinkOrderRecord | undefined {
  if (!order || typeof order !== 'object') return undefined
  const o = order as {
    qikinkFulfillment?: IQikinkFulfillmentRecords
    qikinkOrder?: IQikinkOrderRecord
  }

  if (env === 'live') {
    if (o.qikinkFulfillment?.live) {
      return o.qikinkFulfillment.live
    }
    if (o.qikinkOrder?.environment === 'live') {
      return o.qikinkOrder
    }
    return undefined
  }

  // env === 'sandbox'
  if (o.qikinkFulfillment?.sandbox) {
    return o.qikinkFulfillment.sandbox
  }
  if (o.qikinkOrder?.environment === 'sandbox') {
    return o.qikinkOrder
  }
  // Backward compatibility: legacy qikinkOrder without live record defaults to sandbox
  if (o.qikinkOrder && !o.qikinkFulfillment?.live) {
    return o.qikinkOrder
  }
  return undefined
}

export interface ISafeFulfillmentAuditLineItem {
  sku: string
  quantity: string
  price: string
  search_from_my_products: number
  print_type_id?: number
}

export interface ISafeFulfillmentAuditPayload {
  order_number: string
  payment_mode: string
  country_code: string
  item_count: number
  line_items: ISafeFulfillmentAuditLineItem[]
  recipient_redacted: true
}

/**
 * Creates a minimized, PII-safe audit snapshot of the provider request payload.
 *
 * Strict Allowlist Requirements:
 * - Constructs a new object containing only operational fields: order_number, payment_mode, country_code, item_count, line_items.
 * - Never copies customer phone, email, street address, or recipient names.
 * - Drops all arbitrary nested objects, designs arrays, artwork/mockup URLs, signed S3 tokens, auth headers, and secrets.
 * - Line items contain strictly: sku, quantity, price, search_from_my_products, print_type_id.
 */
export function createSafeFulfillmentAuditPayload(payload: unknown): ISafeFulfillmentAuditPayload | undefined {
  if (!payload || typeof payload !== 'object') return undefined
  const raw = payload as Record<string, unknown>

  const rawLineItems = Array.isArray(raw.line_items) ? raw.line_items : []
  const safeLineItems: ISafeFulfillmentAuditLineItem[] = rawLineItems
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it) => {
      const lineItem: ISafeFulfillmentAuditLineItem = {
        sku: typeof it.sku === 'string' ? it.sku.trim() : '',
        quantity: typeof it.quantity === 'string' || typeof it.quantity === 'number' ? String(it.quantity).trim() : '1',
        price: typeof it.price === 'string' || typeof it.price === 'number' ? String(it.price).trim() : '0.00',
        search_from_my_products: it.search_from_my_products === 1 ? 1 : 0,
      }
      if (typeof it.print_type_id === 'number' && Number.isInteger(it.print_type_id) && it.print_type_id > 0) {
        lineItem.print_type_id = it.print_type_id
      }
      return lineItem
    })

  return {
    order_number: typeof raw.order_number === 'string' ? raw.order_number.trim() : '',
    payment_mode: typeof raw.payment_mode === 'string' ? raw.payment_mode.trim() : 'Prepaid',
    country_code: typeof raw.country_code === 'string' ? raw.country_code.trim() : 'IN',
    item_count: safeLineItems.length,
    line_items: safeLineItems,
    recipient_redacted: true,
  }
}

export const Order = mongoose.model<IOrder>('Order', OrderSchema)
export default Order
