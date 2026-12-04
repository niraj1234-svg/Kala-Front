const path = require('path');
const dotenv = require(path.resolve(__dirname, '../backend/node_modules/dotenv'));
const mongoose = require(path.resolve(__dirname, '../backend/node_modules/mongoose'));

// Load environment from backend/.env
const envPath = path.resolve(__dirname, '../backend/.env');
dotenv.config({ path: envPath });

function parseUriSafe(uri, label) {
  if (!uri) {
    return { label, present: false };
  }
  let isAtlas = uri.startsWith('mongodb+srv:');
  let isLocal = uri.includes('127.0.0.1') || uri.includes('localhost');
  
  // Extract database name after slash and before '?'
  let dbName = 'unknown';
  try {
    const afterScheme = uri.split('://')[1] || '';
    const slashParts = afterScheme.split('/');
    if (slashParts.length > 1) {
      const dbAndQuery = slashParts.slice(1).join('/');
      dbName = dbAndQuery.split('?')[0].trim();
    }
  } catch (e) {
    dbName = 'parse_error';
  }

  return {
    label,
    present: true,
    isAtlas,
    isLocal,
    targetDatabaseName: dbName
  };
}

async function inspectConnection() {
  console.log('--- READ-ONLY CONNECTION AUDIT ---');
  console.log('NODE_ENV:', process.env.NODE_ENV || 'undefined (development default)');

  const mainDbInfo = parseUriSafe(process.env.MONGODB_URI, 'MONGODB_URI (Default)');
  const testDbInfo = parseUriSafe(process.env.MONGODB_TEST_URI, 'MONGODB_TEST_URI (Test)');

  console.log('\nConfigured URI Breakdown (No secrets exposed):');
  console.log('1. MONGODB_URI:');
  console.log('   - Present:', mainDbInfo.present);
  console.log('   - Host type:', mainDbInfo.isAtlas ? 'MongoDB Atlas Cloud' : (mainDbInfo.isLocal ? 'Localhost' : 'Other'));
  console.log('   - Target Database Name:', mainDbInfo.targetDatabaseName);

  console.log('2. MONGODB_TEST_URI:');
  console.log('   - Present:', testDbInfo.present);
  console.log('   - Host type:', testDbInfo.isAtlas ? 'MongoDB Atlas Cloud' : (testDbInfo.isLocal ? 'Localhost' : 'Other'));
  console.log('   - Target Database Name:', testDbInfo.targetDatabaseName);

  // Connect read-only using mongoose to report active connection db name
  const activeUri = (process.env.NODE_ENV === 'test' && process.env.MONGODB_TEST_URI)
    ? process.env.MONGODB_TEST_URI
    : process.env.MONGODB_URI;

  if (!activeUri) {
    console.log('\n[CRITICAL] No active MongoDB URI found.');
    return;
  }

  try {
    await mongoose.connect(activeUri);
    const activeDbName = mongoose.connection.db?.databaseName;
    console.log('\nActive Connected Database:');
    console.log('   - Active DB Name:', activeDbName);
    console.log('   - Is kala_integration_test?:', activeDbName === 'kala_integration_test');
    console.log('   - Is production "kala"?:', activeDbName === 'kala');

    if (activeDbName !== 'kala_integration_test') {
      console.log('\n[CRITICAL WARNING] Active database is NOT kala_integration_test! It is:', activeDbName);
      console.log('Safety protocol requires STOPPING immediately.');
    } else {
      console.log('\n[SUCCESS] Confirmed connected to test database: kala_integration_test');
    }

    await mongoose.disconnect();
  } catch (err) {
    console.error('Connection error during audit:', err.message);
  }
}

inspectConnection().catch(console.error);
