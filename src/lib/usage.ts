import { useSyncExternalStore } from 'react';
import { toLocalDateKey } from './roadmap';

/** Seconds spent in the app per local day, kept on this device only. */
export type UsageByDay = Readonly<Record<string, number>>;

const USAGE_KEY = 'murekkep_usage_v1';
const TICK_MS = 15_000;
/** A longer gap between two ticks means the device slept, so it is not study time. */
const MAX_GAP_MS = 2 * TICK_MS;
/** Without a touch, key or scroll for this long the app is only left open. */
const IDLE_AFTER_MS = 3 * 60_000;
const MAX_DAYS = 730;
const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove', 'scroll'] as const;

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedUsage: UsageByDay = {};

export function parseUsage(raw: string | null): UsageByDay {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([key, value]) =>
          DAY_KEY_RE.test(key) && typeof value === 'number' && Number.isFinite(value) && value > 0,
      ),
    ) as UsageByDay;
  } catch {
    return {};
  }
}

export function readUsage(): UsageByDay {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(USAGE_KEY);
  } catch {
    return cachedUsage;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedUsage = parseUsage(raw);
  }
  return cachedUsage;
}

export function addUsage(dayKey: string, seconds: number): void {
  if (!(seconds > 0)) return;
  const usage = readUsage();
  const next = { ...usage, [dayKey]: Math.round(((usage[dayKey] ?? 0) + seconds) * 10) / 10 };
  const kept = Object.fromEntries(Object.entries(next).sort().slice(-MAX_DAYS));
  try {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(kept));
  } catch {
    // Full storage is reported where the progress itself is saved
    return;
  }
  listeners.forEach((listener) => listener());
}

export function clearUsage(): void {
  try {
    window.localStorage.removeItem(USAGE_KEY);
  } catch {
    // Nothing was stored
  }
  listeners.forEach((listener) => listener());
}

/** Counts the time while the app is on screen and in use. Returns a function that stops it. */
export function startUsageTracking(): () => void {
  let lastActivity = Date.now();
  let lastTick: number | null = document.visibilityState === 'visible' ? Date.now() : null;

  const count = () => {
    const now = Date.now();
    if (lastTick !== null) {
      const elapsed = now - lastTick;
      if (elapsed > 0 && elapsed <= MAX_GAP_MS && now - lastActivity <= IDLE_AFTER_MS) {
        addUsage(toLocalDateKey(new Date(now)), elapsed / 1000);
      }
    }
    lastTick = document.visibilityState === 'visible' ? now : null;
  };
  const markActive = () => {
    lastActivity = Date.now();
  };
  const onVisibility = () => {
    count();
    if (document.visibilityState === 'visible') markActive();
  };

  const timer = window.setInterval(count, TICK_MS);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', count);
  for (const name of ACTIVITY_EVENTS) {
    window.addEventListener(name, markActive, { passive: true, capture: true });
  }
  return () => {
    count();
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', count);
    for (const name of ACTIVITY_EVENTS) {
      window.removeEventListener(name, markActive, { capture: true });
    }
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUsage(): UsageByDay {
  return useSyncExternalStore(subscribe, readUsage, readUsage);
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 dk';
  if (seconds < 60) return '1 dk’dan az';
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} dk`;
  return minutes % 60 === 0 ? `${hours} sa` : `${hours} sa ${minutes % 60} dk`;
}

export interface UsageSummary {
  days: Array<{ key: string; date: Date; seconds: number }>;
  todaySeconds: number;
  weekSeconds: number;
  /** Average over the days of the last week on which the app was used. */
  averageSeconds: number;
  totalSeconds: number;
}

export function getUsageSummary(usage: UsageByDay, now: Date = new Date()): UsageSummary {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
    const key = toLocalDateKey(date);
    return { key, date, seconds: usage[key] ?? 0 };
  });
  const weekSeconds = days.reduce((sum, day) => sum + day.seconds, 0);
  const usedDays = days.filter((day) => day.seconds > 0).length;
  return {
    days,
    todaySeconds: days[6].seconds,
    weekSeconds,
    averageSeconds: usedDays > 0 ? weekSeconds / usedDays : 0,
    totalSeconds: Object.values(usage).reduce((sum, seconds) => sum + seconds, 0),
  };
}
