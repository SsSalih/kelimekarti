import updatesRaw from '../data/catalogUpdates.json';
import type { SeedWordInput } from '../types/contracts';
import type { VocabWord } from '../types/vocab';

/** Card texts that later catalog versions corrected, so cards already on a device follow. */
interface CatalogUpdates {
  renames: Record<string, { to: string; turkish: string }>;
  /** Every text a card had before; a field corrected more than once has a list. */
  previous: Record<string, Partial<Record<CorrectedField, string | string[]>>>;
  /** Texts of misspelled second copies, by the spelling they now have. */
  removed: Record<string, Partial<Record<CorrectedField, string | string[]>>>;
}

const CORRECTED_FIELDS = [
  'turkish',
  'level',
  'wordType',
  'phonetic',
  'exampleSentence',
  'exampleTranslation',
  'mnemonic',
] as const;
type CorrectedField = (typeof CORRECTED_FIELDS)[number];

const { renames, previous, removed } = updatesRaw as unknown as CatalogUpdates;

/** Hints that were the same sentence on hundreds of cards. */
const FILLER_MNEMONIC_RE =
  /^(Eylem olarak canlandır:|Kısa bağlam ipucu:|Nitelik olarak eşleştir:|Bağlaç yapısı —|İsim türeten ek \()|^"[a-z-]+" (öneki|eki) /;

function normalizeKey(english: string): string {
  return english.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function isFillerMnemonic(mnemonic: string | undefined): boolean {
  return FILLER_MNEMONIC_RE.test(mnemonic?.trim() ?? '');
}

/** The corrected values for a card. Texts the user wrote themselves are left alone. */
export function getCatalogCorrections(word: VocabWord, seed: SeedWordInput): Partial<VocabWord> | null {
  const key = normalizeKey(seed.english);
  const oldTexts = [previous[key], removed[key]];
  const changes: Partial<Record<CorrectedField | 'english', string>> = {};
  if (word.english !== seed.english && normalizeKey(word.english) === key) changes.english = seed.english;
  for (const field of CORRECTED_FIELDS) {
    const next = seed[field]?.trim();
    const current = word[field];
    if (!next || !current || current === next) continue;
    const isOldText =
      oldTexts.some((old) => [old?.[field]].flat().includes(current)) ||
      (field === 'mnemonic' && isFillerMnemonic(current)) ||
      // The catalog once wrote headwords and meanings with a capital letter
      (field === 'turkish' && current.toLocaleLowerCase('tr') === next.toLocaleLowerCase('tr'));
    if (isOldText) changes[field] = next;
  }
  return Object.keys(changes).length > 0 ? (changes as Partial<VocabWord>) : null;
}

function progressScore(word: VocabWord): number {
  return (
    (word.status === 'known' ? 1000 : 0) +
    (word.inNotebook ? 100 : 0) +
    (word.masteryCount ?? 0) * 10 +
    word.correctCount +
    word.wrongCount
  );
}

/** A card from the old catalog whose English side was only the first half of the real word. */
export function isMisspelledCatalogCard(word: Pick<VocabWord, 'english' | 'turkish'>): boolean {
  const rename = renames[normalizeKey(word.english)];
  return rename !== undefined && rename.turkish === word.turkish;
}

/**
 * Gives misspelled catalog cards their right spelling. When the right card exists as well, the
 * one with more progress stays. Keeps updatedAt on a rename, as with every catalog update.
 */
export function applyCatalogRenames(words: VocabWord[], nowIso: string): VocabWord[] {
  const misspelled = words.filter((word) => !word.deletedAt && isMisspelledCatalogCard(word));
  if (misspelled.length === 0) return words;

  const replaced = new Map<string, VocabWord>();
  const activeByKey = new Map<string, VocabWord>();
  for (const word of words) {
    if (!word.deletedAt) activeByKey.set(normalizeKey(word.english), word);
  }
  for (const word of misspelled) {
    const { to } = renames[normalizeKey(word.english)];
    const existing = activeByKey.get(normalizeKey(to));
    const remove = (card: VocabWord) =>
      replaced.set(card.id, { ...card, deletedAt: nowIso, updatedAt: nowIso });
    if (existing && existing.id !== word.id) {
      if (progressScore(word) <= progressScore(existing)) {
        remove(word);
        continue;
      }
      remove(existing);
    }
    // The rightly spelled card has the right texts too; only the progress comes from the other
    const renamed = { ...word, english: to };
    if (existing && existing.id !== word.id) {
      for (const field of CORRECTED_FIELDS) {
        if (existing[field]) Object.assign(renamed, { [field]: existing[field] });
      }
    }
    replaced.set(word.id, renamed);
    activeByKey.set(normalizeKey(to), renamed);
  }
  return words.map((word) => replaced.get(word.id) ?? word);
}
