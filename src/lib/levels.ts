import type { WordLevel, WordType } from '../types/vocab';

export const WORD_LEVELS: readonly WordLevel[] = [
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
] as const;

export const WORD_TYPES: readonly WordType[] = [
  'term',
  'adjective',
  'verb',
  'adverb',
  'connector',
  'phrase',
] as const;

export interface LevelMeta {
  level: WordLevel;
  title: string;
  subtitle: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export interface WordTypeMeta {
  type: WordType;
  label: string;
  pluralLabel: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const LEVEL_META: Record<WordLevel, LevelMeta> = {
  A1: {
    level: 'A1',
    title: 'Başlangıç',
    subtitle: 'İlk adımlar ve günlük nesneler',
    description: 'Temel eşyalar, günlük sahneler, fiiller ve ilk sıfatlar.',
    badgeClass: 'border-emerald/30 bg-emerald/10 text-emerald',
    dotClass: 'bg-emerald',
  },
  A2: {
    level: 'A2',
    title: 'Temel',
    subtitle: 'Seyahat, günlük iletişim ve çevre',
    description: 'Yolculuk, meslekler, zaman, temel sıfatlar ve eylemler.',
    badgeClass: 'border-emerald/45 bg-emerald/15 text-emerald',
    dotClass: 'bg-emerald/85',
  },
  B1: {
    level: 'B1',
    title: 'Orta',
    subtitle: 'İş, bağlaçlar ve akıcı ifade',
    description: 'Bağlaçlar, phrasal verb yapıları, iş ve duygu sözcükleri.',
    badgeClass: 'border-amber/35 bg-amber/12 text-amber',
    dotClass: 'bg-amber',
  },
  B2: {
    level: 'B2',
    title: 'Orta-Üstü',
    subtitle: 'Deyimler, teknoloji ve akademik dil',
    description: 'Günlük deyimler, akademik fiiller ve sınav kelimeleri.',
    badgeClass: 'border-amber/50 bg-amber/18 text-amber',
    dotClass: 'bg-amber/90',
  },
  C1: {
    level: 'C1',
    title: 'İleri',
    subtitle: 'İleri phrasal verbs, edebi ve YDS dili',
    description: 'Akıcı anlatım, ileri deyimsel fiiller ve akademik terimler.',
    badgeClass: 'border-terracotta/35 bg-terracotta/10 text-terracotta',
    dotClass: 'bg-terracotta',
  },
  C2: {
    level: 'C2',
    title: 'Uzman',
    subtitle: 'Nadir, derin ve ustalık düzeyi',
    description: 'İleri düzey YDS sözcükleri, nadir kavramlar ve şiirsel ifadeler.',
    badgeClass: 'border-ink/30 bg-surface-elevated text-ink',
    dotClass: 'bg-ink',
  },
};

export const WORD_TYPE_META: Record<WordType, WordTypeMeta> = {
  term: {
    type: 'term',
    label: 'İsim',
    pluralLabel: 'İsimler',
    description: 'Kişi, nesne, yer ve kavram adları',
    badgeClass: 'border-amber/40 bg-[var(--amber-soft)] text-amber',
    dotClass: 'bg-amber',
  },
  adjective: {
    type: 'adjective',
    label: 'Sıfat',
    pluralLabel: 'Sıfatlar',
    description: 'Nitelik, durum ve karşılaştırma sözcükleri',
    badgeClass: 'border-terracotta/40 bg-[var(--terracotta-soft)] text-terracotta',
    dotClass: 'bg-terracotta',
  },
  verb: {
    type: 'verb',
    label: 'Fiil',
    pluralLabel: 'Fiiller',
    description: 'Eylemler ve phrasal verb yapıları',
    badgeClass: 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald',
    dotClass: 'bg-emerald',
  },
  adverb: {
    type: 'adverb',
    label: 'Zarf',
    pluralLabel: 'Zarflar',
    description: 'Nasıl, ne zaman ve ne kadar sorularının cevapları',
    badgeClass: 'border-border-strong bg-surface-elevated text-ink',
    dotClass: 'bg-ink-muted',
  },
  connector: {
    type: 'connector',
    label: 'Bağlaç / edat',
    pluralLabel: 'Bağlaç, edat ve zamirler',
    description: 'Cümleyi birbirine bağlayan küçük sözcükler',
    badgeClass: 'border-amber/30 bg-surface-elevated text-amber',
    dotClass: 'bg-amber/70',
  },
  phrase: {
    type: 'phrase',
    label: 'Kalıp',
    pluralLabel: 'Kalıplar ve deyimler',
    description: 'Günlük kalıplar, deyimler ve atasözleri',
    badgeClass: 'border-terracotta/30 bg-surface-elevated text-terracotta',
    dotClass: 'bg-terracotta/70',
  },
};

const WORD_LEVEL_SET: ReadonlySet<string> = new Set(WORD_LEVELS);
const WORD_TYPE_SET: ReadonlySet<string> = new Set(WORD_TYPES);

export function isWordLevel(value: unknown): value is WordLevel {
  return typeof value === 'string' && WORD_LEVEL_SET.has(value);
}

export function getLevelOrder(level?: WordLevel): number {
  if (!level) return 99;
  const idx = WORD_LEVELS.indexOf(level);
  return idx === -1 ? 99 : idx;
}

export function isWordType(value: unknown): value is WordType {
  return typeof value === 'string' && WORD_TYPE_SET.has(value);
}

export function getWordTypeOrder(type?: WordType): number {
  if (!type) return 99;
  const idx = WORD_TYPES.indexOf(type);
  return idx === -1 ? 99 : idx;
}
