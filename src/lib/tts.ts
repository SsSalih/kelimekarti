export interface SpeakOptions {
  rate?: number;
  accent?: 'en-US' | 'en-GB';
}

export function isTtsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Gracefully ignore speech synthesis errors on restricted browsers.
  }
}

function pickEnglishVoice(accent: 'en-US' | 'en-GB'): SpeechSynthesisVoice | null {
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    const target = accent.toLowerCase();
    const langPrefix = target.slice(0, 2);

    const exactMatches = voices.filter((v) => v.lang.toLowerCase() === target);
    if (exactMatches.length > 0) {
      return exactMatches.find((v) => v.localService) ?? exactMatches[0];
    }

    const prefixMatches = voices.filter((v) =>
      v.lang.toLowerCase().startsWith(langPrefix),
    );
    if (prefixMatches.length > 0) {
      return prefixMatches.find((v) => v.localService) ?? prefixMatches[0];
    }

    return null;
  } catch {
    return null;
  }
}

export function speakEnglish(text: string, opts: SpeakOptions = {}): boolean {
  if (!isTtsSupported()) return false;

  const trimmed = text.trim();
  if (!trimmed) return false;

  const accent = opts.accent ?? 'en-US';
  const rawRate = opts.rate ?? 0.95;
  const rate = Math.min(1.8, Math.max(0.5, Number.isFinite(rawRate) ? rawRate : 0.95));

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new window.SpeechSynthesisUtterance(trimmed);
    utterance.lang = accent;
    utterance.rate = rate;

    const voice = pickEnglishVoice(accent);
    if (voice) {
      utterance.voice = voice;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
