const http = require('http');

function getActiveTab() {
  return new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const list = JSON.parse(data);
          const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) resolve(page);
          else reject(new Error('No page found'));
        } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function auditPages() {
  const WS = globalThis.WebSocket;
  const page = await getActiveTab();
  const ws = new WS(page.webSocketDebuggerUrl);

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

  ws.addEventListener('open', async () => {
    console.log('Connected to CDP');
    await send('Page.enable');
    await send('Runtime.enable');

    const urls = [
      { name: 'SHOP PAGE', url: 'http://localhost:5174/shop' },
      { name: 'BESPOKE PAGE', url: 'http://localhost:5174/bespoke' }
    ];

    const forbiddenPhrases = [
      'FUTURE VAULT DROPS',
      'CURATED ATELIER',
      'CRAFTED IN HERITAGE',
      'DISCIPLINE, THREAD & HERITAGE',
      'NOT JUST WHAT YOU WEAR',
      'THE ART OF WEARING A STORY',
      'MADE FOR YOU. DESIGNED TO BE YOURS',
      'THE BESPOKE EXPERIENCE',
      'CRAFTSMANSHIP & TECHNIQUES',
      'GARMENT COMMISSIONS',
      'Transparent Consultation Policy'
    ];

    for (const item of urls) {
      console.log(`\n========================================`);
      console.log(`Navigating to ${item.name} (${item.url})...`);
      console.log(`========================================`);
      await send('Page.navigate', { url: item.url });
      await new Promise(r => setTimeout(r, 2000));

      const evalRes = await send('Runtime.evaluate', {
        expression: `document.body.innerText`,
        returnByValue: true
      });

      const pageText = (evalRes?.result?.value || '').toUpperCase();

      for (const phrase of forbiddenPhrases) {
        const found = pageText.includes(phrase.toUpperCase());
        console.log(`  - [${found ? 'FAIL ❌' : 'PASS ✓'}] "${phrase}" is ${found ? 'STILL IN DOM!' : 'CLEANLY REMOVED'}`);
      }
    }

    ws.close();
    process.exit(0);
  });
}

auditPages().catch(err => {
  console.error(err);
  process.exit(1);
});
