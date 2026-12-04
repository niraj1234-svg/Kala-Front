const { spawn } = require('child_process');
const fs = require('fs');

async function testSearchModal() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-test-search';
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9555',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9555/json/new?http://localhost:5173/', { method: 'PUT' });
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

    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });

    await send('Page.navigate', { url: 'http://localhost:5173/' });
    await new Promise(r => setTimeout(r, 2000));

    // Open Search Modal by clicking the search icon button in navbar
    await send('Runtime.evaluate', {
      expression: `(() => {
        const searchBtn = document.querySelector('.kala-icon-btn[aria-label*="Search"]') || document.querySelector('button[aria-label="Search"]');
        if (searchBtn) searchBtn.click();
      })()`
    });
    await new Promise(r => setTimeout(r, 800));

    const modalShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase7_2_search_modal_live.png', Buffer.from(modalShot.data, 'base64'));
    console.log('Saved kala_phase7_2_search_modal_live.png');

    // Type query "oversized"
    await send('Runtime.evaluate', {
      expression: `(() => {
        const input = document.querySelector('.kala-search-input');
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, 'oversized');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`
    });
    await new Promise(r => setTimeout(r, 800));

    const resultsShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase7_2_search_results_live.png', Buffer.from(resultsShot.data, 'base64'));
    console.log('Saved kala_phase7_2_search_results_live.png');

    ws.close();
  } finally {
    chrome.kill();
  }
}

testSearchModal().catch(console.error);
