async function testAllViewports() {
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
  await new Promise(r => setTimeout(r, 1500));

  const viewports = [
    { width: 1440, height: 900, label: '1440px Desktop' },
    { width: 1280, height: 800, label: '1280px Laptop' },
    { width: 768, height: 1024, label: '768px Tablet' },
    { width: 390, height: 844, label: '390px Mobile' },
    { width: 360, height: 740, label: '360px Small Mobile' },
  ];

  const results = [];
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
    results.push({ ...vp, ...evalRes.result.value });
  }

  console.log('VIEWPORT OVERFLOW RESULTS:');
  console.table(results);

  ws.close();
  await fetch(`http://127.0.0.1:9222/json/close/${pageData.id}`, { method: 'PUT' });
}

testAllViewports().catch(console.error);
