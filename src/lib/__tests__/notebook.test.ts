import { describe, expect, it } from 'vitest';
import type { AppSettings, VocabWord } from '../../types/vocab';
import {
  findExactExistingWord,
  findMatchingWords,
  normalizeEnglishKey,
} from '../wordSearch';
import { buildReviewQueue } from '../sessionEngine';
import { buildBackupJson, parseBackupJson } from '../sync';

const NOW = Date.parse('2026-12-25T18:00:00Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'umbrella',
    turkish: overrides.turkish ?? 'şemsiye',
    tags: overrides.tags ?? ['Günlük'],
    level: overrides.level,
    wordType: overrides.wordType,
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt: overrides.lastReviewedAt ?? null,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(NOW - 10_000).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(NOW).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
    inNotebook: overrides.inNotebook ?? false,
    notebookAddedAt: overrides.notebookAddedAt ?? null,
  };
}

describe('wordSearch helper', () => {
  const sampleWords: VocabWord[] = [
    makeWord({ id: '1', english: 'island', turkish: 'ada' }),
    makeWord({ id: '2', english: 'isolate', turkish: 'yalıtmak, izole etmek' }),
    makeWord({ id: '3', english: 'peninsula', turkish: 'yarımada' }),
    makeWord({ id: '4', english: 'Idea', turkish: 'fikir, düşünce' }),
    makeWord({ id: '5', english: 'art', turkish: 'sanat' }),
    makeWord({ id: '6', english: 'artist', turkish: 'sanatçı' }),
    makeWord({ id: '7', english: 'deletedWord', turkish: 'silinmiş', deletedAt: new Date(NOW).toISOString() }),
    makeWord({ id: '8', english: 'I', turkish: 'ben' }),
  ];

  it('normalizes English using ASCII lowercase without Turkish I->ı folding', () => {
    expect(normalizeEnglishKey('  ISLAND  ')).toBe('island');
    expect(normalizeEnglishKey('Ice   Cream')).toBe('ice cream');
    expect(normalizeEnglishKey('I')).toBe('i');
  });

  it('finds exact existing words and excludes soft-deleted items', () => {
    expect(findExactExistingWord(sampleWords, '  IDEA ')?.id).toBe('4');
    expect(findExactExistingWord(sampleWords, 'ISLAND')?.id).toBe('1');
    expect(findExactExistingWord(sampleWords, 'deletedWord')).toBeNull();
    expect(findExactExistingWord(sampleWords, 'nonexistent')).toBeNull();
  });

  it('returns only exact English matches for 1-character queries', () => {
    const matches = findMatchingWords(sampleWords, 'I', 5);
    expect(matches.map((m) => m.word.id)).toEqual(['8']);
    expect(matches[0].matchKind).toBe('exact');

    expect(findMatchingWords(sampleWords, 'a', 5)).toEqual([]);
    expect(findMatchingWords(sampleWords, '   ', 5)).toEqual([]);
  });

  it('ranks exact EN > prefix EN > contains EN > Turkish matches and respects limit', () => {
    const words = [
      makeWord({ id: 'tr-sub', english: 'beacon', turkish: 'deniz feneri ve ışık' }),
      makeWord({ id: 'en-sub', english: 'sunlight', turkish: 'güneş ışığı' }),
      makeWord({ id: 'en-pref-long', english: 'lightweight', turkish: 'hafif' }),
      makeWord({ id: 'en-pref-short', english: 'lighter', turkish: 'çakmak' }),
      makeWord({ id: 'en-exact', english: 'light', turkish: 'ışık' }),
    ];

    const ranked = findMatchingWords(words, 'LIGHT', 5);
    expect(ranked.map((r) => [r.word.id, r.matchKind])).toEqual([
      ['en-exact', 'exact'],
      ['en-pref-short', 'prefix'],
      ['en-pref-long', 'prefix'],
      ['en-sub', 'contains'],
    ]);

    const limited = findMatchingWords(words, 'light', 2);
    expect(limited).toHaveLength(2);
    expect(limited.map((r) => r.word.id)).toEqual(['en-exact', 'en-pref-short']);

    const turkishMatches = findMatchingWords(sampleWords, 'sanat', 5);
    expect(turkishMatches.map((m) => m.word.id)).toEqual(['5', '6']);
    expect(turkishMatches.every((m) => m.matchKind === 'turkish')).toBe(true);
  });

  it('excludes soft-deleted words from matching results', () => {
    expect(findMatchingWords(sampleWords, 'deleted', 5)).toEqual([]);
  });
});

