const { spawn } = require('child_process');
const fs = require('fs');

async function verifyCartPolicy() {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const userDataDir = 'f:\\Final kala\\scratch\\chrome-verify-7-2-1';
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9666',
    '--user-data-dir=' + userDataDir,
    '--no-first-run',
    '--no-default-browser-check'
  ]);

  try {
    let wsUrl = null;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300));
      try {
        const res = await fetch('http://127.0.0.1:9666/json/new?http://localhost:5173/cart', { method: 'PUT' });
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

    // 1. Inject a cart item below ₹699 into localStorage under kala_guest_cart (e.g. ₹499 item)
    await send('Runtime.evaluate', {
      expression: `(() => {
        const testItem = {
          id: 'test-bihari-tee-m',
          productId: 'kala-bihari-story-premium-t-shirt',
          name: 'The Bihari Story Oversized T-Shirt',
          price: 499,
          size: 'M',
          color: 'Olive Green',
          image: '/products/kala-bihari-story-front.png',
          quantity: 1,
          customization: null
        };
        localStorage.setItem('kala_guest_cart', JSON.stringify([testItem]));
      })()`
    });

    // 2. Reload cart page on Desktop (1440x900)
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await send('Page.navigate', { url: 'http://localhost:5173/cart' });
    await new Promise(r => setTimeout(r, 2000));

    // Evaluate DOM state
    const evalResult = await send('Runtime.evaluate', {
      expression: `(() => {
        const bodyText = document.body.innerText;
        const subtotalText = document.querySelector('.kala-summary-row span:nth-child(2)')?.innerText || '';
        const shippingText = document.querySelector('.kala-shipping-free')?.innerText || '';
        const totalText = document.querySelector('.kala-summary-total-val')?.innerText || '';
        const shippingBanner = document.querySelector('.kala-cart-shipping-status')?.innerText || '';
        const subtitle = document.querySelector('.kala-cart-subtitle')?.innerText || '';
        
        const trustRows = Array.from(document.querySelectorAll('.kala-cart-trust-row')).map(r => r.innerText.trim());

        return {
          bodyContains699: bodyText.includes('699'),
          bodyContains50Charge: bodyText.includes('₹50'),
          bodyContainsInsured: bodyText.toLowerCase().includes('insured'),
          subtotalText,
          shippingText,
          totalText,
          shippingBanner,
          subtitle,
          trustRows
        };
      })()`,
      returnByValue: true
    });

    console.log('DOM Evaluation Result:', JSON.stringify(evalResult.result.value, null, 2));

    const shotDesktop = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase7_2_1_cart_desktop.png', Buffer.from(shotDesktop.data, 'base64'));
    console.log('Saved kala_phase7_2_1_cart_desktop.png');

    // 3. Capture on Mobile (390x844)
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true
    });
    await new Promise(r => setTimeout(r, 500));
    const shotMobile = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31\\kala_phase7_2_1_cart_mobile.png', Buffer.from(shotMobile.data, 'base64'));
    console.log('Saved kala_phase7_2_1_cart_mobile.png');

    // 4. Test quantity increase to 2 (₹499 * 2 = ₹998)
    await send('Runtime.evaluate', {
      expression: `(() => {
        const plusBtn = document.querySelectorAll('.kala-cart-stepper-btn')[1];
        if (plusBtn) plusBtn.click();
      })()`
    });
    await new Promise(r => setTimeout(r, 800));

    const afterQtyResult = await send('Runtime.evaluate', {
      expression: `(() => {
        const subtotal = document.querySelector('.kala-summary-row span:nth-child(2)')?.innerText || '';
        const total = document.querySelector('.kala-summary-total-val')?.innerText || '';
        const qtyVal = document.querySelector('.kala-cart-stepper-input')?.value || '';
        return { subtotal, total, qtyVal };
      })()`,
      returnByValue: true
    });
    console.log('After Quantity Increase to 2:', JSON.stringify(afterQtyResult.result.value, null, 2));

    // 5. Clean up test item
    await send('Runtime.evaluate', {
      expression: `localStorage.removeItem('kala_guest_cart');`
    });

    ws.close();
  } finally {
    chrome.kill();
  }
}

verifyCartPolicy().catch(console.error);
