import { registerPlugin } from '@capacitor/core';
import { isNativeCapacitor, loadServerConfig, normalizeServerUrl } from './serverSync';
import { loadSettings } from './storage';

export interface SpeakOptions {
  rate?: number;
  accent?: 'en-US' | 'en-GB';
  voiceName?: string;
}

interface MurekkepTtsPlugin {
  speak(options: { text: string; lang?: string; rate?: number }): Promise<{ spoken: boolean }>;
  stop(): Promise<void>;
  isSupported(): Promise<{ supported: boolean }>;
}

const NativeTts = registerPlugin<MurekkepTtsPlugin>('MurekkepTts');

const MAX_AUDIO_CACHE_ENTRIES = 80;
const TTS_FETCH_TIMEOUT_MS = 4500;

const audioUrlCache = new Map<string, string>();
let currentAudio: HTMLAudioElement | null = null;
let activeSpeechSeq = 0;

function hasWebSpeech(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

// Pre-warm browser voice list so neural/online voices are ready on first click.
if (hasWebSpeech()) {
  try {
    window.speechSynthesis.getVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        try {
          window.speechSynthesis.getVoices();
        } catch {
          // ignore
        }
      });
    }
  } catch {
    // ignore restricted environments
  }
}

export function isTtsSupported(): boolean {
  if (isNativeCapacitor()) return true;
  if (typeof window !== 'undefined' && typeof Audio !== 'undefined') return true;
  return hasWebSpeech();
}

export function scoreEnglishVoice(
  voice: Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'>,
  accent: 'en-US' | 'en-GB',
): number {
  const normLang = (voice.lang || '').toLowerCase().replace(/_/g, '-');
  if (!normLang.startsWith('en')) return -1;

  const target = accent.toLowerCase();
  let score = normLang === target ? 50 : 20;

  const name = voice.name || '';
  if (/natural|neural/i.test(name)) {
    score += 60;
  }
  if (/online|google/i.test(name)) {
    score += 45;
  }
  if (/aria|jenny|guy|sonia|ryan|libby|samantha|daniel|karen|serena|enhanced|premium/i.test(name)) {
    score += 30;
  }
  if (
    /microsoft\s+(david|zira|hazel|george|susan|mark|richard|eva)/i.test(name) &&
    !/natural|online|neural/i.test(name)
  ) {
    score -= 25;
  }
  if (voice.default) {
    score += 2;
  }

  return score;
}

export function getAvailableEnglishVoices(
  accent: 'en-US' | 'en-GB',
): SpeechSynthesisVoice[] {
  if (!hasWebSpeech()) return [];
  try {
    return window.speechSynthesis
      .getVoices()
      .filter((voice) => (voice.lang || '').toLowerCase().replace(/_/g, '-').startsWith('en'))
      .sort((a, b) => scoreEnglishVoice(b, accent) - scoreEnglishVoice(a, accent));
  } catch {
    return [];
  }
}

export function pickBestEnglishVoice(
  voices: readonly SpeechSynthesisVoice[],
  accent: 'en-US' | 'en-GB',
  preferredVoiceName?: string,
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const preferred = (preferredVoiceName ?? '').trim();
  if (preferred) {
    const exact = voices.find((v) => v.name === preferred);
    if (exact) return exact;
  }

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const score = scoreEnglishVoice(voice, accent);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

function getCachedAudioUrl(key: string): string | null {
  const existing = audioUrlCache.get(key);
  if (!existing) return null;
  // Refresh LRU recency
  audioUrlCache.delete(key);
  audioUrlCache.set(key, existing);
  return existing;
}

function setCachedAudioUrl(key: string, objectUrl: string): void {
  if (audioUrlCache.has(key)) {
    const prev = audioUrlCache.get(key);
    audioUrlCache.delete(key);
    if (prev && prev !== objectUrl) {
      try {
        URL.revokeObjectURL(prev);
      } catch {
        // ignore
      }
    }
  }
  audioUrlCache.set(key, objectUrl);

  while (audioUrlCache.size > MAX_AUDIO_CACHE_ENTRIES) {
    const oldestKey = audioUrlCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldestUrl = audioUrlCache.get(oldestKey);
    audioUrlCache.delete(oldestKey);
    if (oldestUrl) {
      try {
        URL.revokeObjectURL(oldestUrl);
      } catch {
        // ignore
      }
    }
  }
}

function stopCurrentPlayback(): void {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }

  if (isNativeCapacitor()) {
    void NativeTts.stop().catch(() => undefined);
  }

  if (hasWebSpeech()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Gracefully ignore speech synthesis errors on restricted browsers.
    }
  }
}

