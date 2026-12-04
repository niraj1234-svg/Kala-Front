const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-audit-' + Date.now());

async function runAudit() {
  console.log('Launching Headless Chrome...');
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  // Wait for remote debugging to be ready
  let tab = null;
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 400));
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
    console.error('Could not connect to Chrome debugging port.');
    chromeProc.kill();
    process.exit(1);
  }

  console.log('Connected to Chrome tab:', tab.id);

  const WS = globalThis.WebSocket;
  const ws = new WS(tab.webSocketDebuggerUrl);

  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) {
        ws.removeEventListener('message', handler);
        resolve(msg.result);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });

  await new Promise(r => ws.addEventListener('open', r, { once: true }));

  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');

  // Set desktop viewport (1440 x 900)
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  console.log('Navigating to http://localhost:5174/shop ...');
  await send('Page.navigate', { url: 'http://localhost:5174/shop' });
  await new Promise(r => setTimeout(r, 2500));

  // Audit DOM
  const auditResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = Array.from(document.querySelectorAll('.kala-showcase-card'));
      const details = cards.map((card, i) => {
        const titleEl = card.querySelector('.kala-showcase-title');
        const indexEl = card.querySelector('.kala-showcase-index');
        const catEl = card.querySelector('.kala-showcase-category');
        const locEl = card.querySelector('.kala-showcase-location');
        const descEl = card.querySelector('.kala-showcase-desc');
        const priceEl = card.querySelector('.kala-showcase-price');
        const shopLink = card.querySelector('.kala-showcase-shop-btn');
        const frontImg = card.querySelector('.kala-img-front');
        const backImg = card.querySelector('.kala-img-back');
        const toggleBtns = Array.from(card.querySelectorAll('.kala-toggle-btn')).map(b => b.innerText.trim());

        return {
          index: i + 1,
          title: titleEl ? titleEl.innerText.trim() : null,
          indexNum: indexEl ? indexEl.innerText.trim() : null,
          category: catEl ? catEl.innerText.trim() : null,
          location: locEl ? locEl.innerText.trim() : null,
          price: priceEl ? priceEl.innerText.trim() : null,
          shopHref: shopLink ? shopLink.getAttribute('href') : null,
          isLayoutLeft: card.classList.contains('layout-image-left'),
          isLayoutRight: card.classList.contains('layout-image-right'),
          hasFrontImg: !!frontImg && !!frontImg.src,
          hasBackImg: !!backImg && !!backImg.src,
          frontSrc: frontImg ? frontImg.src : null,
          backSrc: backImg ? backImg.src : null,
          toggleOptions: toggleBtns
        };
      });

      // Check for horizontal overflow
      const docWidth = document.documentElement.clientWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const hasHorizontalScroll = scrollWidth > docWidth;

      return {
        productCount: cards.length,
        products: details,
        hasHorizontalScroll,
        scrollWidth,
        docWidth
      };
    })()`,
    returnByValue: true
  });

  console.log('\n=== EDITORIAL SHOWCASE AUDIT RESULTS ===');
  const res = auditResult.result.value;
  console.log(`Product Count: ${res.productCount} (Expected: 4)`);
  console.log(`Horizontal Scroll: ${res.hasHorizontalScroll ? 'FAIL (Overflow detected)' : 'PASS (No overflow)'}`);

  res.products.forEach(p => {
    console.log(`\nProduct ${p.index}: ${p.title}`);
    console.log(`  - Index: ${p.indexNum} | Category: ${p.category}`);
    console.log(`  - Location: ${p.location} | Price: ${p.price}`);
    console.log(`  - Layout: ${p.isLayoutLeft ? 'Image LEFT' : p.isLayoutRight ? 'Image RIGHT' : 'UNKNOWN'}`);
    console.log(`  - Shop Link: ${p.shopHref}`);
    console.log(`  - Front Image: ${p.hasFrontImg ? 'Present' : 'MISSING'}`);
    console.log(`  - Back Image: ${p.hasBackImg ? 'Present' : 'MISSING'}`);
    console.log(`  - Mobile Toggle: ${p.toggleOptions.join(' / ')}`);
  });

  // Capture Desktop Screenshot
  console.log('\nCapturing Desktop Full-Page Screenshot...');
  const layoutMetrics = await send('Page.getLayoutMetrics');
  const fullHeight = Math.ceil(layoutMetrics.contentSize.height);

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: fullHeight,
    deviceScaleFactor: 1.5,
    mobile: false
  });
  await new Promise(r => setTimeout(r, 600));

  const desktopScreenshot = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true
  });

  const desktopPath = path.join(ARTIFACT_DIR, 'kala_editorial_shop_desktop.png');
  fs.writeFileSync(desktopPath, Buffer.from(desktopScreenshot.data, 'base64'));
  console.log(`Desktop Screenshot saved to: ${desktopPath}`);

  // Test Mobile Viewport (375 x 812)
  console.log('\nSwitching to Mobile Viewport (375 x 812)...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise(r => setTimeout(r, 1000));

  // Check mobile overflow and toggle
  const mobileAudit = await send('Runtime.evaluate', {
    expression: `(() => {
      const docWidth = document.documentElement.clientWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      return {
        hasHorizontalScroll: scrollWidth > docWidth,
        docWidth,
        scrollWidth
      };
    })()`,
    returnByValue: true
  });
  console.log(`Mobile Horizontal Scroll: ${mobileAudit.result.value.hasHorizontalScroll ? 'FAIL (Overflow)' : 'PASS (Clean)'}`);

  const mobileMetrics = await send('Page.getLayoutMetrics');
  const mobileFullHeight = Math.ceil(mobileMetrics.contentSize.height);

  await send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: mobileFullHeight,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise(r => setTimeout(r, 600));

  const mobileScreenshot = await send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true
  });

  const mobilePath = path.join(ARTIFACT_DIR, 'kala_editorial_shop_mobile.png');
  fs.writeFileSync(mobilePath, Buffer.from(mobileScreenshot.data, 'base64'));
  console.log(`Mobile Screenshot saved to: ${mobilePath}`);

  ws.close();
  chromeProc.kill();
  console.log('\nAudit complete and Chrome closed cleanly.');
  process.exit(0);
}

runAudit().catch(err => {
  console.error('Audit error:', err);
  process.exit(1);
});
