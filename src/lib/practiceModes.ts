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
  | 'speaking'
  | 'mixed'
  | 'mcq_reverse'
  | 'listen_choice'
  | 'cloze'
  | 'cloze_choice'
  | 'scramble'
  | 'sentence_order'
  | 'sentence_dictation'
  | 'match_audio';

/** Every exercise type, grouped for the picker. */
export const PRACTICE_TYPE_GROUPS: ReadonlyArray<{
  title: string;
  types: readonly PracticeExerciseType[];
}> = [
  { title: 'Karma', types: ['mixed'] },
  { title: 'Yazma', types: ['en_to_tr', 'tr_to_en', 'scramble'] },
  { title: 'Test', types: ['mcq', 'mcq_reverse'] },
  { title: 'Eşleştirme', types: ['match', 'match_audio'] },
  { title: 'Dinleme', types: ['dictation', 'listen_choice', 'sentence_dictation'] },
  { title: 'Cümle', types: ['cloze', 'cloze_choice', 'sentence_order'] },
  { title: 'Konuşma', types: ['speaking'] },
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
    shortLabel: 'EN → TR Test',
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
  mixed: {
    label: 'Karışık Test',
    shortLabel: 'Karışık Test',
    description: 'Her soruda tür değişir: test, dinleme, yazma ve cümle soruları bir arada.',
  },
  mcq_reverse: {
    label: 'TR → EN Çoktan Seçmeli',
    shortLabel: 'TR → EN Test',
    description: 'Türkçe anlamı gör, doğru İngilizce kelimeyi 4 şıktan seç.',
  },
  listen_choice: {
    label: 'Dinle & Seç',
    shortLabel: 'Dinle & Seç',
    description: 'Kelimeyi yalnızca dinle, Türkçe anlamını 4 şıktan seç.',
  },
  cloze: {
    label: 'Boşluğu Doldur',
    shortLabel: 'Boşluğu Doldur',
    description: 'Örnek cümledeki eksik kelimeyi yaz.',
  },
  cloze_choice: {
    label: 'Cümleyi Tamamla',
    shortLabel: 'Cümleyi Tamamla',
    description: 'Örnek cümledeki boşluğa uyan kelimeyi 4 şıktan seç.',
  },
  scramble: {
    label: 'Harfleri Sırala',
    shortLabel: 'Harfleri Sırala',
    description: 'Karışık harflere dokunarak İngilizce kelimeyi oluştur.',
  },
  sentence_order: {
    label: 'Cümle Kur',
    shortLabel: 'Cümle Kur',
    description: 'Karışık kelimeleri sıraya koyup örnek cümleyi kur.',
  },
  sentence_dictation: {
    label: 'Cümleyi Dinle & Yaz',
    shortLabel: 'Cümle Dinle & Yaz',
    description: 'Örnek cümlenin tamamını dinle ve duyduğunu yaz.',
  },
  match_audio: {
    label: 'Dinle & Eşleştir',
    shortLabel: 'Dinle & Eşleştir',
    description: 'Sesleri dinle ve doğru Türkçe karşılıklarıyla eşleştir.',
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
 * Builds up to `count` unique multiple-choice options for `targetWord`: Turkish meanings, or
 * English words when `language` is 'en'. Words sharing a meaning with the target are left out.
 * Prioritizes distractors from the same CEFR level and wordType when available.
 */
export function buildMcqChoices(
  targetWord: VocabWord,
  pool: readonly VocabWord[],
  count = 4,
  language: 'tr' | 'en' = 'tr',
): McqChoice[] {
  const meaningKeys = (turkish: string) => parseAcceptedMeanings(turkish).map(normalizeTurkish);
  const labelOf = (word: VocabWord) =>
    language === 'en' ? word.english.trim() : getPrimaryMeaning(word.turkish);
  const keyOf = (label: string) =>
    language === 'en' ? normalizeEnglishAnswer(label) : normalizeTurkish(label);

  const correctLabel = labelOf(targetWord);
  const targetMeanings = new Set(meaningKeys(targetWord.turkish));
  const usedLabels = new Set<string>([keyOf(correctLabel)]);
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

    const label = labelOf(candidate);
    const norm = keyOf(label);
    if (!label || !norm || usedLabels.has(norm)) continue;
    if (meaningKeys(candidate.turkish).some((key) => targetMeanings.has(key))) continue;

    usedIds.add(candidate.id);
    usedLabels.add(norm);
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
