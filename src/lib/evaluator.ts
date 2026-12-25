import type { EvaluationOutcome } from '../types/vocab';

const DIACRITIC_MAP: Record<string, string> = {
  ş: 's',
  ğ: 'g',
  ü: 'u',
  ö: 'o',
  ç: 'c',
  ı: 'i',
  â: 'a',
  î: 'i',
  û: 'u',
};

function stripParentheticals(text: string): string {
  let result = '';
  let depth = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      if (depth > 0) {
        depth -= 1;
      }
      continue;
    }
    if (depth === 0) {
      result += ch;
    }
  }

  return result;
}

/**
 * Normalizes Turkish text using locale-aware lowercase (`tr-TR`), strips
 * parenthetical notes and punctuation, and collapses whitespace.
 */
export function normalizeTurkish(text: string): string {
  const withoutParens = stripParentheticals(text.normalize('NFC'));
  return withoutParens
    .toLocaleLowerCase('tr-TR')
    .normalize('NFC')
    .replace(/i\u0307/g, 'i')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes Turkish text and folds diacritics to ASCII equivalents.
 */
export function foldTurkishDiacritics(text: string): string {
  return normalizeTurkish(text).replace(
    /[şğüöçıâîû]/g,
    (ch) => DIACRITIC_MAP[ch] ?? ch,
  );
}

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) distance
 * supporting insertions, deletions, substitutions, and adjacent transpositions.
 */
export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0),
  );

  for (let i = 0; i <= lenA; i += 1) {
    dp[i][0] = i;
  }
  for (let j = 0; j <= lenB; j += 1) {
    dp[0][j] = j;
  }

  for (let i = 1; i <= lenA; i += 1) {
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let min = Math.min(
        dp[i - 1][j] + 1, // deletion
        dp[i][j - 1] + 1, // insertion
        dp[i - 1][j - 1] + cost, // substitution
      );

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        min = Math.min(min, dp[i - 2][j - 2] + 1); // transposition
      }

      dp[i][j] = min;
    }
  }

  return dp[lenA][lenB];
}

/**
 * Splits a Turkish target definition on `,`, `;`, or `/` while ignoring
 * separators inside parentheses. Trims, removes empties, and deduplicates.
 */
export function parseAcceptedMeanings(turkish: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < turkish.length; i += 1) {
    const ch = turkish[i];
    if (ch === '(') {
      depth += 1;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (depth === 0 && (ch === ',' || ch === ';' || ch === '/')) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);

  const seen = new Set<string>();
  const meanings: string[] = [];

  for (const raw of parts) {
    const trimmed = raw.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;

    const key = normalizeTurkish(trimmed) || trimmed.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;

    seen.add(key);
    meanings.push(trimmed);
  }

  return meanings;
}

/**
 * Evaluates a user's Turkish answer against one or more accepted meanings.
 */
export function evaluateTurkishAnswer(
  userInput: string,
  turkishTarget: string,
  fuzzyTolerance: boolean,
): EvaluationOutcome {
  const acceptedMeanings = parseAcceptedMeanings(turkishTarget);
  const normalizedInput = normalizeTurkish(userInput);

  if (!normalizedInput) {
    return {
      result: 'skipped',
      acceptedMeanings,
      distance: Infinity,
    };
  }

  // 1. Exact Turkish match (case- and punctuation-insensitive, parentheticals stripped)
  for (const meaning of acceptedMeanings) {
    if (normalizeTurkish(meaning) === normalizedInput) {
      return {
        result: 'exact',
        matchedMeaning: meaning,
        acceptedMeanings,
        distance: 0,
      };
    }
  }

  // 2. Diacritic-folded comparison and edit distances
  const foldedInput = foldTurkishDiacritics(userInput);
  let closestDistance = Infinity;
  let closestMeaning: string | undefined;

  let fuzzyMatch: { meaning: string; distance: number } | null = null;

  for (const meaning of acceptedMeanings) {
    const foldedTarget = foldTurkishDiacritics(meaning);
    if (!foldedTarget) continue;

    if (foldedInput === foldedTarget) {
      if (fuzzyTolerance) {
        return {
          result: 'close',
          matchedMeaning: meaning,
          acceptedMeanings,
          distance: 0,
          note: 'Türkçe harf toleransı',
        };
      }
      closestDistance = 0;
      closestMeaning = meaning;
      continue;
    }

    const distance = damerauLevenshtein(foldedInput, foldedTarget);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestMeaning = meaning;
    }

    if (fuzzyTolerance) {
      const maxAllowed =
        foldedTarget.length >= 8 ? 2 : foldedTarget.length >= 4 ? 1 : 0;
      if (
        distance <= maxAllowed &&
        (!fuzzyMatch || distance < fuzzyMatch.distance)
      ) {
        fuzzyMatch = { meaning, distance };
      }
    }
  }

  if (fuzzyTolerance && fuzzyMatch) {
    return {
      result: 'close',
      matchedMeaning: fuzzyMatch.meaning,
      acceptedMeanings,
      distance: fuzzyMatch.distance,
      note: 'Küçük yazım toleransı',
    };
  }

  return {
    result: 'wrong',
    matchedMeaning: closestMeaning,
    acceptedMeanings,
    distance: closestDistance,
  };
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * Returns a deterministic reveal order for character indices within a word
 * so that letters revealed at earlier steps always remain revealed at later steps.
 */
function buildRevealOrder(length: number): number[] {
  if (length <= 0) return [];
  const order: number[] = [0];
  const seen = new Set<number>([0]);

  const push = (idx: number) => {
    if (idx >= 0 && idx < length && !seen.has(idx)) {
      seen.add(idx);
      order.push(idx);
    }
  };

  // Prefer last letter second for length >= 3, then evenly spaced interiors.
  if (length >= 3) {
    push(length - 1);
  }
  for (let i = 2; i < length; i += 2) {
    push(i);
  }
  for (let i = 1; i < length; i += 2) {
    push(i);
  }

  return order;
}

/**
 * Generates a progressive letter hint for the first accepted Turkish meaning,
 * preserving original display casing, spaces, and punctuation.
 *
 * - Step 0: 0 letters revealed (all letters replaced with `_`)
 * - Step 1: First letter of each word
 * - Step 2: ~40% of letters per word
 * - Step 3: ~70% of letters per word
 * - Step 4+: Full meaning
 */
export function generateProgressiveHint(
  turkishTarget: string,
  revealStep: number,
): string {
  const firstMeaning =
    parseAcceptedMeanings(turkishTarget)[0] ?? turkishTarget.trim();

  if (!firstMeaning) return '';
  if (revealStep >= 4) return firstMeaning;

  const step = Math.max(0, Math.floor(revealStep));

  // Split while preserving whitespace and punctuation tokens
  const tokens = firstMeaning.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) ?? [
    firstMeaning,
  ];

  return tokens
    .map((token) => {
      if (!LETTER_OR_DIGIT.test(token[0] ?? '')) {
        return token;
      }

      const chars = Array.from(token);
      const len = chars.length;
      if (step === 0) {
        return '_'.repeat(len);
      }

      let revealCount = 1;
      if (step === 1) {
        revealCount = 1;
      } else if (step === 2) {
        revealCount = Math.max(1, Math.ceil(len * 0.4));
      } else if (step === 3) {
        revealCount = Math.max(1, Math.ceil(len * 0.7));
      }

      const order = buildRevealOrder(len);
      const revealed = new Set(order.slice(0, Math.min(len, revealCount)));

      return chars.map((ch, idx) => (revealed.has(idx) ? ch : '_')).join('');
    })
    .join('');
}
