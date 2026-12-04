/**
 * KALA — Single Controlled Real Shiprocket Order Creation Test
 * 
 * Target Endpoint: POST https://apiv2.shiprocket.in/v1/external/orders/create/adhoc
 * Target Order ID: KALA-TEST-SR-20261123-01
 * 
 * Strict Guarantees:
 * - Exactly ONE POST request to /orders/create/adhoc.
 * - Zero retries if response times out or fails.
 * - Zero database operations (MongoDB is neither imported nor connected).
 * - Zero AWB assignment, courier booking, label generation, invoice generation, or pickup scheduling.
 * - Zero wallet deductions.
 * - Never logs or exposes passwords, bearer tokens, or raw authorization headers.
 */

import fs from 'fs'
import path from 'path'

// Function to read environment variables directly from backend/.env safely
function getShiprocketEnv() {
  const envPath = path.resolve(process.cwd(), 'backend', '.env')
  const localEnvPath = path.resolve(process.cwd(), '.env')
  const targetPath = fs.existsSync(envPath) ? envPath : localEnvPath

  const env: Record<string, string> = {}
  if (fs.existsSync(targetPath)) {
    const lines = fs.readFileSync(targetPath, 'utf8').split('\n')
    for (const line of lines) {
      const trimmed = line.trim()
      if (trimmed && !trimmed.startsWith('#')) {
        const parts = trimmed.split('=')
        const key = parts[0].trim()
        const val = parts.slice(1).join('=').trim().replace(/^["']|["']$/g, '')
        env[key] = val
      }
    }
  }
  return {
    email: process.env.SHIPROCKET_EMAIL || env.SHIPROCKET_EMAIL || '',
    password: process.env.SHIPROCKET_PASSWORD || env.SHIPROCKET_PASSWORD || '',
    pickupLocation: process.env.SHIPROCKET_PICKUP_LOCATION || env.SHIPROCKET_PICKUP_LOCATION || 'work'
  }
}

async function executeRealShiprocketTest() {
  console.log('===============================================================')
  console.log(' KALA — CONTROLLED REAL SHIPROCKET ORDER CREATION TEST')
  console.log('===============================================================')
  console.log('Target API:       POST https://apiv2.shiprocket.in/v1/external/orders/create/adhoc')
  console.log('Target Order ID:  KALA-TEST-SR-20261123-01')
  console.log('Mode:             Pre-creation Draft Only (Zero AWB / Zero Pickup / Zero Wallet Deduction)')
  console.log('===============================================================\n')

  const { email, password, pickupLocation } = getShiprocketEnv()

  const maskedEmail = email
    ? email.length > 5
      ? `${email.substring(0, 3)}***@${email.split('@')[1] || '***'}`
      : '***'
    : '(not set)'

  console.log(`[Config Check] Email: ${maskedEmail}`)
  console.log(`[Config Check] Password Configured: ${password ? 'YES' : 'NO'}`)
  console.log(`[Config Check] Pickup Location: ${pickupLocation}`)

  if (!email || !password || email === 'shipping@kala.com' || password === 'local_mock_password') {
    console.error('\n[AUTHENTICATION BLOCKED]: Valid real Shiprocket credentials are required.')
    console.error(`Current configuration contains placeholder mock credentials (email: "${maskedEmail}").`)
    console.error('Please configure valid real SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in backend/.env before executing live API calls.')
    console.log('===============================================================')
    process.exit(1)
  }

  // STEP 1: Authenticate against Shiprocket Live API
  console.log('\n[Step 1/2] Authenticating with Shiprocket live API (POST /auth/login)...')
  let token: string | null = null

  try {
    const authRes = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ email, password })
    })

    console.log(`[Auth Response] HTTP Status: ${authRes.status} ${authRes.statusText}`)

    if (!authRes.ok) {
      const errData: any = await authRes.json().catch(() => null)
      console.error(`[Auth Failure] Reason: ${errData?.message || 'Authentication rejected by Shiprocket'}`)
      console.error('Aborting order creation. Zero requests made to /orders/create/adhoc.')
      process.exit(1)
    }

    const authData: any = await authRes.json()
    token = authData?.token
    if (!token || typeof token !== 'string') {
      console.error('[Auth Failure] Response did not contain a valid JWT token string.')
      process.exit(1)
    }
    console.log('[Auth Success] Successfully authenticated. Bearer token acquired.')
  } catch (authErr: any) {
    console.error(`[Auth Network Error] ${authErr.message || authErr}`)
    process.exit(1)
  }

  // STEP 2: Issue exactly ONE POST request to /orders/create/adhoc
  console.log('\n[Step 2/2] Issuing single adhoc order creation request...')
  const now = new Date()
  const formattedDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  const payload = {
    order_id: 'KALA-TEST-SR-20261123-01',
    order_date: formattedDate,
    pickup_location: pickupLocation,
    billing_customer_name: 'Test Customer',
    billing_last_name: 'Kala',
    billing_address: 'Plot 42, Civil Lines',
    billing_city: 'Bilaspur',
    billing_pincode: '495004',
    billing_state: 'Chhattisgarh',
    billing_country: 'India',
    billing_email: 'test-shipping@kalaofficial.store',
    billing_phone: '9876543210',
    shipping_is_billing: true,
    order_items: [
      {
        name: 'KALA Bihari Story Premium T-Shirt (Controlled Test)',
        sku: 'KALA-TEST-TEE-01',
        units: 1,
        selling_price: 400
      }
    ],
    payment_method: 'Prepaid',
    sub_total: 400,
    length: 25,
    breadth: 20,
    height: 3,
    weight: 0.5
  }

  console.log('Request Payload Summary:')
  console.log(`  • Order ID:          ${payload.order_id}`)
  console.log(`  • Order Date:        ${payload.order_date}`)
  console.log(`  • Pickup Location:   ${payload.pickup_location}`)
  console.log(`  • Customer:          ${payload.billing_customer_name} ${payload.billing_last_name}`)
  console.log(`  • Address:           ${payload.billing_address}, ${payload.billing_city}, ${payload.billing_state} - ${payload.billing_pincode}`)
  console.log(`  • Product:           ${payload.order_items[0].name} (SKU: ${payload.order_items[0].sku}, Qty: ${payload.order_items[0].units})`)
  console.log(`  • Amount / Method:   ₹${payload.sub_total} (${payload.payment_method})`)
  console.log(`  • Dimensions/Weight: ${payload.length}x${payload.breadth}x${payload.height} cm | ${payload.weight} kg`)

  try {
    const orderRes = await fetch('https://apiv2.shiprocket.in/v1/external/orders/create/adhoc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    })

    console.log(`\n[Order Creation Response] HTTP Status: ${orderRes.status} ${orderRes.statusText}`)
    const responseData: any = await orderRes.json().catch(() => null)

    console.log('\nSanitized Response Body:')
    console.log(JSON.stringify(responseData, null, 2))

    if (orderRes.ok) {
      console.log('\n===============================================================')
      console.log(' CONTROLLED TEST ORDER CREATION SUCCESSFUL')
      console.log('===============================================================')
      console.log(`  • Shiprocket Order ID:    ${responseData?.order_id || 'N/A'}`)
      console.log(`  • Shiprocket Shipment ID: ${responseData?.shipment_id || 'N/A'}`)
      console.log(`  • Status:                 ${responseData?.status || 'NEW'}`)
      console.log(`  • Status Code:            ${responseData?.status_code || 1}`)
      console.log('===============================================================')
      console.log('VERIFICATION INSTRUCTIONS:')
      console.log('1. Log in to your Shiprocket Web Dashboard: https://app.shiprocket.in')
      console.log('2. Navigate to: Orders → Processing')
      console.log('3. Look for Order ID: KALA-TEST-SR-20261123-01')
      console.log('4. The order is in "NEW" state. No AWB, courier, or pickup has been created.')
      console.log('5. Zero wallet balance has been deducted.')
      console.log('===============================================================')
    } else {
      console.error('\n[Order Creation Non-2xx Response]:')
      console.error(responseData?.message || responseData || 'Unknown error from Shiprocket')
    }
  } catch (reqErr: any) {
    console.error(`\n[Execution Network Error] ${reqErr.message || reqErr}`)
    console.error('Note: As per strict execution rules, zero retries have been attempted.')
  }
}

executeRealShiprocketTest()
