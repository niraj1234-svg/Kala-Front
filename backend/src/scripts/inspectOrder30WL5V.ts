import { connectDB } from '../config/db'
import { Order } from '../models/Order'
import mongoose from 'mongoose'

async function run() {
  await connectDB()
  const order = await Order.findOne({ orderId: 'KALA-20261123-30WL5V' }).lean()
  console.log('ORDER RECORD:')
  console.log(JSON.stringify(order, null, 2))
  
  if (!order) {
    console.log('Order KALA-20261123-30WL5V not found. Checking recent orders:')
    const recent = await Order.find().sort({ createdAt: -1 }).limit(5).lean()
    for (const r of recent) {
      console.log(`- ${r.orderId} | status: ${r.status} | total: ${r.pricing?.total} | created: ${r.createdAt} | shiprocket: ${JSON.stringify(r.shiprocketOrder)}`)
    }
  }
  
  await mongoose.disconnect()
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
