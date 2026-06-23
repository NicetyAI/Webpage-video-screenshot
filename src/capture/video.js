import path from 'node:path';
import fs from 'node:fs';
import { preparePage } from './pagePrep.js';
import { ffmpegAvailable, convertWebmToMp4 } from './ffmpeg.js';

// Higher resolution + deviceScaleFactor = crisper video. The page renders at
// VIEWPORT x SCALE device pixels and is supersampled into each 1080p frame.
const VIEWPORT = {
  width: Number(process.env.VIDEO_WIDTH) || 1920,
  height: Number(process.env.VIDEO_HEIGHT) || 1080,
};
const SCALE = Number(process.env.VIDEO_SCALE) || 2;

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
    deviceScaleFactor: SCALE,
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
