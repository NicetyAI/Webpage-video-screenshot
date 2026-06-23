/**
 * createLimiter — lightweight concurrency limiter, no external deps.
 *
 * @param {{ maxConcurrent: number, maxQueue: number }} opts
 * @returns {{ run: (fn: () => Promise<any>) => Promise<any>, stats: () => { running: number, queued: number } }}
 */
export function createLimiter({ maxConcurrent, maxQueue }) {
  let running = 0;
  const queue = []; // Array of { fn, resolve, reject }

  function drain() {
    while (running < maxConcurrent && queue.length > 0) {
      const { fn, resolve, reject } = queue.shift();
      running++;
      fn().then(resolve, reject).finally(() => {
        running--;
        drain();
      });
    }
  }

  function run(fn) {
    return new Promise((resolve, reject) => {
      if (running < maxConcurrent) {
        // Start immediately.
        running++;
        fn().then(resolve, reject).finally(() => {
          running--;
          drain();
        });
      } else if (queue.length < maxQueue) {
        // Queue it.
        queue.push({ fn, resolve, reject });
      } else {
        // Over capacity — reject right away.
        const err = new Error('Server busy, try again shortly');
        err.code = 'CAPACITY';
        reject(err);
      }
    });
  }

  function stats() {
    return { running, queued: queue.length };
  }

  return { run, stats };
}
