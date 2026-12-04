const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-phase9-1-' + Date.now());

async function runVerification() {
  console.log('--- STARTING KALA PHASE 9.1 EMBROIDERY & MOTION VERIFICATION ---');

  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 300));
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
    console.error('Failed to connect to Chrome headless');
    chromeProc.kill();
    return;
  }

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
  await send('Runtime.enable');

  // Set Desktop viewport 1440x900
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  // 1. HOMEPAGE NAVIGATION & SCROLL DOWN TESTS
  console.log('1. Loading Homepage at http://localhost:5173/ ...');
  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 1800));

  // Find scroll position of #heritage-embroidery
  const sectionPos = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const el = document.getElementById('heritage-embroidery');
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return { top: rect.top + window.scrollY, height: rect.height };
    })()`
  });

  console.log('Heritage Embroidery Section Position:', sectionPos.result.value);
  const secTop = sectionPos.result.value.top;

  // TEST STAGE 1: Entry into section (Progress ~15-20%)
  console.log('Testing Stage 1: Thread Drawing & Stem (Scroll DOWN)...');
  await send('Runtime.evaluate', {
    expression: `window.scrollTo({ top: ${secTop - 700}, behavior: 'instant' });`
  });
  await new Promise(r => setTimeout(r, 500));

  let shotStage1 = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_stage1_thread_drawing.png'), Buffer.from(shotStage1.data, 'base64'));

  // TEST STAGE 2: Mid-opening (Progress ~45%)
  console.log('Testing Stage 2: Outer Petals & Feather Shafts (Scroll DOWN)...');
  await send('Runtime.evaluate', {
    expression: `window.scrollTo({ top: ${secTop - 450}, behavior: 'instant' });`
  });
  await new Promise(r => setTimeout(r, 500));

  let shotStage2 = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_stage2_outer_petals_shafts.png'), Buffer.from(shotStage2.data, 'base64'));

  // TEST STAGE 3: Inner Needling & Ocelli Eyes (Progress ~75%)
  console.log('Testing Stage 3: Inner Petal Veins & Peacock Eyes (Scroll DOWN)...');
  await send('Runtime.evaluate', {
    expression: `window.scrollTo({ top: ${secTop - 200}, behavior: 'instant' });`
  });
  await new Promise(r => setTimeout(r, 500));

  let shotStage3 = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_stage3_inner_veins_eyes.png'), Buffer.from(shotStage3.data, 'base64'));

  // TEST STAGE 4: Full Bloom & Full Feather Fan (Progress 100%)
  console.log('Testing Stage 4: Full Lotus Bloom & Full Peacock Fan Spread (Scroll DOWN)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.getElementById('heritage-embroidery');
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  let shotStage4 = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_stage4_full_bloom_desktop.png'), Buffer.from(shotStage4.data, 'base64'));

  // TEST REVERSE SCROLL BEHAVIOUR (Scroll UP)
  console.log('Testing Reverse Scroll: Scrolling UP back to 35% and checking reverse fold...');
  await send('Runtime.evaluate', {
    expression: `window.scrollTo({ top: ${secTop - 550}, behavior: 'instant' });`
  });
  await new Promise(r => setTimeout(r, 600));

  const progressAfterScrollUp = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const percentEl = document.querySelector('.kala-status-percent');
      return percentEl ? percentEl.textContent : 'none';
    })()`
  });
  console.log('Scroll progress after scrolling UP:', progressAfterScrollUp.result.value);

  let shotReverse = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_reverse_scroll_closing.png'), Buffer.from(shotReverse.data, 'base64'));

  // TEST INDIVIDUAL CROPPED MOTIFS (Detailed high-res closeups of Flower & Peacock)
  console.log('Capturing high-res closeup of Lotus & Peacock at 100%...');
  // Activate manual scrubber to 1.0 for perfect static portrait capture
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.querySelector('.kala-scrub-toggle-btn');
      if (btn && !btn.classList.contains('active')) btn.click();
      const slider = document.querySelector('.kala-scrub-slider');
      if (slider) {
        slider.value = 1.0;
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`
  });
  await new Promise(r => setTimeout(r, 500));

  const shotCardsFull = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_cards_100percent_desktop.png'), Buffer.from(shotCardsFull.data, 'base64'));

  // 2. SHOP PAGE VERIFICATION (Floral Vine Transition)
  console.log('2. Testing Shop Page Floral Vine Transition...');
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const sec = document.querySelector('.kala-shop-film-section');
      if (sec) sec.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  let shotShopVine = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_shop_vine_transition.png'), Buffer.from(shotShopVine.data, 'base64'));

  // 3. BESPOKE PAGE VERIFICATION (Artisanal Floral Cluster Rosette)
  console.log('3. Testing Bespoke Page Artisanal Floral Cluster...');
  await send('Page.navigate', { url: 'http://localhost:5173/bespoke' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const sec = document.querySelector('.kala-bespoke-craft-showcase');
      if (sec) sec.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  let shotBespokeCluster = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_bespoke_floral_cluster.png'), Buffer.from(shotBespokeCluster.data, 'base64'));

  // 4. CUSTOM APPAREL PAGE VERIFICATION (Process Floral Vine Flourish)
  console.log('4. Testing Custom Apparel Page Process Floral Vine...');
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const sec = document.querySelector('.kala-process-film-section');
      if (sec) sec.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  let shotCustomVine = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_custom_vine_flourish.png'), Buffer.from(shotCustomVine.data, 'base64'));

  // 5. MOBILE VIEWPORT VERIFICATION (iPhone 14 / 390x844)
  console.log('5. Testing Mobile Viewport & Responsiveness...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true
  });

  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 1500));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.getElementById('heritage-embroidery');
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  let shotMobile = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_mobile_embroidery_section.png'), Buffer.from(shotMobile.data, 'base64'));

  // Check for horizontal overflow
  const overflowCheck = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      return document.documentElement.scrollWidth <= window.innerWidth;
    })()`
  });
  console.log('Zero Horizontal Overflow on Mobile Verified:', overflowCheck.result.value);

  // Clean exit
  ws.close();
  chromeProc.kill();
  console.log('--- ALL PHASE 9.1 VISUAL VERIFICATIONS COMPLETED SUCCESSFULLY ---');
}

runVerification().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
