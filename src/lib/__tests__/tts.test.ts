import { describe, expect, it } from 'vitest';
import { pickBestEnglishVoice, scoreEnglishVoice } from '../tts';

function makeVoice(
  overrides: Partial<SpeechSynthesisVoice> & { name: string; lang: string },
): SpeechSynthesisVoice {
  return {
    voiceURI: overrides.voiceURI ?? overrides.name,
    name: overrides.name,
    lang: overrides.lang,
    localService: overrides.localService ?? false,
    default: overrides.default ?? false,
  };
}

describe('TTS voice scoring and selection', () => {
  it('prefers natural/online/google voices over legacy robotic local SAPI5 voices for en-US', () => {
    const david = makeVoice({
      name: 'Microsoft David Desktop - English (United States)',
      lang: 'en-US',
      localService: true,
      default: true,
    });
    const zira = makeVoice({
      name: 'Microsoft Zira Desktop - English (United States)',
      lang: 'en-US',
      localService: true,
    });
    const googleUs = makeVoice({
      name: 'Google US English',
      lang: 'en-US',
      localService: false,
    });
    const ariaNatural = makeVoice({
      name: 'Microsoft Aria Online (Natural) - English (United States)',
      lang: 'en-US',
      localService: false,
    });

    expect(scoreEnglishVoice(ariaNatural, 'en-US')).toBeGreaterThan(
      scoreEnglishVoice(googleUs, 'en-US'),
    );
    expect(scoreEnglishVoice(googleUs, 'en-US')).toBeGreaterThan(
      scoreEnglishVoice(david, 'en-US'),
    );
    expect(scoreEnglishVoice(googleUs, 'en-US')).toBeGreaterThan(
      scoreEnglishVoice(zira, 'en-US'),
    );

    expect(pickBestEnglishVoice([david, zira, googleUs, ariaNatural], 'en-US')).toBe(
      ariaNatural,
    );
    expect(pickBestEnglishVoice([david, zira, googleUs], 'en-US')).toBe(googleUs);
  });

  it('prefers Sonia Online (Natural) / Google UK English Female over Hazel for en-GB', () => {
    const hazel = makeVoice({
      name: 'Microsoft Hazel Desktop - English (Great Britain)',
      lang: 'en-GB',
      localService: true,
      default: true,
    });
    const googleUk = makeVoice({
      name: 'Google UK English Female',
      lang: 'en-GB',
      localService: false,
    });
    const soniaNatural = makeVoice({
      name: 'Microsoft Sonia Online (Natural) - English (United Kingdom)',
      lang: 'en-GB',
      localService: false,
    });

    expect(scoreEnglishVoice(soniaNatural, 'en-GB')).toBeGreaterThan(
      scoreEnglishVoice(hazel, 'en-GB'),
    );
    expect(scoreEnglishVoice(googleUk, 'en-GB')).toBeGreaterThan(
      scoreEnglishVoice(hazel, 'en-GB'),
    );
    expect(pickBestEnglishVoice([hazel, googleUk, soniaNatural], 'en-GB')).toBe(
      soniaNatural,
    );
    expect(pickBestEnglishVoice([hazel, googleUk], 'en-GB')).toBe(googleUk);
  });

  it('ignores non-English voices and returns null for empty lists', () => {
    const turkish = makeVoice({
      name: 'Microsoft Tolga - Turkish (Turkey)',
      lang: 'tr-TR',
      localService: true,
      default: true,
    });
    const german = makeVoice({
      name: 'Google Deutsch',
      lang: 'de-DE',
      localService: false,
    });

    expect(scoreEnglishVoice(turkish, 'en-US')).toBe(-1);
    expect(scoreEnglishVoice(german, 'en-GB')).toBe(-1);
    expect(pickBestEnglishVoice([turkish, german], 'en-US')).toBeNull();
    expect(pickBestEnglishVoice([], 'en-US')).toBeNull();
  });

  it('handles underscore locale codes and falls back to other English accent if needed', () => {
    const ukOnly = makeVoice({
      name: 'Google UK English Male',
      lang: 'en_GB',
      localService: false,
    });

    expect(scoreEnglishVoice(ukOnly, 'en-GB')).toBeGreaterThan(
      scoreEnglishVoice(ukOnly, 'en-US'),
    );
    expect(pickBestEnglishVoice([ukOnly], 'en-US')).toBe(ukOnly);
  });
});
