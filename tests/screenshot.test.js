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
