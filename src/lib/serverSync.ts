import { Capacitor } from '@capacitor/core';
import type { ServerHealthResult } from '../types/contracts';
import type { ReviewLog, ServerConfig, VocabWord } from '../types/vocab';
import { parseTimestamp } from './sync';

export const DEFAULT_APK_SERVER_URL = 'http://192.168.0.153:8080';
const SERVER_CONFIG_STORAGE_KEY = 'murekkep_server_config';

export function isNativeCapacitor(): boolean {
  try {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function normalizeServerUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

export function getDefaultServerConfig(): ServerConfig {
  if (isNativeCapacitor()) {
    return {
      serverUrl: DEFAULT_APK_SERVER_URL,
      apiKey: '',
      enabled: true,
    };
  }

  const origin =
    typeof window !== 'undefined' &&
    window.location &&
    /^https?:\/\//.test(window.location.origin)
      ? normalizeServerUrl(window.location.origin)
      : '';

  return {
    serverUrl: origin,
    apiKey: '',
    enabled: Boolean(origin),
  };
}

export function loadServerConfig(): ServerConfig {
  try {
    const raw = localStorage.getItem(SERVER_CONFIG_STORAGE_KEY);
    if (!raw) return getDefaultServerConfig();
    const parsed = JSON.parse(raw) as Partial<ServerConfig>;
    const defaults = getDefaultServerConfig();
    return {
      serverUrl:
        typeof parsed.serverUrl === 'string'
          ? normalizeServerUrl(parsed.serverUrl)
          : defaults.serverUrl,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : defaults.enabled,
    };
  } catch {
    return getDefaultServerConfig();
  }
}

export function saveServerConfigStorage(config: ServerConfig): void {
  try {
    const normalized: ServerConfig = {
      serverUrl: normalizeServerUrl(config.serverUrl),
      apiKey: (config.apiKey ?? '').trim(),
      enabled: Boolean(config.enabled),
    };
    localStorage.setItem(SERVER_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}

function buildHeaders(apiKey?: string, includeJson = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  const key = (apiKey ?? '').trim();
  if (key) {
    headers['X-Api-Key'] = key;
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkServerHealth(config: ServerConfig): Promise<ServerHealthResult> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base) {
    return { ok: false, error: 'Sunucu adresi boş olamaz.' };
  }

  try {
    const res = await fetchWithTimeout(
      `${base}/api/health`,
      {
        method: 'GET',
        headers: buildHeaders(config.apiKey),
      },
      5000,
    );

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        ok: false,
        error: `Sunucu beklenen yanıtı vermedi (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      wordsCount?: number;
      logsCount?: number;
      authRequired?: boolean;
    };

    if (!data.ok) {
      return { ok: false, error: 'Sunucu sağlık kontrolü başarısız oldu.' };
    }

    return {
      ok: true,
      wordsCount: typeof data.wordsCount === 'number' ? data.wordsCount : 0,
      logsCount: typeof data.logsCount === 'number' ? data.logsCount : 0,
      authRequired: Boolean(data.authRequired),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        error: 'Bağlantı zaman aşımına uğradı — ev ağı veya sunucu adresini kontrol et.',
      };
    }
    return {
      ok: false,
      error: 'Sunucuya ulaşılamadı — ev ağı veya sunucu adresini kontrol et.',
    };
  }
}

export class ServerSyncUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerSyncUnavailableError';
  }
}

export async function syncWithSelfHostedServer(params: {
  config: ServerConfig;
  localWords: VocabWord[];
  localLogs: ReviewLog[];
}): Promise<{ mergedWords: VocabWord[]; mergedLogs: ReviewLog[]; syncedAt: string }> {
  const { config, localWords, localLogs } = params;
  const base = normalizeServerUrl(config.serverUrl);
  if (!base) {
    throw new ServerSyncUnavailableError('Sunucu adresi yapılandırılmamış.');
  }

  let res: Response;
  try {
    res = await fetchWithTimeout(
      `${base}/api/sync`,
      {
        method: 'POST',
        headers: buildHeaders(config.apiKey, true),
        body: JSON.stringify({
          words: localWords,
          reviewLogs: localLogs,
        }),
      },
      8000,
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Sunucu yanıt vermedi (zaman aşımı).');
    }
    throw new Error('Sunucuya ulaşılamadı — ev ağı veya sunucu adresini kontrol et.');
  }

  if (res.status === 401) {
    throw new Error('API anahtarı geçersiz veya eksik.');
  }

  const contentType = res.headers.get('content-type') || '';
  if (res.status === 404 || (!contentType.includes('application/json') && res.ok)) {
    throw new ServerSyncUnavailableError('Bu adreste Mürekkep API bulunamadı.');
  }

  if (!res.ok) {
    let serverErr = `Sunucu hatası (HTTP ${res.status}).`;
    if (contentType.includes('application/json')) {
      try {
        const body = (await res.json()) as { error?: string };
        if (body.error) serverErr = body.error;
      } catch {
        // ignore JSON parse error
      }
    }
    throw new Error(serverErr);
  }

  const data = (await res.json()) as {
    words?: VocabWord[];
    reviewLogs?: ReviewLog[];
    serverTime?: string;
  };

  const mergedWords = (Array.isArray(data.words) ? data.words : []).sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
  );
  const mergedLogs = (Array.isArray(data.reviewLogs) ? data.reviewLogs : []).sort(
    (a, b) => parseTimestamp(b.reviewedAt) - parseTimestamp(a.reviewedAt),
  );

  return {
    mergedWords,
    mergedLogs,
    syncedAt: typeof data.serverTime === 'string' ? data.serverTime : new Date().toISOString(),
  };
}

export async function resetSelfHostedServer(config: ServerConfig): Promise<void> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base) return;

  await fetchWithTimeout(
    `${base}/api/reset`,
    {
      method: 'POST',
      headers: buildHeaders(config.apiKey, true),
    },
    6000,
  );
}
