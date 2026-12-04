const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-debug-' + Date.now());

async function run() {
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
      if (msg.id === curId) { ws.removeEventListener('message', handler); resolve(msg.result); }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await send('Page.navigate', { url: 'http://localhost:5174/shop' });
  await new Promise(r => setTimeout(r, 2000));

  // Open search
  await send('Runtime.evaluate', {
    expression: `(() => {
      const allButtons = Array.from(document.querySelectorAll('button'));
      const searchBtn = allButtons.find(b => b.getAttribute('aria-label')?.toLowerCase().includes('search') || b.innerHTML.includes('circle cx="11"'));
      if (searchBtn) searchBtn.click();
    })()`
  });

  await new Promise(r => setTimeout(r, 1000));

  const debugInfo = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const panel = document.querySelector(".kala-search-modal-panel");
      const backdrop = document.querySelector(".kala-search-overlay-backdrop");
      const header = document.querySelector(".kala-search-modal-header");
      const cats = document.querySelector(".kala-search-categories-bar");
      const body = document.querySelector(".kala-search-modal-body");
      return {
        backdrop: backdrop ? {
          rect: backdrop.getBoundingClientRect(),
          zIndex: getComputedStyle(backdrop).zIndex,
          overflow: getComputedStyle(backdrop).overflow
        } : 'null',
        panel: panel ? {
          rect: panel.getBoundingClientRect(),
          computedHeight: getComputedStyle(panel).height,
          computedMaxHeight: getComputedStyle(panel).maxHeight,
          computedOverflow: getComputedStyle(panel).overflow,
          computedMargin: getComputedStyle(panel).margin
        } : 'null',
        header: header ? { rect: header.getBoundingClientRect() } : 'null',
        cats: cats ? {
          rect: cats.getBoundingClientRect(),
          display: getComputedStyle(cats).display,
          visibility: getComputedStyle(cats).visibility
        } : 'null',
        body: body ? {
          rect: body.getBoundingClientRect(),
          display: getComputedStyle(body).display,
          children: body.innerHTML
        } : 'null'
      };
    })()`
  });

  console.log('DEBUG INFO:', JSON.stringify(debugInfo, null, 2));

  ws.close();
  chromeProc.kill();
}

run().catch(console.error);
