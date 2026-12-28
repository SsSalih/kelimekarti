import { describe, expect, it } from 'vitest';
import type { AppSettings, VocabWord, WordLevel, WordType } from '../../types/vocab';
import {
  WORD_LEVELS,
  WORD_TYPES,
  getLevelOrder,
  getWordTypeOrder,
  isWordLevel,
  isWordType,
} from '../levels';
import {
  CORE_SEED_WORDS,
  SEED_WORDS,
  getMixedSeedWords,
  getSeedWordsByLevel,
  getSeedWordsByLevelAndType,
} from '../seedData';
import { isWordMotif } from '../wordVisuals';
import { buildReviewQueue } from '../sessionEngine';
import { buildBackupJson, parseBackupJson } from '../sync';

interface NodeFsLike {
  statSync: (path: string) => { isFile: () => boolean; size: number };
  readFileSync: {
    (path: string): Uint8Array;
    (path: string, encoding: 'utf8'): string;
  };
}

interface NodePathLike {
  resolve: (...segments: string[]) => string;
}

interface NodeProcessLike {
  cwd: () => string;
}

async function loadNodeModules(): Promise<{
  fs: NodeFsLike;
  path: NodePathLike;
  proc: NodeProcessLike;
}> {
  const fsId = 'node:fs';
  const pathId = 'node:path';
  const processId = 'node:process';
  const [fs, path, proc] = await Promise.all([
    import(/* @vite-ignore */ fsId) as Promise<NodeFsLike>,
    import(/* @vite-ignore */ pathId) as Promise<NodePathLike>,
    import(/* @vite-ignore */ processId) as Promise<NodeProcessLike>,
  ]);
  return { fs, path, proc };
}

