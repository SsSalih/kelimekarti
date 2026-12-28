import { describe, expect, it } from 'vitest';
import { SEED_WORDS } from '../seedData';
import { getWordScene } from '../wordScenes';
import { NO_PHOTO } from '../wordVisuals';

describe('word scenes', () => {
  it('gives every catalog word without a photo a picture of its own', () => {
    const missing = SEED_WORDS.filter((word) => word.imageUrl === NO_PHOTO && !getWordScene(word.english));
    expect(missing.map((word) => word.english)).toEqual([]);
  });

  it('ignores case and keeps joined symbols together', () => {
    expect(getWordScene('  JUST ')).toEqual(getWordScene('just'));
    expect(getWordScene('season')).toHaveLength(4);
    expect(getWordScene('not a known word')).toBeNull();
  });
});
