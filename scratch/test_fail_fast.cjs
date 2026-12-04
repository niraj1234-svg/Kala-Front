const path = require('path');
const { getDatabaseNameFromUri } = require(path.resolve(__dirname, '../backend/dist/config/db.js'));

async function testFailFast() {
  console.log('Testing fail-fast extraction...');
  const test1 = getDatabaseNameFromUri('mongodb+srv://user:pass@cluster.mongodb.net/kala?retryWrites=true');
  console.log('URI 1 dbName:', test1);
  if (test1 !== 'kala') throw new Error('Failed to extract kala');

  const test2 = getDatabaseNameFromUri('mongodb+srv://user:pass@cluster.mongodb.net/kala_integration_test?retryWrites=true');
  console.log('URI 2 dbName:', test2);
  if (test2 !== 'kala_integration_test') throw new Error('Failed to extract kala_integration_test');

  const test3 = getDatabaseNameFromUri('mongodb://127.0.0.1:27017/kala_integration_test');
  console.log('URI 3 dbName:', test3);
  if (test3 !== 'kala_integration_test') throw new Error('Failed to extract local kala_integration_test');

  console.log('All fail-fast tests passed!');
}

testFailFast().catch(console.error);
