const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-search-' + Date.now());

async function runCheck() {
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 20; i++) {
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

  const WS = globalThis.WebSocket;
  const ws = new WS(tab.webSocketDebuggerUrl);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) {
        ws.removeEventListener('message', handler);
        resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  console.log('Navigating to http://localhost:5174/shop ...');
  await send('Page.navigate', { url: 'http://localhost:5174/shop' });
  await new Promise(r => setTimeout(r, 2000));

  // Click search icon in navbar
  console.log('Opening Search Modal...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.querySelector('button[aria-label*="Search"], .kala-nav-action-btn, [data-search-trigger]');
      // Let's find any search button in navbar
      const allButtons = Array.from(document.querySelectorAll('button'));
      const searchBtn = allButtons.find(b => b.getAttribute('aria-label')?.toLowerCase().includes('search') || b.innerHTML.includes('circle cx="11"') || b.innerHTML.includes('svg'));
      if (searchBtn) searchBtn.click();
      else console.log('No search button found');
    })()`
  });

  await new Promise(r => setTimeout(r, 800));

  const screenshot = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true
  });

  const screenshotPath = path.join(ARTIFACT_DIR, 'current_search_modal_view.png');
  fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`Saved screenshot to: ${screenshotPath}`);

  ws.close();
  chromeProc.kill();
  process.exit(0);
}

runCheck().catch(err => {
  console.error(err);
  process.exit(1);
});
