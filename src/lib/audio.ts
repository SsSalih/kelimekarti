type AudioContextConstructor = typeof AudioContext;

export type SoundName = 'correct' | 'wrong' | 'flip' | 'tick' | 'hint' | 'know' | 'learn' | 'save' | 'undo';

let cachedCtx: AudioContext | null = null;
let cachedOutput: AudioNode | null = null;
const buffers = new Map<SoundName, AudioBuffer>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor: AudioContextConstructor | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioContextConstructor })
        .webkitAudioContext;
    if (!Ctor) return null;

    if (!cachedCtx || cachedCtx.state === 'closed') {
      cachedCtx = new Ctor();
      cachedOutput = null;
      buffers.clear();
    }
    if (cachedCtx.state !== 'running') {
      void cachedCtx.resume().catch(() => {});
    }
    return cachedCtx;
  } catch {
    return null;
  }
}

/** Overlapping sounds (fast sprint answers) go through a limiter so they never crackle. */
function getOutput(ctx: AudioContext): AudioNode {
  if (!cachedOutput) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    limiter.connect(ctx.destination);
    cachedOutput = limiter;
  }
  return cachedOutput;
}

// Sounds are computed sample by sample, so phone and browser play exactly the same waveform.

interface Recipe {
  duration: number;
  /** Loudest sample after normalising, 0..1 */
  peak: number;
  paint: (out: Float32Array, sampleRate: number) => void;
}

/** Struck note: instant attack, higher partials die away faster than the fundamental. */
function addNote(
  out: Float32Array,
  sampleRate: number,
  opts: {
    at: number;
    freq: number;
    endFreq?: number;
    decay: number;
    level: number;
    /** [frequency ratio, level, decay ratio] */
    partials: ReadonlyArray<readonly [number, number, number]>;
  },
): void {
  const start = Math.floor(opts.at * sampleRate);
  const endFreq = opts.endFreq ?? opts.freq;
  for (const [ratio, level, decayRatio] of opts.partials) {
    if (Math.max(opts.freq, endFreq) * ratio > sampleRate * 0.45) continue;
    let phase = 0;
    for (let i = start; i < out.length; i += 1) {
      const t = (i - start) / sampleRate;
      const attack = Math.min(1, t / 0.0015);
      // The pitch settles within the first moments, like a struck object
      const freq = endFreq + (opts.freq - endFreq) * Math.exp(-t / 0.03);
      out[i] += Math.sin(phase) * attack * Math.exp(-t / (opts.decay * decayRatio)) * level * opts.level;
      phase += (2 * Math.PI * freq * ratio) / sampleRate;
    }
  }
}

/** Short burst of band-limited noise: the sharp edge at the front of a sound. */
function addNoise(
  out: Float32Array,
  sampleRate: number,
  opts: { at: number; freq: number; q: number; attack: number; decay: number; level: number },
): void {
  const start = Math.floor(opts.at * sampleRate);
  const f = 2 * Math.sin((Math.PI * Math.min(opts.freq, sampleRate / 7)) / sampleRate);
  let low = 0;
  let band = 0;
  let seed = 0x2f6e2b1;
  for (let i = start; i < out.length; i += 1) {
    const t = (i - start) / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const white = seed / 0x80000000;
    low += f * band;
    band += f * (white - low - band / opts.q);
    out[i] += band * Math.min(1, t / opts.attack) * Math.exp(-t / opts.decay) * opts.level;
  }
}

const BELL = [
  [1, 1, 1],
  [2, 0.32, 0.6],
  [3.01, 0.2, 0.35],
  [5.43, 0.1, 0.16],
] as const;

// Phone speakers barely play anything under 300 Hz, so the low knock carries strong overtones
const KNOCK = [
  [1, 1, 1],
  [2, 0.75, 0.8],
  [3, 0.45, 0.6],
  [4.2, 0.18, 0.3],
] as const;

