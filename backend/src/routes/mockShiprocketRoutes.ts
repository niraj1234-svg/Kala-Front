import { Router, Request, Response } from 'express'

export const mockShiprocketRouter = Router()

// Middleware to mark all responses as Mock Provider
mockShiprocketRouter.use((_req, res, next) => {
  res.setHeader('X-Shiprocket-Provider', 'Mock-Localhost-Sandbox')
  next()
})

// 1. Authentication: POST /auth/login
mockShiprocketRouter.post('/auth/login', (req: Request, res: Response) => {
  const { email } = req.body
  const exp = Math.floor(Date.now() / 1000) + 86400 // 24 hours
  // Generate mock JWT token with valid exp
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'mock_shiprocket_user',
      email: email || 'shipping@kala.com',
      exp,
    })
  ).toString('base64url')
  const token = `${header}.${payload}.mock_local_signature`

  res.status(200).json({
    token,
    first_name: 'KALA',
    last_name: 'Logistics',
    company_name: 'KALA Apparel',
    message: '[MOCK SHIPROCKET] Authenticated successfully in local sandbox mode',
  })
})

// 2. Courier Serviceability: GET /courier/serviceability/
mockShiprocketRouter.get('/courier/serviceability/', (req: Request, res: Response) => {
  const deliveryPincode = String(req.query.delivery_postcode || '')
  const weight = Number(req.query.weight || 0.5)

  if (!/^\d{6}$/.test(deliveryPincode)) {
    res.status(422).json({
      status: 422,
      message: '[MOCK SHIPROCKET] Invalid postal code',
    })
    return
  }

  // Realistic mock couriers
  res.status(200).json({
    status: 200,
    data: {
      available_courier_companies: [
        {
          courier_company_id: 24,
          courier_name: 'Delhivery Surface',
          rate: Math.round(50 + weight * 30),
          etd: '2-4 days',
          estimated_delivery_days: 3,
          is_surface: true,
          pickup_performance: 95,
          delivery_performance: 94,
          call_courier: false,
        },
        {
          courier_company_id: 10,
          courier_name: 'Blue Dart Air',
          rate: Math.round(90 + weight * 40),
          etd: '1-2 days',
          estimated_delivery_days: 2,
          is_surface: false,
          pickup_performance: 98,
          delivery_performance: 97,
          call_courier: false,
        },
        {
          courier_company_id: 14,
          courier_name: 'Ecom Express',
          rate: Math.round(45 + weight * 25),
          etd: '3-5 days',
          estimated_delivery_days: 4,
          is_surface: true,
          pickup_performance: 92,
          delivery_performance: 90,
          call_courier: false,
        },
      ],
    },
    message: '[MOCK SHIPROCKET] Serviceability fetched successfully',
  })
})

// 3. Create Adhoc Order: POST /orders/create/adhoc
mockShiprocketRouter.post('/orders/create/adhoc', (req: Request, res: Response) => {
  const { order_id, pickup_location, billing_customer_name, billing_pincode } = req.body

  if (!order_id) {
    res.status(400).json({
      status_code: 400,
      message: '[MOCK SHIPROCKET] Missing order_id',
    })
    return
  }

  const mockShiprocketOrderId = 980000000 + Math.floor(Math.random() * 900000)
  const mockShipmentId = 870000000 + Math.floor(Math.random() * 900000)

  res.status(200).json({
    order_id: mockShiprocketOrderId,
    shipment_id: mockShipmentId,
    status: 'NEW',
    status_code: 1,
    channel_order_id: order_id,
    pickup_location: pickup_location || 'work',
    customer_name: billing_customer_name,
    pincode: billing_pincode,
    message: '[MOCK SHIPROCKET] Order created successfully in local sandbox',
  })
})

