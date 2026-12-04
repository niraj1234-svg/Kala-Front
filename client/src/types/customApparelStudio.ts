import type {
  ApparelId,
  OrderMode,
  SizeKey,
  SizeQuantities,
} from '../components/BulkApparelBuilder/types'
import type { ViewPosition } from '../components/CustomApparel/ApparelMockup'

export type { ApparelId, OrderMode, SizeKey, SizeQuantities, ViewPosition }

/**
 * Discriminator identifying the type of design element.
 */
export type LayerType = 'image' | 'text'

/**
 * Base properties shared by all design layers on a garment view.
 * Position coordinates (x, y) represent percentage offsets (0-100%)
 * on the 500x500 reference vector canvas.
 */
export interface BaseLayer {
  id: string              // Stable unique identifier (e.g. 'layer-img-123456789')
  type: LayerType         // Discriminator ('image' | 'text')
  name: string            // Human-readable layer label
  x: number               // Center X coordinate percentage (0-100)
  y: number               // Center Y coordinate percentage (0-100)
  scale: number           // Visual scale factor (e.g. 0.4 to 2.5, default 1.0)
  rotation: number        // Rotation in degrees (-180 to 180, default 0)
  visible: boolean        // Visibility toggle for canvas preview and export
  locked?: boolean        // Optional lock flag to prevent accidental selection/movement
}

/**
 * Cloud storage upload status for customer-uploaded graphic assets.
 */
export type UploadStatus = 'pending' | 'uploaded' | 'failed'

/**
 * Image layer representing uploaded graphic/artwork.
 */
export interface ImageLayer extends BaseLayer {
  type: 'image'
  dataUrl: string
  fileName: string
  file?: File
  dimensions?: { width: number; height: number }
  thumbnailUrl?: string        // Lightweight in-memory thumbnail for LayerManager display
  assetId?: string             // Cloudflare R2 staging asset ID (UUID)
  assetKey?: string            // Cloudflare R2 staging key (e.g. 'staging/{userId}/{assetId}.png')
  uploadStatus?: UploadStatus  // Direct upload lifecycle status ('pending' | 'uploaded' | 'failed')
}

/**
 * Typography layer representing customizable text.
 */
export interface TextLayer extends BaseLayer {
  type: 'text'
  text: string
  fontFamily: string      // e.g. 'Inter' | 'Impact' | 'Courier New' | 'Georgia' | 'Caveat'
  fontSize: number        // Font size in pixels (16 to 64)
  color: string           // Hex color string (e.g. '#FFFFFF' or '#111111')
  fontWeight: 'normal' | 'bold'
}

/**
 * Unified polymorphic design layer type (discriminated union).
 */
export type DesignLayer = ImageLayer | TextLayer

/**
 * Layer collection organized independently per garment view position.
 */
export type DesignLayersByView = Record<ViewPosition, DesignLayer[]>

/**
 * Production preview asset structure distinguishing local in-memory data URL from
 * verified Cloudflare R2 staging assets.
 */
export interface ProductionPreviewAsset {
  view: ViewPosition
  dataUrl?: string             // Local composite data URL (in-memory for instant preview/summary modal)
  assetId?: string             // R2 staging asset ID (UUID)
  assetKey?: string            // R2 staging key (e.g. 'staging/{userId}/{assetId}.png')
  uploadStatus: UploadStatus   // 'pending' | 'uploaded' | 'failed'
  updatedAt: number            // Timestamp of generation/upload
  error?: string               // Optional error message on failure
}

/**
 * Composite production previews tracked independently per apparel view position.
 */
export type ProductionPreviewsByView = Record<ViewPosition, ProductionPreviewAsset | null>

/**
 * Lightweight serialized image layer safe for cart storage and transmission.
 * High-resolution raw base64 dataUrl is replaced with thumbnailUrl or asset reference.
 */
export interface SerializedImageLayer extends BaseLayer {
  type: 'image'
  dataUrl?: string             // Lightweight downsampled thumbnail or safe empty string in storage
  thumbnailUrl?: string        // Small 120x120 thumbnail (~10KB)
  fileName: string
  dimensions?: { width: number; height: number }
  assetId?: string             // Verified Cloudflare R2 staging asset ID
  assetKey?: string            // Verified Cloudflare R2 staging key
  uploadStatus?: UploadStatus
}

