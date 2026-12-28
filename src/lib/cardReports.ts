import { useSyncExternalStore } from 'react';
import type { VocabWord } from '../types/vocab';

export const REPORT_REASONS = {
  picture: 'Resim yanlış',
  meaning: 'Türkçesi yanlış',
  sentence: 'Örnek cümle yanlış',
  sound: 'Okunuş ya da ses yanlış',
  other: 'Başka bir sorun',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export interface CardReport {
  english: string;
  turkish: string;
  reason: ReportReason;
  note: string;
  at: string;
}

const KEY = 'murekkep_card_reports';
const MAX_REPORTS = 200;

let reportedWord: VocabWord | null = null;
const listeners = new Set<() => void>();

/** Opens the report window for a card; null closes it. */
export function askCardReport(word: VocabWord | null): void {
  reportedWord = word;
  listeners.forEach((listener) => listener());
}

export function useReportedWord(): VocabWord | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => reportedWord,
  );
}

export function readCardReports(): CardReport[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(stored) ? (stored as CardReport[]) : [];
  } catch {
    return [];
  }
}

/** Keeps the report on this device; false when it could not be saved. */
export function saveCardReport(report: CardReport): boolean {
  const others = readCardReports().filter(
    (old) => old.english !== report.english || old.reason !== report.reason,
  );
  try {
    localStorage.setItem(KEY, JSON.stringify([...others, report].slice(-MAX_REPORTS)));
    return true;
  } catch {
    return false;
  }
}

export function clearCardReports(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept
  }
}

export function formatCardReports(reports: readonly CardReport[]): string {
  return reports
    .map(
      (report) =>
        `${report.english} (${report.turkish}): ${REPORT_REASONS[report.reason]}${report.note ? ` - ${report.note}` : ''}`,
    )
    .join('\n');
}
