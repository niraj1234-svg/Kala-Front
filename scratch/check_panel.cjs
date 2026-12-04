const http = require('http');
async function run() {
  const data = await new Promise((res, rej) => {
    http.get('http://127.0.0.1:9222/json', r => {
      let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
  const tab = data.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!tab) {
    console.log('No tab found on 9222');
    return;
  }
  const ws = new (globalThis.WebSocket)(tab.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const handler = (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id === curId) { ws.removeEventListener('message', handler); resolve(msg.result); }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });
  const evalRes = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const panel = document.querySelector(".kala-search-modal-panel");
      if (!panel) return { found: false };
      const rect = panel.getBoundingClientRect();
      const body = document.querySelector(".kala-search-modal-body");
      const cats = document.querySelector(".kala-search-categories-bar");
      const backdrop = document.querySelector(".kala-search-overlay-backdrop");
      return {
        found: true,
        backdropRect: backdrop ? backdrop.getBoundingClientRect() : null,
        backdropStyle: backdrop ? {
          display: getComputedStyle(backdrop).display,
          alignItems: getComputedStyle(backdrop).alignItems,
          padding: getComputedStyle(backdrop).padding,
          overflowY: getComputedStyle(backdrop).overflowY
        } : null,
        panelRect: rect,
        panelStyle: {
          display: getComputedStyle(panel).display,
          height: getComputedStyle(panel).height,
          maxHeight: getComputedStyle(panel).maxHeight,
          overflow: getComputedStyle(panel).overflow,
          position: getComputedStyle(panel).position,
          top: getComputedStyle(panel).top,
          margin: getComputedStyle(panel).margin
        },
        catsRect: cats ? cats.getBoundingClientRect() : null,
        bodyRect: body ? body.getBoundingClientRect() : null,
        bodyChildren: body ? body.children.length : 0
      };
    })()`
  });
  console.log(JSON.stringify(evalRes, null, 2));
  ws.close();
}
run().catch(console.error);
