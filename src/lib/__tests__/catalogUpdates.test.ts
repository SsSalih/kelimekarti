import { describe, expect, it } from 'vitest';
import updates from '../../data/catalogUpdates.json';
import { enrichWithSeedMeta, refreshSyncedCatalogContent } from '../../context/VocabContext';
import type { VocabWord } from '../../types/vocab';
import { applyCatalogRenames, isFillerMnemonic, isMisspelledCatalogCard } from '../catalogUpdates';
import { SEED_WORDS } from '../seedData';
import { NO_PHOTO, hasPhoto } from '../wordVisuals';

const NOW = '2026-12-28T00:00:00.000Z';
const OLD = '2026-12-01T00:00:00.000Z';
const card = (id: string, english: string, turkish: string, extra: Partial<VocabWord> = {}) =>
  ({
    id,
    english,
    turkish,
    tags: [],
    status: 'learning',
    correctCount: 0,
    wrongCount: 0,
    updatedAt: OLD,
    deletedAt: null,
    ...extra,
  }) as unknown as VocabWord;
const seedOf = (english: string) => SEED_WORDS.find((item) => item.english === english)!;
const enfore = updates.renames.enfore;

describe('catalog corrections', () => {
  it('renames a misspelled card without making it look newly edited', () => {
    const [renamed] = applyCatalogRenames([card('1', 'energic', 'enerjik', { status: 'known' })], NOW);
    expect(renamed).toMatchObject({ id: '1', english: 'energetic', status: 'known', updatedAt: OLD });
  });

  it('keeps the copy with more progress when both spellings exist', () => {
    const plain = applyCatalogRenames(
      [card('1', 'Enfore', enfore.turkish), card('2', 'Enforce', enfore.turkish)],
      NOW,
    );
    expect(plain.map((word) => [word.english, word.deletedAt])).toEqual([
      ['Enfore', NOW],
      ['Enforce', null],
    ]);

    const learned = applyCatalogRenames(
      [
        card('1', 'Enfore', enfore.turkish, { status: 'known', phonetic: '/enfor/' }),
        card('2', 'Enforce', 'uygulatmak', { phonetic: '/ɪnˈfɔːrs/' }),
      ],
      NOW,
    );
    expect(learned.map((word) => [word.english, word.deletedAt])).toEqual([
      ['enforce', null],
      ['Enforce', NOW],
    ]);
    expect(learned[0]).toMatchObject({
      status: 'known',
      turkish: 'uygulatmak',
      phonetic: '/ɪnˈfɔːrs/',
    });
  });

  it("does not touch the user's own card that only shares the spelling", () => {
    const own = [card('1', 'single', 'bekâr')];
    expect(applyCatalogRenames(own, NOW)).toBe(own);
  });

  it('replaces old catalog texts but not texts the user wrote', () => {
    const seed = seedOf('apple');
    const old = card('1', 'apple', seed.turkish, {
      wordType: 'verb',
      phonetic: updates.previous.apple.phonetic,
      mnemonic: 'Kısa bağlam ipucu: "apple" geçtiğinde aklına doğrudan "elma" gelsin.',
    });
    expect(enrichWithSeedMeta(old, seed)).toMatchObject({
      wordType: 'term',
      phonetic: seed.phonetic,
      mnemonic: seed.mnemonic,
      updatedAt: OLD,
    });

    const own = { ...old, phonetic: '/epıl/', mnemonic: 'Dedemin bahçesi', turkish: 'elma (kırmızı)' };
    expect(enrichWithSeedMeta(own, seed)).toMatchObject({
      phonetic: '/epıl/',
      mnemonic: 'Dedemin bahçesi',
      turkish: 'elma (kırmızı)',
    });
  });

  it('corrects a misspelled copy that comes back after the other one was deleted', () => {
    const [word] = refreshSyncedCatalogContent(
      [
        card('1', 'Enfore', enfore.turkish, { status: 'known', phonetic: updates.removed.enforce.phonetic }),
        card('2', 'Enforce', enfore.turkish, { deletedAt: NOW }),
      ],
      [],
    );
    expect(word).toMatchObject({
      english: 'enforce',
      status: 'known',
      phonetic: seedOf('enforce').phonetic,
    });
  });

  it('corrects cards that arrive from a server with the old catalog', () => {
    const [word] = refreshSyncedCatalogContent([card('1', 'dissapoint', 'hayal kırıklığına uğramak')], []);
    expect(word).toMatchObject({ english: 'disappoint', turkish: 'hayal kırıklığına uğratmak' });
  });
});

