import type { GrammarProgress } from '../types/grammar';
import type { ReviewLog, VocabWord } from '../types/vocab';
import { mergeWordCopies } from './wordState';

function ts(iso: string | null | undefined): number {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(value) ? 0 : value;
}

/** True when two copies of a card hold the same values; a missing field equals an empty one. */
export function isSameWord(a: VocabWord, b: VocabWord): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof VocabWord)[]);
  for (const key of keys) {
    const left = a[key] ?? null;
    const right = b[key] ?? null;
    if (left === right) continue;
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    if (left.length !== right.length || left.some((item, i) => item !== right[i])) return false;
  }
  return true;
}

/**
 * A sync answers for the state that was sent. Anything changed on this device while the request
 * was running is newer than the answer, so it is kept instead of being overwritten.
 */
export function keepWordsChangedDuringSync(
  synced: readonly VocabWord[],
  sent: readonly VocabWord[],
  current: readonly VocabWord[],
): VocabWord[] {
  const sentById = new Map(sent.map((word) => [word.id, word]));
  const changed = new Map<string, VocabWord>();
  for (const word of current) {
    if (sentById.get(word.id) !== word) changed.set(word.id, word);
  }
  if (changed.size === 0) return [...synced];

  const result = synced.map((word) => {
    const local = changed.get(word.id);
    if (!local) return word;
    changed.delete(word.id);
    return mergeWordCopies(local, word);
  });
  return [...changed.values(), ...result];
}

export function keepLogsAddedDuringSync(
  synced: readonly ReviewLog[],
  sent: readonly ReviewLog[],
  current: readonly ReviewLog[],
): ReviewLog[] {
  const known = new Set([...synced, ...sent].map((log) => log.id));
  return [...current.filter((log) => !known.has(log.id)), ...synced];
}

export function keepGrammarChangedDuringSync(
  synced: Record<string, GrammarProgress>,
  sent: Record<string, GrammarProgress>,
  current: Record<string, GrammarProgress>,
): Record<string, GrammarProgress> {
  const result = { ...synced };
  for (const [ruleId, progress] of Object.entries(current)) {
    if (sent[ruleId] === progress) continue;
    if (!result[ruleId] || ts(progress.updatedAt) >= ts(result[ruleId].updatedAt)) {
      result[ruleId] = progress;
    }
  }
  return result;
}
