import type { DecayInfo, VocabWord } from '../types/vocab';

const MS_PER_DAY = 86_400_000;

export const DECAY_REFRESH_THRESHOLD = 45;
export const DECAY_FADING_THRESHOLD = 70;

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface VitalityStyle {
  opacity: number;
  filter: string;
  className: string;
  label: string;
  colorVar: string;
}

/**
 * Calculates exponential ink-decay vitality for a vocabulary card.
 */
export function calculateDecay(
  word: VocabWord,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): DecayInfo {
  const safeBase =
    Number.isFinite(baseHalfLifeDays) && baseHalfLifeDays > 0
      ? baseHalfLifeDays
      : 7;

  if (word.status === 'new' || !word.lastReviewedAt) {
    return {
      vitality: 100,
      state: 'fresh',
      daysSinceReview: null,
      effectiveHalfLifeDays: safeBase,
    };
  }

  const lastReviewedMs = Date.parse(word.lastReviewedAt);
  if (Number.isNaN(lastReviewedMs)) {
    return {
      vitality: 100,
      state: 'fresh',
      daysSinceReview: null,
      effectiveHalfLifeDays: safeBase,
    };
  }

  const daysSinceReview = Math.max(0, (now - lastReviewedMs) / MS_PER_DAY);
  const baseStrength = clamp(
    0,
    100,
    Number.isFinite(word.strength) ? word.strength : 100,
  );

  let effectiveHalfLifeDays: number;
  if (word.status === 'known') {
    const streakBonus = Math.min(Math.max(0, word.streak), 8) * 0.35;
    effectiveHalfLifeDays = Math.max(1, safeBase * (1 + streakBonus));
  } else {
    effectiveHalfLifeDays = Math.max(1, safeBase * 0.5);
  }

  const rawVitality =
    baseStrength * Math.pow(0.5, daysSinceReview / effectiveHalfLifeDays);
  const vitality = Math.round(clamp(0, 100, rawVitality));

  const state: DecayInfo['state'] =
    vitality >= DECAY_FADING_THRESHOLD
      ? 'fresh'
      : vitality >= DECAY_REFRESH_THRESHOLD
        ? 'fading'
        : 'decayed';

  return {
    vitality,
    state,
    daysSinceReview,
    effectiveHalfLifeDays,
  };
}

/**
 * True when a `known` word has decayed below `DECAY_REFRESH_THRESHOLD` (45%)
 * and should surface in the "Solanlar / Tazele" deck.
 */
export function isNeedsRefresh(
  word: VocabWord,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): boolean {
  if (word.status !== 'known') return false;
  return (
    calculateDecay(word, baseHalfLifeDays, now).vitality <
    DECAY_REFRESH_THRESHOLD
  );
}

/**
 * True when a `known` word has begun fading (< 70% vitality).
 */
export function isFadingOrDecayed(
  word: VocabWord,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): boolean {
  if (word.status !== 'known') return false;
  return (
    calculateDecay(word, baseHalfLifeDays, now).vitality <
    DECAY_FADING_THRESHOLD
  );
}

/**
 * True when any reviewed word's decay state is `decayed`.
 */
export function isDecayed(
  word: VocabWord,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): boolean {
  return calculateDecay(word, baseHalfLifeDays, now).state === 'decayed';
}

/**
 * Maps a `DecayInfo` snapshot to warm editorial ink-opacity styling tokens.
 */
export function getVitalityStyle(decay: DecayInfo): VitalityStyle {
  if (decay.state === 'fresh') {
    return {
      opacity: 1,
      filter: 'none',
      className: 'ink-fresh',
      label: 'Canlı',
      colorVar: 'var(--emerald)',
    };
  }

  if (decay.state === 'fading') {
    return {
      opacity: 0.8,
      filter: 'sepia(0.18) contrast(0.94)',
      className: 'ink-fading',
      label: 'Soluyor',
      colorVar: 'var(--amber)',
    };
  }

  return {
    opacity: 0.58,
    filter: 'sepia(0.32) contrast(0.84) blur(0.25px)',
    className: 'ink-decayed',
    label: 'Silik',
    colorVar: 'var(--terracotta)',
  };
}
