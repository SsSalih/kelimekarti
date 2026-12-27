import type { SrsRating, VocabWord } from '../types/vocab';

export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MAX_EASE_FACTOR = 3.2;
export const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

export interface SrsSnapshot {
  srsIntervalDays: number;
  srsEaseFactor: number;
  srsRepetitions: number;
  nextReviewAt: string;
}

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type SrsState = Pick<
  VocabWord,
  'srsIntervalDays' | 'srsEaseFactor' | 'srsRepetitions' | 'nextReviewAt'
>;

/** True while the card's review day has not come yet; the hour within that day does not matter. */
export function isBeforeReviewDay(word: Pick<VocabWord, 'nextReviewAt'>, nowMs: number): boolean {
  const dueMs = Date.parse(word.nextReviewAt ?? '');
  if (Number.isNaN(dueMs)) return false;
  const tomorrow = new Date(nowMs);
  tomorrow.setHours(24, 0, 0, 0);
  return dueMs >= tomorrow.getTime();
}

/**
 * Computes the next SM-2 spaced-repetition state for a vocabulary card. Knowing a word again
 * before its review day proves nothing about the longer interval, so the plan stays the same;
 * only a wrong answer changes it early.
 */
export function computeNextSrs(
  word: SrsState,
  rating: SrsRating,
  nowMs: number = Date.now(),
): SrsSnapshot {
  const ease = clamp(
    MIN_EASE_FACTOR,
    MAX_EASE_FACTOR,
    Number.isFinite(word.srsEaseFactor) ? (word.srsEaseFactor as number) : DEFAULT_EASE_FACTOR,
  );
  const reps = Math.max(0, Math.round(word.srsRepetitions ?? 0));
  const prevInterval = Math.max(0, Math.round(word.srsIntervalDays ?? 0));

  const early = isBeforeReviewDay(word, nowMs);
  if (early && rating !== 'again') {
    return {
      srsIntervalDays: prevInterval,
      srsEaseFactor: ease,
      srsRepetitions: reps,
      nextReviewAt: word.nextReviewAt!,
    };
  }

  let srsIntervalDays: number;
  let srsEaseFactor: number;
  let srsRepetitions: number;

  switch (rating) {
    case 'again':
      srsRepetitions = 0;
      srsIntervalDays = 1;
      // A second mistake on the same day is still the same lapse
      srsEaseFactor =
        early && reps === 0
          ? round2(ease)
          : round2(clamp(MIN_EASE_FACTOR, MAX_EASE_FACTOR, ease - 0.2));
      break;
    case 'hard':
      srsEaseFactor = round2(clamp(MIN_EASE_FACTOR, MAX_EASE_FACTOR, ease - 0.15));
      if (reps === 0) {
        srsIntervalDays = 1;
        srsRepetitions = 1;
      } else if (reps === 1) {
        srsIntervalDays = 2;
        srsRepetitions = 2;
      } else {
        srsIntervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * 1.2));
        srsRepetitions = reps + 1;
      }
      break;
    case 'easy':
      srsEaseFactor = round2(clamp(MIN_EASE_FACTOR, MAX_EASE_FACTOR, ease + 0.15));
      if (reps === 0) {
        srsIntervalDays = 4;
        srsRepetitions = 1;
      } else if (reps === 1) {
        srsIntervalDays = 7;
        srsRepetitions = 2;
      } else {
        srsIntervalDays = Math.max(
          prevInterval + 2,
          Math.round(prevInterval * ease * 1.3),
        );
        srsRepetitions = reps + 1;
      }
      break;
    case 'good':
    default:
      srsEaseFactor = round2(ease);
      if (reps === 0) {
        srsIntervalDays = 1;
        srsRepetitions = 1;
      } else if (reps === 1) {
        srsIntervalDays = 3;
        srsRepetitions = 2;
      } else if (reps === 2) {
        srsIntervalDays = 7;
        srsRepetitions = 3;
      } else {
        srsIntervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * ease));
        srsRepetitions = reps + 1;
      }
      break;
  }

  return {
    srsIntervalDays,
    srsEaseFactor,
    srsRepetitions,
    nextReviewAt: new Date(nowMs + srsIntervalDays * MS_PER_DAY).toISOString(),
  };
}

export function formatIntervalTr(days: number): string {
  const safeDays = Math.max(1, Math.round(Number.isFinite(days) ? days : 1));
  if (safeDays <= 1) return '1 gün';
  if (safeDays < 30) return `${safeDays} gün`;
  if (safeDays < 365) return `${Math.max(1, Math.round(safeDays / 30))} ay`;
  return `${(safeDays / 365).toFixed(1).replace(/\.0$/, '')} yıl`;
}

export function previewSrsIntervals(
  word: SrsState,
  nowMs: number = Date.now(),
): Record<SrsRating, { days: number; label: string }> {
  const ratings: readonly SrsRating[] = ['again', 'hard', 'good', 'easy'];
  const out = {} as Record<SrsRating, { days: number; label: string }>;
  for (const rating of ratings) {
    const snap = computeNextSrs(word, rating, nowMs);
    out[rating] = {
      days: snap.srsIntervalDays,
      label: formatIntervalTr(snap.srsIntervalDays),
    };
  }
  return out;
}

export function isSrsDue(
  word: Pick<VocabWord, 'deletedAt' | 'nextReviewAt'>,
  nowMs: number = Date.now(),
): boolean {
  if (word.deletedAt || !word.nextReviewAt) return false;
  const dueMs = Date.parse(word.nextReviewAt);
  if (Number.isNaN(dueMs)) return false;
  return dueMs <= nowMs;
}

export function formatNextReviewLabel(
  nextReviewAt: string | null | undefined,
  nowMs: number = Date.now(),
): string | null {
  if (!nextReviewAt) return null;
  const dueMs = Date.parse(nextReviewAt);
  if (Number.isNaN(dueMs)) return null;

  const diffMs = dueMs - nowMs;
  if (diffMs <= 0) return 'Tekrar zamanı!';

  if (diffMs < MS_PER_DAY) {
    const hours = Math.max(1, Math.ceil(diffMs / MS_PER_HOUR));
    return `${hours} saat sonra`;
  }

  const days = Math.max(1, Math.ceil(diffMs / MS_PER_DAY));
  return `${formatIntervalTr(days)} sonra`;
}
