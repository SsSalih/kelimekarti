import { useMemo, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { sentenceWords } from '../lib/grammarExtras';
import { shuffleTiles } from '../lib/exercises';

/** Builds a sentence by tapping its words in order. Give it a `key` per question. */
export function OrderTiles({
  sentence,
  disabled,
  onSubmit,
}: {
  sentence: string;
  disabled: boolean;
  onSubmit: (answer: string) => void;
}) {
  const tiles = useMemo(() => shuffleTiles(sentenceWords(sentence)), [sentence]);
  const [picked, setPicked] = useState<number[]>([]);

  return (
    <div className="space-y-3">
      <div
        aria-live="polite"
        className="flex min-h-14 flex-wrap items-center gap-1.5 rounded-2xl border border-dashed border-border bg-bg/70 p-2.5"
      >
        {picked.length === 0 && <span className="px-1 text-xs text-ink-muted">Kelimelere sırayla dokun</span>}
        {picked.map((tile) => (
          <button
            key={tile}
            type="button"
            disabled={disabled}
            onClick={() => setPicked((prev) => prev.filter((i) => i !== tile))}
            className="min-h-10 rounded-xl border border-ink/30 bg-surface px-3 font-serif text-[15px] text-ink"
          >
            {tiles[tile]}
          </button>
        ))}
      </div>
      {!disabled && (
        <>
          <div className="flex flex-wrap justify-center gap-1.5">
            {tiles.map((text, i) =>
              picked.includes(i) ? null : (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPicked((prev) => [...prev, i])}
                  className="min-h-11 rounded-xl border border-border border-b-[3px] bg-surface-elevated px-3 font-serif text-[15px] text-ink active:translate-y-0.5"
                >
                  {text}
                </button>
              ),
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={picked.length === 0}
              onClick={() => setPicked((prev) => prev.slice(0, -1))}
              className="inline-flex min-h-11 items-center gap-1.5 px-2 text-xs font-semibold text-ink-muted disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              Geri Al
            </button>
            <button
              type="button"
              disabled={picked.length !== tiles.length}
              onClick={() => onSubmit(picked.map((i) => tiles[i]).join(' '))}
              className="min-h-11 rounded-xl bg-ink px-5 text-sm font-semibold text-surface disabled:opacity-40"
            >
              Kontrol Et
            </button>
          </div>
        </>
      )}
    </div>
  );
}
