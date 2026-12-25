import type { EvaluationOutcome } from '../types/vocab';
import { evaluateEnglishAnswer } from './practiceModes';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function listenEnglishOnce(options?: {
  accent?: 'en-US' | 'en-GB';
  timeoutMs?: number;
}): {
  promise: Promise<{ transcript: string; confidence: number }>;
  stop: () => void;
} {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    return {
      promise: Promise.reject(
        new Error('Bu tarayıcı konuşma tanımayı desteklemiyor.'),
      ),
      stop: () => undefined,
    };
  }

  const recognition = new Ctor();
  recognition.lang = options?.accent ?? 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 3;
  recognition.continuous = false;

  let settled = false;
  let timer: number | null = null;

  const cleanup = () => {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
      timer = null;
    }
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
  };

  const promise = new Promise<{ transcript: string; confidence: number }>(
    (resolve, reject) => {
      const timeoutMs = options?.timeoutMs ?? 8000;
      if (typeof window !== 'undefined') {
        timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          try {
            recognition.abort();
          } catch {
            // ignore
          }
          cleanup();
          reject(new Error('Ses algılanamadı, tekrar dene.'));
        }, timeoutMs);
      }

      recognition.onresult = (event) => {
        if (settled) return;
        const firstResult = event.results?.[0];
        const alt = firstResult?.[0];
        const transcript = (alt?.transcript ?? '').trim();
        if (!transcript) return;
        settled = true;
        cleanup();
        resolve({
          transcript,
          confidence: Number.isFinite(alt?.confidence) ? alt.confidence : 0,
        });
      };

      recognition.onerror = (event) => {
        if (settled) return;
        settled = true;
        cleanup();
        const code = event?.error ?? '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          reject(new Error('Mikrofon izni verilmedi.'));
        } else if (code === 'no-speech') {
          reject(new Error('Ses algılanamadı, tekrar dene.'));
        } else if (code === 'network') {
          reject(new Error('Konuşma tanıma için internet bağlantısı gerekiyor.'));
        } else {
          reject(new Error('Ses tanıma sırasında bir sorun oluştu.'));
        }
      };

      recognition.onend = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Ses algılanamadı, tekrar dene.'));
      };

      try {
        recognition.start();
      } catch {
        settled = true;
        cleanup();
        reject(new Error('Mikrofon başlatılamadı.'));
      }
    },
  );

  const stop = () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };

  return { promise, stop };
}

export function evaluateSpokenAttempt(
  transcript: string,
  targetEnglish: string,
  fuzzyTolerance: boolean,
): EvaluationOutcome {
  return evaluateEnglishAnswer(transcript, targetEnglish, fuzzyTolerance);
}
