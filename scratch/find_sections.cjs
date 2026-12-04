const fs = require('fs');
const path = require('path');

function searchDir(dir, patterns) {
  const files = fs.readdirSync(dir, { withFileTypes: true });
  for (const f of files) {
    const full = path.join(dir, f.name);
    if (f.isDirectory() && f.name !== 'node_modules' && f.name !== '.git') {
      searchDir(full, patterns);
    } else if (f.isFile() && (f.name.endsWith('.tsx') || f.name.endsWith('.ts') || f.name.endsWith('.html') || f.name.endsWith('.json') || f.name.endsWith('.css'))) {
      const content = fs.readFileSync(full, 'utf8');
      for (const p of patterns) {
        if (content.toLowerCase().includes(p.toLowerCase())) {
          console.log(`Found '${p}' in ${full}`);
        }
      }
    }
  }
}

searchDir('client/src', [
  'FUTURE VAULT',
  'CURATED ATELIER',
  'CRAFTED IN HERITAGE',
  'DISCIPLINE',
  'A STORY YOU CARRY',
  'MADE FOR YOU',
  'BESPOKE EXPERIENCE',
  'GARMENT COMMISSIONS',
  'Royal Peacock Zardozi',
  'Urban Drift',
  'Autumn / Winter 2026',
  'THE ART OF WEARING A STORY'
]);
