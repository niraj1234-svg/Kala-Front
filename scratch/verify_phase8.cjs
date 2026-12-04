const { spawn } = require('child_process');
const fs = require('fs');

async function runPhase8Verification() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-phase8';
  if (fs.existsSync(userDataDir)) {
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9455',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9455/json/new?http://localhost:5174/shop', { method: 'PUT' });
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

    async function evaluate(expression) {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (res.exceptionDetails) {
        throw new Error('Evaluation failed: ' + JSON.stringify(res.exceptionDetails));
      }
      return res.result.value;
    }

    async function capture(url, width, height, filename) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 768
      });
      await send('Page.navigate', { url });
      await new Promise(r => setTimeout(r, 2200));
      const screenshot = await send('Page.captureScreenshot', { format: 'png' });
      const dest = `C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\${filename}`;
      fs.writeFileSync(dest, Buffer.from(screenshot.data, 'base64'));
      console.log(`[PASS] Captured ${filename} (${width}x${height})`);
    }

    console.log('--- 1. VERIFYING /shop (DESKTOP) ---');
    await capture('http://localhost:5174/shop', 1440, 900, 'kala_phase8_shop_desktop.png');

    const shopData = await evaluate(`(() => {
      const cards = Array.from(document.querySelectorAll('.kala-shop-product-card'));
      return {
        cardCount: cards.length,
        products: cards.map(c => {
          const title = c.querySelector('.kala-card-title')?.innerText?.trim() || '';
          const price = c.querySelector('.kala-card-price')?.innerText?.trim() || '';
          const category = c.querySelector('.kala-card-category')?.innerText?.trim() || '';
          const badge = c.querySelector('.kala-badge-gold')?.innerText?.trim() || '';
          const sizes = Array.from(c.querySelectorAll('.kala-card-size-pill')).map(s => s.innerText.trim());
          const img = c.querySelector('.kala-card-product-img')?.getAttribute('src') || '';
          return { title, price, category, badge, sizes, img };
        })
      };
    })()`);

    console.log('Shop Data:', JSON.stringify(shopData, null, 2));

    console.log('--- 2. VERIFYING /shop (MOBILE) ---');
    await capture('http://localhost:5174/shop', 390, 844, 'kala_phase8_shop_mobile.png');

    console.log('--- 3. VERIFYING PDP: RANI KI VAV ---');
    await capture('http://localhost:5174/product/rani-ki-vav', 1440, 900, 'kala_phase8_pdp_rani_desktop.png');
    await capture('http://localhost:5174/product/rani-ki-vav', 390, 844, 'kala_phase8_pdp_rani_mobile.png');

    const raniData = await evaluate(`(() => {
      return {
        title: document.querySelector('.kala-pdp-title')?.innerText?.trim(),
        price: document.querySelector('.kala-pdp-price')?.innerText?.trim(),
        badge: document.querySelector('.kala-pdp-badge')?.innerText?.trim(),
        sizes: Array.from(document.querySelectorAll('.kala-pdp-size-btn')).map(b => b.innerText.trim()),
        colors: Array.from(document.querySelectorAll('.kala-pdp-swatch-btn')).map(s => s.getAttribute('title') || s.getAttribute('aria-label')),
        technique: document.querySelector('.kala-pdp-craft-title')?.innerText?.trim(),
      };
    })()`);
    console.log('Rani Ki Vav PDP Data:', JSON.stringify(raniData, null, 2));

    console.log('--- 4. VERIFYING PDP: KATHAKALI ---');
    await capture('http://localhost:5174/product/kathakali', 1440, 900, 'kala_phase8_pdp_kathakali_desktop.png');

    console.log('--- 5. VERIFYING PDP: ELLORA CAVES ---');
    await capture('http://localhost:5174/product/ellora-caves', 1440, 900, 'kala_phase8_pdp_ellora_desktop.png');

    console.log('--- 6. VERIFYING PDP: THEYYAM ---');
    await capture('http://localhost:5174/product/theyyam', 1440, 900, 'kala_phase8_pdp_theyyam_desktop.png');

    console.log('--- 7. ADD TO CART & CART FLOW TEST ---');
    await send('Page.navigate', { url: 'http://localhost:5174/product/rani-ki-vav' });
    await new Promise(r => setTimeout(r, 2000));

    // Select size 'L'
    await evaluate(`(() => {
      const sizeBtns = Array.from(document.querySelectorAll('.kala-pdp-size-btn'));
      const lBtn = sizeBtns.find(b => b.innerText.trim() === 'L');
      if (lBtn) lBtn.click();
    })()`);
    await new Promise(r => setTimeout(r, 500));

    // Click Add to Cart
    await evaluate(`(() => {
      const addBtn = document.querySelector('.kala-pdp-add-bag-btn');
      if (addBtn) addBtn.click();
    })()`);
    await new Promise(r => setTimeout(r, 1200));

    // Navigate to Cart
    await capture('http://localhost:5174/cart', 1440, 900, 'kala_phase8_cart_with_yuga_desktop.png');

    const cartData = await evaluate(`(() => {
      const items = Array.from(document.querySelectorAll('.kala-cart-item'));
      const total = document.querySelector('.kala-summary-total-val')?.innerText?.trim() || document.querySelector('.kala-cart-total-value')?.innerText?.trim();
      return {
        itemCount: items.length,
        items: items.map(it => ({
          title: it.querySelector('.kala-cart-item-title')?.innerText?.trim(),
          price: it.querySelector('.kala-cart-item-price')?.innerText?.trim(),
          meta: it.querySelector('.kala-cart-item-meta')?.innerText?.trim(),
        })),
        total
      };
    })()`);
    console.log('Cart Verification Data:', JSON.stringify(cartData, null, 2));

    console.log('--- 8. BIHARI STORY PRESERVATION CHECK ---');
    await capture('http://localhost:5174/product/kala-bihari-story-premium-t-shirt', 1440, 900, 'kala_phase8_bihari_story_preserved_pdp.png');
    const bihariData = await evaluate(`(() => {
      return {
        title: document.querySelector('.kala-pdp-title')?.innerText?.trim(),
        price: document.querySelector('.kala-pdp-price')?.innerText?.trim(),
      };
    })()`);
    console.log('Bihari Story Check:', JSON.stringify(bihariData, null, 2));

    ws.close();
    console.log('=== VERIFICATION COMPLETED SUCCESSFULLY ===');
  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
}

runPhase8Verification();
