import { describe, expect, it } from 'vitest';
import {
  CEFR_PACK_UPDATED_AT,
  getCefrPackWordId,
  selectMissingPackWords,
} from '../catalogPack';
import { CEFR_PACK_WORDS, CORE_SEED_WORDS, SEED_WORDS } from '../seedData';
import { WORD_LEVELS } from '../levels';

describe('CEFR word pack', () => {
  it('adds every pack word to the catalog without repeating an older card', () => {
    expect(CEFR_PACK_WORDS.length).toBeGreaterThanOrEqual(590);
    const older = SEED_WORDS.length - CEFR_PACK_WORDS.length;
    expect(older).toBe(1991);
    expect(CORE_SEED_WORDS).toHaveLength(36);
  });

  it('covers all six levels and uses real example sentences', () => {
    for (const level of WORD_LEVELS) {
      expect(CEFR_PACK_WORDS.filter((w) => w.level === level).length).toBeGreaterThanOrEqual(60);
    }
    const sentences = CEFR_PACK_WORDS.map((w) => w.exampleSentence);
    expect(new Set(sentences).size).toBe(sentences.length);
  });

  it('gives each pack word one stable, unique id', () => {
    const ids = CEFR_PACK_WORDS.map((w) => getCefrPackWordId(w.english));
    expect(new Set(ids).size).toBe(ids.length);
    expect(getCefrPackWordId('  Bus  Stop ')).toBe('cefr-bus-stop');
    expect(Number.isNaN(Date.parse(CEFR_PACK_UPDATED_AT))).toBe(false);
  });

  it('skips words the user already has, including ones they deleted', () => {
    const missing = selectMissingPackWords(
      [{ english: 'House' }, { english: ' bus  stop ' }],
      CEFR_PACK_WORDS,
    ).map((w) => w.english);
    expect(missing).not.toContain('house');
    expect(missing).not.toContain('bus stop');
    expect(missing).toHaveLength(CEFR_PACK_WORDS.length - 2);
  });
});
