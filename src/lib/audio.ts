type AudioContextConstructor = typeof AudioContext;

let cachedCtx: AudioContext | null = null;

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
    }
    if (cachedCtx.state === 'suspended') {
      void cachedCtx.resume().catch(() => {});
    }
    return cachedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startTime: number;
    duration: number;
    volume: number;
  },
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.startFreq, opts.startTime);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.endFreq),
      opts.startTime + opts.duration,
    );
  }

  gain.gain.setValueAtTime(0.0001, opts.startTime);
  gain.gain.linearRampToValueAtTime(opts.volume, opts.startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(opts.startTime);
  osc.stop(opts.startTime + opts.duration + 0.01);
}

/**
 * Subtle tactile paper-flip sound using a short filtered noise burst.
 */
export function playCardFlip(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const duration = 0.085;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + duration);
    filter.Q.setValueAtTime(0.9, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration + 0.01);
  } catch {
    // No-op when Web Audio is unavailable.
  }
}

/**
 * Warm harmonic ink-stamp sound for correct / close answers.
 */
export function playStampCorrect(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    playTone(ctx, {
      type: 'triangle',
      startFreq: 523.25, // C5
      startTime: now,
      duration: 0.14,
      volume: 0.09,
    });
    playTone(ctx, {
      type: 'sine',
      startFreq: 659.25, // E5
      startTime: now + 0.06,
      duration: 0.19,
      volume: 0.08,
    });
    playTone(ctx, {
      type: 'sine',
      startFreq: 783.99, // G5
      startTime: now + 0.11,
      duration: 0.22,
      volume: 0.06,
    });
  } catch {
    // No-op when Web Audio is unavailable.
  }
}

/**
 * Soft muted wooden thud for wrong answers.
 */
export function playStampWrong(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    playTone(ctx, {
      type: 'triangle',
      startFreq: 196,
      endFreq: 122,
      startTime: now,
      duration: 0.18,
      volume: 0.11,
    });
    playTone(ctx, {
      type: 'sine',
      startFreq: 145,
      endFreq: 98,
      startTime: now + 0.07,
      duration: 0.16,
      volume: 0.07,
    });
  } catch {
    // No-op when Web Audio is unavailable.
  }
}

/**
 * Crisp mechanical tick for sprint timer feedback.
 */
export function playSprintTick(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    playTone(ctx, {
      type: 'sine',
      startFreq: 1050,
      endFreq: 420,
      startTime: now,
      duration: 0.032,
      volume: 0.04,
    });
  } catch {
    // No-op when Web Audio is unavailable.
  }
}

/**
 * Delicate nib tap for progressive hint reveals.
 */
export function playHintClick(enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    playTone(ctx, {
      type: 'triangle',
      startFreq: 760,
      endFreq: 540,
      startTime: now,
      duration: 0.055,
      volume: 0.055,
    });
  } catch {
    // No-op when Web Audio is unavailable.
  }
}
