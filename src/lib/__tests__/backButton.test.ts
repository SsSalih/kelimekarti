import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { runBackHandler, useBackHandler } from '../backButton';

describe('back button', () => {
  it('closes the most recently opened screen first and reports when none is left', () => {
    const calls = vi.fn();
    const hook = renderHook(
      ({ lesson, sheet }) => {
        useBackHandler(sheet, () => calls('sheet'));
        useBackHandler(lesson, () => calls('lesson'));
      },
      { initialProps: { lesson: false, sheet: false } },
    );
    expect(runBackHandler()).toBe(false);
    hook.rerender({ lesson: true, sheet: false });
    hook.rerender({ lesson: true, sheet: true });
    act(() => void runBackHandler());
    expect(calls).toHaveBeenLastCalledWith('sheet');
    hook.rerender({ lesson: true, sheet: false });
    act(() => void runBackHandler());
    expect(calls).toHaveBeenLastCalledWith('lesson');
    hook.unmount();
    expect(runBackHandler()).toBe(false);
  });
});
