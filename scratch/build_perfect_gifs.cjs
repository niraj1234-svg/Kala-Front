const http = require('http');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ARTIFACT_DIR = 'C:\\Users\\91766\\.gemini\\antigravity\\brain\\d36d000a-422f-42f4-9479-0d1025c8fb31';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const TEMP_PROFILE = path.join(process.env.TEMP, 'chrome-kala-gif-' + Date.now());
const RAW_DIR = path.join(ARTIFACT_DIR, 'raw_viewport_frames');

if (!fs.existsSync(RAW_DIR)) {
  fs.mkdirSync(RAW_DIR, { recursive: true });
}

async function record() {
  console.log('--- STARTING HIGH-PRECISION MOTION RECORDER ---');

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
    deviceScaleFactor: 1,
    mobile: false
  });

  console.log('Loading Homepage...');
  await send('Page.navigate', { url: 'http://localhost:5173/' });
  await new Promise(r => setTimeout(r, 2000));

  // Scroll #heritage-embroidery so that the cards are perfectly centered in viewport
  await send('Runtime.evaluate', {
    expression: `(() => {
      const sec = document.getElementById('heritage-embroidery');
      sec.scrollIntoView({ behavior: 'instant', block: 'center' });
      const btn = document.querySelector('.kala-scrub-toggle-btn');
      if (btn && !btn.classList.contains('active')) btn.click();
    })()`
  });
  await new Promise(r => setTimeout(r, 400));

  // Get viewport bounding boxes of the two cards
  const boxData = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      const cards = document.querySelectorAll('.kala-embroidery-card');
      const r0 = cards[0].getBoundingClientRect();
      const r1 = cards[1].getBoundingClientRect();
      return {
        lotusBox: [r0.left, r0.top, r0.right, r0.bottom],
        peacockBox: [r1.left, r1.top, r1.right, r1.bottom]
      };
    })()`
  });

  console.log('Box data:', boxData.result.value);
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'box_data.json'), JSON.stringify(boxData.result.value));

  // Sequence of values for opening and closing (24 frames)
  const sequence = [
    0.0, 0.08, 0.18, 0.28, 0.40, 0.52, 0.64, 0.76, 0.88, 1.0, 1.0, 1.0,
    0.90, 0.78, 0.66, 0.54, 0.42, 0.30, 0.20, 0.10, 0.04, 0.0, 0.0
  ];

  console.log(`Capturing ${sequence.length} viewport frames for animation...`);
  for (let i = 0; i < sequence.length; i++) {
    const val = sequence[i];
    await send('Runtime.evaluate', {
      expression: `(() => {
        const slider = document.querySelector('.kala-scrub-slider');
        if (slider) {
          slider.value = ${val};
          slider.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    });
    await new Promise(r => setTimeout(r, 100));

    const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(RAW_DIR, `frame_${String(i).padStart(3, '0')}.png`), Buffer.from(shot.data, 'base64'));
  }

  ws.close();
  chromeProc.kill();

  console.log('Frames captured. Now invoking Python to crop cards and generate GIFs...');
  const pyCode = `
import os
import glob
import json
from PIL import Image

ARTIFACT_DIR = r"${ARTIFACT_DIR}"
RAW_DIR = os.path.join(ARTIFACT_DIR, "raw_viewport_frames")

with open(os.path.join(ARTIFACT_DIR, "box_data.json"), "r") as f:
    boxes = json.load(f)

l_box = [int(v) for v in boxes["lotusBox"]]
p_box = [int(v) for v in boxes["peacockBox"]]

raw_files = sorted(glob.glob(os.path.join(RAW_DIR, "frame_*.png")))
print(f"Processing {len(raw_files)} raw viewport frames...")

lotus_frames = []
peacock_frames = []

for rf in raw_files:
    im = Image.open(rf)
    # Crop lotus card
    l_im = im.crop((l_box[0], l_box[1], l_box[2], l_box[3])).convert("RGB")
    lotus_frames.append(l_im)
    # Crop peacock card
    p_im = im.crop((p_box[0], p_box[1], p_box[2], p_box[3])).convert("RGB")
    peacock_frames.append(p_im)

# Save high-res GIFs
l_out = os.path.join(ARTIFACT_DIR, "phase9_1_lotus_opening_closing.gif")
p_out = os.path.join(ARTIFACT_DIR, "phase9_1_peacock_opening_closing.gif")

# Convert to adaptive palette for crisp color preservation
l_paletted = [im.convert("P", palette=Image.Palette.ADAPTIVE, colors=256) for im in lotus_frames]
l_paletted[0].save(l_out, save_all=True, append_images=l_paletted[1:], duration=160, loop=0, optimize=False)
print("Saved lotus GIF:", os.path.getsize(l_out), "bytes")

p_paletted = [im.convert("P", palette=Image.Palette.ADAPTIVE, colors=256) for im in peacock_frames]
p_paletted[0].save(p_out, save_all=True, append_images=p_paletted[1:], duration=160, loop=0, optimize=False)
print("Saved peacock GIF:", os.path.getsize(p_out), "bytes")

# Also save standalone high-res 100% open PNGs of each card
lotus_frames[9].save(os.path.join(ARTIFACT_DIR, "phase9_1_lotus_card_100percent.png"))
peacock_frames[9].save(os.path.join(ARTIFACT_DIR, "phase9_1_peacock_card_100percent.png"))
print("Saved standalone card portraits!")
`;

  fs.writeFileSync(path.join(ARTIFACT_DIR, 'assemble_gifs.py'), pyCode);
  execSync('python "' + path.join(ARTIFACT_DIR, 'assemble_gifs.py') + '"', { stdio: 'inherit' });
  console.log('--- COMPLETED GIF & HIGH-RES ARTWORK GENERATION ---');
}

record().catch(console.error);
