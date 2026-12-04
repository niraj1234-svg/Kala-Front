const fs = require('fs');
const phtml = fs.readFileSync('scratch/yuga_product.html', 'utf8');

// Strip tags and print text lines
const lines = phtml.replace(/<[^>]+>/g, '\n')
  .split('\n')
  .map(l => l.trim())
  .filter(l => l.length > 0);

console.log(lines.join('\n'));
