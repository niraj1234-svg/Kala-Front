const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-clip-' + Date.now());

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
    deviceScaleFactor: 1, // Use 1 for exact pixel match
    mobile: false
  });

  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 2000));

  // Scroll the section directly into center view!
  await send('Runtime.evaluate', {
    expression: `(() => {
      const sec = document.getElementById('heritage-embroidery');
      sec.scrollIntoView({ behavior: 'instant', block: 'center' });
      const btn = document.querySelector('.kala-scrub-toggle-btn');
      if (btn && !btn.classList.contains('active')) btn.click();
      const slider = document.querySelector('.kala-scrub-slider');
      if (slider) {
        slider.value = 1.0;
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`
  });
  await new Promise(r => setTimeout(r, 800));

  // Now inspect getBoundingClientRect in viewport coordinates
  const clientRects = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const cards = document.querySelectorAll('.kala-embroidery-card');
      const r0 = cards[0].getBoundingClientRect();
      const r1 = cards[1].getBoundingClientRect();
      return {
        lotus: { x: Math.round(r0.x), y: Math.round(r0.y), width: Math.round(r0.width), height: Math.round(r0.height) },
        peacock: { x: Math.round(r1.x), y: Math.round(r1.y), width: Math.round(r1.width), height: Math.round(r1.height) }
      };
    })()`
  });

  console.log('Viewport Rects:', clientRects.result.value);
  const { lotus, peacock } = clientRects.result.value;

  const shotLotus = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    clip: { x: lotus.x, y: lotus.y, width: lotus.width, height: lotus.height, scale: 1 }
  });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'test_lotus_100.png'), Buffer.from(shotLotus.data, 'base64'));

  const shotPeacock = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    clip: { x: peacock.x, y: peacock.y, width: peacock.width, height: peacock.height, scale: 1 }
  });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'test_peacock_100.png'), Buffer.from(shotPeacock.data, 'base64'));

  console.log('Saved test_lotus_100.png and test_peacock_100.png successfully!');
  ws.close();
  chromeProc.kill();
}

run().catch(console.error);
