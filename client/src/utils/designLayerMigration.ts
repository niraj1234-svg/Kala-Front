import type { ViewPosition } from '../components/CustomApparel/ApparelMockup'
import type { UploadedArtwork } from '../components/CustomApparel/DesignUploader'
import type { ArtworkTransform } from '../components/CustomApparel/DesignControls'
import type {
  CustomTextConfig,
  DesignLayer,
  DesignLayersByView,
  ImageLayer,
  TextLayer,
} from '../types/customApparelStudio'

export const VIEW_POSITIONS: readonly ViewPosition[] = ['front', 'back', 'left', 'right'] as const

/**
 * Creates a fresh, empty layer map for all supported apparel view positions.
 * Pure function that avoids shared object references across calls.
 */
export function createEmptyDesignLayersByView(): DesignLayersByView {
  return {
    front: [],
    back: [],
    left: [],
    right: [],
  }
}

/**
 * Generates a stable unique identifier for a layer.
 */
export function generateLayerId(
  type: 'image' | 'text',
  view: ViewPosition,
  seed?: string | number
): string {
  const seedPart = seed !== undefined ? String(seed) : Math.random().toString(36).substring(2, 9)
  return `layer-${view}-${type}-${seedPart}`
}

/**
 * Default stage transform fallback per view when not explicitly specified in legacy transform state.
 */
export const DEFAULT_VIEW_TRANSFORMS: Record<ViewPosition, ArtworkTransform> = {
  front: { x: 50, y: 46, scale: 1.0, rotation: 0 },
  back: { x: 50, y: 45, scale: 1.0, rotation: 0 },
  left: { x: 50, y: 46, scale: 0.9, rotation: 0 },
  right: { x: 50, y: 46, scale: 0.9, rotation: 0 },
}

/**
 * Converts a legacy UploadedArtwork and ArtworkTransform into an ImageLayer.
 * Returns null if the artwork is missing or contains an empty dataUrl.
 * Does not mutate the input objects.
 */
export function migrateLegacyArtworkToLayer(
  artwork: UploadedArtwork | null | undefined,
  transform?: ArtworkTransform | null,
  view: ViewPosition = 'front',
  idSeed?: string | number
): ImageLayer | null {
  if (!artwork || !artwork.dataUrl || typeof artwork.dataUrl !== 'string' || !artwork.dataUrl.trim()) {
    return null
  }

  const defaultTransform = DEFAULT_VIEW_TRANSFORMS[view]
  const resolvedName = artwork.name && artwork.name.trim()
    ? artwork.name.trim()
    : `${view.charAt(0).toUpperCase() + view.slice(1)} Graphic`

  return {
    id: generateLayerId('image', view, idSeed ?? '1'),
    type: 'image',
    name: resolvedName,
    dataUrl: artwork.dataUrl,
    fileName: artwork.name && artwork.name.trim() ? artwork.name.trim() : 'artwork.png',
    file: artwork.file,
    dimensions: artwork.dimensions ? { ...artwork.dimensions } : undefined,
    thumbnailUrl: artwork.thumbnailUrl,
    assetId: artwork.assetId,
    assetKey: artwork.assetKey,
    uploadStatus: artwork.uploadStatus,
    x: typeof transform?.x === 'number' ? transform.x : defaultTransform.x,
    y: typeof transform?.y === 'number' ? transform.y : defaultTransform.y,
    scale: typeof transform?.scale === 'number' ? transform.scale : defaultTransform.scale,
    rotation: typeof transform?.rotation === 'number' ? transform.rotation : defaultTransform.rotation,
    visible: true,
  }
}

/**
 * Converts a legacy CustomTextConfig into a TextLayer.
 * Returns null if the text config is missing or text contains only whitespace.
 * Does not mutate the input objects.
 */
