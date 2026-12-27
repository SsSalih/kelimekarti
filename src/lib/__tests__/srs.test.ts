import { describe, expect, it } from 'vitest';
import type { AppSettings, VocabWord } from '../../types/vocab';
import {
  DEFAULT_EASE_FACTOR,
  MIN_EASE_FACTOR,
  MS_PER_DAY,
  computeNextSrs,
  formatIntervalTr,
  formatNextReviewLabel,
  isSrsDue,
  previewSrsIntervals,
} from '../srs';
import { buildStructuredLearningQueue } from '../roadmap';
import { buildBackupJson, parseBackupJson } from '../sync';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'umbrella',
    turkish: overrides.turkish ?? 'şemsiye',
    tags: overrides.tags ?? ['Günlük'],
    level: overrides.level ?? 'A1',
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt: overrides.lastReviewedAt ?? null,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(NOW - MS_PER_DAY).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(NOW).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
    srsIntervalDays: overrides.srsIntervalDays ?? 0,
    srsEaseFactor: overrides.srsEaseFactor ?? DEFAULT_EASE_FACTOR,
    srsRepetitions: overrides.srsRepetitions ?? 0,
  };
}

describe('SM-2 spaced repetition engine', () => {
  it('progresses good ratings through 1 -> 3 -> 7 -> ~18 days', () => {
    let w = makeWord();

    const s1 = computeNextSrs(w, 'good', NOW);
    expect(s1.srsIntervalDays).toBe(1);
    expect(s1.srsRepetitions).toBe(1);
    expect(s1.srsEaseFactor).toBe(2.5);
    expect(s1.nextReviewAt).toBe(new Date(NOW + 1 * MS_PER_DAY).toISOString());

    w = { ...w, ...s1 };
    const s2 = computeNextSrs(w, 'good', Date.parse(s1.nextReviewAt));
    expect(s2.srsIntervalDays).toBe(3);
    expect(s2.srsRepetitions).toBe(2);

    w = { ...w, ...s2 };
    const s3 = computeNextSrs(w, 'good', Date.parse(s2.nextReviewAt));
    expect(s3.srsIntervalDays).toBe(7);
    expect(s3.srsRepetitions).toBe(3);

    w = { ...w, ...s3 };
    const s4 = computeNextSrs(w, 'good', Date.parse(s3.nextReviewAt));
    expect(s4.srsIntervalDays).toBe(18); // Math.round(7 * 2.5)
    expect(s4.srsRepetitions).toBe(4);
  });

  it('increases interval and ease factor on easy ratings', () => {
    const w = makeWord();
    const s1 = computeNextSrs(w, 'easy', NOW);
    expect(s1.srsIntervalDays).toBe(4);
    expect(s1.srsRepetitions).toBe(1);
    expect(s1.srsEaseFactor).toBe(2.65);

    const s2 = computeNextSrs({ ...w, ...s1 }, 'easy', Date.parse(s1.nextReviewAt));
    expect(s2.srsIntervalDays).toBe(7);
    expect(s2.srsRepetitions).toBe(2);
    expect(s2.srsEaseFactor).toBe(2.8);
  });

  it('drops ease factor on hard/again ratings and clamps at MIN_EASE_FACTOR', () => {
    const hardStart = makeWord({ srsEaseFactor: 1.35, srsRepetitions: 2, srsIntervalDays: 3 });
    const h = computeNextSrs(hardStart, 'hard', NOW);
    expect(h.srsEaseFactor).toBe(MIN_EASE_FACTOR);
    expect(h.srsIntervalDays).toBe(4);

    const again = computeNextSrs(
      makeWord({ srsEaseFactor: 2.0, srsRepetitions: 5, srsIntervalDays: 30 }),
      'again',
      NOW,
    );
    expect(again.srsRepetitions).toBe(0);
    expect(again.srsIntervalDays).toBe(1);
    expect(again.srsEaseFactor).toBe(1.8);
  });

  it('formats Turkish intervals, previews, and due labels accurately', () => {
    expect(formatIntervalTr(1)).toBe('1 gün');
    expect(formatIntervalTr(7)).toBe('7 gün');
    expect(formatIntervalTr(60)).toBe('2 ay');
    expect(formatIntervalTr(365)).toBe('1 yıl');

    const preview = previewSrsIntervals(makeWord(), NOW);
    expect(preview.again.days).toBe(1);
    expect(preview.hard.days).toBe(1);
    expect(preview.good.days).toBe(1);
    expect(preview.easy.days).toBe(4);

    expect(isSrsDue(makeWord({ nextReviewAt: null }), NOW)).toBe(false);
    expect(isSrsDue(makeWord({ nextReviewAt: new Date(NOW - 1000).toISOString() }), NOW)).toBe(true);
    expect(isSrsDue(makeWord({ nextReviewAt: new Date(NOW + 1000).toISOString() }), NOW)).toBe(false);

    expect(formatNextReviewLabel(null, NOW)).toBeNull();
    expect(formatNextReviewLabel(new Date(NOW - 5000).toISOString(), NOW)).toBe('Tekrar zamanı!');
    expect(formatNextReviewLabel(new Date(NOW + 3 * 3_600_000).toISOString(), NOW)).toBe('3 saat sonra');
    expect(formatNextReviewLabel(new Date(NOW + 4 * MS_PER_DAY).toISOString(), NOW)).toBe('4 gün sonra');
  });

  it('sorts due SRS queue most-overdue first', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'future', nextReviewAt: new Date(NOW + 2 * MS_PER_DAY).toISOString() }),
      makeWord({ id: 'due-1h', nextReviewAt: new Date(NOW - 3_600_000).toISOString() }),
      makeWord({ id: 'due-3d', nextReviewAt: new Date(NOW - 3 * MS_PER_DAY).toISOString() }),
      makeWord({ id: 'never', nextReviewAt: null }),
      makeWord({ id: 'due-1d', nextReviewAt: new Date(NOW - MS_PER_DAY).toISOString() }),
    ];

    const queue = buildStructuredLearningQueue(words, {
      filter: 'due',
      baseHalfLifeDays: 7,
      now: NOW,
    });
    expect(queue).toEqual(['due-3d', 'due-1d', 'due-1h']);
  });

  it('round-trips SRS fields in JSON backups including legacy snake_case', () => {
    const dueIso = new Date(NOW + 4 * MS_PER_DAY).toISOString();
    const words: VocabWord[] = [
      makeWord({
        id: 'srs-1',
        srsIntervalDays: 4,
        srsEaseFactor: 2.65,
        srsRepetitions: 1,
        nextReviewAt: dueIso,
      }),
    ];
    const settings: AppSettings = {
      theme: 'light',
      fuzzyTolerance: true,
      ttsAutoPlay: false,
      ttsRate: 0.95,
      ttsAccent: 'en-US',
      decayHalfLifeDays: 7,
      stickyRetryEnabled: true,
      soundEffects: true,
      dailyGoalWords: 10,
    };

    const json = buildBackupJson(words, [], settings);
    const parsed = parseBackupJson(json);
    expect(parsed.words[0].srsIntervalDays).toBe(4);
    expect(parsed.words[0].srsEaseFactor).toBe(2.65);
    expect(parsed.words[0].srsRepetitions).toBe(1);
    expect(parsed.words[0].nextReviewAt).toBe(dueIso);

    const raw = JSON.parse(json) as { words: Record<string, unknown>[] };
    raw.words.push({
      id: 'legacy-srs',
      english: 'compass',
      turkish: 'pusula',
      srs_interval_days: 7,
      srs_ease_factor: 2.35,
      srs_repetitions: 3,
    });
    const reparsed = parseBackupJson(JSON.stringify(raw));
    const legacy = reparsed.words.find((w) => w.id === 'legacy-srs');
    expect(legacy?.srsIntervalDays).toBe(7);
    expect(legacy?.srsEaseFactor).toBe(2.35);
    expect(legacy?.srsRepetitions).toBe(3);
  });
});

