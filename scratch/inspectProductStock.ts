import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') })
import { Product } from '../backend/src/models/Product'

async function inspect() {
  const uri = process.env.MONGODB_URI
  if (!uri) {
    console.log('No MONGODB_URI in backend/.env')
    return
  }
  await mongoose.connect(uri)
  console.log('Connected to DB:', mongoose.connection.db?.databaseName)
  const products = await Product.find({
    $or: [
      { id: /polo/i },
      { name: /polo/i },
      { name: /data science/i },
      { id: 'ai-data-science-polo-t-shirt' }
    ]
  }).lean()
  console.log('Found matching products:', products.length)
  for (const p of products) {
    console.log(JSON.stringify({
      id: p.id,
      name: p.name,
      price: p.price,
      stock: p.stock,
      status: p.status,
      available: p.available,
      approvalStatus: p.approvalStatus,
      sizes: p.sizes,
      colors: p.colors,
      variantStock: p.variantStock
    }, null, 2))
  }
  await mongoose.disconnect()
}

inspect().catch(err => {
  console.error('Error:', err.message)
  process.exit(1)
})
