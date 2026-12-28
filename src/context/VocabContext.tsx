import {
  keepGrammarChangedDuringSync,
  keepLogsAddedDuringSync,
  keepWordsChangedDuringSync,
} from '../lib/syncMerge';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SETTINGS,
  type LoadSeedDeckOptions,
  type RecordReviewOutcome,
  type RecordReviewParams,
  type SeedWordInput,
  type ServerHealthResult,
  type SrsBaseSnapshot,
  type VocabContextValue,
} from '../types/contracts';
import {
  MASTERY_TARGET_COUNT,
  evaluateMasteryProgression,
} from '../lib/mastery';
import { DEFAULT_EASE_FACTOR, computeNextSrs } from '../lib/srs';
import { NO_PHOTO } from '../lib/wordVisuals';
import type {
  AppSettings,
  ReviewLog,
  ServerConfig,
  SrsRating,
  SyncConfig,
  SyncStatus,
  VocabWord,
  WordLevel,
  WordStatus,
} from '../types/vocab';
import type { GrammarProgress, RecordGrammarPracticeParams } from '../types/grammar';
import { CEFR_PACK_WORDS, SEED_WORDS } from '../lib/seedData';
import {
  CEFR_PACK_UPDATED_AT,
  getCefrPackWordId,
  selectMissingPackWords,
} from '../lib/catalogPack';
import { isToLearn } from '../lib/wordState';
import {
  applyCatalogRenames,
  getCatalogCorrections,
  isMisspelledCatalogCard,
} from '../lib/catalogUpdates';
import { isSensitiveWord } from '../lib/sensitiveWords';
import { isTemplateExample } from '../lib/templateExamples';
import { shuffleArray } from '../lib/sessionEngine';
import { computeLearningRoadmap, toLocalDateKey } from '../lib/roadmap';
import { getLevelOrder } from '../lib/levels';
import { deduplicateWords } from '../lib/deduplicate';
import { syncReminderSchedule } from '../lib/reminders';
import { findExactExistingWord } from '../lib/wordSearch';
import {
  computeNextGrammarProgress,
  createDefaultGrammarProgress,
} from '../lib/grammarEngine';
import {
  clearAllStores,
  createId,
  getAllLogs,
  getAllWords,
  getMeta,
  loadLastSyncedAt,
  loadSettings,
  loadSettingsUpdatedAt,
  loadSyncConfig,
  putLog,
  putLogs,
  putWord,
  putWords,
  saveLastSyncedAt,
  saveSettings,
  saveSettingsUpdatedAt,
  saveSyncConfigStorage,
  setMeta,
} from '../lib/storage';
import {
  getEffectiveSyncConfig,
  getSupabaseClient,
  resetSupabaseClient,
} from '../lib/supabase';
import {
  buildBackupJson,
  mergeSyncedSettings,
  parseBackupJson,
  parseTimestamp,
  syncWithSupabase,
} from '../lib/sync';
import {
  checkServerHealth,
  isNativeCapacitor,
  loadServerConfig,
  normalizeServerUrl,
  postServerDeduplicate,
  rememberServerCopy,
  resetSelfHostedServer,
  saveServerConfigStorage,
  ServerSyncUnavailableError,
  syncWithSelfHostedServer,
} from '../lib/serverSync';

const VocabContext = createContext<VocabContextValue | null>(null);

const AUTO_SYNC_DEBOUNCE_MS = 600;
const SEED_DISMISSED_KEY = 'murekkep_seed_dismissed';
const QUIZLET_PACK_KEY = 'murekkep_catalog_pack_v2';
// Raise the version when words join the pack, so devices that took an older pack get them too.
const CEFR_PACK_KEY = 'murekkep_cefr_pack_v4';
const GRAMMAR_PROGRESS_META_KEY = 'grammar_progress_v1';
const THEME_COLOR_LIGHT = '#F7F3EB';
const THEME_COLOR_DARK = '#161412';

function isSeedDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SEED_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function setSeedDismissed(dismissed: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (dismissed) {
      localStorage.setItem(SEED_DISMISSED_KEY, '1');
    } else {
      localStorage.removeItem(SEED_DISMISSED_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function isCefrPackImported(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(CEFR_PACK_KEY) === '1';
  } catch {
    return false;
  }
}

function setCefrPackImported(done: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (done) {
      localStorage.setItem(CEFR_PACK_KEY, '1');
    } else {
      localStorage.removeItem(CEFR_PACK_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function buildSeedLookup(source: readonly SeedWordInput[]): Map<string, SeedWordInput> {
  const map = new Map<string, SeedWordInput>();
  for (const item of source) {
    const key = normalizeWordKey(item.english);
    if (key && !map.has(key)) {
      map.set(key, item);
    }
  }
  return map;
}

function isQuizletPackImported(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(QUIZLET_PACK_KEY) === '1';
  } catch {
    return false;
  }
}

function setQuizletPackImported(done: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (done) {
      localStorage.setItem(QUIZLET_PACK_KEY, '1');
    } else {
      localStorage.removeItem(QUIZLET_PACK_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const AUTO_SEEDED_IMAGE_REGEX =
  /^https:\/\/(thumb|upload)\.wikimedia\.org\/|^https:\/\/api\.openverse\.org\/|utm_source=(en|tr)\.wikipedia\.org/i;
const BAD_IMAGE_EXT_REGEX = /\.(svg|svg\.png|tif|tiff|pdf|djvu|gif)(\?|#|$)/i;

export function shouldUpgradeSeedImage(
  existingUrl: string | undefined,
  seedUrl: string | undefined,
): boolean {
  const next = seedUrl?.trim() ?? '';
  if (!next) return false;

  const current = existingUrl?.trim() ?? '';
  if (!current || current === NO_PHOTO) return current !== next;
  if (current === next) return false;

  // Never overwrite custom user uploads (data: / blob:)
  if (/^(data|blob):/i.test(current)) return false;

  // Always upgrade superseded local SVG sketches
  if (current.startsWith('/word-images/') && current.toLowerCase().endsWith('.svg')) {
    return true;
  }

  // Upgrade any other repo-owned /word-images/ path if seed changed
  if (current.startsWith('/word-images/') && next.startsWith('/word-images/')) {
    return true;
  }

  // Upgrade bad external extensions (.svg, .svg.png, .tif, .pdf, .djvu, .gif) or auto-seeded URLs
  if (BAD_IMAGE_EXT_REGEX.test(current) || AUTO_SEEDED_IMAGE_REGEX.test(current)) {
    return true;
  }

  return false;
}

/**
 * Brings a card's catalog content (image, example, level...) up to date.
 * Keeps updatedAt: sync is last-write-wins on it, so a device that was closed for a while
 * must not look newer than progress made on another device.
 */
export function enrichWithSeedMeta(
  storedWord: VocabWord,
  seed: SeedWordInput,
): VocabWord | null {
  const corrections = getCatalogCorrections(storedWord, seed);
  const word = corrections ? { ...storedWord, ...corrections } : storedWord;
  const seedImage = seed.imageUrl?.trim() || undefined;
  const needsLevel = !word.level && Boolean(seed.level);
  const needsWordType = !word.wordType && Boolean(seed.wordType);
  const needsImage = shouldUpgradeSeedImage(word.imageUrl, seedImage);
  const needsMotif = !word.visualMotif && Boolean(seed.visualMotif);
  const needsPhonetic =
    (!word.phonetic || word.phonetic.includes('//')) && Boolean(seed.phonetic);
  // Old filler sentences are replaced together with their translation
  const replacesTemplate =
    Boolean(seed.exampleSentence?.trim()) &&
    !isTemplateExample(seed.english, seed.exampleSentence) &&
    isTemplateExample(word.english, word.exampleSentence);
  const storedSentence = replacesTemplate ? undefined : word.exampleSentence;
  const storedTranslation = replacesTemplate ? undefined : word.exampleTranslation;
  const needsExample = !storedSentence && Boolean(seed.exampleSentence);
  const needsExampleTr = !storedTranslation && Boolean(seed.exampleTranslation);
  const needsMnemonic = !word.mnemonic && Boolean(seed.mnemonic);
  if (
    !needsLevel &&
    !needsWordType &&
    !needsImage &&
    !needsMotif &&
    !needsPhonetic &&
    !needsExample &&
    !needsExampleTr &&
    !needsMnemonic
  ) {
    return corrections ? word : null;
  }

  return {
    ...word,
    level: word.level ?? seed.level,
    wordType: word.wordType ?? seed.wordType,
    imageUrl: needsImage ? seedImage : word.imageUrl,
    visualMotif: word.visualMotif ?? seed.visualMotif,
    phonetic: needsPhonetic
      ? seed.phonetic?.trim() || undefined
      : word.phonetic,
    exampleSentence: storedSentence ?? (seed.exampleSentence?.trim() || undefined),
    exampleTranslation:
      storedTranslation ?? (seed.exampleTranslation?.trim() || undefined),
    mnemonic: word.mnemonic ?? (seed.mnemonic?.trim() || undefined),
  };
}

const CATALOG_CONTENT_FIELDS = [
  'english',
  'turkish',
  'level',
  'wordType',
  'imageUrl',
  'visualMotif',
  'phonetic',
  'exampleSentence',
  'exampleTranslation',
  'mnemonic',
] as const;

/**
 * Catalog updates are not pushed on their own, so the server may still return a card's old
 * content. Updates those cards; cards that match what this device already had stay as they are.
 */
export function refreshSyncedCatalogContent(
  syncedWords: VocabWord[],
  deviceWords: readonly VocabWord[],
): VocabWord[] {
  const seedMap = buildSeedLookup(SEED_WORDS);
  const deviceById = new Map(deviceWords.map((word) => [word.id, word]));
  return applyCatalogRenames(syncedWords, new Date().toISOString()).map((word) => {
    if (word.deletedAt) return word;
    const onDevice = deviceById.get(word.id);
    if (onDevice && CATALOG_CONTENT_FIELDS.every((field) => onDevice[field] === word[field])) {
      return word;
    }
    const seed = seedMap.get(normalizeWordKey(word.english));
    return (seed && enrichWithSeedMeta(word, seed)) || word;
  });
}

function sortWordsNewestFirst(list: VocabWord[]): VocabWord[] {
  return [...list].sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
  );
}

function sortLogsNewestFirst(list: ReviewLog[]): ReviewLog[] {
  return [...list].sort(
    (a, b) => parseTimestamp(b.reviewedAt) - parseTimestamp(a.reviewedAt),
  );
}

function normalizeWordKey(english: string): string {
  return english.trim().toLowerCase().replace(/\s+/g, ' ');
}

function countPendingChanges(
  words: VocabWord[],
  logs: ReviewLog[],
  lastSyncedAt: string | null,
  hasUser: boolean,
): number {
  if (!hasUser) return 0;
  const lastMs = parseTimestamp(lastSyncedAt);
  if (!lastSyncedAt || lastMs === 0) {
    return words.length + logs.length;
  }

  let pending = 0;
  for (const w of words) {
    if (parseTimestamp(w.updatedAt) > lastMs) pending += 1;
  }
  for (const l of logs) {
    if (parseTimestamp(l.reviewedAt) > lastMs) pending += 1;
  }
  return pending;
}

function createCefrPackWord(input: SeedWordInput, createdIso: string): VocabWord {
  return {
    ...createVocabWordFromInput(input, createdIso, 'learning'),
    id: getCefrPackWordId(input.english),
    updatedAt: CEFR_PACK_UPDATED_AT,
  };
}

function createVocabWordFromInput(
  input: SeedWordInput,
  now: string,
  status: WordStatus = 'new',
): VocabWord {
  const tags = Array.isArray(input.tags)
    ? input.tags.map((t) => t.trim()).filter(Boolean)
    : [];

  return {
    id: createId(),
    english: input.english.trim(),
    turkish: input.turkish.trim(),
    phonetic: input.phonetic?.trim() || undefined,
    exampleSentence: input.exampleSentence?.trim() || undefined,
    exampleTranslation: input.exampleTranslation?.trim() || undefined,
    mnemonic: input.mnemonic?.trim() || undefined,
    level: input.level,
    wordType: input.wordType,
    imageUrl: input.imageUrl?.trim() || undefined,
    visualMotif: input.visualMotif?.trim() || undefined,
    tags,
    status,
    strength: 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    inNotebook: Boolean(input.inNotebook),
    notebookAddedAt: input.inNotebook ? (input.notebookAddedAt ?? now) : null,
    learnListAt: null,
    listsUpdatedAt: input.inNotebook ? now : null,
    progressUpdatedAt: null,
    masteryCount:
      status === 'known'
        ? MASTERY_TARGET_COUNT
        : Math.max(0, input.masteryCount ?? 0),
    lastMasteryAt: input.lastMasteryAt ?? null,
    srsIntervalDays: input.srsIntervalDays ?? 0,
    srsEaseFactor: input.srsEaseFactor ?? DEFAULT_EASE_FACTOR,
    srsRepetitions: input.srsRepetitions ?? 0,
  };
}

function getIsOnline(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  } catch {
    return true;
  }
}

interface SyncSnapshot {
  words: VocabWord[];
  logs: ReviewLog[];
  grammar: Record<string, GrammarProgress>;
  generation: number;
}

interface SyncResult {
  mergedWords: VocabWord[];
  mergedLogs: ReviewLog[];
  mergedGrammarProgress?: Record<string, GrammarProgress>;
  mergedSettings?: AppSettings;
  mergedSettingsUpdatedAt?: string | null;
  syncedAt: string;
}

export function VocabProvider({ children }: { children: ReactNode }) {
  const [allWords, setAllWords] = useState<VocabWord[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [grammarProgress, setGrammarProgress] = useState<Record<string, GrammarProgress>>({});
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [settingsUpdatedAt, setSettingsUpdatedAt] = useState<string | null>(() =>
    loadSettingsUpdatedAt(),
  );
  const [serverConfig, setServerConfig] = useState<ServerConfig>(() => loadServerConfig());
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(() => loadSyncConfig());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [isLoading, setIsLoading] = useState(true);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => getIsOnline());
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncStatus['state']>(() =>
    getIsOnline() ? 'local_only' : 'offline',
  );
  const [syncMode, setSyncMode] = useState<SyncStatus['mode']>('local');
  const [syncError, setSyncError] = useState<string | undefined>(undefined);

  // Refs for latest state inside async callbacks / debounced sync
  const allWordsRef = useRef<VocabWord[]>(allWords);
  const reviewLogsRef = useRef<ReviewLog[]>(reviewLogs);
  const grammarProgressRef = useRef<Record<string, GrammarProgress>>(grammarProgress);
  const settingsRef = useRef<AppSettings>(settings);
  const settingsUpdatedAtRef = useRef<string | null>(settingsUpdatedAt);
  const serverConfigRef = useRef<ServerConfig>(serverConfig);
  const syncConfigRef = useRef<SyncConfig | null>(syncConfig);
  const lastSyncedAtRef = useRef<string | null>(lastSyncedAt);
  const userIdRef = useRef<string | null>(userId);
  const isOnlineRef = useRef<boolean>(isOnline);
  const isSyncingRef = useRef<boolean>(false);
  /** Set when a sync is asked for while another one is running. */
  const syncAgainRef = useRef<boolean>(false);
  const scheduleAutoSyncRef = useRef<() => void>(() => undefined);
  /** Goes up when all data is erased, so a sync that was running cannot bring it back. */
  const dataGenerationRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  allWordsRef.current = allWords;
  reviewLogsRef.current = reviewLogs;
  grammarProgressRef.current = grammarProgress;
  settingsRef.current = settings;
  settingsUpdatedAtRef.current = settingsUpdatedAt;
  serverConfigRef.current = serverConfig;
  syncConfigRef.current = syncConfig;
  lastSyncedAtRef.current = lastSyncedAt;
  userIdRef.current = userId;
  isOnlineRef.current = isOnline;

  // Initial IndexedDB hydration
  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const [storedWords, storedLogs, storedGrammar] = await Promise.all([
          getAllWords(),
          getAllLogs(),
          getMeta<Record<string, GrammarProgress>>(GRAMMAR_PROGRESS_META_KEY),
        ]);

        if (!active) return;

        let initialWords = storedWords;
        let initialLogs = storedLogs;
        let initialGrammar = storedGrammar;

        if (storedWords.length === 0 && !isSeedDismissed()) {
          let fetchedFromServer = false;
          const srv = serverConfigRef.current;
          const base = normalizeServerUrl(srv.serverUrl);
          if (srv.enabled && base && getIsOnline()) {
            try {
              const controller = new AbortController();
              const timer = window.setTimeout(() => controller.abort(), 4000);
              const headers: Record<string, string> = {};
              const key = (srv.apiKey ?? '').trim();
              if (key) headers['X-Api-Key'] = key;
              const res = await fetch(`${base}/api/sync`, {
                method: 'GET',
                headers,
                signal: controller.signal,
              });
              window.clearTimeout(timer);
              if (res.ok) {
                const payload = (await res.json()) as {
                  words?: VocabWord[];
                  reviewLogs?: ReviewLog[];
                  grammarProgress?: Record<string, GrammarProgress>;
                };
                const serverWords = refreshSyncedCatalogContent(
                  Array.isArray(payload.words) ? payload.words : [],
                  [],
                );
                const activeCount = serverWords.filter((w) => !w.deletedAt).length;
                if (activeCount > 0) {
                  await putWords(serverWords);
                  if (Array.isArray(payload.reviewLogs) && payload.reviewLogs.length > 0) {
                    await putLogs(payload.reviewLogs);
                    initialLogs = payload.reviewLogs;
                  }
                  if (payload.grammarProgress && typeof payload.grammarProgress === 'object') {
                    await setMeta(GRAMMAR_PROGRESS_META_KEY, payload.grammarProgress);
                    initialGrammar = payload.grammarProgress;
                  }
                  if (!active) return;
                  setQuizletPackImported(true);
                  initialWords = serverWords;
                  fetchedFromServer = true;
                }
              }
            } catch {
              // Fall back to local seed if server is unavailable
            }
          }

          if (!fetchedFromServer) {
            const baseMs = Date.now();
            const orderedSeeds = SEED_WORDS;
            const cefrWords = new Set(CEFR_PACK_WORDS);
            const autoSeeded = orderedSeeds.map((input, idx) => {
              const createdIso = new Date(baseMs - (orderedSeeds.length - idx)).toISOString();
              return cefrWords.has(input)
                ? createCefrPackWord(input, createdIso)
                : createVocabWordFromInput(input, createdIso, 'learning');
            });
            await putWords(autoSeeded);
            if (!active) return;
            setQuizletPackImported(true);
            setCefrPackImported(true);
            initialWords = autoSeeded;
          }
        } else if (storedWords.length > 0) {
          const seedMap = buildSeedLookup(SEED_WORDS);
          const toEnrich: VocabWord[] = [];
          const existingKeys = new Set<string>();
          const renamedWords = applyCatalogRenames(storedWords, new Date().toISOString());
          const nextWords = renamedWords.map((word, index) => {
            const renamed = word !== storedWords[index];
            if (word.deletedAt) {
              if (renamed) toEnrich.push(word);
              return word;
            }
            const key = normalizeWordKey(word.english);
            if (key) existingKeys.add(key);
            const seed = seedMap.get(key);
            const enriched = (seed && enrichWithSeedMeta(word, seed)) || (renamed ? word : null);
            if (!enriched) return word;
            toEnrich.push(enriched);
            return enriched;
          });

          const toAddMissing: VocabWord[] = [];
          if (!isSeedDismissed() && !isQuizletPackImported()) {
            const baseMs = Date.now();
            const cefrWords = new Set(CEFR_PACK_WORDS);
            const missing = SEED_WORDS.filter((item) => {
              if (cefrWords.has(item)) return false;
              const key = normalizeWordKey(item.english);
              return Boolean(key) && !existingKeys.has(key);
            });
            missing.forEach((input, idx) => {
              toAddMissing.push(
                createVocabWordFromInput(
                  input,
                  new Date(baseMs - (missing.length - idx)).toISOString(),
                  'learning',
                ),
              );
            });
            setQuizletPackImported(true);
          }

          const addCefrPack = !isSeedDismissed() && !isCefrPackImported();
          if (addCefrPack) {
            const baseMs = Date.now();
            // A removed half-word card ("single" for "single-handedly") is not the pack's own word
            const ownWords = renamedWords.filter((word) => !isMisspelledCatalogCard(word));
            selectMissingPackWords(ownWords, CEFR_PACK_WORDS).forEach((input, idx) => {
              toAddMissing.push(
                createCefrPackWord(input, new Date(baseMs + idx).toISOString()),
              );
            });
          }

          const toPersist = [...toEnrich, ...toAddMissing];
          if (toPersist.length > 0) {
            await putWords(toPersist);
            if (!active) return;
            initialWords = [...toAddMissing, ...nextWords];
          }
          if (addCefrPack) setCefrPackImported(true);
        }

        setAllWords(sortWordsNewestFirst(initialWords));
        setReviewLogs(sortLogsNewestFirst(initialLogs));
        if (initialGrammar && typeof initialGrammar === 'object' && !Array.isArray(initialGrammar)) {
          setGrammarProgress(initialGrammar);
        }
      } finally {
        if (active) {
          setIsLoading(false);
          setHasHydrated(true);
        }
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  // Online / offline listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => {
        if (prev !== 'offline') return prev;
        return userIdRef.current && getEffectiveSyncConfig(syncConfigRef.current)
          ? 'idle'
          : 'local_only';
      });
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSyncState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Reactive theme & PWA theme-color meta tag
  useEffect(() => {
    const applyTheme = () => {
      let resolved: 'light' | 'dark' = 'light';
      if (settings.theme === 'dark') {
        resolved = 'dark';
      } else if (settings.theme === 'system') {
        try {
          resolved = window.matchMedia?.('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light';
        } catch {
          resolved = 'light';
        }
      }

      document.documentElement.dataset.theme = resolved;

      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute(
          'content',
          resolved === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT,
        );
      }
    };

    applyTheme();

    if (settings.theme !== 'system' || typeof window.matchMedia !== 'function') {
      return;
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme();

    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }

    media.addListener(onChange);
    return () => media.removeListener(onChange);
  }, [settings.theme]);

  // Keep daily reminder schedule synced with user preferences
  useEffect(() => {
    if (!hasHydrated) return;
    void syncReminderSchedule(
      Boolean(settings.reminderEnabled),
      settings.reminderTime ?? '20:00',
      settings.dailyGoalWords ?? 10,
    );
  }, [hasHydrated, settings.reminderEnabled, settings.reminderTime, settings.dailyGoalWords]);

  // Supabase auth session listener
  useEffect(() => {
    const client = getSupabaseClient(syncConfig);
    if (!client) {
      setUserId(null);
      setUserEmail(null);
      setSyncError(undefined);
      setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
      return;
    }

    let active = true;

    client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setUserId(null);
          setUserEmail(null);
          setSyncState(isOnlineRef.current ? 'error' : 'offline');
          setSyncError(error.message);
          return;
        }
        const sessionUser = data.session?.user ?? null;
        setUserId(sessionUser?.id ?? null);
        setUserEmail(sessionUser?.email ?? null);
        setSyncError(undefined);
        setSyncState(
          !isOnlineRef.current
            ? 'offline'
            : sessionUser
              ? 'idle'
              : 'local_only',
        );
      })
      .catch(() => {
        if (!active) return;
        setUserId(null);
        setUserEmail(null);
        setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
      });

    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const sessionUser = session?.user ?? null;
      setUserId(sessionUser?.id ?? null);
      setUserEmail(sessionUser?.email ?? null);
      setSyncError(undefined);
      setSyncState(
        !isOnlineRef.current
          ? 'offline'
          : sessionUser
            ? 'idle'
            : 'local_only',
      );
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [syncConfig]);

  const applySyncResult = useCallback(async (result: SyncResult, sent: SyncSnapshot) => {
    const syncedWords = refreshSyncedCatalogContent(result.mergedWords, allWordsRef.current);
    const wordsToStore = keepWordsChangedDuringSync(syncedWords, sent.words, allWordsRef.current);
    const storedById = new Map(wordsToStore.map((word) => [word.id, word]));

    setAllWords((current) => keepWordsChangedDuringSync(syncedWords, sent.words, current));
    setReviewLogs((current) =>
      sortLogsNewestFirst(keepLogsAddedDuringSync(result.mergedLogs, sent.logs, current)),
    );

    let grammarToStore: Record<string, GrammarProgress> | null = null;
    if (result.mergedGrammarProgress) {
      grammarToStore = keepGrammarChangedDuringSync(
        result.mergedGrammarProgress,
        sent.grammar,
        grammarProgressRef.current,
      );
      grammarProgressRef.current = grammarToStore;
      setGrammarProgress(grammarToStore);
    }
    if (result.mergedSettings) {
      const mergedSet = mergeSyncedSettings(
        settingsRef.current,
        settingsUpdatedAtRef.current,
        result.mergedSettings,
        result.mergedSettingsUpdatedAt ?? null,
      );
      if (mergedSet.pulled) {
        saveSettings(mergedSet.settings);
        saveSettingsUpdatedAt(mergedSet.updatedAt);
        settingsRef.current = mergedSet.settings;
        settingsUpdatedAtRef.current = mergedSet.updatedAt;
        setSettings(mergedSet.settings);
        setSettingsUpdatedAt(mergedSet.updatedAt);
      }
    }
    setLastSyncedAt(result.syncedAt);
    saveLastSyncedAt(result.syncedAt);

    await Promise.all([
      putWords(wordsToStore),
      putLogs(result.mergedLogs),
      grammarToStore ? setMeta(GRAMMAR_PROGRESS_META_KEY, grammarToStore) : Promise.resolve(),
    ]);

    // A change saved just before the write above would have been overwritten in storage
    if (sent.generation !== dataGenerationRef.current) return;
    const changedMeanwhile = allWordsRef.current.filter((word) => {
      const stored = storedById.get(word.id);
      return stored !== word && parseTimestamp(word.updatedAt) >= parseTimestamp(stored?.updatedAt);
    });
    if (changedMeanwhile.length > 0) await putWords(changedMeanwhile);
    if (grammarToStore && grammarProgressRef.current !== grammarToStore) {
      await setMeta(GRAMMAR_PROGRESS_META_KEY, grammarProgressRef.current);
    }
  }, []);

  const triggerSync = useCallback(async () => {
    if (isSyncingRef.current) {
      syncAgainRef.current = true;
      return;
    }

    const sent: SyncSnapshot = {
      words: allWordsRef.current,
      logs: reviewLogsRef.current,
      grammar: grammarProgressRef.current,
      generation: dataGenerationRef.current,
    };
    const finishSync = () => {
      isSyncingRef.current = false;
      if (!syncAgainRef.current) return;
      syncAgainRef.current = false;
      scheduleAutoSyncRef.current();
    };

    const srv = serverConfigRef.current;
    const useSelfHosted = srv.enabled && Boolean(normalizeServerUrl(srv.serverUrl));

    if (useSelfHosted) {
      if (!isOnlineRef.current) {
        setSyncMode('server');
        setSyncState('offline');
        return;
      }

      isSyncingRef.current = true;
      setSyncMode('server');
      setSyncState('syncing');
      setSyncError(undefined);

      try {
        const result = await syncWithSelfHostedServer({
          config: srv,
          localWords: sent.words,
          localLogs: sent.logs,
          localGrammarProgress: sent.grammar,
          localSettings: settingsRef.current,
          localSettingsUpdatedAt: settingsUpdatedAtRef.current,
        });

        if (sent.generation === dataGenerationRef.current) {
          await applySyncResult(result, sent);
          void rememberServerCopy();
        }
        setSyncState('idle');
      } catch (err) {
        if (err instanceof ServerSyncUnavailableError && !isNativeCapacitor()) {
          // Running on a static host/dev server without /api/sync
          setSyncMode('local');
          setSyncError(undefined);
          setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
        } else {
          const message =
            err instanceof Error
              ? err.message
              : 'Sunucuya ulaşılamadı — ev ağı veya sunucu adresini kontrol et.';
          setSyncError(message);
          setSyncState(isOnlineRef.current ? 'error' : 'offline');
        }
      } finally {
        finishSync();
      }
      return;
    }

    const client = getSupabaseClient(syncConfigRef.current);
    const activeUserId = userIdRef.current;

    if (!client || !activeUserId) {
      setSyncMode('local');
      setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
      return;
    }

    if (!isOnlineRef.current) {
      setSyncMode('supabase');
      setSyncState('offline');
      return;
    }

    isSyncingRef.current = true;
    setSyncMode('supabase');
    setSyncState('syncing');
    setSyncError(undefined);

    try {
      const result = await syncWithSupabase({
        client,
        userId: activeUserId,
        localWords: sent.words,
        localLogs: sent.logs,
        lastSyncedAt: lastSyncedAtRef.current,
        localGrammarProgress: sent.grammar,
        localSettings: settingsRef.current,
        localSettingsUpdatedAt: settingsUpdatedAtRef.current,
      });

      if (sent.generation === dataGenerationRef.current) await applySyncResult(result, sent);
      setSyncState('idle');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Senkronizasyon sırasında bilinmeyen bir hata oluştu.';
      setSyncError(message);
      setSyncState(isOnlineRef.current ? 'error' : 'offline');
    } finally {
      finishSync();
    }
  }, [applySyncResult]);

  const scheduleAutoSync = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    const srv = serverConfigRef.current;
    const canSelfHosted = srv.enabled && Boolean(normalizeServerUrl(srv.serverUrl));
    const canSupabase = Boolean(userIdRef.current && getEffectiveSyncConfig(syncConfigRef.current));

    if (!canSelfHosted && !canSupabase) {
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (isOnlineRef.current) {
        void triggerSync();
      }
    }, AUTO_SYNC_DEBOUNCE_MS);
  }, [triggerSync]);
  scheduleAutoSyncRef.current = scheduleAutoSync;

  // Initial sync after hydration + sync when coming back online or visible
  useEffect(() => {
    if (!hasHydrated) return;
    const srv = serverConfigRef.current;
    if (srv.enabled && normalizeServerUrl(srv.serverUrl) && isOnlineRef.current) {
      void triggerSync();
    }
  }, [hasHydrated, triggerSync]);

  useEffect(() => {
    if (!hasHydrated) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isOnlineRef.current) {
        const srv = serverConfigRef.current;
        if (srv.enabled && normalizeServerUrl(srv.serverUrl)) {
          void triggerSync();
        } else if (userIdRef.current && getEffectiveSyncConfig(syncConfigRef.current)) {
          void triggerSync();
        }
      }
    };

    const handleOnlineSync = () => {
      const srv = serverConfigRef.current;
      if (srv.enabled && normalizeServerUrl(srv.serverUrl)) {
        void triggerSync();
      } else if (userIdRef.current && getEffectiveSyncConfig(syncConfigRef.current)) {
        void triggerSync();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnlineSync);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnlineSync);
    };
  }, [hasHydrated, triggerSync]);

  // Visible words exclude soft-deleted items and are sorted newest first
  const words = useMemo(
    () =>
      allWords.filter(
        (w) => !w.deletedAt && !(settings.hideSensitiveWords && isSensitiveWord(w)),
      ),
    [allWords, settings.hideSensitiveWords],
  );

  const syncStatus: SyncStatus = useMemo(() => {
    const useSelfHosted =
      serverConfig.enabled && Boolean(normalizeServerUrl(serverConfig.serverUrl));
    const hasSupabaseUser = Boolean(userId && getEffectiveSyncConfig(syncConfig));
    const hasRemote = useSelfHosted || hasSupabaseUser;
    return {
      state: !isOnline ? 'offline' : syncState,
      mode: syncMode,
      lastSyncedAt,
      pendingCount:
        syncState === 'error' || syncState === 'offline'
          ? countPendingChanges(allWords, reviewLogs, lastSyncedAt, hasRemote)
          : countPendingChanges(allWords, reviewLogs, lastSyncedAt, hasSupabaseUser),
      userEmail,
      errorMessage: syncError,
    };
  }, [
    allWords,
    isOnline,
    lastSyncedAt,
    reviewLogs,
    serverConfig,
    syncConfig,
    syncError,
    syncMode,
    syncState,
    userEmail,
    userId,
  ]);

  const addWord = useCallback(
    async (input: SeedWordInput): Promise<VocabWord> => {
      const now = new Date().toISOString();
      const activeWords = allWordsRef.current.filter((w) => !w.deletedAt);
      const resolvedLevel =
        input.level ??
        computeLearningRoadmap(activeWords, reviewLogsRef.current).currentLevel;
      const created = createVocabWordFromInput(
        { ...input, level: resolvedLevel },
        now,
      );

      await putWord(created);
      setAllWords((prev) => sortWordsNewestFirst([created, ...prev]));
      scheduleAutoSync();
      return created;
    },
    [scheduleAutoSync],
  );

  const updateWord = useCallback(
    async (id: string, patch: Partial<SeedWordInput>): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        english: patch.english !== undefined ? patch.english.trim() : existing.english,
        turkish: patch.turkish !== undefined ? patch.turkish.trim() : existing.turkish,
        phonetic: 'phonetic' in patch ? patch.phonetic?.trim() || undefined : existing.phonetic,
        exampleSentence:
          'exampleSentence' in patch
            ? patch.exampleSentence?.trim() || undefined
            : existing.exampleSentence,
        exampleTranslation:
          'exampleTranslation' in patch
            ? patch.exampleTranslation?.trim() || undefined
            : existing.exampleTranslation,
        mnemonic: 'mnemonic' in patch ? patch.mnemonic?.trim() || undefined : existing.mnemonic,
        level: 'level' in patch ? patch.level : existing.level,
        wordType: 'wordType' in patch ? patch.wordType : existing.wordType,
        imageUrl:
          'imageUrl' in patch
            ? patch.imageUrl?.trim() || undefined
            : existing.imageUrl,
        visualMotif:
          'visualMotif' in patch
            ? patch.visualMotif?.trim() || undefined
            : existing.visualMotif,
        tags:
          patch.tags !== undefined
            ? patch.tags.map((t) => t.trim()).filter(Boolean)
            : existing.tags,
        inNotebook:
          'inNotebook' in patch ? Boolean(patch.inNotebook) : existing.inNotebook,
        notebookAddedAt:
          'notebookAddedAt' in patch
            ? patch.notebookAddedAt ?? null
            : existing.notebookAddedAt,
        listsUpdatedAt: 'inNotebook' in patch ? now : existing.listsUpdatedAt,
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) =>
        sortWordsNewestFirst(prev.map((w) => (w.id === id ? updated : w))),
      );
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const deleteWord = useCallback(
    async (id: string): Promise<void> => {
      const existing = allWordsRef.current.find((w) => w.id === id);
      if (!existing || existing.deletedAt) return;

      const now = new Date().toISOString();
      const softDeleted: VocabWord = {
        ...existing,
        deletedAt: now,
        updatedAt: now,
      };

      await putWord(softDeleted);
      setAllWords((prev) => prev.map((w) => (w.id === id ? softDeleted : w)));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const addToNotebook = useCallback(
    async (id: string): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        inNotebook: true,
        notebookAddedAt: existing.notebookAddedAt ?? now,
        listsUpdatedAt: now,
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const removeFromNotebook = useCallback(
    async (id: string): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        inNotebook: false,
        notebookAddedAt: null,
        listsUpdatedAt: now,
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const toggleNotebook = useCallback(
    async (id: string): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;
      return existing.inNotebook ? removeFromNotebook(id) : addToNotebook(id);
    },
    [addToNotebook, removeFromNotebook],
  );

  /** Puts a word on the to-learn list (a learned word starts over) or takes it off again. */
  const toggleLearnList = useCallback(
    async (id: string): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        learnListAt: isToLearn(existing) ? null : now,
        listsUpdatedAt: now,
        ...(existing.status === 'known'
          ? {
              status: 'learning' as const,
              masteryCount: 0,
              lastMasteryAt: null,
              progressUpdatedAt: now,
            }
          : {}),
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const recordReview = useCallback(
    async (params: RecordReviewParams): Promise<RecordReviewOutcome> => {
      const { wordId, mode, userAnswer, result, hintCount, responseMs, isStickyRetry, isRepeat } = params;
      const now = new Date().toISOString();

      const log: ReviewLog = {
        id: createId(),
        wordId,
        mode,
        userAnswer,
        result,
        hintCount,
        responseMs,
        reviewedAt: now,
      };

      const existing = allWordsRef.current.find((w) => w.id === wordId);
      if (!existing) {
        await putLog(log);
        setReviewLogs((prev) => [log, ...prev]);
        scheduleAutoSync();
        return {
          nextStatus: result === 'wrong' ? 'learning' : 'new',
          masteryCount: 0,
          countedDistinctTime: false,
          movedToKnown: false,
        };
      }

      const { nextWord: progressedWord, outcome } = evaluateMasteryProgression(
        existing,
        result,
        now,
        isStickyRetry,
      );

      let updated: VocabWord = progressedWord;
      if (!isStickyRetry && !isRepeat && result !== 'skipped') {
        const defaultRating: SrsRating =
          result === 'exact' ? 'good' : result === 'close' ? 'hard' : 'again';
        const srsSnap = computeNextSrs(existing, defaultRating, Date.parse(now));
        updated = {
          ...progressedWord,
          srsIntervalDays: srsSnap.srsIntervalDays,
          srsEaseFactor: srsSnap.srsEaseFactor,
          srsRepetitions: srsSnap.srsRepetitions,
          nextReviewAt: srsSnap.nextReviewAt,
        };
      }

      await Promise.all([putWord(updated), putLog(log)]);
      setAllWords((prev) => prev.map((w) => (w.id === wordId ? updated : w)));
      setReviewLogs((prev) => sortLogsNewestFirst([log, ...prev]));
      scheduleAutoSync();
      return outcome;
    },
    [scheduleAutoSync],
  );

  const promoteWordToKnown = useCallback(
    async (id: string): Promise<void> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return;

      const now = new Date().toISOString();
      const srsSnap = !existing.nextReviewAt
        ? computeNextSrs(existing, 'easy', Date.parse(now))
        : null;
      const updated: VocabWord = {
        ...existing,
        status: 'known',
        strength: 100,
        streak: Math.max(1, existing.streak),
        masteryCount: Math.max(MASTERY_TARGET_COUNT, existing.masteryCount ?? 0),
        lastMasteryAt: now,
        lastReviewedAt: now,
        learnListAt: null,
        listsUpdatedAt: existing.learnListAt ? now : existing.listsUpdatedAt,
        progressUpdatedAt: now,
        ...(srsSnap
          ? {
              srsIntervalDays: srsSnap.srsIntervalDays,
              srsEaseFactor: srsSnap.srsEaseFactor,
              srsRepetitions: srsSnap.srsRepetitions,
              nextReviewAt: srsSnap.nextReviewAt,
            }
          : {}),
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const restoreProgress = useCallback(
    async (previous: VocabWord): Promise<void> => {
      const existing = allWordsRef.current.find((w) => w.id === previous.id && !w.deletedAt);
      if (!existing) return;

      const now = new Date().toISOString();
      const restored: VocabWord = {
        ...existing,
        status: previous.status,
        strength: previous.strength,
        streak: previous.streak,
        masteryCount: previous.masteryCount,
        lastMasteryAt: previous.lastMasteryAt,
        lastReviewedAt: previous.lastReviewedAt,
        nextReviewAt: previous.nextReviewAt,
        srsIntervalDays: previous.srsIntervalDays,
        srsEaseFactor: previous.srsEaseFactor,
        srsRepetitions: previous.srsRepetitions,
        learnListAt: previous.learnListAt,
        listsUpdatedAt: now,
        progressUpdatedAt: now,
        updatedAt: now,
      };

      await putWord(restored);
      setAllWords((prev) => prev.map((w) => (w.id === restored.id ? restored : w)));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const demoteWordToLearning = useCallback(
    async (id: string): Promise<void> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        status: 'learning',
        masteryCount: 0,
        lastMasteryAt: null,
        progressUpdatedAt: now,
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const toggleWordKnown = useCallback(
    async (id: string): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const now = new Date().toISOString();
      const srsSnap =
        existing.status !== 'known' && !existing.nextReviewAt
          ? computeNextSrs(existing, 'easy', Date.parse(now))
          : null;
      const updated: VocabWord =
        existing.status === 'known'
          ? {
              ...existing,
              status: 'learning',
              masteryCount: 0,
              lastMasteryAt: null,
              progressUpdatedAt: now,
              updatedAt: now,
            }
          : {
              ...existing,
              status: 'known',
              strength: 100,
              streak: Math.max(1, existing.streak),
              masteryCount: Math.max(
                MASTERY_TARGET_COUNT,
                existing.masteryCount ?? 0,
              ),
              lastMasteryAt: now,
              lastReviewedAt: now,
              learnListAt: null,
              listsUpdatedAt: existing.learnListAt ? now : existing.listsUpdatedAt,
              progressUpdatedAt: now,
              ...(srsSnap
                ? {
                    srsIntervalDays: srsSnap.srsIntervalDays,
                    srsEaseFactor: srsSnap.srsEaseFactor,
                    srsRepetitions: srsSnap.srsRepetitions,
                    nextReviewAt: srsSnap.nextReviewAt,
                  }
                : {}),
              updatedAt: now,
            };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const rateWordSrs = useCallback(
    async (
      id: string,
      rating: SrsRating,
      baseSnapshot?: SrsBaseSnapshot,
    ): Promise<VocabWord | null> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return null;

      const nowMs = Date.now();
      const now = new Date(nowMs).toISOString();
      const srsSnap = computeNextSrs(baseSnapshot ?? existing, rating, nowMs);
      const updated: VocabWord = {
        ...existing,
        srsIntervalDays: srsSnap.srsIntervalDays,
        srsEaseFactor: srsSnap.srsEaseFactor,
        srsRepetitions: srsSnap.srsRepetitions,
        nextReviewAt: srsSnap.nextReviewAt,
        progressUpdatedAt: now,
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
      return updated;
    },
    [scheduleAutoSync],
  );

  const markGrammarLessonRead = useCallback(
    async (ruleId: string): Promise<void> => {
      const now = new Date().toISOString();
      const prevMap = grammarProgressRef.current;
      const base = prevMap[ruleId] ?? createDefaultGrammarProgress(ruleId);
      const updated: GrammarProgress = {
        ...base,
        status: base.status === 'new' ? 'learning' : base.status,
        lessonReadAt: base.lessonReadAt ?? now,
        updatedAt: now,
      };
      const nextMap = { ...prevMap, [ruleId]: updated };
      grammarProgressRef.current = nextMap;
      setGrammarProgress(nextMap);
      await setMeta(GRAMMAR_PROGRESS_META_KEY, nextMap);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const recordGrammarPractice = useCallback(
    async (params: RecordGrammarPracticeParams): Promise<void> => {
      const now = new Date().toISOString();
      const prevMap = grammarProgressRef.current;
      const updated = computeNextGrammarProgress(prevMap[params.ruleId], params, now);
      const nextMap = { ...prevMap, [params.ruleId]: updated };
      grammarProgressRef.current = nextMap;
      setGrammarProgress(nextMap);
      await setMeta(GRAMMAR_PROGRESS_META_KEY, nextMap);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const resetGrammarRule = useCallback(
    async (ruleId: string): Promise<void> => {
      const prevMap = grammarProgressRef.current;
      if (!(ruleId in prevMap)) return;
      const now = new Date().toISOString();
      // Keep an updated tombstone entry with status 'new' so LWW sync does not resurrect old progress
      const resetEntry: GrammarProgress = {
        ...createDefaultGrammarProgress(ruleId),
        status: 'new',
        updatedAt: now,
      };
      const nextMap = { ...prevMap, [ruleId]: resetEntry };
      grammarProgressRef.current = nextMap;
      setGrammarProgress(nextMap);
      await setMeta(GRAMMAR_PROGRESS_META_KEY, nextMap);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<void> => {
      const now = new Date().toISOString();
      const next: AppSettings = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      settingsUpdatedAtRef.current = now;
      saveSettings(next);
      saveSettingsUpdatedAt(now);
      setSettings(next);
      setSettingsUpdatedAt(now);
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const loadSeedDeck = useCallback(
    async (
      customWords?: SeedWordInput[],
      options?: LoadSeedDeckOptions,
    ): Promise<number> => {
      setSeedDismissed(false);

      const status: WordStatus = options?.status ?? 'learning';
      const shouldShuffle = options?.shuffle ?? false;
      const baseSource = customWords
        ? customWords
        : SEED_WORDS.filter((word) => {
            if (options?.level && word.level !== options.level) return false;
            if (options?.wordType && word.wordType !== options.wordType) return false;
            return true;
          });
      const source = shouldShuffle ? shuffleArray(baseSource) : baseSource;

      const existingByKey = new Map<string, VocabWord>();
      for (const word of allWordsRef.current) {
        if (word.deletedAt) continue;
        const key = normalizeWordKey(word.english);
        if (key && !existingByKey.has(key)) {
          existingByKey.set(key, word);
        }
      }

      const baseMs = Date.now();
      const toAdd: VocabWord[] = [];
      const enrichedMap = new Map<string, VocabWord>();
      const seenNewKeys = new Set<string>();

      for (let i = 0; i < source.length; i += 1) {
        const input = source[i];
        const key = normalizeWordKey(input.english);
        if (!key) continue;

        const existing = existingByKey.get(key);
        if (existing) {
          if (!enrichedMap.has(existing.id)) {
            const enriched = enrichWithSeedMeta(existing, input);
            if (enriched) {
              enrichedMap.set(existing.id, enriched);
            }
          }
          continue;
        }

        if (seenNewKeys.has(key)) continue;
        seenNewKeys.add(key);

        // Ascending timestamps preserve A1->C2 curriculum order so new user words land at the end
        const createdIso = new Date(baseMs - (source.length - i)).toISOString();
        toAdd.push(createVocabWordFromInput(input, createdIso, status));
      }

      const toEnrich = Array.from(enrichedMap.values());
      const toPersist = [...toAdd, ...toEnrich];
      if (toPersist.length === 0) return 0;

      await putWords(toPersist);
      setAllWords((prev) => {
        const updatedPrev =
          enrichedMap.size > 0
            ? prev.map((w) => enrichedMap.get(w.id) ?? w)
            : prev;
        return sortWordsNewestFirst([...toAdd, ...updatedPrev]);
      });
      scheduleAutoSync();
      return toAdd.length;
    },
    [scheduleAutoSync],
  );

  const exportBackupJson = useCallback((): string => {
    const activeWords = allWordsRef.current.filter((w) => !w.deletedAt);
    return buildBackupJson(
      activeWords,
      reviewLogsRef.current,
      settings,
      grammarProgressRef.current,
    );
  }, [settings]);

  const importBackupJson = useCallback(
    async (json: string): Promise<{ wordsImported: number; logsImported: number }> => {
      const parsed = parseBackupJson(json);

      const mergedWordsMap = new Map<string, VocabWord>();
      for (const existing of allWordsRef.current) {
        mergedWordsMap.set(existing.id, existing);
      }

      let wordsImported = 0;
      const wordsToWrite: VocabWord[] = [];

      for (const incoming of parsed.words) {
        const existing = mergedWordsMap.get(incoming.id);
        if (!existing || parseTimestamp(incoming.updatedAt) > parseTimestamp(existing.updatedAt)) {
          mergedWordsMap.set(incoming.id, incoming);
          wordsToWrite.push(incoming);
          wordsImported += 1;
        }
      }

      const existingLogIds = new Set(reviewLogsRef.current.map((l) => l.id));
      const logsToWrite: ReviewLog[] = [];
      for (const log of parsed.reviewLogs) {
        if (!existingLogIds.has(log.id)) {
          existingLogIds.add(log.id);
          logsToWrite.push(log);
        }
      }

      await Promise.all([
        wordsToWrite.length > 0 ? putWords(wordsToWrite) : Promise.resolve(),
        logsToWrite.length > 0 ? putLogs(logsToWrite) : Promise.resolve(),
      ]);

      setAllWords(sortWordsNewestFirst(Array.from(mergedWordsMap.values())));
      if (logsToWrite.length > 0) {
        setReviewLogs((prev) => sortLogsNewestFirst([...logsToWrite, ...prev]));
      }

      if (parsed.grammarProgress && Object.keys(parsed.grammarProgress).length > 0) {
        const mergedGrammar: Record<string, GrammarProgress> = {
          ...grammarProgressRef.current,
        };
        let grammarChanged = false;
        for (const [ruleId, incoming] of Object.entries(parsed.grammarProgress)) {
          const existing = mergedGrammar[ruleId];
          if (
            !existing ||
            parseTimestamp(incoming.updatedAt) > parseTimestamp(existing.updatedAt)
          ) {
            mergedGrammar[ruleId] = incoming;
            grammarChanged = true;
          }
        }
        if (grammarChanged) {
          grammarProgressRef.current = mergedGrammar;
          setGrammarProgress(mergedGrammar);
          await setMeta(GRAMMAR_PROGRESS_META_KEY, mergedGrammar);
        }
      }

      if (parsed.settings) {
        setSettings((prev) => {
          const next = { ...prev, ...parsed.settings };
          saveSettings(next);
          return next;
        });
      }

      scheduleAutoSync();
      return {
        wordsImported,
        logsImported: logsToWrite.length,
      };
    },
    [scheduleAutoSync],
  );

  const resetAllData = useCallback(async (): Promise<void> => {
    dataGenerationRef.current += 1;
    syncAgainRef.current = false;
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    await clearAllStores();
    const srv = serverConfigRef.current;
    if (srv.enabled && normalizeServerUrl(srv.serverUrl) && isOnlineRef.current) {
      await resetSelfHostedServer(srv).catch(() => undefined);
    }
    saveLastSyncedAt(null);
    saveSettings({ ...DEFAULT_SETTINGS });
    saveSettingsUpdatedAt(null);
    setSeedDismissed(true);
    setQuizletPackImported(false);
    setCefrPackImported(false);

    setAllWords([]);
    setReviewLogs([]);
    grammarProgressRef.current = {};
    setGrammarProgress({});
    setLastSyncedAt(null);
    settingsRef.current = { ...DEFAULT_SETTINGS };
    settingsUpdatedAtRef.current = null;
    setSettings({ ...DEFAULT_SETTINGS });
    setSettingsUpdatedAt(null);
    setSyncError(undefined);
  }, []);

  const testServerConnection = useCallback(
    async (config: ServerConfig): Promise<ServerHealthResult> => {
      return checkServerHealth(config);
    },
    [],
  );

  const saveServerConfig = useCallback(
    async (config: ServerConfig): Promise<void> => {
      const normalized: ServerConfig = {
        serverUrl: normalizeServerUrl(config.serverUrl),
        apiKey: (config.apiKey ?? '').trim(),
        enabled: Boolean(config.enabled),
      };
      saveServerConfigStorage(normalized);
      serverConfigRef.current = normalized;
      setServerConfig(normalized);
      setSyncError(undefined);

      if (normalized.enabled && normalized.serverUrl) {
        setSyncMode('server');
        await triggerSync();
      } else {
        setSyncMode(userIdRef.current && getEffectiveSyncConfig(syncConfigRef.current) ? 'supabase' : 'local');
        setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
      }
    },
    [triggerSync],
  );

  const saveSyncConfig = useCallback(async (config: SyncConfig | null): Promise<void> => {
    saveSyncConfigStorage(config);
    resetSupabaseClient();
    const effective = getEffectiveSyncConfig(config);
    setSyncConfig(effective);
    setSyncError(undefined);
    if (!effective) {
      setUserId(null);
      setUserEmail(null);
      setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
    }
  }, []);

  const signInSupabase = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const client = getSupabaseClient(syncConfigRef.current);
      if (!client) {
        return { error: 'Önce geçerli bir Supabase URL ve Anon Key girin.' };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { error: error.message };
      }

      setUserId(data.user?.id ?? null);
      setUserEmail(data.user?.email ?? null);
      setSyncError(undefined);
      setSyncState(isOnlineRef.current ? 'idle' : 'offline');
      return {};
    },
    [],
  );

  const signUpSupabase = useCallback(
    async (email: string, password: string): Promise<{ error?: string }> => {
      const client = getSupabaseClient(syncConfigRef.current);
      if (!client) {
        return { error: 'Önce geçerli bir Supabase URL ve Anon Key girin.' };
      }

      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        return { error: error.message };
      }

      if (data.session?.user) {
        setUserId(data.session.user.id);
        setUserEmail(data.session.user.email ?? null);
        setSyncState(isOnlineRef.current ? 'idle' : 'offline');
      }
      setSyncError(undefined);
      return {};
    },
    [],
  );

  const signOutSupabase = useCallback(async (): Promise<void> => {
    const client = getSupabaseClient(syncConfigRef.current);
    if (client) {
      await client.auth.signOut().catch(() => undefined);
    }

    setUserId(null);
    setUserEmail(null);
    setSyncError(undefined);
    setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
  }, []);

  const deduplicateDeck = useCallback(async (): Promise<{
    removedCount: number;
    remainingCount: number;
  }> => {
    const nowIso = new Date().toISOString();
    const localResult = deduplicateWords(allWordsRef.current, nowIso);
    if (localResult.changedWords.length > 0) {
      await putWords(localResult.changedWords);
      setAllWords(sortWordsNewestFirst(localResult.words));
    }

    const srv = serverConfigRef.current;
    if (srv.enabled && normalizeServerUrl(srv.serverUrl) && isOnlineRef.current) {
      try {
        const srvRes = await postServerDeduplicate(srv);
        if (srvRes.words.length > 0) {
          const syncedWords = refreshSyncedCatalogContent(srvRes.words, allWordsRef.current);
          await putWords(syncedWords);
          setAllWords(sortWordsNewestFirst(syncedWords));
        }
        setLastSyncedAt(srvRes.serverTime);
        saveLastSyncedAt(srvRes.serverTime);
        return {
          removedCount: Math.max(localResult.removedCount, srvRes.removedCount),
          remainingCount: srvRes.remainingCount,
        };
      } catch {
        scheduleAutoSync();
      }
    } else if (localResult.changedWords.length > 0) {
      scheduleAutoSync();
    }

    return {
      removedCount: localResult.removedCount,
      remainingCount: localResult.remainingCount,
    };
  }, [scheduleAutoSync]);

  const applyPlacementLevel = useCallback(
    async (targetLevel: WordLevel): Promise<number> => {
      const targetOrder = getLevelOrder(targetLevel);
      const now = new Date().toISOString();
      const updatedWords: VocabWord[] = [];

      for (const word of allWordsRef.current) {
        if (word.deletedAt || word.status === 'known') continue;
        if (getLevelOrder(word.level) < targetOrder) {
          updatedWords.push({
            ...word,
            status: 'known',
            strength: Math.max(word.strength, 75),
            masteryCount: Math.max(MASTERY_TARGET_COUNT, word.masteryCount ?? 0),
            lastMasteryAt: now,
            lastReviewedAt: word.lastReviewedAt ?? now,
            learnListAt: null,
            listsUpdatedAt: word.learnListAt ? now : word.listsUpdatedAt,
            progressUpdatedAt: now,
            updatedAt: now,
          });
        }
      }

      if (updatedWords.length === 0) return 0;
      const updatedMap = new Map(updatedWords.map((w) => [w.id, w]));
      await putWords(updatedWords);
      setAllWords((prev) =>
        sortWordsNewestFirst(prev.map((w) => updatedMap.get(w.id) ?? w)),
      );
      scheduleAutoSync();
      return updatedWords.length;
    },
    [scheduleAutoSync],
  );

  const activateStreakFreeze = useCallback(
    async (dateKey?: string): Promise<boolean> => {
      const currentCredits = settingsRef.current.streakFreezeCredits ?? 2;
      const existingDates = settingsRef.current.streakFreezeDates ?? [];
      const key = dateKey ?? toLocalDateKey(new Date());
      if (currentCredits <= 0 || existingDates.includes(key)) {
        return false;
      }
      await updateSettings({
        streakFreezeCredits: Math.max(0, currentCredits - 1),
        streakFreezeDates: [...existingDates, key].slice(-60),
      });
      return true;
    },
    [updateSettings],
  );

  const importTabularWords = useCallback(
    async (
      rows: Array<{
        english: string;
        turkish: string;
        level?: WordLevel;
        exampleSentence?: string;
        tags?: string[];
      }>,
    ): Promise<{ added: number; updated: number; skipped: number }> => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const activeWords = allWordsRef.current.filter((w) => !w.deletedAt);
      const currentLevel = computeLearningRoadmap(
        activeWords,
        reviewLogsRef.current,
        settingsRef.current.dailyGoalWords,
      ).currentLevel;

      const toWrite: VocabWord[] = [];
      const updatedMap = new Map<string, VocabWord>();
      const addedList: VocabWord[] = [];
      const seenKeys = new Set<string>();
      let added = 0;
      let updated = 0;
      let skipped = 0;

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const en = row.english.trim();
        const tr = row.turkish.trim();
        if (!en || !tr) {
          skipped += 1;
          continue;
        }
        const key = normalizeWordKey(en);
        if (seenKeys.has(key)) {
          skipped += 1;
          continue;
        }
        seenKeys.add(key);

        const existing = findExactExistingWord(activeWords, en);
        if (existing) {
          const mergedTags = Array.from(
            new Set([...existing.tags, ...(row.tags ?? [])].filter(Boolean)),
          );
          const nextWord: VocabWord = {
            ...existing,
            inNotebook: true,
            notebookAddedAt: existing.notebookAddedAt ?? nowIso,
            listsUpdatedAt: nowIso,
            tags: mergedTags,
            exampleSentence: existing.exampleSentence || row.exampleSentence?.trim() || undefined,
            updatedAt: nowIso,
          };
          updatedMap.set(existing.id, nextWord);
          toWrite.push(nextWord);
          updated += 1;
          continue;
        }

        const created = createVocabWordFromInput(
          {
            english: en,
            turkish: tr,
            level: row.level ?? currentLevel,
            exampleSentence: row.exampleSentence?.trim() || undefined,
            tags: row.tags ?? [],
            inNotebook: true,
            notebookAddedAt: nowIso,
          },
          new Date(nowMs + i).toISOString(),
          'learning',
        );
        addedList.push(created);
        toWrite.push(created);
        added += 1;
      }

      if (toWrite.length > 0) {
        await putWords(toWrite);
        setAllWords((prev) => {
          const mapped =
            updatedMap.size > 0
              ? prev.map((w) => updatedMap.get(w.id) ?? w)
              : prev;
          return sortWordsNewestFirst([...addedList, ...mapped]);
        });
        scheduleAutoSync();
      }

      return { added, updated, skipped };
    },
    [scheduleAutoSync],
  );

  const value: VocabContextValue = useMemo(
    () => ({
      words,
      reviewLogs,
      grammarProgress,
      settings,
      syncStatus,
      serverConfig,
      syncConfig,
      isLoading,
      addWord,
      updateWord,
      deleteWord,
      addToNotebook,
      removeFromNotebook,
      toggleNotebook,
      toggleLearnList,
      recordReview,
      promoteWordToKnown,
      restoreProgress,
      demoteWordToLearning,
      toggleWordKnown,
      rateWordSrs,
      markGrammarLessonRead,
      recordGrammarPractice,
      resetGrammarRule,
      updateSettings,
      loadSeedDeck,
      exportBackupJson,
      importBackupJson,
      resetAllData,
      saveServerConfig,
      testServerConnection,
      saveSyncConfig,
      signInSupabase,
      signUpSupabase,
      signOutSupabase,
      triggerSync,
      deduplicateDeck,
      applyPlacementLevel,
      activateStreakFreeze,
      importTabularWords,
    }),
    [
      words,
      reviewLogs,
      grammarProgress,
      settings,
      syncStatus,
      serverConfig,
      syncConfig,
      isLoading,
      addWord,
      updateWord,
      deleteWord,
      addToNotebook,
      removeFromNotebook,
      toggleNotebook,
      toggleLearnList,
      recordReview,
      promoteWordToKnown,
      restoreProgress,
      demoteWordToLearning,
      toggleWordKnown,
      rateWordSrs,
      markGrammarLessonRead,
      recordGrammarPractice,
      resetGrammarRule,
      updateSettings,
      loadSeedDeck,
      exportBackupJson,
      importBackupJson,
      resetAllData,
      saveServerConfig,
      testServerConnection,
      saveSyncConfig,
      signInSupabase,
      signUpSupabase,
      signOutSupabase,
      triggerSync,
      deduplicateDeck,
      applyPlacementLevel,
      activateStreakFreeze,
      importTabularWords,
    ],
  );

  return <VocabContext.Provider value={value}>{children}</VocabContext.Provider>;
}

export function useVocab(): VocabContextValue {
  const ctx = useContext(VocabContext);
  if (!ctx) {
    throw new Error('useVocab must be used within a VocabProvider');
  }
  return ctx;
}
