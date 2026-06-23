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
