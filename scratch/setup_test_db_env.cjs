const fs = require('fs');
const path = require('path');

const envPath = path.resolve(__dirname, '../backend/.env');
const content = fs.readFileSync(envPath, 'utf8');

const lines = content.split(/\r?\n/);
let prodUri = '';
let hasTestUri = false;

for (const line of lines) {
  if (line.startsWith('MONGODB_URI=')) {
    prodUri = line.substring('MONGODB_URI='.length).trim();
  }
  if (line.startsWith('MONGODB_TEST_URI=')) {
    hasTestUri = true;
  }
}

if (!prodUri) {
  console.error('[Error] MONGODB_URI not found in backend/.env');
  process.exit(1);
}

const testUri = prodUri.includes('/kala?')
  ? prodUri.replace('/kala?', '/kala_integration_test?')
  : prodUri.replace(/\/kala([/?]|$)/, '/kala_integration_test$1');

// Verify that testUri points to kala_integration_test
const match = testUri.match(/(?:mongodb(?:\+srv)?:\/\/[^\/]+\/)([^?]+)/i);
const extractedDb = match ? match[1].trim() : '';

if (extractedDb !== 'kala_integration_test') {
  console.error('[Error] Failed to resolve test database name to kala_integration_test. Got:', extractedDb);
  process.exit(1);
}

// Insert MONGODB_TEST_URI right after MONGODB_URI if not already present
if (!hasTestUri) {
  const newLines = [];
  for (const line of lines) {
    newLines.push(line);
    if (line.startsWith('MONGODB_URI=')) {
      newLines.push('# Isolated Test Database for Local Development & Automated Integration Testing');
      newLines.push(`MONGODB_TEST_URI=${testUri}`);
    }
  }
  fs.writeFileSync(envPath, newLines.join('\n'), 'utf8');
  console.log('[Success] Added MONGODB_TEST_URI targeting "kala_integration_test" to backend/.env');
} else {
  console.log('[Notice] MONGODB_TEST_URI was already present in backend/.env');
}

console.log('Target test database name:', extractedDb);
console.log('Credentials exposed: NONE');
