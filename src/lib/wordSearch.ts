import type { VocabWord } from '../types/vocab';

export type WordMatchKind = 'exact' | 'prefix' | 'contains' | 'turkish';

export interface WordMatchResult {
  word: VocabWord;
  matchKind: WordMatchKind;
  score: number;
}

/**
 * Normalizes an English word/phrase using ASCII lowercase (never Turkish locale)
 * to avoid `I -> ı` folding issues.
 */
export function normalizeEnglishKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Normalizes a Turkish query/meaning using Turkish locale rules.
 */
export function normalizeTurkishQuery(text: string): string {
  return text.trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
}

/**
 * Returns the first non-deleted word whose normalized English text matches exactly.
 */
export function findExactExistingWord(
  words: readonly VocabWord[],
  english: string,
): VocabWord | null {
  const key = normalizeEnglishKey(english);
  if (!key) return null;

  for (const word of words) {
    if (word.deletedAt) continue;
    if (normalizeEnglishKey(word.english) === key) {
      return word;
    }
  }
  return null;
}

/**
 * Searches non-deleted words and ranks matches:
 * exact EN (100) > prefix EN (80) > contains EN (60) > TR exact (50) / prefix (45) / contains (40).
 */
export function findMatchingWords(
  words: readonly VocabWord[],
  query: string,
  limit = 5,
): WordMatchResult[] {
  const trimmed = query.trim();
  if (!trimmed || limit <= 0) return [];

  const enQuery = normalizeEnglishKey(trimmed);
  const trQuery = normalizeTurkishQuery(trimmed);

  // For 1-character queries, return only exact English matches (if any).
  if (enQuery.length < 2) {
    const exactMatches: WordMatchResult[] = [];
    for (const word of words) {
      if (word.deletedAt) continue;
      if (normalizeEnglishKey(word.english) === enQuery) {
        exactMatches.push({ word, matchKind: 'exact', score: 100 });
      }
    }
    exactMatches.sort((a, b) =>
      normalizeEnglishKey(a.word.english).localeCompare(
        normalizeEnglishKey(b.word.english),
      ),
    );
    return exactMatches.slice(0, limit);
  }

  const results: WordMatchResult[] = [];

  for (const word of words) {
    if (word.deletedAt) continue;

    const enWord = normalizeEnglishKey(word.english);
    let matchKind: WordMatchKind | null = null;
    let score = 0;

    if (enWord === enQuery) {
      matchKind = 'exact';
      score = 100;
    } else if (enWord.startsWith(enQuery)) {
      matchKind = 'prefix';
      score = 80;
    } else if (enWord.includes(enQuery)) {
      matchKind = 'contains';
      score = 60;
    } else {
      const trWord = normalizeTurkishQuery(word.turkish);
      const meanings = trWord
        .split(/[,;/]/)
        .map((m) => m.trim())
        .filter(Boolean);

      if (trWord === trQuery || meanings.includes(trQuery)) {
        matchKind = 'turkish';
        score = 50;
      } else if (
        trWord.startsWith(trQuery) ||
        meanings.some((m) => m.startsWith(trQuery))
      ) {
        matchKind = 'turkish';
        score = 45;
      } else if (trWord.includes(trQuery)) {
        matchKind = 'turkish';
        score = 40;
      }
    }

    if (matchKind) {
      results.push({ word, matchKind, score });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const lenDiff = a.word.english.length - b.word.english.length;
    if (lenDiff !== 0) return lenDiff;
    return normalizeEnglishKey(a.word.english).localeCompare(
      normalizeEnglishKey(b.word.english),
    );
  });

  return results.slice(0, limit);
}
