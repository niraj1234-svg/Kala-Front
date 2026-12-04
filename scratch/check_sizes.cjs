const fs = require('fs');

async function checkProductPageDetails() {
  const phtml = fs.readFileSync('scratch/yuga_product.html', 'utf8');
  console.log('--- Sizes in product.html ---');
  const sizeMatches = [...phtml.matchAll(/class="[^"]*size[^"]*"[^>]*>([\s\S]*?)<\/[a-z]+>/gi)];
  console.log(sizeMatches.map(m => m[0]));

  // Also check any size radio/button in product.html
  const inputs = [...phtml.matchAll(/<(?:button|input|span|div)[^>]*size[^>]*>([\s\S]*?)<\/[a-z]+>/gi)];
  console.log('Inputs/buttons with size:', inputs.map(m => m[0].trim()));

  // Fetch script.js
  try {
    const res = await fetch('https://yugawear.com/js/script.js');
    const js = await res.text();
    fs.writeFileSync('scratch/yuga_script.js', js);
    console.log('Saved scratch/yuga_script.js. Length:', js.length);
    console.log(js.substring(0, 2000));
  } catch (err) {
    console.error('Error fetching script.js:', err.message);
  }
}

checkProductPageDetails();
