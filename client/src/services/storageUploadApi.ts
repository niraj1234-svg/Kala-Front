import { API_BASE_URL } from '../config/api'
import { getAuthToken } from './authApi'
import type { ViewPosition } from '../components/CustomApparel/ApparelMockup'

export interface PresignedUploadResponse {
  success: boolean
  uploadUrl: string
  assetKey: string
  assetId: string
  expiresInSeconds: number
  requiredHeaders: {
    'Content-Type': string
    [key: string]: string
  }
  message?: string
}

export interface VerifyUploadResponse {
  success: boolean
  verified: boolean
  assetKey: string
  sizeBytes: number
  contentType: string
  message?: string
}

export interface DirectUploadResult {
  assetId: string
  assetKey: string
  sizeBytes: number
  contentType: string
}

/**
 * Step 1: Requests a short-lived presigned PUT URL and staging asset key from the backend.
 * Requires authenticated customer JWT token.
 */
export async function requestPresignedUpload(
  file: File,
  tokenOverride?: string | null
): Promise<PresignedUploadResponse> {
  const token = tokenOverride ?? getAuthToken()
  if (!token || !token.trim()) {
    throw new Error('Authentication required: Please sign in to back up artwork to secure cloud storage.')
  }

  const payload = {
    fileName: file.name,
    contentType: file.type || 'image/png',
    fileSizeBytes: file.size,
  }

  const response = await fetch(`${API_BASE_URL}/uploads/presign`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token.trim()}`,
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok || !data?.success) {
    const errorMsg = data?.message || `Failed to initiate cloud upload (HTTP ${response.status}).`
    throw new Error(errorMsg)
  }

  return data as PresignedUploadResponse
}

/**
 * Step 2: Uploads the original File directly from the browser to Cloudflare R2 using HTTP PUT.
 * Bypasses the application backend server entirely.
 */
export async function uploadFileToR2(
  uploadUrl: string,
  file: File,
  requiredHeaders?: Record<string, string>,
  signal?: AbortSignal
): Promise<void> {
  if (!uploadUrl || typeof uploadUrl !== 'string') {
    throw new Error('Invalid presigned upload URL.')
  }

  const headers: Record<string, string> = {
    'Content-Type': file.type || 'image/png',
    ...(requiredHeaders || {}),
  }

  let response: Response
  try {
    response = await fetch(uploadUrl, {
      method: 'PUT',
      headers,
      body: file,
      signal,
    })
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      throw new Error('Upload cancelled.')
    }
    throw new Error(
      `Network error uploading directly to cloud storage: ${err?.message || 'Check your internet connection.'}`
    )
  }

  if (!response.ok) {
    if (response.status === 403 || response.status === 401) {
      throw new Error('Cloud storage upload authorization has expired. Please retry.')
    }
    throw new Error(`Direct cloud upload failed with status ${response.status}: ${response.statusText}`)
  }
}

/**
 * Step 3: Verifies that the object was written to R2 staging, inspects actual size and MIME type.
 * Enforces ownership and purges empty/oversized files.
 */
export async function verifyUploadedAsset(
  assetKey: string,
  expectedContentType?: string,
  maxSizeBytes?: number,
  tokenOverride?: string | null
): Promise<VerifyUploadResponse> {
  const token = tokenOverride ?? getAuthToken()
  if (!token || !token.trim()) {
    throw new Error('Authentication required: Please sign in to verify uploaded assets.')
  }

  const payload = {
    assetKey,
    expectedContentType,
    maxSizeBytes,
  }

  const response = await fetch(`${API_BASE_URL}/uploads/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token.trim()}`,
    },
    body: JSON.stringify(payload),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok || !data?.success || !data?.verified) {
    const errorMsg = data?.message || `Failed to verify uploaded asset (HTTP ${response.status}).`
    throw new Error(errorMsg)
  }

  return data as VerifyUploadResponse
}

/**
 * Full Orchestration: Performs presign -> PUT to R2 -> backend verification.
 * Returns verified assetId and assetKey ready to store on the ImageLayer.
 */
export async function executeDirectUpload(
  file: File,
  options?: {
    signal?: AbortSignal
    token?: string | null
  }
): Promise<DirectUploadResult> {
  const token = options?.token ?? getAuthToken()
  if (!token || !token.trim()) {
    throw new Error('Authentication required: Please sign in to back up artwork to secure cloud storage.')
  }

  // 1. Request presigned URL
  const presignResult = await requestPresignedUpload(file, token)

  // 2. Upload file directly to Cloudflare R2
  await uploadFileToR2(
    presignResult.uploadUrl,
    file,
    presignResult.requiredHeaders,
    options?.signal
  )

  // 3. Verify upload with backend
  const verifyResult = await verifyUploadedAsset(
    presignResult.assetKey,
    file.type,
    file.size,
    token
  )

  return {
    assetId: presignResult.assetId,
    assetKey: verifyResult.assetKey,
    sizeBytes: verifyResult.sizeBytes,
    contentType: verifyResult.contentType,
  }
}

/**
 * Generates an in-memory thumbnail representation of an artwork for efficient LayerManager display.
 * Keeps thumbnail separate from high-resolution production artwork.
 * Safely falls back to sourceDataUrl if running in unsupported or SSR environments.
 */
export async function generateThumbnail(
  sourceDataUrl: string,
  maxWidth = 120,
  maxHeight = 120
): Promise<string> {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !sourceDataUrl ||
    typeof sourceDataUrl !== 'string'
  ) {
    return sourceDataUrl
  }

  return new Promise((resolve) => {
    try {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        try {
          const width = img.naturalWidth || img.width
          const height = img.naturalHeight || img.height
          if (!width || !height) {
            return resolve(sourceDataUrl)
          }

          const scale = Math.min(maxWidth / width, maxHeight / height, 1)
          const targetW = Math.max(1, Math.round(width * scale))
          const targetH = Math.max(1, Math.round(height * scale))

          const canvas = document.createElement('canvas')
          canvas.width = targetW
          canvas.height = targetH
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            return resolve(sourceDataUrl)
          }

          ctx.drawImage(img, 0, 0, targetW, targetH)
          const thumbDataUrl = canvas.toDataURL('image/png', 0.8)
          resolve(thumbDataUrl || sourceDataUrl)
        } catch {
          resolve(sourceDataUrl)
        }
      }
      img.onerror = () => resolve(sourceDataUrl)
      img.src = sourceDataUrl
    } catch {
      resolve(sourceDataUrl)
    }
  })
}

/**
 * Converts a data URL (base64 encoded image) into a standard binary File object.
 * Safe across both modern browser and Node.js test environments.
 */
export function dataUrlToFile(dataUrl: string, fileName: string): File {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(',')) {
    throw new Error('Invalid dataUrl: missing comma separator or empty data.')
  }

  const [header, base64Data] = dataUrl.split(',')
  const mimeMatch = header?.match(/:(.*?);/)
  const mime = mimeMatch ? mimeMatch[1] : 'image/png'

  const binaryString = typeof atob === 'function'
    ? atob(base64Data || '')
    : typeof globalThis !== 'undefined' && (globalThis as any).Buffer
    ? (globalThis as any).Buffer.from(base64Data || '', 'base64').toString('binary')
    : ''

  const len = binaryString.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i)
  }

  return new File([bytes.buffer as ArrayBuffer], fileName, { type: mime })
}

/**
 * Uploads a generated composite production preview directly to Cloudflare R2 staging.
 * Preserves high resolution and returns verified assetId and assetKey.
 */
export async function uploadProductionPreview(params: {
  view: ViewPosition
  dataUrl: string
  apparelType?: string
  token?: string | null
  signal?: AbortSignal
}): Promise<DirectUploadResult> {
  const { view, dataUrl, apparelType = 'garment', token, signal } = params
  const cleanApparel = apparelType.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'garment'
  const fileName = `${cleanApparel}-preview-${view}.png`
  const file = dataUrlToFile(dataUrl, fileName)

  return executeDirectUpload(file, { token, signal })
}

