const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-hero-' + Date.now());

async function run() {
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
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

  if (!tab) {
    console.error('Failed to connect to headless Chrome');
    chromeProc.kill();
    process.exit(1);
  }

  const WS = globalThis.WebSocket;
  const ws = new WS(tab.webSocketDebuggerUrl);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) {
        ws.removeEventListener('message', handler);
        if (msg.error) reject(msg.error);
        else resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');

  const viewports = [
    { name: 'hero_desktop_1440.png', width: 1440, height: 900, mobile: false },
    { name: 'hero_tablet_768.png', width: 768, height: 1024, mobile: true },
    { name: 'hero_mobile_390.png', width: 390, height: 844, mobile: true },
  ];

  for (const vp of viewports) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: vp.mobile
    });
    await send('Page.navigate', { url: 'http://localhost:5173/' });
    await new Promise(r => setTimeout(r, 2000));

    const metricsRes = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const hero = document.querySelector('.kala-home-hero');
        const logo = document.querySelector('.kala-hero-brand-logo');
        const label = document.querySelector('.kala-hero-drop-label');
        const front = document.querySelector('.kala-hero-tee-img-front');
        const back = document.querySelector('.kala-hero-tee-img-back');
        const btn = document.querySelector('.kala-hero-shop-btn');
        const nav = document.querySelector('.kala-header');
        const rect = (el) => el ? el.getBoundingClientRect().toJSON() : null;
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
          navRect: rect(nav),
          heroRect: rect(hero),
          logoLoaded: logo ? (logo.complete && logo.naturalWidth > 0) : false,
          logoRect: rect(logo),
          labelText: label ? label.innerText : '',
          labelRect: rect(label),
          frontLoaded: front ? (front.complete && front.naturalWidth > 0) : false,
          frontSrc: front ? front.getAttribute('src') : '',
          frontRect: rect(front),
          backLoaded: back ? (back.complete && back.naturalWidth > 0) : false,
          backSrc: back ? back.getAttribute('src') : '',
          backRect: rect(back),
          btnText: btn ? btn.innerText : '',
          btnHref: btn ? btn.getAttribute('href') : '',
          btnRect: rect(btn),
        };
      })()`
    });

    console.log(`=== VIEWPORT ${vp.width}x${vp.height} ===`);
    console.log(JSON.stringify(metricsRes.result.value, null, 2));

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const outPath = path.join(ARTIFACT_DIR, vp.name);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved ${vp.name}`);
  }

  // Test clicking SHOP NOW button on desktop
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });
  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `document.querySelector('.kala-hero-shop-btn')?.click()`
  });
  await new Promise(r => setTimeout(r, 1200));

  const navAfterClick = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `({ pathname: window.location.pathname, title: document.querySelector('.kala-shop-intro-title')?.innerText || '' })`
  });
  console.log('After clicking SHOP NOW:', JSON.stringify(navAfterClick.result.value));

  try { chromeProc.kill(); } catch (e) {}
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