describe('notebook review queue filtering', () => {
  it('filters queue to inNotebook words and combines with level and wordType filters', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'nb-a1-term', level: 'A1', wordType: 'term', inNotebook: true }),
      makeWord({ id: 'nb-a1-verb', level: 'A1', wordType: 'verb', inNotebook: true }),
      makeWord({ id: 'nb-b2-verb', level: 'B2', wordType: 'verb', inNotebook: true }),
      makeWord({ id: 'other-a1-term', level: 'A1', wordType: 'term', inNotebook: false }),
      makeWord({
        id: 'nb-deleted',
        level: 'A1',
        wordType: 'term',
        inNotebook: true,
        deletedAt: new Date(NOW).toISOString(),
      }),
    ];

    expect(buildReviewQueue(words, 'notebook', 7, NOW).sort()).toEqual([
      'nb-a1-term',
      'nb-a1-verb',
      'nb-b2-verb',
    ]);
    expect(buildReviewQueue(words, 'notebook', 7, NOW, 'A1', 'all').sort()).toEqual([
      'nb-a1-term',
      'nb-a1-verb',
    ]);
    expect(buildReviewQueue(words, 'notebook', 7, NOW, 'A1', 'verb')).toEqual([
      'nb-a1-verb',
    ]);
    expect(buildReviewQueue(words, 'notebook', 7, NOW, 'C1', 'all')).toEqual([]);
  });
});

describe('notebook backup round-trip', () => {
  it('round-trips inNotebook and notebookAddedAt including legacy snake_case keys', () => {
    const addedIso = '2026-12-25T15:30:00.000Z';
    const words: VocabWord[] = [
      makeWord({
        id: 'nb-1',
        english: 'kintsugi',
        turkish: 'altınla onarım sanatı',
        inNotebook: true,
        notebookAddedAt: addedIso,
      }),
      makeWord({
        id: 'nb-0',
        english: 'umbrella',
        turkish: 'şemsiye',
        inNotebook: false,
        notebookAddedAt: null,
      }),
    ];

    const settings: AppSettings = {
      theme: 'light',
      fuzzyTolerance: true,
      ttsAutoPlay: false,
      ttsRate: 0.95,
      ttsAccent: 'en-US',
      decayHalfLifeDays: 7,
      stickyRetryEnabled: true,
      soundEffects: true,
    };

    const json = buildBackupJson(words, [], settings);
    const parsed = parseBackupJson(json);

    expect(parsed.words[0].inNotebook).toBe(true);
    expect(parsed.words[0].notebookAddedAt).toBe(addedIso);
    expect(parsed.words[1].inNotebook).toBe(false);
    expect(parsed.words[1].notebookAddedAt).toBeNull();

    const raw = JSON.parse(json) as { words: Record<string, unknown>[] };
    raw.words.push({
      id: 'legacy-nb',
      english: 'compass',
      turkish: 'pusula',
      in_notebook: 1,
      notebook_added_at: addedIso,
    });
    const reparsed = parseBackupJson(JSON.stringify(raw));
    const legacy = reparsed.words.find((w) => w.id === 'legacy-nb');
    expect(legacy?.inNotebook).toBe(true);
    expect(legacy?.notebookAddedAt).toBe(addedIso);
  });
});
