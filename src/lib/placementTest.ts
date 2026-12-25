import type { VocabWord, WordLevel } from '../types/vocab';
import { WORD_LEVELS } from './levels';
import { buildMcqChoices, normalizeEnglishAnswer, type McqChoice } from './practiceModes';
import { isReviewableWord, shuffleArray } from './sessionEngine';

export interface PlacementQuestion {
  id: string;
  wordId: string;
  level: WordLevel;
  english: string;
  phonetic?: string;
  choices: McqChoice[];
}

export interface PlacementLevelBreakdown {
  level: WordLevel;
  correct: number;
  total: number;
  passed: boolean;
}

export interface PlacementResult {
  totalCorrect: number;
  totalQuestions: number;
  recommendedLevel: WordLevel;
  breakdown: PlacementLevelBreakdown[];
}

export function buildPlacementQuestions(
  words: readonly VocabWord[],
  perLevel = 2,
): PlacementQuestion[] {
  const reviewable = words.filter((w) => isReviewableWord(w) && w.turkish.trim().length > 0);
  const questions: PlacementQuestion[] = [];

  for (const level of WORD_LEVELS) {
    const levelPool = reviewable.filter((w) => w.level === level);
    const uniqueByEn: VocabWord[] = [];
    const seen = new Set<string>();
    for (const word of shuffleArray(levelPool)) {
      const key = normalizeEnglishAnswer(word.english);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      uniqueByEn.push(word);
      if (uniqueByEn.length >= perLevel) break;
    }

    for (const word of uniqueByEn) {
      const choices = buildMcqChoices(word, reviewable, 4);
      if (choices.length < 2) continue;
      questions.push({
        id: `pt-${level}-${word.id}`,
        wordId: word.id,
        level,
        english: word.english,
        phonetic: word.phonetic,
        choices,
      });
    }
  }

  return questions;
}

export function scorePlacementTest(
  questions: readonly PlacementQuestion[],
  answersByQuestionId: Readonly<Record<string, string | null>>,
): PlacementResult {
  const buckets = new Map<WordLevel, { correct: number; total: number }>();
  for (const level of WORD_LEVELS) {
    buckets.set(level, { correct: 0, total: 0 });
  }

  let totalCorrect = 0;

  for (const q of questions) {
    const bucket = buckets.get(q.level);
    if (!bucket) continue;
    bucket.total += 1;

    const chosenId = answersByQuestionId[q.id];
    const isCorrect =
      typeof chosenId === 'string' && q.choices.some((c) => c.id === chosenId && c.isCorrect);
    if (isCorrect) {
      bucket.correct += 1;
      totalCorrect += 1;
    }
  }

  const breakdown: PlacementLevelBreakdown[] = WORD_LEVELS.map((level) => {
    const b = buckets.get(level)!;
    const passed =
      b.total > 0 && (b.total <= 2 ? b.correct === b.total : b.correct / b.total >= 0.7);
    return {
      level,
      correct: b.correct,
      total: b.total,
      passed,
    };
  });

  // First CEFR level that is NOT passed becomes the recommended starting level.
  let recommendedLevel: WordLevel = 'A1';
  const tested = breakdown.filter((b) => b.total > 0);
  if (tested.length > 0) {
    const firstFailed = tested.find((b) => !b.passed);
    recommendedLevel = firstFailed ? firstFailed.level : 'C2';
  }

  return {
    totalCorrect,
    totalQuestions: questions.length,
    recommendedLevel,
    breakdown,
  };
}
