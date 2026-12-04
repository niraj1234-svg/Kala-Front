const fs = require('fs');
const path = require('path');

async function run() {
  console.log('Testing native CDP communication with Chrome...');
  
  // 1. Create a new target page
  const newPageRes = await fetch('http://127.0.0.1:9222/json/new?http://localhost:5173/custom-apparel', { method: 'PUT' });
  const pageData = await newPageRes.json();
  console.log('Target created:', pageData.id, pageData.webSocketDebuggerUrl);

  const ws = new WebSocket(pageData.webSocketDebuggerUrl);

  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('Connected to WebSocket!');

  // Enable Page & Runtime
  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  // Wait 2.5s for page render
  await new Promise(r => setTimeout(r, 2500));

  // Test Desktop 1440x900
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  // Evaluate DOM
  const evalResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const heroTitle = document.querySelector('.kala-custom-hero-title')?.innerText || '';
      const heroDesc = document.querySelector('.kala-custom-hero-desc')?.innerText || '';
      const startBtn = !!document.getElementById('start-project-hero-btn');
      
      const serviceCards = Array.from(document.querySelectorAll('.kala-service-card')).map(c => ({
        title: c.querySelector('.kala-service-title')?.innerText || '',
        features: Array.from(c.querySelectorAll('.kala-service-features li')).map(li => li.innerText.trim())
      }));

      const processCards = Array.from(document.querySelectorAll('.kala-process-card')).map(c => ({
        num: c.querySelector('.kala-process-number')?.innerText || '',
        title: c.querySelector('.kala-process-title')?.innerText || ''
      }));

      const moqHeadline = document.querySelector('.kala-moq-headline')?.innerText || '';
      const formExists = !!document.querySelector('.kala-enquiry-form');
      const bizCallout = document.querySelector('.callout-title')?.innerText || '';
      const closingTitle = document.querySelector('.closing-cta-title')?.innerText || '';

      const docEl = document.documentElement;
      const overflow = {
        scrollWidth: docEl.scrollWidth,
        clientWidth: docEl.clientWidth,
        hasOverflow: docEl.scrollWidth > docEl.clientWidth
      };

      return {
        heroTitle: heroTitle.replace(/\\n/g, ' '),
        heroDesc,
        startBtn,
        serviceCards,
        processCards,
        moqHeadline,
        formExists,
        bizCallout,
        closingTitle,
        overflow
      };
    })()`,
    returnByValue: true
  });

  console.log('DOM Evaluation (Desktop 1440px):', JSON.stringify(evalResult.result.value, null, 2));

  // Test Empty Form Validation
  console.log('Testing Empty Form Submission Validation...');
  const emptyValRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const submitBtn = document.querySelector('.kala-submit-btn');
      submitBtn.click();
      const errors = Array.from(document.querySelectorAll('.field-error-text')).map(e => e.innerText);
      return errors;
    })()`,
    returnByValue: true
  });
  console.log('Validation errors on empty submit:', emptyValRes.result.value);

  // Test Under-MOQ Validation (quantity = 10)
  console.log('Testing Under-MOQ (qty = 10) Validation...');
  const moqValRes = await send('Runtime.evaluate', {
    expression: `(() => {
      const nameInput = document.getElementById('custom-full-name');
      const emailInput = document.getElementById('custom-email');
      const phoneInput = document.getElementById('custom-phone');
      const qtyInput = document.getElementById('custom-quantity');
      const reqInput = document.getElementById('custom-design-req');

      const setVal = (el, val) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const setAreaVal = (el, val) => {
        Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setVal(nameInput, 'Rajesh Varma');
      setVal(emailInput, 'rajesh@example.com');
      setVal(phoneInput, '9876543210');
      setVal(qtyInput, '10');
      setAreaVal(reqInput, 'Custom embroidered company polos for tech symposium');

      const submitBtn = document.querySelector('.kala-submit-btn');
      submitBtn.click();

      const errors = Array.from(document.querySelectorAll('.field-error-text')).map(e => e.innerText);
      return errors;
    })()`,
    returnByValue: true
  });
  console.log('Validation errors on under-MOQ submit:', moqValRes.result.value);

  // Capture Desktop Screenshot
  const desktopShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const desktopPath = 'C:/Users/91766/.gemini/antigravity/brain/d36d000a-422f-42f4-9479-0d1025c8fb31/kala_custom_desktop.png';
  fs.writeFileSync(desktopPath, Buffer.from(desktopShot.data, 'base64'));
  console.log('Saved desktop screenshot to', desktopPath, `(${Buffer.from(desktopShot.data, 'base64').length} bytes)`);

  // Mobile Viewport (390px)
  console.log('Testing Mobile Viewport (390x844)...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise(r => setTimeout(r, 1000));

  const mobileEval = await send('Runtime.evaluate', {
    expression: `(() => {
      const docEl = document.documentElement;
      return {
        scrollWidth: docEl.scrollWidth,
        clientWidth: docEl.clientWidth,
        hasOverflow: docEl.scrollWidth > docEl.clientWidth
      };
    })()`,
    returnByValue: true
  });
  console.log('Mobile 390px Overflow Check:', mobileEval.result.value);

  // Capture Mobile Screenshot
  const mobileShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const mobilePath = 'C:/Users/91766/.gemini/antigravity/brain/d36d000a-422f-42f4-9479-0d1025c8fb31/kala_custom_mobile.png';
  fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, 'base64'));
  console.log('Saved mobile screenshot to', mobilePath, `(${Buffer.from(mobileShot.data, 'base64').length} bytes)`);

  // Close target
  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${pageData.id}`, { method: 'PUT' });
  console.log('Verification completed successfully!');
}

run().catch(err => console.error('CDP test failed:', err));
