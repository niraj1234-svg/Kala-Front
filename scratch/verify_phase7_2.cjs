const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');

async function runVerification() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-7-2';
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9444',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9444/json/new?http://localhost:5173/', { method: 'PUT' });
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
      fs.writeFileSync(`C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\${filename}`, Buffer.from(screenshot.data, 'base64'));
      console.log(`Captured ${filename} (${width}x${height})`);
    }

    // 1. Homepage header verification (confirming announcement bar is 100% gone)
    await capture('http://localhost:5173/', 1440, 900, 'kala_phase7_2_header_clean.png');

    // 2. Wishlist empty state (desktop & mobile)
    await capture('http://localhost:5173/wishlist', 1440, 900, 'kala_phase7_2_wishlist_desktop.png');
    await capture('http://localhost:5173/wishlist', 390, 844, 'kala_phase7_2_wishlist_mobile.png');

    // 3. Cart empty state (desktop & mobile)
    await capture('http://localhost:5173/cart', 1440, 900, 'kala_phase7_2_cart_desktop.png');
    await capture('http://localhost:5173/cart', 390, 844, 'kala_phase7_2_cart_mobile.png');

    // 4. Account unauthenticated login & register (desktop & mobile)
    await capture('http://localhost:5173/account', 1440, 900, 'kala_phase7_2_account_login_desktop.png');
    await capture('http://localhost:5173/account?tab=register', 1440, 900, 'kala_phase7_2_account_register_desktop.png');
    await capture('http://localhost:5173/account', 390, 844, 'kala_phase7_2_account_mobile.png');

    ws.close();
  } finally {
    chrome.kill();
  }
}

runVerification().catch(console.error);
