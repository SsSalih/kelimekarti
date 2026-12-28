import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ListTodo, Play } from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { useVocab } from '../context/VocabContext';
import { useCardLayout } from '../lib/cardLayout';
import { getLevelOrder } from '../lib/levels';
import { MASTERY_TARGET_COUNT } from '../lib/mastery';
import { preloadSpeech } from '../lib/tts';
import { LEARN_GROUPS, isToLearn, learnGroupOf, type LearnGroupId } from '../lib/wordState';
import { CardLayoutButton } from './CardLayoutButton';
import { CardRail } from './CardRail';
import { FlashCard3D } from './FlashCard3D';
import { ListSwitcher, type WordListId } from './ListSwitcher';

const PAGE = 12;

export interface LearnListViewProps {
  onEditWord: (word: VocabWord) => void;
  onStudy: (words: readonly VocabWord[], label: string, drill: boolean) => void;
  onOpenList: (list: WordListId) => void;
  onBrowseUnits: () => void;
  onToast: (msg: string, undo?: () => void) => void;
}

export function LearnListView({
  onEditWord,
  onStudy,
  onOpenList,
  onBrowseUnits,
  onToast,
}: LearnListViewProps) {
  const { words, settings, deleteWord, toggleNotebook, toggleWordKnown, restoreProgress } = useVocab();
  const isList = useCardLayout() === 'list';
  const [closed, setClosed] = useState<ReadonlySet<LearnGroupId>>(new Set());
  const [shown, setShown] = useState<Record<string, number>>({});

  const groups = useMemo(() => {
    const toLearn = words
      .filter(isToLearn)
      .sort(
        (a, b) =>
          getLevelOrder(a.level) - getLevelOrder(b.level) ||
          (a.learnListAt ?? '').localeCompare(b.learnListAt ?? ''),
      );
    return LEARN_GROUPS.map((group) => ({
      ...group,
      words: toLearn.filter((word) => learnGroupOf(word) === group.id),
    }));
  }, [words]);
  const total = groups.reduce((sum, group) => sum + group.words.length, 0);

  const firstWords = groups
    .flatMap((group) => (closed.has(group.id) ? [] : group.words.slice(0, PAGE)))
    .map((word) => word.english)
    .join('|');
  useEffect(() => {
    preloadSpeech(firstWords.split('|'), settings.ttsAccent);
  }, [firstWords, settings.ttsAccent]);

  const toggleGroup = (id: LearnGroupId) => {
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const handleToggleKnown = async (word: VocabWord) => {
    const updated = await toggleWordKnown(word.id);
    if (updated?.status === 'known') onToast(`“${word.english}” Öğrendiklerime aktarıldı`, () => void restoreProgress(word));
  };

  const handleToggleNotebook = async (word: VocabWord) => {
    const updated = await toggleNotebook(word.id);
    if (!updated) return;
    onToast(
      updated.inNotebook
        ? `“${word.english}” Kelime Defterine eklendi`
        : `“${word.english}” Kelime Defterinden çıkarıldı`,
    );
  };

  return (
    <div className="space-y-4 pb-4">
      <ListSwitcher current="tolearn" onOpen={onOpenList} />

      <section className="paper-card rounded-2xl px-4 py-4 md:px-6 md:py-5">
        <h2 className="font-serif text-xl font-medium text-ink md:text-2xl">Öğrenilecekler</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          Kartlarda <strong className="font-semibold text-amber">Öğren</strong> dediğin kelimeler burada
          toplanır. Bir kelimeyi {MASTERY_TARGET_COUNT} kez doğru bildiğinde kendiliğinden Öğrendiklerim’e
          geçer. Yanlış cevap sayacı bir geri alır.
        </p>
      </section>

      {total > 0 && <CardLayoutButton />}

      {total === 0 ? (
        <section className="paper-card flex flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center">
          <ListTodo className="h-8 w-8 text-amber" aria-hidden="true" />
          <h3 className="font-serif text-2xl font-medium text-ink">Listende kelime yok</h3>
          <p className="max-w-md text-xs leading-relaxed text-ink-muted">
            Ünitelerdeki kartlarda bildiğin kelimelere Biliyorum, bilmediklerine Öğren de.
          </p>
          <button
            type="button"
            onClick={onBrowseUnits}
            className="mt-1 min-h-11 rounded-xl bg-ink px-5 text-xs font-semibold text-surface active:scale-95"
          >
            Ünitelere Git
          </button>
        </section>
      ) : (
        groups.map((group) => {
          const open = !closed.has(group.id);
          const limit = shown[group.id] ?? PAGE;
          return (
            <section key={group.id} className="space-y-3">
              <div className="paper-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={open}
                  disabled={group.words.length === 0}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] font-serif text-xl font-semibold text-amber">
                    {group.id}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-serif text-lg font-semibold text-ink">
                      {group.title} <span className="font-mono text-xs text-ink-muted">{group.words.length}</span>
                    </span>
                    <span className="block text-[11px] text-ink-muted">{group.subtitle}</span>
                  </span>
                  {group.words.length > 0 && (
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
                {group.words.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onStudy(group.words, `Öğrenilecekler · ${group.title}`, true)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-amber px-4 text-xs font-semibold text-surface shadow-sm active:scale-95"
                  >
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    {group.title}nu Çalış
                  </button>
                ) : (
                  <span className="text-[11px] text-ink-muted">Bu grupta kelime yok</span>
                )}
              </div>

              {open && group.words.length > 0 && (
                <CardRail
                  gridClassName="md:grid-cols-2 md:gap-4"
                  total={group.words.length}
                  onNearEnd={() => setShown((prev) => ({ ...prev, [group.id]: limit + PAGE }))}
                >
                  {group.words.slice(0, limit).map((word) => (
                    <FlashCard3D
                      key={word.id}
                      word={word}
                      onEdit={onEditWord}
                      onDelete={(id) => void deleteWord(id).then(() => onToast('Kelime silindi'))}
                      onToggleNotebook={(w) => void handleToggleNotebook(w)}
                      onToggleKnown={(w) => void handleToggleKnown(w)}
                    />
                  ))}
                </CardRail>
              )}
              {open && group.words.length > limit && (
                <div className={`${isList ? 'flex' : 'hidden md:flex'} justify-center`}>
                  <button
                    type="button"
                    onClick={() => setShown((prev) => ({ ...prev, [group.id]: limit + PAGE }))}
                    className="min-h-11 rounded-full border border-border bg-surface px-5 text-xs font-semibold text-ink hover:border-ink/40"
                  >
                    Daha Fazla Göster ({group.words.length - limit} kaldı)
                  </button>
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
