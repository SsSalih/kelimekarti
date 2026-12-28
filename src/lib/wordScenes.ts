import scenes from '../data/wordScenes.json';

let sceneByWord: Map<string, string[]> | null = null;

function splitGraphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return [text];
}

function loadScenes(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [scene, words] of Object.entries(scenes as Record<string, string[]>)) {
    const symbols = splitGraphemes(scene);
    for (const word of words) map.set(word, symbols);
  }
  return map;
}

/** The small picture made of symbols that stands for a word without a photo, or null. */
export function getWordScene(english: string): string[] | null {
  sceneByWord ??= loadScenes();
  return sceneByWord.get(english.trim().toLowerCase()) ?? null;
}
