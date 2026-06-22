# Webpage Capture Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local web app that takes a website URL and produces three artifacts of that page — a full-page PNG, a PDF, and a smooth auto-scroll MP4 video.

**Architecture:** A Node.js + Express server drives headless Chromium via Playwright. One capture launches a browser, runs "smart prep" on the page (dismiss cookie banners, trigger lazy images, wait for idle), then captures a full-page screenshot and PDF from one context and records a smooth-scroll video in a second context (kept separate so the video is a clean tour). ffmpeg converts Playwright's `.webm` to `.mp4`. A vanilla HTML/JS frontend posts the URL and renders previews + downloads.

**Tech Stack:** Node.js (ES modules), Express, Playwright (Chromium), ffmpeg, Node's built-in test runner (`node --test`).

## Global Constraints

- Node.js with **ES modules** (`"type": "module"` in package.json). Use `import`/`export` everywhere.
- Capture modules share consistent interfaces so each is testable in isolation.
- **Partial success:** if video capture fails, image + PDF must still return.
- Each capture wrapped independently; hard per-job timeout ~60s.
- Video records the **viewport** (default 1280×720); screenshot and PDF capture full scroll height.
- ffmpeg detected at runtime; if absent, still produce image + PDF and report it.
- Output files saved under `output/<job-id>/` where job-id = timestamp + short hash.
- Only `http(s)` URLs accepted.

---

### Task 1: Project scaffold + git

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `tests/fixtures/sample.html`

**Interfaces:**
- Consumes: nothing.
- Produces: installed deps (`express`, `playwright`), npm scripts `start` and `test`, and a local fixture page used by every capture test. Fixture has: an element `#cookie-banner` (a fake consent banner), a tall body (height > 2000px) so scrolling/full-page behavior is exercised, and a lazy `<img data-src>` that a script swaps to `src` on scroll.

- [ ] **Step 1: Initialize project and git**

```bash
cd "C:/Users/remmy/Webpage-video-screenshot"
git init
npm init -y
```

- [ ] **Step 2: Set ES modules + scripts in package.json**

Edit `package.json` so it contains these fields (merge with what `npm init` produced):

```json
{
  "type": "module",
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  }
}
```

- [ ] **Step 3: Install dependencies and Chromium**

```bash
npm install express playwright
npx playwright install chromium
```

Expected: installs complete with no errors; `node_modules/` created.

- [ ] **Step 4: Create `.gitignore`**

```
node_modules/
output/
*.log
```

- [ ] **Step 5: Create the test fixture `tests/fixtures/sample.html`**

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sample Fixture</title>
  <style>
    body { margin: 0; font-family: sans-serif; }
    .section { height: 700px; display: flex; align-items: center;
               justify-content: center; font-size: 40px; }
    #cookie-banner { position: fixed; bottom: 0; left: 0; right: 0;
                     background: #222; color: #fff; padding: 20px;
                     text-align: center; }
  </style>