const RECIPES: Record<SoundName, Recipe> = {
  // Crisp click, then two bright rising notes (B5 to E6)
  correct: {
    duration: 0.5,
    peak: 0.42,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 5200, q: 1.2, attack: 0.0004, decay: 0.005, level: 0.5 });
      addNote(out, sr, { at: 0, freq: 240, endFreq: 120, decay: 0.03, level: 0.45, partials: [[1, 1, 1]] });
      addNote(out, sr, { at: 0, freq: 987.77, decay: 0.07, level: 0.7, partials: BELL });
      addNoise(out, sr, { at: 0.075, freq: 6000, q: 1.2, attack: 0.0004, decay: 0.004, level: 0.3 });
      addNote(out, sr, { at: 0.075, freq: 1318.51, decay: 0.12, level: 0.9, partials: BELL });
    },
  },
  // Two dry falling knocks: clearly different from "correct" without being harsh
  wrong: {
    duration: 0.38,
    peak: 0.42,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 2200, q: 1, attack: 0.0004, decay: 0.006, level: 0.5 });
      addNote(out, sr, { at: 0, freq: 350, endFreq: 311.13, decay: 0.05, level: 0.8, partials: KNOCK });
      addNoise(out, sr, { at: 0.105, freq: 1700, q: 1, attack: 0.0004, decay: 0.007, level: 0.5 });
      addNote(out, sr, { at: 0.105, freq: 262, endFreq: 220, decay: 0.075, level: 1, partials: KNOCK });
    },
  },
  // Card edge: a quick swish that ends in a snap
  flip: {
    duration: 0.13,
    peak: 0.15,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 2600, q: 0.9, attack: 0.03, decay: 0.022, level: 0.6 });
      addNoise(out, sr, { at: 0.05, freq: 4200, q: 1.1, attack: 0.0005, decay: 0.007, level: 0.9 });
    },
  },
  tick: {
    duration: 0.05,
    peak: 0.13,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 4800, q: 2, attack: 0.0003, decay: 0.003, level: 0.6 });
      addNote(out, sr, { at: 0, freq: 1900, decay: 0.007, level: 0.7, partials: [[1, 1, 1]] });
    },
  },
  hint: {
    duration: 0.12,
    peak: 0.2,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 4200, q: 1.5, attack: 0.0003, decay: 0.003, level: 0.4 });
      addNote(out, sr, { at: 0, freq: 880, endFreq: 784, decay: 0.022, level: 0.8, partials: BELL });
    },
  },
  // "Biliyorum": one bright confirming ping, shorter than a correct answer
  know: {
    duration: 0.3,
    peak: 0.32,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 5200, q: 1.2, attack: 0.0004, decay: 0.004, level: 0.4 });
      addNote(out, sr, { at: 0, freq: 1174.66, decay: 0.035, level: 0.6, partials: BELL });
      addNote(out, sr, { at: 0.05, freq: 1567.98, decay: 0.07, level: 0.9, partials: BELL });
    },
  },
  // "Öğren": two warm quick taps, like a card dropped on the pile
  learn: {
    duration: 0.26,
    peak: 0.32,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 3200, q: 1.1, attack: 0.0004, decay: 0.005, level: 0.45 });
      addNote(out, sr, { at: 0, freq: 523.25, decay: 0.03, level: 0.8, partials: KNOCK });
      addNoise(out, sr, { at: 0.07, freq: 3800, q: 1.1, attack: 0.0004, decay: 0.004, level: 0.35 });
      addNote(out, sr, { at: 0.07, freq: 698.46, decay: 0.05, level: 0.9, partials: KNOCK });
    },
  },
  // Added to the notebook: paper brush and a single soft note
  save: {
    duration: 0.24,
    peak: 0.28,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 3000, q: 0.9, attack: 0.012, decay: 0.014, level: 0.6 });
      addNote(out, sr, { at: 0.035, freq: 880, decay: 0.055, level: 0.9, partials: BELL });
    },
  },
  // Taken off a list: the pitch drops
  undo: {
    duration: 0.18,
    peak: 0.24,
    paint: (out, sr) => {
      addNoise(out, sr, { at: 0, freq: 2600, q: 1.1, attack: 0.0004, decay: 0.004, level: 0.35 });
      addNote(out, sr, { at: 0, freq: 660, endFreq: 440, decay: 0.04, level: 0.9, partials: BELL });
    },
  },
};

/** Computes one sound as mono samples. */
export function renderSound(name: SoundName, sampleRate: number): Float32Array<ArrayBuffer> {
  const recipe = RECIPES[name];
  const out = new Float32Array(Math.ceil(recipe.duration * sampleRate));
  recipe.paint(out, sampleRate);

  // Fade the last 15 ms to silence so the end never clicks
  const fade = Math.min(out.length, Math.floor(0.015 * sampleRate));
  for (let i = 0; i < fade; i += 1) out[out.length - 1 - i] *= i / fade;

  let max = 0;
  for (const sample of out) max = Math.max(max, Math.abs(sample));
  if (max > 0) {
    const scale = recipe.peak / max;
    for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  }
  return out;
}

function play(name: SoundName, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    let buffer = buffers.get(name);
    if (!buffer) {
      const samples = renderSound(name, ctx.sampleRate);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      buffers.set(name, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(getOutput(ctx));
    source.start();
  } catch {
    // No-op when Web Audio is unavailable.
  }
}

/** Card turning over or moving on to the next one. */
export function playCardFlip(enabled = true): void {
  play('flip', enabled);
}

/** Correct and close answers. */
export function playStampCorrect(enabled = true): void {
  play('correct', enabled);
}

/** Wrong answers. */
export function playStampWrong(enabled = true): void {
  play('wrong', enabled);
}

/** Last seconds of the sprint timer. */
export function playSprintTick(enabled = true): void {
  play('tick', enabled);
}

/** Hints, tabs, filters and other small buttons. */
export function playHintClick(enabled = true): void {
  play('hint', enabled);
}

/** "Biliyorum" on a card. */
export function playKnow(enabled = true): void {
  play('know', enabled);
}

/** "Öğren" on a card. */
export function playLearn(enabled = true): void {
  play('learn', enabled);
}

/** Word added to the notebook. */
export function playSave(enabled = true): void {
  play('save', enabled);
}

/** Word taken off one of the lists. */
export function playUndo(enabled = true): void {
  play('undo', enabled);
}
