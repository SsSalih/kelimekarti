import { useMemo } from 'react';
import { Languages } from 'lucide-react';
import { getOtherMeanings } from '../lib/wordExtras';

export interface WordExtrasNoteProps {
  english: string;
  turkish: string;
  className?: string;
}

/** What else the English word can mean in Turkish, shown under the memory hint. */
export function WordExtrasNote({ english, turkish, className = '' }: WordExtrasNoteProps) {
  const meanings = useMemo(() => getOtherMeanings(english, turkish), [english, turkish]);
  if (!meanings) return null;

  return (
    <div
      className={`flex items-start gap-2 rounded-xl border border-emerald/25 bg-[var(--emerald-soft)] px-3 py-2 ${className}`}
    >
      <Languages className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" aria-hidden="true" />
      <div className="min-w-0">
        <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald">
          Şu Anlamlarda da Kullanılır
        </span>
        <p className="mt-0.5 font-sans text-xs leading-relaxed text-ink/90">
          {meanings.length > 0 ? meanings.join(', ') : 'Yaygın başka bir Türkçe karşılığı yok.'}
        </p>
      </div>
    </div>
  );
}
