import fs from 'node:fs';
import path from 'node:path';

/**
 * Synchronously removes subdirectories of rootDir whose mtime is older than ttlMs.
 * Non-directory entries are ignored. One failing removal doesn't abort the sweep.
 * If rootDir does not exist, returns { removed: [], kept: [] } without throwing.
 *
 * @param {string} rootDir - Directory whose immediate subdirs to prune.
 * @param {number} ttlMs - Time-to-live in milliseconds.
 * @param {number} [now=Date.now()] - Current timestamp (injectable for testing).
 * @returns {{ removed: string[], kept: string[] }} Basenames of removed/kept dirs.
 */
export function pruneOldDirs(rootDir, ttlMs, now = Date.now()) {
  const removed = [];
  const kept = [];

  let entries;
  try {
    entries = fs.readdirSync(rootDir);
  } catch {
    // rootDir doesn't exist or isn't readable
    return { removed, kept };
  }

  for (const name of entries) {
    const fullPath = path.join(rootDir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isDirectory()) continue;
      if (now - stat.mtimeMs > ttlMs) {
        fs.rmSync(fullPath, { recursive: true, force: true });
        removed.push(name);
      } else {
        kept.push(name);
      }
    } catch {
      // Ignore per-entry errors (stat failure, removal failure, etc.)
    }
  }

  return { removed, kept };
}

/**
 * Runs pruneOldDirs once immediately, then on a recurring interval.
 * The interval is unref'd so it never keeps the process alive.
 *
 * @param {string} rootDir - Directory to sweep.
 * @param {{ ttlMs: number, intervalMs: number }} options
 * @returns {() => void} stop - Clears the interval.
 */
export function startCleanup(rootDir, { ttlMs, intervalMs }) {
  const sweep = () => {
    const { removed, kept } = pruneOldDirs(rootDir, ttlMs);
    if (removed.length > 0) {
      console.log(`[cleanup] removed ${removed.length} expired job(s), kept ${kept.length}`);
    }
  };

  sweep(); // run once immediately

  const timer = setInterval(sweep, intervalMs);
  timer.unref();

  return () => clearInterval(timer);
}
