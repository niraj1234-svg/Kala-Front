const { spawn } = require('child_process');
const fs = require('fs');

async function inspect() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-inspect-bespoke-file';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9489',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const res = await fetch('http://127.0.0.1:9489/json/new', { method: 'PUT' });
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
    await send('Page.navigate', { url: 'http://localhost:5174/bespoke' });
    await new Promise(r => setTimeout(r, 2500));

    const res = await send('Runtime.evaluate', {
      expression: `(() => {
        const sections = Array.from(document.querySelectorAll('section')).map(s => s.className);
        const headings = Array.from(document.querySelectorAll('h1, h2, h3')).map(h => h.innerText.trim());
        const bodyText = document.body.innerText;
        return {
          sections,
          headings,
          hasRemovedParts: {
            hero: bodyText.includes('MADE FOR YOU. DESIGNED TO BE YOURS'),
            bespokeExperience: bodyText.includes('THE BESPOKE EXPERIENCE'),
            craftsmanship: bodyText.includes('CRAFTSMANSHIP & TECHNIQUES'),
            garmentCommissions: bodyText.includes('GARMENT COMMISSIONS'),
            consultationPolicy: bodyText.includes('TRANSPARENT CONSULTATION POLICY')
          },
          hasForm: !!document.querySelector('.kala-bespoke-form')
        };
      })()`,
      returnByValue: true
    });

    console.log('Bespoke Evaluation:', res.result.value);

    // Desktop screenshot
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_bespoke_clean_desktop.png', Buffer.from(shot.data, 'base64'));
    console.log('[PASS] Saved desktop screenshot!');

    // Mobile screenshot (390x844)
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise(r => setTimeout(r, 600));
    const mobileShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_bespoke_clean_mobile.png', Buffer.from(mobileShot.data, 'base64'));
    console.log('[PASS] Saved mobile screenshot!');

    ws.close();
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

inspect();
