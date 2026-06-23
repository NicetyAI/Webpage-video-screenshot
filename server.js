import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import rateLimit from 'express-rate-limit';
import { capture } from './src/capture/index.js';
import { makeJobId, isValidHttpUrl } from './src/jobId.js';
import { isCaptureAllowed } from './src/urlSafety.js';
import { createLimiter } from './src/concurrency.js';
import { startCleanup } from './src/cleanup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(__dirname, 'output');
const PUBLIC_DIR = path.join(__dirname, 'public');

const limiter = createLimiter({
  maxConcurrent: Number(process.env.CAPTURE_MAX_CONCURRENT) || 2,
  maxQueue: Number(process.env.CAPTURE_MAX_QUEUE) || 8,
});

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/output', express.static(OUTPUT_DIR));
  app.use('/', express.static(PUBLIC_DIR));

  const captureRateLimiter = rateLimit({
    windowMs: Number(process.env.CAPTURE_RATE_WINDOW_MS) || 15 * 60 * 1000,
    max: Number(process.env.CAPTURE_RATE_MAX) || 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many capture requests, please try again later.' },
  });

  app.post('/capture', captureRateLimiter, async (req, res) => {
    const { url } = req.body || {};
    const verdict = await isCaptureAllowed(url);
    if (!verdict.ok) return res.status(400).json({ error: verdict.reason });
    const jobId = makeJobId();
    const jobDir = path.join(OUTPUT_DIR, jobId);

    try {
      let result;
      try {
        result = await limiter.run(() => {
          fs.mkdirSync(jobDir, { recursive: true });
          return capture(url, jobDir);
        });
      } catch (e) {
        if (e.code === 'CAPACITY') {
          return res.status(503).json({ error: e.message });
        }
        throw e;
      }
      const toUrl = (p) => (p ? `/output/${jobId}/${path.basename(p)}` : null);
      res.json({
        jobId,
        image: toUrl(result.image),
        pdf: toUrl(result.pdf),
        video: toUrl(result.video),
        errors: result.errors,
      });
    } catch (e) {
      if (e && e.code === 'CAPACITY') return res.status(503).json({ error: e.message });
      console.error('[capture] error:', e);
      return res.status(500).json({ error: 'Capture failed. Please try again.' });
    }
  });

  return app;
}

// Start the server when run directly (not when imported by tests).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Capture Studio running at http://localhost:${port}`));
  startCleanup(OUTPUT_DIR, {
    ttlMs: Number(process.env.OUTPUT_TTL_MS) || 60 * 60 * 1000,
    intervalMs: Number(process.env.OUTPUT_SWEEP_MS) || 15 * 60 * 1000,
  });
}
