import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateAchievements } from '../achievements';
import { getNextLesson, shortMeaning } from '../nextLesson';
import { buildReminderMessages, cleanReminderTimes } from '../reminders';
import { computeLearningRoadmap, computeLongestStreak } from '../roadmap';
import { loadSettings, sanitizeSettings, saveSettings } from '../storage';
import { addUsage, clearUsage, formatDuration, getUsageSummary, parseUsage, readUsage } from '../usage';
import type { VocabWord } from '../../types/vocab';

function makeWords(count: number): VocabWord[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `w${String(i).padStart(3, '0')}`,
    english: `word${i}`,
    turkish: `kelime${i}`,
    level: 'A1' as const,
    tags: [],
    status: 'new' as const,
    strength: 0,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));
}

beforeEach(() => {
  localStorage.clear();
  clearUsage();
});

describe('usage time', () => {
  it('adds seconds per day and sums the last week', () => {
    addUsage('2026-12-31', 600);
    addUsage('2027-01-01', 90);
    addUsage('2027-01-01', 30);
    addUsage('2026-12-01', 3600);
    const summary = getUsageSummary(readUsage(), new Date(2027, 0, 1, 12));
    expect(summary.todaySeconds).toBe(120);
    expect(summary.weekSeconds).toBe(720);
    expect(summary.averageSeconds).toBe(360);
    expect(summary.totalSeconds).toBe(4320);
  });

  it('ignores broken data and formats durations', () => {
    expect(parseUsage('{"2027-01-01":5,"x":3,"2027-01-02":"9"}')).toEqual({ '2027-01-01': 5 });
    expect(parseUsage('nope')).toEqual({});
    expect([0, 30, 300, 3600, 3900].map(formatDuration)).toEqual([
      '0 dk',
      '1 dk’dan az',
      '5 dk',
      '1 sa',
      '1 sa 5 dk',
    ]);
  });
});

describe('next lesson', () => {
  it('shows the first unfinished lesson and moves on when it is sorted', () => {
    const words = makeWords(20);
    expect(getNextLesson(words).code).toBe('A1-1');
    expect(getNextLesson(words).words[0]).toEqual({ en: 'word0', tr: 'kelime0' });
    const sorted = words.map((w, i) =>
      i < 15 ? { ...w, learnListAt: '2027-01-01T00:00:00.000Z' } : w,
    );
    expect(getNextLesson(sorted).code).toBe('A1-2');
    expect(getNextLesson(sorted).words).toHaveLength(5);
    expect(getNextLesson([])).toEqual({ code: '', words: [] });
  });

  it('shortens long meanings', () => {
    expect(shortMeaning('kitap')).toBe('kitap');
    expect(shortMeaning('uzanıyor; yalan söylüyor (uzanmak, yalan söylemek)')).toBe('uzanıyor, yalan söylüyor');
    expect(shortMeaning('(çoğul eki)')).toBe('(çoğul eki)');
  });
});

describe('reminders during the day', () => {
  it('cleans the times and offers words of the next lesson', () => {
    expect(cleanReminderTimes(['20:00', '9:5', '10:00', '20:00', 4])).toEqual(['10:00', '20:00']);
    const messages = buildReminderMessages(10, getNextLesson(makeWords(20)));
    expect(messages.some((m) => m.body.startsWith('word0 → kelime0'))).toBe(true);
  });

  it('switches older settings on once and then respects the choice', () => {
    localStorage.setItem(
      'murekkep_settings_v1',
      JSON.stringify({ reminderEnabled: false, reminderTime: '21:15' }),
    );
    const upgraded = loadSettings();
    expect(upgraded.reminderEnabled).toBe(true);
    expect(upgraded.reminderTimes).toEqual(['10:00', '15:00', '21:15']);
    saveSettings({ ...upgraded, reminderEnabled: false });
    expect(loadSettings().reminderEnabled).toBe(false);
    expect(sanitizeSettings({ reminderTimes: [] }).reminderTimes).toEqual(['10:00', '15:00', '20:00']);
  });
});

describe('badges', () => {
  it('have unique ids and keep streak badges after the streak ends', () => {
    const now = new Date(2027, 0, 1, 12);
    const reviewLogs = [1, 2, 3].map((day) => ({
      id: `r${day}`,
      wordId: 'w000',
      mode: 'classic' as const,
      userAnswer: 'x',
      result: 'exact' as const,
      hintCount: 0,
      responseMs: 900,
      reviewedAt: new Date(2026, 10, day, 10).toISOString(),
    }));
    const words = makeWords(20);
    const badges = evaluateAchievements({
      words,
      reviewLogs,
      grammarProgress: {},
      roadmap: computeLearningRoadmap(words, reviewLogs, 10, now),
      usage: { '2026-11-01': 660 },
    });
    expect(new Set(badges.map((b) => b.id)).size).toBe(badges.length);
    expect(badges.length).toBeGreaterThanOrEqual(50);
    const earned = badges.filter((b) => b.unlocked).map((b) => b.id);
    expect(earned.sort()).toEqual(['first_step', 'streak_3', 'time_day_10']);
  });

  it('finds the longest streak across a month change', () => {
    expect(computeLongestStreak(new Set(['2026-10-31', '2026-11-01', '2026-11-02', '2026-11-05']))).toBe(3);
    expect(computeLongestStreak(new Set())).toBe(0);
  });
});
