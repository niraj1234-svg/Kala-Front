import { Router } from 'express'
import {
  getAdminOrders,
  getAdminOrderById,
  getAdminOrderAssets,
  updateAdminOrderStatus,
  updateAdminOrderTracking,
  updateAdminOrderApproval,
  updateAdminOrderTestDesignation,
} from '../controllers/adminOrderController'
import { requireAuth, requireAdmin } from '../middleware/authMiddleware'

export const adminOrderRouter = Router()

// Middleware chain: requireAuth followed by requireAdmin
adminOrderRouter.use(requireAuth, requireAdmin)

// GET /api/admin/orders
adminOrderRouter.get('/', getAdminOrders)

// GET /api/admin/orders/:orderId
adminOrderRouter.get('/:orderId', getAdminOrderById)

// GET /api/admin/orders/:orderId/assets
adminOrderRouter.get('/:orderId/assets', getAdminOrderAssets)

// POST /api/admin/orders/:orderId/approval - Admin Order Review & Approval Workflow
adminOrderRouter.post('/:orderId/approval', updateAdminOrderApproval)

// POST /api/admin/orders/:orderId/test-designation - Admin-only test-order designation
adminOrderRouter.post('/:orderId/test-designation', updateAdminOrderTestDesignation)

// PATCH /api/admin/orders/:orderId/status
adminOrderRouter.patch('/:orderId/status', updateAdminOrderStatus)

// PATCH /api/admin/orders/:orderId/tracking
adminOrderRouter.patch('/:orderId/tracking', updateAdminOrderTracking)

export default adminOrderRouter
