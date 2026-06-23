import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, resolveHostSafety, isCaptureAllowed } from '../src/urlSafety.js';

// --- isPrivateOrReservedIp: TRUE cases ---

test('isPrivateOrReservedIp: loopback 127.0.0.1', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
});

test('isPrivateOrReservedIp: private 10.x', () => {
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
});

test('isPrivateOrReservedIp: private 192.168.x', () => {
  assert.equal(isPrivateOrReservedIp('192.168.1.1'), true);
});

test('isPrivateOrReservedIp: private 172.16.x', () => {
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
});

test('isPrivateOrReservedIp: link-local 169.254.169.254 (cloud metadata)', () => {
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
});

test('isPrivateOrReservedIp: 0.0.0.0', () => {
  assert.equal(isPrivateOrReservedIp('0.0.0.0'), true);
});

test('isPrivateOrReservedIp: IPv6 loopback ::1', () => {
  assert.equal(isPrivateOrReservedIp('::1'), true);
});

test('isPrivateOrReservedIp: IPv6 link-local fe80::1', () => {
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
});

test('isPrivateOrReservedIp: IPv6 unique-local fc00::1', () => {
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);
});

test('isPrivateOrReservedIp: IPv4-mapped IPv6 ::ffff:127.0.0.1', () => {
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
});

// --- isPrivateOrReservedIp: FALSE cases ---

test('isPrivateOrReservedIp: public 8.8.8.8', () => {
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('isPrivateOrReservedIp: public 1.1.1.1', () => {
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
});

test('isPrivateOrReservedIp: public 93.184.216.34', () => {
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
});

test('isPrivateOrReservedIp: public IPv6 2606:2800:220:1:248:1893:25c8:1946', () => {
  assert.equal(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

// --- isCaptureAllowed: ok:false cases (IP literals — no network needed) ---

test('isCaptureAllowed: ftp:// URL rejected', async () => {
  const r = await isCaptureAllowed('ftp://example.com');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: non-URL string rejected', async () => {
  const r = await isCaptureAllowed('not-a-url');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: cloud metadata IP 169.254.169.254 rejected', async () => {
  const r = await isCaptureAllowed('http://169.254.169.254/latest/meta-data/');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: loopback 127.0.0.1 rejected', async () => {
  const r = await isCaptureAllowed('http://127.0.0.1:3000/');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: private 10.0.0.1 rejected', async () => {
  const r = await isCaptureAllowed('http://10.0.0.1/');
  assert.equal(r.ok, false);
});

// --- isCaptureAllowed: ok:true case (public IP literal) ---

test('isCaptureAllowed: public IP 1.1.1.1 allowed', async () => {
  const r = await isCaptureAllowed('http://1.1.1.1/');
  assert.equal(r.ok, true);
});

// --- isCaptureAllowed: DNS path (localhost resolves to loopback) ---

test('isCaptureAllowed: localhost resolves to loopback and is rejected', async () => {
  const r = await isCaptureAllowed('http://localhost/');
  assert.equal(r.ok, false);
});

// --- Fix A + B: new IPv6 tests ---

// isPrivateOrReservedIp TRUE: additional blocked ranges
test('isPrivateOrReservedIp: multicast ff02::1', () => {
  assert.equal(isPrivateOrReservedIp('ff02::1'), true);
});

test('isPrivateOrReservedIp: multicast ff00::', () => {
  assert.equal(isPrivateOrReservedIp('ff00::'), true);
});

test('isPrivateOrReservedIp: site-local fec0::1', () => {
  assert.equal(isPrivateOrReservedIp('fec0::1'), true);
});

test('isPrivateOrReservedIp: documentation 2001:db8::1', () => {
  assert.equal(isPrivateOrReservedIp('2001:db8::1'), true);
});

test('isPrivateOrReservedIp: 6to4 2002:7f00:1:: (tunnels private 127.0.0.1)', () => {
  assert.equal(isPrivateOrReservedIp('2002:7f00:1::'), true);
});

test('isPrivateOrReservedIp: NAT64 64:ff9b::7f00:1', () => {
  assert.equal(isPrivateOrReservedIp('64:ff9b::7f00:1'), true);
});

test('isPrivateOrReservedIp: IPv4-mapped hex ::ffff:7f00:1 (127.0.0.1)', () => {
  assert.equal(isPrivateOrReservedIp('::ffff:7f00:1'), true);
});

// isPrivateOrReservedIp FALSE: public addresses must NOT be over-blocked
test('isPrivateOrReservedIp: public IPv4 172.15.0.1 (just below 172.16/12)', () => {
  assert.equal(isPrivateOrReservedIp('172.15.0.1'), false);
});

test('isPrivateOrReservedIp: public IPv4 172.32.0.1 (just above 172.31/12)', () => {
  assert.equal(isPrivateOrReservedIp('172.32.0.1'), false);
});

test('isPrivateOrReservedIp: public IPv4 100.63.0.1 (just below shared 100.64/10)', () => {
  assert.equal(isPrivateOrReservedIp('100.63.0.1'), false);
});

test('isPrivateOrReservedIp: public IPv4 100.128.0.1 (just above shared 100.127)', () => {
  assert.equal(isPrivateOrReservedIp('100.128.0.1'), false);
});

test('isPrivateOrReservedIp: public IPv4 169.253.0.1 (just below link-local 169.254)', () => {
  assert.equal(isPrivateOrReservedIp('169.253.0.1'), false);
});

test('isPrivateOrReservedIp: public IPv6 2606:2800:220:1:248:1893:25c8:1946', () => {
  assert.equal(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

// isCaptureAllowed with bracketed IPv6 literals (Fix A: bracket stripping)
test('isCaptureAllowed: bracketed loopback http://[::1]/ rejected', async () => {
  const r = await isCaptureAllowed('http://[::1]/');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: bracketed link-local http://[fe80::1]/ rejected', async () => {
  const r = await isCaptureAllowed('http://[fe80::1]/');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: bracketed IPv4-mapped http://[::ffff:7f00:1]/ rejected', async () => {
  const r = await isCaptureAllowed('http://[::ffff:7f00:1]/');
  assert.equal(r.ok, false);
});

test('isCaptureAllowed: bracketed public IPv6 http://[2606:2800:220:1:248:1893:25c8:1946]/ allowed', async () => {
  const r = await isCaptureAllowed('http://[2606:2800:220:1:248:1893:25c8:1946]/');
  assert.equal(r.ok, true);
});
