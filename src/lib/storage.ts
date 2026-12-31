import { cleanProfileName, cleanProfilePhoto } from './profile';
import { reportStorageProblem } from './errorLog';
import { DEFAULT_REMINDER_TIMES, cleanReminderTimes } from './reminders';
import { DEFAULT_SETTINGS } from '../types/contracts';
import type { AppSettings, ReviewLog, SyncConfig, VocabWord } from '../types/vocab';

const DB_NAME = 'murekkep_db';
const DB_VERSION = 1;
const STORE_WORDS = 'words';
const STORE_LOGS = 'review_logs';
const STORE_META = 'meta';

const SETTINGS_KEY = 'murekkep_settings_v1';
const SETTINGS_UPDATED_AT_KEY = 'murekkep_settings_updated_at_v1';
const SYNC_CONFIG_KEY = 'murekkep_sync_config_v1';
const LAST_SYNCED_AT_KEY = 'murekkep_last_synced_at_v1';

// In-memory fallback for environments where IndexedDB is unavailable or blocked
const memoryWords = new Map<string, VocabWord>();
const memoryLogs = new Map<string, ReviewLog>();
const memoryMeta = new Map<string, unknown>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let useMemoryFallback = false;

function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (useMemoryFallback || !isIndexedDbAvailable()) {
    useMemoryFallback = true;
    return Promise.resolve(null);
  }

  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_WORDS)) {
          db.createObjectStore(STORE_WORDS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_LOGS)) {
          db.createObjectStore(STORE_LOGS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        useMemoryFallback = true;
        resolve(null);
      };

      request.onblocked = () => {
        useMemoryFallback = true;
        resolve(null);
      };
    } catch {
      useMemoryFallback = true;
      resolve(null);
    }
  });

  return dbPromise;
}

function runRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export function createId(): string {
  try {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to manual UUID v4 fallback
  }

  const bytes = new Uint8Array(16);
  try {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
  } catch {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

// ---------------------------------------------------------------------------
// Words store
// ---------------------------------------------------------------------------

export async function getAllWords(): Promise<VocabWord[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryWords.values()).map((w) => ({ ...w, tags: [...w.tags] }));
  }

  try {
    const tx = db.transaction(STORE_WORDS, 'readonly');
    const store = tx.objectStore(STORE_WORDS);
    const items = (await runRequest(store.getAll())) as VocabWord[];
    return items.map((w) => ({
      ...w,
      tags: Array.isArray(w.tags) ? [...w.tags] : [],
    }));
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
    return Array.from(memoryWords.values()).map((w) => ({ ...w, tags: [...w.tags] }));
  }
}

export async function putWord(word: VocabWord): Promise<void> {
  const copy: VocabWord = { ...word, tags: [...word.tags] };
  memoryWords.set(copy.id, copy);

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_WORDS, 'readwrite');
    tx.objectStore(STORE_WORDS).put(copy);
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

export async function putWords(words: VocabWord[]): Promise<void> {
  if (words.length === 0) return;

  const copies = words.map((w) => ({ ...w, tags: [...w.tags] }));
  for (const copy of copies) {
    memoryWords.set(copy.id, copy);
  }

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_WORDS, 'readwrite');
    const store = tx.objectStore(STORE_WORDS);
    for (const copy of copies) {
      store.put(copy);
    }
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

export async function clearWords(): Promise<void> {
  memoryWords.clear();

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_WORDS, 'readwrite');
    tx.objectStore(STORE_WORDS).clear();
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

// ---------------------------------------------------------------------------
// Review logs store
// ---------------------------------------------------------------------------

export async function getAllLogs(): Promise<ReviewLog[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(memoryLogs.values()).map((l) => ({ ...l }));
  }

  try {
    const tx = db.transaction(STORE_LOGS, 'readonly');
    const store = tx.objectStore(STORE_LOGS);
    const items = (await runRequest(store.getAll())) as ReviewLog[];
    return items.map((l) => ({ ...l }));
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
    return Array.from(memoryLogs.values()).map((l) => ({ ...l }));
  }
}

export async function putLog(log: ReviewLog): Promise<void> {
  const copy: ReviewLog = { ...log };
  memoryLogs.set(copy.id, copy);

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_LOGS, 'readwrite');
    tx.objectStore(STORE_LOGS).put(copy);
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

export async function putLogs(logs: ReviewLog[]): Promise<void> {
  if (logs.length === 0) return;

  const copies = logs.map((l) => ({ ...l }));
  for (const copy of copies) {
    memoryLogs.set(copy.id, copy);
  }

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_LOGS, 'readwrite');
    const store = tx.objectStore(STORE_LOGS);
    for (const copy of copies) {
      store.put(copy);
    }
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

