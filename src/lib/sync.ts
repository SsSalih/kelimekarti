import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AppSettings,
  EvalResult,
  ReviewLog,
  ReviewMode,
  VocabWord,
  WordLevel,
  WordStatus,
  WordType,
} from '../types/vocab';
import { isWordLevel, isWordType } from './levels';
import { sanitizeSettings } from './storage';
import { isToLearn, mergeWordCopies } from './wordState';
import type { GrammarProgress, GrammarStatus } from '../types/grammar';

export interface RemoteWordRow {
  id: string;
  user_id: string;
  english: string;
  turkish: string;
  phonetic: string | null;
  example_sentence: string | null;
  example_translation: string | null;
  mnemonic: string | null;
  level: WordLevel | null;
  word_type: WordType | null;
  image_url: string | null;
  visual_motif: string | null;
  tags: string[];
  status: WordStatus;
  strength: number;
  correct_count: number;
  wrong_count: number;
  streak: number;
  last_reviewed_at: string | null;
  next_review_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  in_notebook?: boolean;
  notebook_added_at?: string | null;
  mastery_count?: number;
  last_mastery_at?: string | null;
  srs_interval_days?: number;
  srs_ease_factor?: number;
  srs_repetitions?: number;
}

export interface RemoteReviewLogRow {
  id: string;
  user_id: string;
  word_id: string;
  mode: ReviewMode;
  user_answer: string;
  result: EvalResult;
  hint_count: number;
  response_ms: number;
  reviewed_at: string;
}

export function wordToRemoteRow(word: VocabWord, userId: string): RemoteWordRow {
  return {
    id: word.id,
    user_id: userId,
    english: word.english,
    turkish: word.turkish,
    phonetic: word.phonetic ?? null,
    example_sentence: word.exampleSentence ?? null,
    example_translation: word.exampleTranslation ?? null,
    mnemonic: word.mnemonic ?? null,
    level: word.level ?? null,
    word_type: word.wordType ?? null,
    image_url: word.imageUrl ?? null,
    visual_motif: word.visualMotif ?? null,
    tags: Array.isArray(word.tags) ? word.tags : [],
    status: word.status,
    strength: word.strength,
    correct_count: word.correctCount,
    wrong_count: word.wrongCount,
    streak: word.streak,
    last_reviewed_at: word.lastReviewedAt,
    next_review_at: word.nextReviewAt,
    created_at: word.createdAt,
    updated_at: word.updatedAt,
    deleted_at: word.deletedAt ?? null,
    in_notebook: Boolean(word.inNotebook),
    notebook_added_at: word.notebookAddedAt ?? null,
    mastery_count: Math.max(0, Math.round(word.masteryCount ?? 0)),
    last_mastery_at: word.lastMasteryAt ?? null,
    srs_interval_days: Math.max(0, Math.round(word.srsIntervalDays ?? 0)),
    srs_ease_factor:
      typeof word.srsEaseFactor === 'number' && Number.isFinite(word.srsEaseFactor)
        ? word.srsEaseFactor
        : 2.5,
    srs_repetitions: Math.max(0, Math.round(word.srsRepetitions ?? 0)),
  };
}

export function remoteRowToWord(row: RemoteWordRow): VocabWord {
  const status: WordStatus =
    row.status === 'new' || row.status === 'learning' || row.status === 'known'
      ? row.status
      : 'new';

  return {
    id: row.id,
    english: row.english,
    turkish: row.turkish,
    phonetic: row.phonetic ?? undefined,
    exampleSentence: row.example_sentence ?? undefined,
    exampleTranslation: row.example_translation ?? undefined,
    mnemonic: row.mnemonic ?? undefined,
    level: isWordLevel(row.level) ? row.level : undefined,
    wordType: isWordType(row.word_type) ? row.word_type : undefined,
    imageUrl:
      typeof row.image_url === 'string' && row.image_url.trim()
        ? row.image_url.trim()
        : undefined,
    visualMotif:
      typeof row.visual_motif === 'string' && row.visual_motif.trim()
        ? row.visual_motif.trim()
        : undefined,
    tags: Array.isArray(row.tags) ? row.tags : [],
    status,
    strength: typeof row.strength === 'number' ? row.strength : 100,
    correctCount: typeof row.correct_count === 'number' ? row.correct_count : 0,
    wrongCount: typeof row.wrong_count === 'number' ? row.wrong_count : 0,
    streak: typeof row.streak === 'number' ? row.streak : 0,
    lastReviewedAt: row.last_reviewed_at ?? null,
    nextReviewAt: row.next_review_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    inNotebook: Boolean(row.in_notebook),
    notebookAddedAt: row.notebook_added_at ?? null,
    masteryCount:
      typeof row.mastery_count === 'number' && Number.isFinite(row.mastery_count)
        ? Math.max(0, Math.round(row.mastery_count))
        : 0,
    lastMasteryAt: row.last_mastery_at ?? null,
    srsIntervalDays:
      typeof row.srs_interval_days === 'number' && Number.isFinite(row.srs_interval_days)
        ? Math.max(0, Math.round(row.srs_interval_days))
        : 0,
    srsEaseFactor:
      typeof row.srs_ease_factor === 'number' && Number.isFinite(row.srs_ease_factor)
        ? row.srs_ease_factor
        : 2.5,
    srsRepetitions:
      typeof row.srs_repetitions === 'number' && Number.isFinite(row.srs_repetitions)
        ? Math.max(0, Math.round(row.srs_repetitions))
        : 0,
  };
}

