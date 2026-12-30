import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VocabWord } from '../../types/vocab';
import { SEED_WORDS } from '../../lib/seedData';
import { FlashCard3D } from '../FlashCard3D';

const sounds = vi.hoisted(() => ({
  playCardFlip: vi.fn(),
  playKnow: vi.fn(),
  playLearn: vi.fn(),
  playSave: vi.fn(),
  playUndo: vi.fn(),
}));
vi.mock('../../lib/audio', () => sounds);
vi.mock('../../context/VocabContext', () => ({
  useVocab: () => ({
    settings: { soundEffects: true, decayHalfLifeDays: 14 },
    toggleLearnList: vi.fn(),
  }),
}));

function show(patch: Partial<VocabWord>) {
  const word = { ...SEED_WORDS[0], id: 'w1', status: 'learning', ...patch } as VocabWord;
  render(<FlashCard3D word={word} onToggleKnown={vi.fn()} onToggleNotebook={vi.fn()} />);
}

function played(): string[] {
  return Object.entries(sounds).flatMap(([name, fn]) => fn.mock.calls.map(() => name));
}

describe('card button sounds', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['Öğren', { learnListAt: null }, 'playLearn'],
    ['Öğrenilecek', { learnListAt: '2026-12-30T10:00:00.000Z' }, 'playUndo'],
    ['Biliyorum', {}, 'playKnow'],
    ['Öğrenildi', { status: 'known' }, 'playUndo'],
  ] as const)('%s plays exactly one sound', (label, patch, sound) => {
    show(patch as Partial<VocabWord>);
    const button = screen
      .getAllByRole('button')
      .find((b) => b.tagName === 'BUTTON' && b.textContent?.trim() === label);
    fireEvent.click(button!);
    expect(played()).toEqual([sound]);
  });

  it.each([
    ['Kelime Defterine ekle', false, 'playSave'],
    ['Kelime Defterinden çıkar', true, 'playUndo'],
  ] as const)('%s plays exactly one sound', (label, inNotebook, sound) => {
    show({ inNotebook });
    fireEvent.click(screen.getAllByLabelText(label)[0]);
    expect(played()).toEqual([sound]);
  });
});
