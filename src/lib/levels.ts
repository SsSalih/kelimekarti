import type { WordLevel } from '../types/vocab';

export const WORD_LEVELS: readonly WordLevel[] = [
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
] as const;

export interface LevelMeta {
  level: WordLevel;
  title: string;
  subtitle: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const LEVEL_META: Record<WordLevel, LevelMeta> = {
  A1: {
    level: 'A1',
    title: 'Başlangıç',
    subtitle: 'İlk adımlar ve günlük nesneler',
    description: 'Temel eşyalar, günlük sahneler ve ilk somut kelimeler.',
    badgeClass: 'border-emerald/30 bg-emerald/10 text-emerald',
    dotClass: 'bg-emerald',
  },
  A2: {
    level: 'A2',
    title: 'Temel',
    subtitle: 'Seyahat, günlük iletişim ve çevre',
    description: 'Yolculuk, doğa, iletişim ve günlük yaşamda sık geçen ifadeler.',
    badgeClass: 'border-emerald/45 bg-emerald/15 text-emerald',
    dotClass: 'bg-emerald/85',
  },
  B1: {
    level: 'B1',
    title: 'Orta',
    subtitle: 'İş, duygu ve akıcı ifade',
    description: 'Planlama, hedefler, duygusal nüans ve iş dünyası kavramları.',
    badgeClass: 'border-amber/35 bg-amber/12 text-amber',
    dotClass: 'bg-amber',
  },
  B2: {
    level: 'B2',
    title: 'Orta-Üstü',
    subtitle: 'Soyut kavramlar, teknoloji ve strateji',
    description: 'Dayanıklılık, analiz, yazılım ve stratejik düşünce kelimeleri.',
    badgeClass: 'border-amber/50 bg-amber/18 text-amber',
    dotClass: 'bg-amber/90',
  },
  C1: {
    level: 'C1',
    title: 'İleri',
    subtitle: 'Edebi, akademik ve incelikli dil',
    description: 'Akıcı anlatım, felsefi derinlik ve edebi incelik taşıyan sözcükler.',
    badgeClass: 'border-terracotta/35 bg-terracotta/10 text-terracotta',
    dotClass: 'bg-terracotta',
  },
  C2: {
    level: 'C2',
    title: 'Uzman',
    subtitle: 'Nadir, derin ve ustalık düzeyi',
    description: 'Doğadan ve insan deneyiminden süzülen nadir, şiirsel kelimeler.',
    badgeClass: 'border-ink/30 bg-surface-elevated text-ink',
    dotClass: 'bg-ink',
  },
};

const WORD_LEVEL_SET: ReadonlySet<string> = new Set(WORD_LEVELS);

export function isWordLevel(value: unknown): value is WordLevel {
  return typeof value === 'string' && WORD_LEVEL_SET.has(value);
}

export function getLevelOrder(level?: WordLevel): number {
  if (!level) return 99;
  const idx = WORD_LEVELS.indexOf(level);
  return idx === -1 ? 99 : idx;
}
