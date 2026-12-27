import { describe, expect, it } from 'vitest';
import type { ReviewLog, VocabWord, WordLevel } from '../../types/vocab';
import {
  computeNextReminderDelayMs,
  isValidReminderTime,
  parseReminderTime,
} from '../reminders';
import { deduplicateWords, findDuplicateSummary } from '../deduplicate';
import { buildPlacementQuestions, scorePlacementTest } from '../placementTest';
import { evaluateSpokenAttempt } from '../speechRecognition';
import { MINI_STORIES } from '../storiesData';
import {
  getLeechWords,
  getLevelAccuracyBreakdown,
  getWeeklySummary,
} from '../analytics';
import { canActivateStreakFreeze, evaluateAchievements } from '../achievements';
import { computeLearningRoadmap } from '../roadmap';
import { exportWordsToCsv, parseTabularWords } from '../csvImport';
import { pickBestEnglishVoice } from '../tts';
import { WORD_LEVELS } from '../levels';

function makeWord(overrides: Partial<VocabWord> & { id: string; english: string; turkish: string }): VocabWord {
  const now = '2026-12-25T10:00:00.000Z';
  return {
    tags: [],
    status: 'learning',
    strength: 80,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

describe('reminders (#4)', () => {
  it('validates and parses HH:MM times', () => {
    expect(isValidReminderTime('08:30')).toBe(true);
    expect(isValidReminderTime('23:59')).toBe(true);
    expect(isValidReminderTime('24:00')).toBe(false);
    expect(isValidReminderTime('9:5')).toBe(false);
    expect(parseReminderTime('07:45')).toEqual({ hour: 7, minute: 45 });
    expect(parseReminderTime('invalid')).toEqual({ hour: 20, minute: 0 });
  });

  it('computes delay to next occurrence', () => {
    const now = new Date(2026, 11, 25, 19, 0, 0);
    const sameDay = computeNextReminderDelayMs('20:00', now);
    expect(sameDay).toBe(60 * 60 * 1000);

    const nextDay = computeNextReminderDelayMs('18:00', now);
    expect(nextDay).toBe(23 * 60 * 60 * 1000);
  });
});

describe('deduplicate (#5)', () => {
  it('finds and removes duplicate words while keeping highest-progress winner', () => {
    const words: VocabWord[] = [
      makeWord({
        id: 'dup-1',
        english: 'Umbrella',
        turkish: 'şemsiye',
        status: 'new',
        tags: ['seyahat'],
        createdAt: '2026-12-20T00:00:00.000Z',
      }),
      makeWord({
        id: 'dup-2',
        english: 'umbrella',
        turkish: 'şemsiye',
        status: 'known',
        correctCount: 5,
        masteryCount: 3,
        tags: ['hava'],
        createdAt: '2026-12-21T00:00:00.000Z',
      }),
      makeWord({
        id: 'dup-3',
        english: 'umbrella ',
        turkish: 'şemsiye',
        status: 'learning',
        inNotebook: true,
        notebookAddedAt: '2026-12-22T00:00:00.000Z',
        imageUrl: '/word-images/umbrella.jpg',
        createdAt: '2026-12-22T00:00:00.000Z',
      }),
      makeWord({ id: 'uniq-1', english: 'lantern', turkish: 'fener' }),
    ];

    const summary = findDuplicateSummary(words);
    expect(summary).toEqual({
      duplicateGroups: 1,
      removableCount: 2,
      uniqueCount: 2,
    });

    const result = deduplicateWords(words, '2026-12-25T12:00:00.000Z');
    expect(result.removedCount).toBe(2);
    expect(result.remainingCount).toBe(2);

    const winner = result.words.find((w) => w.id === 'dup-2')!;
    expect(winner.deletedAt).toBeNull();
    expect(winner.inNotebook).toBe(true);
    expect(winner.imageUrl).toBe('/word-images/umbrella.jpg');
    expect(winner.tags.sort()).toEqual(['hava', 'seyahat']);
    expect(result.words.find((w) => w.id === 'dup-1')?.deletedAt).toBeTruthy();
    expect(result.words.find((w) => w.id === 'dup-3')?.deletedAt).toBeTruthy();
  });
});

describe('placementTest (#6)', () => {
  it('builds up to 12 questions across A1-C2 and recommends first unpassed level', () => {
    const words: VocabWord[] = [];
    let counter = 1;
    for (const level of WORD_LEVELS) {
      for (let i = 0; i < 3; i += 1) {
        words.push(
          makeWord({
            id: `w-${counter}`,
            english: `word${counter}`,
            turkish: `anlam${counter}`,
            level,
          }),
        );
        counter += 1;
      }
    }

    const questions = buildPlacementQuestions(words, 2);
    expect(questions).toHaveLength(12);
    for (const q of questions) {
      expect(q.choices).toHaveLength(4);
      expect(q.choices.filter((c) => c.isCorrect)).toHaveLength(1);
    }

    const answers: Record<string, string | null> = {};
    for (const q of questions) {
      if (q.level === 'A1' || q.level === 'A2') {
        answers[q.id] = q.choices.find((c) => c.isCorrect)!.id;
      } else {
        answers[q.id] = q.choices.find((c) => !c.isCorrect)!.id;
      }
    }
    const res = scorePlacementTest(questions, answers);
    expect(res.totalCorrect).toBe(4);
    expect(res.recommendedLevel).toBe('B1');
  });
});

describe('speechRecognition (#7)', () => {
  it('evaluates spoken attempts with optional fuzzy tolerance', () => {
    expect(evaluateSpokenAttempt('Resilient!', 'resilient', true).result).toBe('exact');
    expect(evaluateSpokenAttempt('resilent', 'resilient', true).result).toBe('close');
    expect(evaluateSpokenAttempt('banana', 'resilient', true).result).toBe('wrong');
  });
});

describe('storiesData (#8)', () => {
  it('covers every CEFR level A1-C2 with valid comprehension questions', () => {
    const levels = new Set<WordLevel>(MINI_STORIES.map((s) => s.level));
    for (const lvl of WORD_LEVELS) {
      expect(levels.has(lvl)).toBe(true);
    }
    for (const story of MINI_STORIES) {
      expect(story.titleTr.length).toBeGreaterThan(0);
      expect(story.lines.length, story.id).toBeGreaterThanOrEqual(12);
      for (const line of story.lines) {
        expect(line.english.length, story.id).toBeGreaterThan(0);
        expect(line.turkish.length, story.id).toBeGreaterThan(0);
      }
      expect(story.keyWords.length).toBeGreaterThanOrEqual(4);
      expect(story.questions.length, story.id).toBe(5);
      for (const q of story.questions) {
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThan(q.options.length);
        expect(new Set(q.options).size, q.prompt).toBe(q.options.length);
      }
    }
  });
});

describe('analytics (#9)', () => {
  it('computes leeches, level breakdown, and weekly summary', () => {
    const now = new Date('2026-12-25T12:00:00.000Z');
    const words: VocabWord[] = [
      makeWord({
        id: '1',
        english: 'alpha',
        turkish: 'alfa',
        level: 'A1',
        status: 'known',
        correctCount: 5,
        wrongCount: 1,
        lastMasteryAt: '2026-12-24T10:00:00.000Z',
      }),
      makeWord({
        id: '2',
        english: 'beta',
        turkish: 'beta',
        level: 'A1',
        status: 'learning',
        correctCount: 1,
        wrongCount: 4,
      }),
    ];
    const logs: ReviewLog[] = [
      { id: 'l1', wordId: '1', mode: 'classic', userAnswer: 'alfa', result: 'exact', hintCount: 0, responseMs: 1200, reviewedAt: '2026-12-25T10:00:00.000Z' },
      { id: 'l2', wordId: '2', mode: 'classic', userAnswer: 'x', result: 'wrong', hintCount: 0, responseMs: 1500, reviewedAt: '2026-12-24T10:00:00.000Z' },
      { id: 'l3', wordId: '1', mode: 'classic', userAnswer: 'alfa', result: 'exact', hintCount: 0, responseMs: 1000, reviewedAt: '2026-12-15T10:00:00.000Z' },
    ];

    expect(getLeechWords(words)[0].id).toBe('2');
    const a1 = getLevelAccuracyBreakdown(words).find((x) => x.level === 'A1')!;
    expect(a1.known).toBe(1);
    expect(a1.knownPct).toBe(50);
    expect(a1.accuracyPct).toBe(55); // 6 / 11

    const weekly = getWeeklySummary(logs, words, now);
    expect(weekly.reviewsCount).toBe(2);
    expect(weekly.prevReviewsCount).toBe(1);
    expect(weekly.deltaPct).toBe(100);
    expect(weekly.accuracyPct).toBe(50);
    expect(weekly.activeDays).toBe(2);
    expect(weekly.masteredThisWeek).toBe(1);
  });
});

describe('achievements & streak freeze (#10)', () => {
  it('preserves streak across frozen days and unlocks earned badges', () => {
    const now = new Date(2026, 11, 25, 12, 0, 0);
    const words = [
      makeWord({ id: 'w1', english: 'cat', turkish: 'kedi', level: 'A1', status: 'known', inNotebook: true }),
    ];
    const logs: ReviewLog[] = [
      { id: 'r1', wordId: 'w1', mode: 'classic', userAnswer: 'kedi', result: 'exact', hintCount: 0, responseMs: 900, reviewedAt: new Date(2026, 11, 23, 10, 0).toISOString() },
      { id: 'r2', wordId: 'w1', mode: 'classic', userAnswer: 'kedi', result: 'exact', hintCount: 0, responseMs: 900, reviewedAt: new Date(2026, 11, 25, 10, 0).toISOString() },
    ];

    const withoutFreeze = computeLearningRoadmap(words, logs, 10, now, []);
    expect(withoutFreeze.daily.streakDays).toBe(1);

    const withFreeze = computeLearningRoadmap(words, logs, 10, now, ['2026-12-24']);
    expect(withFreeze.daily.streakDays).toBe(3);

    const badges = evaluateAchievements({
      words,
      reviewLogs: logs,
      grammarProgress: {},
      roadmap: withFreeze,
    });
    expect(badges.find((b) => b.id === 'first_step')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'streak_3')?.unlocked).toBe(true);
    expect(badges.find((b) => b.id === 'a1_master')?.unlocked).toBe(true);
    expect(canActivateStreakFreeze(['2026-12-25'], 2, now).canFreeze).toBe(false);
    expect(canActivateStreakFreeze([], 2, now).canFreeze).toBe(true);
  });
});

describe('csvImport (#11)', () => {
  it('parses CSV, semicolon, and Anki TSV formats and exports UTF-8 CSV', () => {
    const csv = 'english,turkish,level,example,tags\n"ephemeral","geçici, kısa ömürlü",C1,"Life is ephemeral.",edebiyat|favori';
    const parsedCsv = parseTabularWords(csv);
    expect(parsedCsv.rows).toHaveLength(1);
    expect(parsedCsv.rows[0]).toEqual({
      english: 'ephemeral',
      turkish: 'geçici, kısa ömürlü',
      level: 'C1',
      exampleSentence: 'Life is ephemeral.',
      tags: ['edebiyat', 'favori'],
    });

    const tsv = 'resilient\tdirençli\tB2\npragmatic\tpragmatik\tC1';
    expect(parseTabularWords(tsv).rows).toHaveLength(2);

    const semi = 'ingilizce;türkçe\nlantern;fener';
    expect(parseTabularWords(semi).rows).toEqual([
      { english: 'lantern', turkish: 'fener', level: undefined, exampleSentence: undefined, tags: undefined },
    ]);

    const exported = exportWordsToCsv([
      makeWord({ id: 'x', english: 'calm', turkish: 'sakin, huzurlu', level: 'A2', tags: ['duygu'] }),
    ]);
    expect(exported.startsWith('\uFEFFenglish,turkish,')).toBe(true);
    expect(exported).toContain('"sakin, huzurlu"');
  });
});

describe('tts manual voice selector (#12)', () => {
  it('honors preferredVoiceName when present', () => {
    const voices = [
      { name: 'Microsoft David Desktop', lang: 'en-US', localService: true, default: true },
      { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', localService: false, default: false },
    ] as unknown as SpeechSynthesisVoice[];

    expect(pickBestEnglishVoice(voices, 'en-US')?.name).toBe('Microsoft Aria Online (Natural)');
    expect(pickBestEnglishVoice(voices, 'en-US', 'Microsoft David Desktop')?.name).toBe(
      'Microsoft David Desktop',
    );
  });
});

describe('study days', () => {
  it('counts a word marked as known in the streak and in the weekly summary alike', () => {
    const now = new Date(2026, 11, 25, 12, 0, 0);
    const words = [
      makeWord({
        id: 'w1',
        english: 'cat',
        turkish: 'kedi',
        level: 'A1',
        status: 'known',
        lastMasteryAt: new Date(2026, 11, 25, 9, 0).toISOString(),
      }),
    ];
    const wrongYesterday: ReviewLog = {
      id: 'r1', wordId: 'w1', mode: 'classic', userAnswer: '?', result: 'wrong', hintCount: 0, responseMs: 900,
      reviewedAt: new Date(2026, 11, 24, 10, 0).toISOString(),
    };
    expect(computeLearningRoadmap(words, [], 10, now).daily.streakDays).toBe(1);
    expect(getWeeklySummary([], words, now).activeDays).toBe(1);
    expect(computeLearningRoadmap(words, [wrongYesterday], 10, now).daily.streakDays).toBe(2);
    expect(getWeeklySummary([wrongYesterday], words, now).activeDays).toBe(2);
  });
});