export function logToRemoteRow(log: ReviewLog, userId: string): RemoteReviewLogRow {
  return {
    id: log.id,
    user_id: userId,
    word_id: log.wordId,
    mode: log.mode,
    user_answer: log.userAnswer,
    result: log.result,
    hint_count: log.hintCount,
    response_ms: log.responseMs,
    reviewed_at: log.reviewedAt,
  };
}

export function remoteRowToLog(row: RemoteReviewLogRow): ReviewLog {
  const mode: ReviewMode =
    row.mode === 'classic' ||
    row.mode === 'sticky' ||
    row.mode === 'sprint' ||
    row.mode === 'decay_refresh'
      ? row.mode
      : 'classic';

  const result: EvalResult =
    row.result === 'exact' ||
    row.result === 'close' ||
    row.result === 'wrong' ||
    row.result === 'skipped'
      ? row.result
      : 'wrong';

  return {
    id: row.id,
    wordId: row.word_id,
    mode,
    userAnswer: row.user_answer ?? '',
    result,
    hintCount: typeof row.hint_count === 'number' ? row.hint_count : 0,
    responseMs: typeof row.response_ms === 'number' ? row.response_ms : 0,
    reviewedAt: row.reviewed_at,
  };
}

export function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

const PAGE_SIZE = 1000;
const UPSERT_CHUNK_SIZE = 500;

async function fetchAllRemoteRows<T>(
  client: SupabaseClient,
  table: string,
  userId: string,
  orderColumn: string,
): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order(orderColumn, { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(
        `Supabase verileri okunamadı (${table}): ${error.message}`,
      );
    }

    const batch = (data ?? []) as T[];
    results.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return results;
}

async function upsertInChunks(
  client: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
    const { error } = await client
      .from(table)
      .upsert(chunk, { onConflict: 'user_id,id' });

    if (error) {
      throw new Error(
        `Supabase verileri gönderilemedi (${table}): ${error.message}`,
      );
    }
  }
}

export interface SyncWithSupabaseParams {
  client: SupabaseClient;
  userId: string;
  localWords: VocabWord[];
  localLogs: ReviewLog[];
  lastSyncedAt: string | null;
  localGrammarProgress?: Record<string, GrammarProgress>;
  localSettings?: AppSettings;
  localSettingsUpdatedAt?: string | null;
}

export interface SyncWithSupabaseResult {
  mergedWords: VocabWord[];
  mergedLogs: ReviewLog[];
  mergedGrammarProgress?: Record<string, GrammarProgress>;
  mergedSettings?: AppSettings;
  mergedSettingsUpdatedAt?: string | null;
  pushedCount: number;
  pulledCount: number;
  syncedAt: string;
}