export function migrateLegacyTextToLayer(
  textConfig: CustomTextConfig | null | undefined,
  view: ViewPosition = 'front',
  idSeed?: string | number
): TextLayer | null {
  if (!textConfig || typeof textConfig.text !== 'string' || !textConfig.text.trim()) {
    return null
  }

  const trimmedText = textConfig.text.trim()

  return {
    id: generateLayerId('text', view, idSeed ?? '1'),
    type: 'text',
    name: `Text: ${trimmedText}`,
    text: trimmedText,
    fontFamily: textConfig.fontFamily || 'Inter',
    fontSize: typeof textConfig.fontSize === 'number' && textConfig.fontSize > 0 ? textConfig.fontSize : 28,
    color: textConfig.color || '#FFFFFF',
    fontWeight: textConfig.fontWeight === 'normal' ? 'normal' : 'bold',
    x: typeof textConfig.x === 'number' ? textConfig.x : 50,
    y: typeof textConfig.y === 'number' ? textConfig.y : 50,
    scale: 1.0,
    rotation: typeof textConfig.rotation === 'number' ? textConfig.rotation : 0,
    visible: true,
  }
}

export interface MigrateLegacyStateParams {
  artworks?: Partial<Record<ViewPosition, UploadedArtwork | null>> | null
  transforms?: Partial<Record<ViewPosition, ArtworkTransform>> | null
  texts?: Partial<Record<ViewPosition, CustomTextConfig | null>> | null
}

/**
 * Pure function that converts the current Customize.tsx legacy state (artworks, transforms, texts)
 * into independent layer collections organized by garment view position.
 *
 * Requirements guaranteed:
 * - Preserves artwork data URLs and filenames.
 * - Preserves per-side coordinates, scale, and rotation.
 * - Preserves text styling (fontFamily, fontSize, color, fontWeight, coordinates, rotation).
 * - Supports Front, Back, Left, and Right independently.
 * - Filters out empty artworks or whitespace-only texts (no empty layers).
 * - Assigns stable unique IDs to each layer.
 * - Does not mutate any input state.
 */
export function migrateLegacyStateToLayers(params: MigrateLegacyStateParams): DesignLayersByView {
  const result: DesignLayersByView = createEmptyDesignLayersByView()
  if (!params) return result

  const { artworks, transforms, texts } = params

  for (const view of VIEW_POSITIONS) {
    const viewLayers: DesignLayer[] = []

    // 1. Migrate Image Artwork (if present)
    const rawArtwork = artworks ? artworks[view] : undefined
    const rawTransform = transforms ? transforms[view] : undefined
    const imageLayer = migrateLegacyArtworkToLayer(rawArtwork, rawTransform, view, '1')
    if (imageLayer) {
      viewLayers.push(imageLayer)
    }

    // 2. Migrate Typography (if present)
    const rawText = texts ? texts[view] : undefined
    const textLayer = migrateLegacyTextToLayer(rawText, view, '1')
    if (textLayer) {
      viewLayers.push(textLayer)
    }

    result[view] = viewLayers
  }

  return result
}

/**
 * Pure function that converts navigation state (e.g. from React Router location.state)
 * into a complete DesignLayersByView collection.
 *
 * Supports:
 * - Already existing multi-layer payload (`navState.layers`).
 * - Front/back artworks (`navState.frontArtwork`, `navState.backArtwork`, `navState.artwork`).
 * - Front/back custom typography (`navState.customText`, `navState.frontText`, `navState.backText`).
 */
