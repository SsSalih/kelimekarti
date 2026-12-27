import type { SeedWordInput } from '../types/contracts';
import type { VocabWord } from '../types/vocab';

/**
 * Fixed "last edited" time for CEFR pack cards. Sync is last-write-wins on updatedAt, so a
 * device that receives the pack later must never look newer than progress made elsewhere.
 */
export const CEFR_PACK_UPDATED_AT = '2026-12-27T00:00:00.000Z';

function normalizeKey(english: string): string {
  return english.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Same id on every device, so syncing two devices never doubles the pack cards. */
export function getCefrPackWordId(english: string): string {
  return `cefr-${normalizeKey(english).replace(/ /g, '-')}`;
}

/** Pack words the user does not have yet. Cards they deleted before are not brought back. */
export function selectMissingPackWords(
  storedWords: readonly Pick<VocabWord, 'english'>[],
  packWords: readonly SeedWordInput[],
): SeedWordInput[] {
  const knownKeys = new Set(storedWords.map((word) => normalizeKey(word.english)));
  return packWords.filter((word) => !knownKeys.has(normalizeKey(word.english)));
}
