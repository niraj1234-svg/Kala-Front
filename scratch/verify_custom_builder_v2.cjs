const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9235',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-builder-v2-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9235/json', (res) => {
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

  // 1. Desktop 1440x900
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const ready = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `Boolean(document.querySelector('.kala-bulk-compact-name'))`
    });
    if (ready?.result?.value) break;
  }

  // Click Hero CTA -> scroll smoothly to builder section
  await send('Runtime.evaluate', { expression: `document.querySelector('#start-project-hero-btn')?.click()` });
  await new Promise(r => setTimeout(r, 900));

  const dAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const names = Array.from(document.querySelectorAll('.kala-bulk-compact-name')).map(el => ({
        text: el.innerText,
        truncated: el.scrollWidth > el.clientWidth + 1,
      }));
      const modeTitle = document.querySelectorAll('.mode-btn-title');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        compactNames: names,
        modeTitles: Array.from(modeTitle).map(m => ({ text: m.innerText, lines: m.getClientRects().length })),
      };
    })()`
  });
  console.log('Desktop Builder Audit:', JSON.stringify(dAudit.result.value, null, 2));

  const dTop = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_builder_v2_desktop_top.png'), Buffer.from(dTop.data, 'base64'));

  // Capture full page height so we see Step 1-4 cleanly
  const metrics = await send('Page.getLayoutMetrics');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: Math.ceil(metrics.contentSize.height), deviceScaleFactor: 1, mobile: false });
  await new Promise(r => setTimeout(r, 250));
  const dFull = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_builder_v2_desktop_full.png'), Buffer.from(dFull.data, 'base64'));

  // 2. Mobile 390x844
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  await new Promise(r => setTimeout(r, 1200));
  await send('Runtime.evaluate', { expression: `document.querySelector('#start-project-hero-btn')?.click()` });
  await new Promise(r => setTimeout(r, 900));

  const mAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    })`
  });
  console.log('Mobile Builder Audit:', JSON.stringify(mAudit.result.value));

  const mTop = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_builder_v2_mobile_top.png'), Buffer.from(mTop.data, 'base64'));

  const mMetrics = await send('Page.getLayoutMetrics');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: Math.ceil(mMetrics.contentSize.height), deviceScaleFactor: 1, mobile: true });
  await new Promise(r => setTimeout(r, 250));
  const mFull = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'custom_builder_v2_mobile_full.png'), Buffer.from(mFull.data, 'base64'));

  ws.close();
  chromeProc.kill();
  process.exit(0);
})();
