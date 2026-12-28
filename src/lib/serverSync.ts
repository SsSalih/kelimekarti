import { Capacitor } from '@capacitor/core';
import type { ServerHealthResult } from '../types/contracts';
import type { AppSettings, ReviewLog, ServerConfig, VocabWord } from '../types/vocab';
import type { GrammarProgress } from '../types/grammar';
import { getMeta, sanitizeSettings, setMeta } from './storage';
import { normalizeImportedGrammarProgress, parseTimestamp } from './sync';

export const DEFAULT_SERVER_URL: string =
  import.meta.env.VITE_DEFAULT_SERVER_URL || 'http://100.88.190.73:8080';
/** The first sync carries every word, which takes a while over mobile data. */
const FULL_SYNC_TIMEOUT_MS = 60_000;
const CHANGES_SYNC_TIMEOUT_MS = 15_000;
const MIN_GZIP_CHARS = 64 * 1024;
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
  // Browsers block plain http requests from an https page, so there the app talks to its own origin
  const isHttpsPage =
    !isNativeCapacitor() &&
    typeof window !== 'undefined' &&
    window.location?.protocol === 'https:' &&
    DEFAULT_SERVER_URL.startsWith('http:');

  return {
    serverUrl: normalizeServerUrl(isHttpsPage ? window.location.origin : DEFAULT_SERVER_URL),
    apiKey: '',
    enabled: true,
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
        typeof parsed.serverUrl === 'string' && parsed.serverUrl.trim()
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
      authorized?: boolean;
    };

    if (!data.ok) {
      return { ok: false, error: 'Sunucu sağlık kontrolü başarısız oldu.' };
    }
    if (data.authorized === false) {
      return { ok: false, authRequired: true, error: 'Sunucuya ulaşıldı ama API anahtarı geçersiz veya eksik.' };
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
        error: 'Bağlantı zaman aşımına uğradı — Tailscale bağlantısını ve sunucu adresini kontrol et.',
      };
    }
    return {
      ok: false,
      error: 'Sunucuya ulaşılamadı — Tailscale bağlantısını ve sunucu adresini kontrol et.',
    };
  }
}

export class ServerSyncUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ServerSyncUnavailableError';
  }
}

/** What the server is known to have, so later syncs only exchange changes. */
interface ServerCopy {
  server: string;
  cursor: string;
  wordVersions: Map<string, string>;
  logIds: Set<string>;
}

let serverCopy: ServerCopy | null = null;
let savedCopyRead = false;
const SERVER_COPY_META_KEY = 'server_copy_v1';

/**
 * Keeps the copy for the next start of the app. Call it once the synced words are stored: a word
 * whose stored version differs from the copy is sent again, so an interrupted save heals itself.
 */
export async function rememberServerCopy(): Promise<void> {
  if (!serverCopy) return;
  await setMeta(SERVER_COPY_META_KEY, {
    server: serverCopy.server,
    cursor: serverCopy.cursor,
    wordVersions: [...serverCopy.wordVersions],
    logIds: [...serverCopy.logIds],
  }).catch(() => undefined);
}

async function recallServerCopy(): Promise<ServerCopy | null> {
  if (serverCopy || savedCopyRead) return serverCopy;
  savedCopyRead = true;
  try {
    const saved = await getMeta<{
      server: string;
      cursor: string;
      wordVersions: [string, string][];
      logIds: string[];
    }>(SERVER_COPY_META_KEY);
    if (!saved || typeof saved.cursor !== 'string') return null;
    return {
      server: saved.server,
      cursor: saved.cursor,
      wordVersions: new Map(saved.wordVersions),
      logIds: new Set(saved.logIds),
    };
  } catch {
    return null;
  }
}

/** The changes to send, or null when everything has to be sent. */
function pickChanges(
  copy: ServerCopy | null,
  server: string,
  words: VocabWord[],
  logs: ReviewLog[],
): { cursor: string; words: VocabWord[]; logs: ReviewLog[] } | null {
  if (!copy || copy.server !== server) return null;
  // Something the server has is gone from this device: only a full answer brings it back
  const wordIds = new Set(words.map((word) => word.id));
  const logIds = new Set(logs.map((log) => log.id));
  if ([...copy.wordVersions.keys()].some((id) => !wordIds.has(id))) return null;
  if ([...copy.logIds].some((id) => !logIds.has(id))) return null;
  return {
    cursor: copy.cursor,
    words: words.filter((word) => copy.wordVersions.get(word.id) !== word.updatedAt),
    logs: logs.filter((log) => !copy.logIds.has(log.id)),
  };
}

/** Full lists from an answer that may only hold what changed. */
export function mergeServerAnswer<T extends { id: string }>(
  local: readonly T[],
  answer: readonly T[],
  missingIds: readonly string[] = [],
): T[] {
  const merged = new Map(local.map((item) => [item.id, item]));
  for (const id of missingIds) merged.delete(id);
  for (const item of answer) merged.set(item.id, item);
  return [...merged.values()];
}

/** The packed text, or null when packing is not worth it or not supported here. */
async function packBody(text: string): Promise<Blob | null> {
  if (text.length < MIN_GZIP_CHARS || typeof CompressionStream === 'undefined') return null;
  try {
    const packed = new Response(text).body?.pipeThrough(new CompressionStream('gzip'));
    return packed ? await new Response(packed).blob() : null;
  } catch {
    return null;
  }
}

