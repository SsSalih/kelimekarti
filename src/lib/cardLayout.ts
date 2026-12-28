import { useSyncExternalStore } from 'react';

/** How phones show word cards: swiped side by side, or listed one below the other. */
export type CardLayout = 'rail' | 'list';

const STORAGE_KEY = 'murekkep_card_layout';
const listeners = new Set<() => void>();

function load(): CardLayout {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'list' ? 'list' : 'rail';
  } catch {
    return 'rail';
  }
}

let current: CardLayout = load();

export function setCardLayout(layout: CardLayout): void {
  current = layout;
  try {
    localStorage.setItem(STORAGE_KEY, layout);
  } catch {
    // The choice then only lasts until the app closes
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCardLayout(): CardLayout {
  return useSyncExternalStore(subscribe, () => current);
}
