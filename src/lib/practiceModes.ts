import type { EvaluationOutcome, VocabWord } from '../types/vocab';
import {
  damerauLevenshtein,
  normalizeTurkish,
  parseAcceptedMeanings,
} from './evaluator';
import { shuffleArray } from './sessionEngine';

export type PracticeExerciseType =
  | 'en_to_tr'
  | 'tr_to_en'
  | 'mcq'
  | 'dictation'
  | 'match'
  | 'speaking';

export const PRACTICE_EXERCISE_TYPES: readonly PracticeExerciseType[] = [
  'en_to_tr',
  'tr_to_en',
  'mcq',
  'dictation',
  'match',
  'speaking',
];

export const PRACTICE_TYPE_META: Record<
  PracticeExerciseType,
  { label: string; shortLabel: string; description: string }
> = {
  en_to_tr: {
    label: 'EN → TR Yazma',
    shortLabel: 'EN → TR',
    description: 'İngilizce kelimeyi gör, Türkçe anlamını yaz.',
  },
  tr_to_en: {
    label: 'TR → EN Yazma',
    shortLabel: 'TR → EN',
    description: 'Türkçe anlamı gör, İngilizce kelimeyi yaz.',
  },
  mcq: {
    label: '4 Şıklı Çoktan Seçmeli',
    shortLabel: '4 Şıklı Test',
    description: 'Verilen İngilizce kelimenin doğru anlamını 4 şıktan seç.',
  },
  dictation: {
    label: 'Dinle & Yaz',
    shortLabel: 'Dinle & Yaz',
    description: 'Sadece telaffuzu dinle ve duyduğun İngilizce kelimeyi yaz.',
  },
  match: {
    label: 'Eşleştirme Oyunu',
    shortLabel: 'Eşleştirme',
    description: 'İngilizce kelimeleri doğru Türkçe karşılıklarıyla eşleştir.',
  },
  speaking: {
    label: 'Konuşma & Telaffuz',
    shortLabel: 'Konuş & Söyle',
    description: 'Mikrofona İngilizce kelimeyi söyle ve telaffuzunu anında kontrol et.',
  },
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
      if (depth > 0) depth -= 1;
      continue;
    }
    if (depth === 0) result += ch;
  }
  return result;
}

/**
 * Normalizes an English answer using ASCII lowercase (never Turkish locale)
 * to avoid `I -> ı` folding issues.
 */
export function normalizeEnglishAnswer(text: string): string {
  return stripParentheticals(text)
    .toLowerCase()
    .replace(/[\u2018\u2019`´]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .replace(/[-]+/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateEnglishAnswer(
  userInput: string,
  englishTarget: string,
  fuzzyTolerance: boolean,
): EvaluationOutcome {
  const cleanTarget = englishTarget.trim();
  const normalizedInput = normalizeEnglishAnswer(userInput);
  const normalizedTarget = normalizeEnglishAnswer(cleanTarget);

  if (!normalizedInput) {
    return {
      result: 'skipped',
      acceptedMeanings: [cleanTarget],
      distance: Infinity,
    };
  }

  if (normalizedInput === normalizedTarget) {
    return {
      result: 'exact',
      matchedMeaning: cleanTarget,
      acceptedMeanings: [cleanTarget],
      distance: 0,
    };
  }

  const distance = damerauLevenshtein(normalizedInput, normalizedTarget);
  if (fuzzyTolerance) {
    const maxAllowed =
      normalizedTarget.length >= 8 ? 2 : normalizedTarget.length >= 4 ? 1 : 0;
    if (distance <= maxAllowed) {
      return {
        result: 'close',
        matchedMeaning: cleanTarget,
        acceptedMeanings: [cleanTarget],
        distance,
        note: 'Küçük yazım toleransı',
      };
    }
  }

  return {
    result: 'wrong',
    matchedMeaning: cleanTarget,
    acceptedMeanings: [cleanTarget],
    distance,
  };
}

export interface McqChoice {
  id: string;
  label: string;
  isCorrect: boolean;
}

function getPrimaryMeaning(turkish: string): string {
  return parseAcceptedMeanings(turkish)[0] ?? turkish.trim();
}

/**
 * Builds up to `count` unique multiple-choice Turkish meaning options for `targetWord`.
 * Prioritizes distractors from the same CEFR level and wordType when available.
 */
export function buildMcqChoices(
  targetWord: VocabWord,
  pool: readonly VocabWord[],
  count = 4,
): McqChoice[] {
  const correctLabel = getPrimaryMeaning(targetWord.turkish);
  const usedMeanings = new Set<string>([normalizeTurkish(correctLabel)]);
  const usedIds = new Set<string>([targetWord.id]);

  const sameLevelAndType: VocabWord[] = [];
  const sameLevel: VocabWord[] = [];
  const others: VocabWord[] = [];

  for (const w of pool) {
    if (w.deletedAt || w.id === targetWord.id) continue;
    if (targetWord.level && w.level === targetWord.level) {
      if (targetWord.wordType && w.wordType === targetWord.wordType) {
        sameLevelAndType.push(w);
      } else {
        sameLevel.push(w);
      }
    } else {
      others.push(w);
    }
  }

  const candidates = [
    ...shuffleArray(sameLevelAndType),
    ...shuffleArray(sameLevel),
    ...shuffleArray(others),
  ];

  const distractors: McqChoice[] = [];
  for (const candidate of candidates) {
    if (distractors.length >= Math.max(0, count - 1)) break;
    if (usedIds.has(candidate.id)) continue;

    const label = getPrimaryMeaning(candidate.turkish);
    const norm = normalizeTurkish(label);
    if (!label || !norm || usedMeanings.has(norm)) continue;

    usedIds.add(candidate.id);
    usedMeanings.add(norm);
    distractors.push({
      id: candidate.id,
      label,
      isCorrect: false,
    });
  }

  const correctChoice: McqChoice = {
    id: targetWord.id,
    label: correctLabel,
    isCorrect: true,
  };

  return shuffleArray([correctChoice, ...distractors]);
}

export interface MatchItem {
  wordId: string;
  text: string;
}

export interface MatchBoard {
  leftItems: MatchItem[];
  rightItems: MatchItem[];
  totalPairs: number;
}

/**
 * Selects up to `maxPairs` unique English-Turkish pairs and returns independently
 * shuffled left (English) and right (Turkish) columns.
 */
export function buildMatchBoard(
  words: readonly VocabWord[],
  maxPairs = 5,
): MatchBoard {
  const usedEn = new Set<string>();
  const usedTr = new Set<string>();
  const selected: Array<{ wordId: string; en: string; tr: string }> = [];

  for (const w of words) {
    if (selected.length >= maxPairs) break;
    if (w.deletedAt) continue;

    const enKey = normalizeEnglishAnswer(w.english);
    const trLabel = getPrimaryMeaning(w.turkish);
    const trKey = normalizeTurkish(trLabel);
    if (!enKey || !trKey) continue;
    if (usedEn.has(enKey) || usedTr.has(trKey)) continue;

    usedEn.add(enKey);
    usedTr.add(trKey);
    selected.push({
      wordId: w.id,
      en: w.english.trim(),
      tr: trLabel,
    });
  }

  return {
    leftItems: shuffleArray(selected.map((s) => ({ wordId: s.wordId, text: s.en }))),
    rightItems: shuffleArray(selected.map((s) => ({ wordId: s.wordId, text: s.tr }))),
    totalPairs: selected.length,
  };
}
