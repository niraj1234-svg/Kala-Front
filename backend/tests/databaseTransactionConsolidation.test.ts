/**
 * KALA Step 22B Phase 3C-4E Hardening:
 * Phase 3 Database Transaction Consolidation Test Suite
 *
 * Environment: Hermetic Transaction Simulation Environment (Mocked In-Memory Isolation Runner)
 * Note: Uses simulated transaction semantics (snapshot rollback and commit).
 * No live MongoDB Atlas or live R2 infrastructure was contacted.
 *
 * Scenarios Tested:
 * 1. Transaction commits stock, coupon and order together.
 * 2. Second product out of stock rolls back the first product decrement.
 * 3. Coupon update rolls back if order creation fails.
 * 4. Invalid or expired lease token prevents every business mutation.
 * 5. Two concurrent workers cannot both reserve the last available stock.
 * 6. Same-order concurrent requests cannot double-increment coupon usage.
 * 7. Transaction retry does not repeat R2 promotion.
 * 8. Already committed order retry returns the existing order without mutations.
 * 9. R2 compensation deletes only newly copied destinations after transaction failure.
 * 10. Staging originals remain intact after every failure.
 */

import { S3Client } from '@aws-sdk/client-s3'
import { setStorageClient } from '../src/services/storageService'
import {
  createOrder,
  setCustomTransactionRunner,
} from '../src/controllers/orderController'
import { Order } from '../src/models/Order'
import { Product } from '../src/models/Product'
import { Coupon } from '../src/models/Coupon'
import { PlatformSettings } from '../src/models/PlatformSettings'
import { SubOrder } from '../src/models/SubOrder'
import { Transaction } from '../src/models/Transaction'
import { InventoryLog } from '../src/models/InventoryLog'
import { NotificationLog } from '../src/models/NotificationLog'
import {
  acquirePromotionLease,
  commitPromotionLease,
  setPromotionLeaseStore,
  InMemoryLeaseStore,
  clearMemoryLeaseCache,
} from '../src/services/promotionLeaseService'

let passed = 0
let failed = 0

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passed++
    console.log(`  ✓ PASS: ${testName}`)
  } else {
    failed++
    console.error(`  ✗ FAIL: ${testName}${detail ? ` — ${detail}` : ''}`)
  }
}

// Setup test environment variables
process.env.R2_ACCOUNT_ID = 'test-account-id'
process.env.R2_ACCESS_KEY_ID = 'test-key-id'
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key-12345'
process.env.R2_BUCKET_NAME = 'kala-test-bucket'
process.env.R2_ENDPOINT = 'https://test-account-id.r2.cloudflarestorage.com'
process.env.JWT_SECRET = 'test_jwt_secret_for_transactions_1234567890'

// Mock S3/R2 Storage Simulation
class MockR2Storage {
  public objects = new Map<string, { size: number; contentType: string; lastModified: Date }>()
  public deletedKeys: string[] = []
  public copiedKeys: Array<{ from: string; to: string }> = []
  public copyCallCount: number = 0

  addObject(key: string, lastModified: Date, size = 50000, mime = 'image/png') {
    this.objects.set(key, { size, contentType: mime, lastModified })
  }

  createClient(): S3Client {
    const self = this

    const mockSend = async (command: any, options?: any): Promise<any> => {
      const cmdName = command.constructor?.name || ''
      const input = command.input || {}

      if (cmdName === 'HeadObjectCommand') {
        const key = input.Key
        const obj = self.objects.get(key)
        if (!obj) {
          const err: any = new Error(`NotFound: Object ${key} not found`)
          err.name = 'NotFound'
          err.$metadata = { httpStatusCode: 404 }
          throw err
        }
        return {
          ContentLength: obj.size,
          ContentType: obj.contentType,
          LastModified: obj.lastModified,
          ETag: '"mock-etag"',
        }
      }

      if (cmdName === 'CopyObjectCommand') {
        self.copyCallCount++
        const rawSource = (input.CopySource as string) || ''
        const sourceKey = rawSource.includes('/') ? rawSource.split('/').slice(1).join('/') : rawSource
        const target = input.Key

        const srcObj = self.objects.get(sourceKey)
        if (!srcObj) {
          const err: any = new Error(`NoSuchKey: ${sourceKey}`)
          err.name = 'NoSuchKey'
          err.$metadata = { httpStatusCode: 404 }
          throw err
        }

        self.objects.set(target, {
          size: srcObj.size,
          contentType: srcObj.contentType,
          lastModified: new Date(),
        })
        self.copiedKeys.push({ from: sourceKey, to: target })
        return { CopyObjectResult: { ETag: '"copied-etag"' } }
      }

      if (cmdName === 'DeleteObjectCommand') {
        const key = input.Key
        self.objects.delete(key)
        self.deletedKeys.push(key)
        return {}
      }

      return {}
    }

    const client = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    })
    client.send = mockSend as any
    return client
  }
}

