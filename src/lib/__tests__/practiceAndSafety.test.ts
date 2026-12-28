import { afterEach, describe, expect, it } from 'vitest';
import { SEED_WORDS } from '../seedData';
import { isSensitiveWord } from '../sensitiveWords';
import { formatCardReports, readCardReports, saveCardReport } from '../cardReports';
import { listenForStorageProblem, readErrorLog, recordError, reportStorageProblem } from '../errorLog';
import {
  PRACTICE_ROUND,
  PRACTICE_SETS,
  buildPracticeRound,
  isPracticeAnswerRight,
  type PracticeSetId,
} from '../specialPractice';

afterEach(() => localStorage.clear());

describe('special practice', () => {
  const ids = Object.keys(PRACTICE_SETS) as PracticeSetId[];

  it.each(ids)('%s has complete questions with one right option', (id) => {
    const { questions } = PRACTICE_SETS[id];
    expect(questions.length).toBeGreaterThanOrEqual(20);
    expect(new Set(questions.map((question) => question.id)).size).toBe(questions.length);
    for (const question of questions) {
      for (const text of [question.text, question.turkish, question.explanation, ...question.answers]) {
        expect(text?.trim(), question.id).toBeTruthy();
      }
      expect(isPracticeAnswerRight(question, question.answers[0])).toBe(true);
      if (!question.options) continue;
      expect(new Set(question.options).size, question.id).toBe(question.options.length);
      expect(question.options.filter((option) => isPracticeAnswerRight(question, option)), question.id).toHaveLength(1);
      if (id !== 'families') expect(question.text, question.id).toContain('___');
    }
  });

  it('asks missed questions again and accepts every correct form', () => {
    const missed = PRACTICE_SETS.confused.questions[7].id;
    const round = buildPracticeRound('confused', new Set([missed]));
    expect(round).toHaveLength(PRACTICE_ROUND);
    expect(round.some((question) => question.id === missed)).toBe(true);
    const be = PRACTICE_SETS.irregular.questions.find((question) => question.id === 'irregular-be-2')!;
    for (const answer of ['was', 'Were ', 'was / were']) expect(isPracticeAnswerRight(be, answer)).toBe(true);
    expect(isPracticeAnswerRight(be, 'been')).toBe(false);
  });
});

describe('sensitive words', () => {
  it('finds the cards of the catalog and leaves similar words alone', () => {
    const found = SEED_WORDS.filter(isSensitiveWord).map((word) => word.english.toLowerCase());
    expect(found).toEqual(expect.arrayContaining(['rape', 'suicide', 'shit!', "don't piss me off", 'killing']));
    for (const english of ['assistant', 'brave', 'skill', 'hello', 'brain']) {
      expect(isSensitiveWord({ english })).toBe(false);
    }
  });
});

describe('card reports and error log', () => {
  it('keeps one report per card and reason', () => {
    const report = { english: 'rain', turkish: 'yağmur', reason: 'picture' as const, note: 'kar var', at: '' };
    saveCardReport({ ...report, note: 'eski' });
    saveCardReport(report);
    expect(readCardReports()).toEqual([report]);
    expect(formatCardReports([report])).toBe('rain (yağmur): Resim yanlış - kar var');
  });

  it('does not repeat an error and tells once that saving failed', () => {
    recordError(new Error('a'));
    recordError(new Error('a'));
    expect(readErrorLog()).toHaveLength(1);
    let told = 0;
    const stop = listenForStorageProblem(() => (told += 1));
    reportStorageProblem(new Error('full'));
    reportStorageProblem(new Error('full again'));
    stop();
    expect(told).toBe(1);
  });
});
