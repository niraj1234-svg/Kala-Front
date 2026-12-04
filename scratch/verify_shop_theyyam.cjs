const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9227',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-shop-theyyam-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9227/json', (res) => {
          let d = ''; res.on('data', c => d += c);
          res.on('end', () => { const p = JSON.parse(d).find(t => t.type === 'page' && t.webSocketDebuggerUrl); if (p) resolve(p); else reject(); });
        }).on('error', reject);
      });
      if (tab) break;
    } catch {}
  }

  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const h = (e) => { const m = JSON.parse(e.data); if (m.id === curId) { ws.removeEventListener('message', h); resolve(m.result); } };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');

  // Desktop 1440x900
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  let text = '';
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const res = await send('Runtime.evaluate', { returnByValue: true, expression: 'document.body.innerText' });
    text = res?.result?.value || '';
    if (text.includes('THEYYAM')) break;
  }

  const desktopAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const t = document.body.innerText;
      const img = document.querySelector('.kala-theyyam-stage-img');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        imgSrc: img?.getAttribute('src'),
        imgLoaded: img ? (img.complete && img.naturalWidth > 0) : false,
        hasTheyyam: t.includes('Theyyam Oversized Tee'),
        hasHistory: t.includes('THE LIVING RITUAL OF NORTH MALABAR'),
        hasAnatomy: t.includes('ANATOMY OF THE ARTWORK'),
        hasSpecs: t.includes('GARMENT DATA & SPECIFICATIONS'),
        hasRani: t.toLowerCase().includes('rani ki vav'),
        hasKathakali: t.toLowerCase().includes('kathakali'),
        hasEllora: t.toLowerCase().includes('ellora caves'),
      };
    })()`
  });
  console.log('Desktop Audit:', JSON.stringify(desktopAudit.result.value, null, 2));

  const dShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'shop_theyyam_desktop.png'), Buffer.from(dShot.data, 'base64'));

  // Test toggling Front View and clicking Add to Bag
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btns = Array.from(document.querySelectorAll('.kala-theyyam-angle-btn'));
      btns[0]?.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 400));
  const afterFront = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `document.querySelector('.kala-theyyam-stage-img')?.getAttribute('src')`
  });
  console.log('After clicking FRONT VIEW:', afterFront.result.value);

  // Mobile 390x844
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 1400));
  const mobAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth })`
  });
  console.log('Mobile Audit:', JSON.stringify(mobAudit.result.value));
  const mShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'shop_theyyam_mobile.png'), Buffer.from(mShot.data, 'base64'));

  chromeProc.kill();
})();
