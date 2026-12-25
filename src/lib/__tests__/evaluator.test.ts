import { describe, expect, it } from 'vitest';
import {
  damerauLevenshtein,
  evaluateTurkishAnswer,
  foldTurkishDiacritics,
  generateProgressiveHint,
  normalizeTurkish,
  parseAcceptedMeanings,
} from '../evaluator';

describe('normalizeTurkish', () => {
  it('handles Turkish İ/i and I/ı case folding correctly', () => {
    expect(normalizeTurkish('İSTANBUL')).toBe('istanbul');
    expect(normalizeTurkish('IŞIK')).toBe('ışık');
    expect(normalizeTurkish('i̇şıl')).toBe('işıl');
    expect(normalizeTurkish('ÖĞRENCİ ÇAĞRI')).toBe('öğrenci çağrı');
  });

  it('trims, collapses whitespace, strips punctuation and parentheticals', () => {
    expect(normalizeTurkish('  Geçici!  (kısa süreli)  ')).toBe('geçici');
    expect(normalizeTurkish('kısa-ömürlü,  çok!')).toBe('kısa ömürlü çok');
    expect(normalizeTurkish('anlam (mecaz / edebi) : derin.')).toBe('anlam derin');
  });
});

describe('foldTurkishDiacritics', () => {
  it('folds all Turkish diacritics and circumflex vowels to ASCII', () => {
    expect(foldTurkishDiacritics('şğüöçıâîû')).toBe('sguociaiu');
    expect(foldTurkishDiacritics('Kısa Ömürlü Çağrı (not)')).toBe('kisa omurlu cagri');
    expect(foldTurkishDiacritics('İyi Şanslar!')).toBe('iyi sanslar');
  });
});

describe('damerauLevenshtein', () => {
  it('computes edit distance including adjacent transpositions', () => {
    expect(damerauLevenshtein('geçici', 'geçici')).toBe(0);
    expect(damerauLevenshtein('gecici', 'geicci')).toBe(1); // transposition
    expect(damerauLevenshtein('kisa', 'kias')).toBe(1); // transposition
    expect(damerauLevenshtein('kalem', 'kalemler')).toBe(3); // insertions
    expect(damerauLevenshtein('', 'abc')).toBe(3);
    expect(damerauLevenshtein('abc', '')).toBe(3);
  });
});

describe('parseAcceptedMeanings', () => {
  it('splits on comma, semicolon, and slash while ignoring separators inside parentheses', () => {
    expect(parseAcceptedMeanings('geçici, kısa ömürlü; anlık / geçer')).toEqual([
      'geçici',
      'kısa ömürlü',
      'anlık',
      'geçer',
    ]);

    expect(
      parseAcceptedMeanings('berrak (su, hava; cam gibi), anlaşılır / açık (net)'),
    ).toEqual(['berrak (su, hava; cam gibi)', 'anlaşılır', 'açık (net)']);
  });

  it('removes empty parts and duplicates case-insensitively', () => {
    expect(parseAcceptedMeanings('  Geçici, , geçici ; GEÇİCİ / ')).toEqual([
      'Geçici',
    ]);
  });
});

