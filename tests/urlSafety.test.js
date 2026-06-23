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
