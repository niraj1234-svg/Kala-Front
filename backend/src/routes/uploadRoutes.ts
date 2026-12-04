import { Router } from 'express'
import express from 'express'
import { requireAuth } from '../middleware/authMiddleware'
import {
  presignUpload,
  verifyUpload,
  handleDevStoragePut,
  handleDevStorageGet,
} from '../controllers/uploadController'

const uploadRouter = Router()

// Public dev storage endpoints (active for direct browser PUT/GET during local development)
uploadRouter.put('/dev-storage/*', express.raw({ type: '*/*', limit: '15mb' }), handleDevStoragePut)
uploadRouter.get('/dev-file/*', handleDevStorageGet)

// Protected upload API endpoints strictly require verified authentication
uploadRouter.use(requireAuth)

// POST /api/uploads/presign - Generates short-lived presigned PUT URL
uploadRouter.post('/presign', presignUpload)

// POST /api/uploads/verify - Verifies object existence, ownership, and size
uploadRouter.post('/verify', verifyUpload)

export default uploadRouter

