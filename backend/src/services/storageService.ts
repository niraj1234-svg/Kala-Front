import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  type HeadObjectCommandOutput,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export interface StorageConfig {
  accountId?: string
  accessKeyId: string
  secretAccessKey: string
  bucketName: string
  endpoint: string
  region: string
}

export interface PresignedUploadResult {
  uploadUrl: string
  assetKey: string
  assetId: string
  expiresInSeconds: number
  requiredHeaders: {
    'Content-Type': string
  }
}

export interface ObjectMetadataResult {
  exists: boolean
  contentLength?: number
  contentType?: string
  etag?: string
  lastModified?: Date
}

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
] as const

export const ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'svg'] as const

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024 // 10MB

export const MIME_EXTENSION_MAP: Record<string, string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/jpg': ['jpg', 'jpeg'],
  'image/webp': ['webp'],
  'image/svg+xml': ['svg'],
}

/**
 * Validates requested upload parameters against strict security constraints.
 */
export function validateUploadParams(
  fileName: string,
  contentType: string,
  fileSizeBytes: number
): { valid: boolean; error?: string; extension?: string } {
  if (!fileName || typeof fileName !== 'string' || !fileName.trim()) {
    return { valid: false, error: 'File name is required.' }
  }

  const cleanName = fileName.trim()
  const extMatch = cleanName.match(/\.([a-zA-Z0-9]+)$/)
  if (!extMatch) {
    return { valid: false, error: 'File must have a valid extension (.png, .jpg, .jpeg, .webp, .svg).' }
  }

  const ext = extMatch[1].toLowerCase()
  if (!ALLOWED_IMAGE_EXTENSIONS.includes(ext as any)) {
    return {
      valid: false,
      error: `Unsupported file extension '.${ext}'. Allowed extensions: ${ALLOWED_IMAGE_EXTENSIONS.join(', ')}.`,
    }
  }

  if (!contentType || typeof contentType !== 'string' || !contentType.trim()) {
    return { valid: false, error: 'Content-Type is required.' }
  }

  const cleanMime = contentType.trim().toLowerCase()
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(cleanMime as any)) {
    return {
      valid: false,
      error: `Unsupported MIME type '${contentType}'. Allowed types: PNG, JPEG, WEBP, SVG.`,
    }
  }

  // Cross-validate MIME type and extension to prevent file type spoofing
  const validExtensions = MIME_EXTENSION_MAP[cleanMime] || []
  if (!validExtensions.includes(ext)) {
    return {
      valid: false,
      error: `MIME type '${contentType}' does not match file extension '.${ext}'.`,
    }
  }

  if (typeof fileSizeBytes !== 'number' || isNaN(fileSizeBytes) || fileSizeBytes <= 0) {
    return { valid: false, error: 'File size must be a positive integer.' }
  }

  if (fileSizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    return { valid: false, error: 'File size exceeds maximum limit of 10MB.' }
  }

  return { valid: true, extension: ext }
}

/**
 * Loads Cloudflare R2 / S3 configuration from environment variables without exposing secrets.
 */
export function getStorageConfig(): StorageConfig {
  const accountId = process.env.R2_ACCOUNT_ID?.trim()
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || ''
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || ''
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || ''
  const rawEndpoint = process.env.R2_ENDPOINT?.trim()

  const endpoint = rawEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    endpoint,
    region: 'auto',
  }
}

// Module-level cached S3Client instance
let cachedClient: S3Client | null = null
const LOCAL_STORAGE_DIR = path.resolve(process.cwd(), 'uploads')

export function isR2Configured(): boolean {
  if (cachedClient) return true
  const config = getStorageConfig()
  return Boolean(config.accessKeyId && config.secretAccessKey && config.bucketName && config.endpoint)
}

/**
 * Override or inject custom S3Client (primarily for unit test mocking).
 */
export function setStorageClient(client: S3Client | null): void {
  cachedClient = client
}

