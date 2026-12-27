import { useState } from 'react';

interface TileComposerProps {
  tiles: string[];
  /** Put between the placed tiles: '' for letters, ' ' for words. */
  separator: '' | ' ';
  onSubmit: (answer: string) => void;
}

/** Builds an answer by tapping letters or words into order. Tapping a placed tile takes it back. */
export function TileComposer({ tiles, separator, onSubmit }: TileComposerProps) {
  const [placed, setPlaced] = useState<number[]>([]);
  const isLetters = separator === '';
  const tileClass = [
    'rounded-xl border px-3 py-2 font-serif font-semibold transition-all active:scale-95',
    isLetters ? 'min-w-10 text-lg' : 'text-sm',
  ].join(' ');

  return (
    <div className="space-y-3">
      <div
        aria-label="Cevabın"
        role="group"
        className="flex min-h-[60px] flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-dashed border-ink/30 bg-bg p-2.5"
      >
        {placed.length === 0 && (
          <span className="text-xs text-ink-muted">
            {isLetters ? 'Harflere sırayla dokun' : 'Kelimelere sırayla dokun'}
          </span>
        )}
        {placed.map((tileIdx, position) => (
          <button
            key={tileIdx}
            type="button"
            aria-label={`${tiles[tileIdx]}, geri al`}
            onClick={() => setPlaced((prev) => prev.filter((_, i) => i !== position))}
            className={`${tileClass} border-ink bg-ink text-surface`}
          >
            {tiles[tileIdx]}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap justify-center gap-1.5" role="group" aria-label="Seçenekler">
        {tiles.map((tile, idx) => {
          const used = placed.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              disabled={used}
              onClick={() => setPlaced((prev) => [...prev, idx])}
              className={`${tileClass} border-border bg-surface-elevated text-ink hover:border-ink/40 disabled:opacity-25`}
            >
              {tile}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={placed.length === 0}
          onClick={() => setPlaced([])}
          className="rounded-2xl border border-border bg-surface-elevated py-3 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-45"
        >
          Temizle
        </button>
        <button
          type="button"
          disabled={placed.length < tiles.length}
          onClick={() => onSubmit(placed.map((i) => tiles[i]).join(separator))}
          className="col-span-2 rounded-2xl bg-ink py-3 text-sm font-semibold text-surface transition-transform active:scale-[0.99] disabled:opacity-45"
        >
          Kontrol Et
        </button>
      </div>
    </div>
  );
}
