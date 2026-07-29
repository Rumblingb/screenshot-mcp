import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseUrl, resolveViewport, screenshotKey,
  buildBlockPatterns, DEVICE_PRESETS, mapLimit,
} from './lib.js';

test('normaliseUrl assumes https for a bare domain', () => {
  const r = normaliseUrl('example.com');
  assert.equal(r.ok, true);
  assert.ok(r.url.startsWith('https://example.com'));
});

test('normaliseUrl rejects a non-http scheme', () => {
  assert.equal(normaliseUrl('file:///etc/passwd').ok, false);
});

test('normaliseUrl rejects empty input', () => {
  assert.equal(normaliseUrl('').ok, false);
});

test('normaliseUrl rejects a hostname with no TLD', () => {
  assert.equal(normaliseUrl('localhost:3000').ok, false);
});

test('resolveViewport returns the desktop preset by default', () => {
  const v = resolveViewport('desktop');
  assert.equal(v.width, DEVICE_PRESETS.desktop.width);
  assert.equal(v.isMobile, false);
});

test('resolveViewport sets mobile flags for the mobile preset', () => {
  const v = resolveViewport('mobile');
  assert.equal(v.isMobile, true);
  assert.equal(v.deviceScaleFactor, 3);
});

test('resolveViewport falls back to desktop for an unknown preset', () => {
  assert.equal(resolveViewport('hologram').width, DEVICE_PRESETS.desktop.width);
});

test('resolveViewport honours a custom width and height', () => {
  const v = resolveViewport('desktop', 1024, 640);
  assert.equal(v.width, 1024);
  assert.equal(v.height, 640);
});

test('resolveViewport ignores a non-positive custom size', () => {
  const v = resolveViewport('desktop', 0, -5);
  assert.equal(v.width, DEVICE_PRESETS.desktop.width);
  assert.equal(v.height, DEVICE_PRESETS.desktop.height);
});

test('screenshotKey is filesystem safe and carries the index', () => {
  const k = screenshotKey('https://www.example.com/some/path?q=1', { device: 'mobile', format: 'jpeg', fullPage: true, index: 7 });
  assert.match(k, /^0007-example-com-some-path-mobile-full\.jpeg$/);
  assert.ok(!/[^a-zA-Z0-9.\-]/.test(k), `unsafe characters in ${k}`);
});

test('screenshotKey marks viewport captures distinctly from full page', () => {
  const full = screenshotKey('https://example.com', { fullPage: true });
  const vp = screenshotKey('https://example.com', { fullPage: false });
  assert.notEqual(full, vp);
  assert.ok(full.includes('-full.'));
  assert.ok(vp.includes('-viewport.'));
});

test('screenshotKey is stable for the same input', () => {
  const a = screenshotKey('https://example.com/x', { index: 2 });
  const b = screenshotKey('https://example.com/x', { index: 2 });
  assert.equal(a, b);
});

test('screenshotKey degrades gracefully on an unparseable URL', () => {
  const k = screenshotKey('not a url at all');
  assert.ok(k.length > 0);
  assert.ok(!/[^a-zA-Z0-9.\-]/.test(k));
});

test('buildBlockPatterns returns nothing when all blocking is off', () => {
  assert.deepEqual(buildBlockPatterns({ blockAds: false, blockTrackers: false, blockFonts: false }), []);
});

test('buildBlockPatterns includes ad and tracker hosts by default', () => {
  const p = buildBlockPatterns({});
  assert.ok(p.some((x) => x.includes('doubleclick')));
  assert.ok(p.some((x) => x.includes('google-analytics')));
});

test('buildBlockPatterns adds font patterns only when asked', () => {
  assert.ok(!buildBlockPatterns({}).some((x) => x.includes('woff')));
  assert.ok(buildBlockPatterns({ blockFonts: true }).some((x) => x.includes('woff')));
});

test('mapLimit preserves order', async () => {
  const out = await mapLimit([30, 5, 15], 2, async (d, i) => {
    await new Promise((r) => setTimeout(r, d));
    return i;
  });
  assert.deepEqual(out, [0, 1, 2]);
});
