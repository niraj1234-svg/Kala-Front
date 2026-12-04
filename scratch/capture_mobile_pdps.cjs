const { spawn } = require('child_process');
const fs = require('fs');

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-mobile-pdps';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9466',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9466/json/new?http://localhost:5174/shop', { method: 'PUT' });
        const pageData = await res.json();
        wsUrl = pageData.webSocketDebuggerUrl;
        if (wsUrl) break;
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not get page wsUrl');

    const ws = new WebSocket(wsUrl);
    await new Promise(resolve => ws.onopen = resolve);

    let msgId = 1;
    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = msgId++;
        const handler = (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.id === id) {
            ws.removeEventListener('message', handler);
            if (msg.error) reject(msg.error);
            else resolve(msg.result);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    await send('Page.enable');
    await send('Runtime.enable');

    async function capture(url, width, height, filename) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 768
      });
      await send('Page.navigate', { url });
      await new Promise(r => setTimeout(r, 2000));
      const screenshot = await send('Page.captureScreenshot', { format: 'png' });
      const dest = `C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\${filename}`;
      fs.writeFileSync(dest, Buffer.from(screenshot.data, 'base64'));
      console.log(`[PASS] Captured ${filename} (${width}x${height})`);
    }

    await capture('http://localhost:5174/product/kathakali', 390, 844, 'kala_phase8_pdp_kathakali_mobile.png');
    await capture('http://localhost:5174/product/ellora-caves', 390, 844, 'kala_phase8_pdp_ellora_mobile.png');
    await capture('http://localhost:5174/product/theyyam', 390, 844, 'kala_phase8_pdp_theyyam_mobile.png');

    // Test Search Modal
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://localhost:5174/shop' });
    await new Promise(r => setTimeout(r, 2000));
    // Click search trigger in navbar
    await send('Runtime.evaluate', {
      expression: `(() => {
        const btn = document.querySelector('.kala-nav-action-btn[aria-label*="Search"]');
        if (btn) btn.click();
      })()`
    });
    await new Promise(r => setTimeout(r, 600));
    // Type 'Rani'
    await send('Runtime.evaluate', {
      expression: `(() => {
        const input = document.querySelector('.kala-search-input');
        if (input) {
          input.value = 'Rani';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`
    });
    await new Promise(r => setTimeout(r, 1000));
    const searchScreenshot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase8_search_yuga_desktop.png', Buffer.from(searchScreenshot.data, 'base64'));
    console.log('[PASS] Captured kala_phase8_search_yuga_desktop.png');

    ws.close();
  } catch (err) {
    console.error(err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

run();
