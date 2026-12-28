import { useState } from 'react';
import type { VocabWord } from '../types/vocab';
import { useBackHandler } from '../lib/backButton';
import {
  REPORT_REASONS,
  askCardReport,
  saveCardReport,
  type ReportReason,
} from '../lib/cardReports';

interface ReportCardDialogProps {
  word: VocabWord;
  onToast: (message: string) => void;
  onEdit: (word: VocabWord) => void;
}

export function ReportCardDialog({ word, onToast, onEdit }: ReportCardDialogProps) {
  const [reason, setReason] = useState<ReportReason>('picture');
  const [note, setNote] = useState('');
  const close = () => askCardReport(null);
  useBackHandler(true, close);

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    const saved = saveCardReport({
      english: word.english,
      turkish: word.turkish,
      reason,
      note: note.trim(),
      at: new Date().toISOString(),
    });
    onToast(saved ? 'Hata not edildi. Liste Ayarlar sayfasında.' : 'Not kaydedilemedi: cihazda yer yok.');
    close();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      onClick={close}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === 'Escape' && close()}
        onSubmit={handleSave}
        className="paper-card-elevated max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl p-5"
      >
        <div>
          <h2 id="report-title" className="font-serif text-xl font-semibold text-ink">
            “{word.english}” kartındaki hata
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Notun bu cihazda kalır, kimseye gönderilmez. Ayarlar sayfasından kopyalayabilirsin.
          </p>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="sr-only">Sorun nedir?</legend>
          {(Object.keys(REPORT_REASONS) as ReportReason[]).map((id, index) => (
            <label
              key={id}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 text-sm text-ink ${
                reason === id ? 'border-terracotta/60 bg-[var(--terracotta-soft)]' : 'border-border'
              }`}
            >
              <input
                type="radio"
                name="report-reason"
                autoFocus={index === 0}
                checked={reason === id}
                onChange={() => setReason(id)}
                className="accent-[var(--terracotta)]"
              />
              {REPORT_REASONS[id]}
            </label>
          ))}
        </fieldset>
        <label className="block text-xs font-medium text-ink-muted">
          Not (isteğe bağlı)
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={300}
            rows={2}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              close();
              onEdit(word);
            }}
            className="min-h-11 rounded-xl border border-border bg-surface-elevated text-sm font-semibold text-ink"
          >
            Kartı düzelt
          </button>
          <button type="submit" className="min-h-11 rounded-xl bg-ink text-sm font-semibold text-surface">
            Not et
          </button>
        </div>
      </form>
    </div>
  );
}
