const { spawn } = require('child_process');
const fs = require('fs');

async function testWishlist() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-wishlist-test';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9497',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const res = await fetch('http://127.0.0.1:9497/json/new?http://localhost:5174/shop', { method: 'PUT' });
        const pageData = await res.json();
        wsUrl = pageData.webSocketDebuggerUrl;
        if (wsUrl) break;
      } catch (e) {}
    }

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
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://localhost:5174/shop' });
    await new Promise(r => setTimeout(r, 1500));

    // Click wishlist button
    await send('Runtime.evaluate', {
      expression: `(() => {
        const btn = document.querySelector('.kala-card-wishlist-btn');
        btn.click();
      })()`
    });

    // Wait 300ms for React re-render
    await new Promise(r => setTimeout(r, 300));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        const btn = document.querySelector('.kala-card-wishlist-btn');
        return {
          isSavedClass: btn.classList.contains('saved'),
          localStorage: localStorage.getItem('kala_wishlist'),
          navbarBadgeCount: document.querySelector('.kala-nav-badge')?.innerText
        };
      })()`,
      returnByValue: true
    });
    console.log('Async Wishlist Check Result:', check.result.value);

    ws.close();
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

testWishlist();
