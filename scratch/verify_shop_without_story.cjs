const { spawn } = require('child_process');
const fs = require('fs');

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-no-story';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9494',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const res = await fetch('http://127.0.0.1:9494/json/new?http://localhost:5174/shop', { method: 'PUT' });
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
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://localhost:5174/shop' });
    await new Promise(r => setTimeout(r, 1800));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        const bodyText = document.body.innerText;
        return {
          hasStorySection: !!document.querySelector('.kala-shop-story-section'),
          hasStoryText: bodyText.includes('THE ART OF WEARING A STORY'),
          hasHeritageDesc: bodyText.includes('artistic heritage into contemporary everyday expression'),
          cardCount: document.querySelectorAll('.kala-shop-product-card').length,
          titles: Array.from(document.querySelectorAll('.kala-card-title')).map(t => t.innerText.trim())
        };
      })()`,
      returnByValue: true
    });

    console.log('--- STORY SECTION REMOVAL AUDIT ---');
    console.log(JSON.stringify(check.result.value, null, 2));

    const fullShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const fullPath = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_shop_clean_no_story_desktop.png';
    fs.writeFileSync(fullPath, Buffer.from(fullShot.data, 'base64'));
    console.log('[PASS] Full page screenshot saved to:', fullPath);

    ws.close();
  } catch (err) {
    console.error(err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

run();
