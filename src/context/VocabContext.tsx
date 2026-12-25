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
  type RecordReviewParams,
  type SeedWordInput,
  type VocabContextValue,
} from '../types/contracts';
import type {
  AppSettings,
  ReviewLog,
  SyncConfig,
  SyncStatus,
  VocabWord,
} from '../types/vocab';
import { SEED_WORDS } from '../lib/seedData';
import {
  clearAllStores,
  createId,
  getAllLogs,
  getAllWords,
  loadLastSyncedAt,
  loadSettings,
  loadSyncConfig,
  putLog,
  putLogs,
  putWord,
  putWords,
  saveLastSyncedAt,
  saveSettings,
  saveSyncConfigStorage,
} from '../lib/storage';
import {
  getEffectiveSyncConfig,
  getSupabaseClient,
  resetSupabaseClient,
} from '../lib/supabase';
import {
  buildBackupJson,
  parseBackupJson,
  parseTimestamp,
  syncWithSupabase,
} from '../lib/sync';

const VocabContext = createContext<VocabContextValue | null>(null);

const AUTO_SYNC_DEBOUNCE_MS = 1500;
const THEME_COLOR_LIGHT = '#F7F3EB';
const THEME_COLOR_DARK = '#161412';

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

function createVocabWordFromInput(input: SeedWordInput, now: string): VocabWord {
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
    tags,
    status: 'new',
    strength: 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function getIsOnline(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  } catch {
    return true;
  }
}

