const fs = require('fs');
const path = require('path');

const BASE_URL = 'https://yugawear.com/';

const otherImages = [
  // Rani Ki Vav offwhite
  'images/products/Rani Ki vav/offwhite/front.webp',
  'images/products/Rani Ki vav/offwhite/back.webp',
  'images/products/Rani Ki vav/offwhite/front-model.webp',
  'images/products/Rani Ki vav/offwhite/back-model.webp',

  // Kathakali offwhite, black, navy
  'images/products/Kathakali/offwhite/front.webp',
  'images/products/Kathakali/offwhite/back.webp',
  'images/products/Kathakali/black/front.webp',
  'images/products/Kathakali/black/back.webp',
  'images/products/Kathakali/navy/front.webp',
  'images/products/Kathakali/navy/back.webp',

  // Ellora Caves offwhite, black, navy
  'images/products/Ellora Caves/offwhite/front.webp',
  'images/products/Ellora Caves/offwhite/back.webp',
  'images/products/Ellora Caves/black/front.webp',
  'images/products/Ellora Caves/black/back.webp',
  'images/products/Ellora Caves/navy/front.webp',
  'images/products/Ellora Caves/navy/back.webp'
];

async function downloadOthers() {
  const targetDir = path.join(__dirname, '..', 'client', 'public', 'images', 'products', 'yuga');

  for (const imgRel of otherImages) {
    const encodedUrl = BASE_URL + imgRel.split('/').map(encodeURIComponent).join('/');
    const filename = imgRel.replace(/images\/products\//i, '').replace(/[\/\s]/g, '-').toLowerCase();
    const dest = path.join(targetDir, filename);

    try {
      const res = await fetch(encodedUrl);
      if (res.ok) {
        const buffer = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(dest, buffer);
        console.log(`[OK ${res.status}] ${filename} (${buffer.length} bytes)`);
      } else {
        console.warn(`[FAIL ${res.status}] ${encodedUrl}`);
      }
    } catch (err) {
      console.error(`[ERR] ${encodedUrl}: ${err.message}`);
    }
  }
}

downloadOthers();