describe('catalog spelling and pictures', () => {
  it('follows the catalog when only the capital letters changed', () => {
    const seed = seedOf('abandon');
    const next = enrichWithSeedMeta(card('1', 'Abandon', 'Terk etmek', { turkish: seed.turkish.toUpperCase() }), seed);
    expect(next).toMatchObject({ english: 'abandon', updatedAt: OLD });
  });

  it('moves a second spelling onto the card that stayed', () => {
    const [word] = refreshSyncedCatalogContent([card('1', 'yoghurt', updates.renames.yoghurt.turkish)], []);
    expect(word.english).toBe('yogurt');
  });

  it('takes a photo that does not fit off a card, but never one the user chose', () => {
    const seed = SEED_WORDS.find((item) => item.imageUrl === NO_PHOTO)!;
    const old = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Old.jpg/500px-Old.jpg';
    expect(enrichWithSeedMeta(card('1', seed.english, seed.turkish, { imageUrl: old }), seed)?.imageUrl).toBe(NO_PHOTO);
    const own = 'https://my-cdn.example.com/custom.jpg';
    const kept = enrichWithSeedMeta(card('1', seed.english, seed.turkish, { imageUrl: own }), seed);
    expect(kept?.imageUrl).toBe(own);
  });
});

describe('catalog quality', () => {
  it('writes headwords and meanings in lower case unless they are names or phrases', () => {
    const capitals = SEED_WORDS.filter(
      (word) => !/\s/.test(word.english) && word.wordType !== 'phrase' && /^[A-Z]/.test(word.english),
    ).map((word) => word.english);
    expect(capitals.filter((word) => !/(day|ber|ary)$|^(I|March|April|May|June|July|August|T-shirt|Christmas|Bible|Congress|Catholic|Roman|Democrat|Pope|Arctic|Thanksgiving|Holocaust)$/.test(word))).toEqual([]);
  });

  it('never shows the same photo or sentence on many cards', () => {
    const photos = new Map<string, number>();
    const sentences = new Set<string>();
    for (const word of SEED_WORDS) {
      if (hasPhoto(word.imageUrl)) photos.set(word.imageUrl, (photos.get(word.imageUrl) ?? 0) + 1);
      const sentence = word.exampleTranslation!.toLocaleLowerCase('tr');
      expect(sentences.has(sentence), word.english).toBe(false);
      sentences.add(sentence);
    }
    expect([...photos].filter(([, count]) => count > 3)).toEqual([]);
  });

  const syllables = (phonetic: string) => (phonetic.match(/[aeiouæɑɒɔəɛɜɪʊʌː]+/g) ?? []).length;

  it('has a real hint and a plausible pronunciation on every card', () => {
    const bad = SEED_WORDS.filter(
      (word) =>
        isFillerMnemonic(word.mnemonic) ||
        !/^\/[^/]+\/$/.test(word.phonetic ?? '') ||
        /[cqxy]|undefined|([^lɪ])\1/.test(word.phonetic!.replace(/[ .ˈˌ]/g, (c) => (c === ' ' ? ' ' : '|'))),
    );
    expect(bad.map((word) => `${word.english} ${word.phonetic}`)).toEqual([]);

    const unstressed = SEED_WORDS.filter(
      (word) => !word.english.includes(' ') && syllables(word.phonetic!) > 1 && !word.phonetic!.includes('ˈ'),
    );
    expect(unstressed.map((word) => `${word.english} ${word.phonetic}`)).toEqual([]);
  });

  it('spells headwords with English letters, once each, and marks verbs as verbs', () => {
    expect(SEED_WORDS.filter((word) => /[^\x20-\x7e]/.test(word.english))).toEqual([]);
    // "single" and "self" are words of their own now, but the old half-word cards must not return
    expect(SEED_WORDS.filter((word) => isMisspelledCatalogCard(word))).toEqual([]);
    const notVerbs = SEED_WORDS.filter(
      (word) => word.wordType === 'verb' && !/m[ae]k(?![a-zçğıöşü])/i.test(word.turkish),
    );
    expect(notVerbs.map((word) => word.english)).toEqual([]);
  });
});
