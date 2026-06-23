import { test } from 'node:test';
import assert from 'node:assert';
import { ffmpegAvailable } from '../src/capture/ffmpeg.js';

test('ffmpegAvailable returns a boolean', async () => {
  const result = await ffmpegAvailable();
  assert.equal(typeof result, 'boolean');
});
