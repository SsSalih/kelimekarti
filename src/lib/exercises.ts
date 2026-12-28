import type { EvaluationOutcome, VocabWord } from '../types/vocab';
import type { PracticeExerciseType } from './practiceModes';
import { evaluateTurkishAnswer } from './evaluator';
import { irregularForms } from './irregularVerbs';
import { evaluateEnglishAnswer, normalizeEnglishAnswer } from './practiceModes';
import { isReviewableWord, shuffleArray } from './sessionEngine';

const MAX_DICTATION_TOKENS = 15;
const MIN_ORDER_TOKENS = 4;
const MAX_ORDER_TOKENS = 15;

/** Types answered by picking one of four options. */
export const CHOICE_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'mcq',
  'mcq_reverse',
  'listen_choice',
  'cloze_choice',
]);

/** Types answered by putting tiles in order. */
export const TILE_TYPES: ReadonlySet<PracticeExerciseType> = new Set(['scramble', 'sentence_order']);

/** Types that ask for a whole sentence. A slip there says little about the word itself. */
export const SENTENCE_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'sentence_order',
  'sentence_dictation',
]);

export const MATCH_TYPES: ReadonlySet<PracticeExerciseType> = new Set(['match', 'match_audio']);

/** What a mixed test draws from, easiest first: recognise, recall, then use in a sentence. */
export const MIXED_TYPES: readonly PracticeExerciseType[] = [
  'mcq',
  'listen_choice',
  'mcq_reverse',
  'cloze_choice',
  'scramble',
  'en_to_tr',
  'dictation',
  'tr_to_en',
  'cloze',
  'sentence_order',
  'sentence_dictation',
];

type SentenceWord = Pick<VocabWord, 'english' | 'exampleSentence' | 'exampleTranslation'>;

export interface Cloze {
  before: string;
  after: string;
  /** The word as it appears in the sentence, which may be inflected. */
  answer: string;
  isBaseForm: boolean;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Regular inflections of a single English word: plays, tried, running, bigger... */
function inflectionPattern(word: string): string {
  const w = escapeRegExp(word);
  const last = word.slice(-1);
  const forms = [`${w}(?:s|es|d|ed|ing|r|er|st|est)`];
  if (last === 'e') forms.push(`${escapeRegExp(word.slice(0, -1))}ing`);
  if (last === 'y') forms.push(`${escapeRegExp(word.slice(0, -1))}(?:ies|ied|ier|iest)`);
  if (/[bdgklmnprt]/.test(last)) forms.push(`${w}${last}(?:ed|ing|er|est)`);
  return forms.join('|');
}

/** Forms of a phrasal verb, whose first word is the one that changes: gave up, taking off... */
function phrasalPattern(phrase: string): string {
  const [verb, ...rest] = phrase.split(/\s+/);
  const heads = [inflectionPattern(verb), ...irregularForms(verb).map(escapeRegExp)].join('|');
  return `(?:${heads})\\s+${rest.map(escapeRegExp).join('\\s+')}`;
}

/** Blanks the word out of its example sentence, or returns null when it does not appear there. */
export function buildCloze(word: SentenceWord): Cloze | null {
  const sentence = word.exampleSentence?.trim() ?? '';
  const target = word.english.trim();
  if (!sentence || !/^[a-z][a-z' -]*$/i.test(target)) return null;

  const bounded = (pattern: string) =>
    new RegExp(`(?<![A-Za-z'-])(?:${pattern})(?![A-Za-z'-])`, 'i').exec(sentence);

  const exact = bounded(escapeRegExp(target).replace(/\s+/g, '\\s+'));
  const match =
    exact ??
    (/^[a-z]{2,}$/i.test(target)
      ? bounded([inflectionPattern(target.toLowerCase()), ...irregularForms(target.toLowerCase())].join('|'))
      : /^[a-z]+( [a-z]+){1,3}$/i.test(target)
        ? bounded(phrasalPattern(target.toLowerCase()))
        : null);
  if (!match) return null;

  const before = sentence.slice(0, match.index);
  const after = sentence.slice(match.index + match[0].length);
  // A sentence that is only the word gives nothing to work with
  if (!/[a-z]/i.test(before + after)) return null;
  return { before, after, answer: match[0], isBaseForm: Boolean(exact) };
}

export function sentenceTiles(sentence: string): string[] {
  return sentence
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/^["“”(]+|[.,!?;:"“”)…]+$/g, ''))
    .filter((token) => /[a-z0-9]/i.test(token));
}

