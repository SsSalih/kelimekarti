import { useMemo, useState } from 'react';
import {
  BookOpen,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import type { ReviewDeckFilter } from '../lib/sessionEngine';
import { useVocab } from '../context/VocabContext';
import { isNeedsRefresh } from '../lib/decay';
import { FlashCard3D } from './FlashCard3D';
import { TagBadge } from './TagBadge';

type DeckChipFilter = 'all' | 'learning' | 'known' | 'decay';

export interface DeckViewProps {
  onAddClick: () => void;
  onEditWord: (word: VocabWord) => void;
  onStartReview: (filter: ReviewDeckFilter) => void;
  onToast: (msg: string) => void;
}

export function DeckView({
  onAddClick,
  onEditWord,
  onStartReview,
  onToast,
}: DeckViewProps) {
  const { words, settings, isLoading, deleteWord, loadSeedDeck } = useVocab();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<DeckChipFilter>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const counts = useMemo(() => {
    let known = 0;
    let learning = 0;
    let decay = 0;

    for (const word of words) {
      if (word.status === 'known') {
        known += 1;
        if (isNeedsRefresh(word, settings.decayHalfLifeDays)) {
          decay += 1;
        }
      } else if (word.status === 'learning') {
        learning += 1;
      }
    }

    return { total: words.length, known, learning, decay };
  }, [words, settings.decayHalfLifeDays]);

  const allTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const word of words) {
      for (const tag of word.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr-TR'))
      .map(([tag]) => tag);
  }, [words]);

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');

    return words.filter((word) => {
      if (activeFilter === 'learning' && word.status !== 'learning') {
        return false;
      }
      if (activeFilter === 'known' && word.status !== 'known') {
        return false;
      }
      if (
        activeFilter === 'decay' &&
        !isNeedsRefresh(word, settings.decayHalfLifeDays)
      ) {
        return false;
      }
      if (selectedTag && !word.tags.includes(selectedTag)) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        word.english,
        word.turkish,
        word.mnemonic ?? '',
        word.phonetic ?? '',
        word.tags.join(' '),
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR');

      return haystack.includes(q);
    });
  }, [words, activeFilter, selectedTag, searchQuery, settings.decayHalfLifeDays]);

  const handleLoadSeed = async () => {
    setSeeding(true);
    try {
      const added = await loadSeedDeck();
      if (added > 0) {
        onToast(`${added} örnek kelime desteye eklendi`);
      } else {
        onToast('Örnek kelimeler zaten destede mevcut');
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteWord(id);
    onToast('Kelime silindi');
  };

  const clearFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
    setSelectedTag(null);
  };

  const filterChips: Array<{
    key: DeckChipFilter;
    label: string;
    count: number;
    tone: string;
  }> = [
    { key: 'all', label: 'Tümü', count: counts.total, tone: 'ink' },
    {
      key: 'learning',
      label: 'Öğrenilecekler',
      count: counts.learning,
      tone: 'terracotta',
    },
    { key: 'known', label: 'Bilinenler', count: counts.known, tone: 'emerald' },
    { key: 'decay', label: 'Solanlar', count: counts.decay, tone: 'amber' },
  ];

  const getChipClasses = (chipKey: DeckChipFilter, tone: string) => {
    const active = activeFilter === chipKey;
    if (active) {
      if (tone === 'terracotta') {
        return 'border-terracotta bg-terracotta text-white shadow-sm';
      }
      if (tone === 'emerald') {
        return 'border-emerald bg-emerald text-white shadow-sm';
      }
      if (tone === 'amber') {
        return 'border-amber bg-amber text-white shadow-sm';
      }
      return 'border-ink bg-ink text-surface shadow-sm';
    }
    return 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink';
  };

  const reviewFilterForChip: ReviewDeckFilter = activeFilter;

  if (isLoading) {
    return (
      <div className="space-y-4 py-2">
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface/60" />
        <div className="h-11 animate-pulse rounded-xl border border-border bg-surface/60" />
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-surface/60" />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-4">
      {/* Editorial Stats Strip */}
      <section className="paper-card rounded-2xl px-4 py-3.5 md:flex md:items-center md:justify-between md:gap-6 md:px-6 md:py-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-2 md:mb-0">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted">
              Kelime Koleksiyonu
            </p>
            <h2 className="font-serif text-lg font-medium text-ink md:text-2xl">
              {counts.total === 0
                ? 'Bugün ilk kartını yaz'
                : counts.decay > 0
                  ? `${counts.decay} kelimenin mürekkebi soluyor`
                  : counts.learning > 0
                    ? `${counts.learning} kelime tekrar bekliyor`
                    : 'Harika gidiyorsun, zihin taze'}
            </h2>
          </div>
          {counts.total > 0 && (
            <button
              type="button"
              onClick={onAddClick}
              className="md:hidden inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-1 font-sans text-[11px] font-semibold text-ink transition-all hover:border-ink/30 active:scale-95"
            >
              <Plus className="h-3 w-3" />
              Ekle
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 divide-x divide-border/70 border-t border-border/70 pt-2.5 md:min-w-[320px] md:border-t-0 md:pt-0">
          <div className="pr-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-ink">
              {counts.total}
            </span>
            <span className="font-sans text-[10px] text-ink-muted">Toplam</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-emerald">
              {counts.known}
            </span>
            <span className="font-sans text-[10px] text-ink-muted">Bilinen</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-terracotta">
              {counts.learning}
            </span>
            <span className="font-sans text-[10px] text-ink-muted">
              Öğrenilecek
            </span>
          </div>
          <div className="pl-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-amber">
              {counts.decay}
            </span>
            <span className="font-sans text-[10px] text-ink-muted">Solan</span>
          </div>
        </div>
      </section>

      {/* Deck Empty State */}
      {words.length === 0 ? (
        <section className="paper-card mx-auto flex max-w-lg flex-col items-center rounded-3xl px-6 py-10 text-center md:py-12">
          {/* Tactile stacked paper-card illustration */}
          <div className="relative mb-6 flex h-28 w-40 items-center justify-center">
            <div className="absolute h-20 w-32 -rotate-6 rounded-2xl border border-border bg-surface-elevated shadow-sm" />
            <div className="absolute h-20 w-32 rotate-3 rounded-2xl border border-border bg-bg shadow-sm" />
            <div className="paper-card relative flex h-20 w-32 flex-col items-center justify-center rounded-2xl">
              <BookOpen className="mb-1 h-5 w-5 text-terracotta" />
              <span className="font-serif text-xs italic text-ink-muted">
                ilk kart
              </span>
            </div>
          </div>

          <h3 className="font-serif text-2xl font-medium text-ink">
            Mürekkebin henüz taze
          </h3>
          <p className="mt-2 max-w-[300px] font-sans text-xs leading-relaxed text-ink-muted">
            Kendi İngilizce-Türkçe kelimelerini ekle ya da zengin örneklerle
            hazırlanmış 12 kartlık başlangıç destesini hemen yükle.
          </p>

          <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              disabled={seeding}
              onClick={() => void handleLoadSeed()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 font-sans text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 text-amber" />
              {seeding ? 'Yükleniyor...' : '12 Örnek Kelime Yükle'}
            </button>
            <button
              type="button"
              onClick={onAddClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-4 py-3 font-sans text-sm font-semibold text-ink transition-colors hover:border-ink/30 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              İlk Kelimeni Ekle
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Search Bar & Filter Chips Toolbar */}
          <div className="space-y-3 md:flex md:items-center md:justify-between md:gap-4 md:space-y-0">
            <div className="relative md:flex-1 md:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kelime, anlam, ipucu veya etiket ara..."
                aria-label="Kelime destesinde ara"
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

            {/* Horizontal Filter Chips */}
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setActiveFilter(chip.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-sans text-xs font-semibold transition-all active:scale-95 ${getChipClasses(chip.key, chip.tone)}`}
                >
                  <span>{chip.label}</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Tag Pills */}
          {allTags.length > 0 && (
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {selectedTag && (
                <TagBadge
                  label="Tümü"
                  size="sm"
                  active={false}
                  onClick={() => setSelectedTag(null)}
                />
              )}
              {allTags.map((tag) => (
                <TagBadge
                  key={tag}
                  label={`#${tag}`}
                  size="sm"
                  active={selectedTag === tag}
                  onClick={() =>
                    setSelectedTag((prev) => (prev === tag ? null : tag))
                  }
                />
              ))}
            </div>
          )}

          {/* Quick Review CTA */}
          {filteredWords.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {filteredWords.length} kart gösteriliyor
              </span>
              <button
                type="button"
                onClick={() => onStartReview(reviewFilterForChip)}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3.5 py-1.5 font-sans text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95"
              >
                <Play className="h-3 w-3 fill-current" />
                Bu Seti Tekrar Et
              </button>
            </div>
          )}

          {/* Card Stack or Filter-Empty State */}
          {filteredWords.length === 0 ? (
            <section className="paper-card flex flex-col items-center rounded-2xl px-6 py-10 text-center">
              <Search className="mb-3 h-7 w-7 text-ink-muted/60" />
              <h3 className="font-serif text-lg font-medium text-ink">
                Eşleşen kelime bulunamadı
              </h3>
              <p className="mt-1 max-w-[240px] font-sans text-xs text-ink-muted">
                Arama metnini veya aktif filtreleri temizleyerek tüm desteni
                görebilirsin.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 rounded-xl border border-border bg-surface-elevated px-4 py-2 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/30 active:scale-95"
              >
                Filtreleri Temizle
              </button>
            </section>
          ) : (
            <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5">
              {filteredWords.map((word, index) => (
                <FlashCard3D
                  key={word.id}
                  word={word}
                  onEdit={onEditWord}
                  onDelete={(id) => void handleDelete(id)}
                  showFlipHint={index === 0}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
