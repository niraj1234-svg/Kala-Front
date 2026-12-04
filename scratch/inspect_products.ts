import mongoose from 'mongoose'
import { connectDB } from '../backend/src/config/db'
import { Product } from '../backend/src/models/Product'

async function inspect() {
  await connectDB()
  const total = await Product.countDocuments()
  console.log('Total products in DB:', total)

  const withWeight = await Product.find({ weight: { $exists: true, $ne: null } }).select('id name category weight dimensions description')
  console.log(`Products with weight field defined: ${withWeight.length}`)

  for (const p of withWeight) {
    console.log(`- ID: ${p.id} | Name: ${p.name} | Weight: ${p.weight} | Dims: ${JSON.stringify(p.dimensions)} | Desc: ${p.description?.slice(0, 60)}...`)
  }

  // Also sample some products without weight to see if weight is absent across the catalog
  const withoutWeight = await Product.find({ $or: [{ weight: { $exists: false } }, { weight: null }] }).limit(10).select('id name category weight dimensions description')
  console.log(`Sample of products without weight (total sampled: ${withoutWeight.length}):`)
  for (const p of withoutWeight) {
    console.log(`- ID: ${p.id} | Name: ${p.name} | Weight: ${p.weight} | Dims: ${JSON.stringify(p.dimensions)} | Desc: ${p.description?.slice(0, 60)}...`)
  }

  await mongoose.disconnect()
}

inspect().catch(console.error)
