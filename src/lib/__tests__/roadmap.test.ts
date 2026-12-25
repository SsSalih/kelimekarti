import { describe, expect, it } from 'vitest';
import type { ReviewLog, VocabWord } from '../../types/vocab';
import {
  buildStructuredLearningQueue,
  computeLearningRoadmap,
  sortWordsInCurriculumOrder,
} from '../roadmap';

const BASE_MS = Date.parse('2026-12-25T10:00:00.000Z');
const NOW_DATE = new Date('2026-12-25T18:00:00.000Z');

function makeWord(overrides: Partial<VocabWord> = {}): VocabWord {
  return {
    id: overrides.id ?? 'w-1',
    english: overrides.english ?? 'apple',
    turkish: overrides.turkish ?? 'elma',
    tags: overrides.tags ?? ['Günlük'],
    level: overrides.level ?? 'A1',
    wordType: overrides.wordType ?? 'term',
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 100,
    correctCount: overrides.correctCount ?? 0,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 0,
    lastReviewedAt: overrides.lastReviewedAt ?? null,
    nextReviewAt: overrides.nextReviewAt ?? null,
    createdAt: overrides.createdAt ?? new Date(BASE_MS).toISOString(),
    updatedAt: overrides.updatedAt ?? new Date(BASE_MS).toISOString(),
    deletedAt: overrides.deletedAt ?? null,
    masteryCount: overrides.masteryCount ?? 0,
    lastMasteryAt: overrides.lastMasteryAt ?? null,
  };
}

function makeLog(overrides: Partial<ReviewLog> = {}): ReviewLog {
  return {
    id: overrides.id ?? 'l-1',
    wordId: overrides.wordId ?? 'w-1',
    mode: overrides.mode ?? 'classic',
    userAnswer: overrides.userAnswer ?? 'elma',
    result: overrides.result ?? 'exact',
    hintCount: overrides.hintCount ?? 0,
    responseMs: overrides.responseMs ?? 1200,
    reviewedAt: overrides.reviewedAt ?? NOW_DATE.toISOString(),
  };
}

describe('computeLearningRoadmap', () => {
  it('starts at A1 when A1 has unmastered words and excludes sentences from counts', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'a1-1', english: 'apple', level: 'A1', status: 'known' }),
      makeWord({ id: 'a1-2', english: 'book', level: 'A1', status: 'learning', masteryCount: 1 }),
      makeWord({ id: 'a1-sent', english: 'what are you doing?', level: 'A1', status: 'learning' }),
      makeWord({ id: 'a2-1', english: 'ticket', level: 'A2', status: 'learning' }),
    ];

    const roadmap = computeLearningRoadmap(words, [], 10, NOW_DATE);
    expect(roadmap.currentLevel).toBe('A1');
    expect(roadmap.totalWords).toBe(3); // excludes sentence
    expect(roadmap.totalKnown).toBe(1);

    const a1 = roadmap.levels.find((n) => n.level === 'A1')!;
    expect(a1).toMatchObject({
      totalWords: 2,
      knownWords: 1,
      inProgressWords: 1,
      remainingWords: 1,
      percent: 50,
      state: 'current',
    });

    const a2 = roadmap.levels.find((n) => n.level === 'A2')!;
    expect(a2.state).toBe('upcoming');
  });

  it('advances currentLevel to A2 once all reviewable A1 words are known', () => {
    const words: VocabWord[] = [
      makeWord({ id: 'a1-1', english: 'apple', level: 'A1', status: 'known' }),
      makeWord({ id: 'a1-2', english: 'book', level: 'A1', status: 'known' }),
      makeWord({ id: 'a2-1', english: 'ticket', level: 'A2', status: 'learning' }),
    ];

    const roadmap = computeLearningRoadmap(words, [], 10, NOW_DATE);
    expect(roadmap.currentLevel).toBe('A2');
    expect(roadmap.levels.find((n) => n.level === 'A1')?.state).toBe('completed');
    expect(roadmap.levels.find((n) => n.level === 'A2')?.state).toBe('current');
  });

  it('computes daily goal progress and consecutive streak days accurately', () => {
    const yesterday = new Date(NOW_DATE);
    yesterday.setDate(yesterday.getDate() - 1);
    const twoDaysAgo = new Date(NOW_DATE);
    twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

    const words: VocabWord[] = [
      makeWord({
        id: 'w-1',
        english: 'apple',
        status: 'learning',
        lastMasteryAt: NOW_DATE.toISOString(),
      }),
      makeWord({ id: 'w-2', english: 'book', status: 'learning' }),
      makeWord({ id: 'w-3', english: 'chair', status: 'learning' }),
    ];

    const logs: ReviewLog[] = [
      makeLog({ id: 'l1', wordId: 'w-1', result: 'exact', reviewedAt: NOW_DATE.toISOString() }),
      makeLog({ id: 'l2', wordId: 'w-2', result: 'close', reviewedAt: NOW_DATE.toISOString() }),
      makeLog({ id: 'l3', wordId: 'w-2', result: 'exact', reviewedAt: NOW_DATE.toISOString() }), // duplicate word same day
      makeLog({ id: 'l4', wordId: 'w-3', result: 'wrong', reviewedAt: NOW_DATE.toISOString() }), // wrong ignored
      makeLog({ id: 'l5', wordId: 'w-2', result: 'exact', reviewedAt: yesterday.toISOString() }),
      makeLog({ id: 'l6', wordId: 'w-1', result: 'exact', reviewedAt: twoDaysAgo.toISOString() }),
    ];

    const roadmap = computeLearningRoadmap(words, logs, 5, NOW_DATE);
    expect(roadmap.daily).toEqual({
      todayCompleted: 2,
      dailyGoal: 5,
      remainingToday: 3,
      percent: 40,
      goalMet: false,
      streakDays: 3,
    });
  });
});

