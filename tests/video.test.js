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