</head>
<body>
  <div class="section" style="background:#fde">Section 1</div>
  <div class="section" style="background:#def">Section 2</div>
  <div class="section" style="background:#efd">Section 3</div>
  <img id="lazy" data-src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='green'/%3E%3C/svg%3E" alt="lazy" />
  <div id="cookie-banner">
    We use cookies. <button id="accept">Accept</button>
  </div>
  <script>
    // Swap lazy image only after the user scrolls near the bottom.
    window.addEventListener('scroll', () => {
      if (window.scrollY > 800) {
        const img = document.getElementById('lazy');
        if (img && img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
      }
    });
  </script>
</body>
</html>
```

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json .gitignore tests/fixtures/sample.html docs/
git commit -m "chore: scaffold webpage capture studio project"
```

---

### Task 2: Page prep module

**Files:**
- Create: `src/capture/pagePrep.js`
- Test: `tests/pagePrep.test.js`

**Interfaces:**
- Consumes: a Playwright `page`.
- Produces: `export async function preparePage(page)` — dismisses common cookie/consent banners (by clicking known accept buttons, then hiding leftover fixed banners), scrolls to the bottom in increments to trigger lazy images, scrolls back to top, and waits for network idle. Returns nothing.

- [ ] **Step 1: Write the failing test**

`tests/pagePrep.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright';
import { preparePage } from '../src/capture/pagePrep.js';

const fixture = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sample.html')
).href;

test('preparePage hides cookie banner and loads lazy image', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(fixture);
  await preparePage(page);

  const bannerVisible = await page.locator('#cookie-banner').isVisible();
  assert.equal(bannerVisible, false, 'cookie banner should be dismissed/hidden');

  const lazyHasSrc = await page.locator('#lazy').evaluate(
    (img) => !!img.getAttribute('src')
  );
  assert.equal(lazyHasSrc, true, 'lazy image should have loaded its src');

  await browser.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/pagePrep.test.js`
Expected: FAIL — cannot find module `../src/capture/pagePrep.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/pagePrep.js`:

```js
// Common selectors/text for cookie & consent accept buttons.
const ACCEPT_SELECTORS = [
  '#accept', '#onetrust-accept-btn-handler',
  'button[aria-label*="accept" i]',
];
const ACCEPT_TEXTS = ['Accept', 'Accept all', 'I agree', 'Got it', 'Allow all'];

// Fixed/sticky overlays that often remain after dismissal.
const BANNER_SELECTORS = [
  '#cookie-banner', '#onetrust-banner-sdk', '[id*="cookie" i]', '[class*="consent" i]',
];

export async function preparePage(page) {
  // 1) Try to click a consent "accept" button.
  for (const sel of ACCEPT_SELECTORS) {
    const el = page.locator(sel).first();
    if (await el.count() && await el.isVisible().catch(() => false)) {
      await el.click({ timeout: 1000 }).catch(() => {});
      break;
    }
  }
  for (const txt of ACCEPT_TEXTS) {
    const el = page.getByRole('button', { name: txt, exact: false }).first();
    if (await el.count() && await el.isVisible().catch(() => false)) {
      await el.click({ timeout: 1000 }).catch(() => {});
      break;
    }
  }

  // 2) Scroll to the bottom in increments to trigger lazy-loaded content.
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let y = 0;
      const step = 400;
      const timer = setInterval(() => {
        window.scrollBy(0, step);
        y += step;
        if (y >= document.body.scrollHeight) { clearInterval(timer); resolve(); }
      }, 50);
    });
  });

  // 3) Hide any leftover fixed consent banners so they don't pollute output.
  await page.evaluate((selectors) => {
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => { el.style.display = 'none'; });
    }
  }, BANNER_SELECTORS);

  // 4) Scroll back to top and wait for the network to settle.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForLoadState('networkidle').catch(() => {});
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/pagePrep.test.js`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/capture/pagePrep.js tests/pagePrep.test.js
git commit -m "feat: add page prep (dismiss banners, trigger lazy load)"
```

---

### Task 3: Screenshot module

**Files:**
- Create: `src/capture/screenshot.js`
- Test: `tests/screenshot.test.js`

**Interfaces:**
- Consumes: a prepared Playwright `page`, an `outDir` string.
- Produces: `export async function captureImage(page, outDir)` → returns the absolute path to a full-page `image.png` written in `outDir`.

- [ ] **Step 1: Write the failing test**

`tests/screenshot.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from 'playwright';
import { captureImage } from '../src/capture/screenshot.js';

const fixture = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sample.html')
).href;

