import { Suspense, lazy, useState } from 'react';
import { Copy, Flag, Image as ImageIcon, Trash2, TriangleAlert } from 'lucide-react';
import { clearCardReports, formatCardReports, readCardReports } from '../lib/cardReports';
import { clearErrorLog, readErrorLog } from '../lib/errorLog';

const PictureCreditsDialog = lazy(() => import('./PictureCreditsDialog'));

/** Copies on plain http pages too, where the clipboard API is missing. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

/** Reported cards, the problems the app noted and the sources of the pictures. */
export function HelpSettings({ onToast }: { onToast: (message: string) => void }) {
  const [reports, setReports] = useState(readCardReports);
  const [errors, setErrors] = useState(readErrorLog);
  const [creditsOpen, setCreditsOpen] = useState(false);

  const copy = async (text: string) => {
    onToast((await copyText(text)) ? 'Kopyalandı' : 'Kopyalanamadı');
  };

  const rows = [
    {
      id: 'reports',
      icon: Flag,
      title: 'Bildirdiğin kart hataları',
      count: reports.length,
      text: () => formatCardReports(reports),
      clear: () => {
        clearCardReports();
        setReports([]);
      },
    },
    {
      id: 'errors',
      icon: TriangleAlert,
      title: 'Uygulama hata kayıtları',
      count: errors.length,
      text: () => errors.map((entry) => `${entry.at} ${entry.message}\n${entry.detail ?? ''}`).join('\n\n'),
      clear: () => {
        clearErrorLog();
        setErrors([]);
      },
    },
  ];

  return (
    <section className="paper-card min-w-0 rounded-2xl p-4 sm:p-5">
      <h2 className="font-serif text-lg font-semibold leading-tight text-ink">Hatalar &amp; Kaynaklar</h2>
      <p className="text-xs text-ink-muted">Bu kayıtlar yalnızca bu cihazda durur.</p>

      <div className="mt-2 divide-y divide-border">
        {rows.map(({ id, icon: Icon, title, count, text, clear }) => (
          <div key={id} className="flex min-h-14 items-center gap-3 py-2">
            <Icon className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{title}</p>
              <p className="text-xs text-ink-muted">{count > 0 ? `${count} kayıt` : 'Kayıt yok'}</p>
            </div>
            {count > 0 && (
              <>
                <button
                  type="button"
                  aria-label={`${title}: kopyala`}
                  onClick={() => void copy(text())}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-ink-muted hover:text-ink"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`${title}: temizle`}
                  onClick={clear}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border text-ink-muted hover:text-terracotta"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setCreditsOpen(true)}
        className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-3 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
      >
        <ImageIcon className="h-4 w-4" aria-hidden="true" />
        Resim kaynakları ve lisansları
      </button>

      {creditsOpen && (
        <Suspense fallback={null}>
          <PictureCreditsDialog onClose={() => setCreditsOpen(false)} />
        </Suspense>
      )}
    </section>
  );
}
