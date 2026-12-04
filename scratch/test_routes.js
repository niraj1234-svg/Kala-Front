async function testAllRoutes() {
  const routes = [
    '/',
    '/shop',
    '/product/kala-bihari-story-premium-t-shirt',
    '/business-branding',
    '/cart',
    '/custom-apparel'
  ];

  const results = [];
  for (const r of routes) {
    try {
      const res = await fetch(`http://localhost:5173${r}`);
      results.push({ route: r, status: res.status, ok: res.ok });
    } catch (err) {
      results.push({ route: r, status: 'ERROR', error: err.message });
    }
  }
  console.log('ROUTE VERIFICATION:');
  console.table(results);
}

testAllRoutes();
