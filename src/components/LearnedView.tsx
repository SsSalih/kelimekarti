import { useMemo, useState } from 'react';
import {
  BookCheck,
  BookmarkCheck,
  Play,
  Search,
  X,
} from 'lucide-react';
import type { VocabWord, WordLevel, WordType } from '../types/vocab';
import type { ReviewDeckFilter } from '../lib/sessionEngine';
import { LEVEL_META, WORD_LEVELS, WORD_TYPE_META } from '../lib/levels';
import { isNeedsRefresh } from '../lib/decay';
import { parseTimestamp } from '../lib/sync';
import { useVocab } from '../context/VocabContext';
import { FlashCard3D } from './FlashCard3D';

type LevelFilter = 'all' | WordLevel;
const INITIAL_LIMIT = 24;
const LOAD_STEP = 24;

export interface LearnedViewProps {
  onEditWord: (word: VocabWord) => void;
  onStartReview: (
    filter: ReviewDeckFilter,
    level?: WordLevel | 'all',
    wordType?: WordType | 'all',
  ) => void;
  onOpenNotebook: () => void;
  onToast: (msg: string) => void;
}

export function LearnedView({
  onEditWord,
  onStartReview,
  onOpenNotebook,
  onToast,
}: LearnedViewProps) {
  const { words, settings, deleteWord, toggleNotebook, toggleWordKnown } = useVocab();
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_LIMIT);

  const notebookCount = useMemo(
    () => words.filter((w) => Boolean(w.inNotebook) && w.status !== 'known').length,
    [words],
  );

  const learnedWords = useMemo(() => {
    return words
      .filter((w) => w.status === 'known')
      .sort(
        (a, b) =>
          parseTimestamp(b.lastMasteryAt ?? b.lastReviewedAt ?? b.updatedAt) -
          parseTimestamp(a.lastMasteryAt ?? a.lastReviewedAt ?? a.updatedAt),
      );
  }, [words]);

  const counts = useMemo(() => {
    let decay = 0;
    for (const word of learnedWords) {
      if (isNeedsRefresh(word, settings.decayHalfLifeDays)) {
        decay += 1;
      }
    }
    return {
      total: learnedWords.length,
      fresh: learnedWords.length - decay,
      decay,
    };
  }, [learnedWords, settings.decayHalfLifeDays]);

  const presentLevels = useMemo(() => {
    const levelMap = new Map<WordLevel, number>();
    for (const word of learnedWords) {
      if (word.level) {
        levelMap.set(word.level, (levelMap.get(word.level) ?? 0) + 1);
      }
    }
    return WORD_LEVELS.filter((lvl) => (levelMap.get(lvl) ?? 0) > 0).map(
      (lvl) => ({ level: lvl, count: levelMap.get(lvl) ?? 0 }),
    );
  }, [learnedWords]);

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return learnedWords.filter((word) => {
      if (levelFilter !== 'all' && word.level !== levelFilter) {
        return false;
      }
      if (!q) return true;
      const levelTitle = word.level ? LEVEL_META[word.level].title : '';
      const typeLabel = word.wordType ? WORD_TYPE_META[word.wordType].label : '';
      const haystack = [
        word.english,
        word.turkish,
        word.mnemonic ?? '',
        word.phonetic ?? '',
        word.level ?? '',
        levelTitle,
        typeLabel,
        word.tags.join(' '),
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return haystack.includes(q);
    });
  }, [learnedWords, levelFilter, searchQuery]);

  const visibleWords = useMemo(
    () => filteredWords.slice(0, visibleLimit),
    [filteredWords, visibleLimit],
  );

  const handleToggleKnown = async (word: VocabWord) => {
    const updated = await toggleWordKnown(word.id);
    if (!updated) return;
    if (updated.status === 'known') {
      onToast(`“${word.english}” Öğrendiklerime aktarıldı`);
    } else {
      onToast(`“${word.english}” Öğrendiklerimden çıkarılıp Öğrenileceklere alındı`);
    }
  };

  const handleToggleNotebook = async (word: VocabWord) => {
    const updated = await toggleNotebook(word.id);
    if (!updated) return;
    if (updated.inNotebook) {
      onToast(`“${word.english}” Öğrendiklerimden çıkarılıp Kelime Defterime aktarıldı`);
    } else {
      onToast(`“${word.english}” Kelime Defterimden çıkarıldı`);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteWord(id);
    onToast('Kelime silindi');
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Shared Notebook <-> Learned Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface-elevated p-1">
        <button
          type="button"
          onClick={onOpenNotebook}
          className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-ink-muted transition-all hover:text-ink"
        >
          <BookmarkCheck className="h-3.5 w-3.5 shrink-0 text-terracotta" />
          <span className="truncate">Kelime Defterim</span>
          <span className="rounded-full bg-surface px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink-muted">
            {notebookCount}
          </span>
        </button>
        <button
          type="button"
          className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl bg-surface px-2.5 py-2 text-xs font-semibold text-ink shadow-sm"
        >
          <BookCheck className="h-3.5 w-3.5 shrink-0 text-emerald" />
          <span className="truncate">Öğrendiklerim</span>
          <span className="rounded-full bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono text-[10px] leading-none text-emerald">
            {counts.total}
          </span>
        </button>
      </div>

      {/* Editorial Header Card */}
      <section className="paper-card rounded-2xl px-4 py-4 md:px-6 md:py-5 space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-emerald">
              Kazanılan Kelimeler
            </p>
            <h2 className="font-serif text-xl font-medium text-ink md:text-2xl">
              Öğrendiklerim
            </h2>
            <p className="mt-0.5 font-sans text-xs text-ink-muted">
              &ldquo;Biliyorum&rdquo; olarak işaretlediğin veya 3 kez doğru bildiğin kelimeler Kelime Defterimden çıkarılıp buraya aktarılır.
            </p>
          </div>

          <div className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 pt-3 md:min-w-[260px] md:border-t-0 md:pt-0">
            <div className="pr-2 text-center">
              <span className="block font-mono text-base font-semibold tabular-nums text-emerald">
                {counts.total}
              </span>
              <span className="font-sans text-[10px] text-ink-muted">Öğrenilen</span>
            </div>
            <div className="px-2 text-center">
              <span className="block font-mono text-base font-semibold tabular-nums text-ink">
                {counts.fresh}
              </span>
              <span className="font-sans text-[10px] text-ink-muted">Canlı</span>
            </div>
            <div className="pl-2 text-center">
              <span className="block font-mono text-base font-semibold tabular-nums text-amber">
                {counts.decay}
              </span>
              <span className="font-sans text-[10px] text-ink-muted">Solan</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            disabled={learnedWords.length === 0}
            onClick={() => onStartReview('known', levelFilter)}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-4 py-2 font-sans text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-3 w-3 fill-current" />
            Öğrendiklerimi Tazele
          </button>
        </div>
      </section>

      {learnedWords.length === 0 ? (
        <section className="paper-card mx-auto flex max-w-2xl flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald/25 bg-[var(--emerald-soft)] text-emerald">
            <BookCheck className="h-7 w-7" />
          </div>
          <h3 className="font-serif text-2xl font-medium text-ink">
            Henüz öğrenilen kelime yok
          </h3>
          <p className="mx-auto max-w-md font-sans text-xs leading-relaxed text-ink-muted">
            Kartlarda <strong className="font-semibold text-ink">Biliyorum</strong> düğmesine bastığında veya bir kelimeyi tekrarlarda 3 kez farklı zamanlarda doğru bildiğinde otomatik olarak buraya taşınır.
          </p>
        </section>
      ) : (
        <>
          <div className="relative md:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_LIMIT);
              }}
              placeholder="Öğrendiklerimde ara..."
              aria-label="Öğrendiklerimde ara"
              className="w-full rounded-xl border border-border bg-surface py-2.5 pl-10 pr-9 font-sans text-sm text-ink placeholder:text-ink-muted/60 focus:border-ink/40 focus:outline-none focus:ring-2 focus:ring-ink/10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Aramayı temizle"
                className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {presentLevels.length > 0 && (
            <div className="-mx-3.5 flex items-center gap-1.5 overflow-x-auto px-3.5 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => {
                  setLevelFilter('all');
                  setVisibleLimit(INITIAL_LIMIT);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-[11px] font-semibold transition-all ${
                  levelFilter === 'all'
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                }`}
              >
                <span>Tümü</span>
                <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                  {learnedWords.length}
                </span>
              </button>

              {presentLevels.map(({ level, count }) => {
                const active = levelFilter === level;
                const meta = LEVEL_META[level];
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => {
                      setLevelFilter((prev) => (prev === level ? 'all' : level));
                      setVisibleLimit(INITIAL_LIMIT);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold transition-all ${
                      active
                        ? 'border-ink bg-ink text-surface shadow-sm'
                        : `${meta.badgeClass} hover:border-ink/35`
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-surface' : meta.dotClass
                      }`}
                    />
                    <span>{level}</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredWords.length === 0 ? (
            <section className="paper-card flex flex-col items-center rounded-2xl px-6 py-10 text-center">
              <Search className="mb-3 h-7 w-7 text-ink-muted/60" />
              <h3 className="font-serif text-lg font-medium text-ink">
                Eşleşen kelime bulunamadı
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setLevelFilter('all');
                }}
                className="mt-4 rounded-xl border border-border bg-surface-elevated px-4 py-2 text-xs font-semibold text-ink"
              >
                Filtreleri Temizle
              </button>
            </section>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2 md:gap-4">
                {visibleWords.map((word, index) => (
                  <FlashCard3D
                    key={word.id}
                    word={word}
                    onEdit={onEditWord}
                    onDelete={(id) => void handleDelete(id)}
                    onToggleNotebook={(w) => void handleToggleNotebook(w)}
                    onToggleKnown={(w) => void handleToggleKnown(w)}
                    showFlipHint={index === 0}
                  />
                ))}
              </div>

              {filteredWords.length > visibleWords.length && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + LOAD_STEP)}
                    className="rounded-full border border-border bg-surface px-5 py-2 text-xs font-semibold text-ink hover:border-ink/40"
                  >
                    Daha Fazla Göster ({filteredWords.length - visibleWords.length} kaldı)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
