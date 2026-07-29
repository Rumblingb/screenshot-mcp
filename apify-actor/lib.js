export const DEVICE_PRESETS = {
  desktop: { width: 1920, height: 1080, deviceScaleFactor: 1, isMobile: false },
  laptop: { width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false },
  tablet: { width: 768, height: 1024, deviceScaleFactor: 2, isMobile: true },
  mobile: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true },
};

export function normaliseUrl(input) {
  let u = String(input ?? '').trim();
  if (!u) return { ok: false, reason: 'Empty input' };
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    const parsed = new URL(u);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { ok: false, reason: 'Only http and https are supported' };
    }
    if (!parsed.hostname.includes('.')) return { ok: false, reason: 'Hostname has no TLD' };
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, reason: 'Malformed URL' };
  }
}

export function resolveViewport(device, customWidth, customHeight) {
  const preset = DEVICE_PRESETS[device] ?? DEVICE_PRESETS.desktop;
  return {
    width: Number.isFinite(customWidth) && customWidth > 0 ? customWidth : preset.width,
    height: Number.isFinite(customHeight) && customHeight > 0 ? customHeight : preset.height,
    deviceScaleFactor: preset.deviceScaleFactor,
    isMobile: preset.isMobile,
  };
}

// Object keys must be filesystem- and URL-safe, and stable for the same input
// so re-runs overwrite rather than accumulate near-duplicates.
export function screenshotKey(url, { device = 'desktop', format = 'png', fullPage = false, index = 0 } = {}) {
  let host = 'page';
  let path = '';
  try {
    const p = new URL(url);
    host = p.hostname.replace(/^www\./, '');
    path = p.pathname === '/' ? '' : p.pathname;
  } catch {
    /* fall back to defaults */
  }
  const slug = `${host}${path}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'page';
  const scope = fullPage ? 'full' : 'viewport';
  return `${String(index).padStart(4, '0')}-${slug}-${device}-${scope}.${format}`;
}

export function buildBlockPatterns({ blockAds = true, blockTrackers = true, blockFonts = false } = {}) {
  const patterns = [];
  if (blockAds) {
    patterns.push(
      '**/*doubleclick.net/**', '**/*googlesyndication.com/**', '**/*adservice.google.*/**',
      '**/*amazon-adsystem.com/**', '**/*adnxs.com/**', '**/*taboola.com/**', '**/*outbrain.com/**',
    );
  }
  if (blockTrackers) {
    patterns.push(
      '**/*google-analytics.com/**', '**/*googletagmanager.com/**', '**/*hotjar.com/**',
      '**/*segment.io/**', '**/*mixpanel.com/**', '**/*facebook.net/**', '**/*fullstory.com/**',
    );
  }
  if (blockFonts) {
    patterns.push('**/*.woff', '**/*.woff2', '**/*.ttf', '**/*.otf');
  }
  return patterns;
}

// CSS injected to stop cookie banners and sticky headers ruining every capture.
export const HIDE_OVERLAYS_CSS = `
  [id*="cookie" i], [class*="cookie" i],
  [id*="consent" i], [class*="consent" i],
  [id*="gdpr" i], [class*="gdpr" i],
  [aria-label*="cookie" i], [data-testid*="cookie" i],
  .onetrust-consent-sdk, #onetrust-banner-sdk, #CybotCookiebotDialog,
  .cc-window, .cookie-notice, .cookiebar {
    display: none !important;
    visibility: hidden !important;
  }
  html { scroll-behavior: auto !important; }
  *, *::before, *::after {
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    transition-duration: 0s !important;
    transition-delay: 0s !important;
  }
`;

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}
