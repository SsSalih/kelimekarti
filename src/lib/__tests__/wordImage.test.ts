import { beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error Plain ESM server module has no TypeScript declaration file
import { buildSearchPlan, scoreImageCandidate } from '../../../server/wordImageService.mjs';
import { buildAutoWordImageUrl, formatImageSourceLabel } from '../wordImageApi';
import { saveServerConfigStorage } from '../serverSync';
import { SEED_WORDS } from '../seedData';
import { enrichWithSeedMeta, shouldUpgradeSeedImage } from '../../context/VocabContext';
import type { VocabWord } from '../../types/vocab';

describe('wordImageService search plan & relevance scoring', () => {
  it('strips leading "to " for verbs and derives context hint from Turkish tags', () => {
    const verbPlan = buildSearchPlan({
      word: 'to begin (starting)',
      wordType: 'verb',
      tags: ['Günlük'],
    });
    expect(verbPlan.cleanWord).toBe('begin');
    expect(verbPlan.queries[0]).toBe('begin');

    const clothingPlan = buildSearchPlan({
      word: 'Sweatshirt',
      wordType: 'term',
      tags: ['Giyim', 'Günlük'],
    });
    expect(clothingPlan.contextHint).toBe('clothing');
    expect(clothingPlan.queries[0]).toBe('Sweatshirt clothing');
    expect(clothingPlan.queries).toContain('Sweatshirt');
  });

  it('extracts searchable content keywords from multi-word phrases', () => {
    const phrasePlan = buildSearchPlan({
      word: 'out of the blue',
      wordType: 'term',
    });
    expect(phrasePlan.cleanWord).toBe('out blue');
    expect(phrasePlan.queries.length).toBeGreaterThan(0);
  });

  it('hard-rejects notebooks, flags, maps, SVGs, disambiguations, and biographies', () => {
    const beginPlan = buildSearchPlan({ word: 'Begin', wordType: 'verb' });

    // Historical notebook scan (the old bad result for "Begin")
    expect(
      scoreImageCandidate(
        {
          url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/1951_Marshall_Islands_notebook_page_132.jpg/480px-notebook.jpg',
          title: 'File:1951 Marshall Islands notebook page 132.jpg',
          source: 'wikimedia',
          width: 480,
          height: 360,
        },
        beginPlan,
      ),
    ).toBe(-1);

    // Biography / politician
    expect(
      scoreImageCandidate(
        {
          url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b1/Menachem_Begin.jpg/480px-Menachem_Begin.jpg',
          title: 'Menachem Begin',
          pageDescription: 'Prime Minister of Israel (1977–1983)',
          source: 'wikipedia',
          width: 480,
          height: 360,
        },
        beginPlan,
      ),
    ).toBe(-1);

    // Disambiguation
    expect(
      scoreImageCandidate(
        {
          url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/Sample.jpg/480px-Sample.jpg',
          title: 'Begin',
          pageDescription: 'Topics referred to by the same term',
          isDisambiguation: true,
          source: 'wikipedia',
          width: 480,
          height: 360,
        },
        beginPlan,
      ),
    ).toBe(-1);

    // Flag and SVG
    expect(
      scoreImageCandidate(
        {
          url: 'https://upload.wikimedia.org/wikipedia/commons/Flag_of_Example.jpg',
          title: 'File:Flag of Example.jpg',
          source: 'wikimedia',
          width: 480,
          height: 300,
        },
        beginPlan,
      ),
    ).toBe(-1);

    expect(
      scoreImageCandidate(
        {
          url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Icon.svg/480px-Icon.svg.png',
          title: 'Icon',
          source: 'wikipedia',
          width: 480,
          height: 360,
        },
        beginPlan,
      ),
    ).toBe(-1);
  });

  it('accepts and ranks clean landscape concept/object photos highly', () => {
    const bananaPlan = buildSearchPlan({
      word: 'Banana',
      wordType: 'term',
      tags: ['Yeme-İçme'],
    });

    const wikiScore = scoreImageCandidate(
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8a/Banana-Single.jpg/480px-Banana-Single.jpg',
        title: 'Banana',
        pageDescription: 'Elongated edible fruit',
        source: 'wikipedia',
        width: 480,
        height: 320,
      },
      bananaPlan,
    );

    const portraitCommonsScore = scoreImageCandidate(
      {
        url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Random_fruit.jpg/300px-Random_fruit.jpg',
        title: 'File:Random fruit stall.jpg',
        source: 'wikimedia',
        width: 300,
        height: 450,
      },
      bananaPlan,
    );

    expect(wikiScore).toBeGreaterThanOrEqual(60);
    expect(wikiScore).toBeGreaterThan(portraitCommonsScore);
  });
});

