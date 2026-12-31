import { describe, expect, it } from 'vitest';
import extras from '../../data/wordExtras.json';
import { SEED_WORDS } from '../seedData';
import { getWordExtras } from '../wordExtras';

const entries = Object.entries(extras as unknown as Record<string, string[][]>);

describe('word extras', () => {
  it('finds a word whatever its letter case and spacing', () => {
    expect(getWordExtras('  Book ').synonyms).toContain('reserve');
    expect(getWordExtras('book').otherMeanings).toContain('kitap');
  });

  it('leaves out meanings the card already shows', () => {
    expect(getWordExtras('book', 'Kitap; rezervasyon').otherMeanings).not.toContain('kitap');
  });

  it('returns nothing for unknown words, including object property names', () => {
    for (const word of ['qwertyish', 'constructor', '']) {
      expect(getWordExtras(word)).toEqual({ synonyms: [], otherMeanings: [] });
    }
  });

  it('only describes catalog words and never lists a word as its own synonym', () => {
    const catalog = new Set(
      SEED_WORDS.map((word) => word.english.trim().toLowerCase().replace(/\s+/g, ' ')),
    );
    expect(entries.filter(([word]) => !catalog.has(word))).toEqual([]);
    expect(entries.filter(([word, [syn]]) => syn.includes(word))).toEqual([]);
    expect(entries.every(([, v]) => v.length === 2 && v.flat().every((t) => t.trim()))).toBe(true);
  });
});
