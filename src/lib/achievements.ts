import type { GrammarProgress } from '../types/grammar';
import type { ReviewLog, VocabWord, WordLevel } from '../types/vocab';
import {
  computeLongestStreak,
  getStudyDayKeys,
  toLocalDateKey,
  withFreezeDays,
  type LearningRoadmap,
} from './roadmap';
import { parseTimestamp } from './sync';
import { buildStudyUnits } from './units';
import type { UsageByDay } from './usage';

export const BADGE_CATEGORIES = [
  { id: 'words', title: 'Kelime' },
  { id: 'levels', title: 'Seviye' },
  { id: 'units', title: 'Ders' },
  { id: 'streak', title: 'Seri' },
  { id: 'reviews', title: 'Tekrar' },
  { id: 'accuracy', title: 'Doğruluk' },
  { id: 'grammar', title: 'Gramer' },
  { id: 'notebook', title: 'Defter' },
  { id: 'time', title: 'Süre' },
  { id: 'special', title: 'Özel' },
] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number]['id'];

export interface AchievementItem {
  id: string;
  category: BadgeCategory;
  title: string;
  description: string;
  current: number;
  target: number;
  unlocked: boolean;
}

/** id, target, title */
type Tier = readonly [id: string, target: number, title: string];

const WORD_TIERS: readonly Tier[] = [
  ['vocab_10', 10, 'İlk 10 Kelime'],
  ['vocab_50', 50, 'Cep Sözlüğü'],
  ['vocab_100', 100, 'Yüzler Kulübü'],
  ['vocab_250', 250, 'Kelime Avcısı'],
  ['vocab_500', 500, 'Yarım Bin'],
  ['vocab_1000', 1000, 'Binler Kulübü'],
  ['vocab_2000', 2000, 'Söz Ustası'],
  ['vocab_3500', 3500, 'Ayaklı Sözlük'],
  ['vocab_5000', 5000, 'Kelime Hazinesi'],
];
const LEVEL_TITLES: Record<WordLevel, string> = {
  A1: 'A1 Fatihi',
  A2: 'A2 Kâşifi',
  B1: 'B1 Gezgini',
  B2: 'B2 Kaptanı',
  C1: 'C1 Bilgesi',
  C2: 'C2 Efsanesi',
};
const UNIT_TIERS: readonly Tier[] = [
  ['unit_1', 1, 'İlk Ders Tamam'],
  ['unit_5', 5, 'Yola Çıktın'],
  ['unit_10', 10, 'On Durak'],
  ['unit_25', 25, 'Uzun Yolcu'],
  ['unit_50', 50, 'Elli Durak'],
  ['unit_100', 100, 'Yüz Durak'],
];
const STREAK_TIERS: readonly Tier[] = [
  ['streak_3', 3, '3 Günlük Seri'],
  ['streak_7', 7, 'Haftalık Disiplin'],
  ['streak_14', 14, 'İki Hafta Aralıksız'],
  ['streak_30', 30, 'Bir Ay Kesintisiz'],
  ['streak_60', 60, 'Alışkanlık Oldu'],
  ['streak_100', 100, 'Yüz Gün Yüz Gece'],
  ['streak_365', 365, 'Koca Bir Yıl'],
];
const REVIEW_TIERS: readonly Tier[] = [
  ['reviews_100', 100, 'Isınma Turu'],
  ['reviews_500', 500, 'Tempo Tuttu'],
  ['reviews_1000', 1000, 'Bin Tekrar'],
  ['reviews_5000', 5000, 'Demir İrade'],
  ['reviews_10000', 10000, 'On Bin Tekrar'],
];
const DAY_REVIEW_TIERS: readonly Tier[] = [
  ['day_50', 50, 'Verimli Gün'],
  ['day_100', 100, 'Çalışkan Arı'],
  ['day_200', 200, 'Maraton Günü'],
];
const COMBO_TIERS: readonly Tier[] = [
  ['combo_10', 10, 'Onda On'],
  ['combo_25', 25, 'Keskin Nişancı'],
  ['combo_50', 50, 'Hatasız Elli'],
  ['combo_100', 100, 'Kusursuz Yüz'],
];
const GRAMMAR_TIERS: readonly Tier[] = [
  ['grammar_1', 1, 'İlk Kural'],
  ['grammar_hero', 6, 'Gramer Ustası'],
  ['grammar_15', 15, 'Kural Koleksiyoncusu'],
  ['grammar_30', 30, 'Dil Mimarı'],
];
const NOTEBOOK_TIERS: readonly Tier[] = [
  ['collector', 10, 'Defter Koleksiyoneri'],
  ['notebook_50', 50, 'Dolu Defter'],
  ['notebook_100', 100, 'Kalın Defter'],
];
const DAY_TIME_TIERS: readonly Tier[] = [
  ['time_day_10', 10, 'On Dakika Molası'],
  ['time_day_30', 30, 'Yarım Saatlik Odak'],
  ['time_day_60', 60, 'Bir Saat Dalış'],
];
const TOTAL_TIME_TIERS: readonly Tier[] = [
  ['time_total_5', 5, 'Beş Saat Emek'],
  ['time_total_24', 24, 'Tam Bir Gün'],
  ['time_total_100', 100, 'Yüz Saat Kulübü'],
];

