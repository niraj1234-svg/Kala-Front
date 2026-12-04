const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-p10-1-' + Date.now());

const PAGES_TO_CAPTURE = [
  { name: 'phase10_1_home.png', url: 'http://localhost:5173/' },
  { name: 'phase10_1_product_detail.png', url: 'http://localhost:5173/product/rani-ki-vav' },
  { name: 'phase10_1_cart.png', url: 'http://localhost:5173/cart' },
  { name: 'phase10_1_checkout.png', url: 'http://localhost:5173/checkout' },
  { name: 'phase10_1_custom_apparel.png', url: 'http://localhost:5173/custom-apparel' },
  { name: 'phase10_1_business_branding.png', url: 'http://localhost:5173/business-branding' },
  { name: 'phase10_1_bespoke.png', url: 'http://localhost:5173/bespoke' },
];

async function captureAll() {
  console.log('--- STARTING PHASE 10.1 VERIFICATION SCREENSHOT CAPTURES ---');

  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 300));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9222/json', (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            try {
              const list = JSON.parse(data);
              const p = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
              if (p) resolve(p);
              else reject(new Error('No page'));
            } catch (e) { reject(e); }
          });
        }).on('error', reject);
      });
      if (tab) break;
    } catch (e) {}
  }

  if (!tab) {
    console.error('Failed to connect to headless Chrome');
    chromeProc.kill();
    process.exit(1);
  }

  const WS = globalThis.WebSocket;
  const ws = new WS(tab.webSocketDebuggerUrl);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) {
        ws.removeEventListener('message', handler);
        if (msg.error) reject(msg.error);
        else resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  console.log('Connected to Chrome DevTools Protocol WebSocket');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  for (const pageItem of PAGES_TO_CAPTURE) {
    console.log(`Navigating to ${pageItem.url}...`);
    await send('Page.navigate', { url: pageItem.url });
    // Allow React SPA routing and asset rendering to settle
    await new Promise(r => setTimeout(r, 2200));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, pageItem.name);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log(`✓ Saved ${pageItem.name} (${fs.statSync(outPath).size} bytes)`);
  }

  try {
    chromeProc.kill();
  } catch (e) {}

  console.log('--- ALL SCREENSHOTS SUCCESSFULLY CAPTURED ---');
}

captureAll().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
