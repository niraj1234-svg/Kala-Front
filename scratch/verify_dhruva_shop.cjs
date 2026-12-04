const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9233',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-dhruva-shop-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9233/json', (res) => {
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

  // 1. Desktop / Laptop 1440x900
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });

  for (let t = 0; t < 30; t++) {
    await new Promise(r => setTimeout(r, 300));
    const ready = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const imgs = Array.from(document.querySelectorAll('.kala-dhruva-page img'));
        return imgs.length >= 4 && imgs.every(img => img.complete && img.naturalWidth > 0);
      })()`
    });
    if (ready?.result?.value) break;
  }

  const desktopAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const imgs = Array.from(document.querySelectorAll('.kala-dhruva-page img')).map(img => ({
        src: img.getAttribute('src'),
        complete: img.complete,
        w: img.naturalWidth,
        h: img.naturalHeight,
      }));
      const txt = document.body.innerText;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        images: imgs,
        hasSomethingCooking: txt.includes("Something's"),
        hasLimited100: txt.includes('100 pieces') || txt.includes('100 Pieces'),
        hasDhruvaTitle: txt.includes('Dhruva Long Sleeve T-shirt'),
        hasOldTheyyam: txt.toUpperCase().includes('THEYYAM'),
      };
    })()`
  });
  console.log('Desktop Audit:', JSON.stringify(desktopAudit.result.value, null, 2));

  // Capture Desktop above-the-fold Hero + Cosmic header
  const dTop = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'dhruva_shop_desktop_top.png'), Buffer.from(dTop.data, 'base64'));

  // Capture Desktop full page
  const metrics = await send('Page.getLayoutMetrics');
  const fullHeight = Math.ceil(metrics.contentSize.height);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: fullHeight, deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 250));
  const dFull = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'dhruva_shop_desktop_full.png'), Buffer.from(dFull.data, 'base64'));

  // Test interactive Read More & Pre-Book modal at 1440x900
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Runtime.evaluate', { expression: `document.querySelector('.kala-dhruva-readmore-btn')?.click()` });
  await new Promise(r => setTimeout(r, 200));
  await send('Runtime.evaluate', { expression: `document.querySelector('#dhruva-hero-prebook-btn')?.click()` });
  await new Promise(r => setTimeout(r, 250));
  const modalState = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      upcomingVisible: Boolean(document.querySelector('.kala-dhruva-upcoming-panel')),
      prebookModalOpen: Boolean(document.querySelector('#prebook-modal-title')),
    })`
  });
  console.log('Interactive Check:', JSON.stringify(modalState.result.value));

  // 2. Mobile 390x844
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const ready = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const imgs = Array.from(document.querySelectorAll('.kala-dhruva-page img'));
        return imgs.length >= 4 && imgs.every(img => img.complete && img.naturalWidth > 0);
      })()`
    });
    if (ready?.result?.value) break;
  }

  const mobileAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    })`
  });
  console.log('Mobile Audit:', JSON.stringify(mobileAudit.result.value));

  const mTop = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'dhruva_shop_mobile_top.png'), Buffer.from(mTop.data, 'base64'));

  // Capture mobile full scroll
  const mMetrics = await send('Page.getLayoutMetrics');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: Math.ceil(mMetrics.contentSize.height), deviceScaleFactor: 1, mobile: true });
  await new Promise(r => setTimeout(r, 250));
  const mFull = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'dhruva_shop_mobile_full.png'), Buffer.from(mFull.data, 'base64'));

  ws.close();
  chromeProc.kill();
  process.exit(0);
})();
