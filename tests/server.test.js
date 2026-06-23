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
