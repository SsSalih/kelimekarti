import type { DecayInfo } from '../types/vocab';
import type {
  GrammarExercise,
  GrammarProgress,
  GrammarReviewFilter,
  GrammarRule,
  RecordGrammarPracticeParams,
} from '../types/grammar';
import { DECAY_FADING_THRESHOLD, DECAY_REFRESH_THRESHOLD } from './decay';
import { shuffleArray } from './sessionEngine';

const MS_PER_DAY = 86_400_000;

export type ExerciseKindFilter = 'all' | GrammarExercise['kind'];

export interface GrammarReviewItem {
  rule: GrammarRule;
  exercise: GrammarExercise;
}

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createDefaultGrammarProgress(ruleId: string): GrammarProgress {
  return {
    ruleId,
    status: 'new',
    strength: 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    lessonReadAt: null,
    updatedAt: new Date(0).toISOString(),
  };
}

/**
 * Calculates ink-decay vitality for a grammar rule using the same exponential
 * half-life formula as vocabulary flashcards.
 */
export function calculateGrammarDecay(
  progress: GrammarProgress | undefined,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): DecayInfo {
  const safeBase =
    Number.isFinite(baseHalfLifeDays) && baseHalfLifeDays > 0
      ? baseHalfLifeDays
      : 7;

  if (!progress || progress.status === 'new' || !progress.lastReviewedAt) {
    return {
      vitality: 100,
      state: 'fresh',
      daysSinceReview: null,
      effectiveHalfLifeDays: safeBase,
    };
  }

  const lastReviewedMs = Date.parse(progress.lastReviewedAt);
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
    Number.isFinite(progress.strength) ? progress.strength : 100,
  );

  let effectiveHalfLifeDays: number;
  if (progress.status === 'mastered') {
    const streakBonus = Math.min(Math.max(0, progress.streak), 8) * 0.35;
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
 * True when a `mastered` grammar rule has decayed below DECAY_REFRESH_THRESHOLD (45%).
 */
export function isGrammarNeedsRefresh(
  progress: GrammarProgress | undefined,
  baseHalfLifeDays: number,
  now: number = Date.now(),
): boolean {
  if (!progress || progress.status !== 'mastered') return false;
  return (
    calculateGrammarDecay(progress, baseHalfLifeDays, now).vitality <
    DECAY_REFRESH_THRESHOLD
  );
}

/**
 * Pure state transition for recording a grammar exercise attempt.
 */
export function computeNextGrammarProgress(
  prev: GrammarProgress | undefined,
  params: RecordGrammarPracticeParams,
  nowIso: string = new Date().toISOString(),
): GrammarProgress {
  const base = prev ?? createDefaultGrammarProgress(params.ruleId);

  if (params.correct) {
    if (params.isStickyRetry) {
      return {
        ...base,
        status: base.status === 'mastered' ? 'mastered' : 'learning',
        strength: Math.min(65, base.strength + 20),
        lastReviewedAt: nowIso,
        updatedAt: nowIso,
      };
    }

    const correctCount = base.correctCount + 1;
    const streak = base.streak + 1;
    const mastered = base.status === 'mastered' || (correctCount >= 3 && streak >= 2);

    return {
      ...base,
      status: mastered ? 'mastered' : 'learning',
      strength: 100,
      correctCount,
      streak,
      lastReviewedAt: nowIso,
      updatedAt: nowIso,
    };
  }

  return {
    ...base,
    status: 'learning',
    strength: Math.max(15, base.strength - 35),
    wrongCount: base.wrongCount + 1,
    streak: 0,
    lastReviewedAt: nowIso,
    updatedAt: nowIso,
  };
}

function normalizeGrammarInput(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B\u0060]/g, "'")
    .trim()
    .toLowerCase()
    .replace(/[.?!,;:]+$/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Evaluates a user's answer against the exercise's canonical answer and accepted variants.
 */
export function evaluateGrammarExercise(
  exercise: GrammarExercise,
  userInput: string,
): { correct: boolean; normalizedAnswer: string } {
  const normalized = normalizeGrammarInput(userInput);
  if (!normalized) {
    return { correct: false, normalizedAnswer: '' };
  }

  const candidates = [exercise.answer, ...(exercise.acceptedAnswers ?? [])].map(
    normalizeGrammarInput,
  );
  const correct = candidates.includes(normalized);
  return { correct, normalizedAnswer: normalized };
}

/**
 * Builds a balanced, prioritized retrospective grammar review queue across matching rules.
 */
export function buildGrammarReviewQueue(
  rules: readonly GrammarRule[],
  progressMap: Record<string, GrammarProgress>,
  filter: GrammarReviewFilter,
  baseHalfLifeDays: number,
  now: number = Date.now(),
  maxItems: number = 12,
  kind: ExerciseKindFilter = 'all',
): GrammarReviewItem[] {
  let matched: GrammarRule[];

  switch (filter) {
    case 'due':
      matched = rules.filter((r) => {
        const p = progressMap[r.id];
        return (
          p?.status === 'learning' ||
          isGrammarNeedsRefresh(p, baseHalfLifeDays, now)
        );
      });
      break;
    case 'decay':
      matched = rules.filter((r) =>
        isGrammarNeedsRefresh(progressMap[r.id], baseHalfLifeDays, now),
      );
      break;
    case 'mastered':
      matched = rules.filter((r) => progressMap[r.id]?.status === 'mastered');
      break;
    case 'all': {
      const studied = rules.filter((r) => {
        const p = progressMap[r.id];
        return p && (p.status !== 'new' || p.lessonReadAt !== null);
      });
      matched = studied.length > 0 ? studied : [...rules];
      break;
    }
    default:
      // A level (A1...C2) or a topic
      matched = rules.filter((r) => r.level === filter || r.category === filter);
      break;
  }

  if (matched.length === 0) return [];

  // Prioritize lower vitality and higher wrong count first
  const prioritized = [...matched].sort((a, b) => {
    const pa = progressMap[a.id];
    const pb = progressMap[b.id];
    const va = calculateGrammarDecay(pa, baseHalfLifeDays, now).vitality;
    const vb = calculateGrammarDecay(pb, baseHalfLifeDays, now).vitality;
    if (va !== vb) return va - vb;
    const wa = pa?.wrongCount ?? 0;
    const wb = pb?.wrongCount ?? 0;
    if (wa !== wb) return wb - wa;
    return a.order - b.order;
  });

  // Round-robin pick shuffled exercises across matched rules for balanced coverage
  const pools = prioritized.map((rule) => ({
    rule,
    exercises: shuffleArray(
      kind === 'all' ? rule.exercises : rule.exercises.filter((ex) => ex.kind === kind),
    ),
    cursor: 0,
  }));

  const targetCount = Math.max(1, maxItems);
  const picked: GrammarReviewItem[] = [];
  let addedInPass = true;

  while (picked.length < targetCount && addedInPass) {
    addedInPass = false;
    for (const pool of pools) {
      if (picked.length >= targetCount) break;
      if (pool.cursor < pool.exercises.length) {
        picked.push({
          rule: pool.rule,
          exercise: pool.exercises[pool.cursor],
        });
        pool.cursor += 1;
        addedInPass = true;
      }
    }
  }

  return shuffleArray(picked);
}