/** Shuffles tiles so they never start out already solved. */
export function shuffleTiles(tiles: readonly string[]): string[] {
  const key = (list: readonly string[]) => list.join(' ').toLowerCase();
  if (new Set(tiles.map((t) => t.toLowerCase())).size < 2) return [...tiles];
  for (let i = 0; i < 12; i += 1) {
    const shuffled = shuffleArray(tiles);
    if (key(shuffled) !== key(tiles)) return shuffled;
  }
  return [...tiles.slice(1), tiles[0]];
}

/** Whether the card has what the exercise needs, such as an example sentence. */
export function supportsExercise(word: VocabWord, type: PracticeExerciseType): boolean {
  switch (type) {
    case 'scramble':
      return /^[a-z]{3,12}$/i.test(word.english.trim());
    case 'cloze':
      return Boolean(word.exampleTranslation && buildCloze(word));
    case 'cloze_choice':
      return Boolean(word.exampleTranslation && buildCloze(word)?.isBaseForm);
    case 'sentence_order': {
      const count = sentenceTiles(word.exampleSentence ?? '').length;
      return Boolean(word.exampleTranslation) && count >= MIN_ORDER_TOKENS && count <= MAX_ORDER_TOKENS;
    }
    case 'sentence_dictation': {
      const count = sentenceTiles(word.exampleSentence ?? '').length;
      return count >= 2 && count <= MAX_DICTATION_TOKENS;
    }
    default:
      return true;
  }
}

/** The closest exercise for cards that lack what `type` needs. */
function fallbackFor(type: PracticeExerciseType): PracticeExerciseType {
  if (type === 'cloze_choice') return 'mcq_reverse';
  if (type === 'sentence_dictation') return 'dictation';
  return 'tr_to_en';
}

/**
 * Chooses the exercise for each card in the queue. In a mixed test every repeat of a word
 * gets a type it has not had yet, and types rotate so the session stays varied.
 */
export function planExerciseTypes(
  queue: readonly VocabWord[],
  selected: PracticeExerciseType,
): PracticeExerciseType[] {
  if (selected !== 'mixed') {
    return queue.map((word) => (supportsExercise(word, selected) ? selected : fallbackFor(selected)));
  }
  const usage = new Map<PracticeExerciseType, number>();
  const seen = new Map<string, Set<PracticeExerciseType>>();
  let previous: PracticeExerciseType | null = null;

  return queue.map((word) => {
    const used = seen.get(word.id) ?? new Set<PracticeExerciseType>();
    const possible = MIXED_TYPES.filter((type) => supportsExercise(word, type));
    const unused = possible.filter((type) => !used.has(type));
    const candidates = unused.length > 0 ? unused : possible;
    const varied = candidates.filter((type) => type !== previous);
    const options = shuffleArray(varied.length > 0 ? varied : candidates);
    const pick = options.reduce((best, type) =>
      (usage.get(type) ?? 0) < (usage.get(best) ?? 0) ? type : best,
    );
    usage.set(pick, (usage.get(pick) ?? 0) + 1);
    used.add(pick);
    seen.set(word.id, used);
    previous = pick;
    return pick;
  });
}

/** Repeats the whole queue in rounds; the same word never comes twice in a row. */
export function repeatQueue(ids: readonly string[], times: number): string[] {
  const out = [...ids];
  for (let round = 1; round < times; round += 1) {
    const next = shuffleArray(ids);
    if (next.length > 1 && next[0] === out[out.length - 1]) {
      next.push(next.shift() as string);
    }
    out.push(...next);
  }
  return out;
}

/** What each round of the to-learn drill asks: recognise, use in a sentence, then write. */
const LEARN_ROUNDS: readonly PracticeExerciseType[] = ['mcq', 'cloze_choice', 'tr_to_en'];

/**
 * The to-learn drill: every word comes back in later rounds, each time a little harder, until it
 * has had the right answers it still needs to count as learned.
 */
export function planLearnSession(
  words: readonly VocabWord[],
  limit: number,
): { ids: string[]; types: PracticeExerciseType[] } {
  const picked = limit > 0 ? words.slice(0, limit) : words;
  const ids: string[] = [];
  const types: PracticeExerciseType[] = [];
  LEARN_ROUNDS.forEach((type, round) => {
    const due = shuffleArray(picked.filter((word) => (word.masteryCount ?? 0) <= round));
    if (due.length > 1 && due[0].id === ids[ids.length - 1]) due.push(due.shift() as VocabWord);
    for (const word of due) {
      ids.push(word.id);
      types.push(supportsExercise(word, type) ? type : 'listen_choice');
    }
  });
  return { ids, types };
}

