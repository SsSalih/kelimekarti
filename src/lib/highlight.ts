export interface HighlightPart {
  text: string;
  marked: boolean;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

function findWholeWord(sentence: string, target: string, from: number): number {
  const haystack = sentence.toLowerCase();
  const needle = target.toLowerCase();
  let idx = haystack.indexOf(needle, from);
  while (idx !== -1) {
    const end = idx + needle.length;
    const startsInsideWord =
      idx > 0 && WORD_CHAR.test(sentence[idx - 1]) && WORD_CHAR.test(target[0]);
    const endsInsideWord =
      end < sentence.length &&
      WORD_CHAR.test(sentence[end]) &&
      WORD_CHAR.test(target[target.length - 1]);
    if (!startsInsideWord && !endsInsideWord) return idx;
    idx = haystack.indexOf(needle, idx + 1);
  }
  return -1;
}

/** Splits a sentence into marked and plain parts. Highlights are matched left to right as whole words. */
export function splitHighlights(sentence: string, highlights: readonly string[]): HighlightPart[] {
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const raw of highlights) {
    const target = raw.trim();
    if (!target) continue;
    const idx = findWholeWord(sentence, target, cursor);
    if (idx === -1) continue;
    if (idx > cursor) parts.push({ text: sentence.slice(cursor, idx), marked: false });
    parts.push({ text: sentence.slice(idx, idx + target.length), marked: true });
    cursor = idx + target.length;
  }
  if (cursor < sentence.length) parts.push({ text: sentence.slice(cursor), marked: false });
  return parts;
}
