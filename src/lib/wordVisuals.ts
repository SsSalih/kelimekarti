import type { WordType } from '../types/vocab';

export const WORD_MOTIFS = [
  'food',
  'animal',
  'color',
  'clothing',
  'time',
  'people',
  'body',
  'work',
  'motion',
  'home',
  'nature',
  'speech',
  'contrast',
  'gem',
  'path',
  'emotion',
  'tech',
  'travel',
  'science',
  'art',
  'conflict',
  'growth',
  'book',
  'mind',
] as const;

export type WordMotif = (typeof WORD_MOTIFS)[number];

const WORD_MOTIF_SET: ReadonlySet<string> = new Set(WORD_MOTIFS);

export function isWordMotif(value: unknown): value is WordMotif {
  return typeof value === 'string' && WORD_MOTIF_SET.has(value);
}

export interface VisualPalette {
  name: 'terracotta' | 'emerald' | 'amber' | 'slate';
  primary: string;
  secondary: string;
  washA: string;
  washB: string;
}

const PALETTES: readonly VisualPalette[] = [
  {
    name: 'terracotta',
    primary: '#B8422C',
    secondary: '#B47318',
    washA: 'rgba(184, 66, 44, 0.24)',
    washB: 'rgba(180, 115, 24, 0.20)',
  },
  {
    name: 'emerald',
    primary: '#1F6E4A',
    secondary: '#B47318',
    washA: 'rgba(31, 110, 74, 0.24)',
    washB: 'rgba(180, 115, 24, 0.18)',
  },
  {
    name: 'amber',
    primary: '#B47318',
    secondary: '#B8422C',
    washA: 'rgba(180, 115, 24, 0.25)',
    washB: 'rgba(184, 66, 44, 0.16)',
  },
  {
    name: 'slate',
    primary: '#4E6572',
    secondary: '#B47318',
    washA: 'rgba(78, 101, 114, 0.22)',
    washB: 'rgba(180, 115, 24, 0.18)',
  },
];

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getWordVisualVariant(english: string): {
  palette: VisualPalette;
  variant: number;
  tilt: number;
} {
  const h = hashString(english.trim().toLowerCase());
  return {
    palette: PALETTES[h % PALETTES.length],
    variant: h % 4,
    tilt: ((h % 7) - 3) * 0.9,
  };
}

/** Marks a card that is better shown with drawn art than with a photo that does not fit it. */
export const NO_PHOTO = 'none';

export function hasPhoto(imageUrl: string | null | undefined): imageUrl is string {
  const url = imageUrl?.trim();
  return Boolean(url) && url !== NO_PHOTO;
}

export function inferWordMotif(word: {
  english: string;
  turkish: string;
  tags?: string[];
  wordType?: WordType;
  visualMotif?: string;
}): WordMotif {
  if (isWordMotif(word.visualMotif)) {
    return word.visualMotif;
  }

  const tags = (word.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('yeme-içme')) return 'food';
  if (tags.includes('hayvanlar')) return 'animal';
  if (tags.includes('renkler')) return 'color';
  if (tags.includes('giyim')) return 'clothing';
  if (tags.includes('zaman')) return 'time';
  if (tags.includes('organlar')) return 'body';
  if (tags.includes('ilişkiler')) return 'people';
  if (tags.includes('meslekler')) return 'work';
  if (tags.includes('zıt anlam')) return 'contrast';
  if (tags.includes('bağlaç')) return 'path';
  if (tags.includes('deyim')) return 'speech';
  if (tags.includes('teknoloji')) return 'tech';
  if (tags.includes('seyahat')) return 'travel';
  if (tags.includes('doğa')) return 'nature';
  if (tags.includes('duygu')) return 'emotion';
  if (tags.includes('edebiyat')) return 'book';
  if (tags.includes('iş')) return 'work';

  if (word.wordType === 'adjective') return 'gem';
  if (word.wordType === 'verb') return 'motion';
  if (word.wordType === 'phrase') return 'speech';
  if (word.wordType === 'connector') return 'path';
  return 'book';
}