describe('buildStructuredLearningQueue & sortWordsInCurriculumOrder', () => {
  it('orders A1 -> A2 deterministically, prioritizes in-progress words, and appends newly added words at the END of their level', () => {
    const words: VocabWord[] = [
      makeWord({
        id: 'a2-1',
        english: 'ticket',
        level: 'A2',
        createdAt: new Date(BASE_MS + 1000).toISOString(),
      }),
      makeWord({
        id: 'a1-new',
        english: 'zephyr',
        level: 'A1',
        createdAt: new Date(BASE_MS + 90_000).toISOString(), // newly added
        masteryCount: 0,
      }),
      makeWord({
        id: 'a1-old-0',
        english: 'apple',
        level: 'A1',
        createdAt: new Date(BASE_MS + 1000).toISOString(),
        masteryCount: 0,
      }),
      makeWord({
        id: 'a1-old-2',
        english: 'book',
        level: 'A1',
        createdAt: new Date(BASE_MS + 2000).toISOString(),
        masteryCount: 2,
      }),
      makeWord({
        id: 'a1-old-1',
        english: 'chair',
        level: 'A1',
        createdAt: new Date(BASE_MS + 3000).toISOString(),
        masteryCount: 1,
      }),
      makeWord({
        id: 'a1-sent',
        english: 'Barking dogs seldom bite.',
        level: 'A1',
        createdAt: new Date(BASE_MS + 500).toISOString(),
      }),
    ];

    const queue = buildStructuredLearningQueue(words, {
      filter: 'learning',
      baseHalfLifeDays: 7,
      now: BASE_MS,
    });

    expect(queue).toEqual(['a1-old-2', 'a1-old-1', 'a1-old-0', 'a1-new', 'a2-1']);

    const limited = buildStructuredLearningQueue(words, {
      filter: 'learning',
      level: 'A1',
      baseHalfLifeDays: 7,
      limit: 2,
      now: BASE_MS,
    });
    expect(limited).toEqual(['a1-old-2', 'a1-old-1']);

    const curriculum = sortWordsInCurriculumOrder(words);
    expect(curriculum.map((w) => w.id)).toEqual([
      'a1-sent',
      'a1-old-0',
      'a1-old-2',
      'a1-old-1',
      'a1-new',
      'a2-1',
    ]);
  });
});
