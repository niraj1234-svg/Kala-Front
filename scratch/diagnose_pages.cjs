const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-diag-' + Date.now());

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
  await send('Console.enable');

  ws.addEventListener('message', (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.method === 'Console.messageAdded') {
      console.log('[BROWSER CONSOLE]', msg.params.message.level, msg.params.message.text);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
    }
  });

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  // Check Shop
  console.log('Navigating to http://localhost:5173/shop ...');
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 2000));

  const shopTitle = await send('Runtime.evaluate', { expression: 'document.title' });
  console.log('Shop document.title:', shopTitle.result.value);

  const shopFilmExists = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: '!!document.querySelector(".kala-shop-film-section")'
  });
  console.log('Shop film section exists:', shopFilmExists.result.value);

  // Scroll into view
  await send('Runtime.evaluate', {
    expression: 'document.querySelector(".kala-shop-film-section")?.scrollIntoView({ behavior: "instant", block: "center" })'
  });
  await new Promise(r => setTimeout(r, 800));

  const shotShop = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_shop_vine_transition.png'), Buffer.from(shotShop.data, 'base64'));
  console.log('Saved phase9_1_shop_vine_transition.png, size:', shotShop.data.length);

  // Check Bespoke
  console.log('Navigating to http://localhost:5173/bespoke ...');
  await send('Page.navigate', { url: 'http://localhost:5173/bespoke' });
  await new Promise(r => setTimeout(r, 2000));

  const bespokeTitle = await send('Runtime.evaluate', { expression: 'document.title' });
  console.log('Bespoke document.title:', bespokeTitle.result.value);

  const bespokeCraftExists = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: '!!document.querySelector(".kala-bespoke-craft-showcase")'
  });
  console.log('Bespoke craft showcase exists:', bespokeCraftExists.result.value);

  // Scroll into view
  await send('Runtime.evaluate', {
    expression: 'document.querySelector(".kala-bespoke-craft-showcase")?.scrollIntoView({ behavior: "instant", block: "center" })'
  });
  await new Promise(r => setTimeout(r, 800));

  const shotBespoke = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_bespoke_floral_cluster.png'), Buffer.from(shotBespoke.data, 'base64'));
  console.log('Saved phase9_1_bespoke_floral_cluster.png, size:', shotBespoke.data.length);

  ws.close();
  chromeProc.kill();
}

run().catch(console.error);
