import { useMemo } from 'react';
import { Languages } from 'lucide-react';
import { getWordExtras } from '../lib/wordExtras';

export interface WordExtrasNoteProps {
  english: string;
  turkish: string;
  className?: string;
}

/** Synonyms and other common meanings, shown under the memory hint. */
export function WordExtrasNote({ english, turkish, className = '' }: WordExtrasNoteProps) {
  const { synonyms, otherMeanings } = useMemo(
    () => getWordExtras(english, turkish),
    [english, turkish],
  );
  if (synonyms.length === 0 && otherMeanings.length === 0) return null;

  return (
    <div
      className={`flex items-start gap-2 rounded-xl border border-emerald/25 bg-[var(--emerald-soft)] px-3 py-2 ${className}`}
    >
      <Languages className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald" aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-1.5">
        {synonyms.length > 0 && (
          <div>
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald">
              Eş Anlamlılar
            </span>
            <p lang="en" className="mt-0.5 font-sans text-xs leading-relaxed text-ink/90">
              {synonyms.join(', ')}
            </p>
          </div>
        )}
        {otherMeanings.length > 0 && (
          <div>
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald">
              Diğer Anlamlar
            </span>
            <p className="mt-0.5 font-sans text-xs leading-relaxed text-ink/90">
              {otherMeanings.join(', ')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
