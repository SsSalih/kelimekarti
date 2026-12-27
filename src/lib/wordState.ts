import type { VocabWord } from '../types/vocab';

/**
 * A word holds three things that change independently: its content, the lists the user put it on
 * (notebook, to-learn) and the learning progress. Sync used to replace the whole word with the
 * newest copy, so a review on one device erased a notebook mark made on another. The lists and
 * the progress therefore carry their own time and are merged on their own.
 */
const LIST_FIELDS = ['inNotebook', 'notebookAddedAt', 'learnListAt', 'listsUpdatedAt'] as const;
const PROGRESS_FIELDS = [
  'status',
  'strength',
  'correctCount',
  'wrongCount',
  'streak',
  'lastReviewedAt',
  'nextReviewAt',
  'masteryCount',
  'lastMasteryAt',
  'srsIntervalDays',
  'srsEaseFactor',
  'srsRepetitions',
  'progressUpdatedAt',
] as const;

function time(...values: Array<string | null | undefined>): number {
  return Math.max(0, ...values.map((value) => Date.parse(value ?? '') || 0));
}

/** Copies from before these times existed are dated by what they do have. */
export function listsTime(word: VocabWord): number {
  return time(word.listsUpdatedAt, word.notebookAddedAt, word.learnListAt);
}

export function progressTime(word: VocabWord): number {
  return time(word.progressUpdatedAt, word.lastReviewedAt, word.lastMasteryAt);
}

function take(fields: readonly (keyof VocabWord)[], from: VocabWord): Partial<VocabWord> {
  return Object.fromEntries(fields.map((field) => [field, from[field]]));
}

/** The newer copy, with the lists and the progress of whichever copy changed those last. */
export function mergeWordCopies(a: VocabWord, b: VocabWord): VocabWord {
  const [newer, older] = time(a.updatedAt) >= time(b.updatedAt) ? [a, b] : [b, a];
  const lists = listsTime(older) > listsTime(newer);
  const progress = progressTime(older) > progressTime(newer);
  if (!lists && !progress) return newer;
  return {
    ...newer,
    ...(lists ? take(LIST_FIELDS, older) : {}),
    ...(progress ? take(PROGRESS_FIELDS, older) : {}),
  };
}

/** On the to-learn list: picked with "Öğren" and not learned yet. */
export function isToLearn(word: Pick<VocabWord, 'learnListAt' | 'status'>): boolean {
  return Boolean(word.learnListAt) && word.status !== 'known';
}

export const LEARN_GROUPS = [
  { id: 'A', title: 'A Grubu', subtitle: 'Başlangıç ve temel (A1, A2)' },
  { id: 'B', title: 'B Grubu', subtitle: 'Orta (B1, B2)' },
  { id: 'C', title: 'C Grubu', subtitle: 'İleri (C1, C2)' },
] as const;
export type LearnGroupId = (typeof LEARN_GROUPS)[number]['id'];

/** Words without a level belong to A, as in the study units. */
export function learnGroupOf(word: Pick<VocabWord, 'level'>): LearnGroupId {
  const letter = word.level?.[0];
  return letter === 'B' || letter === 'C' ? letter : 'A';
}
