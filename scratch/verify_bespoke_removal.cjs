const { spawn } = require('child_process');
const fs = require('fs');

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-bespoke';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9492',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 200));
      try {
        const res = await fetch('http://127.0.0.1:9492/json/new?http://localhost:5174/bespoke', { method: 'PUT' });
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
    await send('Page.navigate', { url: 'http://localhost:5174/bespoke' });
    await new Promise(r => setTimeout(r, 1800));

    const check = await send('Runtime.evaluate', {
      expression: `(() => {
        const bodyText = document.body.innerText;
        return {
          removedChecks: {
            hasBespokeHero: !!document.querySelector('.kala-bespoke-hero-section') || bodyText.includes('MADE FOR YOU. DESIGNED TO BE YOURS'),
            hasBespokeExperience: !!document.querySelector('.kala-experience-section') || bodyText.includes('THE BESPOKE EXPERIENCE'),
            hasCraftsmanshipTechniques: !!document.querySelector('.kala-craft-section') || bodyText.includes('CRAFTSMANSHIP & TECHNIQUES'),
            hasGarmentCommissions: !!document.querySelector('.kala-commissions-section') || bodyText.includes('GARMENT COMMISSIONS'),
            hasTransparentConsultationPolicy: !!document.querySelector('.kala-policy-section') || bodyText.includes('TRANSPARENT CONSULTATION POLICY')
          },
          presentChecks: {
            hasEnquirySection: !!document.querySelector('.kala-enquiry-section'),
            hasFormTitle: bodyText.includes('REQUEST A PRIVATE CONSULTATION'),
            hasFormInputs: {
              nameInput: !!document.querySelector('#bespoke-name'),
              emailInput: !!document.querySelector('#bespoke-email'),
              phoneInput: !!document.querySelector('#bespoke-phone'),
              modeSelect: !!document.querySelector('#bespoke-mode'),
              garmentSelect: !!document.querySelector('#bespoke-garment'),
              ideaTextarea: !!document.querySelector('#bespoke-idea'),
              submitBtn: !!document.querySelector('.kala-submit-btn')
            }
          }
        };
      })()`,
      returnByValue: true
    });

    console.log('--- BESPOKE PAGE REMOVAL AUDIT ---');
    console.log(JSON.stringify(check.result.value, null, 2));

    // Capture desktop full page
    const fullShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const fullDesktopPath = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_bespoke_clean_desktop.png';
    fs.writeFileSync(fullDesktopPath, Buffer.from(fullShot.data, 'base64'));
    console.log('[PASS] Full page desktop screenshot saved to:', fullDesktopPath);

    // Capture mobile (390x844)
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise(r => setTimeout(r, 600));
    const mobileShot = await send('Page.captureScreenshot', { format: 'png' });
    const mobilePath = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_bespoke_clean_mobile.png';
    fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, 'base64'));
    console.log('[PASS] Mobile screenshot saved to:', mobilePath);

    ws.close();
  } catch (err) {
    console.error(err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

run();
