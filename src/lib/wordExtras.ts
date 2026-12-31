import extrasRaw from '../data/wordExtras.json';

/** English word → [English synonyms, other common Turkish meanings]. */
const EXTRAS = extrasRaw as unknown as Record<string, [string[], string[]]>;

export interface WordExtras {
  synonyms: string[];
  otherMeanings: string[];
}

const NONE: WordExtras = { synonyms: [], otherMeanings: [] };

function normalizeMeaning(text: string): string {
  return text.toLocaleLowerCase('tr').replace(/\([^)]*\)/g, '').trim();
}

/** Synonyms and further meanings for a card. Meanings the card already shows are left out. */
export function getWordExtras(english: string, turkish = ''): WordExtras {
  const key = english.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!Object.hasOwn(EXTRAS, key)) return NONE;
  const [synonyms, meanings] = EXTRAS[key];
  const shown = new Set(turkish.split(/[,;/]/).map(normalizeMeaning));
  return {
    synonyms,
    otherMeanings: meanings.filter((meaning) => !shown.has(normalizeMeaning(meaning))),
  };
}
