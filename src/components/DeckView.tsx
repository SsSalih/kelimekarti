import { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  LayoutGrid,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import type { VocabWord, WordLevel, WordType } from '../types/vocab';
import type { ReviewDeckFilter } from '../lib/sessionEngine';
import { shuffleArray } from '../lib/sessionEngine';
import {
  LEVEL_META,
  WORD_LEVELS,
  WORD_TYPES,
  WORD_TYPE_META,
} from '../lib/levels';
import { SEED_WORDS, getSeedWordsByLevel } from '../lib/seedData';
import { computeLearningRoadmap } from '../lib/roadmap';
import type { StudyUnit } from '../lib/units';
import { parseTimestamp } from '../lib/sync';
import { useVocab } from '../context/VocabContext';
import { useBackHandler, useRememberedState } from '../lib/backButton';
import { useCardLayout } from '../lib/cardLayout';
import { playHintClick } from '../lib/audio';
import { isNeedsRefresh } from '../lib/decay';
import { CardLayoutButton } from './CardLayoutButton';
import { CardRail } from './CardRail';
import { FlashCard3D } from './FlashCard3D';
import { LevelBadge, TagBadge, WordTypeBadge } from './TagBadge';
import { StudyUnitsPath } from './StudyUnitsPath';

type DeckChipFilter = 'all' | 'learning' | 'known' | 'decay';
type LevelFilter = 'all' | WordLevel | 'other';
type WordTypeFilter = 'all' | WordType | 'other';

const SUBGROUP_INITIAL_LIMIT = 6;
const SUBGROUP_LOAD_STEP = 12;
const FLAT_INITIAL_LIMIT = 24;
const FLAT_LOAD_STEP = 24;

export interface DeckViewProps {
  onAddClick: () => void;
  onEditWord: (word: VocabWord) => void;
  onOpenNotebook?: () => void;
  onStartReview: (
    filter: ReviewDeckFilter,
    level?: WordLevel | 'all',
    wordType?: WordType | 'all',
  ) => void;
  onStartUnitReview?: (unit: StudyUnit) => void;
  onToast: (msg: string) => void;
}

function normalizeWordKey(english: string): string {
  return english.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function DeckView({
  onAddClick,
  onEditWord,
  onOpenNotebook,
  onStartReview,
  onStartUnitReview,
  onToast,
}: DeckViewProps) {
  const {
    words,
    reviewLogs,
    settings,
    isLoading,
    deleteWord,
    toggleNotebook,
    toggleWordKnown,
   
    loadSeedDeck,
  } = useVocab();

  const roadmap = useMemo(
    () => computeLearningRoadmap(words, reviewLogs, settings.dailyGoalWords),
    [words, reviewLogs, settings.dailyGoalWords],
  );
  const [viewMode, setViewMode] = useRememberedState<'units' | 'all'>('deck-view', () => 'units');
  useBackHandler(viewMode === 'all', () => setViewMode('units'));
  const moreButtonsClass = useCardLayout() === 'list' ? 'flex' : 'hidden md:flex';
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<DeckChipFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [wordTypeFilter, setWordTypeFilter] = useState<WordTypeFilter>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [groupedByLevel, setGroupedByLevel] = useState(true);
  const [packsOpen, setPacksOpen] = useState(false);
  const [seedingTarget, setSeedingTarget] = useState<string | null>(null);
  const [globalOrderMap, setGlobalOrderMap] = useState<Map<string, number> | null>(null);
  const [sectionOrderMaps, setSectionOrderMaps] = useState<Record<string, Map<string, number>>>({});
  const [visibleLimits, setVisibleLimits] = useState<Record<string, number>>({});
  const [flatLimit, setFlatLimit] = useState(FLAT_INITIAL_LIMIT);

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
    const map: Record<WordLevel | 'other', number> = {
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
      other: 0,
    };
    for (const word of words) {
      if (word.level && word.level in map) {
        map[word.level] += 1;
      } else {
        map.other += 1;
      }
    }
    return map;
  }, [words]);

  const typeCounts = useMemo(() => {
    const map: Record<WordType | 'other', number> = {
      term: 0,
      adjective: 0,
      verb: 0,
      adverb: 0,
      connector: 0,
      phrase: 0,
      other: 0,
    };
    for (const word of words) {
      if (levelFilter === 'other' && word.level) continue;
      if (levelFilter !== 'all' && levelFilter !== 'other' && word.level !== levelFilter) {
        continue;
      }
      if (word.wordType && word.wordType in map) {
        map[word.wordType] += 1;
      } else {
        map.other += 1;
      }
    }
    return map;
  }, [words, levelFilter]);

  const seedCoverageByLevel = useMemo(() => {
    const existingKeys = new Set(words.map((w) => normalizeWordKey(w.english)));
    const result: Record<
      WordLevel,
      { have: number; total: number; term: number; adjective: number; verb: number }
    > = {
      A1: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
      A2: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
      B1: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
      B2: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
      C1: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
      C2: { have: 0, total: 0, term: 0, adjective: 0, verb: 0 },
    };

    for (const lvl of WORD_LEVELS) {
      const seeds = getSeedWordsByLevel(lvl);
      result[lvl].total = seeds.length;
      for (const seed of seeds) {
        if (existingKeys.has(normalizeWordKey(seed.english))) {
          result[lvl].have += 1;
        }
        if (seed.wordType === 'term') result[lvl].term += 1;
        else if (seed.wordType === 'adjective') result[lvl].adjective += 1;
        else if (seed.wordType === 'verb') result[lvl].verb += 1;
      }
    }

    const totalHave = WORD_LEVELS.reduce((acc, lvl) => acc + result[lvl].have, 0);
    return { byLevel: result, totalHave, totalSeeds: SEED_WORDS.length };
  }, [words]);

  const allTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    for (const word of words) {
      for (const tag of word.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr-TR'))
      .slice(0, 18)
      .map(([tag]) => tag);
  }, [words]);

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');

    const base = words.filter((word) => {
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
      if (levelFilter === 'other' && word.level) {
        return false;
      }
      if (
        levelFilter !== 'all' &&
        levelFilter !== 'other' &&
        word.level !== levelFilter
      ) {
        return false;
      }
      if (wordTypeFilter === 'other' && word.wordType) {
        return false;
      }
      if (
        wordTypeFilter !== 'all' &&
        wordTypeFilter !== 'other' &&
        word.wordType !== wordTypeFilter
      ) {
        return false;
      }
      if (selectedTag && !word.tags.includes(selectedTag)) {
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

    if (!globalOrderMap) return base;

    return [...base].sort((a, b) => {
      const rankA = globalOrderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rankB = globalOrderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return rankA - rankB;
    });
  }, [
    words,
    activeFilter,
    levelFilter,
    wordTypeFilter,
    selectedTag,
    searchQuery,
    settings.decayHalfLifeDays,
    globalOrderMap,
  ]);

  const groupedSections = useMemo(() => {
    const bucketMap = new Map<WordLevel | 'other', VocabWord[]>();
    for (const word of filteredWords) {
      const key: WordLevel | 'other' = word.level ?? 'other';
      const list = bucketMap.get(key) ?? [];
      list.push(word);
      bucketMap.set(key, list);
    }

    const orderedKeys: Array<WordLevel | 'other'> = [
      ...WORD_LEVELS,
      'other',
    ];

    return orderedKeys
      .map((key) => {
        const levelWords = bucketMap.get(key);
        if (!levelWords || levelWords.length === 0) return null;

        const subMap = new Map<WordType | 'other', VocabWord[]>();
        for (const w of levelWords) {
          const tKey: WordType | 'other' = w.wordType ?? 'other';
          const list = subMap.get(tKey) ?? [];
          list.push(w);
          subMap.set(tKey, list);
        }

        const orderedSubKeys: Array<WordType | 'other'> = [
          ...WORD_TYPES,
          'other',
        ];
        const subgroups = orderedSubKeys
          .map((tKey) => {
            const items = subMap.get(tKey);
            if (!items || items.length === 0) return null;
            const sgKey = `${key}:${tKey}`;
            const orderMap = sectionOrderMaps[sgKey] ?? sectionOrderMaps[key];
            const sorted = orderMap
              ? [...items].sort((a, b) => {
                  const ra = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
                  const rb = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
                  return ra - rb;
                })
              : [...items].sort(
                  (a, b) =>
                    parseTimestamp(a.createdAt) - parseTimestamp(b.createdAt) ||
                    a.id.localeCompare(b.id),
                );
            return {
              key: sgKey,
              wordType: tKey,
              words: sorted,
            };
          })
          .filter(
            (s): s is { key: string; wordType: WordType | 'other'; words: VocabWord[] } =>
              s !== null,
          );

        return {
          key,
          level: key === 'other' ? null : key,
          totalCount: levelWords.length,
          subgroups,
        };
      })
      .filter(
        (
          s,
        ): s is {
          key: WordLevel | 'other';
          level: WordLevel | null;
          totalCount: number;
          subgroups: Array<{ key: string; wordType: WordType | 'other'; words: VocabWord[] }>;
        } => s !== null,
      );
  }, [filteredWords, sectionOrderMaps]);

  const handleLoadPack = async (level?: WordLevel) => {
    const target = level ?? 'ALL';
    setSeedingTarget(target);
    try {
      const added = await loadSeedDeck(undefined, {
        level,
        status: 'learning',
        shuffle: false,
      });
      if (added > 0) {
        onToast(
          level
            ? `${level} (${LEVEL_META[level].title}) paketinden ${added} kelime eklendi`
            : `Tüm seviyelerden ${added} kelime sıralı eklendi`,
        );
      } else {
        onToast(
          level
            ? `${level} paketindeki tüm kelimeler zaten destede mevcut`
            : 'Tüm örnek kelimeler zaten destede mevcut',
        );
      }
    } finally {
      setSeedingTarget(null);
    }
  };

  const handleShuffleAll = () => {
    const shuffled = shuffleArray(words);
    const map = new Map<string, number>();
    shuffled.forEach((word, idx) => {
      map.set(word.id, idx);
    });
    setGlobalOrderMap(map);
    setSectionOrderMaps({});
    onToast('Kelimeler her seviye ve alt grupta karıştırıldı');
  };

  const handleShuffleSection = (sectionKey: string, sectionWords: readonly VocabWord[]) => {
    const shuffled = shuffleArray(sectionWords);
    const map = new Map<string, number>();
    shuffled.forEach((word, idx) => {
      map.set(word.id, idx);
    });
    setSectionOrderMaps((prev) => ({ ...prev, [sectionKey]: map }));
    onToast('Grup sırası karıştırıldı');
  };

  const notebookCount = useMemo(
    () => words.filter((w) => Boolean(w.inNotebook)).length,
    [words],
  );

  const handleToggleNotebook = async (word: VocabWord) => {
    const updated = await toggleNotebook(word.id);
    if (!updated) return;
    if (updated.inNotebook) {
      onToast(`“${word.english}” Kelime Defterine eklendi`);
    } else {
      onToast(`“${word.english}” Kelime Defterinden çıkarıldı`);
    }
  };

  const handleToggleKnown = async (word: VocabWord) => {
    const updated = await toggleWordKnown(word.id);
    if (!updated) return;
    if (updated.status === 'known') {
      onToast(`“${word.english}” Öğrenilenlere aktarıldı`);
    } else {
      onToast(`“${word.english}” Öğrenilenlerden çıkarıldı`);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteWord(id);
    onToast('Kelime silindi');
  };

  const clearFilters = () => {
    setSearchQuery('');
    setActiveFilter('all');
    setLevelFilter('all');
    setWordTypeFilter('all');
    setSelectedTag(null);
    setVisibleLimits({});
    setFlatLimit(FLAT_INITIAL_LIMIT);
  };

  const expandSubgroup = (sgKey: string, total: number, showAll = false) => {
    setVisibleLimits((prev) => {
      const current = prev[sgKey] ?? SUBGROUP_INITIAL_LIMIT;
      return {
        ...prev,
        [sgKey]: showAll ? total : Math.min(total, current + SUBGROUP_LOAD_STEP),
      };
    });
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
      label: 'Bilmediklerim',
      count: counts.learning,
      tone: 'terracotta',
    },
    { key: 'known', label: 'Öğrenilenler', count: counts.known, tone: 'emerald' },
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
  const reviewLevelArg: WordLevel | 'all' =
    levelFilter === 'all' || levelFilter === 'other' ? 'all' : levelFilter;
  const reviewTypeArg: WordType | 'all' =
    wordTypeFilter === 'all' || wordTypeFilter === 'other' ? 'all' : wordTypeFilter;

  const renderPacksShowcase = (standalone = false) => (
    <section
      aria-label="Seviye Paketleri"
      className={
        standalone
          ? 'w-full space-y-4 text-left'
          : 'paper-card rounded-2xl p-4 sm:p-5 space-y-4'
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Hazır Koleksiyon
          </p>
          <h3 className="font-serif text-lg font-medium text-ink sm:text-xl">
            Seviye Seviye Paketler ({seedCoverageByLevel.totalHave} / {seedCoverageByLevel.totalSeeds})
          </h3>
          <p className="mt-0.5 font-sans text-xs text-ink-muted">
            Her seviye altında Terim, Sıfat ve Fiil alt gruplarıyla kelimeler.
          </p>
        </div>

        <button
          type="button"
          disabled={seedingTarget !== null}
          onClick={() => void handleLoadPack()}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 font-sans text-xs font-semibold text-surface shadow-sm transition-transform hover:opacity-95 active:scale-[0.98] disabled:opacity-60"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber" />
          {seedingTarget === 'ALL'
            ? 'Ekleniyor...'
            : `Tüm Seviyeleri Sıralı Ekle (${seedCoverageByLevel.totalSeeds})`}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {WORD_LEVELS.map((lvl) => {
          const meta = LEVEL_META[lvl];
          const cov = seedCoverageByLevel.byLevel[lvl];
          const isComplete = cov.have >= cov.total && cov.total > 0;
          const pct = cov.total > 0 ? Math.round((cov.have / cov.total) * 100) : 0;
          const busy = seedingTarget === lvl;

          return (
            <div
              key={lvl}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-bg/65 p-3.5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <LevelBadge level={lvl} showTitle size="sm" />
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-ink-muted">
                    {cov.have}/{cov.total}
                  </span>
                </div>
                <p className="font-sans text-[11px] leading-snug text-ink-muted">
                  {cov.term} Terim · {cov.adjective} Sıfat · {cov.verb} Fiil
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isComplete ? 'bg-emerald' : meta.dotClass
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={seedingTarget !== null || isComplete}
                onClick={() => void handleLoadPack(lvl)}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-sans text-[11px] font-semibold transition-all active:scale-[0.98] disabled:cursor-default ${
                  isComplete
                    ? 'border-emerald/30 bg-[var(--emerald-soft)] text-emerald'
                    : 'border-border bg-surface text-ink hover:border-ink/35'
                }`}
              >
                {busy
                  ? 'Ekleniyor...'
                  : isComplete
                    ? 'Paket Tamamlandı'
                    : `${lvl} Eksiklerini Ekle (${cov.total - cov.have})`}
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

  const visibleFlatWords = filteredWords.slice(0, flatLimit);

  return (
    <div className="space-y-4 pb-4">
      {/* Top Switch: Ünite Yolu (A1-1, A1-2...) vs Tüm Kelimeler (Liste) */}
      {words.length > 0 && (
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-surface-elevated p-1">
          <button
            type="button"
            onClick={() => setViewMode('units')}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
              viewMode === 'units'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-terracotta" />
            <span className="truncate">Ünite Yolu (A1-1)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
              viewMode === 'all'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-emerald" />
            <span className="truncate">Tüm Kelimeler ({counts.total})</span>
          </button>
        </div>
      )}

      {words.length > 0 && viewMode === 'units' ? (
        <StudyUnitsPath
          words={words}
          onEditWord={onEditWord}
          onDeleteWord={(id) => void handleDelete(id)}
          onToggleNotebook={(w) => void handleToggleNotebook(w)}
          onToggleKnown={(w) => void handleToggleKnown(w)}
          onStartUnitReview={(unit) => {
            if (onStartUnitReview) {
              onStartUnitReview(unit);
            } else {
              onStartReview('learning', unit.level);
            }
          }}
        />
      ) : (
      <>
      {/* Editorial Stats Strip */}
      <section className="paper-card rounded-2xl px-4 py-3.5 md:flex md:items-center md:justify-between md:gap-6 md:px-6 md:py-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-2 md:mb-0">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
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
            <span className="font-sans text-[11px] text-ink-muted">Toplam</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-emerald">
              {counts.known}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Öğrenilen</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-terracotta">
              {counts.learning}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">
              Öğrenilecek
            </span>
          </div>
          <div className="pl-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-amber">
              {counts.decay}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Solan</span>
          </div>
        </div>
      </section>

      {/* Compact Roadmap & Daily Goal Strip */}
      {words.length > 0 && (
        <section className="paper-card rounded-2xl px-4 py-3 sm:px-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                Öğrenme Yol Haritası
              </span>
              <LevelBadge level={roadmap.currentLevel} showTitle size="sm" />
              <span className="font-mono text-[11px] font-semibold tabular-nums text-ink">
                Günlük Hedef: {roadmap.daily.todayCompleted}/{roadmap.daily.dailyGoal}
              </span>
              {roadmap.daily.goalMet && (
                <span className="rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald">
                  Tamamlandı ✓
                </span>
              )}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-emerald transition-all duration-300"
                style={{ width: `${roadmap.daily.percent}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStartReview('learning', roadmap.currentLevel, 'all')}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2 font-sans text-xs font-semibold text-surface shadow-sm transition-all hover:opacity-95 active:scale-95"
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Günlük Hedefe Başla</span>
          </button>
        </section>
      )}

      {/* Deck Empty State */}
      {words.length === 0 ? (
        <section className="paper-card mx-auto flex max-w-4xl flex-col items-center gap-6 rounded-3xl px-5 py-8 text-center sm:px-7 sm:py-10">
          <div className="flex flex-col items-center">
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
            <p className="mt-1.5 max-w-[400px] font-sans text-xs leading-relaxed text-ink-muted">
              A1&apos;den C2&apos;ye kadar Terim, Sıfat ve Fiil alt gruplarına
              ayrılmış {SEED_WORDS.length} kelimeyi hemen yükleyebilirsin.
            </p>
          </div>

          {renderPacksShowcase(true)}

          <button
            type="button"
            onClick={onAddClick}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-5 py-2.5 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/30 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Ya da Kendi Kelimeni Ekle
          </button>
        </section>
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
                placeholder="Kelime, anlam, seviye, tür veya etiket ara..."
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

            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => {
                    playHintClick(settings.soundEffects);
                    setActiveFilter(chip.key);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-sans text-xs font-semibold transition-all active:scale-95 ${getChipClasses(chip.key, chip.tone)}`}
                >
                  <span>{chip.label}</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Level Filter Strip + WordType Subgroup Filter Strip */}
          <div className="space-y-2">
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setLevelFilter('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                  levelFilter === 'all'
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                }`}
              >
                <span>Tüm Seviyeler</span>
                <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                  {words.length}
                </span>
              </button>

              {WORD_LEVELS.map((lvl) => {
                const active = levelFilter === lvl;
                const meta = LEVEL_META[lvl];
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      setLevelFilter((prev) => (prev === lvl ? 'all' : lvl))
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold transition-all active:scale-95 ${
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
                    <span>{lvl}</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
                      {levelCounts[lvl]}
                    </span>
                  </button>
                );
              })}

              {levelCounts.other > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setLevelFilter((prev) => (prev === 'other' ? 'all' : 'other'))
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                    levelFilter === 'other'
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  <span>Diğer</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                    {levelCounts.other}
                  </span>
                </button>
              )}
            </div>

            {/* WordType Subgroup Filter Strip */}
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <span className="mr-1 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Alt Grup:
              </span>
              <button
                type="button"
                onClick={() => setWordTypeFilter('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                  wordTypeFilter === 'all'
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                }`}
              >
                <span>Tümü</span>
              </button>

              {WORD_TYPES.map((wt) => {
                const active = wordTypeFilter === wt;
                const meta = WORD_TYPE_META[wt];
                return (
                  <button
                    key={wt}
                    type="button"
                    onClick={() =>
                      setWordTypeFilter((prev) => (prev === wt ? 'all' : wt))
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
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
                    <span>{meta.pluralLabel}</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                      {typeCounts[wt]}
                    </span>
                  </button>
                );
              })}

              {typeCounts.other > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setWordTypeFilter((prev) => (prev === 'other' ? 'all' : 'other'))
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                    wordTypeFilter === 'other'
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  <span>Diğer</span>
                  <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                    {typeCounts.other}
                  </span>
                </button>
              )}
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

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {filteredWords.length} kart
              </span>

              <div className="inline-flex items-center rounded-full border border-border bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setGroupedByLevel(true)}
                  aria-pressed={groupedByLevel}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-sans text-[11px] font-semibold transition-all ${
                    groupedByLevel
                      ? 'bg-ink text-surface shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Seviyeli
                </button>
                <button
                  type="button"
                  onClick={() => setGroupedByLevel(false)}
                  aria-pressed={!groupedByLevel}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-sans text-[11px] font-semibold transition-all ${
                    !groupedByLevel
                      ? 'bg-ink text-surface shadow-sm'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  Düz Liste
                </button>
              </div>

              <button
                type="button"
                onClick={handleShuffleAll}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-sans text-[11px] font-semibold text-ink transition-all hover:border-ink/35 active:scale-95"
              >
                <Shuffle className="h-3 w-3 text-terracotta" />
                Karıştır
              </button>

              {onOpenNotebook && (
                <button
                  type="button"
                  onClick={onOpenNotebook}
                  className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/35 bg-[var(--terracotta-soft)] px-3 py-1 font-sans text-[11px] font-semibold text-terracotta transition-all hover:border-terracotta/65 active:scale-95"
                >
                  <BookmarkCheck className="h-3 w-3" />
                  <span>Kelime Defterim</span>
                  <span className="rounded-full bg-terracotta/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                    {notebookCount}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setPacksOpen((prev) => !prev)}
                aria-expanded={packsOpen}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                  packsOpen
                    ? 'border-amber/50 bg-[var(--amber-soft)] text-amber'
                    : 'border-border bg-surface text-ink hover:border-ink/35'
                }`}
              >
                <Sparkles className="h-3 w-3 text-amber" />
                <span>Seviye Paketleri</span>
                <span className="font-mono text-[11px] opacity-80">
                  {seedCoverageByLevel.totalHave}/{seedCoverageByLevel.totalSeeds}
                </span>
                {packsOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </div>

            {filteredWords.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onStartReview(reviewFilterForChip, reviewLevelArg, reviewTypeArg)
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3.5 py-1.5 font-sans text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95"
              >
                <Play className="h-3 w-3 fill-current" />
                Bu Seti Tekrar Et
              </button>
            )}
          </div>

          {/* Collapsible Seviye Paketleri Drawer */}
          {packsOpen && renderPacksShowcase(false)}

          <CardLayoutButton />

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
                className="mt-4 rounded-xl border border-border bg-surface-elevated px-4 py-2 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/30 active:scale-95"
              >
                Filtreleri Temizle
              </button>
            </section>
          ) : groupedByLevel ? (
            <div className="space-y-8">
              {groupedSections.map((section) => {
                const meta = section.level ? LEVEL_META[section.level] : null;
                return (
                  <section key={section.key} className="space-y-4">
                    {/* Level Section Header */}
                    <header className="flex flex-col gap-2 border-b border-border/80 pb-2.5 sm:flex-row sm:items-end sm:justify-between">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {section.level ? (
                            <LevelBadge level={section.level} size="sm" />
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
                              Genel
                            </span>
                          )}
                          <h3 className="font-serif text-xl font-medium text-ink">
                            {meta ? meta.title : 'Seviyesiz'}
                          </h3>
                          <span className="rounded-full border border-border/70 bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-ink-muted">
                            {section.totalCount} kelime
                          </span>
                        </div>
                        <p className="font-sans text-xs text-ink-muted">
                          {meta
                            ? meta.description
                            : 'Henüz bir CEFR seviyesi atanmamış özel kartlar.'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleShuffleSection(
                              section.key,
                              section.subgroups.flatMap((sg) => sg.words),
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 font-sans text-[11px] font-semibold text-ink transition-all hover:border-ink/35 active:scale-95"
                        >
                          <Shuffle className="h-3 w-3 text-ink-muted" />
                          Karıştır
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onStartReview(
                              reviewFilterForChip,
                              section.level ?? 'all',
                              reviewTypeArg,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-2.5 py-1 font-sans text-[11px] font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95"
                        >
                          <Play className="h-2.5 w-2.5 fill-current" />
                          Bu Seviyeyi Tekrar Et
                        </button>
                      </div>
                    </header>

                    {/* Nested WordType Subgroups: Terim / Sıfat / Fiil */}
                    <div className="space-y-5 pl-1 sm:pl-2">
                      {section.subgroups.map((sg) => {
                        const limit = visibleLimits[sg.key] ?? SUBGROUP_INITIAL_LIMIT;
                        const shown = sg.words.slice(0, limit);
                        const remaining = sg.words.length - shown.length;
                        const wtMeta =
                          sg.wordType !== 'other' ? WORD_TYPE_META[sg.wordType] : null;

                        return (
                          <div key={sg.key} className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-elevated/55 px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {sg.wordType !== 'other' ? (
                                  <WordTypeBadge wordType={sg.wordType} size="md" />
                                ) : (
                                  <span className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-0.5 font-sans text-[11px] font-semibold text-ink-muted">
                                    Diğer
                                  </span>
                                )}
                                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                  {sg.words.length} kelime
                                </span>
                                {wtMeta && (
                                  <span className="hidden font-sans text-[11px] text-ink-muted sm:inline">
                                    · {wtMeta.description}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleShuffleSection(sg.key, sg.words)}
                                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-sans text-[11px] font-semibold text-ink-muted transition-colors hover:border-ink/35 hover:text-ink"
                                >
                                  <Shuffle className="h-2.5 w-2.5" />
                                  Karıştır
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onStartReview(
                                      reviewFilterForChip,
                                      section.level ?? 'all',
                                      sg.wordType === 'other' ? 'all' : sg.wordType,
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald/35 bg-[var(--emerald-soft)] px-2 py-0.5 font-sans text-[11px] font-semibold text-emerald transition-colors hover:border-emerald/65"
                                >
                                  <Play className="h-2.5 w-2.5 fill-current" />
                                  Tekrar Et
                                </button>
                              </div>
                            </div>

                            <CardRail
                              gridClassName="md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5"
                              total={sg.words.length}
                              onNearEnd={() => expandSubgroup(sg.key, sg.words.length)}
                            >
                              {shown.map((word, index) => (
                                <FlashCard3D
                                  key={word.id}
                                  word={word}
                                  onEdit={onEditWord}
                                  onDelete={(id) => void handleDelete(id)}
                                  onToggleNotebook={(w) => void handleToggleNotebook(w)}
                                  onToggleKnown={(w) => void handleToggleKnown(w)}
                                  showFlipHint={
                                    section.key === groupedSections[0]?.key &&
                                    sg.key === section.subgroups[0]?.key &&
                                    index === 0
                                  }
                                />
                              ))}
                            </CardRail>

                            {remaining > 0 && (
                              <div className={`${moreButtonsClass} flex-wrap items-center justify-center gap-2 pt-1`}>
                                <button
                                  type="button"
                                  onClick={() => expandSubgroup(sg.key, sg.words.length, false)}
                                  className="rounded-full border border-border bg-surface px-3.5 py-1.5 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/35"
                                >
                                  {Math.min(SUBGROUP_LOAD_STEP, remaining)} kart daha göster
                                </button>
                                {remaining > SUBGROUP_LOAD_STEP && (
                                  <button
                                    type="button"
                                    onClick={() => expandSubgroup(sg.key, sg.words.length, true)}
                                    className="rounded-full px-3 py-1.5 font-mono text-[11px] font-medium text-ink-muted hover:text-ink"
                                  >
                                    Tümünü göster ({sg.words.length})
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <CardRail
                gridClassName="md:grid-cols-2 md:gap-4 xl:grid-cols-3 xl:gap-5"
                total={filteredWords.length}
                onNearEnd={() =>
                  setFlatLimit((prev) => Math.min(filteredWords.length, prev + FLAT_LOAD_STEP))
                }
              >
                {visibleFlatWords.map((word, index) => (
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
              </CardRail>
              {filteredWords.length > visibleFlatWords.length && (
                <div className={`${moreButtonsClass} flex-wrap items-center justify-center gap-2 pt-2`}>
                  <button
                    type="button"
                    onClick={() =>
                      setFlatLimit((prev) =>
                        Math.min(filteredWords.length, prev + FLAT_LOAD_STEP),
                      )
                    }
                    className="rounded-full border border-border bg-surface px-4 py-2 font-sans text-xs font-semibold text-ink hover:border-ink/35"
                  >
                    {Math.min(FLAT_LOAD_STEP, filteredWords.length - visibleFlatWords.length)} kart
                    daha göster
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlatLimit(filteredWords.length)}
                    className="rounded-full px-3 py-2 font-mono text-[11px] text-ink-muted hover:text-ink"
                  >
                    Tümünü göster ({filteredWords.length})
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      </>
      )}
    </div>
  );
}