function summarizeLogs(reviewLogs: readonly ReviewLog[]) {
  const answered = reviewLogs
    .map((log) => ({ log, time: parseTimestamp(log.reviewedAt) }))
    .filter(({ log, time }) => time > 0 && log.result !== 'skipped')
    .sort((a, b) => a.time - b.time);

  const perDay = new Map<string, number>();
  const weekendDays = new Set<string>();
  let bestDay = 0;
  let combo = 0;
  let bestCombo = 0;
  let night = 0;
  let morning = 0;
  let fast = 0;
  let withoutHint = 0;
  let comeback = 0;
  let previousTime = 0;

  for (const { log, time } of answered) {
    const date = new Date(time);
    const key = toLocalDateKey(date);
    const count = (perDay.get(key) ?? 0) + 1;
    perDay.set(key, count);
    bestDay = Math.max(bestDay, count);
    if (date.getDay() === 0 || date.getDay() === 6) weekendDays.add(key);
    if (date.getHours() < 4) night += 1;
    if (date.getHours() >= 5 && date.getHours() < 8) morning += 1;
    if (previousTime > 0 && time - previousTime >= 7 * 86_400_000) comeback = 1;
    previousTime = time;

    const correct = log.result === 'exact' || log.result === 'close';
    combo = correct ? combo + 1 : 0;
    bestCombo = Math.max(bestCombo, combo);
    if (correct && log.hintCount === 0) withoutHint += 1;
    if (correct && log.responseMs > 0 && log.responseMs < 3000) fast += 1;
  }
  return {
    bestDay,
    bestCombo,
    night,
    morning,
    fast,
    withoutHint,
    comeback,
    weekendDays: weekendDays.size,
  };
}