async function postSync(
  base: string,
  apiKey: string | undefined,
  body: string,
  timeoutMs: number,
): Promise<Response> {
  const url = `${base}/api/sync`;
  const packed = await packBody(body);
  if (packed) {
    // Named in Content-Type because older servers do not allow a Content-Encoding header
    const headers = { ...buildHeaders(apiKey), 'Content-Type': 'application/gzip' };
    const res = await fetchWithTimeout(url, { method: 'POST', headers, body: packed }, timeoutMs);
    // Servers that cannot unpack it answer 400
    if (res.status !== 400) return res;
  }
  return fetchWithTimeout(
    url,
    { method: 'POST', headers: buildHeaders(apiKey, true), body },
    timeoutMs,
  );
}

export async function syncWithSelfHostedServer(params: {
  config: ServerConfig;
  localWords: VocabWord[];
  localLogs: ReviewLog[];
  localGrammarProgress?: Record<string, GrammarProgress>;
  localSettings?: AppSettings;
  localSettingsUpdatedAt?: string | null;
}): Promise<{
  mergedWords: VocabWord[];
  mergedLogs: ReviewLog[];
  mergedGrammarProgress?: Record<string, GrammarProgress>;
  mergedSettings?: AppSettings;
  mergedSettingsUpdatedAt?: string | null;
  syncedAt: string;
}> {
  const {
    config,
    localWords,
    localLogs,
    localGrammarProgress,
    localSettings,
    localSettingsUpdatedAt,
  } = params;
  const base = normalizeServerUrl(config.serverUrl);
  if (!base) {
    throw new ServerSyncUnavailableError('Sunucu adresi yapılandırılmamış.');
  }

  const server = `${base}|${config.apiKey ?? ''}`;
  const changes = pickChanges(await recallServerCopy(), server, localWords, localLogs);
  serverCopy = null;

  let res: Response;
  try {
    res = await postSync(
      base,
      config.apiKey,
      JSON.stringify({
        words: changes?.words ?? localWords,
        reviewLogs: changes?.logs ?? localLogs,
        ...(changes ? { cursor: changes.cursor } : {}),
        ...(localGrammarProgress ? { grammarProgress: localGrammarProgress } : {}),
        ...(localSettings ? { settings: localSettings } : {}),
        ...(localSettingsUpdatedAt ? { settingsUpdatedAt: localSettingsUpdatedAt } : {}),
      }),
      changes ? CHANGES_SYNC_TIMEOUT_MS : FULL_SYNC_TIMEOUT_MS,
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Sunucu yanıt vermedi (zaman aşımı).');
    }
    throw new Error('Sunucuya ulaşılamadı — Tailscale bağlantısını ve sunucu adresini kontrol et.');
  }

  if (res.status === 413) {
    throw new Error('Veriler sunucunun kabul ettiğinden büyük — sunucuyu güncelle.');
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
    grammarProgress?: Record<string, unknown>;
    settings?: Partial<AppSettings> | null;
    settingsUpdatedAt?: string | null;
    serverTime?: string;
    cursor?: string;
    delta?: boolean;
    missingIds?: string[];
    resync?: boolean;
  };

  // The server restarted since the last sync; the copy is cleared, so this sends everything
  if (data.resync && changes) return syncWithSelfHostedServer(params);

  const answerWords = Array.isArray(data.words) ? data.words : [];
  const answerLogs = Array.isArray(data.reviewLogs) ? data.reviewLogs : [];
  const allWords = data.delta
    ? mergeServerAnswer(localWords, answerWords, data.missingIds)
    : answerWords;
  const allLogs = data.delta ? mergeServerAnswer(localLogs, answerLogs) : answerLogs;
  if (typeof data.cursor === 'string') {
    serverCopy = {
      server,
      cursor: data.cursor,
      wordVersions: new Map(allWords.map((word) => [word.id, word.updatedAt])),
      logIds: new Set(allLogs.map((log) => log.id)),
    };
  }

  const mergedWords = [...allWords].sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
  );
  const mergedLogs = [...allLogs].sort(
    (a, b) => parseTimestamp(b.reviewedAt) - parseTimestamp(a.reviewedAt),
  );
  const mergedGrammarProgress =
    data.grammarProgress && typeof data.grammarProgress === 'object'
      ? normalizeImportedGrammarProgress(data.grammarProgress)
      : undefined;
  const mergedSettings =
    data.settings && typeof data.settings === 'object'
      ? sanitizeSettings(data.settings)
      : undefined;
  const mergedSettingsUpdatedAt =
    typeof data.settingsUpdatedAt === 'string' ? data.settingsUpdatedAt : null;

  return {
    mergedWords,
    mergedLogs,
    ...(mergedGrammarProgress ? { mergedGrammarProgress } : {}),
    ...(mergedSettings ? { mergedSettings } : {}),
    mergedSettingsUpdatedAt,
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

export async function postServerDeduplicate(config: ServerConfig): Promise<{
  removedCount: number;
  remainingCount: number;
  words: VocabWord[];
  serverTime: string;
}> {
  const base = normalizeServerUrl(config.serverUrl);
  if (!base) {
    throw new ServerSyncUnavailableError('Sunucu adresi yapılandırılmamış.');
  }

  const res = await fetchWithTimeout(
    `${base}/api/deduplicate`,
    {
      method: 'POST',
      headers: buildHeaders(config.apiKey, true),
    },
    10000,
  );

  if (!res.ok) {
    throw new Error(`Tekilleştirme isteği başarısız (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    removedCount?: number;
    remainingCount?: number;
    words?: VocabWord[];
    serverTime?: string;
  };

  return {
    removedCount: Number(data.removedCount ?? 0),
    remainingCount: Number(data.remainingCount ?? 0),
    words: (Array.isArray(data.words) ? data.words : []).sort(
      (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
    ),
    serverTime: typeof data.serverTime === 'string' ? data.serverTime : new Date().toISOString(),
  };
}
