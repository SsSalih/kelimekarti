import type { GrammarProgress } from '../types/grammar';
import type { ReviewLog, VocabWord } from '../types/vocab';
import { toLocalDateKey, type LearningRoadmap } from './roadmap';

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  icon: 'sparkles' | 'book' | 'trophy' | 'flame' | 'zap' | 'award' | 'graduation' | 'bookmark';
  current: number;
  target: number;
  unlocked: boolean;
}

export function evaluateAchievements(params: {
  words: readonly VocabWord[];
  reviewLogs: readonly ReviewLog[];
  grammarProgress: Readonly<Record<string, GrammarProgress>>;
  roadmap: LearningRoadmap;
}): AchievementItem[] {
  const { words, reviewLogs, grammarProgress, roadmap } = params;
  const totalReviews = reviewLogs.length;
  const totalKnown = roadmap.totalKnown;
  const streakDays = roadmap.daily.streakDays;
  const a1Node = roadmap.levels.find((l) => l.level === 'A1');
  const a1Total = a1Node?.totalWords ?? 0;
  const a1Known = a1Node?.knownWords ?? 0;
  const grammarMastered = Object.values(grammarProgress).filter(
    (p) => p.status === 'mastered',
  ).length;
  const notebookCount = words.filter((w) => !w.deletedAt && Boolean(w.inNotebook)).length;

  const raw: Array<Omit<AchievementItem, 'unlocked'>> = [
    {
      id: 'first_step',
      title: 'İlk Adım',
      description: 'İlk kelime tekrarını tamamla',
      icon: 'sparkles',
      current: Math.min(1, totalReviews),
      target: 1,
    },
    {
      id: 'vocab_10',
      title: 'İlk 10 Kelime',
      description: '10 kelimeyi öğrenilenlere taşı',
      icon: 'book',
      current: Math.min(10, totalKnown),
      target: 10,
    },
    {
      id: 'vocab_100',
      title: 'Yüzler Kulübü',
      description: '100 kelimeyi ustalıkla öğren',
      icon: 'trophy',
      current: Math.min(100, totalKnown),
      target: 100,
    },
    {
      id: 'streak_3',
      title: '3 Günlük Seri',
      description: '3 gün üst üste çalış',
      icon: 'flame',
      current: Math.min(3, streakDays),
      target: 3,
    },
    {
      id: 'streak_7',
      title: 'Haftalık Disiplin',
      description: '7 gün kesintisiz seri yakala',
      icon: 'zap',
      current: Math.min(7, streakDays),
      target: 7,
    },
    {
      id: 'a1_master',
      title: 'A1 Fatihi',
      description: 'A1 seviyesinin tamamını öğren',
      icon: 'award',
      current: a1Known,
      target: Math.max(1, a1Total),
    },
    {
      id: 'grammar_hero',
      title: 'Gramer Ustası',
      description: '6 gramer kuralında ustalaş',
      icon: 'graduation',
      current: Math.min(6, grammarMastered),
      target: 6,
    },
    {
      id: 'collector',
      title: 'Defter Koleksiyoneri',
      description: 'Kelime Defterinde 10 kelime biriktir',
      icon: 'bookmark',
      current: Math.min(10, notebookCount),
      target: 10,
    },
  ];

  return raw.map((item) => ({
    ...item,
    unlocked: item.current >= item.target,
  }));
}

export function canActivateStreakFreeze(
  freezeDates: readonly string[],
  credits: number,
  now: Date = new Date(),
): { canFreeze: boolean; todayKey: string; alreadyFrozenToday: boolean } {
  const todayKey = toLocalDateKey(now);
  const alreadyFrozenToday = freezeDates.includes(todayKey);
  return {
    canFreeze: credits > 0 && !alreadyFrozenToday,
    todayKey,
    alreadyFrozenToday,
  };
}
