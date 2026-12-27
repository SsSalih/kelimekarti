import type { VocabWord, WordLevel } from '../types/vocab';
import { WORD_LEVELS } from './levels';
import { sortWordsInCurriculumOrder } from './roadmap';
import { isReviewableWord } from './sessionEngine';
import { isToLearn } from './wordState';

export const WORDS_PER_UNIT = 15;
export const XP_PER_KNOWN_WORD = 10;
export const XP_UNIT_COMPLETION_BONUS = 50;

export type UnitTone = 'done' | 'started' | 'untouched';

export function unitTone(knownCount: number, toLearnCount: number, totalCount: number): UnitTone {
  if (totalCount > 0 && knownCount === totalCount) return 'done';
  return knownCount + toLearnCount > 0 ? 'started' : 'untouched';
}

export interface StudyUnit {
  id: string;
  code: string;
  level: WordLevel;
  indexInLevel: number;
  words: VocabWord[];
  wordIds: string[];
  totalCount: number;
  knownCount: number;
  inProgressCount: number;
  toLearnCount: number;
  remainingCount: number;
  percent: number;
  completed: boolean;
  /** Every word was sorted into learned or to learn, so the next lesson can start. */
  sorted: boolean;
  /** Green when all words are known, orange when some were sorted, grey when none were. */
  tone: UnitTone;
  state: 'completed' | 'current' | 'upcoming';
  xpEarned: number;
  xpMax: number;
}

export interface UnitPathSummary {
  unitsByLevel: Record<WordLevel, StudyUnit[]>;
  allUnits: StudyUnit[];
  completedUnitsCount: number;
  totalUnitsCount: number;
  totalXp: number;
  maxXp: number;
  currentUnit: StudyUnit | null;
}

export function buildStudyUnits(
  words: readonly VocabWord[],
  unitSize = WORDS_PER_UNIT,
): UnitPathSummary {
  const safeSize = Math.max(1, Math.round(unitSize));
  const reviewable = sortWordsInCurriculumOrder(
    words.filter((w) => isReviewableWord(w)),
  );

  const byLevel = new Map<WordLevel, VocabWord[]>();
  for (const lvl of WORD_LEVELS) {
    byLevel.set(lvl, []);
  }

  for (const word of reviewable) {
    const rawLevel =
      typeof word.level === 'string' ? word.level.trim().toUpperCase() : '';
    const targetLevel: WordLevel = byLevel.has(rawLevel as WordLevel)
      ? (rawLevel as WordLevel)
      : 'A1';
    byLevel.get(targetLevel)!.push(word);
  }

  const unitsByLevel: Record<WordLevel, StudyUnit[]> = {
    A1: [],
    A2: [],
    B1: [],
    B2: [],
    C1: [],
    C2: [],
  };
  const allUnits: StudyUnit[] = [];
  let currentAssigned = false;
  let completedUnitsCount = 0;
  let totalXp = 0;
  let maxXp = 0;

  for (const level of WORD_LEVELS) {
    const levelWords = byLevel.get(level) ?? [];
    for (let i = 0; i < levelWords.length; i += safeSize) {
      const chunk = levelWords.slice(i, i + safeSize);
      const indexInLevel = Math.floor(i / safeSize) + 1;
      const code = `${level}-${indexInLevel}`;
      const totalCount = chunk.length;

      let knownCount = 0;
      let inProgressCount = 0;
      let toLearnCount = 0;
      for (const w of chunk) {
        if (isToLearn(w)) toLearnCount += 1;
        if (w.status === 'known') {
          knownCount += 1;
        } else if ((w.masteryCount ?? 0) > 0) {
          inProgressCount += 1;
        }
      }

      const remainingCount = Math.max(0, totalCount - knownCount);
      const percent =
        totalCount > 0 ? Math.round((knownCount / totalCount) * 100) : 0;
      const completed = totalCount > 0 && knownCount === totalCount;
      const sorted = totalCount > 0 && knownCount + toLearnCount === totalCount;
      const xpEarned =
        knownCount * XP_PER_KNOWN_WORD +
        (completed ? XP_UNIT_COMPLETION_BONUS : 0);
      const xpMax = totalCount * XP_PER_KNOWN_WORD + XP_UNIT_COMPLETION_BONUS;

      let state: StudyUnit['state'];
      if (completed) {
        state = 'completed';
        completedUnitsCount += 1;
      } else if (!currentAssigned && !sorted) {
        state = 'current';
        currentAssigned = true;
      } else {
        state = 'upcoming';
      }

      totalXp += xpEarned;
      maxXp += xpMax;

      const unit: StudyUnit = {
        id: `unit-${code}`,
        code,
        level,
        indexInLevel,
        words: chunk,
        wordIds: chunk.map((w) => w.id),
        totalCount,
        knownCount,
        inProgressCount,
        toLearnCount,
        remainingCount,
        percent,
        completed,
        sorted,
        tone: unitTone(knownCount, toLearnCount, totalCount),
        state,
        xpEarned,
        xpMax,
      };
      unitsByLevel[level].push(unit);
      allUnits.push(unit);
    }
  }

  const currentUnit =
    allUnits.find((u) => u.state === 'current') ??
    allUnits.find((u) => !u.completed) ?? allUnits[allUnits.length - 1] ?? null;

  return {
    unitsByLevel,
    allUnits,
    completedUnitsCount,
    totalUnitsCount: allUnits.length,
    totalXp,
    maxXp,
    currentUnit,
  };
}
