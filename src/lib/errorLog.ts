/** Keeps the last problems of the app on the device, so they can be copied and looked into. */
const KEY = 'murekkep_error_log';
const MAX_ENTRIES = 30;

export interface ErrorEntry {
  at: string;
  message: string;
  detail?: string;
}

export function readErrorLog(): ErrorEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored) ? (stored as ErrorEntry[]) : [];
  } catch {
    return [];
  }
}

export function clearErrorLog(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept
  }
}

export function recordError(error: unknown, detail?: string): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const stack = detail ?? (error instanceof Error ? error.stack : undefined);
  const entries = readErrorLog();
  if (entries.at(-1)?.message === message) return;
  entries.push({ at: new Date().toISOString(), message, detail: stack?.slice(0, 1200) });
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // The storage itself may be the problem
  }
}

/** Notes every error that no other code handles. */
export function watchForErrors(): void {
  window.addEventListener('error', (event) => {
    if (event.error ?? event.message) recordError(event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => recordError(event.reason));
}

let storageProblem = false;
let onStorageProblem: (() => void) | null = null;

/** Called when something could not be saved on the device; the user is told once. */
export function reportStorageProblem(error: unknown): void {
  recordError(error, 'storage');
  if (storageProblem) return;
  storageProblem = true;
  onStorageProblem?.();
}

/** Runs the listener on the first storage problem, also when it already happened. */
export function listenForStorageProblem(listener: () => void): () => void {
  onStorageProblem = listener;
  if (storageProblem) listener();
  return () => {
    onStorageProblem = null;
  };
}
