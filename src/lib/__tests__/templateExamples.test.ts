import { describe, expect, it } from 'vitest';
import { enrichWithSeedMeta } from '../../context/VocabContext';
import type { VocabWord } from '../../types/vocab';
import { SEED_WORDS } from '../seedData';
import { isTemplateExample } from '../templateExamples';

const seed = SEED_WORDS.find((item) => item.english === 'until')!;

function storedCard(patch: Partial<VocabWord>): VocabWord {
  return {
    ...(enrichWithSeedMeta(
      { id: 'w1', english: 'Until', turkish: '-e kadar' } as VocabWord,
      seed,
    ) as VocabWord),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

describe('template example sentences', () => {
  it('has no filler sentence left in the catalog, and every card has a translation', () => {
    const left = SEED_WORDS.filter((item) => isTemplateExample(item.english, item.exampleSentence));
    expect(left.map((item) => item.english)).toEqual([]);
    expect(SEED_WORDS.filter((item) => !item.exampleTranslation?.trim())).toEqual([]);
  });

  it('replaces a stored filler sentence together with its translation, once', () => {
    const old = storedCard({
      exampleSentence: 'Until, we continued reading quietly until dusk.',
      exampleTranslation: 'eski çeviri',
    });
    const next = enrichWithSeedMeta(old, seed)!;
    expect(next.exampleSentence).toBe(seed.exampleSentence);
    expect(next.exampleTranslation).toBe(seed.exampleTranslation);
    expect(enrichWithSeedMeta(next, seed)).toBeNull();
  });

  it('keeps a sentence the user wrote or edited', () => {
    const own = storedCard({
      exampleSentence: 'Until, we continued reading quietly until dawn.',
      exampleTranslation: 'benim çevirim',
    });
    expect(enrichWithSeedMeta(own, seed)).toBeNull();
  });
});
