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

/**
 * Expand a valid IPv6 string into exactly 8 integer groups (0–65535).
 * Handles :: compression and a trailing dotted-quad IPv4 form.
 * Returns null if the string cannot be parsed as valid IPv6.
 */
function expandIpv6(ip) {
  const lower = ip.toLowerCase();

  // Split on :: to find left and right halves.
  const halves = lower.split('::');
  if (halves.length > 2) return null; // more than one :: is invalid

  let left = halves[0];
  let right = halves.length === 2 ? halves[1] : null;

  // Helper: parse the right side which may end with a dotted-quad.
  // Returns an array of 16-bit groups or null on error.
  function parseHalf(s) {
    if (s === '' || s == null) return [];
    // Check for trailing dotted-quad (IPv4-mapped tail).
    const dotPos = s.lastIndexOf('.');
    if (dotPos !== -1) {
      // There is a dotted-quad at the end; find the last colon before it.
      const colonPos = s.lastIndexOf(':', dotPos);
      const ipv4Part = colonPos === -1 ? s : s.slice(colonPos + 1);
      const hexPart = colonPos === -1 ? '' : s.slice(0, colonPos);
      // Parse the dotted-quad into two 16-bit groups.
      const octets = ipv4Part.split('.').map(Number);
      if (octets.length !== 4 || octets.some(o => isNaN(o) || o < 0 || o > 255)) return null;
      const v4hi = (octets[0] << 8) | octets[1];
      const v4lo = (octets[2] << 8) | octets[3];
      const hexGroups = hexPart === '' ? [] : hexPart.split(':').map(h => parseInt(h, 16));
      if (hexGroups.some(g => isNaN(g) || g < 0 || g > 0xffff)) return null;
      return [...hexGroups, v4hi, v4lo];
    }
    // Plain hex groups.
    const groups = s.split(':').map(h => parseInt(h, 16));
    if (groups.some(g => isNaN(g) || g < 0 || g > 0xffff)) return null;
    return groups;
  }

  const leftGroups = parseHalf(left);
  if (leftGroups === null) return null;

  if (right === null) {
    // No :: — must be exactly 8 groups.
    if (leftGroups.length !== 8) return null;
    return leftGroups;
  }

  const rightGroups = parseHalf(right);
  if (rightGroups === null) return null;

  const fill = 8 - leftGroups.length - rightGroups.length;
  if (fill < 0) return null; // too many groups

  return [...leftGroups, ...Array(fill).fill(0), ...rightGroups];
}

function isPrivateOrReservedIpv6(ip) {
  const groups = expandIpv6(ip);

  // Unparseable → fail closed (treat as reserved).
  if (groups === null) return true;

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  // ::1 — loopback
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 &&
      g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true;

  // :: — unspecified
  if (groups.every(g => g === 0)) return true;

  // fc00::/7 — unique-local (fc00:: and fd00:: prefixes)
  if (g0 >= 0xfc00 && g0 <= 0xfdff) return true;

  // fe80::/10 — link-local
  if (g0 >= 0xfe80 && g0 <= 0xfebf) return true;

  // fec0::/10 — site-local (deprecated but still blocked)
  if (g0 >= 0xfec0 && g0 <= 0xfeff) return true;

  // ff00::/8 — multicast
  if ((g0 >> 8) === 0xff) return true;

  // 2001:db8::/32 — documentation
  if (g0 === 0x2001 && g1 === 0x0db8) return true;

  // 2002::/16 — 6to4 (deprecated tunnel; conservative block)
  if (g0 === 0x2002) return true;

  // 64:ff9b::/96 — NAT64 (conservative block)
  if (g0 === 0x0064 && g1 === 0xff9b) return true;

  // ::ffff:0:0/96 — IPv4-mapped: g0..g4 === 0, g5 === 0xffff
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    const a = (g6 >> 8) & 0xff;
    const b = g6 & 0xff;
    const c = (g7 >> 8) & 0xff;
    const d = g7 & 0xff;
    return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`);
  }

  return false;
}

/**
 * Resolves hostname to all IPs and checks whether any are private/reserved.
 * If hostname is already an IP literal, classifies it directly.
 */
export async function resolveHostSafety(hostname) {
  // Strip surrounding brackets from IPv6 URL hostnames.
  // new URL('http://[::1]/').hostname returns "[::1]" WITH brackets,
  // so net.isIP("[::1]") returns 0 and the IP-literal fast path is skipped.
  const host = hostname.replace(/^\[/, '').replace(/\]$/, '');

  // If it's already an IP literal, skip DNS.
  if (net.isIP(host) !== 0) {
    if (isPrivateOrReservedIp(host)) {
      return { safe: false, reason: 'host resolves to a private or reserved address' };
    }
    return { safe: true };
  }

  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true });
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