export function evaluateAchievements(params: {
  words: readonly VocabWord[];
  reviewLogs: readonly ReviewLog[];
  grammarProgress: Readonly<Record<string, GrammarProgress>>;
  roadmap: LearningRoadmap;
  freezeDates?: readonly string[];
  usage?: UsageByDay;
}): AchievementItem[] {
  const { words, reviewLogs, grammarProgress, roadmap, freezeDates = [], usage = {} } = params;
  const logs = summarizeLogs(reviewLogs);
  // The longest streak, so that a badge once earned is not lost with the streak
  const streak = Math.max(
    roadmap.daily.streakDays,
    computeLongestStreak(withFreezeDays(getStudyDayKeys(words, reviewLogs), freezeDates)),
  );
  const grammarMastered = Object.values(grammarProgress).filter((p) => p.status === 'mastered').length;
  const lessonsRead = Object.values(grammarProgress).filter((p) => p.lessonReadAt).length;
  const notebookCount = words.filter((w) => !w.deletedAt && Boolean(w.inNotebook)).length;
  const beatenWords = words.filter(
    (w) => !w.deletedAt && w.status === 'known' && w.wrongCount >= 3,
  ).length;
  const usageSeconds = Object.values(usage);
  const bestMinutes = Math.floor(Math.max(0, ...usageSeconds) / 60);
  const totalHours = Math.floor(usageSeconds.reduce((sum, seconds) => sum + seconds, 0) / 3600);

  const items: AchievementItem[] = [];
  const add = (
    category: BadgeCategory,
    id: string,
    title: string,
    description: string,
    value: number,
    target: number,
  ) =>
    items.push({
      id,
      category,
      title,
      description,
      current: Math.min(value, target),
      target,
      unlocked: value >= target,
    });
  const addTiers = (
    category: BadgeCategory,
    tiers: readonly Tier[],
    value: number,
    describe: (target: number) => string,
  ) => {
    for (const [id, target, title] of tiers) add(category, id, title, describe(target), value, target);
  };

  addTiers('words', WORD_TIERS, roadmap.totalKnown, (n) => `${n} kelime öğren`);
  for (const node of roadmap.levels) {
    add(
      'levels',
      `${node.level.toLowerCase()}_master`,
      LEVEL_TITLES[node.level],
      `${node.level} seviyesinin tamamını öğren`,
      node.knownWords,
      Math.max(1, node.totalWords),
    );
  }
  addTiers('units', UNIT_TIERS, buildStudyUnits(words).completedUnitsCount, (n) =>
    n === 1 ? 'Bir dersin bütün kelimelerini öğren' : `${n} dersin bütün kelimelerini öğren`,
  );
  addTiers('streak', STREAK_TIERS, streak, (n) => `${n} gün üst üste çalış`);
  add('reviews', 'first_step', 'İlk Adım', 'İlk kelime tekrarını tamamla', reviewLogs.length, 1);
  addTiers('reviews', REVIEW_TIERS, reviewLogs.length, (n) => `Toplam ${n} tekrar yap`);
  addTiers('reviews', DAY_REVIEW_TIERS, logs.bestDay, (n) => `Tek günde ${n} tekrar yap`);
  addTiers('accuracy', COMBO_TIERS, logs.bestCombo, (n) => `Üst üste ${n} doğru cevap ver`);
  add('accuracy', 'no_hint_100', 'İpucuna Gerek Yok', '100 soruyu ipucu almadan bil', logs.withoutHint, 100);
  add('accuracy', 'fast_50', 'Şimşek Gibi', '50 soruyu 3 saniyeden kısa sürede bil', logs.fast, 50);
  add('grammar', 'grammar_read_5', 'Meraklı Okur', '5 gramer dersini oku', lessonsRead, 5);
  addTiers('grammar', GRAMMAR_TIERS, grammarMastered, (n) => `${n} gramer kuralında ustalaş`);
  addTiers('notebook', NOTEBOOK_TIERS, notebookCount, (n) => `Kelime Defterinde ${n} kelime biriktir`);
  addTiers('time', DAY_TIME_TIERS, bestMinutes, (n) => `Bir günde ${n} dakika çalış`);
  addTiers('time', TOTAL_TIME_TIERS, totalHours, (n) => `Toplam ${n} saat çalış`);
  add('special', 'night_owl', 'Gece Kuşu', 'Gece yarısından sonra 20 tekrar yap', logs.night, 20);
  add('special', 'early_bird', 'Erkenci', 'Sabah 5 ile 8 arasında 20 tekrar yap', logs.morning, 20);
  add('special', 'weekend_8', 'Hafta Sonu Savaşçısı', '8 hafta sonu gününde çalış', logs.weekendDays, 8);
  add('special', 'comeback', 'Geri Döndün', 'En az bir hafta aradan sonra yeniden çalış', logs.comeback, 1);
  add('special', 'beaten_5', 'İnatçı', 'En az 3 kez yanıldığın 5 kelimeyi öğren', beatenWords, 5);
  add('special', 'beaten_25', 'Pes Etmek Yok', 'En az 3 kez yanıldığın 25 kelimeyi öğren', beatenWords, 25);
  add('special', 'freeze_1', 'Tedbirli', 'Serini bir kez dondurarak koru', freezeDates.length, 1);
  return items;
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