const MS_PER_DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T12:00:00Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'umbrella',
    turkish: overrides.turkish ?? 'şemsiye',
    tags: overrides.tags ?? ['Günlük'],
    level: overrides.level,
    wordType: overrides.wordType,
    imageUrl: overrides.imageUrl,
    visualMotif: overrides.visualMotif,
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt:
      overrides.lastReviewedAt === undefined ? null : overrides.lastReviewedAt,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(NOW - 30 * MS_PER_DAY).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(NOW).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('levels, wordTypes, CORE_SEED_WORDS, and full Quizlet SEED_WORDS', () => {
  it('contains all 6 CEFR levels with 6 core illustrated words each (36 total)', () => {
    expect(WORD_LEVELS).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
    expect(WORD_TYPES).toEqual(['term', 'adjective', 'verb', 'adverb', 'connector', 'phrase']);
    expect(CORE_SEED_WORDS).toHaveLength(36);

    for (const level of WORD_LEVELS) {
      const levelWords = CORE_SEED_WORDS.filter((w) => w.level === level);
      expect(levelWords, `Expected 6 core words for level ${level}`).toHaveLength(6);
    }

    expect(isWordLevel('A1')).toBe(true);
    expect(isWordLevel('C2')).toBe(true);
    expect(isWordLevel('D1')).toBe(false);
    expect(getLevelOrder('A1')).toBe(0);
    expect(getLevelOrder('C2')).toBe(5);
    expect(getLevelOrder(undefined)).toBe(99);

    expect(isWordType('term')).toBe(true);
    expect(isWordType('adjective')).toBe(true);
    expect(isWordType('verb')).toBe(true);
    expect(isWordType('noun')).toBe(false);
    expect(getWordTypeOrder('term')).toBe(0);
    expect(getWordTypeOrder('adjective')).toBe(1);
    expect(getWordTypeOrder('verb')).toBe(2);
    expect(getWordTypeOrder(undefined)).toBe(99);
  });

  it('validates all 36 core referenced image assets (local disk assets and clean HTTPS URLs)', async () => {
    const { fs, path, proc } = await loadNodeModules();
    const publicDir = path.resolve(proc.cwd(), 'public');
    const localImagePattern = /^\/word-images\/[a-z0-9-]+\.(jpg|svg)$/;
    const forbiddenExtPattern = /\.(svg|svg\.png|tif|tiff|pdf|djvu|gif)(\?|#|$)/i;
    let jpgCount = 0;
    let httpsCount = 0;
    let svgCount = 0;
    const referencedUrls = new Set<string>();

    for (const word of CORE_SEED_WORDS) {
      const imageUrl = (word.imageUrl ?? '').trim();
      expect(imageUrl.length, `Missing imageUrl for ${word.english}`).toBeGreaterThan(0);

      expect(referencedUrls.has(imageUrl), `Duplicate imageUrl: ${imageUrl}`).toBe(false);
      referencedUrls.add(imageUrl);

      if (imageUrl.startsWith('/word-images/')) {
        expect(imageUrl, `Invalid local imageUrl for ${word.english}`).toMatch(localImagePattern);
        const filePath = path.resolve(publicDir, imageUrl.replace(/^\//, ''));
        const stats = fs.statSync(filePath);
        expect(stats.isFile(), `Expected file at ${filePath}`).toBe(true);

        if (imageUrl.endsWith('.jpg')) {
          jpgCount += 1;
          expect(stats.size).toBeGreaterThan(5 * 1024);
          const buf = fs.readFileSync(filePath);
          expect(buf[0]).toBe(0xff);
          expect(buf[1]).toBe(0xd8);
        } else if (imageUrl.endsWith('.svg')) {
          svgCount += 1;
          expect(stats.size).toBeGreaterThan(1024);
          const text = fs.readFileSync(filePath, 'utf8');
          expect(text).toContain('<svg');
          expect(text).toContain('viewBox="0 0 512 320"');
          expect(text).toContain('</svg>');
          expect(text).not.toMatch(/<text\b/i);
        }
      } else {
        expect(imageUrl, `External imageUrl must be https for ${word.english}`).toMatch(/^https:\/\//);
        expect(imageUrl, `Forbidden external image extension for ${word.english}`).not.toMatch(forbiddenExtPattern);
        httpsCount += 1;
      }
    }

    expect(jpgCount).toBeGreaterThanOrEqual(16);
    expect(jpgCount + httpsCount + svgCount).toBe(36);
  });

  it('validates full merged Quizlet + Curated + Core SEED_WORDS catalog (1991 unique, 100% complete metadata, all 18 subgroups >= 25)', () => {
    expect(SEED_WORDS.length).toBeGreaterThanOrEqual(1990);

    const seenKeys = new Set<string>();
    for (const word of SEED_WORDS) {
      const key = word.english.trim().toLowerCase().replace(/\s+/g, ' ');
      expect(key.length).toBeGreaterThan(0);
      expect(seenKeys.has(key), `Duplicate key in SEED_WORDS: ${key}`).toBe(false);
      seenKeys.add(key);

      expect(word.turkish.trim().length, `Missing turkish for ${key}`).toBeGreaterThan(0);
      expect((word.phonetic ?? '').trim().length, `Missing phonetic for ${key}`).toBeGreaterThan(0);
      expect(word.phonetic ?? '', `Double slash phonetic for ${key}`).not.toContain('//');
      expect(
        (word.exampleSentence ?? '').trim().length,
        `Missing exampleSentence for ${key}`,
      ).toBeGreaterThan(0);
      expect(
        (word.exampleTranslation ?? '').trim().length,
        `Missing exampleTranslation for ${key}`,
      ).toBeGreaterThan(0);
      expect((word.mnemonic ?? '').trim().length, `Missing mnemonic for ${key}`).toBeGreaterThan(0);
      expect(word.tags.length, `Missing tags for ${key}`).toBeGreaterThan(0);
      expect(isWordLevel(word.level)).toBe(true);
      expect(isWordType(word.wordType)).toBe(true);
      expect(Boolean(word.imageUrl) || isWordMotif(word.visualMotif)).toBe(true);
    }

    for (const level of WORD_LEVELS) {
      const byLevel = getSeedWordsByLevel(level);
      expect(byLevel.length, `Level ${level} should be richly populated`).toBeGreaterThanOrEqual(180);
      for (const wt of ['term', 'adjective', 'verb'] as const) {
        const sub = getSeedWordsByLevelAndType(level, wt);
        expect(sub.length, `Level ${level} / ${wt} should have >= 25 words`).toBeGreaterThanOrEqual(25);
      }
    }
  });

  it('getMixedSeedWords returns non-mutating shuffled copies filtered by level and wordType', () => {
    const mixedA1Verbs = getMixedSeedWords('A1', 'verb');
    const sourceA1Verbs = getSeedWordsByLevelAndType('A1', 'verb');
    expect(mixedA1Verbs.length).toBe(sourceA1Verbs.length);
    expect(mixedA1Verbs.every((w) => w.level === 'A1' && w.wordType === 'verb')).toBe(true);
    expect(mixedA1Verbs).not.toBe(sourceA1Verbs);
  });
});

describe('buildReviewQueue level and wordType filtering', () => {
  it('filters correctly by levelFilter and wordTypeFilter combined with status filters', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'a1-term', level: 'A1', wordType: 'term', status: 'learning' }),
      makeWord({ id: 'a1-adj', level: 'A1', wordType: 'adjective', status: 'learning' }),
      makeWord({ id: 'a1-verb', level: 'A1', wordType: 'verb', status: 'learning' }),
      makeWord({ id: 'b2-verb', level: 'B2', wordType: 'verb', status: 'learning' }),
      makeWord({ id: 'b2-verb-known', level: 'B2', wordType: 'verb', status: 'known', lastReviewedAt: new Date(NOW).toISOString() }),
      makeWord({ id: 'a1-deleted', level: 'A1', wordType: 'verb', status: 'learning', deletedAt: new Date(NOW).toISOString() }),
    ];

    expect(buildReviewQueue(words, 'learning', 7, NOW, 'A1', 'all').sort()).toEqual([
      'a1-adj',
      'a1-term',
      'a1-verb',
    ]);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'A1', 'verb')).toEqual(['a1-verb']);
    expect(buildReviewQueue(words, 'all', 7, NOW, 'all', 'verb').sort()).toEqual([
      'a1-verb',
      'b2-verb',
      'b2-verb-known',
    ]);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'B2', 'adjective')).toEqual([]);
  });
});

