const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9229',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-bespoke-simple-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9229/json', (res) => {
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
  await send('Page.navigate', { url: 'http://localhost:5173/bespoke' });
  let text = '';
  for (let t = 0; t < 25; t++) {
    await new Promise(r => setTimeout(r, 300));
    const res = await send('Runtime.evaluate', { returnByValue: true, expression: 'document.body.innerText' });
    text = res?.result?.value || '';
    if (text.includes('REQUEST A PRIVATE CONSULTATION')) break;
  }

  const audit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const u = document.body.innerText.toUpperCase();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        tagline: document.querySelector('#bespoke-hero-title')?.innerText || '',
        heroBtn: document.querySelector('#start-bespoke-hero-btn')?.innerText || '',
        hasFormHeading: u.includes('REQUEST A PRIVATE CONSULTATION'),
        hasGovernance: u.includes('DESIGN APPROVAL & TRANSPARENCY'),
        hasLivingThread: u.includes('THE LIVING THREAD'),
        hasClosingSection: u.includes('YOUR IDEA DESERVES ITS OWN FORM'),
        scrollYBeforeClick: window.scrollY,
      };
    })()`
  });
  console.log('Desktop Audit:', JSON.stringify(audit.result.value, null, 2));

  const dShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'bespoke_simple_desktop.png'), Buffer.from(dShot.data, 'base64'));

  // Click hero button and verify smooth scroll + input focus
  await send('Runtime.evaluate', { expression: `document.querySelector('#start-bespoke-hero-btn')?.click()` });
  await new Promise(r => setTimeout(r, 900));
  const afterClick = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({
      scrollYAfterClick: window.scrollY,
      formTop: document.querySelector('#bespoke-enquiry-section')?.getBoundingClientRect().top,
      activeElementId: document.activeElement?.id || ''
    })`
  });
  console.log('After Hero CTA Click:', JSON.stringify(afterClick.result.value));

  // Mobile 390x844
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://localhost:5173/bespoke' });
  await new Promise(r => setTimeout(r, 1200));
  const mobAudit = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth })`
  });
  console.log('Mobile Audit:', JSON.stringify(mobAudit.result.value));
  const mShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'bespoke_simple_mobile.png'), Buffer.from(mShot.data, 'base64'));

  chromeProc.kill();
})();
