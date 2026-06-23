import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pruneOldDirs, startCleanup } from '../src/cleanup.js';

// --- pruneOldDirs ---

test('removes old dir and keeps recent dir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-'));
  try {
    const oldDir = path.join(tmp, 'old-job');
    const newDir = path.join(tmp, 'new-job');
    fs.mkdirSync(oldDir);
    fs.mkdirSync(newDir);

    // Set old dir mtime to 2 hours ago
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(oldDir, twoHoursAgo, twoHoursAgo);
    // newDir mtime is essentially now (just created)

    const TTL_1H = 60 * 60 * 1000;
    const result = pruneOldDirs(tmp, TTL_1H);

    assert.ok(result.removed.includes('old-job'), 'old-job should be in removed');
    assert.ok(result.kept.includes('new-job'), 'new-job should be in kept');
    assert.ok(!fs.existsSync(oldDir), 'old dir should be deleted from disk');
    assert.ok(fs.existsSync(newDir), 'new dir should still exist on disk');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('returns empty arrays when rootDir does not exist', () => {
  const result = pruneOldDirs('C:/no/such/dir/xyz', 1000);
  assert.deepStrictEqual(result, { removed: [], kept: [] });
});

test('ignores non-directory entries in rootDir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-'));
  try {
    // Create a file (not a directory) at the root level
    const filePath = path.join(tmp, 'somefile.txt');
    fs.writeFileSync(filePath, 'data');

    // Set mtime to 2 hours ago to make it "old" if it were a dir
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    fs.utimesSync(filePath, twoHoursAgo, twoHoursAgo);

    const result = pruneOldDirs(tmp, 60 * 60 * 1000);
    assert.deepStrictEqual(result, { removed: [], kept: [] });
    assert.ok(fs.existsSync(filePath), 'file should not be deleted');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// --- startCleanup ---

test('startCleanup returns a stop function and stop() does not throw', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-'));
  try {
    // Large intervalMs so the interval never fires during this test
    const stop = startCleanup(tmp, { ttlMs: 60 * 60 * 1000, intervalMs: 60 * 60 * 1000 });
    assert.strictEqual(typeof stop, 'function');
    assert.doesNotThrow(() => stop());
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
