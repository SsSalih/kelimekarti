import type { RecordReviewOutcome } from '../types/contracts';
import type { EvalResult, VocabWord, WordStatus } from '../types/vocab';
import { parseTimestamp } from './sync';
import { isToLearn } from './wordState';

export const MASTERY_TARGET_COUNT = 3;
export const MASTERY_MIN_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export function evaluateMasteryProgression(
  word: VocabWord,
  result: EvalResult,
  nowIso: string,
  isStickyRetry = false,
): { nextWord: VocabWord; outcome: RecordReviewOutcome } {
  if (result === 'exact' || result === 'close') {
    if (isStickyRetry) {
      const masteryCount = Math.max(0, word.masteryCount ?? 0);
      return {
        nextWord: {
          ...word,
          status: 'learning',
          masteryCount,
          lastMasteryAt: word.lastMasteryAt ?? null,
          strength: Math.min(60, word.strength + 20),
          lastReviewedAt: nowIso,
          progressUpdatedAt: nowIso,
          updatedAt: nowIso,
        },
        outcome: {
          nextStatus: 'learning',
          masteryCount,
          countedDistinctTime: false,
          movedToKnown: false,
        },
      };
    }

    if (word.status === 'known') {
      const masteryCount = Math.max(
        MASTERY_TARGET_COUNT,
        word.masteryCount ?? MASTERY_TARGET_COUNT,
      );
      return {
        nextWord: {
          ...word,
          status: 'known',
          strength: 100,
          streak: word.streak + 1,
          correctCount: word.correctCount + 1,
          masteryCount,
          lastMasteryAt: nowIso,
          lastReviewedAt: nowIso,
          progressUpdatedAt: nowIso,
          updatedAt: nowIso,
        },
        outcome: {
          nextStatus: 'known',
          masteryCount,
          countedDistinctTime: false,
          movedToKnown: false,
        },
      };
    }

    const prevCount = Math.max(0, word.masteryCount ?? 0);
    const prevAtMs = parseTimestamp(word.lastMasteryAt);
    const nowMs = parseTimestamp(nowIso) || Date.now();
    // Words on the to-learn list are drilled on purpose, so every right answer counts there
    const countedDistinctTime =
      isToLearn(word) || prevAtMs === 0 || nowMs - prevAtMs >= MASTERY_MIN_INTERVAL_MS;

    let nextCount: number;
    let movedToKnown: boolean;
    let nextStatus: WordStatus;
    let strength: number;
    let lastMasteryAt: string | null;

    if (countedDistinctTime) {
      nextCount = prevCount + 1;
      movedToKnown = nextCount >= MASTERY_TARGET_COUNT;
      nextStatus = movedToKnown ? 'known' : 'learning';
      strength = movedToKnown ? 100 : Math.min(90, 45 + nextCount * 20);
      lastMasteryAt = nowIso;
    } else {
      nextCount = Math.max(1, prevCount);
      movedToKnown = false;
      nextStatus = 'learning';
      strength = Math.max(word.strength, Math.min(90, 45 + nextCount * 20));
      lastMasteryAt = word.lastMasteryAt ?? nowIso;
    }

    return {
      nextWord: {
        ...word,
        status: nextStatus,
        strength,
        streak: word.streak + 1,
        correctCount: word.correctCount + 1,
        masteryCount: nextCount,
        lastMasteryAt,
        lastReviewedAt: nowIso,
        // The notebook is the user's own collection: only they take words out of it
        ...(movedToKnown && word.learnListAt
          ? { learnListAt: null, listsUpdatedAt: nowIso }
          : {}),
        progressUpdatedAt: nowIso,
        updatedAt: nowIso,
      },
      outcome: {
        nextStatus,
        masteryCount: nextCount,
        countedDistinctTime,
        movedToKnown,
      },
    };
  }

  if (result === 'wrong') {
    const masteryCount = isToLearn(word) ? Math.max(0, (word.masteryCount ?? 0) - 1) : 0;
    return {
      nextWord: {
        ...word,
        status: 'learning',
        streak: 0,
        wrongCount: word.wrongCount + 1,
        strength: Math.max(15, word.strength - 35),
        masteryCount,
        lastMasteryAt: masteryCount > 0 ? word.lastMasteryAt : null,
        lastReviewedAt: nowIso,
        // A learned word that slipped has to be learned again
        ...(word.status === 'known' ? { learnListAt: nowIso, listsUpdatedAt: nowIso } : {}),
        progressUpdatedAt: nowIso,
        updatedAt: nowIso,
      },
      outcome: {
        nextStatus: 'learning',
        masteryCount,
        countedDistinctTime: false,
        movedToKnown: false,
      },
    };
  }

  // skipped
  const masteryCount = Math.max(0, word.masteryCount ?? 0);
  return {
    nextWord: {
      ...word,
      lastReviewedAt: nowIso,
      progressUpdatedAt: nowIso,
      updatedAt: nowIso,
    },
    outcome: {
      nextStatus: word.status,
      masteryCount,
      countedDistinctTime: false,
      movedToKnown: false,
    },
  };
}