/**
 * Lazily initializes and returns the S3Client instance.
 * Throws a clean error if credentials or bucket are missing when storage is actually invoked.
 */
export function getS3Client(): S3Client {
  if (cachedClient) {
    return cachedClient
  }

  const config = getStorageConfig()

  if (!config.accessKeyId || !config.secretAccessKey || !config.bucketName || !config.endpoint) {
    throw new Error(
      'Cloudflare R2 storage is not configured. Missing required environment variables (R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_ENDPOINT or R2_ACCOUNT_ID).'
    )
  }

  cachedClient = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  })

  return cachedClient
}

/**
 * Generates an unpredictable staging asset ID and key strictly scoped under the customer's ID.
 */
export function generateStagingKey(userId: string, extension: string): { assetId: string; assetKey: string } {
  const cleanExt = extension.replace(/^\./, '').toLowerCase()
  const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '')
  const assetId = crypto.randomUUID()
  const assetKey = `staging/${cleanUserId}/${assetId}.${cleanExt}`
  return { assetId, assetKey }
}

/**
 * Generates a short-lived presigned PUT URL for direct browser-to-bucket upload.
 */
export async function createPresignedUploadUrl(params: {
  key: string
  contentType: string
  contentLength?: number
  expiresIn?: number
}): Promise<string> {
  if (isR2Configured()) {
    const client = getS3Client()
    const config = getStorageConfig()
    const expiresIn = params.expiresIn ?? 300 // default 5 minutes (short expiration)

    const command = new PutObjectCommand({
      Bucket: config.bucketName,
      Key: params.key,
      ContentType: params.contentType,
      ...(typeof params.contentLength === 'number' ? { ContentLength: params.contentLength } : {}),
    })

    return getSignedUrl(client, command, { expiresIn })
  }

  // Local development storage fallback
  const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`
  return `${baseUrl}/api/uploads/dev-storage/${params.key}`
}

/**
 * Generates a short-lived presigned GET URL for secure temporary download or viewing.
 * Defaults to 120 seconds (2 minutes).
 */
export async function createPresignedDownloadUrl(params: {
  key: string
  expiresIn?: number
  responseContentDisposition?: string
}): Promise<string> {
  if (isR2Configured()) {
    const client = getS3Client()
    const config = getStorageConfig()
    const expiresIn = params.expiresIn ?? 120 // default 2 minutes (short-lived)

    const command = new GetObjectCommand({
      Bucket: config.bucketName,
      Key: params.key,
      ...(params.responseContentDisposition ? { ResponseContentDisposition: params.responseContentDisposition } : {}),
    })

    return getSignedUrl(client, command, { expiresIn })
  }

  // Local development storage fallback
  const baseUrl = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`
  return `${baseUrl}/api/uploads/dev-file/${params.key}`
}

/**
 * Verifies object existence and inspects metadata in R2 using HeadObject.
 */
export async function getObjectMetadata(key: string): Promise<ObjectMetadataResult> {
  if (isR2Configured()) {
    const client = getS3Client()
    const config = getStorageConfig()

    try {
      const command = new HeadObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      })
      const output: HeadObjectCommandOutput = await client.send(command)

      return {
        exists: true,
        contentLength: output.ContentLength,
        contentType: output.ContentType,
        etag: output.ETag,
        lastModified: output.LastModified,
      }
    } catch (err: any) {
      if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
        return { exists: false }
      }
      throw err
    }
  }

  // Local development storage fallback
  try {
    const localPath = path.resolve(LOCAL_STORAGE_DIR, key)
    if (!fs.existsSync(localPath)) {
      return { exists: false }
    }
    const stat = await fs.promises.stat(localPath)
    const ext = path.extname(key).replace(/^\./, '').toLowerCase()
    const mimeMap: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      svg: 'image/svg+xml',
    }
    return {
      exists: true,
      contentLength: stat.size,
      contentType: mimeMap[ext] || 'application/octet-stream',
      etag: `"${stat.mtimeMs.toString(16)}-${stat.size.toString(16)}"`,
      lastModified: stat.mtime,
    }
  } catch (err: any) {
    console.error(`[storageService] Failed to get local metadata for "${key}":`, err?.message || err)
    return { exists: false }
  }
}

