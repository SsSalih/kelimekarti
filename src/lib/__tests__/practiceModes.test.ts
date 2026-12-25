import { describe, expect, it } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import {
  buildMatchBoard,
  buildMcqChoices,
  evaluateEnglishAnswer,
  normalizeEnglishAnswer,
} from '../practiceModes';

const NOW = '2026-12-25T12:00:00.000Z';

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'bakery',
    turkish: overrides.turkish ?? 'fırın, pastane',
    tags: overrides.tags ?? ['Günlük'],
    level: overrides.level ?? 'A1',
    wordType: overrides.wordType ?? 'term',
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('evaluateEnglishAnswer', () => {
  it('handles exact matches, ASCII I case folding, punctuation, and empty input', () => {
    expect(normalizeEnglishAnswer('  ISLAND!  ')).toBe('island');
    expect(normalizeEnglishAnswer("don't")).toBe("don't");

    expect(evaluateEnglishAnswer('  BAKERY! ', 'bakery', true).result).toBe('exact');
    expect(evaluateEnglishAnswer('ISLAND', 'island', false).result).toBe('exact');
    expect(evaluateEnglishAnswer('   ', 'bakery', true).result).toBe('skipped');
  });

  it('applies fuzzy typo tolerance only when enabled', () => {
    expect(evaluateEnglishAnswer('bakrey', 'bakery', true).result).toBe('close');
    expect(evaluateEnglishAnswer('bakrey', 'bakery', false).result).toBe('wrong');
    expect(evaluateEnglishAnswer('umbrella', 'bakery', true).result).toBe('wrong');
    expect(evaluateEnglishAnswer('cat', 'cot', true).result).toBe('wrong'); // length < 4 => 0 typos
  });
});

describe('buildMcqChoices', () => {
  it('returns 4 unique options with exactly 1 correct answer and avoids duplicate meanings', () => {
    const target = makeWord({ id: 't', english: 'bakery', turkish: 'fırın, pastane', level: 'A1' });
    const pool: VocabWord[] = [
      target,
      makeWord({ id: 'dup', english: 'oven shop', turkish: 'fırın', level: 'A1' }), // duplicate meaning
      makeWord({ id: 'd1', english: 'airport', turkish: 'havalimanı', level: 'A1' }),
      makeWord({ id: 'd2', english: 'bridge', turkish: 'köprü', level: 'A1' }),
      makeWord({ id: 'd3', english: 'forest', turkish: 'orman', level: 'A1' }),
      makeWord({ id: 'd4', english: 'lantern', turkish: 'fener', level: 'B2' }),
    ];

    const choices = buildMcqChoices(target, pool, 4);
    expect(choices).toHaveLength(4);
    expect(choices.filter((c) => c.isCorrect)).toHaveLength(1);
    expect(choices.find((c) => c.isCorrect)?.label).toBe('fırın');

    const labels = choices.map((c) => c.label);
    expect(new Set(labels).size).toBe(4);
    // All 3 distractors should come from same A1 level before B2 fallback
    expect(labels).not.toContain('fener');
  });
});

describe('buildMatchBoard', () => {
  it('creates balanced unique left/right columns up to maxPairs', () => {
    const words: VocabWord[] = [
      makeWord({ id: '1', english: 'bakery', turkish: 'fırın' }),
      makeWord({ id: '2', english: 'airport', turkish: 'havalimanı' }),
      makeWord({ id: '3', english: 'bridge', turkish: 'köprü' }),
      makeWord({ id: '4', english: 'forest', turkish: 'orman' }),
      makeWord({ id: '5', english: 'river', turkish: 'nehir' }),
      makeWord({ id: '6', english: 'mountain', turkish: 'dağ' }),
      makeWord({ id: 'dup', english: 'stream', turkish: 'nehir' }),
    ];

    const board = buildMatchBoard(words, 5);
    expect(board.totalPairs).toBe(5);
    expect(board.leftItems).toHaveLength(5);
    expect(board.rightItems).toHaveLength(5);
    expect(board.leftItems.map((i) => i.wordId).sort()).toEqual(
      board.rightItems.map((i) => i.wordId).sort(),
    );
  });
});