describe('wordImageApi URL builder', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('builds context-aware v2 image URLs for up to 6-word phrases', () => {
    saveServerConfigStorage({
      serverUrl: 'http://localhost:8080/',
      apiKey: 'secret123',
      enabled: true,
    });

    const url = buildAutoWordImageUrl({
      english: 'break the ice',
      wordType: 'verb',
      tags: ['Deyim', 'İlişkiler', 'Günlük', 'ExtraTag'],
      visualMotif: 'speech',
    });

    expect(url).not.toBeNull();
    const parsed = new URL(url as string);
    expect(parsed.origin).toBe('http://localhost:8080');
    expect(parsed.pathname).toBe('/api/word-image');
    expect(parsed.searchParams.get('v')).toBe('2');
    expect(parsed.searchParams.get('word')).toBe('break the ice');
    expect(parsed.searchParams.get('type')).toBe('verb');
    expect(parsed.searchParams.get('tags')).toBe('Deyim,İlişkiler,Günlük');
    expect(parsed.searchParams.get('motif')).toBe('speech');
    expect(parsed.href).not.toContain('secret123');
  });

  it('returns null when disabled or phrase exceeds 6 words', () => {
    saveServerConfigStorage({
      serverUrl: 'http://localhost:8080',
      apiKey: '',
      enabled: false,
    });
    expect(buildAutoWordImageUrl({ english: 'apple', tags: [] })).toBeNull();

    saveServerConfigStorage({
      serverUrl: 'http://localhost:8080',
      apiKey: '',
      enabled: true,
    });
    expect(
      buildAutoWordImageUrl({
        english: 'one two three four five six seven',
        tags: [],
      }),
    ).toBeNull();
  });

  it('formats source labels cleanly', () => {
    expect(formatImageSourceLabel('wikipedia')).toBe('Wikipedia');
    expect(formatImageSourceLabel('openverse')).toBe('Openverse');
    expect(formatImageSourceLabel('wikimedia')).toBe('Wikimedia');
  });

  it('guarantees 100% of SEED_WORDS have a valid image URL or an explicit no-photo mark', () => {
    const missing: string[] = [];
    const invalid: string[] = [];
    for (const word of SEED_WORDS) {
      const url = (word.imageUrl ?? '').trim();
      if (!url) {
        missing.push(word.english);
        continue;
      }
      if (url === 'none' || url.startsWith('/word-images/')) continue;
      if (!url.startsWith('https://') || /\.(svg|tif|tiff|pdf|djvu|gif)(\?|#|$)/i.test(url)) {
        invalid.push(`${word.english}: ${url}`);
      }
    }
    expect(missing).toEqual([]);
    expect(invalid).toEqual([]);
  });

  it('upgrades superseded local SVG sketches and old auto-seeded URLs while preserving custom uploads', () => {
    expect(
      shouldUpgradeSeedImage('/word-images/harvest.svg', '/word-images/harvest.jpg'),
    ).toBe(true);
    expect(
      shouldUpgradeSeedImage(
        'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3c/Yin_and_Yang_symbol.svg/500px-Yin_and_Yang_symbol.svg.png',
        'https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Watercolor_flower.jpg/500px-Watercolor_flower.jpg',
      ),
    ).toBe(true);
    expect(
      shouldUpgradeSeedImage(
        'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a1/Old.jpg/500px-Old.jpg?utm_source=en.wikipedia.org',
        '/word-images/apple.jpg',
      ),
    ).toBe(true);
    expect(
      shouldUpgradeSeedImage(undefined, '/word-images/apple.jpg'),
    ).toBe(true);

    // Identical URL is a no-op
    expect(
      shouldUpgradeSeedImage('/word-images/apple.jpg', '/word-images/apple.jpg'),
    ).toBe(false);

    // Never overwrite custom data: or blob: uploads or unrelated user URLs
    expect(
      shouldUpgradeSeedImage('data:image/jpeg;base64,/9j/4AAQ', '/word-images/apple.jpg'),
    ).toBe(false);
    expect(
      shouldUpgradeSeedImage('blob:https://example.com/123', '/word-images/apple.jpg'),
    ).toBe(false);
    expect(
      shouldUpgradeSeedImage('https://my-cdn.example.com/custom.jpg', '/word-images/apple.jpg'),
    ).toBe(false);
  });

  it('enrichWithSeedMeta upgrades stale SVG/auto-seeded images without touching updatedAt, while keeping custom uploads', () => {
    const baseWord: VocabWord = {
      id: 'w-1',
      english: 'harvest',
      turkish: 'hasat, mahsul',
      phonetic: '/ˈhɑːr.vɪst/',
      exampleSentence: 'Autumn is the busiest season for the olive harvest.',
      exampleTranslation: 'Sonbahar, zeytin hasadı için en yoğun mevsimdir.',
      mnemonic: 'Har-vest',
      level: 'A2',
      wordType: 'term',
      visualMotif: 'nature',
      imageUrl: '/word-images/harvest.svg',
      tags: ['Doğa'],
      status: 'learning',
      strength: 80,
      correctCount: 1,
      wrongCount: 0,
      streak: 1,
      lastReviewedAt: null,
      nextReviewAt: null,
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
      deletedAt: null,
      inNotebook: false,
      notebookAddedAt: null,
      masteryCount: 0,
      lastMasteryAt: null,
      srsIntervalDays: 0,
      srsEaseFactor: 2.5,
      srsRepetitions: 0,
    };

    const seed = {
      english: 'harvest',
      turkish: 'hasat, mahsul',
      phonetic: '/ˈhɑːr.vɪst/',
      level: 'A2' as const,
      wordType: 'term' as const,
      visualMotif: 'nature',
      imageUrl: '/word-images/harvest.jpg',
      exampleSentence: baseWord.exampleSentence,
      exampleTranslation: baseWord.exampleTranslation,
      mnemonic: baseWord.mnemonic,
      tags: ['Doğa'],
    };

    const upgraded = enrichWithSeedMeta(baseWord, seed);
    expect(upgraded).not.toBeNull();
    expect(upgraded?.imageUrl).toBe('/word-images/harvest.jpg');
    // Sync is last-write-wins on updatedAt: a content upgrade must not look like new progress
    expect(upgraded?.updatedAt).toBe(baseWord.updatedAt);

    // Already upgraded -> no-op
    expect(enrichWithSeedMeta(upgraded as VocabWord, seed)).toBeNull();

    // Custom data: upload -> preserved (no-op)
    const customUploadWord: VocabWord = { ...baseWord, imageUrl: 'data:image/png;base64,iVBORw0KGgo=' };
    expect(enrichWithSeedMeta(customUploadWord, seed)).toBeNull();
  });
});
