import { Actor, log } from 'apify';
import { chromium } from 'playwright';
import {
  normaliseUrl, resolveViewport, screenshotKey,
  buildBlockPatterns, HIDE_OVERLAYS_CSS,
} from './lib.js';

await Actor.init();

const input = (await Actor.getInput()) ?? {};
const {
  urls = [],
  device = 'desktop',
  viewportWidth,
  viewportHeight,
  fullPage = true,
  format = 'png',
  quality = 80,
  waitUntil = 'networkidle',
  waitExtraMs = 500,
  timeoutMs = 45000,
  hideCookieBanners = true,
  blockAds = true,
  blockTrackers = true,
  darkMode = false,
} = input;

const list = (Array.isArray(urls) ? urls : [urls])
  .map((u) => String(u ?? '').trim())
  .filter((u) => u.length > 0);

if (list.length === 0) {
  await Actor.fail('No URLs supplied. Provide a "urls" array with at least one entry.');
}

const viewport = resolveViewport(device, viewportWidth, viewportHeight);
const blockPatterns = buildBlockPatterns({ blockAds, blockTrackers });
const store = await Actor.openKeyValueStore();

log.info(
  `Capturing ${list.length} URL(s) | device=${device} ${viewport.width}x${viewport.height} ` +
    `fullPage=${fullPage} format=${format}`,
);

const browser = await chromium.launch({
  args: ['--disable-dev-shm-usage', '--no-sandbox', '--disable-blink-features=AutomationControlled'],
});

let captured = 0;
let failed = 0;

try {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    isMobile: viewport.isMobile,
    hasTouch: viewport.isMobile,
    colorScheme: darkMode ? 'dark' : 'light',
    ignoreHTTPSErrors: true,
  });

  for (const pattern of blockPatterns) {
    await context.route(pattern, (route) => route.abort().catch(() => {}));
  }

  for (const [index, raw] of list.entries()) {
    const norm = normaliseUrl(raw);
    if (!norm.ok) {
      failed += 1;
      log.warning(`Skipping "${raw}": ${norm.reason}`);
      await Actor.pushData({ input: String(raw), url: null, ok: false, reason: norm.reason });
      continue;
    }

    const page = await context.newPage();
    const startedAt = Date.now();
    try {
      const response = await page.goto(norm.url, { waitUntil, timeout: timeoutMs });

      if (hideCookieBanners) {
        await page.addStyleTag({ content: HIDE_OVERLAYS_CSS }).catch(() => {});
      }
      if (waitExtraMs > 0) {
        await page.waitForTimeout(waitExtraMs);
      }

      const key = screenshotKey(norm.url, { device, format, fullPage, index });
      const buffer = await page.screenshot({
        fullPage,
        type: format,
        ...(format === 'jpeg' ? { quality } : {}),
      });

      await store.setValue(key, buffer, { contentType: format === 'jpeg' ? 'image/jpeg' : 'image/png' });

      const record = {
        input: String(raw),
        url: page.url(),
        ok: true,
        statusCode: response?.status() ?? null,
        redirected: page.url() !== norm.url,
        title: await page.title().catch(() => null),
        device,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        fullPage,
        format,
        bytes: buffer.length,
        screenshotKey: key,
        screenshotUrl: `https://api.apify.com/v2/key-value-stores/${store.id}/records/${key}`,
        loadTimeMs: Date.now() - startedAt,
        capturedAt: new Date().toISOString(),
      };
      await Actor.pushData(record);

      // Pay-per-event. No-ops when the Actor is not on a PPE pricing model.
      try {
        await Actor.charge({ eventName: 'screenshot-captured' });
      } catch (err) {
        log.debug(`charge skipped: ${err.message}`);
      }

      captured += 1;
      log.info(`  [${captured}/${list.length}] ${page.url()} -> ${key} (${Math.round(buffer.length / 1024)} KB)`);
    } catch (err) {
      failed += 1;
      log.warning(`Failed ${norm.url}: ${err.message}`);
      await Actor.pushData({
        input: String(raw),
        url: norm.url,
        ok: false,
        reason: err.message,
        loadTimeMs: Date.now() - startedAt,
        capturedAt: new Date().toISOString(),
      });
    } finally {
      await page.close().catch(() => {});
    }
  }

  await context.close().catch(() => {});
} finally {
  await browser.close().catch(() => {});
}

const summary = {
  total: list.length,
  captured,
  failed,
  device,
  viewport: `${viewport.width}x${viewport.height}`,
  fullPage,
  format,
  finishedAt: new Date().toISOString(),
};

log.info(`Done. ${captured}/${list.length} captured, ${failed} failed.`);

await Actor.setValue('SUMMARY', summary);
await Actor.exit();