/**
 * Deletes an object from storage (e.g. oversized uploads, canceled sessions).
 */
export async function deleteStorageObject(key: string): Promise<boolean> {
  if (isR2Configured()) {
    const client = getS3Client()
    const config = getStorageConfig()

    try {
      const command = new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      })
      await client.send(command)
      return true
    } catch (err: any) {
      console.error(`[storageService] Failed to delete object "${key}":`, err?.message || err)
      return false
    }
  }

  // Local development storage fallback
  try {
    const localPath = path.resolve(LOCAL_STORAGE_DIR, key)
    if (fs.existsSync(localPath)) {
      await fs.promises.unlink(localPath)
    }
    return true
  } catch (err: any) {
    console.error(`[storageService] Failed to delete local file "${key}":`, err?.message || err)
    return false
  }
}

/**
 * Copies an object between storage keys (e.g. promoting from staging to confirmed order).
 */
export async function copyStorageObject(
  sourceKey: string,
  destinationKey: string,
  options?: { abortSignal?: AbortSignal }
): Promise<boolean> {
  if (isR2Configured()) {
    const client = getS3Client()
    const config = getStorageConfig()

    try {
      const command = new CopyObjectCommand({
        Bucket: config.bucketName,
        CopySource: `${config.bucketName}/${sourceKey}`,
        Key: destinationKey,
      })
      await client.send(command, { abortSignal: options?.abortSignal })
      return true
    } catch (err: any) {
      console.error(`[storageService] Failed to copy object from "${sourceKey}" to "${destinationKey}":`, err?.message || err)
      return false
    }
  }

  // Local development storage fallback
  try {
    const src = path.resolve(LOCAL_STORAGE_DIR, sourceKey)
    const dst = path.resolve(LOCAL_STORAGE_DIR, destinationKey)
    if (!fs.existsSync(src)) return false
    await fs.promises.mkdir(path.dirname(dst), { recursive: true })
    await fs.promises.copyFile(src, dst)
    return true
  } catch (err: any) {
    console.error(`[storageService] Failed to copy local file from "${sourceKey}" to "${destinationKey}":`, err?.message || err)
    return false
  }
}

export interface StorageObjectSummary {
  key: string
  size?: number
  lastModified?: Date
  etag?: string
}

export interface ListStorageObjectsResult {
  objects: StorageObjectSummary[]
  continuationToken?: string
  isTruncated: boolean
}

/**
 * Lists objects in storage under a given prefix with pagination.
 */
export async function listStorageObjects(params: {
  prefix: string
  maxKeys?: number
  continuationToken?: string
}): Promise<ListStorageObjectsResult> {
  const client = getS3Client()
  const config = getStorageConfig()

  try {
    const command = new ListObjectsV2Command({
      Bucket: config.bucketName,
      Prefix: params.prefix,
      MaxKeys: params.maxKeys ?? 100,
      ContinuationToken: params.continuationToken,
    })

    const response = await client.send(command)
    const objects: StorageObjectSummary[] = (response.Contents || [])
      .map((obj: any) => ({
        key: obj.Key || '',
        size: obj.Size,
        lastModified: obj.LastModified,
        etag: obj.ETag,
      }))
      .filter((obj: any) => Boolean(obj.key))

    return {
      objects,
      continuationToken: response.NextContinuationToken,
      isTruncated: response.IsTruncated ?? false,
    }
  } catch (err: any) {
    console.error(`[storageService] Failed to list storage objects under prefix "${params.prefix}":`, err?.message || err)
    throw err
  }
}

