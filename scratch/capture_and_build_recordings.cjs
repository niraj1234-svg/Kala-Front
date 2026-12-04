const http = require('http');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-rec-' + Date.now());
const FRAMES_DIR = path.join(ARTIFACT_DIR, 'recording_frames');

if (!fs.existsSync(FRAMES_DIR)) {
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
}

async function record() {
  console.log('--- STARTING HIGH-FIDELITY SCREEN RECORDINGS & CAPTURES ---');

  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--remote-debugging-port=9222',
    `--user-data-dir=${TEMP_PROFILE}`,
    '--disable-gpu',
    'about:blank'
  ], { detached: false, stdio: 'ignore' });

  let tab = null;
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 300));
    try {
      tab = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9222/json', (res) => {
          let data = '';
          res.on('data', chunk => data += chunk);
          res.on('end', () => {
            try {
              const list = JSON.parse(data);
              const p = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
              if (p) resolve(p);
              else reject(new Error('No page'));
            } catch (e) { reject(e); }
          });
        }).on('error', reject);
      });
      if (tab) break;
    } catch (e) {}
  }

  const WS = globalThis.WebSocket;
  const ws = new WS(tab.webSocketDebuggerUrl);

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

  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  await send('Page.enable');
  await send('Runtime.enable');

  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false
  });

  // 1. LOAD HOMEPAGE & CAPTURE EMBROIDERY SHOWCASE FRAMES
  console.log('Loading Homepage...');
  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 2000));

  // Enable manual scrub mode
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.querySelector('.kala-scrub-toggle-btn');
      if (btn && !btn.classList.contains('active')) btn.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 300));

  // Get clip bounds for Lotus card and Peacock card
  const lotusRect = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const card = document.querySelectorAll('.kala-embroidery-card')[0];
      const r = card.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()`
  });

  const peacockRect = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const card = document.querySelectorAll('.kala-embroidery-card')[1];
      const r = card.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()`
  });

  console.log('Lotus Card rect:', lotusRect.result.value);
  console.log('Peacock Card rect:', peacockRect.result.value);

  // Frame values for opening and closing sequence:
  // 0.0 -> 1.0 (Opening), then pause at 1.0, then 1.0 -> 0.0 (Closing), then pause
  const progressSequence = [
    0.0, 0.08, 0.16, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.0, 1.0, 1.0,
    0.92, 0.82, 0.72, 0.62, 0.50, 0.38, 0.26, 0.15, 0.05, 0.0, 0.0
  ];

  console.log('Capturing frames for Lotus Bloom recording...');
  for (let i = 0; i < progressSequence.length; i++) {
    const val = progressSequence[i];
    await send('Runtime.evaluate', {
      expression: `(() => {
        const slider = document.querySelector('.kala-scrub-slider');
        if (slider) {
          slider.value = ${val};
          slider.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    });
    await new Promise(r => setTimeout(r, 120));

    // Clip screenshot of lotus
    const lRect = lotusRect.result.value;
    const shotLotus = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      clip: {
        x: lRect.x,
        y: lRect.y,
        width: lRect.width,
        height: lRect.height,
        scale: 1
      }
    });
    fs.writeFileSync(path.join(FRAMES_DIR, `lotus_frame_${String(i).padStart(3, '0')}.png`), Buffer.from(shotLotus.data, 'base64'));
  }

  console.log('Capturing frames for Peacock Fan recording...');
  for (let i = 0; i < progressSequence.length; i++) {
    const val = progressSequence[i];
    await send('Runtime.evaluate', {
      expression: `(() => {
        const slider = document.querySelector('.kala-scrub-slider');
        if (slider) {
          slider.value = ${val};
          slider.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    });
    await new Promise(r => setTimeout(r, 120));

    const pRect = peacockRect.result.value;
    const shotPeacock = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      clip: {
        x: pRect.x,
        y: pRect.y,
        width: pRect.width,
        height: pRect.height,
        scale: 1
      }
    });
    fs.writeFileSync(path.join(FRAMES_DIR, `peacock_frame_${String(i).padStart(3, '0')}.png`), Buffer.from(shotPeacock.data, 'base64'));
  }

  // 2. CAPTURE PROPERLY CENTERED SHOP VINE TRANSITION
  console.log('Capturing Shop Page Floral Vine Transition...');
  await send('Page.navigate', { url: 'http://localhost:5173/shop' });
  await new Promise(r => setTimeout(r, 1800));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const divider = document.querySelector('.kala-vine-divider');
      if (divider) divider.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotShop = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_shop_vine_transition.png'), Buffer.from(shotShop.data, 'base64'));

  // 3. CAPTURE PROPERLY CENTERED CUSTOM APPAREL VINE FLOURISH
  console.log('Capturing Custom Apparel Page Process Vine Flourish...');
  await send('Page.navigate', { url: 'http://localhost:5173/custom-apparel' });
  await new Promise(r => setTimeout(r, 1800));

  await send('Runtime.evaluate', {
    expression: `(() => {
      const divider = document.querySelector('.kala-vine-divider');
      if (divider) divider.scrollIntoView({ behavior: 'instant', block: 'center' });
    })()`
  });
  await new Promise(r => setTimeout(r, 600));

  const shotCustom = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'phase9_1_custom_vine_flourish.png'), Buffer.from(shotCustom.data, 'base64'));

  ws.close();
  chromeProc.kill();

  console.log('Frames captured. Now compiling animated screen recordings with Python Pillow...');
  const pythonScript = `
import os
import glob
from PIL import Image

ARTIFACT_DIR = r"${ARTIFACT_DIR}"
FRAMES_DIR = os.path.join(ARTIFACT_DIR, "recording_frames")

def make_gif(pattern, out_name):
    files = sorted(glob.glob(os.path.join(FRAMES_DIR, pattern)))
    if not files:
        print("No files for", pattern)
        return
    images = [Image.open(f).convert("RGBA") for f in files]
    out_path = os.path.join(ARTIFACT_DIR, out_name)
    # Convert RGBA to RGB with Warm Ivory background for ultra-crisp luxury GIF rendering
    rgb_images = []
    for img in images:
        bg = Image.new("RGB", img.size, (242, 235, 221))
        bg.paste(img, mask=img.split()[3])
        rgb_images.append(bg)
    rgb_images[0].save(out_path, save_all=True, append_images=rgb_images[1:], duration=140, loop=0)
    print(f"Generated {out_name}: {len(rgb_images)} frames, {os.path.getsize(out_path)} bytes")

make_gif("lotus_frame_*.png", "phase9_1_lotus_opening_closing.gif")
make_gif("peacock_frame_*.png", "phase9_1_peacock_opening_closing.gif")
`;

  fs.writeFileSync(path.join(ARTIFACT_DIR, 'compile_recordings.py'), pythonScript);
  execSync('python "' + path.join(ARTIFACT_DIR, 'compile_recordings.py') + '"', { stdio: 'inherit' });
  console.log('--- ALL RECORDINGS AND SCREENSHOTS CREATED SUCCESSFULLY ---');
}

record().catch(console.error);
