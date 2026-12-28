import { useMemo } from 'react';
import { BookCheck, BookmarkCheck, ListTodo } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { isToLearn } from '../lib/wordState';

export type WordListId = 'notebook' | 'tolearn' | 'learned';

const LISTS = [
  { id: 'notebook', label: 'Defterim', icon: BookmarkCheck, tone: 'text-terracotta', soft: 'bg-[var(--terracotta-soft)]' },
  { id: 'tolearn', label: 'Öğrenilecekler', icon: ListTodo, tone: 'text-amber', soft: 'bg-[var(--amber-soft)]' },
  { id: 'learned', label: 'Öğrendiklerim', icon: BookCheck, tone: 'text-emerald', soft: 'bg-[var(--emerald-soft)]' },
] as const;

/** Moves between the user's three word lists. */
export function ListSwitcher({
  current,
  onOpen,
}: {
  current: WordListId;
  onOpen: (list: WordListId) => void;
}) {
  const { words } = useVocab();
  const counts = useMemo(() => {
    const result: Record<WordListId, number> = { notebook: 0, tolearn: 0, learned: 0 };
    for (const word of words) {
      if (word.inNotebook) result.notebook += 1;
      if (isToLearn(word)) result.tolearn += 1;
      if (word.status === 'known') result.learned += 1;
    }
    return result;
  }, [words]);

  return (
    <nav
      aria-label="Kelime listelerim"
      className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-surface-elevated p-1"
    >
      {LISTS.map(({ id, label, icon: Icon, tone, soft }) => {
        const active = id === current;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onOpen(id)}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-all sm:flex-row sm:gap-1.5 sm:text-xs ${
              active ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Icon className={`h-3.5 w-3.5 shrink-0 ${tone}`} aria-hidden="true" />
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${
                  active ? `${soft} ${tone}` : 'bg-surface text-ink-muted'
                }`}
              >
                {counts[id]}
              </span>
            </span>
            <span className="max-w-full truncate">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
