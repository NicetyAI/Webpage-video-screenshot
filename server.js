import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { capture } from './src/capture/index.js';
import { makeJobId, isValidHttpUrl } from './src/jobId.js';
import { isCaptureAllowed } from './src/urlSafety.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(__dirname, 'output');
const PUBLIC_DIR = path.join(__dirname, 'public');

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/output', express.static(OUTPUT_DIR));
  app.use('/', express.static(PUBLIC_DIR));

  app.post('/capture', async (req, res) => {
    const { url } = req.body || {};
    const verdict = await isCaptureAllowed(url);
    if (!verdict.ok) return res.status(400).json({ error: verdict.reason });
    const jobId = makeJobId();
    const jobDir = path.join(OUTPUT_DIR, jobId);

    try {
      fs.mkdirSync(jobDir, { recursive: true });
      const result = await capture(url, jobDir);
      const toUrl = (p) => (p ? `/output/${jobId}/${path.basename(p)}` : null);
      res.json({
        jobId,
        image: toUrl(result.image),
        pdf: toUrl(result.pdf),
        video: toUrl(result.video),
        errors: result.errors,
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  return app;
}

// Start the server when run directly (not when imported by tests).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Capture Studio running at http://localhost:${port}`));
}
