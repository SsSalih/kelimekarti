import { describe, expect, it } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import {
  DECAY_REFRESH_THRESHOLD,
  calculateDecay,
  getVitalityStyle,
  isFadingOrDecayed,
  isNeedsRefresh,
} from '../decay';
import {
  buildReviewQueue,
  computeSprintScore,
  insertStickyRetry,
  shuffleArray,
} from '../sessionEngine';

const MS_PER_DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T12:00:00Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'ephemeral',
    turkish: overrides.turkish ?? 'geçici, kısa ömürlü',
    tags: overrides.tags ?? ['Edebiyat'],
    status: overrides.status ?? 'known',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 3,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt:
      overrides.lastReviewedAt === undefined
        ? new Date(NOW).toISOString()
        : overrides.lastReviewedAt,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(NOW - 30 * MS_PER_DAY).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(NOW).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('calculateDecay', () => {
  it('returns fresh 100% vitality for new or never-reviewed words', () => {
    const newWord = makeWord({ status: 'new', lastReviewedAt: null, strength: 40 });
    expect(calculateDecay(newWord, 7, NOW)).toEqual({
      vitality: 100,
      state: 'fresh',
      daysSinceReview: null,
      effectiveHalfLifeDays: 7,
    });

    const unreviewedKnown = makeWord({ status: 'known', lastReviewedAt: null });
    expect(calculateDecay(unreviewedKnown, 10, NOW)).toEqual({
      vitality: 100,
      state: 'fresh',
      daysSinceReview: null,
      effectiveHalfLifeDays: 10,
    });
  });

  it('decays exponentially according to base half-life for known words', () => {
    const baseHalfLife = 7;

    // 0 days ago -> 100% (fresh)
    const day0 = makeWord({ lastReviewedAt: new Date(NOW).toISOString() });
    const d0 = calculateDecay(day0, baseHalfLife, NOW);
    expect(d0.vitality).toBe(100);
    expect(d0.state).toBe('fresh');

    // 7 days ago (1 half-life) -> 50% (fading)
    const day7 = makeWord({
      lastReviewedAt: new Date(NOW - 7 * MS_PER_DAY).toISOString(),
    });
    const d7 = calculateDecay(day7, baseHalfLife, NOW);
    expect(d7.vitality).toBe(50);
    expect(d7.state).toBe('fading');

    // 14 days ago (2 half-lives) -> 25% (decayed)
    const day14 = makeWord({
      lastReviewedAt: new Date(NOW - 14 * MS_PER_DAY).toISOString(),
    });
    const d14 = calculateDecay(day14, baseHalfLife, NOW);
    expect(d14.vitality).toBe(25);
    expect(d14.state).toBe('decayed');
  });

  it('extends effective half-life with streak (capped at 8)', () => {
    const reviewed10DaysAgo = new Date(NOW - 10 * MS_PER_DAY).toISOString();
    const lowStreak = makeWord({ streak: 0, lastReviewedAt: reviewed10DaysAgo });
    const midStreak = makeWord({ streak: 4, lastReviewedAt: reviewed10DaysAgo });
    const maxStreak = makeWord({ streak: 8, lastReviewedAt: reviewed10DaysAgo });
    const overCapStreak = makeWord({ streak: 20, lastReviewedAt: reviewed10DaysAgo });

    const dLow = calculateDecay(lowStreak, 7, NOW);
    const dMid = calculateDecay(midStreak, 7, NOW);
    const dMax = calculateDecay(maxStreak, 7, NOW);
    const dOver = calculateDecay(overCapStreak, 7, NOW);

    expect(dLow.effectiveHalfLifeDays).toBeCloseTo(7);
    expect(dMid.effectiveHalfLifeDays).toBeCloseTo(7 * (1 + 4 * 0.35));
    expect(dMax.effectiveHalfLifeDays).toBeCloseTo(7 * (1 + 8 * 0.35));
    expect(dOver.effectiveHalfLifeDays).toBeCloseTo(dMax.effectiveHalfLifeDays);

    expect(dMid.vitality).toBeGreaterThan(dLow.vitality);
    expect(dMax.vitality).toBeGreaterThan(dMid.vitality);
    expect(dOver.vitality).toBe(dMax.vitality);
  });

  it('decays learning words faster and caps vitality by strength', () => {
    const learning = makeWord({
      status: 'learning',
      strength: 60,
      lastReviewedAt: new Date(NOW - 3.5 * MS_PER_DAY).toISOString(),
    });
    const d = calculateDecay(learning, 7, NOW);
    expect(d.effectiveHalfLifeDays).toBe(3.5);
    expect(d.vitality).toBe(30);
    expect(d.state).toBe('decayed');
  });

  it('enforces exact threshold boundaries for fresh / fading / decayed and isNeedsRefresh', () => {
    expect(DECAY_REFRESH_THRESHOLD).toBe(45);

    const freshWord = makeWord({ strength: 70, lastReviewedAt: new Date(NOW).toISOString() });
    const fadingWord = makeWord({ strength: 45, lastReviewedAt: new Date(NOW).toISOString() });
    const decayedWord = makeWord({ strength: 44, lastReviewedAt: new Date(NOW).toISOString() });
    const decayedLearning = makeWord({
      status: 'learning',
      strength: 30,
      lastReviewedAt: new Date(NOW).toISOString(),
    });

    expect(calculateDecay(freshWord, 7, NOW).state).toBe('fresh');
    expect(calculateDecay(fadingWord, 7, NOW).state).toBe('fading');
    expect(calculateDecay(decayedWord, 7, NOW).state).toBe('decayed');

    expect(isNeedsRefresh(freshWord, 7, NOW)).toBe(false);
    expect(isNeedsRefresh(fadingWord, 7, NOW)).toBe(false);
    expect(isNeedsRefresh(decayedWord, 7, NOW)).toBe(true);
    expect(isNeedsRefresh(decayedLearning, 7, NOW)).toBe(false);

    expect(isFadingOrDecayed(freshWord, 7, NOW)).toBe(false);
    expect(isFadingOrDecayed(fadingWord, 7, NOW)).toBe(true);
    expect(isFadingOrDecayed(decayedWord, 7, NOW)).toBe(true);
  });

  it('maps decay states to editorial ink styles', () => {
    const freshStyle = getVitalityStyle({
      vitality: 90,
      state: 'fresh',
      daysSinceReview: 1,
      effectiveHalfLifeDays: 7,
    });
    const fadingStyle = getVitalityStyle({
      vitality: 55,
      state: 'fading',
      daysSinceReview: 6,
      effectiveHalfLifeDays: 7,
    });
    const decayedStyle = getVitalityStyle({
      vitality: 20,
      state: 'decayed',
      daysSinceReview: 16,
      effectiveHalfLifeDays: 7,
    });

    expect(freshStyle.className).toBe('ink-fresh');
    expect(freshStyle.label).toBe('Canlı');
    expect(fadingStyle.className).toBe('ink-fading');
    expect(fadingStyle.label).toBe('Soluyor');
    expect(decayedStyle.className).toBe('ink-decayed');
    expect(decayedStyle.label).toBe('Silik');
  });
});