describe('evaluateTurkishAnswer', () => {
  const target = 'geçici, kısa ömürlü (mecaz)';

  it('returns skipped for empty or punctuation-only input', () => {
    const out = evaluateTurkishAnswer('   ...  ', target, true);
    expect(out.result).toBe('skipped');
    expect(out.distance).toBe(Infinity);
    expect(out.acceptedMeanings).toEqual(['geçici', 'kısa ömürlü (mecaz)']);
  });

  it('returns exact for normalized match against any accepted meaning', () => {
    const out1 = evaluateTurkishAnswer('GEÇİCİ!', target, false);
    expect(out1.result).toBe('exact');
    expect(out1.matchedMeaning).toBe('geçici');
    expect(out1.distance).toBe(0);

    const out2 = evaluateTurkishAnswer('kısa ömürlü', target, false);
    expect(out2.result).toBe('exact');
    expect(out2.matchedMeaning).toBe('kısa ömürlü (mecaz)');
    expect(out2.distance).toBe(0);
  });

  it('handles Turkish İ/I exact matching', () => {
    expect(evaluateTurkishAnswer('ışık', 'IŞIK, nur', false).result).toBe('exact');
    expect(evaluateTurkishAnswer('IŞIK', 'ışık', false).result).toBe('exact');
    expect(evaluateTurkishAnswer('iş', 'İŞ', false).result).toBe('exact');
    expect(evaluateTurkishAnswer('is', 'İŞ', false).result).toBe('wrong');
  });

  it('returns close with Turkish letter tolerance when fuzzyTolerance is true', () => {
    const out = evaluateTurkishAnswer('gecici', target, true);
    expect(out.result).toBe('close');
    expect(out.distance).toBe(0);
    expect(out.note).toBe('Türkçe harf toleransı');
    expect(out.matchedMeaning).toBe('geçici');

    const strict = evaluateTurkishAnswer('gecici', target, false);
    expect(strict.result).toBe('wrong');
    expect(strict.distance).toBe(0);
  });

  it('allows 1 typo or transposition for len >= 4 and 2 for len >= 8 when fuzzyTolerance is true', () => {
    // length 6 ("gecici") -> adjacent transposition (distance 1)
    const transposed = evaluateTurkishAnswer('geicci', target, true);
    expect(transposed.result).toBe('close');
    expect(transposed.distance).toBe(1);
    expect(transposed.note).toBe('Küçük yazım toleransı');

    // length 11 ("kisa omurlu") -> 2 typos allowed (transposition + deletion = 2)
    const twoTypos = evaluateTurkishAnswer('ksia omurl', target, true);
    expect(twoTypos.result).toBe('close');
    expect(twoTypos.distance).toBe(2);
    expect(twoTypos.note).toBe('Küçük yazım toleransı');

    // too short (len < 4) -> no typo allowed
    const shortTypo = evaluateTurkishAnswer('ax', 'aç, net', true);
    expect(shortTypo.result).toBe('wrong');

    // fuzzy off rejects typo
    const strict = evaluateTurkishAnswer('geicci', target, false);
    expect(strict.result).toBe('wrong');
    expect(strict.distance).toBe(1);
  });

  it('returns wrong with closest distance and accepted meanings for unrelated answers', () => {
    const out = evaluateTurkishAnswer('tamamen farklı', target, true);
    expect(out.result).toBe('wrong');
    expect(out.distance).toBeGreaterThan(2);
    expect(out.acceptedMeanings).toEqual(['geçici', 'kısa ömürlü (mecaz)']);
  });
});

describe('generateProgressiveHint', () => {
  it('progressively reveals letters of the first accepted meaning preserving spacing and casing', () => {
    const target = 'Kısa Ömürlü, geçici';

    const step0 = generateProgressiveHint(target, 0);
    const step1 = generateProgressiveHint(target, 1);
    const step2 = generateProgressiveHint(target, 2);
    const step3 = generateProgressiveHint(target, 3);
    const step4 = generateProgressiveHint(target, 4);

    expect(step0).toBe('____ ______');
    expect(step1).toBe('K___ Ö_____');
    expect(step4).toBe('Kısa Ömürlü');
    expect(generateProgressiveHint(target, 7)).toBe('Kısa Ömürlü');

    // Reveal counts must be monotonically increasing
    const countRevealed = (s: string) =>
      Array.from(s).filter((ch) => ch !== '_' && ch !== ' ').length;

    expect(countRevealed(step0)).toBe(0);
    expect(countRevealed(step1)).toBe(2);
    expect(countRevealed(step2)).toBeGreaterThan(countRevealed(step1));
    expect(countRevealed(step3)).toBeGreaterThan(countRevealed(step2));
    expect(countRevealed(step4)).toBeGreaterThanOrEqual(countRevealed(step3));

    // Previously revealed characters remain revealed in later steps
    for (let i = 0; i < step4.length; i += 1) {
      if (step1[i] !== '_') expect(step2[i]).toBe(step1[i]);
      if (step2[i] !== '_') expect(step3[i]).toBe(step2[i]);
      if (step3[i] !== '_') expect(step4[i]).toBe(step3[i]);
    }
  });
});
