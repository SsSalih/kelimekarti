import crypto from 'node:crypto';

/** Web views of the Android/iOS app, and the ports of the local development server. */
const APP_ORIGIN_RE = /^(https?|capacitor|ionic):\/\/(localhost|127\.0\.0\.1)(:(5173|4173))?$/i;

/**
 * A malicious site can point its own domain at a home address (DNS rebinding); its requests then
 * look like they come from the server's own page. Such a request always carries that domain as
 * Host, so only addresses that nobody outside can own are accepted.
 */
export function isAllowedHost(host, extraHosts = []) {
  if (!host) return false;
  let name;
  try {
    name = new URL(`http://${host}`).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return false;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name) || name.startsWith('[')) return true;
  if (!name.includes('.')) return true;
  if (/\.(local|lan|home\.arpa|internal|ts\.net)$/.test(name)) return true;
  return extraHosts.includes(name);
}

/** Host names from MUREKKEP_ALLOWED_HOSTS and from the addresses in MUREKKEP_ALLOWED_ORIGINS. */
export function parseHostList(rawHosts, origins = []) {
  const names = parseOriginList(rawHosts).map((item) => item.toLowerCase().replace(/:\d+$/, ''));
  for (const origin of origins) {
    try {
      names.push(new URL(origin).hostname.toLowerCase());
    } catch {
      // not an address
    }
  }
  return names;
}

/** Allows `limit` calls per client in each window. */
export function createRateLimiter({ limit, windowMs, now = () => Date.now() }) {
  const clients = new Map();
  return (client) => {
    const time = now();
    if (clients.size > 1000) {
      for (const [key, entry] of clients) if (entry.until <= time) clients.delete(key);
    }
    const entry = clients.get(client);
    if (!entry || entry.until <= time) {
      clients.set(client, { count: 1, until: time + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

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