describe('sessionEngine', () => {
  it('shuffleArray does not mutate input and preserves items', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];
    const result = shuffleArray(input);
    expect(input).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect([...result].sort()).toEqual([...input].sort());
  });

  it('buildReviewQueue filters non-deleted words for each deck filter', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'new-1', status: 'new', lastReviewedAt: null }),
      makeWord({ id: 'learn-1', status: 'learning', strength: 40 }),
      makeWord({
        id: 'known-fresh',
        status: 'known',
        strength: 100,
        lastReviewedAt: new Date(NOW).toISOString(),
      }),
      makeWord({
        id: 'known-decay',
        status: 'known',
        strength: 100,
        lastReviewedAt: new Date(NOW - 20 * MS_PER_DAY).toISOString(),
      }),
      makeWord({
        id: 'deleted-1',
        status: 'new',
        lastReviewedAt: null,
        deletedAt: new Date(NOW).toISOString(),
      }),
    ];

    expect(buildReviewQueue(words, 'all', 7, NOW).sort()).toEqual([
      'known-decay',
      'known-fresh',
      'learn-1',
      'new-1',
    ]);
    expect(buildReviewQueue(words, 'new', 7, NOW)).toEqual(['new-1']);
    expect(buildReviewQueue(words, 'learning', 7, NOW)).toEqual(['learn-1']);
    expect(buildReviewQueue(words, 'known', 7, NOW).sort()).toEqual([
      'known-decay',
      'known-fresh',
    ]);
    expect(buildReviewQueue(words, 'decay', 7, NOW)).toEqual(['known-decay']);
  });

  it('insertStickyRetry places failed card 2-3 slots ahead without consecutive duplicate with next card', () => {
    const queue = ['w1', 'w2', 'w3', 'w4', 'w5'];
    const updated = insertStickyRetry(queue, 0, 'w1');

    // Does not mutate original
    expect(queue).toEqual(['w1', 'w2', 'w3', 'w4', 'w5']);
    expect(updated).toHaveLength(6);
    expect(updated[1]).toBe('w2'); // never consecutive with w1
    const retryIdx = updated.indexOf('w1', 1);
    expect(retryIdx).toBeGreaterThanOrEqual(2);
    expect(retryIdx).toBeLessThanOrEqual(3);

    // Avoids creating adjacent duplicate with existing item at target slot
    const withRepeat = ['w1', 'w2', 'w1', 'w3', 'w4'];
    const updated2 = insertStickyRetry(withRepeat, 0, 'w1');
    const retryIdx2 = updated2.indexOf('w1', 3);
    expect(retryIdx2).toBeGreaterThanOrEqual(3);
    expect(updated2[retryIdx2 - 1]).not.toBe('w1');

    // Short queue inserts at the end without crashing
    expect(insertStickyRetry(['w1', 'w2'], 0, 'w1')).toEqual(['w1', 'w2', 'w1']);
    expect(insertStickyRetry(['w1'], 0, 'w1')).toEqual(['w1', 'w1']);
  });

  it('computeSprintScore scales combo multiplier up to 5x and rewards speed', () => {
    expect(computeSprintScore(0, 7000)).toEqual({ points: 10, multiplier: 1 });
    expect(computeSprintScore(0, 1500)).toEqual({ points: 16, multiplier: 1 });
    expect(computeSprintScore(2, 3000)).toEqual({ points: 28, multiplier: 2 });
    expect(computeSprintScore(4, 5000)).toEqual({ points: 36, multiplier: 3 });
    expect(computeSprintScore(8, 1000)).toEqual({ points: 80, multiplier: 5 });
    expect(computeSprintScore(20, 1000)).toEqual({ points: 80, multiplier: 5 });
  });
});
