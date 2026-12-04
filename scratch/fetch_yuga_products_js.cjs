const fs = require('fs');

async function fetchProductsJs() {
  try {
    const res = await fetch('https://yugawear.com/data/products.js');
    const js = await res.text();
    fs.writeFileSync('scratch/yuga_products.js', js);
    console.log('Saved scratch/yuga_products.js. Length:', js.length);
    console.log(js);
  } catch (err) {
    console.error('Error:', err.message);
  }
}

fetchProductsJs();
