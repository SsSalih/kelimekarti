import type { VocabWord, WordLevel, WordType } from '../types/vocab';
import { isNeedsRefresh } from './decay';
import { isSrsDue } from './srs';
import { isToLearn } from './wordState';

export type ReviewDeckFilter =
  | 'all'
  | 'due'
  | 'leech'
  | 'notebook'
  | 'learning'
  | 'tolearn'
  | 'known'
  | 'decay'
  | 'new';

/**
 * Identifies sentence/proverb/clause entries (as opposed to single words or
 * short 2-word vocabulary/phrasal verbs) so they are excluded from Review.
 */
export function isSentenceEntry(english: string): boolean {
  const s = english.trim();
  if (!s) return false;
  if (/[.?!]/.test(s)) return true;
  const tokens = s.split(/\s+/).filter(Boolean);
  if (tokens.length >= 3) return true;
  if (s.includes('/') && tokens.length >= 2) return true;
  return false;
}

/**
 * Returns true if the word is active (not soft-deleted) and is a word/short
 * phrase rather than a sentence/proverb.
 */
export function isReviewableWord(
  word: Pick<VocabWord, 'english' | 'deletedAt'>,
): boolean {
  return !word.deletedAt && !isSentenceEntry(word.english);
}

/**
 * Non-mutating Fisher-Yates shuffle.
 */
export function shuffleArray<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Filters non-deleted words for the requested review deck, shuffles them,
 * and returns the ordered list of word IDs.
 */
export function buildReviewQueue(
  words: readonly VocabWord[],
  filter: ReviewDeckFilter,
  baseHalfLifeDays: number,
  now: number = Date.now(),
  levelFilter: WordLevel | 'all' = 'all',
  wordTypeFilter: WordType | 'all' = 'all',
): string[] {
  let active = words.filter((word) => isReviewableWord(word));
  if (levelFilter !== 'all') {
    active = active.filter((word) => word.level === levelFilter);
  }
  if (wordTypeFilter !== 'all') {
    active = active.filter((word) => word.wordType === wordTypeFilter);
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
      filtered = active.filter((w) => w.status === 'learning');
      break;
    case 'tolearn':
      filtered = active.filter(isToLearn);
      break;
    case 'known':
      filtered = active.filter((w) => w.status === 'known');
      break;
    case 'decay':
      filtered = active.filter((w) =>
        isNeedsRefresh(w, baseHalfLifeDays, now),
      );
      break;
    case 'all':
    default:
      filtered = active;
      break;
  }

  return shuffleArray(filtered).map((w) => w.id);
}

/**
 * Inserts `wordId` 2 to 3 slots ahead of `currentIndex` (or at the end if fewer
 * slots remain), avoiding an immediate consecutive duplicate with
 * `queue[currentIndex + 1]` and neighbors whenever possible.
 */
export function insertStickyRetry(
  queue: readonly string[],
  currentIndex: number,
  wordId: string,
): string[] {
  const next = [...queue];
  const minAfterImmediate = Math.min(next.length, currentIndex + 2);
  const preferred = [currentIndex + 3, currentIndex + 2, currentIndex + 4]
    .map((idx) => Math.min(next.length, Math.max(currentIndex + 1, idx)))
    .filter((idx, i, arr) => arr.indexOf(idx) === i);

  // First try candidates that keep at least one card between current and retry
  // and create no adjacent duplicate.
  for (const idx of preferred) {
    if (idx < minAfterImmediate && minAfterImmediate <= next.length) {
      continue;
    }
    const prevSame = idx > 0 && next[idx - 1] === wordId;
    const nextSame = idx < next.length && next[idx] === wordId;
    if (!prevSame && !nextSame) {
      next.splice(idx, 0, wordId);
      return next;
    }
  }

  // Fallback: place 3 slots ahead (or end), still avoiding currentIndex + 1 if possible.
  const fallback = Math.min(
    next.length,
    Math.max(minAfterImmediate, currentIndex + 3),
  );
  const insertAt = Math.min(next.length, Math.max(0, fallback));
  next.splice(insertAt, 0, wordId);
  return next;
}

/**
 * Computes sprint-mode points and combo multiplier from current streak and response time.
 */
export function computeSprintScore(
  streak: number,
  responseMs: number,
): { points: number; multiplier: number } {
  const safeStreak = Math.max(0, Math.floor(Number.isFinite(streak) ? streak : 0));
  const safeMs = Math.max(0, Number.isFinite(responseMs) ? responseMs : 10_000);

  const multiplier = Math.min(5, 1 + Math.floor(safeStreak / 2));
  const basePoints = 10;

  let speedBonus = 0;
  if (safeMs < 2000) {
    speedBonus = 6;
  } else if (safeMs < 4000) {
    speedBonus = 4;
  } else if (safeMs < 6000) {
    speedBonus = 2;
  }

  return {
    points: (basePoints + speedBonus) * multiplier,
    multiplier,
  };
}
