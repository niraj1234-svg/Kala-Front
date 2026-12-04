import path from 'node:path'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
dotenv.config({ path: path.resolve(__dirname, '../../.env') })
import { Product } from '../models/Product'

async function testQuery() {
  const uri = process.env.MONGODB_URI
  if (!uri) return
  await mongoose.connect(uri)
  
  // 1. Raw document from MongoDB driver (no Mongoose defaults)
  const rawDoc = await mongoose.connection.db?.collection('products').findOne({ id: 'ai-data-science-polo-t-shirt' })
  console.log('--- RAW MONGO DOCUMENT ---')
  console.log('Has stock field?', 'stock' in (rawDoc || {}))
  console.log('rawDoc.stock =', rawDoc?.stock)

  // 2. Mongoose document
  const mongooseDoc = await Product.findOne({ id: 'ai-data-science-polo-t-shirt' })
  console.log('\n--- MONGOOSE DOCUMENT ---')
  console.log('mongooseDoc.stock =', mongooseDoc?.stock)
  console.log('typeof mongooseDoc.stock =', typeof mongooseDoc?.stock)

  // 3. Query with { stock: { $gte: 1 } }
  const matchWithStockGte = await mongoose.connection.db?.collection('products').findOne({
    id: 'ai-data-science-polo-t-shirt',
    stock: { $gte: 1 }
  })
  console.log('\n--- QUERY MATCH TEST ---')
  console.log('Does { stock: { $gte: 1 } } match raw doc?', Boolean(matchWithStockGte))

  // 4. Check other products in the DB
  const allProducts = await mongoose.connection.db?.collection('products').find({}).toArray()
  console.log('\n--- ALL PRODUCTS STOCK AUDIT ---')
  for (const p of allProducts || []) {
    console.log(`Product "${p.name}" (id: ${p.id}): in raw DB stock is ${p.stock} (${typeof p.stock})`)
  }

  await mongoose.disconnect()
}

testQuery().catch(console.error)
