import { registerPlugin } from '@capacitor/core';
import { isNativeCapacitor, loadServerConfig, normalizeServerUrl } from './serverSync';
import { loadSettings } from './storage';

export interface SpeakOptions {
  rate?: number;
  accent?: 'en-US' | 'en-GB';
  voiceName?: string;
  /** Called once when the text has been read to its end, not when it is stopped. */
  onEnd?: () => void;
}

interface MurekkepTtsPlugin {
  speak(options: { text: string; lang?: string; rate?: number }): Promise<{ spoken: boolean }>;
  stop(): Promise<void>;
  isSupported(): Promise<{ supported: boolean }>;
}

const NativeTts = registerPlugin<MurekkepTtsPlugin>('MurekkepTts');

const MAX_AUDIO_CACHE_ENTRIES = 80;
const TTS_FETCH_TIMEOUT_MS = 4500;
/** How long a tap waits for the recording before the voice of the device speaks instead. */
const RECORDING_PATIENCE_MS = 350;
const SERVER_REST_MS = 30_000;
/** Not one of the service worker's own caches, which are cleared on every update. */
export const AUDIO_STORE = 'murekkep-tts-v1';

const audioUrlCache = new Map<string, string>();
const audioDownloads = new Map<string, Promise<string | null>>();
let serverRestUntil = 0;
let preloadRun = 0;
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

function rememberAudio(key: string, blob: Blob): string {
  const objectUrl = URL.createObjectURL(blob);
  audioUrlCache.set(key, objectUrl);
  while (audioUrlCache.size > MAX_AUDIO_CACHE_ENTRIES) {
    const [oldestKey, oldestUrl] = audioUrlCache.entries().next().value as [string, string];
    audioUrlCache.delete(oldestKey);
    URL.revokeObjectURL(oldestUrl);
  }
  return objectUrl;
}

async function openAudioStore(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(AUDIO_STORE);
  } catch {
    return null;
  }
}

async function downloadAudio(text: string, accent: 'en-US' | 'en-GB', key: string): Promise<string | null> {
  // Kept under an address of its own, so a recording survives a change of server address
  const storeUrl = `https://murekkep.invalid/tts/${encodeURIComponent(key)}`;
  const store = await openAudioStore();
  const stored = await store?.match(storeUrl).catch(() => undefined);
  if (stored) return rememberAudio(key, await stored.blob());

  const config = loadServerConfig();
  const base = normalizeServerUrl(config.serverUrl);
  if (!config.enabled || !base || !isNavigatorOnline()) return null;
  if (Date.now() < serverRestUntil) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
  try {
    const apiKey = (config.apiKey ?? '').trim();
    const endpoint = `${base}/api/tts?text=${encodeURIComponent(text)}&accent=${encodeURIComponent(accent)}`;
    const res = await fetch(endpoint, {
      headers: apiKey ? { 'X-Api-Key': apiKey } : {},
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (blob.size <= 200) return null;
    void store
      ?.put(storeUrl, new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } }))
      .catch(() => undefined);
    return rememberAudio(key, blob);
  } catch {
    // Away from home every word would wait for the same dead address
    serverRestUntil = Date.now() + SERVER_REST_MS;
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** The recording for a text, downloaded once even when it is asked for several times. */
function loadAudio(text: string, accent: 'en-US' | 'en-GB'): Promise<string | null> {
  const key = `${accent}|${text.toLowerCase()}`;
  const ready = audioUrlCache.get(key);
  if (ready) {
    audioUrlCache.delete(key);
    audioUrlCache.set(key, ready);
    return Promise.resolve(ready);
  }
  const running = audioDownloads.get(key);
  if (running) return running;
  const download = downloadAudio(text, accent, key)
    .catch(() => null)
    .finally(() => audioDownloads.delete(key));
  audioDownloads.set(key, download);
  return download;
}

/** Fetches recordings ahead of time, one after another, so they play the moment they are needed. */
export function preloadSpeech(texts: readonly string[], accent: 'en-US' | 'en-GB' = 'en-US'): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  const run = ++preloadRun;
  void (async () => {
    for (const text of texts) {
      if (run !== preloadRun) return;
      if (text.trim()) await loadAudio(text.trim(), accent);
    }
  })();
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
  patienceMs: number,
  onEnd?: () => void,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

  const objectUrl = await Promise.race([
    loadAudio(text, accent),
    new Promise<null>((resolve) => window.setTimeout(resolve, patienceMs, null)),
  ]);
  if (seq !== activeSpeechSeq) return true; // Superseded cleanly
  if (!objectUrl) return false;

  try {
    const audio = new Audio(objectUrl);
    audio.playbackRate = rate;
    currentAudio = audio;
    audio.addEventListener('ended', () => {
      if (currentAudio === audio) currentAudio = null;
      if (seq === activeSpeechSeq) onEnd?.();
    });
    await audio.play();
    return true;
  } catch {
    if (seq !== activeSpeechSeq) return true;
    currentAudio = null;
    return false;
  }
}

async function tryNativeAndroidTts(
  text: string,
  accent: 'en-US' | 'en-GB',
  rate: number,
  seq: number,
  onEnd?: () => void,
): Promise<boolean> {
  if (!isNativeCapacitor() || seq !== activeSpeechSeq) return false;
  try {
    const result = await NativeTts.speak({ text, lang: accent, rate });
    if (!result?.spoken) return false;
    // The plugin does not tell when it is done
    if (onEnd) {
      window.setTimeout(() => {
        if (seq === activeSpeechSeq) onEnd();
      }, 600 + (text.length * 70) / rate);
    }
    return true;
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
  onEnd?: () => void,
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

    if (onEnd) {
      utterance.onend = () => {
        if (seq === activeSpeechSeq) onEnd();
      };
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
  onEnd?: () => void,
): Promise<void> {
  // Layer 1: Server cached natural MP3 (dictionary human audio / neural TTS)
  const hasDeviceVoice = isNativeCapacitor() || hasWebSpeech();
  const patience = hasDeviceVoice ? RECORDING_PATIENCE_MS : TTS_FETCH_TIMEOUT_MS;
  const serverOk = await tryServerAudio(text, accent, rate, seq, patience, onEnd);
  if (serverOk || seq !== activeSpeechSeq) return;

  // Layer 2: Offline Android native TextToSpeech plugin
  const nativeOk = await tryNativeAndroidTts(text, accent, rate, seq, onEnd);
  if (nativeOk || seq !== activeSpeechSeq) return;

  // Layer 3: Upgraded Web Speech API (honors manual voice selection or best Natural/Google voice)
  tryWebSpeech(text, accent, rate, seq, preferredVoiceName, onEnd);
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
  void playLayeredTts(trimmed, accent, rate, seq, preferredVoiceName, opts.onEnd);
  return true;
}
