const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9231',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-custom-hero-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9231/json', (res) => {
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
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const res = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const img = document.querySelector('.kala-custom-simple-hero-img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`
    });
    if (res?.result?.value) break;
  }

  const desktopAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const img = document.querySelector('.kala-custom-simple-hero-img');
      const hero = document.querySelector('.kala-custom-hero-simple');
      const h1 = document.querySelector('#custom-hero-title');
      const btn = document.querySelector('#start-project-hero-btn');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        imgSrc: img?.getAttribute('src') || '',
        imgComplete: img?.complete || false,
        imgNaturalWidth: img?.naturalWidth || 0,
        imgNaturalHeight: img?.naturalHeight || 0,
        imgRect: img?.getBoundingClientRect()?.toJSON() || null,
        h1Rect: h1?.getBoundingClientRect()?.toJSON() || null,
        btnRect: btn?.getBoundingClientRect()?.toJSON() || null,
        heroRect: hero?.getBoundingClientRect()?.toJSON() || null,
      };
    })()`
  });
  console.log('Desktop Hero Audit:', JSON.stringify(desktopAudit.result.value, null, 2));

  const dShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_hero_img_desktop.png'), Buffer.from(dShot.data, 'base64'));

  // Test CTA scroll
  await send('Runtime.evaluate', { expression: `document.querySelector('#start-project-hero-btn')?.click()` });
  await new Promise(r => setTimeout(r, 900));
  const scrollRes = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      scrollYAfterClick: window.scrollY,
      builderTop: document.querySelector('#custom-builder-section')?.getBoundingClientRect().top,
    })`
  });
  console.log('After CTA Click:', JSON.stringify(scrollRes.result.value));

  // Mobile 390x844 (scroll back to top on fresh navigation)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const res = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const img = document.querySelector('.kala-custom-simple-hero-img');
        return Boolean(img && img.complete && img.naturalWidth > 0);
      })()`
    });
    if (res?.result?.value) break;
  }

  const mobAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const img = document.querySelector('.kala-custom-simple-hero-img');
      const h1 = document.querySelector('#custom-hero-title');
      const btn = document.querySelector('#start-project-hero-btn');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        imgComplete: img?.complete || false,
        imgNaturalWidth: img?.naturalWidth || 0,
        imgRect: img?.getBoundingClientRect()?.toJSON() || null,
        h1Rect: h1?.getBoundingClientRect()?.toJSON() || null,
        btnRect: btn?.getBoundingClientRect()?.toJSON() || null,
      };
    })()`
  });
  console.log('Mobile Hero Audit:', JSON.stringify(mobAudit.result.value, null, 2));

  const mShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_hero_img_mobile.png'), Buffer.from(mShot.data, 'base64'));

  ws.close();
  chromeProc.kill();
  process.exit(0);
})();
