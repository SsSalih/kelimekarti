import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MatchGameBoard } from '../MatchGameBoard';
import type { VocabWord } from '../../types/vocab';

vi.mock('../../context/VocabContext', () => ({
  useVocab: () => ({
    settings: {
      soundEffects: false,
      ttsAutoPlay: false,
      ttsRate: 0.95,
      ttsAccent: 'en-US' as const,
    },
  }),
}));

vi.mock('../../lib/audio', () => ({
  playStampCorrect: vi.fn(),
  playStampWrong: vi.fn(),
}));

vi.mock('../../lib/tts', () => ({
  speakEnglish: vi.fn(),
}));

function makeWord(id: string, english: string, turkish: string): VocabWord {
  const now = '2026-12-25T10:00:00.000Z';
  return {
    id,
    english,
    turkish,
    tags: [],
    status: 'learning',
    strength: 80,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

describe('MatchGameBoard', () => {
  it('keeps button positions strictly fixed and marks matched pairs green even when words prop updates', async () => {
    const baseWords: VocabWord[] = [
      makeWord('1', 'apple', 'elma'),
      makeWord('2', 'book', 'kitap'),
      makeWord('3', 'cloud', 'bulut'),
      makeWord('4', 'river', 'nehir'),
      makeWord('5', 'stone', 'taş'),
    ];

    const onRecordMatch = vi.fn(async () => undefined);
    const { rerender, container } = render(
      <MatchGameBoard
        words={baseWords}
        onExit={vi.fn()}
        onReplay={vi.fn()}
        onRecordMatch={onRecordMatch}
      />,
    );

    const getColumnTexts = () => {
      const cols = container.querySelectorAll('.grid-cols-2 > div');
      const left = Array.from(cols[0].querySelectorAll('button')).map((b) =>
        b.textContent?.trim(),
      );
      const right = Array.from(cols[1].querySelectorAll('button')).map((b) =>
        b.textContent?.trim(),
      );
      return { left, right };
    };

    const initialOrder = getColumnTexts();
    expect(initialOrder.left).toHaveLength(5);
    expect(initialOrder.right).toHaveLength(5);

    const getWordButton = (word: string) =>
      screen.getByText(word).closest('button') as HTMLButtonElement;

    // Match pair 1: apple <-> elma
    fireEvent.click(getWordButton('apple'));
    fireEvent.click(getWordButton('elma'));

    // Simulate VocabContext creating a brand new words array reference
    const updatedWords1 = baseWords.map((w) =>
      w.id === '1' ? { ...w, correctCount: 1, updatedAt: '2026-12-25T10:01:00.000Z' } : { ...w },
    );
    rerender(
      <MatchGameBoard
        words={updatedWords1}
        onExit={vi.fn()}
        onReplay={vi.fn()}
        onRecordMatch={onRecordMatch}
      />,
    );

    expect(getColumnTexts()).toEqual(initialOrder);
    const appleBtn = getWordButton('apple');
    const elmaBtn = getWordButton('elma');
    expect(appleBtn.disabled).toBe(true);
    expect(elmaBtn.disabled).toBe(true);
    expect(appleBtn.className).toContain('text-emerald');
    expect(elmaBtn.className).toContain('text-emerald');

    // Match pair 2: river <-> nehir
    fireEvent.click(getWordButton('river'));
    fireEvent.click(getWordButton('nehir'));

    const updatedWords2 = updatedWords1.map((w) =>
      w.id === '4' ? { ...w, correctCount: 1, updatedAt: '2026-12-25T10:02:00.000Z' } : { ...w },
    );
    rerender(
      <MatchGameBoard
        words={updatedWords2}
        onExit={vi.fn()}
        onReplay={vi.fn()}
        onRecordMatch={onRecordMatch}
      />,
    );

    expect(getColumnTexts()).toEqual(initialOrder);
    expect(getWordButton('river').disabled).toBe(true);
    expect(getWordButton('nehir').disabled).toBe(true);
  });
});