describe('answers before the review day', () => {
  const noon = new Date(2026, 11, 25, 12, 0, 0).getTime();
  const next = (word: Parameters<typeof computeNextSrs>[0], rating: Parameters<typeof computeNextSrs>[1], at: number) => ({
    ...word,
    ...computeNextSrs(word, rating, at),
  });

  it('moves the interval at most once a day, however often the word is answered', () => {
    const once = next(makeWord(), 'good', noon);
    const again = next(next(once, 'good', noon + 3_600_000), 'easy', noon + 7_200_000);
    expect(again).toEqual(once);
    expect(once.srsIntervalDays).toBe(1);
  });

  it('accepts the answer on the review day even at an earlier hour', () => {
    const once = next(makeWord(), 'good', noon);
    const nextMorning = next(once, 'good', new Date(2026, 11, 26, 8, 0, 0).getTime());
    expect(nextMorning.srsIntervalDays).toBe(3);
  });

  it('lets a wrong answer bring the word back early, lowering the ease once', () => {
    const grown = makeWord({
      srsIntervalDays: 20,
      srsRepetitions: 4,
      nextReviewAt: new Date(noon + 10 * MS_PER_DAY).toISOString(),
    });
    const missed = next(grown, 'again', noon);
    expect(missed).toMatchObject({ srsIntervalDays: 1, srsRepetitions: 0, srsEaseFactor: 2.3 });
    expect(next(missed, 'again', noon + 60_000).srsEaseFactor).toBe(2.3);
    expect(next(missed, 'good', noon + 60_000).srsRepetitions).toBe(0);
  });
});