// 4. Assign AWB: POST /courier/assign/awb
mockShiprocketRouter.post('/courier/assign/awb', (req: Request, res: Response) => {
  const { shipment_id, courier_id } = req.body
  const awbCode = '14' + String(Math.floor(1000000000 + Math.random() * 9000000000))
  const courierName = courier_id === 10 ? 'Blue Dart Air' : 'Delhivery Surface'

  res.status(200).json({
    response: {
      data: {
        awb_code: awbCode,
        courier_company_id: courier_id || 24,
        courier_name: courierName,
        shipment_id: shipment_id || 870123456,
        awb_code_status: 1,
      },
    },
    message: '[MOCK SHIPROCKET] AWB assigned successfully in local sandbox',
  })
})

// 5. Generate Shipping Label: POST /courier/generate/label
mockShiprocketRouter.post('/courier/generate/label', (req: Request, res: Response) => {
  const shipmentId = (req.body.shipment_id && req.body.shipment_id[0]) || '870123456'
  res.status(200).json({
    label_created: 1,
    label_url: `http://localhost:5000/api/mock-shiprocket/label/${shipmentId}.pdf`,
    message: '[MOCK SHIPROCKET] Shipping label generated successfully in local sandbox',
  })
})

// 6. Generate Invoice: POST /orders/print/invoice and fallback /courier/generate/invoice
mockShiprocketRouter.post(['/orders/print/invoice', '/courier/generate/invoice'], (req: Request, res: Response) => {
  const id = (req.body.ids && req.body.ids[0]) || '870123456'
  res.status(200).json({
    is_invoice_created: true,
    invoice_url: `http://localhost:5000/api/mock-shiprocket/invoice/${id}.pdf`,
    message: '[MOCK SHIPROCKET] Invoice generated successfully in local sandbox',
  })
})

// 7. Schedule Pickup: POST /courier/generate/pickup and fallback /orders/address/pickup
mockShiprocketRouter.post(['/courier/generate/pickup', '/orders/address/pickup'], (req: Request, res: Response) => {
  const dateStr = new Date(Date.now() + 86400000).toISOString().split('T')[0]
  const token = `PU-MOCK-${Math.floor(100000 + Math.random() * 900000)}`
  res.status(200).json({
    pickup_status: 1,
    response: {
      pickup_scheduled_date: dateStr,
      pickup_token_number: token,
      data: 'Pickup scheduled successfully in local sandbox',
    },
    message: '[MOCK SHIPROCKET] Pickup scheduled successfully',
  })
})

// 8. Track by AWB: GET /courier/track/awb/:awb
mockShiprocketRouter.get('/courier/track/awb/:awb', (req: Request, res: Response) => {
  const awb = req.params.awb
  res.status(200).json({
    tracking_data: {
      track_status: 1,
      shipment_status: 3,
      shipment_track: [
        {
          id: 870123456,
          awb_code: awb,
          current_status: 'PICKED UP',
          courier_name: 'Delhivery Surface',
          origin: 'Bilaspur',
          destination: 'Bilaspur',
          scans: [
            {
              date: '2026-11-23 18:00:00',
              status: 'Manifest Generated',
              activity: 'Order manifested at KALA Fulfillment Center (work - Bilaspur)',
              location: 'Bilaspur Hub (495004)',
            },
            {
              date: '2026-11-23 19:30:00',
              status: 'Picked Up',
              activity: 'Package picked up by courier partner',
              location: 'Bilaspur Hub (495004)',
            },
            {
              date: '2026-11-24 09:15:00',
              status: 'In Transit',
              activity: 'Shipment connected to main distribution center',
              location: 'Raipur Processing Center',
            },
          ],
        },
      ],
    },
    message: '[MOCK SHIPROCKET] Live tracking fetched successfully',
  })
})

// Mock Label and Invoice download placeholders
mockShiprocketRouter.get('/label/:file', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain')
  res.send('KALA Official - Mock Shiprocket Shipping Label (Local Development Sandbox)')
})

mockShiprocketRouter.get('/invoice/:file', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain')
  res.send('KALA Official - Mock Tax Invoice (Local Development Sandbox)')
})

export default mockShiprocketRouter
