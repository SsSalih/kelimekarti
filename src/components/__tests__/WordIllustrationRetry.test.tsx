// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WordIllustration } from '../WordIllustration';

const WORD = {
  english: 'coffee',
  turkish: 'kahve',
  tags: [],
  wordType: 'term' as const,
  imageUrl: 'https://pictures.example/coffee.jpg',
};

describe('WordIllustration', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('asks again for a photo the picture site refused', async () => {
    const { container } = render(<WordIllustration word={WORD} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    await wait(9_000);
    expect(container.querySelector('img')).toBeNull();
    await wait(3_000);
    expect(container.querySelector('img')?.getAttribute('src')).toBe(WORD.imageUrl);
  });

  it('gives up on a photo that never loads', async () => {
    const { container } = render(<WordIllustration word={WORD} />);
    let requests = 0;
    for (let i = 0; i < 10; i += 1) {
      const img = container.querySelector('img');
      if (img) {
        requests += 1;
        fireEvent.error(img);
      }
      await wait(120_000);
    }
    expect(requests).toBe(5);
  });
});
