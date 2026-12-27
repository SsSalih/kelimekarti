import { describe, expect, it } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import { evaluateMasteryProgression } from '../mastery';
import {
  WORDS_PER_UNIT,
  XP_PER_KNOWN_WORD,
  XP_UNIT_COMPLETION_BONUS,
  buildStudyUnits,
} from '../units';

function makeWord(
  id: string,
  english: string,
  overrides: Partial<VocabWord> = {},
): VocabWord {
  const now = '2026-12-25T10:00:00.000Z';
  return {
    id,
    english,
    turkish: `anlam-${english}`,
    level: 'A1',
    tags: [],
    status: 'learning',
    strength: 70,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

describe('buildStudyUnits', () => {
  it('splits levels into compact Duolingo-style units (A1-1, A1-2...) and computes XP', () => {
    const words: VocabWord[] = [];
    for (let i = 0; i < 20; i += 1) {
      words.push(
        makeWord(`a1-${i}`, `word${i}`, {
          level: 'A1',
          status: i < WORDS_PER_UNIT ? 'known' : 'learning',
          createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
        }),
      );
    }
    words.push(
      makeWord('a2-0', 'bridge', {
        level: 'A2',
        status: 'learning',
        createdAt: new Date(Date.UTC(2026, 11, 2, 0, 0)).toISOString(),
      }),
    );

    const summary = buildStudyUnits(words, WORDS_PER_UNIT);
    expect(summary.unitsByLevel.A1).toHaveLength(2);
    expect(summary.unitsByLevel.A2).toHaveLength(1);

    const u1 = summary.unitsByLevel.A1[0];
    const u2 = summary.unitsByLevel.A1[1];
    const u3 = summary.unitsByLevel.A2[0];

    expect(u1.code).toBe('A1-1');
    expect(u1.totalCount).toBe(15);
    expect(u1.completed).toBe(true);
    expect(u1.state).toBe('completed');
    expect(u1.xpEarned).toBe(15 * XP_PER_KNOWN_WORD + XP_UNIT_COMPLETION_BONUS);

    expect(u2.code).toBe('A1-2');
    expect(u2.totalCount).toBe(5);
    expect(u2.completed).toBe(false);
    expect(u2.state).toBe('current');
    expect(u2.xpEarned).toBe(0);

    expect(u3.code).toBe('A2-1');
    expect(u3.state).toBe('upcoming');

    expect(summary.completedUnitsCount).toBe(1);
    expect(summary.totalUnitsCount).toBe(3);
    expect(summary.totalXp).toBe(15 * XP_PER_KNOWN_WORD + XP_UNIT_COMPLETION_BONUS);
    expect(summary.currentUnit?.code).toBe('A1-2');
  });
});

describe('unit colours', () => {
  const unitOf = (...marks: Array<Partial<VocabWord>>) =>
    buildStudyUnits(marks.map((mark, i) => makeWord(`w${i}`, `word${i}`, mark)));
  const known = { status: 'known' } as const;
  const toLearn = { learnListAt: '2026-12-25T10:00:00.000Z' };

  it('is grey before anything is sorted, orange while learning and green when all are known', () => {
    expect(unitOf({}, {}).allUnits[0]).toMatchObject({ tone: 'untouched', sorted: false });
    expect(unitOf(known, {}).allUnits[0]).toMatchObject({ tone: 'started', sorted: false });
    expect(unitOf(known, toLearn).allUnits[0]).toMatchObject({ tone: 'started', sorted: true });
    expect(unitOf(known, { ...known, ...toLearn }).allUnits[0]).toMatchObject({ tone: 'done', toLearnCount: 0 });
  });

  it('moves on to the next unit once every word of this one is sorted', () => {
    const summary = buildStudyUnits([makeWord('a', 'one', toLearn), makeWord('b', 'two')], 1);
    expect(summary.currentUnit?.words[0].id).toBe('b');
  });
});

describe('Notebook words that are learned', () => {
  it('keeps a word in Kelime Defterim when it is mastered', () => {
    const start = makeWord('w1', 'lantern', {
      inNotebook: true,
      notebookAddedAt: '2026-12-20T10:00:00.000Z',
      masteryCount: 2,
      lastMasteryAt: '2026-12-24T10:00:00.000Z',
      status: 'learning',
    });

    const { nextWord, outcome } = evaluateMasteryProgression(
      start,
      'exact',
      '2026-12-25T10:00:00.000Z',
      false,
    );

    expect(outcome.movedToKnown).toBe(true);
    expect(nextWord.status).toBe('known');
    expect(nextWord.inNotebook).toBe(true);
    expect(nextWord.notebookAddedAt).toBe('2026-12-20T10:00:00.000Z');
  });
});