export function mergeGrammarProgressMaps(
  local: Record<string, GrammarProgress>,
  remote: Record<string, GrammarProgress>,
): {
  merged: Record<string, GrammarProgress>;
  toPush: GrammarProgress[];
  pulledCount: number;
} {
  const merged: Record<string, GrammarProgress> = {};
  const toPush: GrammarProgress[] = [];
  let pulledCount = 0;

  const allKeys = new Set<string>([...Object.keys(local), ...Object.keys(remote)]);
  for (const ruleId of allKeys) {
    const l = local[ruleId];
    const r = remote[ruleId];

    if (l && !r) {
      merged[ruleId] = l;
      toPush.push(l);
      continue;
    }
    if (!l && r) {
      merged[ruleId] = r;
      pulledCount += 1;
      continue;
    }
    if (l && r) {
      const localTs = parseTimestamp(l.updatedAt);
      const remoteTs = parseTimestamp(r.updatedAt);
      if (remoteTs > localTs) {
        merged[ruleId] = r;
        pulledCount += 1;
      } else if (localTs > remoteTs) {
        merged[ruleId] = l;
        toPush.push(l);
      } else {
        merged[ruleId] = l;
      }
    }
  }

  return { merged, toPush, pulledCount };
}

export function mergeSyncedSettings(
  localSettings: AppSettings,
  localUpdatedAt: string | null,
  remoteSettings: Partial<AppSettings> | null | undefined,
  remoteUpdatedAt: string | null | undefined,
): {
  settings: AppSettings;
  updatedAt: string | null;
  shouldPush: boolean;
  pulled: boolean;
} {
  const localTs = parseTimestamp(localUpdatedAt);
  const remoteTs = parseTimestamp(remoteUpdatedAt);

  if (remoteSettings && typeof remoteSettings === 'object' && remoteTs > localTs) {
    return {
      settings: sanitizeSettings({ ...localSettings, ...remoteSettings }),
      updatedAt: remoteUpdatedAt ?? null,
      shouldPush: false,
      pulled: true,
    };
  }

  if (localTs > remoteTs) {
    return {
      settings: localSettings,
      updatedAt: localUpdatedAt,
      shouldPush: true,
      pulled: false,
    };
  }

  return {
    settings: localSettings,
    updatedAt: localUpdatedAt ?? remoteUpdatedAt ?? null,
    shouldPush: false,
    pulled: false,
  };
}

