const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://yugawear.com/';

const imagesToDownload = [
  // Standalone high-res front/back card images
  'images/products/rani-front.webp',
  'images/products/rani-back.webp',
  'images/products/kathakali-front.webp',
  'images/products/kathakali-back.webp',
  'images/products/ellora-front.webp',
  'images/products/ellora-back.webp',
  'images/products/theyyam-front.webp',
  'images/products/theyyam-back.webp',

  // Color & model detail views from products.js
  'images/products/Rani Ki vav/white/front.webp',
  'images/products/Rani Ki vav/white/back.webp',
  'images/products/Rani Ki vav/white/front-model.webp',
  'images/products/Rani Ki vav/white/back-model.webp',
  
  'images/products/Kathakali/white/front.webp',
  'images/products/Kathakali/white/back.webp',
  'images/products/Kathakali/white/front-model.webp',
  'images/products/Kathakali/white/back-model.webp',

  'images/products/Ellora Caves/white/front.webp',
  'images/products/Ellora Caves/white/back.webp',
  'images/products/Ellora Caves/white/front-model.webp',
  'images/products/Ellora Caves/white/back-model.webp',

  'images/products/Theyyam/black/front.webp',
  'images/products/Theyyam/black/back.webp',
  'images/products/Theyyam/black/front-model.webp',
  'images/products/Theyyam/black/back-model.webp'
];

async function downloadImages() {
  const targetDir = path.join(__dirname, '..', 'client', 'public', 'images', 'products', 'yuga');
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  for (const imgRel of imagesToDownload) {
    const encodedUrl = BASE_URL + imgRel.split('/').map(encodeURIComponent).join('/');
    // Local filename: replace slashes/spaces with hyphens or create nested dirs
    const filename = imgRel.replace(/images\/products\//i, '').replace(/[\/\s]/g, '-').toLowerCase();
    const dest = path.join(targetDir, filename);

    try {
      const res = await fetch(encodedUrl);
      if (res.ok) {
        const buffer = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(dest, buffer);
        console.log(`[OK ${res.status}] ${encodedUrl} -> ${filename} (${buffer.length} bytes)`);
      } else {
        console.warn(`[FAIL ${res.status}] ${encodedUrl}`);
      }
    } catch (err) {
      console.error(`[ERR] ${encodedUrl}: ${err.message}`);
    }
  }
}

downloadImages();
