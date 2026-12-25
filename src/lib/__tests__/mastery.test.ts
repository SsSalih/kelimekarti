import { describe, expect, it } from 'vitest';
import type { AppSettings, VocabWord } from '../../types/vocab';
import {
  MASTERY_MIN_INTERVAL_MS,
  MASTERY_TARGET_COUNT,
  evaluateMasteryProgression,
} from '../mastery';
import {
  buildReviewQueue,
  isReviewableWord,
  isSentenceEntry,
} from '../sessionEngine';
import { buildBackupJson, parseBackupJson } from '../sync';

const BASE_MS = Date.parse('2026-12-25T10:00:00.000Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'umbrella',
    turkish: overrides.turkish ?? 'şemsiye',
    tags: overrides.tags ?? ['Günlük'],
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt: overrides.lastReviewedAt ?? null,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(BASE_MS - 86_400_000).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(BASE_MS).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
    masteryCount: overrides.masteryCount ?? 0,
    lastMasteryAt: overrides.lastMasteryAt ?? null,
  };
}

describe('mastery progression (3 distinct-time correct answers)', () => {
  it('graduates a learning word to known on the 3rd distinct-time correct answer (>= 1h apart)', () => {
    let word = makeWord({ status: 'learning', masteryCount: 0, lastMasteryAt: null });

    const r1 = evaluateMasteryProgression(
      word,
      'exact',
      new Date(BASE_MS).toISOString(),
    );
    expect(r1.outcome).toEqual({
      nextStatus: 'learning',
      masteryCount: 1,
      countedDistinctTime: true,
      movedToKnown: false,
    });
    expect(r1.nextWord.status).toBe('learning');
    expect(r1.nextWord.masteryCount).toBe(1);
    word = r1.nextWord;

    const r2 = evaluateMasteryProgression(
      word,
      'close',
      new Date(BASE_MS + MASTERY_MIN_INTERVAL_MS).toISOString(),
    );
    expect(r2.outcome).toEqual({
      nextStatus: 'learning',
      masteryCount: 2,
      countedDistinctTime: true,
      movedToKnown: false,
    });
    expect(r2.nextWord.status).toBe('learning');
    expect(r2.nextWord.masteryCount).toBe(2);
    word = r2.nextWord;

    const r3 = evaluateMasteryProgression(
      word,
      'exact',
      new Date(BASE_MS + 2 * MASTERY_MIN_INTERVAL_MS + 1000).toISOString(),
    );
    expect(r3.outcome).toEqual({
      nextStatus: 'known',
      masteryCount: MASTERY_TARGET_COUNT,
      countedDistinctTime: true,
      movedToKnown: true,
    });
    expect(r3.nextWord.status).toBe('known');
    expect(r3.nextWord.strength).toBe(100);
  });

  it('does not increment masteryCount when answered again within less than 1 hour', () => {
    const word = makeWord({
      status: 'learning',
      masteryCount: 1,
      lastMasteryAt: new Date(BASE_MS).toISOString(),
    });

    const tooSoon = evaluateMasteryProgression(
      word,
      'exact',
      new Date(BASE_MS + 20 * 60 * 1000).toISOString(),
    );
    expect(tooSoon.outcome).toEqual({
      nextStatus: 'learning',
      masteryCount: 1,
      countedDistinctTime: false,
      movedToKnown: false,
    });
    expect(tooSoon.nextWord.status).toBe('learning');
    expect(tooSoon.nextWord.lastMasteryAt).toBe(word.lastMasteryAt);
  });

  it('does not increment masteryCount on sticky retries', () => {
    const word = makeWord({ status: 'learning', masteryCount: 2, lastMasteryAt: null });

    const sticky = evaluateMasteryProgression(
      word,
      'exact',
      new Date(BASE_MS + 3 * MASTERY_MIN_INTERVAL_MS).toISOString(),
      true,
    );
    expect(sticky.outcome).toEqual({
      nextStatus: 'learning',
      masteryCount: 2,
      countedDistinctTime: false,
      movedToKnown: false,
    });
    expect(sticky.nextWord.status).toBe('learning');
    expect(sticky.nextWord.masteryCount).toBe(2);
  });

  it('resets masteryCount to 0 and demotes to learning on wrong answers', () => {
    const word = makeWord({
      status: 'known',
      masteryCount: 3,
      lastMasteryAt: new Date(BASE_MS).toISOString(),
      streak: 5,
    });

    const wrong = evaluateMasteryProgression(
      word,
      'wrong',
      new Date(BASE_MS + MASTERY_MIN_INTERVAL_MS).toISOString(),
    );
    expect(wrong.outcome).toEqual({
      nextStatus: 'learning',
      masteryCount: 0,
      countedDistinctTime: false,
      movedToKnown: false,
    });
    expect(wrong.nextWord.status).toBe('learning');
    expect(wrong.nextWord.masteryCount).toBe(0);
    expect(wrong.nextWord.lastMasteryAt).toBeNull();
    expect(wrong.nextWord.streak).toBe(0);
  });

  it('keeps an already known word known with refreshed strength 100', () => {
    const word = makeWord({
      status: 'known',
      strength: 62,
      masteryCount: 3,
      lastMasteryAt: new Date(BASE_MS - 5 * 86_400_000).toISOString(),
    });

    const refreshed = evaluateMasteryProgression(
      word,
      'exact',
      new Date(BASE_MS).toISOString(),
    );
    expect(refreshed.outcome.nextStatus).toBe('known');
    expect(refreshed.outcome.movedToKnown).toBe(false);
    expect(refreshed.nextWord.status).toBe('known');
    expect(refreshed.nextWord.strength).toBe(100);
    expect(refreshed.nextWord.masteryCount).toBe(3);
  });
});

