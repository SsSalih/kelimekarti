import { describe, expect, it } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import { MASTERY_TARGET_COUNT, evaluateMasteryProgression } from '../mastery';
import { keepWordsChangedDuringSync } from '../syncMerge';
import { isToLearn, learnGroupOf, mergeWordCopies } from '../wordState';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 28, 10, minute)).toISOString();

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: 'w-1',
    english: 'lantern',
    turkish: 'fener',
    tags: [],
    status: 'learning',
    strength: 100,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: at(0),
    updatedAt: at(0),
    deletedAt: null,
    ...overrides,
  };
}

describe('merging two copies of a word', () => {
  const marked = makeWord({
    inNotebook: true,
    notebookAddedAt: at(1),
    listsUpdatedAt: at(1),
    updatedAt: at(1),
  });
  const reviewed = makeWord({
    correctCount: 1,
    masteryCount: 1,
    lastReviewedAt: at(2),
    progressUpdatedAt: at(2),
    updatedAt: at(2),
  });

  it('keeps the notebook mark of one device and the review of the other', () => {
    for (const merged of [mergeWordCopies(marked, reviewed), mergeWordCopies(reviewed, marked)]) {
      expect(merged).toMatchObject({ inNotebook: true, correctCount: 1, updatedAt: at(2) });
    }
  });

  it('respects a later removal from the notebook', () => {
    const removed = makeWord({ inNotebook: false, listsUpdatedAt: at(3), updatedAt: at(3) });
    expect(mergeWordCopies(marked, removed).inNotebook).toBe(false);
    expect(mergeWordCopies(removed, { ...marked, updatedAt: at(4) }).inNotebook).toBe(false);
  });

  it('protects marks from before the separate times existed', () => {
    const old = makeWord({ inNotebook: true, notebookAddedAt: at(1), updatedAt: at(1) });
    const edited = makeWord({ turkish: 'el feneri', updatedAt: at(5) });
    expect(mergeWordCopies(edited, old)).toMatchObject({ inNotebook: true, turkish: 'el feneri' });
  });

  it('merges a word that changed on this device while a sync was running', () => {
    const [word] = keepWordsChangedDuringSync([reviewed], [makeWord()], [marked]);
    expect(word).toMatchObject({ inNotebook: true, correctCount: 1 });
  });
});

describe('to-learn list', () => {
  it('moves a word to the learned ones after enough right answers in one sitting', () => {
    let word = makeWord({ learnListAt: at(0), inNotebook: true });
    for (let i = 1; i <= MASTERY_TARGET_COUNT; i += 1) {
      expect(isToLearn(word)).toBe(true);
      word = evaluateMasteryProgression(word, 'exact', at(i)).nextWord;
      expect(word.masteryCount).toBe(i);
    }
    expect(word).toMatchObject({ status: 'known', learnListAt: null, inNotebook: true });
  });

  it('takes one step back after a mistake instead of starting over', () => {
    const word = makeWord({ learnListAt: at(0), masteryCount: 2, lastMasteryAt: at(1) });
    const { nextWord } = evaluateMasteryProgression(word, 'wrong', at(2));
    expect(nextWord.masteryCount).toBe(1);
    expect(isToLearn(nextWord)).toBe(true);
  });

  it('puts a learned word back on the list when it is answered wrong', () => {
    const word = makeWord({ status: 'known', masteryCount: 3 });
    expect(isToLearn(evaluateMasteryProgression(word, 'wrong', at(2)).nextWord)).toBe(true);
  });

  it('groups by the letter of the level', () => {
    expect((['A1', 'A2', 'B2', 'C1', undefined] as const).map((level) => learnGroupOf({ level }))).toEqual(
      ['A', 'A', 'B', 'C', 'A'],
    );
  });
});
