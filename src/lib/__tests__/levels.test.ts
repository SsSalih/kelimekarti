import { describe, expect, it } from 'vitest';
import type { AppSettings, VocabWord, WordLevel } from '../../types/vocab';
import { WORD_LEVELS, getLevelOrder, isWordLevel } from '../levels';
import { SEED_WORDS, getMixedSeedWords, getSeedWordsByLevel } from '../seedData';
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
    imageUrl: overrides.imageUrl,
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

describe('levels and SEED_WORDS', () => {
  it('contains all 6 CEFR levels (A1-C2) with exactly 6 words each (36 total)', () => {
    expect(WORD_LEVELS).toEqual(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
    expect(SEED_WORDS).toHaveLength(36);

    for (const level of WORD_LEVELS) {
      const levelWords = SEED_WORDS.filter((w) => w.level === level);
      expect(levelWords, `Expected 6 words for level ${level}`).toHaveLength(6);
      expect(getSeedWordsByLevel(level)).toEqual(levelWords);
    }

    expect(isWordLevel('A1')).toBe(true);
    expect(isWordLevel('C2')).toBe(true);
    expect(isWordLevel('D1')).toBe(false);
    expect(isWordLevel(undefined)).toBe(false);
    expect(getLevelOrder('A1')).toBe(0);
    expect(getLevelOrder('C2')).toBe(5);
    expect(getLevelOrder(undefined)).toBe(99);
  });

  it('ensures every seed word has unique lowercase english and complete valid metadata', () => {
    const seen = new Set<string>();
    const imagePattern = /^\/word-images\/[a-z0-9-]+\.(jpg|svg)$/;

    for (const word of SEED_WORDS) {
      expect(word.english).toBe(word.english.toLowerCase());
      expect(word.english.trim().length).toBeGreaterThan(0);
      expect(seen.has(word.english), `Duplicate english word: ${word.english}`).toBe(false);
      seen.add(word.english);

      expect(word.turkish.trim().length).toBeGreaterThan(0);
      expect((word.phonetic ?? '').trim().length).toBeGreaterThan(0);
      expect((word.exampleSentence ?? '').trim().length).toBeGreaterThan(0);
      expect((word.exampleTranslation ?? '').trim().length).toBeGreaterThan(0);
      expect((word.mnemonic ?? '').trim().length).toBeGreaterThan(0);
      expect(word.tags.length).toBeGreaterThan(0);
      expect(isWordLevel(word.level)).toBe(true);
      expect(word.imageUrl ?? '').toMatch(imagePattern);
    }
  });

  it('validates all 36 referenced image assets on disk (16 valid JPGs + 20 valid SVGs)', async () => {
    const { fs, path, proc } = await loadNodeModules();
    const publicDir = path.resolve(proc.cwd(), 'public');
    let jpgCount = 0;
    let svgCount = 0;
    const referencedFiles = new Set<string>();

    for (const word of SEED_WORDS) {
      const imageUrl = word.imageUrl;
      expect(imageUrl, `Missing imageUrl for ${word.english}`).toBeTruthy();
      if (!imageUrl) continue;

      expect(referencedFiles.has(imageUrl), `Duplicate imageUrl: ${imageUrl}`).toBe(false);
      referencedFiles.add(imageUrl);

      const filePath = path.resolve(publicDir, imageUrl.replace(/^\//, ''));
      const stats = fs.statSync(filePath);
      expect(stats.isFile(), `Expected file at ${filePath}`).toBe(true);

      if (imageUrl.endsWith('.jpg')) {
        jpgCount += 1;
        expect(stats.size, `${imageUrl} should be > 5 KB`).toBeGreaterThan(5 * 1024);
        const buf = fs.readFileSync(filePath);
        expect(buf[0], `${imageUrl} magic byte 0`).toBe(0xff);
        expect(buf[1], `${imageUrl} magic byte 1`).toBe(0xd8);
      } else if (imageUrl.endsWith('.svg')) {
        svgCount += 1;
        expect(stats.size, `${imageUrl} should be > 1 KB`).toBeGreaterThan(1024);
        const text = fs.readFileSync(filePath, 'utf8');
        expect(text, `${imageUrl} should contain <svg`).toContain('<svg');
        expect(text, `${imageUrl} should have viewBox="0 0 512 320"`).toContain(
          'viewBox="0 0 512 320"',
        );
        expect(text, `${imageUrl} should close with </svg>`).toContain('</svg>');
        expect(text, `${imageUrl} should contain zero <text tags`).not.toMatch(/<text\b/i);
      } else {
        throw new Error(`Unexpected image extension for ${imageUrl}`);
      }
    }

    expect(jpgCount).toBe(16);
    expect(svgCount).toBe(20);
    expect(jpgCount + svgCount).toBe(36);
  });

  it('getMixedSeedWords returns non-mutating shuffled copies overall and per level', () => {
    const snapshot = SEED_WORDS.map((w) => w.english);
    const mixedAll = getMixedSeedWords();

    expect(mixedAll).toHaveLength(36);
    expect(mixedAll).not.toBe(SEED_WORDS);
    expect(mixedAll.map((w) => w.english).sort()).toEqual([...snapshot].sort());
    expect(SEED_WORDS.map((w) => w.english)).toEqual(snapshot);

    for (const level of WORD_LEVELS) {
      const levelSource = getSeedWordsByLevel(level);
      const levelSnapshot = levelSource.map((w) => w.english);
      const mixedLevel = getMixedSeedWords(level);

      expect(mixedLevel).toHaveLength(6);
      expect(mixedLevel).not.toBe(levelSource);
      expect(mixedLevel.every((w) => w.level === level)).toBe(true);
      expect(mixedLevel.map((w) => w.english).sort()).toEqual([...levelSnapshot].sort());
    }
  });
});

describe('buildReviewQueue level filtering', () => {
  it('filters correctly by levelFilter combined with status filters and excludes deleted words', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'a1-new', level: 'A1', status: 'new', lastReviewedAt: null }),
      makeWord({ id: 'a1-learn', level: 'A1', status: 'learning', strength: 60 }),
      makeWord({
        id: 'a1-known-fresh',
        level: 'A1',
        status: 'known',
        strength: 100,
        lastReviewedAt: new Date(NOW).toISOString(),
      }),
      makeWord({
        id: 'a1-known-decay',
        level: 'A1',
        status: 'known',
        strength: 100,
        lastReviewedAt: new Date(NOW - 20 * MS_PER_DAY).toISOString(),
      }),
      makeWord({
        id: 'a1-deleted',
        level: 'A1',
        status: 'learning',
        deletedAt: new Date(NOW).toISOString(),
      }),
      makeWord({ id: 'b2-learn', level: 'B2', status: 'learning', strength: 50 }),
      makeWord({
        id: 'b2-known-decay',
        level: 'B2',
        status: 'known',
        strength: 100,
        lastReviewedAt: new Date(NOW - 25 * MS_PER_DAY).toISOString(),
      }),
      makeWord({ id: 'c2-new', level: 'C2', status: 'new', lastReviewedAt: null }),
      makeWord({ id: 'unleveled-learn', status: 'learning' }),
    ];

    expect(buildReviewQueue(words, 'all', 7, NOW, 'A1').sort()).toEqual([
      'a1-known-decay',
      'a1-known-fresh',
      'a1-learn',
      'a1-new',
    ]);
    expect(buildReviewQueue(words, 'new', 7, NOW, 'A1')).toEqual(['a1-new']);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'A1')).toEqual(['a1-learn']);
    expect(buildReviewQueue(words, 'known', 7, NOW, 'A1').sort()).toEqual([
      'a1-known-decay',
      'a1-known-fresh',
    ]);
    expect(buildReviewQueue(words, 'decay', 7, NOW, 'A1')).toEqual(['a1-known-decay']);
    expect(buildReviewQueue(words, 'decay', 7, NOW, 'B2')).toEqual(['b2-known-decay']);
    expect(buildReviewQueue(words, 'decay', 7, NOW, 'all').sort()).toEqual([
      'a1-known-decay',
      'b2-known-decay',
    ]);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'B2')).toEqual(['b2-learn']);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'C2')).toEqual([]);
    expect(buildReviewQueue(words, 'learning', 7, NOW, 'all').sort()).toEqual([
      'a1-learn',
      'b2-learn',
      'unleveled-learn',
    ]);
  });
});

describe('backup round-trip', () => {
  it('buildBackupJson and parseBackupJson round-trip level and imageUrl', () => {
    const sampleLevels: (WordLevel | undefined)[] = ['A1', 'B2', 'C2', undefined];
    const words: VocabWord[] = sampleLevels.map((level, idx) =>
      makeWord({
        id: `backup-${idx}`,
        english: `word-${idx}`,
        turkish: `kelime-${idx}`,
        level,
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
      expect(parsed.words[i].imageUrl).toBe(words[i].imageUrl);
    }

    // Also verifies invalid level is dropped while snake_case image_url is normalized
    const raw = JSON.parse(json) as { words: Record<string, unknown>[] };
    raw.words.push({
      id: 'legacy-1',
      english: 'legacy',
      turkish: 'miras',
      level: 'Z9',
      image_url: '/word-images/umbrella.jpg',
    });
    const reparsed = parseBackupJson(JSON.stringify(raw));
    const legacy = reparsed.words.find((w) => w.id === 'legacy-1');
    expect(legacy).toBeDefined();
    expect(legacy?.level).toBeUndefined();
    expect(legacy?.imageUrl).toBe('/word-images/umbrella.jpg');
  });
});
