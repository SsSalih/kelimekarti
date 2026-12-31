import { describe, expect, it } from 'vitest';
import extras from '../../data/wordExtras.json';
import { SEED_WORDS } from '../seedData';
import { getOtherMeanings } from '../wordExtras';

const entries = Object.entries(extras as unknown as Record<string, string[]>);

describe('other meanings', () => {
  it('gives the Turkish words an English word also stands for', () => {
    expect(getOtherMeanings('tired', 'yorgun')).toEqual(
      expect.arrayContaining(['bitkin', 'bıkkın']),
    );
  });

  it('finds a word whatever its letter case and spacing', () => {
    expect(getOtherMeanings('  Book ')).toContain('kitap');
  });

  it('leaves out meanings the card already shows', () => {
    expect(getOtherMeanings('book', 'Kitap; rezervasyon')).not.toContain('kitap');
  });

  it('gives an empty list for a word with a single common equivalent', () => {
    expect(getOtherMeanings('cat', 'kedi')).toEqual([]);
  });

  it('returns null for unknown words, including object property names', () => {
    for (const word of ['qwertyish', 'constructor', '']) {
      expect(getOtherMeanings(word)).toBeNull();
    }
  });

  it('describes every catalog word, without empty or repeated meanings', () => {
    const catalog = new Set(
      SEED_WORDS.map((word) => word.english.trim().toLowerCase().replace(/\s+/g, ' ')),
    );
    expect(new Set(entries.map(([word]) => word))).toEqual(catalog);
    expect(
      entries.filter(
        ([, list]) =>
          list.some((m) => !m.trim()) || new Set(list).size !== list.length,
      ),
    ).toEqual([]);
  });
});
