import { Request, Response } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import {
  validateUploadParams,
  generateStagingKey,
  createPresignedUploadUrl,
  getObjectMetadata,
  deleteStorageObject,
  MAX_UPLOAD_SIZE_BYTES,
  ALLOWED_IMAGE_MIME_TYPES,
} from '../services/storageService'

const LOCAL_STORAGE_DIR = path.resolve(process.cwd(), 'uploads')

/**
 * POST /api/uploads/presign
 * Generates a short-lived presigned PUT URL for direct browser-to-bucket upload.
 * Strictly protected by authentication and constrained to staging prefix.
 */
export const presignUpload = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId
    if (!userId || typeof userId !== 'string' || !userId.trim()) {
      res.status(401).json({
        success: false,
        message: 'Authentication required: You must be logged in to upload assets.',
      })
      return
    }

    const { fileName, contentType, fileSizeBytes } = req.body

    // 1. Validate Upload Parameters
    const validation = validateUploadParams(fileName, contentType, fileSizeBytes)
    if (!validation.valid || !validation.extension) {
      res.status(400).json({
        success: false,
        message: validation.error || 'Invalid upload parameters.',
      })
      return
    }

    // 2. Generate Unpredictable Asset ID and Staging Key
    const { assetId, assetKey } = generateStagingKey(userId, validation.extension)

    // 3. Generate Presigned PUT URL with 5-minute expiration
    const expiresInSeconds = 300
    const uploadUrl = await createPresignedUploadUrl({
      key: assetKey,
      contentType: contentType.trim().toLowerCase(),
      contentLength: fileSizeBytes,
      expiresIn: expiresInSeconds,
    })

    res.status(200).json({
      success: true,
      uploadUrl,
      assetKey,
      assetId,
      expiresInSeconds,
      requiredHeaders: {
        'Content-Type': contentType.trim().toLowerCase(),
      },
    })
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Storage service error'
    console.error('[UploadController:presignUpload] Error:', errorMsg)
    res.status(500).json({
      success: false,
      message: 'Failed to generate upload authorization. Please verify storage configuration.',
    })
  }
}

/**
 * POST /api/uploads/verify
 * Verifies that an object was successfully uploaded to staging, inspects actual metadata,
 * enforces strict ownership, and immediately purges oversized or invalid files.
 */
export const verifyUpload = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId
    if (!userId || typeof userId !== 'string' || !userId.trim()) {
      res.status(401).json({
        success: false,
        message: 'Authentication required: You must be logged in to verify uploaded assets.',
      })
      return
    }

    const { assetKey, expectedContentType, maxSizeBytes } = req.body

    if (!assetKey || typeof assetKey !== 'string' || !assetKey.trim()) {
      res.status(400).json({
        success: false,
        message: 'A valid assetKey is required for verification.',
      })
      return
    }

    const cleanAssetKey = assetKey.trim()
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '')
    const expectedPrefix = `staging/${cleanUserId}/`

    // 1. Strict Ownership & Path Traversal Prevention
    if (!cleanAssetKey.startsWith(expectedPrefix) || cleanAssetKey.includes('..')) {
      res.status(403).json({
        success: false,
        message: 'Access denied: You do not have ownership of this staging asset.',
      })
      return
    }

    // 2. Inspect Object Metadata via HeadObject
    const metadata = await getObjectMetadata(cleanAssetKey)

    if (!metadata.exists) {
      res.status(404).json({
        success: false,
        message: 'Uploaded asset not found in storage. Ensure upload completed before verifying.',
      })
      return
    }

    // 3. Validate Actual Uploaded Size
    const actualSize = metadata.contentLength ?? 0
    const allowedLimit = typeof maxSizeBytes === 'number' && maxSizeBytes > 0
      ? Math.min(maxSizeBytes, MAX_UPLOAD_SIZE_BYTES)
      : MAX_UPLOAD_SIZE_BYTES

    if (actualSize <= 0) {
      // Purge empty file
      await deleteStorageObject(cleanAssetKey)
      res.status(400).json({
        success: false,
        message: 'Uploaded asset is empty (0 bytes).',
      })
      return
    }

    if (actualSize > allowedLimit) {
      // Security Enforcement: Immediately delete oversized object
      await deleteStorageObject(cleanAssetKey)
      res.status(400).json({
        success: false,
        message: `Uploaded file exceeds the maximum allowed size of ${(allowedLimit / (1024 * 1024)).toFixed(0)}MB. Asset deleted.`,
      })
      return
    }

    // 4. Validate Actual MIME Type
    const actualMime = (metadata.contentType || '').toLowerCase().trim()
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(actualMime as any)) {
      await deleteStorageObject(cleanAssetKey)
      res.status(400).json({
        success: false,
        message: `Uploaded file has invalid MIME type '${metadata.contentType}'. Asset deleted.`,
      })
      return
    }

    if (expectedContentType) {
      const cleanExpected = expectedContentType.toLowerCase().trim()
      if (actualMime !== cleanExpected) {
        await deleteStorageObject(cleanAssetKey)
        res.status(400).json({
          success: false,
          message: `Uploaded file MIME type '${actualMime}' does not match expected '${cleanExpected}'. Asset deleted.`,
        })
        return
      }
    }

    res.status(200).json({
      success: true,
      verified: true,
      assetKey: cleanAssetKey,
      sizeBytes: actualSize,
      contentType: actualMime,
    })
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Storage verification error'
    console.error('[UploadController:verifyUpload] Error:', errorMsg)
    res.status(500).json({
      success: false,
      message: 'Failed to verify uploaded asset.',
    })
  }
}

