export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.1.0';
export const APP_BUILD: string =
  typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : 'local';
export const GITHUB_REPO = 'SsSalih/kelimekarti';
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const GITHUB_LATEST_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  releaseUrl: string;
  publishedAt: string | null;
  notes: string;
}

function parseVersionParts(raw: string): number[] | null {
  const cleaned = raw.trim().replace(/^v/i, '').split(/[-+]/)[0];
  if (!cleaned) return null;
  const segments = cleaned.split('.');
  const numbers: number[] = [];
  for (const seg of segments) {
    if (!/^\d+$/.test(seg)) return null;
    numbers.push(Number.parseInt(seg, 10));
  }
  return numbers.length > 0 ? numbers : null;
}

/**
 * Compares two semver-like strings (with optional leading 'v').
 * Returns:
 *   > 0 if a > b
 *   < 0 if a < b
 *     0 if equal or unparseable
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  if (!pa || !pb) return 0;

  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

let cachedUpdateInfo: AppUpdateInfo | null = null;

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

export async function checkForAppUpdate(force = false): Promise<AppUpdateInfo> {
  if (!force && cachedUpdateInfo) {
    return cachedUpdateInfo;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);

  let res: Response;
  try {
    res = await fetch(GITHUB_LATEST_API_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Güncelleme kontrolü zaman aşımına uğradı.');
    }
    throw new Error('Güncelleme sunucusuna ulaşılamadı.');
  } finally {
    window.clearTimeout(timer);
  }

  if (res.status === 404) {
    throw new Error('Henüz yayınlanmış bir sürüm bulunamadı.');
  }

  if (!res.ok) {
    throw new Error(`Güncelleme kontrolü başarısız (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as GitHubReleaseResponse;
  const rawTag = (data.tag_name ?? '').trim();
  const latestVersion = rawTag.replace(/^v/i, '');
  const releaseUrl = data.html_url || RELEASES_PAGE_URL;
  const apkAsset = (Array.isArray(data.assets) ? data.assets : []).find(
    (asset) =>
      typeof asset.name === 'string' &&
      asset.name.toLowerCase().endsWith('.apk') &&
      typeof asset.browser_download_url === 'string',
  );
  const downloadUrl = apkAsset?.browser_download_url || releaseUrl;

  const info: AppUpdateInfo = {
    hasUpdate: latestVersion ? compareSemver(latestVersion, APP_VERSION) > 0 : false,
    currentVersion: APP_VERSION,
    latestVersion: latestVersion || APP_VERSION,
    downloadUrl,
    releaseUrl,
    publishedAt: typeof data.published_at === 'string' ? data.published_at : null,
    notes: typeof data.body === 'string' ? data.body : '',
  };

  cachedUpdateInfo = info;
  return info;
}
