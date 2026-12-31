import extrasRaw from '../data/wordExtras.json';

/** English word → what else it can mean in Turkish, closest meanings first (empty: nothing else common). */
const EXTRAS = extrasRaw as unknown as Record<string, string[]>;

function normalizeMeaning(text: string): string {
  return text.toLocaleLowerCase('tr').replace(/\([^)]*\)/g, '').trim();
}

/**
 * Further Turkish meanings for a card. Meanings the card already shows are left out.
 * An empty list means there is no other common one; null means the word is not in the catalog.
 */
export function getOtherMeanings(english: string, turkish = ''): string[] | null {
  const key = english.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!Object.hasOwn(EXTRAS, key)) return null;
  const shown = new Set(turkish.split(/[,;/]/).map(normalizeMeaning));
  return EXTRAS[key].filter((meaning) => !shown.has(normalizeMeaning(meaning)));
}