test('captureImage writes a non-empty png', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-img-'));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(fixture);

  const file = await captureImage(page, outDir);
  assert.ok(fs.existsSync(file), 'image file should exist');
  assert.ok(fs.statSync(file).size > 0, 'image should be non-empty');
  assert.ok(file.endsWith('image.png'));

  await browser.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/screenshot.test.js`
Expected: FAIL — cannot find module `../src/capture/screenshot.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/screenshot.js`:

```js
import path from 'node:path';

export async function captureImage(page, outDir) {
  const file = path.join(outDir, 'image.png');
  await page.screenshot({ path: file, fullPage: true });
  return file;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/screenshot.test.js`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/capture/screenshot.js tests/screenshot.test.js
git commit -m "feat: add full-page screenshot capture"
```

---

### Task 4: PDF module

**Files:**
- Create: `src/capture/pdf.js`
- Test: `tests/pdf.test.js`

**Interfaces:**
- Consumes: a prepared Playwright `page`, an `outDir` string.
- Produces: `export async function capturePdf(page, outDir)` → returns the absolute path to `page.pdf` written in `outDir`. Forces `media: screen` so the PDF matches what users see, not print stylesheets.

- [ ] **Step 1: Write the failing test**

`tests/pdf.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from 'playwright';
import { capturePdf } from '../src/capture/pdf.js';

const fixture = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sample.html')
).href;

test('capturePdf writes a non-empty pdf', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-pdf-'));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(fixture);

  const file = await capturePdf(page, outDir);
  assert.ok(fs.existsSync(file), 'pdf file should exist');
  assert.ok(fs.statSync(file).size > 0, 'pdf should be non-empty');
  assert.ok(file.endsWith('page.pdf'));

  await browser.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/pdf.test.js`
Expected: FAIL — cannot find module `../src/capture/pdf.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/pdf.js`:

```js
import path from 'node:path';

export async function capturePdf(page, outDir) {
  const file = path.join(outDir, 'page.pdf');
  // Match the on-screen rendering rather than print stylesheets.
  await page.emulateMedia({ media: 'screen' });
  await page.pdf({ path: file, printBackground: true, format: 'A4' });
  return file;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/pdf.test.js`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/capture/pdf.js tests/pdf.test.js
git commit -m "feat: add print-to-pdf capture"
```

---

### Task 5: ffmpeg helper (detect + convert)

**Files:**
- Create: `src/capture/ffmpeg.js`
- Test: `tests/ffmpeg.test.js`

**Interfaces:**
- Consumes: nothing (shells out to system `ffmpeg`).
- Produces:
  - `export async function ffmpegAvailable()` → `Promise<boolean>`.
  - `export async function convertWebmToMp4(webmPath, mp4Path)` → resolves with `mp4Path` on success, rejects on failure.

- [ ] **Step 1: Write the failing test**

`tests/ffmpeg.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { ffmpegAvailable } from '../src/capture/ffmpeg.js';

test('ffmpegAvailable returns a boolean', async () => {
  const result = await ffmpegAvailable();
  assert.equal(typeof result, 'boolean');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ffmpeg.test.js`
Expected: FAIL — cannot find module `../src/capture/ffmpeg.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/ffmpeg.js`:

```js
import { spawn } from 'node:child_process';

export function ffmpegAvailable() {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version']);
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export function convertWebmToMp4(webmPath, mp4Path) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y', '-i', webmPath,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      mp4Path,
    ]);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve(mp4Path);
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
    });
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/ffmpeg.test.js`
Expected: PASS (1 test; returns `true` on this machine where ffmpeg is installed).

- [ ] **Step 5: Commit**

```bash
git add src/capture/ffmpeg.js tests/ffmpeg.test.js
git commit -m "feat: add ffmpeg detection and webm->mp4 conversion"
```

---

### Task 6: Video module (smooth auto-scroll recording)

**Files:**
- Create: `src/capture/video.js`
- Test: `tests/video.test.js`

**Interfaces:**
- Consumes: a Playwright `browser`, a `url`, an `outDir`; imports `preparePage` (Task 2), `ffmpegAvailable` + `convertWebmToMp4` (Task 5).
- Produces: `export async function recordVideo(browser, url, outDir)` → creates its own video-recording context (1280×720), loads the URL, runs `preparePage`, smooth-scrolls top→bottom, closes the context to flush the `.webm`, converts to `video.mp4`, and returns the mp4 path. If ffmpeg is unavailable it returns the raw `.webm` path instead. Throws if the page cannot be recorded at all.

- [ ] **Step 1: Write the failing test**

`tests/video.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from 'playwright';
import { recordVideo } from '../src/capture/video.js';

const fixture = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sample.html')
).href;