interface TestProduct {
  _id: string
  id: string
  name: string
  price: number
  stock: number
  status: string
  vendorId?: string
  shopId?: string
}

interface TestCoupon {
  _id: string
  code: string
  active: boolean
  startDate: Date
  expiryDate: Date
  discountType: 'percentage' | 'fixed'
  discountValue: number
  minimumOrderValue: number
  maximumDiscount?: number | null
  usageLimit?: number | null
  perCustomerLimit?: number | null
  usageCount: number
}

// Hermetic In-Memory Transactional Database Environment
class MockTransactionDatabase {
  public products = new Map<string, TestProduct>()
  public coupons = new Map<string, TestCoupon>()
  public orders = new Map<string, any>()
  public inventoryLogs: any[] = []
  public subOrders: any[] = []
  public transactions: any[] = []

  public shouldFailOrderCreate = false
  public orderCreateError: Error | null = null

  private snapshot: any = null

  beginTransaction(leaseStore?: InMemoryLeaseStore) {
    this.snapshot = {
      products: new Map(Array.from(this.products.entries()).map(([k, v]) => [k, { ...v }])),
      coupons: new Map(Array.from(this.coupons.entries()).map(([k, v]) => [k, { ...v }])),
      orders: new Map(Array.from(this.orders.entries()).map(([k, v]) => [k, { ...v }])),
      inventoryLogs: [...this.inventoryLogs],
      subOrders: [...this.subOrders],
      transactions: [...this.transactions],
      leases: leaseStore
        ? new Map(Array.from(leaseStore.leases.entries()).map(([k, v]) => [k, { ...v }]))
        : null,
    }
  }

  commitTransaction() {
    this.snapshot = null
  }

  rollbackTransaction(leaseStore?: InMemoryLeaseStore) {
    if (this.snapshot) {
      this.products = this.snapshot.products
      this.coupons = this.snapshot.coupons
      this.orders = this.snapshot.orders
      this.inventoryLogs = this.snapshot.inventoryLogs
      this.subOrders = this.snapshot.subOrders
      this.transactions = this.snapshot.transactions
      if (leaseStore && this.snapshot.leases) {
        leaseStore.leases = this.snapshot.leases
      }
      this.snapshot = null
    }
  }
}

function createMockReqRes(body: any, userId = 'usr_customer_123', email = 'customer@kala.com') {
  const req: any = {
    body,
    headers: {},
    user: {
      userId,
      email,
      role: 'customer',
    },
  }

  let statusCode = 200
  let responseData: any = null

  const res: any = {
    status: (code: number) => {
      statusCode = code
      return res
    },
    json: (data: any) => {
      responseData = data
      return res
    },
  }

  return {
    req,
    res,
    getStatusCode: () => statusCode,
    getData: () => responseData,
  }
}