export async function clearLogs(): Promise<void> {
  memoryLogs.clear();

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_LOGS, 'readwrite');
    tx.objectStore(STORE_LOGS).clear();
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

// ---------------------------------------------------------------------------
// Meta store
// ---------------------------------------------------------------------------

interface MetaRecord<T> {
  key: string;
  value: T;
}

export async function getMeta<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) {
    return memoryMeta.has(key) ? (memoryMeta.get(key) as T) : null;
  }

  try {
    const tx = db.transaction(STORE_META, 'readonly');
    const record = (await runRequest(tx.objectStore(STORE_META).get(key))) as MetaRecord<T> | undefined;
    return record ? record.value : null;
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
    return memoryMeta.has(key) ? (memoryMeta.get(key) as T) : null;
  }
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  memoryMeta.set(key, value);

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value } satisfies MetaRecord<T>);
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

export async function clearAllStores(): Promise<void> {
  memoryWords.clear();
  memoryLogs.clear();
  memoryMeta.clear();

  const db = await openDatabase();
  if (!db) return;

  try {
    const tx = db.transaction([STORE_WORDS, STORE_LOGS, STORE_META], 'readwrite');
    tx.objectStore(STORE_WORDS).clear();
    tx.objectStore(STORE_LOGS).clear();
    tx.objectStore(STORE_META).clear();
    await waitForTransaction(tx);
  } catch (error) {
    useMemoryFallback = true;
    reportStorageProblem(error);
  }
}

// ---------------------------------------------------------------------------
// localStorage helpers (settings & sync config)
// ---------------------------------------------------------------------------

function readLocalStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalStorage(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch (error) {
    // Full storage or private mode
    if (value !== null) reportStorageProblem(error);
  }
}

function getEnvSupabaseConfig(): SyncConfig | null {
  try {
    const rawUrl = import.meta.env?.VITE_SUPABASE_URL;
    const rawKey = import.meta.env?.VITE_SUPABASE_ANON_KEY;
    const supabaseUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    const supabaseAnonKey = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (supabaseUrl && supabaseAnonKey) {
      return { supabaseUrl, supabaseAnonKey };
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SETTINGS };
  }

  const input = raw as Partial<Record<keyof AppSettings, unknown>>;

  const theme =
    input.theme === 'light' || input.theme === 'dark' || input.theme === 'system'
      ? input.theme
      : DEFAULT_SETTINGS.theme;

  const ttsAccent =
    input.ttsAccent === 'en-US' || input.ttsAccent === 'en-GB'
      ? input.ttsAccent
      : DEFAULT_SETTINGS.ttsAccent;

  const ttsRate =
    typeof input.ttsRate === 'number' && Number.isFinite(input.ttsRate)
      ? Math.min(2, Math.max(0.5, input.ttsRate))
      : DEFAULT_SETTINGS.ttsRate;

  const decayHalfLifeDays =
    typeof input.decayHalfLifeDays === 'number' && Number.isFinite(input.decayHalfLifeDays)
      ? Math.min(60, Math.max(1, Math.round(input.decayHalfLifeDays)))
      : DEFAULT_SETTINGS.decayHalfLifeDays;

  const dailyGoalWords =
    typeof input.dailyGoalWords === 'number' && Number.isFinite(input.dailyGoalWords)
      ? Math.min(100, Math.max(3, Math.round(input.dailyGoalWords)))
      : (DEFAULT_SETTINGS.dailyGoalWords ?? 10);

  const reminderTimeRaw = typeof input.reminderTime === 'string' ? input.reminderTime.trim() : '';
  const reminderTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTimeRaw)
    ? reminderTimeRaw
    : (DEFAULT_SETTINGS.reminderTime ?? '20:00');

  const savedTimes = cleanReminderTimes(Array.isArray(input.reminderTimes) ? input.reminderTimes : []);
  const reminderTimes =
    savedTimes.length > 0
      ? savedTimes
      : cleanReminderTimes([...DEFAULT_REMINDER_TIMES.slice(0, 2), reminderTime]);

  const streakFreezeCredits =
    typeof input.streakFreezeCredits === 'number' && Number.isFinite(input.streakFreezeCredits)
      ? Math.min(10, Math.max(0, Math.round(input.streakFreezeCredits)))
      : (DEFAULT_SETTINGS.streakFreezeCredits ?? 2);

  const streakFreezeDates = Array.isArray(input.streakFreezeDates)
    ? Array.from(
        new Set(
          input.streakFreezeDates
            .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
            .map((d) => d.trim()),
        ),
      )
        .sort()
        .slice(-60)
    : [];

  const customFolders = Array.isArray(input.customFolders)
    ? Array.from(
        new Set(
          input.customFolders
            .filter((f): f is string => typeof f === 'string')
            .map((f) => f.trim())
            .filter(Boolean),
        ),
      ).slice(0, 30)
    : [];

  const hideSensitiveWords = input.hideSensitiveWords === true;

  const ttsVoiceName = typeof input.ttsVoiceName === 'string' ? input.ttsVoiceName.trim() : '';

  return {
    theme,
    fuzzyTolerance:
      typeof input.fuzzyTolerance === 'boolean'
        ? input.fuzzyTolerance
        : DEFAULT_SETTINGS.fuzzyTolerance,
    ttsAutoPlay:
      typeof input.ttsAutoPlay === 'boolean'
        ? input.ttsAutoPlay
        : DEFAULT_SETTINGS.ttsAutoPlay,
    ttsRate,
    ttsAccent,
    decayHalfLifeDays,
    stickyRetryEnabled:
      typeof input.stickyRetryEnabled === 'boolean'
        ? input.stickyRetryEnabled
        : DEFAULT_SETTINGS.stickyRetryEnabled,
    soundEffects:
      typeof input.soundEffects === 'boolean'
        ? input.soundEffects
        : DEFAULT_SETTINGS.soundEffects,
    dailyGoalWords,
    reminderEnabled:
      typeof input.reminderEnabled === 'boolean'
        ? input.reminderEnabled
        : Boolean(DEFAULT_SETTINGS.reminderEnabled),
    reminderTime,
    reminderTimes,
    streakFreezeCredits,
    streakFreezeDates,
    customFolders,
    hideSensitiveWords,
    ttsVoiceName,
    profileName: cleanProfileName(input.profileName),
    profilePhoto: cleanProfilePhoto(input.profilePhoto),
  };
}

