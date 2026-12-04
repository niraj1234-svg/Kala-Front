const { spawn } = require('child_process');
const fs = require('fs');

async function run() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-phase8-final';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9498',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9498/json/new?http://localhost:5174/shop', { method: 'PUT' });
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
        const grid = document.querySelector('.kala-shop-products-grid');
        const gridStyles = grid ? window.getComputedStyle(grid) : null;
        const cards = Array.from(document.querySelectorAll('.kala-shop-product-card'));
        
        const cardDetails = cards.map(c => {
          const titleEl = c.querySelector('.kala-card-title');
          const seriesEl = c.querySelector('.kala-card-series-tag');
          const priceEl = c.querySelector('.kala-card-price');
          const descEl = c.querySelector('.kala-card-desc');
          const frontImg = c.querySelector('.kala-card-front-img');
          const hoverImg = c.querySelector('.kala-card-hover-img');
          const rect = c.getBoundingClientRect();
          return {
            title: titleEl ? titleEl.innerText.trim() : null,
            series: seriesEl ? seriesEl.innerText.trim() : null,
            price: priceEl ? priceEl.innerText.trim() : null,
            desc: descEl ? descEl.innerText.trim().slice(0, 60) + '...' : null,
            hasFrontImg: !!frontImg && !!frontImg.src,
            frontSrc: frontImg ? frontImg.getAttribute('src') : null,
            hasHoverImg: !!hoverImg && !!hoverImg.src,
            hoverSrc: hoverImg ? hoverImg.getAttribute('src') : null,
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width)
          };
        });

        const introEyebrow = document.querySelector('.kala-shop-intro-eyebrow')?.innerText.trim();
        const introTitle = document.querySelector('.kala-shop-intro-title')?.innerText.trim();
        const introSubtitle = document.querySelector('.kala-shop-intro-subtitle')?.innerText.trim();

        const storyTitle = document.querySelector('.kala-shop-story-title')?.innerText.trim();
        const storyDesc = document.querySelector('.kala-shop-story-desc')?.innerText.trim();

        const bodyText = document.body.innerText;

        return {
          intro: { introEyebrow, introTitle, introSubtitle },
          story: { storyTitle, storyDesc },
          gridColumns: gridStyles ? gridStyles.gridTemplateColumns : null,
          cardCount: cards.length,
          cards: cardDetails,
          absentChecks: {
            hasVaultDrops: bodyText.includes('FUTURE VAULT DROPS'),
            hasCuratedAtelier: bodyText.includes('CURATED ATELIER'),
            hasCollectionCuration: bodyText.includes('COLLECTION CURATION'),
            hasCraftPhilosophy: bodyText.includes('DISCIPLINE, THREAD & HERITAGE'),
            hasBrandClosing: bodyText.includes('NOT JUST WHAT YOU WEAR'),
            hasHeroBanner: !!document.querySelector('.kala-shop-hero') || bodyText.includes('CRAFTED IN HERITAGE')
          }
        };
      })()`,
      returnByValue: true
    });

    console.log('--- DESKTOP EVALUATION ---');
    console.log(JSON.stringify(desktopEval.result.value, null, 2));

    // Capture desktop screenshot
    const desktopShot = await send('Page.captureScreenshot', { format: 'png' });
    const artifactDesktop = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase8_final_shop_desktop.png';
    fs.writeFileSync(artifactDesktop, Buffer.from(desktopShot.data, 'base64'));
    console.log('[PASS] Saved desktop screenshot to:', artifactDesktop);

    // 2. Responsive Mobile checks
    const viewports = [430, 390, 360];
    for (const w of viewports) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 1, mobile: true });
      await new Promise(r => setTimeout(r, 600));

      const overflowCheck = await send('Runtime.evaluate', {
        expression: `(() => {
          const grid = document.querySelector('.kala-shop-products-grid');
          const gridStyles = grid ? window.getComputedStyle(grid) : null;
          return {
            viewportWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            hasHorizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
            gridColumns: gridStyles ? gridStyles.gridTemplateColumns : null
          };
        })()`,
        returnByValue: true
      });
      console.log(`Mobile Viewport ${w}px Check:`, overflowCheck.result.value);
    }

    // Capture 390px mobile screenshot
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise(r => setTimeout(r, 600));
    const mobileShot = await send('Page.captureScreenshot', { format: 'png' });
    const artifactMobile = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase8_final_shop_mobile.png';
    fs.writeFileSync(artifactMobile, Buffer.from(mobileShot.data, 'base64'));
    console.log('[PASS] Saved mobile screenshot to:', artifactMobile);

    // 3. Wishlist toggle verification
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await new Promise(r => setTimeout(r, 600));

    const wishlistCheck = await send('Runtime.evaluate', {
      expression: `(() => {
        const btn = document.querySelector('.kala-card-wishlist-btn');
        if (!btn) return { error: 'No wishlist button found' };
        const initialSaved = btn.classList.contains('saved');
        btn.click();
        const afterClickSaved = btn.classList.contains('saved');
        return { initialSaved, afterClickSaved };
      })()`,
      returnByValue: true
    });
    console.log('Wishlist Toggle Test:', wishlistCheck.result.value);

    // 4. Navigation verification (Click first product card explore button)
    const navCheck = await send('Runtime.evaluate', {
      expression: `(() => {
        const exploreBtn = document.querySelector('.kala-card-explore-btn');
        return {
          href: exploreBtn ? exploreBtn.getAttribute('href') : null
        };
      })()`,
      returnByValue: true
    });
    console.log('Explore Piece Nav Link:', navCheck.result.value);

    ws.close();
  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

run();