/**
 * PUT /api/uploads/dev-storage/*
 * Handles direct browser PUT upload when Cloudflare R2 is unconfigured in development.
 */
export const handleDevStoragePut = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawKey = req.params[0]
    if (!rawKey || typeof rawKey !== 'string') {
      res.status(400).json({ success: false, message: 'Missing storage key.' })
      return
    }

    const cleanKey = rawKey.replace(/\\/g, '/').replace(/^\/+/, '')
    if (cleanKey.includes('..') || cleanKey.includes('\0')) {
      res.status(403).json({ success: false, message: 'Invalid storage key path traversal.' })
      return
    }

    if (!cleanKey.startsWith('staging/') && !cleanKey.startsWith('orders/')) {
      res.status(403).json({ success: false, message: 'Invalid storage prefix.' })
      return
    }

    const targetPath = path.resolve(LOCAL_STORAGE_DIR, cleanKey)
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true })

    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '')
    await fs.promises.writeFile(targetPath, buffer)

    res.status(200).json({ success: true, key: cleanKey, size: buffer.length })
  } catch (err: any) {
    console.error('[UploadController:handleDevStoragePut] Error:', err?.message || err)
    res.status(500).json({ success: false, message: 'Failed to write local dev storage asset.' })
  }
}

/**
 * GET /api/uploads/dev-file/*
 * Serves local dev storage assets for previews and thumbnails.
 */
export const handleDevStorageGet = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawKey = req.params[0]
    if (!rawKey || typeof rawKey !== 'string') {
      res.status(400).send('Missing storage key.')
      return
    }

    const cleanKey = rawKey.replace(/\\/g, '/').replace(/^\/+/, '')
    if (cleanKey.includes('..') || cleanKey.includes('\0')) {
      res.status(403).send('Forbidden.')
      return
    }

    const targetPath = path.resolve(LOCAL_STORAGE_DIR, cleanKey)
    if (!fs.existsSync(targetPath)) {
      res.status(404).send('Asset not found.')
      return
    }

    const ext = path.extname(cleanKey).replace(/^\./, '').toLowerCase()
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      svg: 'image/svg+xml',
    }
    const contentType = mimeMap[ext] || 'application/octet-stream'

    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=300')
    fs.createReadStream(targetPath).pipe(res)
  } catch (err: any) {
    console.error('[UploadController:handleDevStorageGet] Error:', err?.message || err)
    res.status(500).send('Error retrieving asset.')
  }
}

