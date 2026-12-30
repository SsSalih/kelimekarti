import { describe, expect, it } from 'vitest';
import { renderSound, type SoundName } from '../audio';

const NAMES: SoundName[] = ['correct', 'wrong', 'flip', 'tick', 'hint', 'know', 'learn', 'save', 'undo'];

function peakOf(samples: Float32Array): number {
  return samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
}

/** Strength of one frequency in the samples */
function toneLevel(samples: Float32Array, freq: number, sampleRate: number): number {
  let re = 0;
  let im = 0;
  samples.forEach((s, i) => {
    const a = (2 * Math.PI * freq * i) / sampleRate;
    re += s * Math.cos(a);
    im += s * Math.sin(a);
  });
  return Math.hypot(re, im) / samples.length;
}

describe('renderSound', () => {
  it.each([44100, 48000])('stays finite, unclipped and ends in silence at %i Hz', (sampleRate) => {
    for (const name of NAMES) {
      const samples = renderSound(name, sampleRate);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(peakOf(samples)).toBeGreaterThan(0.1);
      expect(peakOf(samples)).toBeLessThan(0.5);
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.001);
    }
  });

  it('answers at once: the loud part starts within 10 ms', () => {
    for (const name of ['correct', 'wrong'] as const) {
      const samples = renderSound(name, 48000);
      expect(peakOf(samples.slice(0, 480))).toBeGreaterThan(peakOf(samples) * 0.4);
    }
  });

  it('keeps correct bright and wrong low', () => {
    const correct = renderSound('correct', 48000);
    const wrong = renderSound('wrong', 48000);
    expect(toneLevel(correct, 1318.51, 48000)).toBeGreaterThan(toneLevel(wrong, 1318.51, 48000) * 5);
    expect(toneLevel(wrong, 440, 48000)).toBeGreaterThan(toneLevel(correct, 440, 48000) * 5);
  });
});