describe('sentence filtering in Review queues', () => {
  it('excludes sentences/proverbs and keeps single words and 2-word phrases', () => {
    const excluded = [
      'what are you doing?',
      'A bird in the hand is worth two in the bush',
      'Barking dogs seldom bite.',
      "Don't get me wrong!",
      'As a result',
      'Good for you/ Good job / Well done!',
    ];
    for (const text of excluded) {
      expect(isSentenceEntry(text), `Expected sentence: ${text}`).toBe(true);
      expect(isReviewableWord({ english: text, deletedAt: null })).toBe(false);
    }

    const kept = ['umbrella', 'ice cream', 'break out', 'dark blue', 'resilient'];
    for (const text of kept) {
      expect(isSentenceEntry(text), `Expected word/phrase: ${text}`).toBe(false);
      expect(isReviewableWord({ english: text, deletedAt: null })).toBe(true);
    }

    const words: VocabWord[] = [
      makeWord({ id: 'w-ok-1', english: 'umbrella' }),
      makeWord({ id: 'w-ok-2', english: 'ice cream' }),
      makeWord({ id: 'w-ok-3', english: 'break out' }),
      makeWord({ id: 'w-sent-1', english: 'what are you doing?' }),
      makeWord({ id: 'w-sent-2', english: 'Barking dogs seldom bite.' }),
      makeWord({ id: 'w-sent-3', english: 'As a result' }),
    ];

    expect(buildReviewQueue(words, 'all', 7, BASE_MS).sort()).toEqual([
      'w-ok-1',
      'w-ok-2',
      'w-ok-3',
    ]);
  });
});

describe('mastery backup round-trip', () => {
  it('round-trips masteryCount and lastMasteryAt (camelCase and legacy snake_case)', () => {
    const masteryIso = '2026-12-25T09:00:00.000Z';
    const words: VocabWord[] = [
      makeWord({
        id: 'm-1',
        english: 'lantern',
        turkish: 'fener',
        masteryCount: 2,
        lastMasteryAt: masteryIso,
      }),
    ];
    const settings: AppSettings = {
      theme: 'dark',
      fuzzyTolerance: true,
      ttsAutoPlay: false,
      ttsRate: 0.95,
      ttsAccent: 'en-US',
      decayHalfLifeDays: 7,
      stickyRetryEnabled: true,
      soundEffects: true,
    };

    const json = buildBackupJson(words, [], settings);
    const parsed = parseBackupJson(json);
    expect(parsed.words[0].masteryCount).toBe(2);
    expect(parsed.words[0].lastMasteryAt).toBe(masteryIso);

    const raw = JSON.parse(json) as { words: Record<string, unknown>[] };
    raw.words.push({
      id: 'legacy-m',
      english: 'compass',
      turkish: 'pusula',
      mastery_count: 3,
      last_mastery_at: masteryIso,
    });
    const reparsed = parseBackupJson(JSON.stringify(raw));
    const legacy = reparsed.words.find((w) => w.id === 'legacy-m');
    expect(legacy?.masteryCount).toBe(3);
    expect(legacy?.lastMasteryAt).toBe(masteryIso);
  });
});
