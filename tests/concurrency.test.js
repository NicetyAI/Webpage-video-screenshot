import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from '../src/concurrency.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('respects maxConcurrent: only 2 of 4 tasks run initially, queues the rest', async () => {
  const limiter = createLimiter({ maxConcurrent: 2, maxQueue: 10 });

  const d1 = deferred();
  const d2 = deferred();
  const d3 = deferred();
  const d4 = deferred();

  // Start 4 tasks; each blocks on its own deferred promise.
  const p1 = limiter.run(() => d1.promise);
  const p2 = limiter.run(() => d2.promise);
  const p3 = limiter.run(() => d3.promise);
  const p4 = limiter.run(() => d4.promise);

  // Allow microtasks to settle so the limiter processes the queue.
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(limiter.stats().running, 2, 'exactly 2 running');
  assert.equal(limiter.stats().queued, 2, 'exactly 2 queued');

  // Resolve task 1 — a queued task should start immediately.
  d1.resolve('done1');
  await p1;

  // Give microtasks time to drain the queue.
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(limiter.stats().running, 2, 'still 2 running after one completes');
  assert.equal(limiter.stats().queued, 1, 'queue drops to 1');

  // Clean up remaining tasks.
  d2.resolve();
  d3.resolve();
  d4.resolve();
  await Promise.all([p2, p3, p4]);
});

test('capacity rejection: rejects immediately when queue is full', async () => {
  const limiter = createLimiter({ maxConcurrent: 1, maxQueue: 1 });

  const d1 = deferred();
  const d2 = deferred();

  // Task 1 runs immediately; task 2 fills the queue.
  const p1 = limiter.run(() => d1.promise);
  const p2 = limiter.run(() => d2.promise);

  await Promise.resolve();

  assert.equal(limiter.stats().running, 1);
  assert.equal(limiter.stats().queued, 1);

  // Task 3 must be rejected with CAPACITY error.
  await assert.rejects(
    () => limiter.run(() => Promise.resolve('never')),
    (err) => {
      assert.equal(err.code, 'CAPACITY', 'error.code must be CAPACITY');
      assert.equal(err.message, 'Server busy, try again shortly');
      return true;
    }
  );

  // Clean up.
  d1.resolve();
  d2.resolve();
  await Promise.all([p1, p2]);
});

test('slot freed on throw: a failing task frees its slot for the next queued task', async () => {
  const limiter = createLimiter({ maxConcurrent: 1, maxQueue: 5 });

  const d1 = deferred();

  // Task 1 will throw; task 2 should eventually run and resolve.
  const p1 = limiter.run(() => d1.promise);
  let task2Ran = false;
  const p2 = limiter.run(() => {
    task2Ran = true;
    return Promise.resolve('ok');
  });

  await Promise.resolve();

  assert.equal(limiter.stats().running, 1);
  assert.equal(limiter.stats().queued, 1);

  // Reject task 1 — slot must free even on error.
  d1.reject(new Error('boom'));
  await assert.rejects(p1, /boom/);

  // Allow task 2 to start and complete.
  await Promise.resolve();
  await Promise.resolve();

  const result = await p2;
  assert.equal(result, 'ok', 'task 2 resolved successfully');
  assert.ok(task2Ran, 'task 2 actually ran');
  assert.equal(limiter.stats().running, 0);
  assert.equal(limiter.stats().queued, 0);
});
