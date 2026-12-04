import { connectDB } from '../config/db'
import mongoose from 'mongoose'
import Razorpay from 'razorpay'

async function run() {
  console.log('Testing DB and Razorpay in TEST MODE...')
  await connectDB()
  console.log('Connected to DB:', mongoose.connection.db?.databaseName)
  const product = await mongoose.connection.db?.collection('products').findOne({ id: 'kala-bihari-story-premium-t-shirt' })
  console.log('Featured Product found:', product?.name, '| Price:', product?.price, '| Stock:', product?.stock)
  
  const rzp = new Razorpay({
    key_id: 'rzp_test_TdunIBEShYctpb',
    key_secret: 'lgEqYotNk0HZn6UcjNh5HtIr'
  })
  
  try {
    const orders = await rzp.orders.all({ count: 1 })
    console.log('Razorpay Test Mode OK! Orders count returned:', orders?.items?.length)
  } catch (err: any) {
    console.error('Razorpay test mode error:', err?.message || err)
  }
  
  await mongoose.disconnect()
  console.log('Done.')
}

run().catch(err => {
  console.error('Script error:', err)
  process.exit(1)
})
