const fs = require('fs');
const path = require('path');

async function verifyBespoke() {
  console.log('--- STARTING PHASE 6 KALA BESPOKE VERIFICATION ---');

  // 1. Create a new target page on /bespoke
  const newPageRes = await fetch('http://127.0.0.1:9222/json/new?http://localhost:5173/bespoke', { method: 'PUT' });
  const pageData = await newPageRes.json();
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
  await send('Page.enable');
  await send('Runtime.enable');
  await new Promise(r => setTimeout(r, 2000));

  // 2. Desktop 1440x900 Setup & DOM Evaluation
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false
  });

  const domReport = await send('Runtime.evaluate', {
    expression: `(() => {
      const heroEyebrow = document.querySelector('.kala-bespoke-eyebrow')?.innerText || '';
      const heroTitle = document.querySelector('.kala-bespoke-hero-title')?.innerText || '';
      const heroDesc = document.querySelector('.kala-bespoke-hero-desc')?.innerText || '';
      const beginBtn = !!document.getElementById('begin-design-journey-btn');

      const journeySteps = Array.from(document.querySelectorAll('.kala-journey-card')).map(c => ({
        num: c.querySelector('.kala-journey-step-num')?.innerText || '',
        title: c.querySelector('.kala-journey-title')?.innerText || ''
      }));

      const craftCards = Array.from(document.querySelectorAll('.kala-craft-card')).map(c => ({
        title: c.querySelector('.kala-craft-title')?.innerText || '',
        badge: c.querySelector('.kala-craft-badge')?.innerText || ''
      }));

      const commissions = Array.from(document.querySelectorAll('.kala-commission-card')).map(c => ({
        title: c.querySelector('.commission-title')?.innerText || ''
      }));

      const policyQuote = document.querySelector('.statement-quote')?.innerText || '';
      const timelineItems = Array.from(document.querySelectorAll('.kala-governance-timeline .timeline-item')).map(t => ({
        num: t.querySelector('.timeline-marker')?.innerText || '',
        title: t.querySelector('strong')?.innerText || ''
      }));

      const closingTitle = document.querySelector('.kala-closing-title')?.innerText || '';

      const docEl = document.documentElement;
      const overflow = {
        scrollWidth: docEl.scrollWidth,
        clientWidth: docEl.clientWidth,
        hasOverflow: docEl.scrollWidth > docEl.clientWidth
      };

      return {
        heroEyebrow,
        heroTitle: heroTitle.replace(/\\n/g, ' '),
        heroDesc,
        beginBtn,
        journeySteps,
        craftCards,
        commissions,
        policyQuote,
        timelineItems,
        closingTitle,
        overflow
      };
    })()`,
    returnByValue: true
  });

  console.log('--- BESPOKE DOM AUDIT (DESKTOP 1440PX) ---');
  console.log(JSON.stringify(domReport.result.value, null, 2));

  // 3. Form Validation Test (Empty submit)
  console.log('\n--- TESTING FORM VALIDATION (EMPTY SUBMIT) ---');
  await send('Runtime.evaluate', {
    expression: `document.querySelector('.kala-submit-btn').click()`
  });
  await new Promise(r => setTimeout(r, 300));

  const emptyErrors = await send('Runtime.evaluate', {
    expression: `Array.from(document.querySelectorAll('.field-error-text')).map(e => e.innerText)`,
    returnByValue: true
  });
  console.log('Empty Form Submission Errors:', emptyErrors.result.value);

  // 4. Form Submission Flow (Valid Data)
  console.log('\n--- TESTING CONSULTATION SUBMISSION FLOW ---');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const setReactVal = (el, val) => {
        const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setReactVal(document.getElementById('bespoke-name'), 'Ananya Birla');
      setReactVal(document.getElementById('bespoke-email'), 'ananya@example.com');
      setReactVal(document.getElementById('bespoke-phone'), '9876543210');
      setReactVal(document.getElementById('bespoke-date'), '2026-12-05');
      setReactVal(document.getElementById('bespoke-idea'), 'Custom gold metallic zardozi embroidery of Indian heritage sun motif on black heavyweight drop-shoulder tee');

      document.querySelector('.kala-submit-btn').click();
    })()`
  });
  await new Promise(r => setTimeout(r, 700));

  const submissionResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const successCard = document.querySelector('.kala-bespoke-success-card');
      if (!successCard) return null;
      return {
        headline: successCard.querySelector('.success-headline')?.innerText,
        summaryRows: Array.from(successCard.querySelectorAll('.summary-row')).map(r => ({
          label: r.querySelector('.summary-label')?.innerText,
          val: r.querySelector('.summary-val')?.innerText
        })),
        disclaimer: successCard.querySelector('.confirmation-disclaimer')?.innerText,
        whatsAppHref: successCard.querySelector('.consultation-cta')?.getAttribute('href')
      };
    })()`,
    returnByValue: true
  });
  console.log('Consultation Brief Result:', JSON.stringify(submissionResult.result.value, null, 2));

  // 5. Capture Desktop Screenshot
  const desktopShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const desktopPath = 'C:/Users/91766/.gemini/antigravity/brain/d36d000a-422f-42f4-9479-0d1025c8fb31/kala_bespoke_desktop.png';
  fs.writeFileSync(desktopPath, Buffer.from(desktopShot.data, 'base64'));
  console.log('Saved desktop screenshot to', desktopPath, `(${Buffer.from(desktopShot.data, 'base64').length} bytes)`);

  // 6. Test Responsive Viewports for Overflow
  console.log('\n--- TESTING RESPONSIVE VIEWPORTS ---');
  const viewports = [
    { width: 1440, height: 900, label: '1440px Desktop' },
    { width: 1280, height: 800, label: '1280px Laptop' },
    { width: 768, height: 1024, label: '768px Tablet' },
    { width: 390, height: 844, label: '390px Mobile' },
    { width: 360, height: 740, label: '360px Small Mobile' },
  ];

  const vpResults = [];
  for (const vp of viewports) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: vp.width < 768
    });
    await new Promise(r => setTimeout(r, 400));

    const evalRes = await send('Runtime.evaluate', {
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
    vpResults.push({ ...vp, ...evalRes.result.value });
  }
  console.table(vpResults);

  // 7. Capture Mobile Screenshot (390px)
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true
  });
  await new Promise(r => setTimeout(r, 600));

  const mobileShot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const mobilePath = 'C:/Users/91766/.gemini/antigravity/brain/d36d000a-422f-42f4-9479-0d1025c8fb31/kala_bespoke_mobile.png';
  fs.writeFileSync(mobilePath, Buffer.from(mobileShot.data, 'base64'));
  console.log('Saved mobile screenshot to', mobilePath, `(${Buffer.from(mobileShot.data, 'base64').length} bytes)`);

  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${pageData.id}`, { method: 'PUT' });
  console.log('\nAll Phase 6 verifications completed successfully!');
}

verifyBespoke().catch(console.error);