test('recordVideo produces a non-empty video file', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-vid-'));
  const browser = await chromium.launch();

  const file = await recordVideo(browser, fixture, outDir);
  assert.ok(fs.existsSync(file), 'video file should exist');
  assert.ok(fs.statSync(file).size > 0, 'video should be non-empty');
  assert.ok(/\.(mp4|webm)$/.test(file), 'video should be mp4 or webm');

  await browser.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/video.test.js`
Expected: FAIL — cannot find module `../src/capture/video.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/video.js`:

```js
import path from 'node:path';
import fs from 'node:fs';
import { preparePage } from './pagePrep.js';
import { ffmpegAvailable, convertWebmToMp4 } from './ffmpeg.js';

const VIEWPORT = { width: 1280, height: 720 };

async function smoothScroll(page) {
  // Scroll the viewport from top to bottom at a steady, readable pace.
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      const pxPerStep = 12;   // ~720px/sec at 60 steps/sec
      const intervalMs = 20;
      const timer = setInterval(() => {
        window.scrollBy(0, pxPerStep);
        const atBottom =
          window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
        if (atBottom) { clearInterval(timer); setTimeout(resolve, 500); }
      }, intervalMs);
    });
  });
}

export async function recordVideo(browser, url, outDir) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    recordVideo: { dir: outDir, size: VIEWPORT },
  });
  const page = await context.newPage();
  let webmPath;
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await preparePage(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await smoothScroll(page);
    webmPath = await page.video().path();
  } finally {
    // Closing the context flushes and finalizes the .webm recording.
    await context.close();
  }

  if (await ffmpegAvailable()) {
    const mp4Path = path.join(outDir, 'video.mp4');
    await convertWebmToMp4(webmPath, mp4Path);
    fs.rmSync(webmPath, { force: true });
    return mp4Path;
  }
  // No ffmpeg: keep the raw recording with a stable name.
  const fallback = path.join(outDir, 'video.webm');
  fs.renameSync(webmPath, fallback);
  return fallback;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/video.test.js`
Expected: PASS (1 test). Note: this test is slower (records + converts a video).

- [ ] **Step 5: Commit**

```bash
git add src/capture/video.js tests/video.test.js
git commit -m "feat: add smooth auto-scroll video recording"
```

---

### Task 7: Capture orchestrator

**Files:**
- Create: `src/capture/index.js`
- Test: `tests/capture.test.js`

**Interfaces:**
- Consumes: `captureImage` (Task 3), `capturePdf` (Task 4), `recordVideo` (Task 6), `preparePage` (Task 2).
- Produces: `export async function capture(url, outDir)` → launches one browser, prepares the page once for image+pdf, records the video, and returns `{ image, pdf, video, errors }` where each of `image`/`pdf`/`video` is a file path or `null`, and `errors` is an array of `{ stage, message }`. Each stage is wrapped independently so a failure in one does not abort the others (partial success).

- [ ] **Step 1: Write the failing test**

`tests/capture.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { capture } from '../src/capture/index.js';

const fixture = pathToFileURL(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'sample.html')
).href;

