// Set env BEFORE any import so createApp() reads the small limits.
process.env.CAPTURE_RATE_MAX = '3';
process.env.CAPTURE_RATE_WINDOW_MS = '60000';

import { test } from 'node:test';
import assert from 'node:assert';
import http from 'node:http';

// Dynamic import so process.env is already set when the module initialises.
const { createApp } = await import('../server.js');

function post(port, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const options = {
      hostname: '127.0.0.1',
      port,
      path: '/capture',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        let json;
        try { json = JSON.parse(body); } catch { json = null; }
        resolve({ status: res.statusCode, json });
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

test('POST /capture returns 429 after rate limit is exceeded', async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;

  try {
    // 3 requests with an invalid URL — they fail fast with 400 but still count
    // against the rate limiter because the middleware runs first.
    for (let i = 0; i < 3; i++) {
      const r = await post(port, { url: 'not-a-url' });
      // Each should be a 400 (validation rejection), not 429 yet.
      assert.equal(r.status, 400, `Request ${i + 1} should be 400, got ${r.status}`);
    }

    // 4th request must be throttled by the rate limiter.
    const r4 = await post(port, { url: 'not-a-url' });
    assert.equal(r4.status, 429, `4th request should be 429, got ${r4.status}`);
    assert.ok(r4.json && r4.json.error, 'Response body should have an error field');
  } finally {
    await new Promise((res) => server.close(res));
  }
});
