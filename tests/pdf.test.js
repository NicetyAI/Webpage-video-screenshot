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