export function loadSettings(): AppSettings {
  const raw = readLocalStorage(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };

  try {
    const parsed: unknown = JSON.parse(raw);
    const settings = sanitizeSettings(parsed);
    // Reminders during the day start switched on, also for settings saved before they existed
    const isOlder = !parsed || typeof parsed !== 'object' || !('reminderTimes' in parsed);
    return isOlder ? { ...settings, reminderEnabled: true } : settings;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  writeLocalStorage(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
}

export function loadSettingsUpdatedAt(): string | null {
  const raw = readLocalStorage(SETTINGS_UPDATED_AT_KEY);
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed && !Number.isNaN(Date.parse(trimmed)) ? trimmed : null;
}

export function saveSettingsUpdatedAt(iso: string | null): void {
  writeLocalStorage(SETTINGS_UPDATED_AT_KEY, iso ? iso.trim() : null);
}

export function loadSyncConfig(): SyncConfig | null {
  const raw = readLocalStorage(SYNC_CONFIG_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SyncConfig> | null;
      const supabaseUrl = typeof parsed?.supabaseUrl === 'string' ? parsed.supabaseUrl.trim() : '';
      const supabaseAnonKey =
        typeof parsed?.supabaseAnonKey === 'string' ? parsed.supabaseAnonKey.trim() : '';
      if (supabaseUrl && supabaseAnonKey) {
        return { supabaseUrl, supabaseAnonKey };
      }
    } catch {
      // Fall through to env fallback
    }
  }

  return getEnvSupabaseConfig();
}

export function saveSyncConfigStorage(config: SyncConfig | null): void {
  if (!config) {
    writeLocalStorage(SYNC_CONFIG_KEY, null);
    return;
  }

  const supabaseUrl = config.supabaseUrl.trim();
  const supabaseAnonKey = config.supabaseAnonKey.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    writeLocalStorage(SYNC_CONFIG_KEY, null);
    return;
  }

  writeLocalStorage(SYNC_CONFIG_KEY, JSON.stringify({ supabaseUrl, supabaseAnonKey }));
}

export function loadLastSyncedAt(): string | null {
  const raw = readLocalStorage(LAST_SYNCED_AT_KEY);
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed && !Number.isNaN(Date.parse(trimmed)) ? trimmed : null;
}

export function saveLastSyncedAt(iso: string | null): void {
  writeLocalStorage(LAST_SYNCED_AT_KEY, iso ? iso.trim() : null);
}
