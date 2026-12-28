import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import creditsRaw from '../data/imageCredits.json';
import { useBackHandler } from '../lib/backButton';

const { licences, files } = creditsRaw as unknown as {
  licences: string[];
  files: Record<string, [artist: string, licence: number]>;
};
const CREDITS = Object.entries(files);
const PAGE = 100;

/** Who took each picture; the licences of the photos ask for this. */
export default function PictureCreditsDialog({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  useBackHandler(true, onClose);

  const found = useMemo(() => {
    const wanted = query.trim().toLowerCase().replace(/\s+/g, '_');
    return wanted
      ? CREDITS.filter(([file, [artist]]) =>
          `${file} ${artist.replace(/\s+/g, '_')}`.toLowerCase().includes(wanted),
        )
      : CREDITS;
  }, [query]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="credits-title"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
        className="paper-card-elevated flex max-h-[85dvh] w-full max-w-lg flex-col gap-3 rounded-2xl p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="credits-title" className="font-serif text-xl font-semibold text-ink">
              Resim kaynakları
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Fotoğraflar Wikimedia Commons'tan. Dosya adına dokununca kaynak sayfası açılır.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-elevated"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(PAGE);
          }}
          aria-label="Dosya ya da fotoğrafçı ara"
          placeholder="Dosya ya da fotoğrafçı ara"
          className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-ink focus:outline-none"
        />
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {found.slice(0, limit).map(([file, [artist, licence]]) => (
            <li key={file} className="py-2 text-xs leading-relaxed">
              <a
                href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="break-words font-medium text-ink underline decoration-border underline-offset-2"
              >
                {file.replace(/_/g, ' ')}
              </a>
              <span className="block break-words text-ink-muted">
                {artist || 'Yazarı belirtilmemiş'} · {licences[licence]}
              </span>
            </li>
          ))}
          {found.length === 0 && <li className="py-4 text-center text-sm text-ink-muted">Sonuç yok.</li>}
        </ul>
        {found.length > limit && (
          <button
            type="button"
            onClick={() => setLimit((current) => current + PAGE)}
            className="min-h-11 rounded-xl border border-border bg-surface-elevated text-sm font-semibold text-ink"
          >
            Daha fazla göster ({found.length - limit})
          </button>
        )}
      </div>
    </div>
  );
}
