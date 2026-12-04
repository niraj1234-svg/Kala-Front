const fs = require('fs');

async function testValidation() {
  const newPageRes = await fetch('http://127.0.0.1:9222/json/new?http://localhost:5173/custom-apparel', { method: 'PUT' });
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

  // Test 1: Empty Submit -> Click submit and wait 300ms
  await send('Runtime.evaluate', {
    expression: `document.querySelector('.kala-submit-btn').click()`
  });
  await new Promise(r => setTimeout(r, 300));

  const emptyErrors = await send('Runtime.evaluate', {
    expression: `Array.from(document.querySelectorAll('.field-error-text')).map(e => e.innerText)`,
    returnByValue: true
  });
  console.log('Empty Submit Errors (with wait):', emptyErrors.result.value);

  // Test 2: Fill fields with under-MOQ quantity (10)
  await send('Runtime.evaluate', {
    expression: `(() => {
      const setReactVal = (el, val) => {
        const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setReactVal(document.getElementById('custom-full-name'), 'Siddharth Roy');
      setReactVal(document.getElementById('custom-email'), 'siddharth@kala.co');
      setReactVal(document.getElementById('custom-phone'), '9876543210');
      setReactVal(document.getElementById('custom-quantity'), '10');
      setReactVal(document.getElementById('custom-design-req'), 'Embroidery requirements for technical conference badges');
    })()`
  });
  await new Promise(r => setTimeout(r, 200));

  // Click submit again
  await send('Runtime.evaluate', {
    expression: `document.querySelector('.kala-submit-btn').click()`
  });
  await new Promise(r => setTimeout(r, 300));

  const underMoqErrors = await send('Runtime.evaluate', {
    expression: `Array.from(document.querySelectorAll('.field-error-text')).map(e => e.innerText)`,
    returnByValue: true
  });
  console.log('Under-MOQ Submit Errors (with wait):', underMoqErrors.result.value);

  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${pageData.id}`, { method: 'PUT' });
}

testValidation().catch(console.error);