export function VocabProvider({ children }: { children: ReactNode }) {
  const [allWords, setAllWords] = useState<VocabWord[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(() => loadSyncConfig());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(() => getIsOnline());
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<SyncStatus['state']>(() =>
    getIsOnline() ? 'local_only' : 'offline',
  );
  const [syncError, setSyncError] = useState<string | undefined>(undefined);

  // Refs for latest state inside async callbacks / debounced sync
  const allWordsRef = useRef<VocabWord[]>(allWords);
  const reviewLogsRef = useRef<ReviewLog[]>(reviewLogs);
  const syncConfigRef = useRef<SyncConfig | null>(syncConfig);
  const lastSyncedAtRef = useRef<string | null>(lastSyncedAt);
  const userIdRef = useRef<string | null>(userId);
  const isOnlineRef = useRef<boolean>(isOnline);
  const isSyncingRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  allWordsRef.current = allWords;
  reviewLogsRef.current = reviewLogs;
  syncConfigRef.current = syncConfig;
  lastSyncedAtRef.current = lastSyncedAt;
  userIdRef.current = userId;
  isOnlineRef.current = isOnline;

  // Initial IndexedDB hydration
  useEffect(() => {
    let active = true;

    async function hydrate() {
      try {
        const [storedWords, storedLogs] = await Promise.all([
          getAllWords(),
          getAllLogs(),
        ]);

        if (!active) return;
        setAllWords(sortWordsNewestFirst(storedWords));
        setReviewLogs(sortLogsNewestFirst(storedLogs));
      } finally {
        if (active) setIsLoading(false);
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

  const triggerSync = useCallback(async () => {
    if (isSyncingRef.current) return;

    const client = getSupabaseClient(syncConfigRef.current);
    const activeUserId = userIdRef.current;

    if (!client || !activeUserId) {
      setSyncState(isOnlineRef.current ? 'local_only' : 'offline');
      return;
    }

    if (!isOnlineRef.current) {
      setSyncState('offline');
      return;
    }

    isSyncingRef.current = true;
    setSyncState('syncing');
    setSyncError(undefined);

    try {
      const result = await syncWithSupabase({
        client,
        userId: activeUserId,
        localWords: allWordsRef.current,
        localLogs: reviewLogsRef.current,
        lastSyncedAt: lastSyncedAtRef.current,
      });

      await Promise.all([
        putWords(result.mergedWords),
        putLogs(result.mergedLogs),
      ]);

      setAllWords(result.mergedWords);
      setReviewLogs(result.mergedLogs);
      setLastSyncedAt(result.syncedAt);
      saveLastSyncedAt(result.syncedAt);
      setSyncState('idle');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Senkronizasyon sırasında bilinmeyen bir hata oluştu.';
      setSyncError(message);
      setSyncState(isOnlineRef.current ? 'error' : 'offline');
    } finally {
      isSyncingRef.current = false;
    }
  }, []);

  const scheduleAutoSync = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!userIdRef.current || !getEffectiveSyncConfig(syncConfigRef.current)) {
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (isOnlineRef.current && userIdRef.current) {
        void triggerSync();
      }
    }, AUTO_SYNC_DEBOUNCE_MS);
  }, [triggerSync]);

  // Visible words exclude soft-deleted items and are sorted newest first
  const words = useMemo(
    () => allWords.filter((w) => !w.deletedAt),
    [allWords],
  );

  const syncStatus: SyncStatus = useMemo(() => {
    const hasUser = Boolean(userId && getEffectiveSyncConfig(syncConfig));
    return {
      state: !isOnline ? 'offline' : syncState,
      lastSyncedAt,
      pendingCount: countPendingChanges(allWords, reviewLogs, lastSyncedAt, hasUser),
      userEmail,
      errorMessage: syncError,
    };
  }, [allWords, isOnline, lastSyncedAt, reviewLogs, syncConfig, syncError, syncState, userEmail, userId]);

  const addWord = useCallback(
    async (input: SeedWordInput): Promise<VocabWord> => {
      const now = new Date().toISOString();
      const created = createVocabWordFromInput(input, now);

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
        tags:
          patch.tags !== undefined
            ? patch.tags.map((t) => t.trim()).filter(Boolean)
            : existing.tags,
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

  const recordReview = useCallback(
    async (params: RecordReviewParams): Promise<void> => {
      const { wordId, mode, userAnswer, result, hintCount, responseMs, isStickyRetry } = params;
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
        return;
      }

      let updated: VocabWord;

      if (result === 'exact' || result === 'close') {
        if (!isStickyRetry) {
          updated = {
            ...existing,
            status: 'known',
            streak: existing.streak + 1,
            correctCount: existing.correctCount + 1,
            strength: 100,
            lastReviewedAt: now,
            updatedAt: now,
          };
        } else {
          updated = {
            ...existing,
            status: 'learning',
            strength: Math.min(60, existing.strength + 20),
            lastReviewedAt: now,
            updatedAt: now,
          };
        }
      } else if (result === 'wrong') {
        updated = {
          ...existing,
          status: 'learning',
          streak: 0,
          wrongCount: existing.wrongCount + 1,
          strength: Math.max(15, existing.strength - 35),
          lastReviewedAt: now,
          updatedAt: now,
        };
      } else {
        // skipped
        updated = {
          ...existing,
          lastReviewedAt: now,
          updatedAt: now,
        };
      }

      await Promise.all([putWord(updated), putLog(log)]);
      setAllWords((prev) => prev.map((w) => (w.id === wordId ? updated : w)));
      setReviewLogs((prev) => sortLogsNewestFirst([log, ...prev]));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const promoteWordToKnown = useCallback(
    async (id: string): Promise<void> => {
      const existing = allWordsRef.current.find((w) => w.id === id && !w.deletedAt);
      if (!existing) return;

      const now = new Date().toISOString();
      const updated: VocabWord = {
        ...existing,
        status: 'known',
        strength: 100,
        streak: Math.max(1, existing.streak),
        updatedAt: now,
      };

      await putWord(updated);
      setAllWords((prev) => prev.map((w) => (w.id === id ? updated : w)));
      scheduleAutoSync();
    },
    [scheduleAutoSync],
  );

  const updateSettings = useCallback(async (patch: Partial<AppSettings>): Promise<void> => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const loadSeedDeck = useCallback(
    async (customWords?: SeedWordInput[]): Promise<number> => {
      const source = customWords ?? SEED_WORDS;
      const existingKeys = new Set(
        allWordsRef.current
          .filter((w) => !w.deletedAt)
          .map((w) => normalizeWordKey(w.english)),
      );

      const baseMs = Date.now();
      const toAdd: VocabWord[] = [];

      for (let i = 0; i < source.length; i += 1) {
        const input = source[i];
        const key = normalizeWordKey(input.english);
        if (!key || existingKeys.has(key)) continue;

        existingKeys.add(key);
        // Slightly stagger timestamps so original deck order is deterministic
        const createdIso = new Date(baseMs - i).toISOString();
        toAdd.push(createVocabWordFromInput(input, createdIso));
      }

      if (toAdd.length === 0) return 0;

      await putWords(toAdd);
      setAllWords((prev) => sortWordsNewestFirst([...toAdd, ...prev]));
      scheduleAutoSync();
      return toAdd.length;
    },
    [scheduleAutoSync],
  );

  const exportBackupJson = useCallback((): string => {
    const activeWords = allWordsRef.current.filter((w) => !w.deletedAt);
    return buildBackupJson(activeWords, reviewLogsRef.current, settings);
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
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    await clearAllStores();
    saveLastSyncedAt(null);
    saveSettings({ ...DEFAULT_SETTINGS });

    setAllWords([]);
    setReviewLogs([]);
    setLastSyncedAt(null);
    setSettings({ ...DEFAULT_SETTINGS });
    setSyncError(undefined);
  }, []);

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

  const value: VocabContextValue = useMemo(
    () => ({
      words,
      reviewLogs,
      settings,
      syncStatus,
      syncConfig,
      isLoading,
      addWord,
      updateWord,
      deleteWord,
      recordReview,
      promoteWordToKnown,
      updateSettings,
      loadSeedDeck,
      exportBackupJson,
      importBackupJson,
      resetAllData,
      saveSyncConfig,
      signInSupabase,
      signUpSupabase,
      signOutSupabase,
      triggerSync,
    }),
    [
      words,
      reviewLogs,
      settings,
      syncStatus,
      syncConfig,
      isLoading,
      addWord,
      updateWord,
      deleteWord,
      recordReview,
      promoteWordToKnown,
      updateSettings,
      loadSeedDeck,
      exportBackupJson,
      importBackupJson,
      resetAllData,
      saveSyncConfig,
      signInSupabase,
      signUpSupabase,
      signOutSupabase,
      triggerSync,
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
