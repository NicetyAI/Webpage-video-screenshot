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