/**
 * Unified polymorphic serialized design layer.
 */
export type SerializedDesignLayer = SerializedImageLayer | TextLayer

/**
 * Serialized design layers organized independently by garment view.
 */
export type SerializedDesignLayersByView = Record<ViewPosition, SerializedDesignLayer[]>

/**
 * Stored production preview asset reference per view.
 * Contains verified R2 references and small preview thumbnail. Never contains presigned URLs.
 */
export interface StoredPreviewAsset {
  view: ViewPosition
  assetId?: string
  assetKey?: string
  thumbnailUrl?: string        // Downsampled composite preview thumbnail (~15KB)
  uploadStatus: UploadStatus
  updatedAt: number
}

/**
 * Composite production preview references tracked independently per apparel view.
 */
export type StoredPreviewsByView = Partial<Record<ViewPosition, StoredPreviewAsset>>

/**
 * Sanitizes in-memory design layers for safe persistent storage in cart and order payloads.
 * Strips raw high-resolution base64 data URLs from image layers, preserving thumbnails and R2 keys.
 */
export function sanitizeLayersForStorage(layers: DesignLayersByView): SerializedDesignLayersByView {
  const result: SerializedDesignLayersByView = {
    front: [],
    back: [],
    left: [],
    right: [],
  }

  const views: ViewPosition[] = ['front', 'back', 'left', 'right']
  for (const view of views) {
    const sideLayers = layers[view] || []
    result[view] = sideLayers.map((layer) => {
      if (layer.type === 'image') {
        const serialized: SerializedImageLayer = {
          id: layer.id,
          type: 'image',
          name: layer.name,
          x: layer.x,
          y: layer.y,
          scale: layer.scale,
          rotation: layer.rotation,
          visible: layer.visible,
          locked: layer.locked,
          fileName: layer.fileName,
          dimensions: layer.dimensions ? { ...layer.dimensions } : undefined,
          thumbnailUrl: layer.thumbnailUrl,
          dataUrl: layer.thumbnailUrl || '',
          assetId: layer.assetId,
          assetKey: layer.assetKey,
          uploadStatus: layer.uploadStatus,
        }
        return serialized
      }
      return { ...layer }
    })
  }

  return result
}

/**
 * Checks whether all visible customization layers and preview assets are verified and production ready.
 */
export function isDesignProductionReady(
  layers: DesignLayersByView,
  previews?: ProductionPreviewsByView
): { ready: boolean; reason?: string } {
  const views: ViewPosition[] = ['front', 'back', 'left', 'right']

  for (const view of views) {
    const sideLayers = layers[view] || []
    for (const layer of sideLayers) {
      if (layer.visible && layer.type === 'image') {
        if (layer.uploadStatus === 'pending') {
          return { ready: false, reason: `Artwork upload is still in progress for "${layer.name}" (${view}).` }
        }
        if (layer.uploadStatus === 'failed' || !layer.assetKey) {
          return { ready: false, reason: `Artwork "${layer.name}" (${view}) has not been saved to secure cloud storage.` }
        }
      }
    }

    const hasVisibleContent = sideLayers.some((l) => l.visible)
    if (hasVisibleContent && previews) {
      const preview = previews[view]
      if (preview) {
        if (preview.uploadStatus === 'pending') {
          return { ready: false, reason: `Production preview upload is in progress for ${view} view.` }
        }
        if (preview.uploadStatus === 'failed' || !preview.assetKey) {
          return { ready: false, reason: `Production preview for ${view} view has not been saved to secure cloud storage.` }
        }
      }
    }
  }

  return { ready: true }
}

/**
 * Compares two layer collections for structural and visual equality.
 * Avoids any multi-megabyte base64 string comparisons.
 */
