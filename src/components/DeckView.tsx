import { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  LayoutGrid,
  Package,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import type { VocabWord, WordLevel } from '../types/vocab';
import { shuffleArray, type ReviewDeckFilter } from '../lib/sessionEngine';
import { WORD_LEVELS, LEVEL_META } from '../lib/levels';
import { SEED_WORDS } from '../lib/seedData';
import { useVocab } from '../context/VocabContext';
import { isNeedsRefresh } from '../lib/decay';
import { FlashCard3D } from './FlashCard3D';
import { LevelBadge, TagBadge } from './TagBadge';

type DeckChipFilter = 'all' | 'learning' | 'known' | 'decay';
type LevelFilter = WordLevel | 'all' | 'unleveled';

type SectionKey = WordLevel | 'unleveled';

export interface DeckViewProps {
  onAddClick: () => void;
  onEditWord: (word: VocabWord) => void;
  onStartReview: (filter: ReviewDeckFilter, level?: WordLevel | 'all') => void;
  onToast: (msg: string) => void;
}

function sortByOrder(items: VocabWord[], order: string[] | undefined): VocabWord[] {
  if (!order || order.length === 0) return items;
  const rank = new Map<string, number>();
  order.forEach((id, idx) => rank.set(id, idx));
  return [...items].sort((a, b) => {
    const ra = rank.has(a.id) ? (rank.get(a.id) as number) : -1;
    const rb = rank.has(b.id) ? (rank.get(b.id) as number) : -1;
    return ra - rb;
  });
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
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [groupedByLevel, setGroupedByLevel] = useState(true);
  const [packsOpen, setPacksOpen] = useState(false);
  const [seedingTarget, setSeedingTarget] = useState<WordLevel | 'all' | null>(null);
  const [globalOrder, setGlobalOrder] = useState<string[] | undefined>(undefined);
  const [levelOrders, setLevelOrders] = useState<Partial<Record<SectionKey, string[]>>>({});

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

  const levelCounts = useMemo(() => {
    const map: Record<WordLevel, number> = {
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
    };
    let unleveled = 0;

    for (const word of words) {
      if (word.level) {
        map[word.level] += 1;
      } else {
        unleveled += 1;
      }
    }

    return { ...map, unleveled, all: words.length };
  }, [words]);

  const seedCoverageByLevel = useMemo(() => {
    const existingKeys = new Set(
      words.map((w) => w.english.trim().toLowerCase())
    );
    const coverage = {} as Record<WordLevel, { existing: number; total: number }>;

    for (const level of WORD_LEVELS) {
      const levelSeeds = SEED_WORDS.filter((s) => s.level === level);
      const existing = levelSeeds.reduce(
        (acc, seed) => acc + (existingKeys.has(seed.english.trim().toLowerCase()) ? 1 : 0),
        0
      );
      coverage[level] = { existing, total: levelSeeds.length };
    }
    return coverage;
  }, [words]);

  const totalSeedCoverage = useMemo(() => {
    let existing = 0;
    let total = 0;
    for (const level of WORD_LEVELS) {
      existing += seedCoverageByLevel[level].existing;
      total += seedCoverageByLevel[level].total;
    }
    return { existing, total };
  }, [seedCoverageByLevel]);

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
      if (levelFilter === 'unleveled' && word.level) {
        return false;
      }
      if (levelFilter !== 'all' && levelFilter !== 'unleveled' && word.level !== levelFilter) {
        return false;
      }
      if (selectedTag && !word.tags.includes(selectedTag)) {
        return false;
      }
      if (!q) return true;

      const levelTitle = word.level ? LEVEL_META[word.level].title : '';
      const haystack = [
        word.english,
        word.turkish,
        word.mnemonic ?? '',
        word.phonetic ?? '',
        word.level ?? '',
        levelTitle,
        word.tags.join(' '),
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR');

      return haystack.includes(q);
    });
  }, [words, activeFilter, levelFilter, selectedTag, searchQuery, settings.decayHalfLifeDays]);

  const orderedFlatWords = useMemo(
    () => sortByOrder(filteredWords, globalOrder),
    [filteredWords, globalOrder]
  );

  const groupedSections = useMemo(() => {
    const buckets: Record<SectionKey, VocabWord[]> = {
      A1: [],
      A2: [],
      B1: [],
      B2: [],
      C1: [],
      C2: [],
      unleveled: [],
    };

    for (const word of filteredWords) {
      if (word.level) {
        buckets[word.level].push(word);
      } else {
        buckets.unleveled.push(word);
      }
    }

    const keys: SectionKey[] = [...WORD_LEVELS, 'unleveled'];
    return keys
      .filter((key) => buckets[key].length > 0)
      .map((key) => ({
        key,
        words: sortByOrder(buckets[key], levelOrders[key] ?? globalOrder),
      }));
  }, [filteredWords, levelOrders, globalOrder]);

  const handleLoadSeedAll = async () => {
    setSeedingTarget('all');
    try {
      const added = await loadSeedDeck(undefined, { status: 'learning', shuffle: true });
      if (added > 0) {
        onToast(`${added} resimli kelime karışık olarak eklendi`);
      } else {
        onToast('Tüm seviye paketleri zaten destede mevcut');
      }
    } finally {
      setSeedingTarget(null);
    }
  };

  const handleLoadSeedLevel = async (level: WordLevel) => {
    setSeedingTarget(level);
    try {
      const added = await loadSeedDeck(undefined, {
        level,
        status: 'learning',
        shuffle: true,
      });
      if (added > 0) {
        onToast(`${level} · ${LEVEL_META[level].title}: ${added} kelime eklendi`);
      } else {
        onToast(`${level} paketindeki tüm kelimeler zaten destede mevcut`);
      }
    } finally {
      setSeedingTarget(null);
    }
  };

  const handleGlobalShuffle = () => {
    const nextOrder = shuffleArray(words.map((w) => w.id));
    setGlobalOrder(nextOrder);
    setLevelOrders({});
    onToast('Kart sırası karıştırıldı');
  };

  const handleLevelShuffle = (sectionKey: SectionKey, sectionWords: VocabWord[]) => {
    const nextOrder = shuffleArray(sectionWords.map((w) => w.id));
    setLevelOrders((prev) => ({ ...prev, [sectionKey]: nextOrder }));
    const label = sectionKey === 'unleveled' ? 'Seviyesiz' : sectionKey;
    onToast(`${label} kartları karıştırıldı`);
  };

  const handleDelete = async (id: string) => {
    await deleteWord(id);
    onToast('Kelime silindi');
  };

  const clearFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
    setLevelFilter('all');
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
  const reviewLevelForButton: WordLevel | 'all' =
    levelFilter === 'all' || levelFilter === 'unleveled' ? 'all' : levelFilter;

  const renderLevelPacks = (compact = false) => (
    <section
      aria-label="Seviye paketleri"
      className={`paper-card rounded-2xl ${compact ? 'p-4 sm:p-5' : 'p-4 sm:p-6'} space-y-4`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Resimli Koleksiyon · A1–C2
          </p>
          <h3 className="font-serif text-lg font-medium text-ink sm:text-xl">
            Seviye Paketleri
          </h3>
          <p className="mt-0.5 font-sans text-xs text-ink-muted">
            İstediğin seviyeyi tek tıkla ekle veya 36 kelimenin tamamını karışık yükle.
          </p>
        </div>

        <button
          type="button"
          disabled={seedingTarget !== null}
          onClick={() => void handleLoadSeedAll()}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 font-sans text-xs font-semibold text-surface shadow-sm transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber" />
          <span>
            {seedingTarget === 'all'
              ? 'Ekleniyor…'
              : `Tüm Seviyeleri Karışık Ekle (${totalSeedCoverage.total})`}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {WORD_LEVELS.map((level) => {
          const meta = LEVEL_META[level];
          const cov = seedCoverageByLevel[level];
          const complete = cov.existing >= cov.total && cov.total > 0;
          const pct = cov.total > 0 ? Math.round((cov.existing / cov.total) * 100) : 0;
          const busy = seedingTarget === level || seedingTarget === 'all';

          return (
            <div
              key={level}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-border/80 bg-surface-elevated/60 p-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <LevelBadge level={level} showTitle size="sm" />
                  <span className="rounded-full border border-border/80 bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-ink-muted">
                    {cov.existing}/{cov.total}
                  </span>
                </div>
                <p className="font-sans text-[11px] leading-snug text-ink-muted">
                  {meta.description}
                </p>
                <div className="h-1 w-full overflow-hidden rounded-full bg-border/60">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${meta.dotClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={busy || complete}
                onClick={() => void handleLoadSeedLevel(level)}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-sans text-[11px] font-semibold transition-all active:scale-[0.98] ${
                  complete
                    ? 'border-emerald/30 bg-[var(--emerald-soft)] text-emerald cursor-default'
                    : 'border-border bg-surface text-ink hover:border-ink/35 cursor-pointer disabled:opacity-60'
                }`}
              >
                {seedingTarget === level
                  ? 'Ekleniyor…'
                  : complete
                    ? 'Paket Tamamlandı'
                    : `${level} Paketini Ekle (+${cov.total - cov.existing})`}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );

  if (isLoading) {
    return (
      <div className="space-y-4 py-2">
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface/60" />
        <div className="h-11 animate-pulse rounded-xl border border-border bg-surface/60" />
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-surface/60" />
      </div>
    );
  }

  let flipHintConsumed = false;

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
        <div className="space-y-4">
          <section className="paper-card mx-auto flex max-w-xl flex-col items-center rounded-3xl px-6 py-9 text-center md:py-11">
            {/* Tactile stacked paper-card illustration */}
            <div className="relative mb-5 flex h-24 w-36 items-center justify-center">
              <div className="absolute h-18 w-28 -rotate-6 rounded-2xl border border-border bg-surface-elevated shadow-sm" />
              <div className="absolute h-18 w-28 rotate-3 rounded-2xl border border-border bg-bg shadow-sm" />
              <div className="paper-card relative flex h-18 w-28 flex-col items-center justify-center rounded-2xl">
                <BookOpen className="mb-1 h-5 w-5 text-terracotta" />
                <span className="font-serif text-xs italic text-ink-muted">
                  ilk kart
                </span>
              </div>
            </div>

            <h3 className="font-serif text-2xl font-medium text-ink">
              Mürekkebin henüz taze
            </h3>
            <p className="mt-2 max-w-[340px] font-sans text-xs leading-relaxed text-ink-muted">
              Kendi İngilizce-Türkçe kelimelerini ekle ya da aşağıdaki A1–C2 resimli
              seviye paketlerinden birini seçerek hemen başla.
            </p>

            <div className="mt-5 flex w-full max-w-sm flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={seedingTarget !== null}
                onClick={() => void handleLoadSeedAll()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 font-sans text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-amber" />
                {seedingTarget === 'all' ? 'Yükleniyor…' : '36 Karışık Kelime Ekle'}
              </button>
              <button
                type="button"
                onClick={onAddClick}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-4 py-3 font-sans text-sm font-semibold text-ink transition-colors hover:border-ink/30 active:scale-[0.98] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                İlk Kelimeni Ekle
              </button>
            </div>
          </section>

          {renderLevelPacks(false)}
        </div>
      ) : (
        <>
          {/* Search Bar & Status Filter Chips Toolbar */}
          <div className="space-y-3 md:flex md:items-center md:justify-between md:gap-4 md:space-y-0">
            <div className="relative md:flex-1 md:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kelime, anlam, seviye veya etiket ara..."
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

            {/* Horizontal Status Filter Chips */}
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setActiveFilter(chip.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-sans text-xs font-semibold transition-all active:scale-95 cursor-pointer ${getChipClasses(chip.key, chip.tone)}`}
                >
                  <span>{chip.label}</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Level Filter Strip */}
          <div
            aria-label="Seviye filtresi"
            className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              onClick={() => setLevelFilter('all')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                levelFilter === 'all'
                  ? 'border-ink bg-ink text-surface shadow-sm'
                  : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
              }`}
            >
              <span>Tümü</span>
              <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                {levelCounts.all}
              </span>
            </button>

            {WORD_LEVELS.map((level) => {
              const meta = LEVEL_META[level];
              const active = levelFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setLevelFilter((prev) => (prev === level ? 'all' : level))}
                  title={`${level} · ${meta.title}`}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                    active
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : `${meta.badgeClass} hover:brightness-95`
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-surface' : meta.dotClass}`} />
                  <span>{level}</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                    {levelCounts[level]}
                  </span>
                </button>
              );
            })}

            {levelCounts.unleveled > 0 && (
              <button
                type="button"
                onClick={() =>
                  setLevelFilter((prev) => (prev === 'unleveled' ? 'all' : 'unleveled'))
                }
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                  levelFilter === 'unleveled'
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                }`}
              >
                <span>Diğer</span>
                <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                  {levelCounts.unleveled}
                </span>
              </button>
            )}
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

          {/* View Controls & Quick Actions Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-0.5">
                <button
                  type="button"
                  onClick={() => setGroupedByLevel(true)}
                  aria-pressed={groupedByLevel}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-sans text-[11px] font-semibold transition-colors cursor-pointer ${
                    groupedByLevel
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  Seviyeli
                </button>
                <button
                  type="button"
                  onClick={() => setGroupedByLevel(false)}
                  aria-pressed={!groupedByLevel}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-sans text-[11px] font-semibold transition-colors cursor-pointer ${
                    !groupedByLevel
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Düz Liste
                </button>
              </div>

              <button
                type="button"
                onClick={handleGlobalShuffle}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 font-sans text-[11px] font-semibold text-ink transition-colors hover:border-ink/35 active:scale-95 cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5 text-terracotta" />
                Karıştır
              </button>

              <button
                type="button"
                onClick={() => setPacksOpen((prev) => !prev)}
                aria-expanded={packsOpen}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-sans text-[11px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                  packsOpen
                    ? 'border-amber bg-[var(--amber-soft)] text-amber'
                    : 'border-amber/40 bg-[var(--amber-soft)]/70 text-amber hover:border-amber/70'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                <span>Seviye Paketleri</span>
                <span className="font-mono text-[10px] opacity-80">
                  {totalSeedCoverage.existing}/{totalSeedCoverage.total}
                </span>
                {packsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {filteredWords.length > 0 && (
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {filteredWords.length} kart
                </span>
                <button
                  type="button"
                  onClick={() => onStartReview(reviewFilterForChip, reviewLevelForButton)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3.5 py-1.5 font-sans text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95 cursor-pointer"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Bu Seti Tekrar Et
                </button>
              </div>
            )}
          </div>

          {/* Collapsible Seviye Paketleri Drawer */}
          {packsOpen && renderLevelPacks(true)}

          {/* Card Stack or Filter-Empty State */}
          {filteredWords.length === 0 ? (
            <section className="paper-card flex flex-col items-center rounded-2xl px-6 py-10 text-center">
              <Search className="mb-3 h-7 w-7 text-ink-muted/60" />
              <h3 className="font-serif text-lg font-medium text-ink">
                Eşleşen kelime bulunamadı
              </h3>
              <p className="mt-1 max-w-[260px] font-sans text-xs text-ink-muted">
                Arama metnini veya aktif filtreleri temizleyerek tüm desteni
                görebilirsin.
              </p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 rounded-xl border border-border bg-surface-elevated px-4 py-2 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/30 active:scale-95 cursor-pointer"
              >
                Filtreleri Temizle
              </button>
            </section>
          ) : groupedByLevel ? (
            <div className="space-y-7 pt-1">
              {groupedSections.map(({ key, words: sectionWords }) => {
                const isUnleveled = key === 'unleveled';
                const meta = isUnleveled ? null : LEVEL_META[key];

                return (
                  <section key={key} className="space-y-3">
                    <div className="flex flex-col gap-2.5 border-b border-border/80 pb-2.5 sm:flex-row sm:items-end sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isUnleveled ? (
                            <span className="inline-flex items-center rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
                              Seviyesiz
                            </span>
                          ) : (
                            <LevelBadge level={key} size="md" />
                          )}
                          <h3 className="font-serif text-lg font-semibold leading-tight text-ink">
                            {isUnleveled ? 'Genel Kartlar' : meta?.title}
                          </h3>
                          <span className="rounded-full border border-border/80 bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-ink-muted">
                            {sectionWords.length} kelime
                          </span>
                        </div>
                        <p className="font-sans text-xs text-ink-muted">
                          {isUnleveled
                            ? 'Henüz CEFR seviyesi atanmamış kişisel kartların'
                            : meta?.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLevelShuffle(key, sectionWords)}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 font-sans text-[11px] font-semibold text-ink transition-colors hover:border-ink/35 active:scale-95 cursor-pointer"
                        >
                          <Shuffle className="h-3 w-3 text-ink-muted" />
                          Karıştır
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onStartReview(
                              reviewFilterForChip,
                              isUnleveled ? 'all' : key
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3 py-1 font-sans text-[11px] font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95 cursor-pointer"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Bu Seviyeyi Tekrar Et
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5">
                      {sectionWords.map((word) => {
                        const showHint = !flipHintConsumed;
                        flipHintConsumed = true;
                        return (
                          <FlashCard3D
                            key={word.id}
                            word={word}
                            onEdit={onEditWord}
                            onDelete={(id) => void handleDelete(id)}
                            showFlipHint={showHint}
                          />
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5">
              {orderedFlatWords.map((word, index) => (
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
