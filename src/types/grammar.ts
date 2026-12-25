import type { WordLevel } from './vocab';

export type GrammarCategory = 'past' | 'future' | 'verbs' | 'adjectives';

export type GrammarStatus = 'new' | 'learning' | 'mastered';

export type GrammarReviewFilter = 'due' | 'decay' | 'all' | 'mastered' | GrammarCategory;

export interface GrammarFormula {
  affirmative: string;
  negative: string;
  question: string;
}

export interface GrammarExample {
  english: string;
  highlight: string;
  turkish: string;
  note?: string;
}

export interface GrammarMistake {
  wrong: string;
  right: string;
  explanation: string;
}

export interface GrammarExercise {
  id: string;
  kind: 'choice' | 'fill' | 'fix';
  prompt: string;
  sentence?: string;
  options?: string[];
  answer: string;
  acceptedAnswers?: string[];
  hint?: string;
  explanation: string;
}

export interface GrammarRule {
  id: string;
  order: number;
  category: GrammarCategory;
  level: WordLevel;
  title: string;
  subtitle: string;
  summary: string;
  whenToUse: string[];
  formula: GrammarFormula;
  signalWords: string[];
  examples: GrammarExample[];
  commonMistake: GrammarMistake;
  tip: string;
  exercises: GrammarExercise[];
}

export interface GrammarProgress {
  ruleId: string;
  status: GrammarStatus;
  strength: number;
  correctCount: number;
  wrongCount: number;
  streak: number;
  lastReviewedAt: string | null;
  lessonReadAt: string | null;
  updatedAt: string;
}

export interface RecordGrammarPracticeParams {
  ruleId: string;
  correct: boolean;
  isStickyRetry?: boolean;
}