export function stopSpeaking(): void {
  activeSpeechSeq += 1;
  stopCurrentPlayback();
}

function isNavigatorOnline(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  } catch {
    return true;
  }
}

async function tryServerAudio(
  text: string,
  accent: 'en-US' | 'en-GB',
  rate: number,
  seq: number,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return false;
  }

  const config = loadServerConfig();
  const base = normalizeServerUrl(config.serverUrl);
  if (!config.enabled || !base) return false;

  const cacheKey = `${accent}|${text.toLowerCase()}`;
  let objectUrl = getCachedAudioUrl(cacheKey);

  if (!objectUrl) {
    if (!isNavigatorOnline()) return false;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
    try {
      const headers: Record<string, string> = {};
      const apiKey = (config.apiKey ?? '').trim();
      if (apiKey) {
        headers['X-Api-Key'] = apiKey;
      }

      const endpoint = `${base}/api/tts?text=${encodeURIComponent(text)}&accent=${encodeURIComponent(accent)}`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      if (!res.ok) return false;
      const blob = await res.blob();
      if (!blob || blob.size <= 200) return false;
      if (seq !== activeSpeechSeq) return true; // Superseded cleanly

      objectUrl = URL.createObjectURL(blob);
      setCachedAudioUrl(cacheKey, objectUrl);
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }

  if (seq !== activeSpeechSeq) return true;

  try {
    const audio = new Audio(objectUrl);
    audio.playbackRate = rate;
    currentAudio = audio;
    audio.addEventListener('ended', () => {
      if (currentAudio === audio) {
        currentAudio = null;
      }
    });
    await audio.play();
    return true;
  } catch {
    if (currentAudio) {
      currentAudio = null;
    }
    return false;
  }
}

async function tryNativeAndroidTts(
  text: string,
  accent: 'en-US' | 'en-GB',
  rate: number,
  seq: number,
): Promise<boolean> {
  if (!isNativeCapacitor() || seq !== activeSpeechSeq) return false;
  try {
    const result = await NativeTts.speak({ text, lang: accent, rate });
    return Boolean(result?.spoken);
  } catch {
    return false;
  }
}

function tryWebSpeech(
  text: string,
  accent: 'en-US' | 'en-GB',
  rate: number,
  seq: number,
  preferredVoiceName?: string,
): boolean {
  if (!hasWebSpeech() || seq !== activeSpeechSeq) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = rate;

    const bestVoice = pickBestEnglishVoice(synth.getVoices(), accent, preferredVoiceName);
    if (bestVoice) {
      utterance.voice = bestVoice;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

async function playLayeredTts(
  text: string,
  accent: 'en-US' | 'en-GB',
  rate: number,
  seq: number,
  preferredVoiceName?: string,
): Promise<void> {
  // Layer 1: Server cached natural MP3 (dictionary human audio / neural TTS)
  const serverOk = await tryServerAudio(text, accent, rate, seq);
  if (serverOk || seq !== activeSpeechSeq) return;

  // Layer 2: Offline Android native TextToSpeech plugin
  const nativeOk = await tryNativeAndroidTts(text, accent, rate, seq);
  if (nativeOk || seq !== activeSpeechSeq) return;

  // Layer 3: Upgraded Web Speech API (honors manual voice selection or best Natural/Google voice)
  tryWebSpeech(text, accent, rate, seq, preferredVoiceName);
}

export function speakEnglish(text: string, opts: SpeakOptions = {}): boolean {
  if (!isTtsSupported()) return false;

  const trimmed = text.trim();
  if (!trimmed) return false;

  const accent = opts.accent ?? 'en-US';
  const rawRate = opts.rate ?? 0.95;
  const rate = Math.min(1.8, Math.max(0.5, Number.isFinite(rawRate) ? rawRate : 0.95));
  const preferredVoiceName =
    opts.voiceName !== undefined ? opts.voiceName : loadSettings().ttsVoiceName;

  stopCurrentPlayback();
  const seq = ++activeSpeechSeq;
  void playLayeredTts(trimmed, accent, rate, seq, preferredVoiceName);
  return true;
}
