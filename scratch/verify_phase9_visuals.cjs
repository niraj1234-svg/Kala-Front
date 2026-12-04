const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-phase9-' + Date.now());

async function runVisualQA() {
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

  // 1. DESKTOP VIEWPORT
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  console.log('1. Capturing Homepage Hero & Craftsmanship Film...');
  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 1500));

  // Screenshot: Hero
  const shotHero = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_home_hero_desktop.png'), Buffer.from(shotHero.data, 'base64'));

  // Scroll to Craftsmanship film
  await send('Runtime.evaluate', {
    expression: `(() => {
      const section = document.querySelector('.kala-craft-film-section');
      if (section) section.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotCraft = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_home_craft_film_desktop.png'), Buffer.from(shotCraft.data, 'base64'));

  // 2. SHOP PAGE
  console.log('2. Capturing Shop Page with 4 Products & Collection Film...');
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 1500));

  const shotShop = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_shop_desktop.png'), Buffer.from(shotShop.data, 'base64'));

  // Scroll to Collection Film at bottom of Shop
  await send('Runtime.evaluate', {
    expression: `(() => {
      const section = document.querySelector('.kala-shop-film-section');
      if (section) section.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotShopFilm = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_shop_collection_film_desktop.png'), Buffer.from(shotShopFilm.data, 'base64'));

  // 3. BESPOKE PAGE FILM
  console.log('3. Capturing Bespoke Craftsmanship Film...');
  await send('Page.navigate', { url: 'http://localhost:5173/bespoke' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const section = document.querySelector('.kala-bespoke-film-section');
      if (section) section.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotBespokeFilm = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_bespoke_film_desktop.png'), Buffer.from(shotBespokeFilm.data, 'base64'));

  // 4. MOBILE VIEWPORT (SHOP with Toggle)
  console.log('4. Capturing Mobile Shop View with Front/Back Toggle...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true
  });

  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 1500));

  const shotShopMobile = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_shop_mobile.png'), Buffer.from(shotShopMobile.data, 'base64'));

  // Tap "BACK" button on first product
  await send('Runtime.evaluate', {
    expression: `(() => {
      const backBtn = document.querySelectorAll('.kala-card-view-btn')[1];
      if (backBtn) backBtn.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotShopMobileBack = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_shop_mobile_back_view.png'), Buffer.from(shotShopMobileBack.data, 'base64'));

  ws.close();
  chromeProc.kill();
  console.log('Visual QA complete!');
  process.exit(0);
}

runVisualQA().catch(err => {
  console.error(err);
  process.exit(1);
});
