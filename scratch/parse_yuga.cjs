const fs = require('fs');
const html = fs.readFileSync('scratch/yuga_index.html', 'utf8');

const regex = /<div class="product-card"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/g;
let match;
let count = 0;

// Also look for links to individual product pages
const linkMatches = [...html.matchAll(/href="([^"]*product[^"]*)"/gi)];
console.log('Product link matches:', linkMatches.map(m => m[1]));

// Let's search for the products specifically
const keywords = ['rani', 'kathakali', 'ellora', 'theyyam'];
keywords.forEach(kw => {
  const re = new RegExp(`[\\s\\S]{0,300}${kw}[\\s\\S]{0,1200}`, 'i');
  const m = html.match(re);
  if (m) {
    console.log(`\n=================== ${kw.toUpperCase()} ===================`);
    console.log(m[0]);
  }
});
