import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { loadEnv, validateEnv, getAllowedOrigins } from './config/env'

// Initialize environment variables once before anything else runs
loadEnv()
import { connectDB } from './config/db'
import { seedProducts } from './config/seed'
import { seedAdmin } from './config/seedAdmin'
import { authLimiter, orderLimiter, reviewLimiter, inquiryLimiter } from './middleware/rateLimiter'
import productRouter from './routes/productRoutes'
import orderRouter from './routes/orderRoutes'
import customRequestRouter from './routes/customRequestRoutes'
import businessRequestRouter from './routes/businessRequestRoutes'
import authRouter from './routes/authRoutes'
import adminOrderRouter from './routes/adminOrderRoutes'
import { adminCustomRequestRouter, adminBusinessRequestRouter } from './routes/adminRequestRoutes'
import adminProductRouter from './routes/adminProductRoutes'
import adminCustomerRouter from './routes/adminCustomerRoutes'
import adminAnalyticsRouter from './routes/adminAnalyticsRoutes'
import adminDashboardRouter from './routes/adminDashboardRoutes'
import adminCouponRouter from './routes/adminCouponRoutes'
import customerCouponRouter from './routes/customerCouponRoutes'
import reviewRouter from './routes/reviewRoutes'
import adminReviewRouter from './routes/adminReviewRoutes'
import paymentRouter from './routes/paymentRoutes'
import cartRouter from './routes/cartRoutes'
import visitorRouter from './routes/visitorRoutes'
import designathonRouter from './routes/designathonRoutes'
import adminDesignathonRouter from './routes/adminDesignathonRoutes'
import vendorRouter from './routes/vendorRoutes'
import adminVendorRouter from './routes/adminVendorRoutes'
import marketplaceRouter from './routes/marketplaceRoutes'
import shopRouter from './routes/shopRoutes'
import adminSettingsRouter from './routes/adminSettingsRoutes'
import uploadRouter from './routes/uploadRoutes'
import shippingRouter from './routes/shippingRoutes'
import adminShippingRouter from './routes/adminShippingRoutes'
import mockShiprocketRouter from './routes/mockShiprocketRoutes'
import { startShiprocketTrackingScheduler } from './services/shiprocketTrackingService'

// Validate required environment configuration at startup
validateEnv()

const app = express()
const PORT = process.env.PORT || 5000
const allowedOrigins = getAllowedOrigins()

// Trust reverse proxy (e.g. AWS ALB, Render, Nginx, Cloudflare) for accurate rate limiting and protocol detection
app.set('trust proxy', 1)

// Production Security Headers via Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
)

// CORS configuration with explicit allowlisting and credentials support
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, Postman, health check)
      if (!origin) {
        return callback(null, true)
      }

      const normalizedOrigin = origin.replace(/\/+$/, '')
      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true)
      }

      // In local development, permit loopback origins on any port allocated by dev servers
      const isProduction = process.env.NODE_ENV === 'production'
      if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin)) {
        return callback(null, true)
      }

      return callback(null, false)
    },
    credentials: true,
  })
)

// Request body size limits to accommodate custom apparel artwork designs and protect against denial-of-service
// Captures rawBody buffer for authoritative cryptographic signature verification (Razorpay webhooks)
app.use(
  express.json({
    limit: '25mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf
    },
  })
)
app.use(express.urlencoded({ extended: true, limit: '25mb' }))

// Health Check Endpoint (Excluded from rate limiting)
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'KALA API is running',
  })
})

