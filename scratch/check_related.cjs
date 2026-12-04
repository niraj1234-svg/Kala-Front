const path = require('path');
const dotenv = require(path.resolve(__dirname, '../backend/node_modules/dotenv'));
const mongoose = require(path.resolve(__dirname, '../backend/node_modules/mongoose'));
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

async function checkOtherCollections() {
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const userId = new mongoose.Types.ObjectId('6abfd1e4b5de68ed936eb63d');
  const email = 'nirajdhore528@gmail.com';

  const cartCount = await db.collection('carts').countDocuments({ userId: userId });
  const customReqCount = await db.collection('customrequests').countDocuments({ email: email });
  const bizReqCount = await db.collection('businessrequests').countDocuments({ email: email });
  const reviewCount = await db.collection('reviews').countDocuments({ user: userId });

  console.log('Related records in production kala:');
  console.log(' - Carts:', cartCount);
  console.log(' - CustomRequests:', customReqCount);
  console.log(' - BusinessRequests:', bizReqCount);
  console.log(' - Reviews:', reviewCount);

  await mongoose.disconnect();
}

checkOtherCollections().catch(console.error);