export async function syncWithSupabase(
  params: SyncWithSupabaseParams,
): Promise<SyncWithSupabaseResult> {
  const { client, userId, localWords, localLogs } = params;

  if (!userId) {
    throw new Error('Senkronizasyon için geçerli bir kullanıcı oturumu gerekli.');
  }

  // 1. Pull remote state so LWW never overwrites newer remote changes
  const [remoteWordRows, remoteLogRows] = await Promise.all([
    fetchAllRemoteRows<RemoteWordRow>(client, 'words', userId, 'updated_at'),
    fetchAllRemoteRows<RemoteReviewLogRow>(client, 'review_logs', userId, 'reviewed_at'),
  ]);

  const remoteWordsMap = new Map<string, VocabWord>();
  for (const row of remoteWordRows) {
    const word = remoteRowToWord(row);
    remoteWordsMap.set(word.id, word);
  }

  const localWordsMap = new Map<string, VocabWord>();
  for (const word of localWords) {
    localWordsMap.set(word.id, word);
  }

  // 2. Merge words using Last-Write-Wins on updatedAt (preserving deletedAt soft-deletes)
  const mergedWordsMap = new Map<string, VocabWord>();
  const wordsToPush: VocabWord[] = [];
  let pulledCount = 0;

  const allWordIds = new Set<string>([
    ...localWordsMap.keys(),
    ...remoteWordsMap.keys(),
  ]);

  for (const id of allWordIds) {
    const local = localWordsMap.get(id);
    const remote = remoteWordsMap.get(id);

    if (local && !remote) {
      mergedWordsMap.set(id, local);
      // Push any local row missing on remote (first sync, offline creation, or backup import)
      wordsToPush.push(local);
      continue;
    }

    if (!local && remote) {
      mergedWordsMap.set(id, remote);
      pulledCount += 1;
      continue;
    }

    if (local && remote) {
      const localTs = parseTimestamp(local.updatedAt);
      const remoteTs = parseTimestamp(remote.updatedAt);

      if (remoteTs > localTs) {
        // The remote table has no column for the to-learn list, so that part stays local
        const merged = mergeWordCopies(remote, local);
        mergedWordsMap.set(id, { ...merged, learnListAt: isToLearn(local) ? local.learnListAt : null });
        if (merged !== remote) wordsToPush.push(merged);
        pulledCount += 1;
      } else if (localTs > remoteTs) {
        mergedWordsMap.set(id, local);
        wordsToPush.push(local);
      } else {
        // Equal timestamps: if deletion status disagrees, prefer soft-deleted to avoid resurrection
        if (remote.deletedAt && !local.deletedAt) {
          mergedWordsMap.set(id, remote);
          pulledCount += 1;
        } else if (local.deletedAt && !remote.deletedAt) {
          mergedWordsMap.set(id, local);
          wordsToPush.push(local);
        } else {
          mergedWordsMap.set(id, local);
        }
      }
    }
  }

  // 3. Merge review logs as append-only union by id
  const remoteLogsMap = new Map<string, ReviewLog>();
  for (const row of remoteLogRows) {
    const log = remoteRowToLog(row);
    remoteLogsMap.set(log.id, log);
  }

  const mergedLogsMap = new Map<string, ReviewLog>(remoteLogsMap);
  const logsToPush: ReviewLog[] = [];

  for (const local of localLogs) {
    if (!remoteLogsMap.has(local.id)) {
      mergedLogsMap.set(local.id, local);
      logsToPush.push(local);
    }
  }

  const localLogIds = new Set(localLogs.map((l) => l.id));
  for (const remoteId of remoteLogsMap.keys()) {
    if (!localLogIds.has(remoteId)) {
      pulledCount += 1;
    }
  }

  // 4. Push local additions / newer edits in safe chunks
  if (wordsToPush.length > 0) {
    const wordRows = wordsToPush.map((w) => wordToRemoteRow(w, userId));
    await upsertInChunks(client, 'words', wordRows as unknown as Record<string, unknown>[]);
  }

  if (logsToPush.length > 0) {
    const logRows = logsToPush.map((l) => logToRemoteRow(l, userId));
    await upsertInChunks(client, 'review_logs', logRows as unknown as Record<string, unknown>[]);
  }

  const mergedWords = Array.from(mergedWordsMap.values()).sort(
    (a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt),
  );

  const mergedLogs = Array.from(mergedLogsMap.values()).sort(
    (a, b) => parseTimestamp(b.reviewedAt) - parseTimestamp(a.reviewedAt),
  );

  let mergedGrammarProgress: Record<string, GrammarProgress> | undefined;
  let mergedSettings: AppSettings | undefined;
  let mergedSettingsUpdatedAt: string | null | undefined;
  let extraPushed = 0;

  // Best-effort sync for grammar_progress (safe on older schemas without the table)
  if (params.localGrammarProgress) {
    try {
      const { data: remoteGrammarRows, error: grammarErr } = await client
        .from('grammar_progress')
        .select('*')
        .eq('user_id', userId);
      if (!grammarErr && Array.isArray(remoteGrammarRows)) {
        const remoteMap: Record<string, GrammarProgress> = {};
        for (const row of remoteGrammarRows as Array<Record<string, unknown>>) {
          const ruleId = typeof row.rule_id === 'string' ? row.rule_id : '';
          if (!ruleId) continue;
          const status: GrammarStatus =
            row.status === 'new' || row.status === 'learning' || row.status === 'mastered'
              ? row.status
              : 'new';
          remoteMap[ruleId] = {
            ruleId,
            status,
            strength: typeof row.strength === 'number' ? row.strength : 100,
            correctCount: typeof row.correct_count === 'number' ? row.correct_count : 0,
            wrongCount: typeof row.wrong_count === 'number' ? row.wrong_count : 0,
            streak: typeof row.streak === 'number' ? row.streak : 0,
            lastReviewedAt:
              typeof row.last_reviewed_at === 'string' ? row.last_reviewed_at : null,
            lessonReadAt:
              typeof row.lesson_read_at === 'string' ? row.lesson_read_at : null,
            updatedAt:
              typeof row.updated_at === 'string'
                ? row.updated_at
                : new Date().toISOString(),
          };
        }
        const merged = mergeGrammarProgressMaps(params.localGrammarProgress, remoteMap);
        mergedGrammarProgress = merged.merged;
        pulledCount += merged.pulledCount;

        if (merged.toPush.length > 0) {
          const rows = merged.toPush.map((g) => ({
            user_id: userId,
            rule_id: g.ruleId,
            status: g.status,
            strength: g.strength,
            correct_count: g.correctCount,
            wrong_count: g.wrongCount,
            streak: g.streak,
            last_reviewed_at: g.lastReviewedAt,
            lesson_read_at: g.lessonReadAt,
            updated_at: g.updatedAt,
          }));
          const { error: pushErr } = await client
            .from('grammar_progress')
            .upsert(rows, { onConflict: 'user_id,rule_id' });
          if (!pushErr) {
            extraPushed += rows.length;
          }
        }
      }
    } catch {
      // Ignore if grammar_progress table is not provisioned yet
    }
  }

  // Best-effort sync for user_settings (safe on older schemas without the table)
  if (params.localSettings) {
    try {
      const { data: remoteSettingRow, error: settingsErr } = await client
        .from('user_settings')
        .select('settings, updated_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (!settingsErr) {
        const remoteObj = remoteSettingRow as
          | { settings?: Partial<AppSettings>; updated_at?: string }
          | null;
        const result = mergeSyncedSettings(
          params.localSettings,
          params.localSettingsUpdatedAt ?? null,
          remoteObj?.settings ?? null,
          remoteObj?.updated_at ?? null,
        );
        mergedSettings = result.settings;
        mergedSettingsUpdatedAt = result.updatedAt;
        if (result.pulled) pulledCount += 1;

        if (result.shouldPush && result.updatedAt) {
          const { error: pushErr } = await client.from('user_settings').upsert(
            {
              user_id: userId,
              settings: result.settings,
              updated_at: result.updatedAt,
            },
            { onConflict: 'user_id' },
          );
          if (!pushErr) {
            extraPushed += 1;
          }
        }
      }
    } catch {
      // Ignore if user_settings table is not provisioned yet
    }
  }

  return {
    mergedWords,
    mergedLogs,
    ...(mergedGrammarProgress ? { mergedGrammarProgress } : {}),
    ...(mergedSettings ? { mergedSettings } : {}),
    ...(mergedSettingsUpdatedAt !== undefined ? { mergedSettingsUpdatedAt } : {}),
    pushedCount: wordsToPush.length + logsToPush.length + extraPushed,
    pulledCount,
    syncedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// JSON Backup export / import helpers
// ---------------------------------------------------------------------------

interface BackupPayload {
  app: 'murekkep';
  version: 1;
  exportedAt: string;
  words: VocabWord[];
  reviewLogs: ReviewLog[];
  settings: AppSettings;
  grammarProgress?: Record<string, GrammarProgress>;
}

export function buildBackupJson(
  words: VocabWord[],
  logs: ReviewLog[],
  settings: AppSettings,
  grammarProgress?: Record<string, GrammarProgress>,
): string {
  const payload: BackupPayload = {
    app: 'murekkep',
    version: 1,
    exportedAt: new Date().toISOString(),
    words,
    reviewLogs: logs,
    settings,
    ...(grammarProgress && Object.keys(grammarProgress).length > 0
      ? { grammarProgress }
      : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function normalizeImportedGrammarProgress(
  raw: unknown,
): Record<string, GrammarProgress> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const out: Record<string, GrammarProgress> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const obj = value as Record<string, unknown>;
    const ruleId =
      typeof obj.ruleId === 'string' && obj.ruleId.trim()
        ? obj.ruleId.trim()
        : key.trim();
    if (!ruleId) continue;

    const status: GrammarStatus =
      obj.status === 'new' ||
      obj.status === 'learning' ||
      obj.status === 'mastered'
        ? obj.status
        : 'new';

    out[ruleId] = {
      ruleId,
      status,
      strength:
        typeof obj.strength === 'number' && Number.isFinite(obj.strength)
          ? Math.min(100, Math.max(0, obj.strength))
          : 100,
      correctCount:
        typeof obj.correctCount === 'number' && Number.isFinite(obj.correctCount)
          ? Math.max(0, Math.round(obj.correctCount))
          : 0,
      wrongCount:
        typeof obj.wrongCount === 'number' && Number.isFinite(obj.wrongCount)
          ? Math.max(0, Math.round(obj.wrongCount))
          : 0,
      streak:
        typeof obj.streak === 'number' && Number.isFinite(obj.streak)
          ? Math.max(0, Math.round(obj.streak))
          : 0,
      lastReviewedAt:
        typeof obj.lastReviewedAt === 'string' ? obj.lastReviewedAt : null,
      lessonReadAt:
        typeof obj.lessonReadAt === 'string' ? obj.lessonReadAt : null,
      updatedAt:
        typeof obj.updatedAt === 'string'
          ? obj.updatedAt
          : new Date().toISOString(),
    };
  }
  return out;
}

function normalizeImportedWord(raw: unknown): VocabWord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  const english = typeof obj.english === 'string' && obj.english.trim() ? obj.english.trim() : null;
  const turkish = typeof obj.turkish === 'string' && obj.turkish.trim() ? obj.turkish.trim() : null;

  if (!id || !english || !turkish) return null;

  const now = new Date().toISOString();
  const status: WordStatus =
    obj.status === 'new' || obj.status === 'learning' || obj.status === 'known'
      ? obj.status
      : 'new';

  return {
    id,
    english,
    turkish,
    phonetic: typeof obj.phonetic === 'string' && obj.phonetic.trim() ? obj.phonetic.trim() : undefined,
    exampleSentence:
      typeof obj.exampleSentence === 'string' && obj.exampleSentence.trim()
        ? obj.exampleSentence.trim()
        : undefined,
    exampleTranslation:
      typeof obj.exampleTranslation === 'string' && obj.exampleTranslation.trim()
        ? obj.exampleTranslation.trim()
        : undefined,
    mnemonic: typeof obj.mnemonic === 'string' && obj.mnemonic.trim() ? obj.mnemonic.trim() : undefined,
    level: isWordLevel(obj.level) ? obj.level : undefined,
    wordType: isWordType(obj.wordType)
      ? obj.wordType
      : isWordType(obj.word_type)
        ? obj.word_type
        : undefined,
    imageUrl:
      typeof obj.imageUrl === 'string' && obj.imageUrl.trim()
        ? obj.imageUrl.trim()
        : typeof obj.image_url === 'string' && obj.image_url.trim()
          ? obj.image_url.trim()
          : undefined,
    visualMotif:
      typeof obj.visualMotif === 'string' && obj.visualMotif.trim()
        ? obj.visualMotif.trim()
        : typeof obj.visual_motif === 'string' && obj.visual_motif.trim()
          ? obj.visual_motif.trim()
          : undefined,
    tags: Array.isArray(obj.tags)
      ? obj.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim())
      : [],
    status,
    strength:
      typeof obj.strength === 'number' && Number.isFinite(obj.strength)
        ? Math.min(100, Math.max(0, obj.strength))
        : 100,
    correctCount:
      typeof obj.correctCount === 'number' && Number.isFinite(obj.correctCount)
        ? Math.max(0, Math.round(obj.correctCount))
        : 0,
    wrongCount:
      typeof obj.wrongCount === 'number' && Number.isFinite(obj.wrongCount)
        ? Math.max(0, Math.round(obj.wrongCount))
        : 0,
    streak:
      typeof obj.streak === 'number' && Number.isFinite(obj.streak)
        ? Math.max(0, Math.round(obj.streak))
        : 0,
    lastReviewedAt: typeof obj.lastReviewedAt === 'string' ? obj.lastReviewedAt : null,
    nextReviewAt: typeof obj.nextReviewAt === 'string' ? obj.nextReviewAt : null,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    deletedAt: typeof obj.deletedAt === 'string' ? obj.deletedAt : null,
    inNotebook:
      typeof obj.inNotebook === 'boolean'
        ? obj.inNotebook
        : typeof obj.inNotebook === 'number'
          ? obj.inNotebook !== 0
          : typeof obj.in_notebook === 'boolean'
            ? obj.in_notebook
            : typeof obj.in_notebook === 'number'
              ? obj.in_notebook !== 0
              : false,
    notebookAddedAt:
      typeof obj.notebookAddedAt === 'string'
        ? obj.notebookAddedAt
        : typeof obj.notebook_added_at === 'string'
          ? obj.notebook_added_at
          : null,
    learnListAt: typeof obj.learnListAt === 'string' ? obj.learnListAt : null,
    listsUpdatedAt: typeof obj.listsUpdatedAt === 'string' ? obj.listsUpdatedAt : null,
    progressUpdatedAt: typeof obj.progressUpdatedAt === 'string' ? obj.progressUpdatedAt : null,
    masteryCount:
      typeof obj.masteryCount === 'number' && Number.isFinite(obj.masteryCount)
        ? Math.max(0, Math.round(obj.masteryCount))
        : typeof obj.mastery_count === 'number' && Number.isFinite(obj.mastery_count)
          ? Math.max(0, Math.round(obj.mastery_count))
          : 0,
    lastMasteryAt:
      typeof obj.lastMasteryAt === 'string'
        ? obj.lastMasteryAt
        : typeof obj.last_mastery_at === 'string'
          ? obj.last_mastery_at
          : null,
    srsIntervalDays:
      typeof obj.srsIntervalDays === 'number' && Number.isFinite(obj.srsIntervalDays)
        ? Math.max(0, Math.round(obj.srsIntervalDays))
        : typeof obj.srs_interval_days === 'number' && Number.isFinite(obj.srs_interval_days)
          ? Math.max(0, Math.round(obj.srs_interval_days))
          : 0,
    srsEaseFactor:
      typeof obj.srsEaseFactor === 'number' && Number.isFinite(obj.srsEaseFactor)
        ? obj.srsEaseFactor
        : typeof obj.srs_ease_factor === 'number' && Number.isFinite(obj.srs_ease_factor)
          ? obj.srs_ease_factor
          : 2.5,
    srsRepetitions:
      typeof obj.srsRepetitions === 'number' && Number.isFinite(obj.srsRepetitions)
        ? Math.max(0, Math.round(obj.srsRepetitions))
        : typeof obj.srs_repetitions === 'number' && Number.isFinite(obj.srs_repetitions)
          ? Math.max(0, Math.round(obj.srs_repetitions))
          : 0,
  };
}

function normalizeImportedLog(raw: unknown): ReviewLog | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  const wordId = typeof obj.wordId === 'string' && obj.wordId.trim() ? obj.wordId.trim() : null;
  if (!id || !wordId) return null;

  const mode: ReviewMode =
    obj.mode === 'classic' ||
    obj.mode === 'sticky' ||
    obj.mode === 'sprint' ||
    obj.mode === 'decay_refresh'
      ? obj.mode
      : 'classic';

  const result: EvalResult =
    obj.result === 'exact' ||
    obj.result === 'close' ||
    obj.result === 'wrong' ||
    obj.result === 'skipped'
      ? obj.result
      : 'wrong';

  return {
    id,
    wordId,
    mode,
    userAnswer: typeof obj.userAnswer === 'string' ? obj.userAnswer : '',
    result,
    hintCount:
      typeof obj.hintCount === 'number' && Number.isFinite(obj.hintCount)
        ? Math.max(0, Math.round(obj.hintCount))
        : 0,
    responseMs:
      typeof obj.responseMs === 'number' && Number.isFinite(obj.responseMs)
        ? Math.max(0, Math.round(obj.responseMs))
        : 0,
    reviewedAt: typeof obj.reviewedAt === 'string' ? obj.reviewedAt : new Date().toISOString(),
  };
}

