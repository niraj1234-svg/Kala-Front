const https = require('https');

function get(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.github.com',
      path,
      headers: { 'User-Agent': 'Node-Fetch', 'Accept': 'application/vnd.github.v3+json' }
    };
    https.get(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function run() {
  const commit = process.argv[2] || '2fa29a1';
  console.log(`Checking commit: ${commit}`);
  
  const status = await get(`/repos/niraj1234-svg/Kala-Front/commits/${commit}/status`);
  console.log(`Overall state: ${status.state}, total statuses: ${status.total_count}`);
  if (status.statuses) {
    status.statuses.forEach(s => {
      console.log(`Status [${s.context}]: state=${s.state}, desc=${s.description}, target_url=${s.target_url}`);
    });
  }

  const checkRuns = await get(`/repos/niraj1234-svg/Kala-Front/commits/${commit}/check-runs`);
  console.log(`Total check runs: ${checkRuns.total_count}`);
  if (checkRuns.check_runs) {
    checkRuns.check_runs.forEach(cr => {
      console.log(`Check run [${cr.name}]: status=${cr.status}, conclusion=${cr.conclusion}, url=${cr.details_url || cr.html_url}`);
    });
  }
}

run().catch(err => console.error(err));
