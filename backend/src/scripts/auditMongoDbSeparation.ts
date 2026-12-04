import { connectDB } from '../config/db'
import mongoose from 'mongoose'

async function listDbs() {
  await connectDB()
  if (!mongoose.connection.db) {
    console.log('No DB connection')
    return
  }
  const admin = mongoose.connection.db.admin()
  try {
    const dbs = await admin.listDatabases()
    console.log('Available databases on Atlas cluster:')
    for (const db of dbs.databases) {
      console.log(` - ${db.name} (sizeOnDisk: ${db.sizeOnDisk})`)
    }
  } catch (err: any) {
    console.log('Could not list databases via admin():', err.message)
    console.log('Current connected db name:', mongoose.connection.db.databaseName)
  }
  
  const collections = await mongoose.connection.db.listCollections().toArray()
  console.log(`Collections in current db '${mongoose.connection.db.databaseName}':`)
  for (const c of collections) {
    const count = await mongoose.connection.db.collection(c.name).countDocuments()
    console.log(` - ${c.name}: ${count} docs`)
  }

  await mongoose.disconnect()
}

listDbs().catch(console.error)