/** Exactly the given words; when there are too many, the ones not seen for longest. */
export function pickScopedIds(words: readonly VocabWord[], limit: number): string[] {
  if (limit <= 0 || words.length <= limit) return words.map((word) => word.id);
  const lastSeen = (word: VocabWord) => Date.parse(word.lastReviewedAt ?? '') || 0;
  return [...words].sort((a, b) => lastSeen(a) - lastSeen(b)).slice(0, limit).map((word) => word.id);
}

/** Words answered correctly at least once, including the ones already learned. */
export function isStudiedWord(word: VocabWord): boolean {
  return (
    isReviewableWord(word) &&
    (word.status === 'known' || word.correctCount > 0 || (word.masteryCount ?? 0) > 0)
  );
}

/** Studied words for a test: the ones not seen for longest first, then shuffled together. */
export function buildStudiedQueue(words: readonly VocabWord[], limit: number): string[] {
  const lastSeen = (word: VocabWord) => Date.parse(word.lastReviewedAt ?? '') || 0;
  const oldestFirst = shuffleArray(words.filter(isStudiedWord)).sort((a, b) => lastSeen(a) - lastSeen(b));
  const picked = limit > 0 ? oldestFirst.slice(0, limit) : oldestFirst;
  return shuffleArray(picked).map((word) => word.id);
}

export function evaluateClozeAnswer(
  userInput: string,
  cloze: Cloze,
  headword: string,
  fuzzyTolerance: boolean,
): EvaluationOutcome {
  const outcome = evaluateEnglishAnswer(userInput, cloze.answer, fuzzyTolerance);
  if (
    outcome.result !== 'exact' &&
    normalizeEnglishAnswer(userInput) === normalizeEnglishAnswer(headword)
  ) {
    return {
      ...outcome,
      result: 'close',
      note: `Kelime doğru, cümledeki biçimi: ${cloze.answer}`,
    };
  }
  return outcome;
}

/** Typed exercises whose answer is the English word. */
const TYPED_ENGLISH_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'tr_to_en',
  'dictation',
  'speaking',
  'cloze',
]);

/**
 * Tells someone who gave the right word in the wrong language what is asked for. They know the
 * word, so such an answer must not count as a mistake. Returns null for any other answer.
 */
export function getWrongLanguageNotice(
  userInput: string,
  word: Pick<VocabWord, 'english' | 'turkish'>,
  type: PracticeExerciseType,
): string | null {
  if (TYPED_ENGLISH_TYPES.has(type)) {
    // Distance 0 also covers an answer typed without Turkish letters
    return evaluateTurkishAnswer(userInput, word.turkish, true).distance === 0
      ? 'Anlamı doğru, ama bu soruda İngilizcesi isteniyor. Kelimeyi İngilizce yaz.'
      : null;
  }
  if (type === 'en_to_tr') {
    return evaluateEnglishAnswer(userInput, word.english, false).result === 'exact'
      ? 'Bu soruda Türkçe anlamı isteniyor. Kelimenin Türkçesini yaz.'
      : null;
  }
  return null;
}

function comparableTokens(sentence: string): string[] {
  return normalizeEnglishAnswer(sentence).replace(/'/g, '').split(' ').filter(Boolean);
}

function commonSubsequenceLength(a: readonly string[], b: readonly string[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const token of a) {
    const next = [0];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = token === b[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]);
    }
    row = next;
  }
  return row[b.length];
}

/** Grades a whole written sentence; one slip in a sentence of five or more words is "close". */
export function evaluateSentenceAnswer(
  userInput: string,
  sentence: string,
  allowSlips: boolean,
): EvaluationOutcome {
  const expected = comparableTokens(sentence);
  const given = comparableTokens(userInput);
  const base = { acceptedMeanings: [sentence], matchedMeaning: sentence };
  if (given.length === 0) return { ...base, result: 'skipped', distance: Infinity };

  const longest = Math.max(expected.length, given.length);
  const distance = longest - commonSubsequenceLength(expected, given);
  if (distance === 0) return { ...base, result: 'exact', distance };
  if (allowSlips && distance / longest <= 0.2) {
    return { ...base, result: 'close', distance, note: 'Cümlenin çoğu doğru' };
  }
  return { ...base, result: 'wrong', distance };
}