// Public & Customer API Routes (Protected by dedicated rate limiters)
app.use('/api/products', productRouter)
app.use('/api/orders', orderLimiter, orderRouter)
app.use('/api/coupons', orderLimiter, customerCouponRouter)
app.use('/api/reviews', reviewLimiter, reviewRouter)
app.use('/api/custom-requests', inquiryLimiter, customRequestRouter)
app.use('/api/business-requests', inquiryLimiter, businessRequestRouter)
app.use('/api/business/inquiries', inquiryLimiter, businessRequestRouter)
app.use('/api/auth', authLimiter, authRouter)
app.use('/api/cart', cartRouter)
app.use('/api/visitors', visitorRouter)
app.use('/api', paymentRouter)
app.use('/api/payment', paymentRouter)
app.use('/api/designathon', designathonRouter)
app.use('/api/vendors', vendorRouter)
app.use('/api/vendor', vendorRouter)
app.use('/api/marketplace', marketplaceRouter)
app.use('/api/shops', shopRouter)
app.use('/api/uploads', uploadRouter)
app.use('/api/shipping', shippingRouter)

// Mock Shiprocket Provider for Localhost Development & Safe E2E Testing
if (process.env.NODE_ENV !== 'production') {
  app.use('/api/mock-shiprocket', mockShiprocketRouter)
}

// Admin Management Routes (Protected by requireAuth + requireAdmin)
app.use('/api/admin/shipping', adminShippingRouter)
app.use('/api/admin/dashboard', adminDashboardRouter)
app.use('/api/admin/orders', adminOrderRouter)
app.use('/api/admin/products', adminProductRouter)
app.use('/api/admin/vendors', adminVendorRouter)
app.use('/api/admin/customers', adminCustomerRouter)
app.use('/api/admin/coupons', adminCouponRouter)
app.use('/api/admin/reviews', adminReviewRouter)
app.use('/api/admin/analytics', adminAnalyticsRouter)
app.use('/api/admin/custom-requests', adminCustomRequestRouter)
app.use('/api/admin/business-requests', adminBusinessRequestRouter)
app.use('/api/admin/designathon', adminDesignathonRouter)
app.use('/api/admin/settings', adminSettingsRouter)


// 404 Handler for Unmatched API Routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: 'API route not found.',
  })
})

// Global Production-Safe Error Handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const isProduction = process.env.NODE_ENV === 'production'
  const statusCode =
    typeof err.status === 'number'
      ? err.status
      : typeof err.statusCode === 'number'
        ? err.statusCode
        : 500

  // Server-side diagnostic log only
  console.error('[Server Error]', err.message || err)

  // Safe client-facing message
  let clientMessage = 'Internal server error.'
  if (err.type === 'entity.parse.failed') {
    clientMessage = 'Invalid JSON in request body.'
  } else if (!isProduction && err.message) {
    clientMessage = err.message
  }

  res.status(statusCode).json({
    success: false,
    message: clientMessage,
    ...(!isProduction && err.stack ? { stack: err.stack } : {}),
  })
})

// Start Server
app.listen(PORT, async () => {
  await connectDB()
  await seedProducts()
  if (process.env.NODE_ENV === 'test') {
    try {
      const { seedTestProduct } = await import('./scripts/seedTestProduct.js')
      await seedTestProduct({ silent: true })
      console.log('[KALA Backend] Test product seeded in kala_integration_test.')
    } catch (seedErr: any) {
      console.warn('[KALA Backend] Test product auto-seed error:', seedErr?.message || seedErr)
    }
  }
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    try {
      await seedAdmin()
    } catch (err: unknown) {
      console.warn('[Admin Seeder] Auto-seed skipped:', err instanceof Error ? err.message : err)
    }
  }
  startShiprocketTrackingScheduler()
  console.log(`[KALA Backend] Server running on port ${PORT}`)
  console.log(`[KALA Backend] Health check:    http://localhost:${PORT}/api/health`)
  console.log(`[KALA Backend] Products API:    http://localhost:${PORT}/api/products`)
  console.log(`[KALA Backend] Orders API:      http://localhost:${PORT}/api/orders`)
  console.log(`[KALA Backend] Custom Req API:  http://localhost:${PORT}/api/custom-requests`)
  console.log(`[KALA Backend] Business API:    http://localhost:${PORT}/api/business-requests`)
  console.log(`[KALA Backend] Auth API:        http://localhost:${PORT}/api/auth`)
  console.log(`[KALA Backend] Payments API:    http://localhost:${PORT}/api/create-order`)
})

export default app
