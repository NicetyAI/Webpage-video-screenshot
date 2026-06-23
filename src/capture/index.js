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

    try { await context.close(); }
    catch (e) { result.errors.push({ stage: 'context-close', message: e.message }); }

    // Video uses its own fresh context (clean tour, no prep movements recorded).
    try { result.video = await recordVideo(browser, url, outDir); }
    catch (e) { result.errors.push({ stage: 'video', message: e.message }); }
  } finally {
    await browser.close();
  }
  return result;
}
