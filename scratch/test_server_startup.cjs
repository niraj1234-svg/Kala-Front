const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

async function testServer() {
  console.log('Testing backend server startup with isolated test DB...');

  const serverProcess = spawn('node', ['dist/server.js'], {
    cwd: path.resolve(__dirname, '../backend'),
    env: { ...process.env, PORT: '5055' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverOutput = '';
  serverProcess.stdout.on('data', (d) => {
    serverOutput += d.toString();
    process.stdout.write(d);
  });
  serverProcess.stderr.on('data', (d) => {
    process.stderr.write(d);
  });

  // Wait for server to output "[MongoDB] Connected successfully to database: kala_integration_test"
  let started = false;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (serverOutput.includes('kala_integration_test') && serverOutput.includes('Server running on port 5055')) {
      started = true;
      break;
    }
  }

  if (!started) {
    serverProcess.kill();
    throw new Error('Server did not start within 15 seconds');
  }

  console.log('\nTesting /api/health endpoint...');
  const healthStatus = await new Promise((resolve, reject) => {
    http.get('http://localhost:5055/api/health', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, body: data }));
    }).on('error', reject);
  });

  console.log('Health Check HTTP Status:', healthStatus.statusCode);
  console.log('Health Check Response:', healthStatus.body);

  serverProcess.kill();
  console.log('\n[SUCCESS] Local backend successfully verified running against isolated database!');
}

testServer().catch(err => {
  console.error('[Startup Test Failed]:', err.message);
  process.exit(1);
});