describe('backup round-trip', () => {
  it('round-trips level, wordType, imageUrl, and visualMotif cleanly', () => {
    const sampleLevels: (WordLevel | undefined)[] = ['A1', 'B2', 'C2', undefined];
    const sampleTypes: (WordType | undefined)[] = ['term', 'adjective', 'verb', undefined];
    const words: VocabWord[] = sampleLevels.map((level, idx) =>
      makeWord({
        id: `backup-${idx}`,
        english: `word-${idx}`,
        turkish: `kelime-${idx}`,
        level,
        wordType: sampleTypes[idx],
        visualMotif: level ? 'travel' : undefined,
        imageUrl: level ? `/word-images/word-${idx}.${idx % 2 === 0 ? 'jpg' : 'svg'}` : undefined,
      }),
    );

    const settings: AppSettings = {
      theme: 'dark',
      fuzzyTolerance: true,
      ttsAutoPlay: false,
      ttsRate: 1,
      ttsAccent: 'en-US',
      decayHalfLifeDays: 7,
      stickyRetryEnabled: true,
      soundEffects: true,
    };

    const json = buildBackupJson(words, [], settings);
    const parsed = parseBackupJson(json);

    expect(parsed.words).toHaveLength(words.length);
    for (let i = 0; i < words.length; i += 1) {
      expect(parsed.words[i].level).toBe(words[i].level);
      expect(parsed.words[i].wordType).toBe(words[i].wordType);
      expect(parsed.words[i].visualMotif).toBe(words[i].visualMotif);
      expect(parsed.words[i].imageUrl).toBe(words[i].imageUrl);
    }

    // Legacy snake_case normalization and invalid enum rejection
    const raw = JSON.parse(json) as { words: Record<string, unknown>[] };
    raw.words.push({
      id: 'legacy-1',
      english: 'legacy',
      turkish: 'miras',
      level: 'Z9',
      word_type: 'verb',
      visual_motif: 'motion',
      image_url: '/word-images/umbrella.jpg',
    });
    const reparsed = parseBackupJson(JSON.stringify(raw));
    const legacy = reparsed.words.find((w) => w.id === 'legacy-1');
    expect(legacy?.level).toBeUndefined();
    expect(legacy?.wordType).toBe('verb');
    expect(legacy?.visualMotif).toBe('motion');
    expect(legacy?.imageUrl).toBe('/word-images/umbrella.jpg');
  });
});
