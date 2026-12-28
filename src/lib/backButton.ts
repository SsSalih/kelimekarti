import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    /** Called by MainActivity; false lets Android leave the app. */
    murekkepBack?: () => boolean;
  }
}

const handlers: Array<() => void> = [];

/** While active, the back button runs onBack. The most recently opened screen goes first. */
export function useBackHandler(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!active) return;
    const handler = () => latest.current();
    handlers.push(handler);
    return () => {
      handlers.splice(handlers.indexOf(handler), 1);
    };
  }, [active]);
}

/** Closes the topmost open screen; false when none is open. */
export function runBackHandler(): boolean {
  const handler = handlers.at(-1);
  handler?.();
  return handler !== undefined;
}

const remembered = new Map<string, unknown>();

/** State that survives leaving a page and coming back to it, until the app closes. */
export function useRememberedState<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() =>
    remembered.has(key) ? (remembered.get(key) as T) : initial(),
  );
  useEffect(() => {
    remembered.set(key, value);
  }, [key, value]);
  return [value, setValue] as const;
}