export function areDesignLayersEqual(
  a?: DesignLayersByView | SerializedDesignLayersByView | null,
  b?: DesignLayersByView | SerializedDesignLayersByView | null
): boolean {
  if (!a && !b) return true
  if (!a || !b) return false

  const views: ViewPosition[] = ['front', 'back', 'left', 'right']

  for (const view of views) {
    const layersA = a[view] || []
    const layersB = b[view] || []

    if (layersA.length !== layersB.length) return false

    for (let i = 0; i < layersA.length; i++) {
      const la = layersA[i]
      const lb = layersB[i]

      if (la.type !== lb.type) return false
      if (la.visible !== lb.visible) return false
      if (la.x !== lb.x || la.y !== lb.y) return false
      if (la.scale !== lb.scale || la.rotation !== lb.rotation) return false

      if (la.type === 'image') {
        const imgA = la as ImageLayer | SerializedImageLayer
        const imgB = lb as ImageLayer | SerializedImageLayer
        if (imgA.assetKey || imgB.assetKey) {
          if (imgA.assetKey !== imgB.assetKey) return false
        } else if (imgA.assetId || imgB.assetId) {
          if (imgA.assetId !== imgB.assetId) return false
        } else if (imgA.fileName !== imgB.fileName) {
          return false
        }
      } else if (la.type === 'text') {
        const txtA = la as TextLayer
        const txtB = lb as TextLayer
        if (txtA.text !== txtB.text) return false
        if (txtA.fontFamily !== txtB.fontFamily) return false
        if (txtA.fontSize !== txtB.fontSize) return false
        if (txtA.color !== txtB.color) return false
        if (txtA.fontWeight !== txtB.fontWeight) return false
      }
    }
  }

  return true
}

/**
 * Generates a stable deterministic design identifier for deduplication and cart item keys.
 */
export function generateDesignIdentifier(params: {
  apparelType: string
  color: string
  layers: DesignLayersByView | SerializedDesignLayersByView
  previewAssets?: StoredPreviewsByView
}): string {
  const { apparelType, color, layers, previewAssets } = params
  const parts: string[] = [apparelType.toLowerCase(), color.toLowerCase()]

  const views: ViewPosition[] = ['front', 'back', 'left', 'right']
  for (const view of views) {
    const sideLayers = layers[view] || []
    for (const l of sideLayers) {
      if (!l.visible) continue
      if (l.type === 'image') {
        const img = l as ImageLayer | SerializedImageLayer
        parts.push(`${view}:img:${img.assetKey || img.fileName || img.name}:${l.x}:${l.y}:${l.scale}:${l.rotation}`)
      } else if (l.type === 'text') {
        const txt = l as TextLayer
        parts.push(`${view}:txt:${txt.text}:${txt.fontFamily}:${txt.fontSize}:${txt.color}:${l.x}:${l.y}:${l.rotation}`)
      }
    }
    if (previewAssets && previewAssets[view]?.assetKey) {
      parts.push(`prev:${view}:${previewAssets[view]?.assetKey}`)
    }
  }

  let hash = 0
  const str = parts.join('|')
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }

  return `design-${apparelType.toLowerCase()}-${Math.abs(hash).toString(36)}`
}

/**
 * Creates an empty production preview collection for all 4 views.
 */
export function createEmptyProductionPreviewsByView(): ProductionPreviewsByView {
  return {
    front: null,
    back: null,
    left: null,
    right: null,
  }
}

/**
 * Text configuration for typography layer in KALA Design Studio.
 * Rendered on 500x500 reference vector coordinate system (percentages 0-100%).
 */
export interface CustomTextConfig {
  text: string
  fontFamily: string // 'Inter' | 'Impact' | 'Courier New' | 'Georgia' | 'Caveat'
  fontSize: number   // 16 to 64px, default 28
  color: string      // hex color string, e.g. '#FFFFFF' or '#111111'
  fontWeight: 'normal' | 'bold'
  x: number          // stage percentage 0-100
  y: number          // stage percentage 0-100
  rotation?: number  // rotation in degrees (-180 to 180)
}

/**
 * Shared configuration payload used by the Custom Apparel product configurator
 * (/custom-apparel).
 */
export interface CustomApparelConfig {
  apparelType: ApparelId
  modelId: string
  modelName: string
  gsm: string
  color: string
  colorName: string
  size: SizeKey
  sizes: SizeQuantities
  quantity: number
  orderMode: OrderMode
  unitPrice: number
}
