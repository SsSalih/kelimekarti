import type { ReviewLog, VocabWord, WordLevel } from '../types/vocab';
import { WORD_LEVELS } from './levels';
import { getStudyDayKeys, toLocalDateKey } from './roadmap';
import { isReviewableWord } from './sessionEngine';
import { parseTimestamp } from './sync';

export function getLeechWords(words: readonly VocabWord[], limit = 12): VocabWord[] {
  return words
    .filter((w) => isReviewableWord(w) && w.wrongCount >= 1)
    .sort((a, b) => {
      if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
      const errA = a.wrongCount / Math.max(1, a.correctCount + a.wrongCount);
      const errB = b.wrongCount / Math.max(1, b.correctCount + b.wrongCount);
      if (errB !== errA) return errB - errA;
      return a.english.localeCompare(b.english);
    })
    .slice(0, limit);
}

export interface LevelAccuracyItem {
  level: WordLevel;
  total: number;
  known: number;
  knownPct: number;
  totalAttempts: number;
  accuracyPct: number;
}

export function getLevelAccuracyBreakdown(words: readonly VocabWord[]): LevelAccuracyItem[] {
  const map = new Map<
    WordLevel,
    { total: number; known: number; correct: number; wrong: number }
  >();
  for (const lvl of WORD_LEVELS) {
    map.set(lvl, { total: 0, known: 0, correct: 0, wrong: 0 });
  }

  for (const w of words) {
    if (!isReviewableWord(w) || !w.level || !map.has(w.level)) continue;
    const b = map.get(w.level)!;
    b.total += 1;
    if (w.status === 'known') b.known += 1;
    b.correct += Math.max(0, w.correctCount);
    b.wrong += Math.max(0, w.wrongCount);
  }

  return WORD_LEVELS.map((level) => {
    const b = map.get(level)!;
    const totalAttempts = b.correct + b.wrong;
    return {
      level,
      total: b.total,
      known: b.known,
      knownPct: b.total > 0 ? Math.round((b.known / b.total) * 100) : 0,
      totalAttempts,
      accuracyPct: totalAttempts > 0 ? Math.round((b.correct / totalAttempts) * 100) : 0,
    };
  });
}

export interface WeeklySummary {
  reviewsCount: number;
  prevReviewsCount: number;
  deltaPct: number | null;
  accuracyPct: number;
  activeDays: number;
  masteredThisWeek: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getWeeklySummary(
  reviewLogs: readonly ReviewLog[],
  words: readonly VocabWord[],
  now: Date = new Date(),
): WeeklySummary {
  const nowEnd = new Date(now);
  nowEnd.setHours(23, 59, 59, 999);
  const nowMs = nowEnd.getTime();
  const weekStartMs = nowMs - 7 * DAY_MS;
  const prevWeekStartMs = nowMs - 14 * DAY_MS;

  let reviewsCount = 0;
  let prevReviewsCount = 0;
  let correctCount = 0;
  let answeredCount = 0;

  for (const log of reviewLogs) {
    const ts = parseTimestamp(log.reviewedAt);
    if (ts <= 0) continue;

    if (ts > weekStartMs && ts <= nowMs) {
      reviewsCount += 1;
      if (log.result !== 'skipped') {
        answeredCount += 1;
        if (log.result === 'exact' || log.result === 'close') {
          correctCount += 1;
        }
      }
    } else if (ts > prevWeekStartMs && ts <= weekStartMs) {
      prevReviewsCount += 1;
    }
  }

  const studyDayKeys = getStudyDayKeys(words, reviewLogs);
  let activeDays = 0;
  for (let i = 0; i < 7; i++) {
    const day = new Date(now);
    day.setDate(day.getDate() - i);
    if (studyDayKeys.has(toLocalDateKey(day))) activeDays += 1;
  }

  let masteredThisWeek = 0;
  for (const w of words) {
    if (!isReviewableWord(w) || w.status !== 'known' || !w.lastMasteryAt) continue;
    const ts = parseTimestamp(w.lastMasteryAt);
    if (ts > weekStartMs && ts <= nowMs) {
      masteredThisWeek += 1;
    }
  }

  const deltaPct =
    prevReviewsCount > 0
      ? Math.round(((reviewsCount - prevReviewsCount) / prevReviewsCount) * 100)
      : null;

  return {
    reviewsCount,
    prevReviewsCount,
    deltaPct,
    accuracyPct: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0,
    activeDays,
    masteredThisWeek,
  };
}
