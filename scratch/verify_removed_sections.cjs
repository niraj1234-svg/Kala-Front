const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

(async () => {
  const chromeProc = spawn('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', [
    '--headless=new', '--remote-debugging-port=9224',
    '--user-data-dir=' + path.join(process.env.TEMP, 'chrome-verify-rm3-' + Date.now()),
    '--disable-gpu', 'about:blank'
  ], { stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 250));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9224/json', (res) => {
          let d = '';
          res.on('data', c => d += c);
          res.on('end', () => {
            const list = JSON.parse(d);
            const p = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
            if (p) resolve(p); else reject(new Error('no tab'));
          });
        }).on('error', reject);
      });
      if (tab) break;
    } catch {}
  }

  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 1;
  const send = (method, params = {}) => new Promise((resolve) => {
    const curId = id++;
    const h = (e) => {
      const m = JSON.parse(e.data);
      if (m.id === curId) { ws.removeEventListener('message', h); resolve(m.result); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({ id: curId, method, params }));
  });
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');

  const checks = [
    { path: '/', forbidden: ['SIGNATURE STREETWEAR PIECE', 'THE BIHARI STORY T-SHIRT'] },
    { path: '/shop', forbidden: ['CINEMATIC COLLECTION PREVIEW', 'THE ATELIER IN MOTION'] },
    { path: '/bespoke', forbidden: ['CINEMATIC ATELIER DIALOGUE', 'THE PRIVATE ATELIER'] },
    { path: '/custom-apparel', forbidden: ['PRECISION AT SCALE', 'From initial vector artwork separation'] },
  ];

  for (const c of checks) {
    await send('Page.navigate', { url: 'http://localhost:5173' + c.path });
    let text = '';
    for (let t = 0; t < 20; t++) {
      await new Promise(r => setTimeout(r, 300));
      const res = await send('Runtime.evaluate', {
        returnByValue: true,
        expression: `document.querySelector('main')?.innerText || document.body?.innerText || ''`
      });
      text = res?.result?.value || '';
      if (text.length > 50) break;
    }
    const found = c.forbidden.filter(term => text.toLowerCase().includes(term.toLowerCase()));
    console.log(c.path, '-> main text length:', text.length, '| forbidden present:', found);
  }
  chromeProc.kill();
})();
