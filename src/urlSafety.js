import net from 'node:net';
import dns from 'node:dns/promises';
import { isValidHttpUrl } from './jobId.js';

/**
 * Pure function — no network.
 * Returns true if the given IP string is loopback/private/link-local/reserved.
 */
export function isPrivateOrReservedIp(ip) {
  const version = net.isIP(ip);

  if (version === 4) {
    return isPrivateOrReservedIpv4(ip);
  }

  if (version === 6) {
    return isPrivateOrReservedIpv6(ip);
  }

  // Not a valid IP at all — treat as unsafe (caller should not reach here).
  return true;
}

function isPrivateOrReservedIpv4(ip) {
  const octets = ip.split('.').map(Number);
  const [a, b, c, d] = octets;

  // 0.0.0.0/8
  if (a === 0) return true;

  // 10.0.0.0/8
  if (a === 10) return true;

  // 100.64.0.0/10  (shared address space — RFC 6598)
  if (a === 100 && b >= 64 && b <= 127) return true;

  // 127.0.0.0/8
  if (a === 127) return true;

  // 169.254.0.0/16 (link-local)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 (172.16.x.x – 172.31.x.x)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.168.0.0/16
  if (a === 192 && b === 168) return true;

  // >= 224.0.0.0 (multicast + reserved + broadcast)
  if (a >= 224) return true;

  // 255.255.255.255 already covered by a >= 224, but explicit for clarity
  // (a would be 255)

  return false;
}

function isPrivateOrReservedIpv6(ip) {
  const lower = ip.toLowerCase();

  // ::1 — loopback
  if (lower === '::1') return true;

  // :: — unspecified
  if (lower === '::') return true;

  // ::ffff:a.b.c.d — IPv4-mapped; extract and classify the embedded IPv4
  const v4mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4mapped) {
    return isPrivateOrReservedIpv4(v4mapped[1]);
  }

  // ::ffff:0:0/96 in hex notation (e.g. ::ffff:7f00:1 for 127.0.0.1)
  // Handle hex-encoded IPv4-mapped: ::ffff:hhhh:hhhh
  const v4mappedHex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4mappedHex) {
    const hi = parseInt(v4mappedHex[1], 16);
    const lo = parseInt(v4mappedHex[2], 16);
    const a = (hi >> 8) & 0xff;
    const b = hi & 0xff;
    const c = (lo >> 8) & 0xff;
    const d = lo & 0xff;
    return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`);
  }

  // fc00::/7 — unique-local (fc00:: and fd00:: prefixes)
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;

  // fe80::/10 — link-local
  if (lower.startsWith('fe8') || lower.startsWith('fe9') ||
      lower.startsWith('fea') || lower.startsWith('feb')) return true;

  return false;
}

/**
 * Resolves hostname to all IPs and checks whether any are private/reserved.
 * If hostname is already an IP literal, classifies it directly.
 */
export async function resolveHostSafety(hostname) {
  // If it's already an IP literal, skip DNS.
  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return { safe: false, reason: 'host resolves to a private or reserved address' };
    }
    return { safe: true };
  }

  let addresses;
  try {
    addresses = await dns.lookup(hostname, { all: true });
  } catch {
    return { safe: false, reason: 'DNS resolution failed' };
  }

  for (const { address } of addresses) {
    if (isPrivateOrReservedIp(address)) {
      return { safe: false, reason: 'host resolves to a private or reserved address' };
    }
  }

  return { safe: true };
}

/**
 * Full SSRF safety check for a URL string.
 * Returns { ok: boolean, reason?: string }.
 */
export async function isCaptureAllowed(url) {
  if (!isValidHttpUrl(url)) {
    return { ok: false, reason: 'invalid or non-http(s) URL' };
  }

  const u = new URL(url);
  const result = await resolveHostSafety(u.hostname);

  if (!result.safe) {
    return { ok: false, reason: result.reason };
  }

  return { ok: true };
}