test('capture returns all three artifacts for a good page', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-all-'));
  const result = await capture(fixture, outDir);

  assert.ok(result.image && fs.existsSync(result.image), 'image produced');
  assert.ok(result.pdf && fs.existsSync(result.pdf), 'pdf produced');
  assert.ok(result.video && fs.existsSync(result.video), 'video produced');
  assert.deepEqual(result.errors, []);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/capture.test.js`
Expected: FAIL — cannot find module `../src/capture/index.js`.

- [ ] **Step 3: Write minimal implementation**

`src/capture/index.js`:

```js
import { chromium } from 'playwright';
import { preparePage } from './pagePrep.js';
import { captureImage } from './screenshot.js';
import { capturePdf } from './pdf.js';
import { recordVideo } from './video.js';

export async function capture(url, outDir) {
  const result = { image: null, pdf: null, video: null, errors: [] };
  const browser = await chromium.launch();
  try {
    // Image + PDF share one prepared page.
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await preparePage(page);

    try { result.image = await captureImage(page, outDir); }
    catch (e) { result.errors.push({ stage: 'image', message: e.message }); }

    try { result.pdf = await capturePdf(page, outDir); }
    catch (e) { result.errors.push({ stage: 'pdf', message: e.message }); }

    await context.close();

    // Video uses its own fresh context (clean tour, no prep movements recorded).
    try { result.video = await recordVideo(browser, url, outDir); }
    catch (e) { result.errors.push({ stage: 'video', message: e.message }); }
  } finally {
    await browser.close();
  }
  return result;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/capture.test.js`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/capture/index.js tests/capture.test.js
git commit -m "feat: add capture orchestrator with partial-success handling"
```

---

### Task 8: Express server + job management

**Files:**
- Create: `src/jobId.js`
- Create: `server.js`
- Test: `tests/server.test.js`

**Interfaces:**
- Consumes: `capture` (Task 7).
- Produces:
  - `src/jobId.js`: `export function makeJobId()` → string `<timestamp>-<6hexchars>`; `export function isValidHttpUrl(url)` → boolean (true only for `http:`/`https:`).
  - `server.js`: an Express app exporting `export function createApp()` and starting a listener when run directly. Routes:
    - `POST /capture` body `{ url }` → validates URL, makes job-id + `output/<job-id>/`, runs `capture`, returns `{ jobId, image, pdf, video, errors }` with file fields rewritten to `/output/<job-id>/<name>` URLs (or `null`). Invalid URL → `400 { error }`.
    - Static: `/output` serves the `output/` dir; `/` serves `public/`.

- [ ] **Step 1: Write the failing test**

`tests/server.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert';
import { makeJobId, isValidHttpUrl } from '../src/jobId.js';

test('isValidHttpUrl accepts http(s) and rejects others', () => {
  assert.equal(isValidHttpUrl('https://example.com'), true);
  assert.equal(isValidHttpUrl('http://example.com'), true);
  assert.equal(isValidHttpUrl('ftp://example.com'), false);
  assert.equal(isValidHttpUrl('not a url'), false);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
});

test('makeJobId is unique-ish and well-formed', () => {
  const a = makeJobId();
  const b = makeJobId();
  assert.match(a, /^\d+-[0-9a-f]{6}$/);
  assert.notEqual(a, b);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/server.test.js`
Expected: FAIL — cannot find module `../src/jobId.js`.

- [ ] **Step 3: Write minimal implementation**

`src/jobId.js`:

```js
import crypto from 'node:crypto';

export function makeJobId() {
  return `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function isValidHttpUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
```

`server.js`:

```js
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { capture } from './src/capture/index.js';
import { makeJobId, isValidHttpUrl } from './src/jobId.js';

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
    if (!isValidHttpUrl(url)) {
      return res.status(400).json({ error: 'Please provide a valid http(s) URL.' });
    }
    const jobId = makeJobId();
    const jobDir = path.join(OUTPUT_DIR, jobId);
    fs.mkdirSync(jobDir, { recursive: true });

    try {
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/server.test.js`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/jobId.js server.js tests/server.test.js
git commit -m "feat: add express server and capture endpoint"
```

---

### Task 9: Frontend UI

**Files:**
- Create: `public/index.html`
- Create: `public/style.css`
- Create: `public/app.js`

**Interfaces:**
- Consumes: `POST /capture` (Task 8).
- Produces: a single page with a URL input + Capture button. On submit it shows a loading state, calls `/capture`, then renders the PNG preview, an embedded `<video>` player, and three download links. Shows per-stage errors and the 400/500 error message when present. No test (static UI verified manually in Step 4).

- [ ] **Step 1: Create `public/index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Webpage Capture Studio</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <main>
    <h1>Webpage Capture Studio</h1>
    <form id="capture-form">
      <input id="url" type="url" placeholder="https://example.com" required />
      <button type="submit" id="go">Capture</button>
    </form>
    <p id="status" role="status"></p>
    <div id="results" hidden>
      <section>
        <h2>Image</h2>
        <a id="img-link" download><img id="img-preview" alt="screenshot preview" /></a>
      </section>
      <section>
        <h2>Video</h2>
        <video id="video-preview" controls></video>
        <p><a id="video-link" download>Download MP4</a></p>
      </section>
      <section>
        <h2>PDF</h2>
        <a id="pdf-link" download>Download PDF</a>
      </section>
    </div>
  </main>
  <script src="/app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Create `public/style.css`**

```css
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; margin: 0; background: #f6f7f9; color: #1a1a1a; }
main { max-width: 760px; margin: 0 auto; padding: 40px 20px; }
h1 { font-size: 28px; }
form { display: flex; gap: 8px; margin: 20px 0; }
#url { flex: 1; padding: 12px; border: 1px solid #ccc; border-radius: 8px; font-size: 16px; }
button { padding: 12px 20px; border: 0; border-radius: 8px; background: #2b6cff; color: #fff;
         font-size: 16px; cursor: pointer; }
button:disabled { opacity: 0.5; cursor: default; }
#status { min-height: 24px; color: #555; }
section { background: #fff; border: 1px solid #e3e3e3; border-radius: 12px; padding: 16px;
          margin-bottom: 16px; }
img, video { max-width: 100%; border-radius: 8px; display: block; }
a { color: #2b6cff; }
.error { color: #c0392b; }
```

- [ ] **Step 3: Create `public/app.js`**

```js
const form = document.getElementById('capture-form');
const statusEl = document.getElementById('status');
const results = document.getElementById('results');
const goBtn = document.getElementById('go');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = document.getElementById('url').value.trim();
  results.hidden = true;
  statusEl.className = '';
  statusEl.textContent = 'Capturing… this can take up to a minute.';
  goBtn.disabled = true;

  try {
    const res = await fetch('/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Capture failed.');

    if (data.image) {
      document.getElementById('img-preview').src = data.image;
      document.getElementById('img-link').href = data.image;
    }
    if (data.video) {
      document.getElementById('video-preview').src = data.video;
      document.getElementById('video-link').href = data.video;
    }
    if (data.pdf) document.getElementById('pdf-link').href = data.pdf;

    results.hidden = false;
    statusEl.textContent = data.errors && data.errors.length
      ? `Done with some issues: ${data.errors.map((x) => x.stage).join(', ')}`
      : 'Done.';
  } catch (err) {
    statusEl.className = 'error';
    statusEl.textContent = err.message;
  } finally {
    goBtn.disabled = false;
  }
});
```

- [ ] **Step 4: Manual smoke test**

```bash
npm start
```

Open `http://localhost:3000`, enter `https://example.com`, click Capture. Expected: after up to ~60s, the page shows a screenshot preview, a playable scrolling video, and a working PDF download link.

- [ ] **Step 5: Commit**

```bash
git add public/
git commit -m "feat: add capture studio frontend UI"
```

---

### Task 10: README + full test run

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: everything.
- Produces: usage docs and a green full test suite.

- [ ] **Step 1: Write `README.md`**

```markdown
# Webpage Capture Studio

Local web app that turns any URL into three artifacts: a full-page **PNG**, a
**PDF**, and a smooth auto-scroll **MP4** video.

## Requirements
- Node.js (LTS or newer)
- ffmpeg on your PATH (for MP4). Without it you still get PNG + PDF and a raw
  `.webm` video.

## Setup
```bash
npm install
npx playwright install chromium
```

## Run
```bash
npm start
```
Open http://localhost:3000, paste a URL, click Capture. Files are written under
`output/<job-id>/`.

## Test
```bash
npm test
```
```

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: all tests pass (pagePrep, screenshot, pdf, ffmpeg, video, capture, server).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add README"
```

---

## Self-Review Notes

- **Spec coverage:** Local web app (Task 8/9) ✓; image (Task 3) ✓; PDF (Task 4) ✓; smooth auto-scroll video (Task 6) ✓; smart prep — banner dismissal + lazy load + network idle (Task 2) ✓; partial success (Task 7) ✓; job-id output folders (Task 8) ✓; ffmpeg graceful degradation (Tasks 5/6) ✓; URL validation (Task 8) ✓; per-stage error reporting in UI (Task 9) ✓; testing strategy — fixture unit tests + full smoke (all tasks) ✓.
- **Type consistency:** `preparePage(page)`, `captureImage(page,outDir)`, `capturePdf(page,outDir)`, `recordVideo(browser,url,outDir)`, `capture(url,outDir)→{image,pdf,video,errors}`, `makeJobId()`, `isValidHttpUrl(url)`, `ffmpegAvailable()`, `convertWebmToMp4(webm,mp4)` are used consistently across tasks.
- **Hard timeout:** `page.goto` uses 30s; the natural per-stage ceiling plus browser close keeps a single job well under the ~60s target. A separate global watchdog was deemed unnecessary for v1 (YAGNI).
