const { spawn } = require('child_process');
const fs = require('fs');

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-6products';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9495',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const res = await fetch('http://127.0.0.1:9495/json/new?http://localhost:5174/shop', { method: 'PUT' });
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

    // 1. Desktop 1440x900
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://localhost:5174/shop' });
    await new Promise(r => setTimeout(r, 2000));

    const desktopEval = await send('Runtime.evaluate', {
      expression: `(() => {
        const cards = Array.from(document.querySelectorAll('.kala-shop-product-card'));
        const grid = document.querySelector('.kala-shop-products-grid');
        const gridStyles = grid ? window.getComputedStyle(grid) : null;

        const cardDetails = cards.map((c, i) => {
          const titleEl = c.querySelector('.kala-card-title');
          const seriesEl = c.querySelector('.kala-card-series-tag');
          const priceEl = c.querySelector('.kala-card-price');
          const frontImg = c.querySelector('.kala-card-front-img');
          const hoverImg = c.querySelector('.kala-card-hover-img');
          const rect = c.getBoundingClientRect();
          return {
            index: i + 1,
            title: titleEl ? titleEl.innerText.trim() : null,
            series: seriesEl ? seriesEl.innerText.trim() : null,
            price: priceEl ? priceEl.innerText.trim() : null,
            frontSrc: frontImg ? frontImg.getAttribute('src') : null,
            hoverSrc: hoverImg ? hoverImg.getAttribute('src') : null,
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width)
          };
        });

        return {
          cardCount: cards.length,
          gridColumns: gridStyles ? gridStyles.gridTemplateColumns : null,
          cards: cardDetails
        };
      })()`,
      returnByValue: true
    });

    console.log('--- 6 PRODUCTS EVALUATION ---');
    console.log(JSON.stringify(desktopEval.result.value, null, 2));

    // Full page desktop screenshot
    const fullShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const fullPath = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase8_6products_full_desktop.png';
    fs.writeFileSync(fullPath, Buffer.from(fullShot.data, 'base64'));
    console.log('[PASS] Full page desktop screenshot saved to:', fullPath);

    // Mobile screenshot (390x844)
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise(r => setTimeout(r, 800));
    const mobileShot = await send('Page.captureScreenshot', { format: 'png' });
    const mobilePath = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase8_6products_mobile.png';
    fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, 'base64'));
    console.log('[PASS] Mobile screenshot saved to:', mobilePath);

    ws.close();
  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

run();
