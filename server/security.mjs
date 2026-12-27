import crypto from 'node:crypto';

/** Web views of the Android/iOS app and local development pages. */
const APP_ORIGIN_RE = /^(https?|capacitor|ionic):\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

/**
 * Browsers always name the page a request comes from. Requests from other websites are refused,
 * so a page opened on the home network cannot read or erase the data.
 */
export function isAllowedOrigin(origin, host, extraOrigins = []) {
  if (!origin) return true;
  if (APP_ORIGIN_RE.test(origin) || extraOrigins.includes(origin)) return true;
  try {
    return new URL(origin).host.toLowerCase() === String(host || '').toLowerCase();
  } catch {
    return false;
  }
}

export function parseOriginList(raw) {
  return String(raw || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function keysMatch(given, expected) {
  if (typeof given !== 'string') return false;
  const digest = (value) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(given.trim()), digest(expected));
}
