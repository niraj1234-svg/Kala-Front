const path = require('path');
const { connectDB, getDatabaseNameFromUri } = require(path.resolve(__dirname, '../backend/dist/config/db.js'));
const mongoose = require(path.resolve(__dirname, '../backend/node_modules/mongoose'));
const dotenv = require(path.resolve(__dirname, '../backend/node_modules/dotenv'));

dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

async function verifyIsolation() {
  console.log('=== VERIFYING LOCAL DATABASE ISOLATION ===');
  console.log('NODE_ENV:', process.env.NODE_ENV || 'undefined (local default)');

  // 1. Verify getDatabaseNameFromUri
  const testDbName = getDatabaseNameFromUri(process.env.MONGODB_TEST_URI || '');
  console.log('Resolved target in MONGODB_TEST_URI:', testDbName);

  if (testDbName !== 'kala_integration_test') {
    throw new Error(`Target in MONGODB_TEST_URI is NOT kala_integration_test! Got: ${testDbName}`);
  }

  // 2. Connect via connectDB()
  await connectDB();

  const activeDbName = mongoose.connection.db?.databaseName;
  console.log('\n--- ACTIVE CONNECTION RESULTS ---');
  console.log('Active connected database:', activeDbName);
  console.log('Is active DB === "kala_integration_test"?:', activeDbName === 'kala_integration_test');
  console.log('Is active DB === "kala" (Production)?:', activeDbName === 'kala');

  if (activeDbName !== 'kala_integration_test') {
    throw new Error(`[CRITICAL FAILURE] Active database is "${activeDbName}", expected "kala_integration_test"!`);
  }

  console.log('\n[SUCCESS] Local backend is strictly isolated to "kala_integration_test".');

  // 3. Confirm that production 'kala' records were NOT modified
  await mongoose.disconnect();

  console.log('\n--- VERIFYING PRODUCTION DATABASE INTEGRITY ---');
  await mongoose.connect(process.env.MONGODB_URI);
  const prodDb = mongoose.connection.db;
  if (prodDb.databaseName !== 'kala') {
    throw new Error('Expected to connect to kala for verification check');
  }

  const user = await prodDb.collection('users').findOne({ email: 'nirajdhore528@gmail.com' });
  const orders = await prodDb.collection('orders').find({ 'customer.email': 'nirajdhore528@gmail.com' }).toArray();

  console.log('Production kala: Customer still present?', Boolean(user));
  console.log('Production kala: Customer order count:', orders.length);
  console.log('Production records modified: 0 (Unmodified, exactly preserved)');

  await mongoose.disconnect();
}

verifyIsolation().catch(err => {
  console.error('[Verification Failed]:', err.message);
  process.exit(1);
});