export function migrateLegacyNavStateToLayers(
  navState?: Record<string, any> | null
): DesignLayersByView {
  const result: DesignLayersByView = createEmptyDesignLayersByView()
  if (!navState) return result

  // 1. If navState already carries valid multi-layer collections, return cloned structure
  if (navState.layers && typeof navState.layers === 'object') {
    for (const view of VIEW_POSITIONS) {
      const existing = navState.layers[view]
      if (Array.isArray(existing)) {
        result[view] = existing.map((layer) => ({ ...layer }))
      }
    }
    return result
  }

  // 2. Migrate front artwork
  const frontArt = navState.frontArtwork || (navState.view !== 'back' && navState.artwork ? navState.artwork : null)
  if (frontArt && frontArt.dataUrl) {
    const layer = migrateLegacyArtworkToLayer(
      frontArt,
      navState.transforms?.front,
      'front',
      '1'
    )
    if (layer) result.front.push(layer)
  }

  // 3. Migrate back artwork
  const backArt = navState.backArtwork || (navState.view === 'back' && navState.artwork ? navState.artwork : null)
  if (backArt && backArt.dataUrl) {
    const layer = migrateLegacyArtworkToLayer(
      backArt,
      navState.transforms?.back,
      'back',
      '1'
    )
    if (layer) result.back.push(layer)
  }

  // 4. Migrate front text
  if (navState.customText?.front?.text && navState.customText.front.text.trim()) {
    const f = navState.customText.front
    const layer = migrateLegacyTextToLayer(
      {
        text: f.text,
        x: typeof f.x === 'number' ? f.x : 50,
        y: typeof f.y === 'number' ? f.y : 50,
        fontSize: typeof f.fontSize === 'number' ? f.fontSize : 28,
        fontFamily: f.fontFamily || 'Inter',
        color: f.color || '#FFFFFF',
        fontWeight: f.fontWeight || 'bold',
        rotation: f.rotation || 0,
      },
      'front',
      '1'
    )
    if (layer) result.front.push(layer)
  } else if (navState.frontText && typeof navState.frontText === 'string' && navState.frontText.trim()) {
    const layer = migrateLegacyTextToLayer(
      {
        text: navState.frontText,
        x: navState.frontPosition?.x ?? 50,
        y: navState.frontPosition?.y ?? 50,
        fontSize: navState.frontFontSize ?? 28,
        fontFamily: 'Inter',
        color: '#FFFFFF',
        fontWeight: 'bold',
        rotation: 0,
      },
      'front',
      '1'
    )
    if (layer) result.front.push(layer)
  }

  // 5. Migrate back text
  if (navState.customText?.back?.text && navState.customText.back.text.trim()) {
    const b = navState.customText.back
    const layer = migrateLegacyTextToLayer(
      {
        text: b.text,
        x: typeof b.x === 'number' ? b.x : 50,
        y: typeof b.y === 'number' ? b.y : 50,
        fontSize: typeof b.fontSize === 'number' ? b.fontSize : 28,
        fontFamily: b.fontFamily || 'Inter',
        color: b.color || '#FFFFFF',
        fontWeight: b.fontWeight || 'bold',
        rotation: b.rotation || 0,
      },
      'back',
      '1'
    )
    if (layer) result.back.push(layer)
  } else if (navState.backText && typeof navState.backText === 'string' && navState.backText.trim()) {
    const layer = migrateLegacyTextToLayer(
      {
        text: navState.backText,
        x: navState.backPosition?.x ?? 50,
        y: navState.backPosition?.y ?? 50,
        fontSize: navState.backFontSize ?? 28,
        fontFamily: 'Inter',
        color: '#FFFFFF',
        fontWeight: 'bold',
        rotation: 0,
      },
      'back',
      '1'
    )
    if (layer) result.back.push(layer)
  }

  return result
}

/**
 * Checks whether a design layer contains valid, non-empty, and visible customization.
 * Rejects hidden layers, empty dataUrls, and whitespace-only text.
 */
export function isLayerValidAndVisible(layer: DesignLayer | null | undefined): boolean {
  if (!layer || !layer.visible) return false
  if (layer.type === 'image') {
    return typeof layer.dataUrl === 'string' && layer.dataUrl.trim().length > 0
  }
  if (layer.type === 'text') {
    return typeof layer.text === 'string' && layer.text.trim().length > 0
  }
  return false
}

/**
 * Validates whether any garment view contains at least one visible, valid customization layer.
 */
export function hasAnyVisibleCustomization(layers: DesignLayersByView | null | undefined): boolean {
  if (!layers) return false
  return Object.values(layers).some((sideLayers) =>
    Array.isArray(sideLayers) && sideLayers.some(isLayerValidAndVisible)
  )
}


