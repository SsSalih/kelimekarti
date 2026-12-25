import { describe, expect, it } from 'vitest';
import type { GrammarProgress } from '../../types/grammar';
import type { AppSettings } from '../../types/vocab';
import {
  mergeGrammarProgressMaps,
  mergeSyncedSettings,
} from '../sync';

const T1 = '2026-12-25T10:00:00.000Z';
const T2 = '2026-12-25T12:00:00.000Z';

function makeGrammar(
  ruleId: string,
  overrides: Partial<GrammarProgress> = {},
): GrammarProgress {
  return {
    ruleId,
    status: overrides.status ?? 'learning',
    strength: overrides.strength ?? 75,
    correctCount: overrides.correctCount ?? 1,
    wrongCount: overrides.wrongCount ?? 0,
    streak: overrides.streak ?? 1,
    lastReviewedAt: overrides.lastReviewedAt ?? null,
    lessonReadAt: overrides.lessonReadAt ?? T1,
    updatedAt: overrides.updatedAt ?? T1,
  };
}

const baseSettings: AppSettings = {
  theme: 'light',
  fuzzyTolerance: true,
  ttsAutoPlay: false,
  ttsRate: 0.95,
  ttsAccent: 'en-US',
  decayHalfLifeDays: 7,
  stickyRetryEnabled: true,
  soundEffects: true,
  dailyGoalWords: 10,
};

describe('mergeGrammarProgressMaps', () => {
  it('merges disjoint rules and resolves conflicts with Last-Write-Wins on updatedAt', () => {
    const local: Record<string, GrammarProgress> = {
      'only-local': makeGrammar('only-local', { updatedAt: T1 }),
      'local-newer': makeGrammar('local-newer', {
        status: 'mastered',
        strength: 100,
        updatedAt: T2,
      }),
      'remote-newer': makeGrammar('remote-newer', {
        status: 'learning',
        strength: 50,
        updatedAt: T1,
      }),
    };

    const remote: Record<string, GrammarProgress> = {
      'only-remote': makeGrammar('only-remote', { updatedAt: T1 }),
      'local-newer': makeGrammar('local-newer', {
        status: 'learning',
        strength: 40,
        updatedAt: T1,
      }),
      'remote-newer': makeGrammar('remote-newer', {
        status: 'mastered',
        strength: 100,
        updatedAt: T2,
      }),
    };

    const res = mergeGrammarProgressMaps(local, remote);
    expect(Object.keys(res.merged).sort()).toEqual([
      'local-newer',
      'only-local',
      'only-remote',
      'remote-newer',
    ]);
    expect(res.merged['local-newer'].status).toBe('mastered');
    expect(res.merged['remote-newer'].status).toBe('mastered');
    expect(res.toPush.map((g) => g.ruleId).sort()).toEqual([
      'local-newer',
      'only-local',
    ]);
    expect(res.pulledCount).toBe(2);
  });
});

describe('mergeSyncedSettings', () => {
  it('pulls newer remote settings on a fresh device and sanitizes invalid values', () => {
    const res = mergeSyncedSettings(
      baseSettings,
      null,
      { theme: 'dark', dailyGoalWords: 20, ttsRate: 99 },
      T2,
    );
    expect(res.pulled).toBe(true);
    expect(res.shouldPush).toBe(false);
    expect(res.settings.theme).toBe('dark');
    expect(res.settings.dailyGoalWords).toBe(20);
    expect(res.settings.ttsRate).toBe(2); // sanitized max
    expect(res.updatedAt).toBe(T2);
  });

  it('pushes newer local settings when localUpdatedAt is newer than remoteUpdatedAt', () => {
    const localNewer: AppSettings = { ...baseSettings, dailyGoalWords: 15, theme: 'dark' };
    const res = mergeSyncedSettings(
      localNewer,
      T2,
      { dailyGoalWords: 5, theme: 'light' },
      T1,
    );
    expect(res.pulled).toBe(false);
    expect(res.shouldPush).toBe(true);
    expect(res.settings.dailyGoalWords).toBe(15);
    expect(res.settings.theme).toBe('dark');
    expect(res.updatedAt).toBe(T2);
  });

  it('is a no-op when timestamps match', () => {
    const res = mergeSyncedSettings(
      baseSettings,
      T1,
      { dailyGoalWords: 30 },
      T1,
    );
    expect(res.pulled).toBe(false);
    expect(res.shouldPush).toBe(false);
    expect(res.settings.dailyGoalWords).toBe(10);
  });
});
