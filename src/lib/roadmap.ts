import type { ReviewLog, VocabWord, WordLevel, WordType } from '../types/vocab';
import { isNeedsRefresh } from './decay';
import { WORD_LEVELS, getLevelOrder } from './levels';
import { isReviewableWord, type ReviewDeckFilter } from './sessionEngine';
import { isSrsDue } from './srs';
import { isToLearn } from './wordState';
import { parseTimestamp } from './sync';

export const DEFAULT_DAILY_GOAL = 10;
export const DAILY_GOAL_OPTIONS = [5, 10, 15, 20, 30, 40, 50] as const;

export interface LevelRoadmapNode {
  level: WordLevel;
  totalWords: number;
  knownWords: number;
  inProgressWords: number;
  remainingWords: number;
  percent: number;
  state: 'completed' | 'current' | 'upcoming';
}

export interface DailyProgressInfo {
  todayCompleted: number;
  dailyGoal: number;
  remainingToday: number;
  percent: number;
  goalMet: boolean;
  streakDays: number;
}

export interface LearningRoadmap {
  currentLevel: WordLevel;
  levels: LevelRoadmapNode[];
  totalWords: number;
  totalKnown: number;
  overallPercent: number;
  daily: DailyProgressInfo;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic curriculum order (no shuffle):
 * A1 -> A2 -> B1 -> B2 -> C1 -> C2 (unleveled last),
 * then ascending createdAt so newly added words always sit at the END of their level.
 */
export function sortWordsInCurriculumOrder(
  words: readonly VocabWord[],
): VocabWord[] {
  return [...words].sort((a, b) => {
    const levelDiff = getLevelOrder(a.level) - getLevelOrder(b.level);
    if (levelDiff !== 0) return levelDiff;

    const createdDiff = parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return a.id.localeCompare(b.id);
  });
}

function normalizeDailyGoal(dailyGoal?: number): number {
  if (typeof dailyGoal !== 'number' || !Number.isFinite(dailyGoal)) {
    return DEFAULT_DAILY_GOAL;
  }
  return Math.min(100, Math.max(3, Math.round(dailyGoal)));
}

/**
 * Days on which the user studied: any answered review, or marking a word as known. The streak,
 * the heatmap and the weekly summary all count these same days.
 */
export function getStudyDayKeys(
  words: readonly VocabWord[],
  reviewLogs: readonly ReviewLog[],
): Set<string> {
  const keys = new Set<string>();
  const add = (iso: string | null | undefined) => {
    const ts = parseTimestamp(iso);
    if (ts > 0) keys.add(toLocalDateKey(new Date(ts)));
  };
  for (const word of words) {
    if (isReviewableWord(word)) add(word.lastMasteryAt);
  }
  for (const log of reviewLogs) {
    if (log.result !== 'skipped') add(log.reviewedAt);
  }
  return keys;
}

/** Study days plus the days the user protected with a streak freeze. */
export function withFreezeDays(
  studyDayKeys: ReadonlySet<string>,
  freezeDates: readonly string[],
): Set<string> {
  const keys = new Set(studyDayKeys);
  for (const dateKey of freezeDates) {
    if (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
      keys.add(dateKey.trim());
    }
  }
  return keys;
}

export function computeStreakDays(activeDayKeys: ReadonlySet<string>, now: Date): number {
  if (activeDayKeys.size === 0) return 0;

  const cursor = new Date(now);
  cursor.setHours(0, 0, 0, 0);

  if (!activeDayKeys.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDayKeys.has(toLocalDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (activeDayKeys.has(toLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeLongestStreak(activeDayKeys: ReadonlySet<string>): number {
  let longest = 0;
  let run = 0;
  let previous = 0;
  for (const key of [...activeDayKeys].sort()) {
    const [year, month, day] = key.split('-').map(Number);
    const dayNumber = Date.UTC(year, month - 1, day) / 86_400_000;
    run = dayNumber - previous === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = dayNumber;
  }
  return longest;
}

export function computeLearningRoadmap(
  words: readonly VocabWord[],
  reviewLogs: readonly ReviewLog[],
  dailyGoal = DEFAULT_DAILY_GOAL,
  now: Date = new Date(),
  freezeDates: readonly string[] = [],
): LearningRoadmap {
  const safeGoal = normalizeDailyGoal(dailyGoal);
  const reviewable = words.filter((w) => isReviewableWord(w));

  const levelTotals = new Map<
    WordLevel,
    { total: number; known: number; inProgress: number }
  >();
  for (const lvl of WORD_LEVELS) {
    levelTotals.set(lvl, { total: 0, known: 0, inProgress: 0 });
  }

  const todayKey = toLocalDateKey(now);
  const todayStudiedWordIds = new Set<string>();
  const activeDayKeys = withFreezeDays(getStudyDayKeys(words, reviewLogs), freezeDates);

  for (const word of reviewable) {
    if (word.level && levelTotals.has(word.level)) {
      const bucket = levelTotals.get(word.level)!;
      bucket.total += 1;
      if (word.status === 'known') {
        bucket.known += 1;
      } else if ((word.masteryCount ?? 0) > 0) {
        bucket.inProgress += 1;
      }
    }

    if (word.lastMasteryAt) {
      const masteredDate = new Date(word.lastMasteryAt);
      if (!Number.isNaN(masteredDate.getTime())) {
        if (toLocalDateKey(masteredDate) === todayKey) {
          todayStudiedWordIds.add(word.id);
        }
      }
    }
  }

  for (const log of reviewLogs) {
    if (log.result !== 'exact' && log.result !== 'close') continue;
    const reviewedDate = new Date(log.reviewedAt);
    if (Number.isNaN(reviewedDate.getTime())) continue;
    if (toLocalDateKey(reviewedDate) === todayKey) {
      todayStudiedWordIds.add(log.wordId);
    }
  }

  let totalWords = 0;
  let totalKnown = 0;
  const rawLevels = WORD_LEVELS.map((level) => {
    const bucket = levelTotals.get(level)!;
    const remainingWords = Math.max(0, bucket.total - bucket.known);
    const percent =
      bucket.total > 0 ? Math.round((bucket.known / bucket.total) * 100) : 0;
    totalWords += bucket.total;
    totalKnown += bucket.known;
    return {
      level,
      totalWords: bucket.total,
      knownWords: bucket.known,
      inProgressWords: bucket.inProgress,
      remainingWords,
      percent,
    };
  });

  // Earliest CEFR level with remaining words; defaults to A1 when empty, C2 when all mastered.
  let currentLevel: WordLevel = 'A1';
  if (totalWords > 0) {
    const firstWithRemaining = rawLevels.find((n) => n.remainingWords > 0);
    if (firstWithRemaining) {
      currentLevel = firstWithRemaining.level;
    } else {
      currentLevel = 'C2';
    }
  }

  const currentIdx = WORD_LEVELS.indexOf(currentLevel);
  const levels: LevelRoadmapNode[] = rawLevels.map((node, idx) => {
    const isCompleted = node.totalWords > 0 && node.remainingWords === 0;
    let state: LevelRoadmapNode['state'];
    if (isCompleted) {
      state = 'completed';
    } else if (node.level === currentLevel) {
      state = 'current';
    } else if (idx < currentIdx) {
      state = 'completed';
    } else {
      state = 'upcoming';
    }
    return {
      ...node,
      state,
    };
  });

  const overallPercent =
    totalWords > 0 ? Math.round((totalKnown / totalWords) * 100) : 0;
  const todayCompleted = todayStudiedWordIds.size;
  const remainingToday = Math.max(0, safeGoal - todayCompleted);
  const dailyPercent = Math.min(100, Math.round((todayCompleted / safeGoal) * 100));
  const goalMet = todayCompleted >= safeGoal;
  const streakDays = computeStreakDays(activeDayKeys, now);

  return {
    currentLevel,
    levels,
    totalWords,
    totalKnown,
    overallPercent,
    daily: {
      todayCompleted,
      dailyGoal: safeGoal,
      remainingToday,
      percent: dailyPercent,
      goalMet,
      streakDays,
    },
  };
}

export interface StructuredQueueOptions {
  filter?: ReviewDeckFilter;
  level?: WordLevel | 'all';
  wordType?: WordType | 'all';
  baseHalfLifeDays: number;
  limit?: number;
  now?: number;
}

/**
 * Deterministic structured learning queue (A1 -> C2, NO random shuffle):
 * - Excludes deleted and sentence/proverb entries.
 * - For 'learning' / 'all' / 'notebook': unmastered words come before known,
 *   in-progress words (masteryCount 2 -> 1) come before untouched (0),
 *   and within each group words follow ascending createdAt so newly added words
 *   appear strictly at the END of their level.
 */
export function buildStructuredLearningQueue(
  words: readonly VocabWord[],
  options: StructuredQueueOptions,
): string[] {
  const filter = options.filter ?? 'all';
  const level = options.level ?? 'all';
  const wordType = options.wordType ?? 'all';
  const now = options.now ?? Date.now();

  let active = words.filter((word) => isReviewableWord(word));
  if (level !== 'all') {
    active = active.filter((word) => word.level === level);
  }
  if (wordType !== 'all') {
    active = active.filter((word) => word.wordType === wordType);
  }

  let filtered: VocabWord[];
  switch (filter) {
    case 'due':
      filtered = active.filter((w) => isSrsDue(w, now));
      break;
    case 'leech':
      filtered = active.filter((w) => w.wrongCount >= 1);
      break;
    case 'notebook':
      filtered = active.filter((w) => Boolean(w.inNotebook));
      break;
    case 'new':
      filtered = active.filter((w) => w.status === 'new');
      break;
    case 'learning':
      filtered = active.filter((w) => w.status !== 'known');
      break;
    case 'tolearn':
      filtered = active.filter(isToLearn);
      break;
    case 'known':
      filtered = active.filter((w) => w.status === 'known');
      break;
    case 'decay':
      filtered = active.filter((w) =>
        isNeedsRefresh(w, options.baseHalfLifeDays, now),
      );
      break;
    case 'all':
    default:
      filtered = active;
      break;
  }

  const prioritizeUnmastered =
    filter === 'learning' || filter === 'all' || filter === 'notebook';

  const sorted = [...filtered].sort((a, b) => {
    if (filter === 'due') {
      const dueDiff = parseTimestamp(a.nextReviewAt) - parseTimestamp(b.nextReviewAt);
      if (dueDiff !== 0) return dueDiff;
    }

    if (filter === 'leech') {
      if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    }

    const levelDiff = getLevelOrder(a.level) - getLevelOrder(b.level);
    if (levelDiff !== 0) return levelDiff;

    if (prioritizeUnmastered) {
      const aKnown = a.status === 'known' ? 1 : 0;
      const bKnown = b.status === 'known' ? 1 : 0;
      if (aKnown !== bKnown) return aKnown - bKnown;

      if (aKnown === 0) {
        const aProgress = Math.max(0, a.masteryCount ?? 0);
        const bProgress = Math.max(0, b.masteryCount ?? 0);
        if (aProgress !== bProgress) return bProgress - aProgress;
      }
    }

    const createdDiff = parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt);
    if (createdDiff !== 0) return createdDiff;

    return a.id.localeCompare(b.id);
  });

  const limited =
    options.limit && options.limit > 0
      ? sorted.slice(0, options.limit)
      : sorted;

  return limited.map((w) => w.id);
}