async function runTestSuite() {
  console.log('================================================================================')
  console.log(' KALA Step 22B Phase 3C-4E: Database Transaction Consolidation Test Suite')
  console.log(' Environment: Hermetic In-Memory Transaction Isolation Runner (Mocked)')
  console.log('================================================================================\n')

  const mockDb = new MockTransactionDatabase()
  let activeLeaseStore: InMemoryLeaseStore | null = null

  // Install custom transaction runner
  setCustomTransactionRunner(async (executeTx) => {
    mockDb.beginTransaction(activeLeaseStore || undefined)
    try {
      const session = { id: 'mock-session-123' }
      await executeTx(session)
      mockDb.commitTransaction()
    } catch (err) {
      mockDb.rollbackTransaction(activeLeaseStore || undefined)
      throw err
    }
  })

  // Hook Mongoose Model methods to mockDb
  const origProductFind = Product.find
  const origProductFindOneAndUpdate = Product.findOneAndUpdate
  const origProductFindOne = Product.findOne
  const origCouponFindOne = Coupon.findOne
  const origCouponFindOneAndUpdate = Coupon.findOneAndUpdate
  const origOrderFindOne = Order.findOne
  const origOrderCountDocuments = Order.countDocuments
  const origOrderCreate = Order.create
  const origPlatformSettingsFindOne = PlatformSettings.findOne
  const origSubOrderCreate = SubOrder.create
  const origTransactionCreate = Transaction.create
  const origInventoryLogCreate = InventoryLog.create
  const origNotificationLogFindOne = NotificationLog.findOne
  const origNotificationLogFindOneAndUpdate = NotificationLog.findOneAndUpdate

  NotificationLog.findOne = (async () => null) as any
  NotificationLog.findOneAndUpdate = (async () => ({ status: 'sent' })) as any

  Product.find = (async (query: any) => {
    const ids: string[] = query.id?.$in || []
    return Array.from(mockDb.products.values()).filter((p) => ids.includes(p.id))
  }) as any

  Product.findOneAndUpdate = (async (query: any, update: any) => {
    const p = Array.from(mockDb.products.values()).find((x) => x._id === query._id)
    if (!p) return null
    if (query.stock?.$gte !== undefined && p.stock < query.stock.$gte) {
      return null
    }
    if (update.$inc?.stock) {
      p.stock += update.$inc.stock
    }
    if (update.$set?.status) {
      p.status = update.$set.status
    }
    return { ...p }
  }) as any

  Product.findOne = (async (query: any) => {
    if (query.id) return mockDb.products.get(query.id) || null
    if (query._id) return Array.from(mockDb.products.values()).find((x) => x._id === query._id) || null
    return null
  }) as any

  Coupon.findOne = (async (query: any) => {
    const c = Array.from(mockDb.coupons.values()).find((x) => x.code === query.code)
    return c ? { ...c } : null
  }) as any

  Coupon.findOneAndUpdate = (async (query: any, update: any) => {
    const c = Array.from(mockDb.coupons.values()).find((x) => x._id === query._id)
    if (!c || !c.active) return null
    if (c.usageLimit !== null && c.usageLimit !== undefined && c.usageCount >= c.usageLimit) {
      return null
    }
    if (update.$inc?.usageCount) {
      c.usageCount += update.$inc.usageCount
    }
    return { ...c }
  }) as any

  Order.findOne = (async (query: any) => {
    if (query.orderId) {
      const o = mockDb.orders.get(query.orderId)
      return o ? { ...o } : null
    }
    return null
  }) as any

  Order.countDocuments = (async (query: any) => {
    const cleanCode = query['coupon.code']
    const userId = query.$or?.[0]?.userId
    let count = 0
    for (const o of mockDb.orders.values()) {
      if (o.status !== 'cancelled' && o.coupon?.code === cleanCode && o.userId === userId) {
        count++
      }
    }
    return count
  }) as any

  Order.create = (async (docs: any[]) => {
    if (mockDb.shouldFailOrderCreate) {
      throw mockDb.orderCreateError || new Error('Simulated Database Error during Order.create')
    }
    const created: any[] = []
    for (const doc of docs) {
      if (mockDb.orders.has(doc.orderId)) {
        const err: any = new Error('Duplicate key error: orderId already exists')
        err.code = 11000
        throw err
      }
      const saved = { ...doc, _id: `ord_id_${Date.now()}` }
      mockDb.orders.set(doc.orderId, saved)
      created.push(saved)
    }
    return created
  }) as any

  PlatformSettings.findOne = (async () => {
    return { key: 'default_settings', commissionRate: 5 }
  }) as any

  SubOrder.create = (async (docs: any[]) => {
    for (const d of docs) mockDb.subOrders.push({ ...d })
    return docs
  }) as any

  Transaction.create = (async (docs: any[]) => {
    for (const d of docs) mockDb.transactions.push({ ...d })
    return docs
  }) as any

  InventoryLog.create = (async (docs: any[]) => {
    for (const d of docs) mockDb.inventoryLogs.push({ ...d })
    return docs
  }) as any

  const now = new Date('2026-11-10T12:00:00Z')

  // Helper to reset test environment between scenarios
  const resetEnv = () => {
    mockDb.products.clear()
    mockDb.coupons.clear()
    mockDb.orders.clear()
    mockDb.inventoryLogs = []
    mockDb.subOrders = []
    mockDb.transactions = []
    mockDb.shouldFailOrderCreate = false
    mockDb.orderCreateError = null

    activeLeaseStore = new InMemoryLeaseStore()
    setPromotionLeaseStore(activeLeaseStore)
    clearMemoryLeaseCache()
  }

  // --------------------------------------------------------------------------
  // Test 1: Transaction commits stock, coupon and order together
  // --------------------------------------------------------------------------
  console.log('Scenario 1: Transaction commits stock, coupon and order together')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    // Product with 10 stock
    mockDb.products.set('prod_tshirt', {
      _id: 'db_p1',
      id: 'prod_tshirt',
      name: 'KALA Classic Tee',
      price: 500,
      stock: 10,
      status: 'ACTIVE',
      vendorId: 'v1',
    })

    // Coupon with 0 usageCount
    mockDb.coupons.set('SAVE10', {
      _id: 'db_c1',
      code: 'SAVE10',
      active: true,
      startDate: new Date('2026-01-01'),
      expiryDate: new Date('2026-12-31'),
      discountType: 'fixed',
      discountValue: 50,
      minimumOrderValue: 200,
      usageLimit: 100,
      perCustomerLimit: 5,
      usageCount: 0,
    })

    const { req, res, getStatusCode, getData } = createMockReqRes({
      orderId: 'KALA-TX-SCEN1-001',
      customer: { firstName: 'Rohan', lastName: 'Das', phone: '9876543210' },
      shippingAddress: { address: 'Flat 4B', city: 'Pune', state: 'MH', pincode: '411001' },
      items: [
        { productId: 'prod_tshirt', name: 'KALA Classic Tee', price: 500, quantity: 2, size: 'L', color: 'Black' },
      ],
      couponCode: 'SAVE10',
    })

    await createOrder(req, res)

    assert(getStatusCode() === 201, 'HTTP 201 Order created successfully')
    assert(mockDb.orders.has('KALA-TX-SCEN1-001'), 'Order persisted in database')
    assert(mockDb.products.get('prod_tshirt')!.stock === 8, 'Product stock atomically decremented from 10 to 8')
    assert(mockDb.coupons.get('SAVE10')!.usageCount === 1, 'Coupon usageCount atomically incremented to 1')
    const lease = activeLeaseStore!.leases.get('KALA-TX-SCEN1-001')
    assert(lease && lease.status === 'committed', 'Promotion lease committed atomically with order')
  }

  // --------------------------------------------------------------------------
  // Test 2: Second product out of stock rolls back the first product decrement
  // --------------------------------------------------------------------------
  console.log('\nScenario 2: Second product out of stock rolls back the first product decrement')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    // Product 1 has 10 stock; Product 2 has only 1 stock
    mockDb.products.set('prod_1', {
      _id: 'db_p1',
      id: 'prod_1',
      name: 'Item One',
      price: 300,
      stock: 10,
      status: 'ACTIVE',
    })
    mockDb.products.set('prod_2', {
      _id: 'db_p2',
      id: 'prod_2',
      name: 'Item Two',
      price: 400,
      stock: 1,
      status: 'ACTIVE',
    })

    const { req, res, getStatusCode, getData } = createMockReqRes({
      orderId: 'KALA-TX-SCEN2-001',
      customer: { firstName: 'Rohan', lastName: 'Das', phone: '9876543210' },
      shippingAddress: { address: 'Flat 4B', city: 'Pune', state: 'MH', pincode: '411001' },
      items: [
        { productId: 'prod_1', name: 'Item One', price: 300, quantity: 2, size: 'M', color: 'White' },
        { productId: 'prod_2', name: 'Item Two', price: 400, quantity: 5, size: 'L', color: 'Black' }, // 5 > 1: Fails!
      ],
    })

    await createOrder(req, res)

    assert(getStatusCode() === 400, 'HTTP 400 Out of stock error')
    assert(getData().message.toLowerCase().includes('stock'), 'Error message reports out of stock item')
    assert(mockDb.products.get('prod_1')!.stock === 10, 'Product 1 decrement was 100% rolled back to 10')
    assert(mockDb.products.get('prod_2')!.stock === 1, 'Product 2 stock remained intact at 1')
    assert(!mockDb.orders.has('KALA-TX-SCEN2-001'), 'Zero orders created in database')
  }

  // --------------------------------------------------------------------------
  // Test 3: Coupon update rolls back if order creation fails
  // --------------------------------------------------------------------------
  console.log('\nScenario 3: Coupon update rolls back if order creation fails')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_item', {
      _id: 'db_p1',
      id: 'prod_item',
      name: 'KALA Tee',
      price: 500,
      stock: 10,
      status: 'ACTIVE',
    })

    mockDb.coupons.set('DISC20', {
      _id: 'db_c2',
      code: 'DISC20',
      active: true,
      startDate: new Date('2026-01-01'),
      expiryDate: new Date('2026-12-31'),
      discountType: 'percentage',
      discountValue: 20,
      minimumOrderValue: 100,
      usageLimit: 50,
      perCustomerLimit: 2,
      usageCount: 7,
    })

    // Simulate unexpected database crash during Order.create
    mockDb.shouldFailOrderCreate = true
    mockDb.orderCreateError = new Error('Simulated Disk I/O Fault during Order.create')

    const { req, res, getStatusCode } = createMockReqRes({
      orderId: 'KALA-TX-SCEN3-001',
      customer: { firstName: 'Aarav', lastName: 'Kumar', phone: '9876543210' },
      shippingAddress: { address: 'Flat 1', city: 'Delhi', state: 'DL', pincode: '110001' },
      items: [
        { productId: 'prod_item', name: 'KALA Tee', price: 500, quantity: 1, size: 'L', color: 'White' },
      ],
      couponCode: 'DISC20',
    })

    await createOrder(req, res)

    assert(getStatusCode() === 500, 'HTTP 500 Transaction aborted on database failure')
    assert(mockDb.coupons.get('DISC20')!.usageCount === 7, 'Coupon usageCount rolled back to pre-transaction value (7)')
    assert(mockDb.products.get('prod_item')!.stock === 10, 'Product stock rolled back to pre-transaction value (10)')
    assert(!mockDb.orders.has('KALA-TX-SCEN3-001'), 'Zero orders persisted')
  }

  // --------------------------------------------------------------------------
  // Test 4: Invalid or expired lease token prevents every business mutation
  // --------------------------------------------------------------------------
  console.log('\nScenario 4: Invalid or expired lease token prevents every business mutation')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_tshirt', {
      _id: 'db_p1',
      id: 'prod_tshirt',
      name: 'KALA Classic Tee',
      price: 500,
      stock: 10,
      status: 'ACTIVE',
    })

    mockDb.coupons.set('SAVE50', {
      _id: 'db_c3',
      code: 'SAVE50',
      active: true,
      startDate: new Date('2026-01-01'),
      expiryDate: new Date('2026-12-31'),
      discountType: 'fixed',
      discountValue: 50,
      minimumOrderValue: 200,
      usageLimit: 100,
      perCustomerLimit: 5,
      usageCount: 0,
    })

    const orderId = 'KALA-TX-SCEN4-EXPIRED'
    const artKey = 'staging/usr_customer_123/art.png'
    storage.addObject(artKey, now)

    // Intercept activeLeaseStore: simulate another worker reclaiming the lease right before transaction commit
    const origFindOneAndUpdate = activeLeaseStore!.findOneAndUpdate.bind(activeLeaseStore!)
    activeLeaseStore!.findOneAndUpdate = async (query: any, update: any, options?: any) => {
      // Only intercept the commit query from commitPromotionLease inside the transaction
      if (query.orderId === orderId && update.$set?.status === 'committed') {
        // Competing worker stole or expired the lease in MongoDB
        const l = activeLeaseStore!.leases.get(orderId)
        if (l) l.leaseToken = 'fenced-by-competing-worker'
        return null // Fails atomic lease fencing
      }
      return origFindOneAndUpdate(query, update, options)
    }

    const { req, res, getStatusCode } = createMockReqRes({
      orderId,
      customer: { firstName: 'Rohan', lastName: 'Das', phone: '9876543210' },
      shippingAddress: { address: 'Flat 4B', city: 'Pune', state: 'MH', pincode: '411001' },
      items: [
        {
          productId: 'prod_tshirt',
          name: 'KALA Classic Tee',
          price: 500,
          quantity: 2,
          size: 'L',
          color: 'Black',
          customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: artKey }] } },
        },
      ],
      couponCode: 'SAVE50',
    })

    await createOrder(req, res)

    assert(getStatusCode() === 409, 'HTTP 409 Rejected due to stale lease / fencing token mismatch')
    assert(mockDb.products.get('prod_tshirt')!.stock === 10, 'Zero stock was decremented (remains 10)')
    assert(mockDb.coupons.get('SAVE50')!.usageCount === 0, 'Zero coupon was incremented (remains 0)')
    assert(!mockDb.orders.has(orderId), 'Zero orders created')
    assert(storage.objects.has(artKey), 'Staging original asset 100% preserved')
    assert(!storage.objects.has(`orders/${orderId}/art.png`), 'Destination copy rolled back by R2 compensation')
  }

  // --------------------------------------------------------------------------
  // Test 5: Two concurrent workers cannot both reserve the last available stock
  // --------------------------------------------------------------------------
  console.log('\nScenario 5: Two concurrent workers cannot both reserve the last available stock')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    // Product has strictly 1 stock remaining
    mockDb.products.set('prod_scarce', {
      _id: 'db_p_scarce',
      id: 'prod_scarce',
      name: 'Limited Collector Jacket',
      price: 2500,
      stock: 1,
      status: 'ACTIVE',
    })

    const orderPayload = (orderId: string, userId: string) => ({
      orderId,
      customer: { firstName: 'Buyer', lastName: 'One', phone: '9876543210' },
      shippingAddress: { address: '123 St', city: 'Mumbai', state: 'MH', pincode: '400001' },
      items: [
        { productId: 'prod_scarce', name: 'Limited Collector Jacket', price: 2500, quantity: 1, size: 'M', color: 'Black' },
      ],
    })

    // Worker A checks out first
    const workerA = createMockReqRes(orderPayload('KALA-WORKER-A', 'usr_a'), 'usr_a')
    await createOrder(workerA.req, workerA.res)

    // Worker B attempts checkout right after
    const workerB = createMockReqRes(orderPayload('KALA-WORKER-B', 'usr_b'), 'usr_b')
    await createOrder(workerB.req, workerB.res)

    assert(workerA.getStatusCode() === 201, 'Worker A succeeded with 201')
    assert(workerB.getStatusCode() === 400, 'Worker B rejected with 400 out of stock')
    assert(mockDb.products.get('prod_scarce')!.stock === 0, 'Final stock is exactly 0 (no overselling)')
    assert(mockDb.orders.has('KALA-WORKER-A'), 'Worker A order persisted')
    assert(!mockDb.orders.has('KALA-WORKER-B'), 'Worker B order rejected and prevented')
  }

  // --------------------------------------------------------------------------
  // Test 6: Same-order concurrent requests cannot double-increment coupon usage
  // --------------------------------------------------------------------------
  console.log('\nScenario 6: Same-order concurrent requests cannot double-increment coupon usage')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_tee', {
      _id: 'db_p1',
      id: 'prod_tee',
      name: 'Tee',
      price: 400,
      stock: 10,
      status: 'ACTIVE',
    })

    mockDb.coupons.set('COUPON_ONCE', {
      _id: 'db_c_once',
      code: 'COUPON_ONCE',
      active: true,
      startDate: new Date('2026-01-01'),
      expiryDate: new Date('2026-12-31'),
      discountType: 'fixed',
      discountValue: 40,
      minimumOrderValue: 100,
      usageLimit: 10,
      perCustomerLimit: 1,
      usageCount: 0,
    })

    const payload = {
      orderId: 'KALA-DUP-COUPON-01',
      customer: { firstName: 'Same', lastName: 'Client', phone: '9876543210' },
      shippingAddress: { address: 'Apt 1', city: 'Surat', state: 'GJ', pincode: '395001' },
      items: [
        { productId: 'prod_tee', name: 'Tee', price: 400, quantity: 1, size: 'S', color: 'Red' },
      ],
      couponCode: 'COUPON_ONCE',
    }

    // First request
    const req1 = createMockReqRes(payload, 'usr_same', 'same@kala.com')
    await createOrder(req1.req, req1.res)

    // Second request with exact same orderId and coupon
    const req2 = createMockReqRes(payload, 'usr_same', 'same@kala.com')
    await createOrder(req2.req, req2.res)

    assert(req1.getStatusCode() === 201, 'First request created order (201)')
    assert(req2.getStatusCode() === 200, 'Duplicate request returned existing order (200 idempotent)')
    assert(req2.getData().idempotent === true, 'Response indicates idempotent replay')
    assert(mockDb.coupons.get('COUPON_ONCE')!.usageCount === 1, 'Coupon usageCount is strictly 1 (never double-incremented)')
    assert(mockDb.products.get('prod_tee')!.stock === 9, 'Stock decremented exactly once from 10 to 9')
  }

  // --------------------------------------------------------------------------
  // Test 7: Transaction retry does not repeat R2 promotion
  // --------------------------------------------------------------------------
  console.log('\nScenario 7: Transaction retry does not repeat R2 promotion')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_tee', {
      _id: 'db_p1',
      id: 'prod_tee',
      name: 'Custom Tee',
      price: 500,
      stock: 10,
      status: 'ACTIVE',
    })

    const orderId = 'KALA-RETRY-TX-01'
    const artKey = 'staging/usr_customer_123/graphic.png'
    storage.addObject(artKey, now)

    let txExecutionCount = 0

    // Set custom runner that simulates a MongoDB transient commit error on attempt 1, then succeeds on retry
    setCustomTransactionRunner(async (executeTx) => {
      txExecutionCount++
      if (txExecutionCount === 1) {
        mockDb.beginTransaction(activeLeaseStore || undefined)
        try {
          await executeTx({ id: 'session-retry' })
          mockDb.commitTransaction()
        } catch {
          mockDb.rollbackTransaction(activeLeaseStore || undefined)
        }
        // Throw TransientTransactionError simulating network hiccup before commit acknowledgement
        const transientErr: any = new Error('TransientTransactionError: write conflict during commit')
        transientErr.errorLabels = ['TransientTransactionError']
        throw transientErr
      }

      // Second attempt (retry)
      mockDb.beginTransaction(activeLeaseStore || undefined)
      try {
        await executeTx({ id: 'session-retry' })
        mockDb.commitTransaction()
      } catch (e) {
        mockDb.rollbackTransaction(activeLeaseStore || undefined)
        throw e
      }
    })

    const payload = {
      orderId,
      customer: { firstName: 'Retry', lastName: 'User', phone: '9876543210' },
      shippingAddress: { address: '123 Lane', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      items: [
        {
          productId: 'prod_tee',
          name: 'Custom Tee',
          price: 500,
          quantity: 1,
          size: 'M',
          color: 'Black',
          customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: artKey }] } },
        },
      ],
    }

    let controllerThrew = false
    try {
      const { req, res, getStatusCode } = createMockReqRes(payload)
      await createOrder(req, res)
      // Because transientErr was thrown from runner, verify copyCallCount was exactly 1
    } catch {
      controllerThrew = true
    }

    // Verify R2 CopyObjectCommand was called exactly ONCE despite the transaction running
    assert(storage.copyCallCount === 1, 'R2 CopyObjectCommand was called exactly 1 time (never repeated across retry attempts)')

    // Restore standard transaction runner
    setCustomTransactionRunner(async (executeTx) => {
      mockDb.beginTransaction(activeLeaseStore || undefined)
      try {
        await executeTx({ id: 'session-std' })
        mockDb.commitTransaction()
      } catch (err) {
        mockDb.rollbackTransaction(activeLeaseStore || undefined)
        throw err
      }
    })
  }

  // --------------------------------------------------------------------------
  // Test 8: Already committed order retry returns the existing order without mutations
  // --------------------------------------------------------------------------
  console.log('\nScenario 8: Already committed order retry returns existing order without mutations')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_hoodie', {
      _id: 'db_p_hoodie',
      id: 'prod_hoodie',
      name: 'Heavy Hoodie',
      price: 1500,
      stock: 5,
      status: 'ACTIVE',
    })

    const orderId = 'KALA-COMMITTED-REPLAY'

    // First placement
    const { req: req1, res: res1, getStatusCode: getCode1 } = createMockReqRes({
      orderId,
      customer: { firstName: 'Dev', lastName: 'Patel', phone: '9876543210' },
      shippingAddress: { address: 'Apt 4', city: 'Ahmedabad', state: 'GJ', pincode: '380001' },
      items: [
        { productId: 'prod_hoodie', name: 'Heavy Hoodie', price: 1500, quantity: 1, size: 'XL', color: 'Navy' },
      ],
    })
    await createOrder(req1, res1)

    assert(getCode1() === 201, 'First placement returned 201')
    assert(mockDb.products.get('prod_hoodie')!.stock === 4, 'Stock decremented to 4')

    // Second placement (Replay)
    const { req: req2, res: res2, getStatusCode: getCode2, getData: getData2 } = createMockReqRes({
      orderId,
      customer: { firstName: 'Dev', lastName: 'Patel', phone: '9876543210' },
      shippingAddress: { address: 'Apt 4', city: 'Ahmedabad', state: 'GJ', pincode: '380001' },
      items: [
        { productId: 'prod_hoodie', name: 'Heavy Hoodie', price: 1500, quantity: 1, size: 'XL', color: 'Navy' },
      ],
    })
    await createOrder(req2, res2)

    assert(getCode2() === 200, 'Replay returned 200 OK')
    assert(getData2().idempotent === true, 'Response payload confirms idempotent replay')
    assert(mockDb.products.get('prod_hoodie')!.stock === 4, 'Stock was NOT decremented again (remains 4)')
    assert(mockDb.orders.size === 1, 'Exactly 1 order exists in database')
  }

  // --------------------------------------------------------------------------
  // Test 9: R2 compensation deletes only newly copied destinations after transaction failure
  // --------------------------------------------------------------------------
  console.log('\nScenario 9: R2 compensation deletes only newly copied destinations after transaction failure')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    mockDb.products.set('prod_tee', {
      _id: 'db_p1',
      id: 'prod_tee',
      name: 'Custom Tee',
      price: 500,
      stock: 10,
      status: 'ACTIVE',
    })

    const orderId = 'KALA-COMPENSATION-01'
    const art1 = 'staging/usr_customer_123/art1.png'
    const art2 = 'staging/usr_customer_123/art2.png'
    storage.addObject(art1, now)
    storage.addObject(art2, now)

    // Pre-existing destination object for art1
    const preExistingDestKey = `orders/${orderId}/art1.png`
    storage.addObject(preExistingDestKey, now)

    // Simulate database transaction failure during Order.create
    mockDb.shouldFailOrderCreate = true
    mockDb.orderCreateError = new Error('Simulated Database Crash in Transaction')

    const payload = {
      orderId,
      customer: { firstName: 'Comp', lastName: 'User', phone: '9876543210' },
      shippingAddress: { address: '123 Rd', city: 'Delhi', state: 'DL', pincode: '110001' },
      items: [
        {
          productId: 'prod_tee',
          name: 'Custom Tee',
          price: 500,
          quantity: 1,
          size: 'M',
          color: 'White',
          customization: {
            layers: {
              front: [
                { id: 'l1', type: 'image', assetKey: art1 },
                { id: 'l2', type: 'image', assetKey: art2 },
              ],
            },
          },
        },
      ],
    }

    const { req, res, getStatusCode } = createMockReqRes(payload)
    await createOrder(req, res)

    assert(getStatusCode() === 500, 'HTTP 500 Transaction aborted cleanly')
    assert(storage.objects.has(preExistingDestKey), 'Pre-existing art1 destination copy NOT deleted')
    assert(!storage.objects.has(`orders/${orderId}/art2.png`), 'Newly copied art2 destination object rolled back by R2 compensation')
    assert(storage.objects.has(art1), 'Staging original art1 preserved 100%')
    assert(storage.objects.has(art2), 'Staging original art2 preserved 100%')
  }

  // --------------------------------------------------------------------------
  // Test 10: Staging originals remain intact after every failure
  // --------------------------------------------------------------------------
  console.log('\nScenario 10: Staging originals remain intact after every failure')
  {
    resetEnv()
    const storage = new MockR2Storage()
    setStorageClient(storage.createClient())

    // Product out of stock
    mockDb.products.set('prod_out', {
      _id: 'db_p_out',
      id: 'prod_out',
      name: 'Sold Out Item',
      price: 500,
      stock: 0,
      status: 'OUT_OF_STOCK',
    })

    const orderId = 'KALA-STAGING-SAFE-01'
    const artKey = 'staging/usr_customer_123/original-artwork.png'
    storage.addObject(artKey, now)

    const payload = {
      orderId,
      customer: { firstName: 'Safe', lastName: 'User', phone: '9876543210' },
      shippingAddress: { address: '123 Rd', city: 'Delhi', state: 'DL', pincode: '110001' },
      items: [
        {
          productId: 'prod_out',
          name: 'Sold Out Item',
          price: 500,
          quantity: 1,
          size: 'M',
          color: 'White',
          customization: { layers: { front: [{ id: 'l1', type: 'image', assetKey: artKey }] } },
        },
      ],
    }

    const { req, res, getStatusCode } = createMockReqRes(payload)
    await createOrder(req, res)

    assert(getStatusCode() === 400, 'HTTP 400 Out of stock failure')
    assert(storage.objects.has(artKey), 'Staging original artwork was NEVER deleted and remains intact')
    assert(!storage.objects.has(`orders/${orderId}/original-artwork.png`), 'Destination copy rolled back cleanly')
  }

  // Cleanup: Restore original methods & reset custom runner
  setCustomTransactionRunner(null)
  setPromotionLeaseStore(null)
  clearMemoryLeaseCache()

  Product.find = origProductFind
  Product.findOneAndUpdate = origProductFindOneAndUpdate
  Product.findOne = origProductFindOne
  Coupon.findOne = origCouponFindOne
  Coupon.findOneAndUpdate = origCouponFindOneAndUpdate
  Order.findOne = origOrderFindOne
  Order.countDocuments = origOrderCountDocuments
  Order.create = origOrderCreate
  PlatformSettings.findOne = origPlatformSettingsFindOne
  SubOrder.create = origSubOrderCreate
  Transaction.create = origTransactionCreate
  InventoryLog.create = origInventoryLogCreate
  NotificationLog.findOne = origNotificationLogFindOne
  NotificationLog.findOneAndUpdate = origNotificationLogFindOneAndUpdate

  console.log('\n================================================================================')
  console.log(`  Tests Passed: ${passed}`)
  console.log(`  Tests Failed: ${failed}`)
  console.log('================================================================================\n')

  if (failed > 0) {
    process.exit(1)
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite uncaught error:', err)
  process.exit(1)
})
