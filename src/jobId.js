import crypto from 'node:crypto';

export function makeJobId() {
  return `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function isValidHttpUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