export function parseBackupJson(jsonText: string): {
  words: VocabWord[];
  reviewLogs: ReviewLog[];
  settings?: Partial<AppSettings>;
  grammarProgress?: Record<string, GrammarProgress>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Geçersiz JSON dosyası. Lütfen doğru bir Mürekkep yedek dosyası seçin.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Yedek dosyası biçimi tanınmadı.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawWords = obj.words;
  if (!Array.isArray(rawWords)) {
    throw new Error('Yedek dosyasında geçerli bir "words" listesi bulunamadı.');
  }

  const rawLogs = Array.isArray(obj.reviewLogs)
    ? obj.reviewLogs
    : Array.isArray(obj.review_logs)
      ? obj.review_logs
      : [];

  const words: VocabWord[] = [];
  for (const item of rawWords) {
    const normalized = normalizeImportedWord(item);
    if (normalized) words.push(normalized);
  }

  const reviewLogs: ReviewLog[] = [];
  for (const item of rawLogs) {
    const normalized = normalizeImportedLog(item);
    if (normalized) reviewLogs.push(normalized);
  }

  const result: {
    words: VocabWord[];
    reviewLogs: ReviewLog[];
    settings?: Partial<AppSettings>;
    grammarProgress?: Record<string, GrammarProgress>;
  } = { words, reviewLogs };

  if (obj.settings && typeof obj.settings === 'object') {
    result.settings = sanitizeSettings(obj.settings);
  }

  if (obj.grammarProgress && typeof obj.grammarProgress === 'object') {
    result.grammarProgress = normalizeImportedGrammarProgress(obj.grammarProgress);
  }

  return result;
}
