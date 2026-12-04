const fs = require('fs');
const phtml = fs.readFileSync('scratch/yuga_product.html', 'utf8');

console.log('--- Product Specs in product.html ---');
const detailsIdx = phtml.indexOf('product-details');
if (detailsIdx !== -1) {
  console.log(phtml.substring(detailsIdx, detailsIdx + 3000));
}
