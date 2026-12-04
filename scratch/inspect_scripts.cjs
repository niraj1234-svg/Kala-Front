const fs = require('fs');

async function inspectProductPage() {
  const html = fs.readFileSync('scratch/yuga_index.html', 'utf8');
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]*)"/gi)].map(m => m[1]);
  console.log('Script sources in index.html:', scripts);

  // Fetch product.html
  try {
    const res = await fetch('https://yugawear.com/product.html');
    const phtml = await res.text();
    fs.writeFileSync('scratch/yuga_product.html', phtml);
    console.log('Saved scratch/yuga_product.html. Length:', phtml.length);
    const pScripts = [...phtml.matchAll(/<script[^>]*src="([^"]*)"/gi)].map(m => m[1]);
    console.log('Script sources in product.html:', pScripts);
  } catch (err) {
    console.error('Error fetching product.html:', err.message);
  }
}

inspectProductPage();
