const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');

async function testPage() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-test-banner';
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9333',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await new Promise((resolve, reject) => {
          http.get('http://127.0.0.1:9333/json/version', r => {
            let d = '';
            r.on('data', c => d += c);
            r.on('end', () => resolve(JSON.parse(d)));
          }).on('error', reject);
        });
        wsUrl = res.webSocketDebuggerUrl;
        if (wsUrl) break;
      } catch (e) {}
    }

    if (!wsUrl) throw new Error('Could not get wsUrl');

    const ws = new WebSocket(wsUrl);
    await new Promise(resolve => ws.onopen = resolve);

    let msgId = 1;
    function send(method, params = {}) {
      return new Promise(resolve => {
        const id = msgId++;
        const handler = (evt) => {
          const msg = JSON.parse(evt.data);
          if (msg.id === id) {
            ws.removeEventListener('message', handler);
            resolve(msg);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    await send('Page.enable');
    await send('Page.navigate', { url: 'http://localhost:5173/' });
    await new Promise(r => setTimeout(r, 2500));

    const evalRes = await send('Runtime.evaluate', {
      expression: 'document.body.innerText'
    });
    const text = evalRes.result?.result?.value || '';
    console.log('Body contains BUSINESS BRANDING SOLUTIONS?', text.includes('BUSINESS BRANDING SOLUTIONS'));
    console.log('Body contains SERVICES?', text.includes('SERVICES'));

    const headerEval = await send('Runtime.evaluate', {
      expression: 'document.querySelector("header")?.outerHTML || document.querySelector("nav")?.outerHTML || "no header"'
    });
    console.log('Header snippet:', (headerEval.result?.result?.value || '').substring(0, 300));

    const screenshot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\current_live_check.png', Buffer.from(screenshot.result.data, 'base64'));
    console.log('Screenshot saved to current_live_check.png');

    ws.close();
  } finally {
    chrome.kill();
  }
}

testPage().catch(console.error);
