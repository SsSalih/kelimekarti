import { describe, expect, it } from 'vitest';
import {
  GRAMMAR_CATEGORY_ORDER,
  GRAMMAR_RULES,
  getGrammarRuleById,
} from '../grammarData';
import {
  buildGrammarReviewQueue,
  calculateGrammarDecay,
  computeNextGrammarProgress,
  evaluateGrammarExercise,
  isGrammarNeedsRefresh,
} from '../grammarEngine';
import { buildBackupJson, parseBackupJson } from '../sync';
import { isWordLevel } from '../levels';
import { DEFAULT_SETTINGS } from '../../types/contracts';
import type { GrammarProgress } from '../../types/grammar';

const MS_PER_DAY = 86_400_000;
const NOW = Date.parse('2026-12-25T12:00:00Z');

describe('GRAMMAR_RULES curriculum integrity', () => {
  it('contains 12 rules evenly split across past, future, verbs, and adjectives', () => {
    expect(GRAMMAR_RULES).toHaveLength(12);
    for (const category of GRAMMAR_CATEGORY_ORDER) {
      const catRules = GRAMMAR_RULES.filter((r) => r.category === category);
      expect(catRules).toHaveLength(3);
    }
  });

  it('ensures every rule has unique id, valid level, formulas, valid highlights, and exercises', () => {
    const ids = new Set<string>();
    for (const rule of GRAMMAR_RULES) {
      expect(ids.has(rule.id)).toBe(false);
      ids.add(rule.id);

      expect(getGrammarRuleById(rule.id)).toBe(rule);
      expect(isWordLevel(rule.level)).toBe(true);
      expect(rule.title.trim().length).toBeGreaterThan(0);
      expect(rule.summary.trim().length).toBeGreaterThan(0);
      expect(rule.whenToUse.length).toBeGreaterThanOrEqual(3);
      expect(rule.formula.affirmative.trim().length).toBeGreaterThan(0);
      expect(rule.formula.negative.trim().length).toBeGreaterThan(0);
      expect(rule.formula.question.trim().length).toBeGreaterThan(0);
      expect(rule.commonMistake.wrong.trim().length).toBeGreaterThan(0);
      expect(rule.commonMistake.right.trim().length).toBeGreaterThan(0);
      expect(rule.tip.trim().length).toBeGreaterThan(0);

      expect(rule.examples.length).toBeGreaterThanOrEqual(4);
      for (const ex of rule.examples) {
        expect(ex.english.toLowerCase()).toContain(ex.highlight.toLowerCase());
        expect(ex.turkish.trim().length).toBeGreaterThan(0);
      }

      expect(rule.exercises.length).toBeGreaterThanOrEqual(4);
      const exIds = new Set<string>();
      let fillCount = 0;
      for (const ex of rule.exercises) {
        expect(exIds.has(ex.id)).toBe(false);
        exIds.add(ex.id);
        expect(ex.explanation.trim().length).toBeGreaterThan(0);
        if (ex.kind === 'fill') {
          fillCount += 1;
        } else {
          expect(ex.options && ex.options.length >= 2).toBe(true);
          expect(ex.options).toContain(ex.answer);
        }
      }
      expect(fillCount).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('evaluateGrammarExercise', () => {
  it('handles case, whitespace, curly apostrophes, trailing punctuation, and acceptedAnswers', () => {
    const exercise = {
      id: 'test-fill',
      kind: 'fill' as const,
      prompt: 'Fill blank',
      answer: "didn't visit",
      acceptedAnswers: ["did not visit", "didn't visit", 'didnt visit'],
      explanation: 'test',
    };

    expect(evaluateGrammarExercise(exercise, "  DIDN\u2019T   VISIT. ").correct).toBe(true);
    expect(evaluateGrammarExercise(exercise, 'Did not visit!').correct).toBe(true);
    expect(evaluateGrammarExercise(exercise, 'didnt visit').correct).toBe(true);
    expect(evaluateGrammarExercise(exercise, "didn't visited").correct).toBe(false);
    expect(evaluateGrammarExercise(exercise, '   ').correct).toBe(false);
  });
});

describe('grammar decay and progression', () => {
  it('promotes new -> learning -> mastered and drops back to learning on wrong answer', () => {
    const ruleId = 'past-simple';
    const t1 = new Date(NOW).toISOString();

    let p = computeNextGrammarProgress(undefined, { ruleId, correct: true }, t1);
    expect(p.status).toBe('learning');
    expect(p.correctCount).toBe(1);
    expect(p.streak).toBe(1);

    p = computeNextGrammarProgress(p, { ruleId, correct: true }, t1);
    expect(p.status).toBe('learning');
    expect(p.correctCount).toBe(2);

    p = computeNextGrammarProgress(p, { ruleId, correct: true }, t1);
    expect(p.status).toBe('mastered');
    expect(p.correctCount).toBe(3);
    expect(p.streak).toBe(3);

    p = computeNextGrammarProgress(p, { ruleId, correct: false }, t1);
    expect(p.status).toBe('learning');
    expect(p.streak).toBe(0);
    expect(p.wrongCount).toBe(1);
    expect(p.strength).toBe(65);
  });

  it('decays mastered grammar rules below 45% threshold and flags needsRefresh', () => {
    const fresh: GrammarProgress = {
      ruleId: 'past-simple',
      status: 'mastered',
      strength: 100,
      correctCount: 3,
      wrongCount: 0,
      streak: 0,
      lastReviewedAt: new Date(NOW).toISOString(),
      lessonReadAt: new Date(NOW).toISOString(),
      updatedAt: new Date(NOW).toISOString(),
    };

    const fading: GrammarProgress = {
      ...fresh,
      lastReviewedAt: new Date(NOW - 7 * MS_PER_DAY).toISOString(),
    };

    const decayed: GrammarProgress = {
      ...fresh,
      lastReviewedAt: new Date(NOW - 14 * MS_PER_DAY).toISOString(),
    };

    expect(calculateGrammarDecay(fresh, 7, NOW).state).toBe('fresh');
    expect(calculateGrammarDecay(fading, 7, NOW).state).toBe('fading');
    expect(calculateGrammarDecay(decayed, 7, NOW).state).toBe('decayed');

    expect(isGrammarNeedsRefresh(fresh, 7, NOW)).toBe(false);
    expect(isGrammarNeedsRefresh(fading, 7, NOW)).toBe(false);
    expect(isGrammarNeedsRefresh(decayed, 7, NOW)).toBe(true);
  });
});

describe('buildGrammarReviewQueue', () => {
  it('filters correctly by due, decay, mastered, category, and all', () => {
    const progressMap: Record<string, GrammarProgress> = {
      'past-simple': {
        ruleId: 'past-simple',
        status: 'learning',
        strength: 60,
        correctCount: 1,
        wrongCount: 1,
        streak: 0,
        lastReviewedAt: new Date(NOW - 1 * MS_PER_DAY).toISOString(),
        lessonReadAt: new Date(NOW - 1 * MS_PER_DAY).toISOString(),
        updatedAt: new Date(NOW - 1 * MS_PER_DAY).toISOString(),
      },
      'future-will': {
        ruleId: 'future-will',
        status: 'mastered',
        strength: 100,
        correctCount: 4,
        wrongCount: 0,
        streak: 0,
        lastReviewedAt: new Date(NOW - 20 * MS_PER_DAY).toISOString(),
        lessonReadAt: new Date(NOW - 20 * MS_PER_DAY).toISOString(),
        updatedAt: new Date(NOW - 20 * MS_PER_DAY).toISOString(),
      },
      'adjective-basics': {
        ruleId: 'adjective-basics',
        status: 'mastered',
        strength: 100,
        correctCount: 4,
        wrongCount: 0,
        streak: 4,
        lastReviewedAt: new Date(NOW).toISOString(),
        lessonReadAt: new Date(NOW).toISOString(),
        updatedAt: new Date(NOW).toISOString(),
      },
    };

    const dueItems = buildGrammarReviewQueue(GRAMMAR_RULES, progressMap, 'due', 7, NOW, 12);
    expect(dueItems.length).toBeGreaterThan(0);
    expect(new Set(dueItems.map((i) => i.rule.id))).toEqual(
      new Set(['past-simple', 'future-will']),
    );

    const decayItems = buildGrammarReviewQueue(GRAMMAR_RULES, progressMap, 'decay', 7, NOW, 12);
    expect(new Set(decayItems.map((i) => i.rule.id))).toEqual(new Set(['future-will']));

    const masteredItems = buildGrammarReviewQueue(GRAMMAR_RULES, progressMap, 'mastered', 7, NOW, 12);
    expect(new Set(masteredItems.map((i) => i.rule.id))).toEqual(
      new Set(['future-will', 'adjective-basics']),
    );

    const verbsItems = buildGrammarReviewQueue(GRAMMAR_RULES, progressMap, 'verbs', 7, NOW, 12);
    expect(verbsItems.every((i) => i.rule.category === 'verbs')).toBe(true);
    expect(verbsItems).toHaveLength(12);

    const allFallback = buildGrammarReviewQueue(GRAMMAR_RULES, {}, 'all', 7, NOW, 12);
    expect(allFallback).toHaveLength(12);
  });
});

describe('backup round-trip for grammarProgress', () => {
  it('preserves grammarProgress and remains backward compatible with legacy backups', () => {
    const progress: Record<string, GrammarProgress> = {
      'past-simple': {
        ruleId: 'past-simple',
        status: 'mastered',
        strength: 85,
        correctCount: 5,
        wrongCount: 1,
        streak: 3,
        lastReviewedAt: new Date(NOW).toISOString(),
        lessonReadAt: new Date(NOW - MS_PER_DAY).toISOString(),
        updatedAt: new Date(NOW).toISOString(),
      },
    };

    const json = buildBackupJson([], [], DEFAULT_SETTINGS, progress);
    const parsed = parseBackupJson(json);
    expect(parsed.grammarProgress).toEqual(progress);

    const legacyJson = buildBackupJson([], [], DEFAULT_SETTINGS);
    const legacyParsed = parseBackupJson(legacyJson);
    expect(legacyParsed.grammarProgress).toBeUndefined();
  });
});
