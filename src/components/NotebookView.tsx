import { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookOpen,
  Folder,
  FolderPlus,
  Play,
  Plus,
  Search,
  Shuffle,
  X,
} from 'lucide-react';
import type { VocabWord, WordLevel } from '../types/vocab';
import { shuffleArray } from '../lib/sessionEngine';
import { LEVEL_META, WORD_LEVELS, WORD_TYPE_META } from '../lib/levels';
import { playHintClick } from '../lib/audio';
import { isNeedsRefresh } from '../lib/decay';
import { parseTimestamp } from '../lib/sync';
import { useVocab } from '../context/VocabContext';
import { CardLayoutButton } from './CardLayoutButton';
import { CardRail } from './CardRail';
import { FlashCard3D } from './FlashCard3D';
import { ListSwitcher, type WordListId } from './ListSwitcher';

type NotebookChipFilter = 'all' | 'learning' | 'known' | 'decay';
type LevelFilter = 'all' | WordLevel;

export interface NotebookViewProps {
  onAddClick: () => void;
  onEditWord: (word: VocabWord) => void;
  onStudy: (words: readonly VocabWord[], label: string) => void;
  onBrowseAll: () => void;
  onOpenList: (list: WordListId) => void;
  onToast: (msg: string) => void;
}

export function NotebookView({
  onAddClick,
  onEditWord,
  onStudy,
  onBrowseAll,
  onOpenList,
  onToast,
}: NotebookViewProps) {
  const { words, settings, deleteWord, toggleNotebook, toggleWordKnown, updateSettings } = useVocab();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<NotebookChipFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [orderMap, setOrderMap] = useState<Map<string, number> | null>(null);

  const customFolders = settings.customFolders ?? [];

  const notebookWords = useMemo(() => {
    return words
      .filter((w) => Boolean(w.inNotebook))
      .sort(
        (a, b) =>
          parseTimestamp(b.notebookAddedAt ?? b.createdAt) -
          parseTimestamp(a.notebookAddedAt ?? a.createdAt),
      );
  }, [words]);

  const counts = useMemo(() => {
    let known = 0;
    let learning = 0;
    let decay = 0;

    for (const word of notebookWords) {
      if (word.status === 'known') {
        known += 1;
        if (isNeedsRefresh(word, settings.decayHalfLifeDays)) {
          decay += 1;
        }
      } else {
        learning += 1;
      }
    }

    return { total: notebookWords.length, known, learning, decay };
  }, [notebookWords, settings.decayHalfLifeDays]);

  const presentLevels = useMemo(() => {
    const levelMap = new Map<WordLevel, number>();
    for (const word of notebookWords) {
      if (word.level) {
        levelMap.set(word.level, (levelMap.get(word.level) ?? 0) + 1);
      }
    }
    return WORD_LEVELS.filter((lvl) => (levelMap.get(lvl) ?? 0) > 0).map(
      (lvl) => ({ level: lvl, count: levelMap.get(lvl) ?? 0 }),
    );
  }, [notebookWords]);

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');

    const base = notebookWords.filter((word) => {
      if (activeFilter === 'learning' && word.status === 'known') {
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
      if (levelFilter !== 'all' && word.level !== levelFilter) {
        return false;
      }
      if (folderFilter !== 'all' && !word.tags.includes(folderFilter)) {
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

    if (!orderMap) return base;

    return [...base].sort((a, b) => {
      const rankA = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rankB = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return rankA - rankB;
    });
  }, [
    notebookWords,
    activeFilter,
    levelFilter,
    folderFilter,
    searchQuery,
    settings.decayHalfLifeDays,
    orderMap,
  ]);

  const handleShuffle = () => {
    const shuffled = shuffleArray(notebookWords);
    const map = new Map<string, number>();
    shuffled.forEach((word, idx) => {
      map.set(word.id, idx);
    });
    setOrderMap(map);
    onToast('Kelime Defterim sırası karıştırıldı');
  };

  const handleToggleNotebook = async (word: VocabWord) => {
    const updated = await toggleNotebook(word.id);
    if (!updated) return;
    if (updated.inNotebook) {
      onToast(`“${word.english}” Kelime Defterine eklendi`);
    } else {
      onToast(`“${word.english}” Kelime Defterinden çıkarıldı (Tüm Kelimeler'de duruyor)`);
    }
  };

  const handleToggleKnown = async (word: VocabWord) => {
    const updated = await toggleWordKnown(word.id);
    if (!updated) return;
    if (updated.status === 'known') {
      onToast(`“${word.english}” Öğrendiklerime de eklendi, defterinde kalıyor`);
    } else {
      onToast(`“${word.english}” Öğrendiklerimden çıkarıldı`);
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
    setFolderFilter('all');
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    if (customFolders.some((f) => f.toLocaleLowerCase('tr-TR') === trimmed.toLocaleLowerCase('tr-TR'))) {
      onToast(`“${trimmed}” klasörü zaten mevcut`);
      setNewFolderName('');
      setNewFolderOpen(false);
      return;
    }
    await updateSettings({ customFolders: [...customFolders, trimmed].slice(0, 30) });
    setNewFolderName('');
    setNewFolderOpen(false);
    setFolderFilter(trimmed);
    onToast(`“${trimmed}” klasörü oluşturuldu`);
  };

  const handleDeleteFolder = async (folderName: string) => {
    await updateSettings({
      customFolders: customFolders.filter((f) => f !== folderName),
    });
    if (folderFilter === folderName) setFolderFilter('all');
    onToast(`“${folderName}” klasörü kaldırıldı`);
  };

  const filterChips: Array<{
    key: NotebookChipFilter;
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
    { key: 'known', label: 'Öğrenilenler', count: counts.known, tone: 'emerald' },
  ];

  const getChipClasses = (chipKey: NotebookChipFilter, tone: string) => {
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

  return (
    <div className="space-y-4 pb-4">
      <ListSwitcher current="notebook" onOpen={onOpenList} />

      {/* Editorial Header Card */}
      <section className="paper-card rounded-2xl px-4 py-4 md:px-6 md:py-5 space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <div>
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-terracotta">
              Kişisel Koleksiyon
            </p>
            <h2 className="font-serif text-xl font-medium text-ink md:text-2xl">
              Kelime Defterim
            </h2>
            <p className="mt-0.5 font-sans text-xs text-ink-muted">
              Eklediğin veya önerilerden seçtiğin kişisel çalışma kelimelerin burada toplanır.
            </p>
          </div>

          <div className="grid grid-cols-4 divide-x divide-border/70 border-t border-border/70 pt-3 md:min-w-[300px] md:border-t-0 md:pt-0">
            <div className="pr-2 text-center">
              <span className="block font-mono text-base font-semibold tabular-nums text-ink">
                {counts.total}
              </span>
              <span className="font-sans text-[11px] text-ink-muted">Defterde</span>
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
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            onClick={onAddClick}
            className="inline-flex items-center gap-1.5 rounded-full bg-terracotta px-4 py-2 font-sans text-xs font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.4]" />
            Yeni Kelime Ekle
          </button>

          <button
            type="button"
            disabled={filteredWords.length === 0}
            onClick={() =>
              onStudy(filteredWords, folderFilter === 'all' ? 'Kelime Defterim' : `Defterim · ${folderFilter}`)
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-4 py-2 font-sans text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-3 w-3 fill-current" />
            {filteredWords.length === notebookWords.length
              ? 'Defterimi Tekrar Et'
              : `Seçili ${filteredWords.length} Kelimeyi Tekrar Et`}
          </button>

          {notebookWords.length > 0 && (
            <button
              type="button"
              onClick={handleShuffle}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 font-sans text-xs font-semibold text-ink transition-all hover:border-ink/35 active:scale-95"
            >
              <Shuffle className="h-3 w-3 text-terracotta" />
              Karıştır
            </button>
          )}
        </div>
      </section>

      {/* Empty State */}
      {notebookWords.length === 0 ? (
        <section className="paper-card mx-auto flex max-w-2xl flex-col items-center gap-4 rounded-3xl px-6 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-terracotta/25 bg-[var(--terracotta-soft)] text-terracotta">
            <BookmarkCheck className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-serif text-2xl font-medium text-ink">
              Kelime Defterin henüz boş
            </h3>
            <p className="mx-auto max-w-md font-sans text-xs leading-relaxed text-ink-muted">
              <strong className="font-semibold text-ink">Yeni Kelime Ekle</strong>{' '}
              penceresine yazdığın kelime uygulamada zaten kayıtlıysa öneri olarak
              çıkar ve tekrar oluşturmadan doğrudan buraya eklenir. Uygulamada
              olmayan yeni kelimeler ise hem <strong className="font-semibold text-ink">Kelime Defterim</strong>&apos;e hem de{' '}
              <strong className="font-semibold text-ink">Tüm Kelimeler</strong>&apos;e
              kaydedilir.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onAddClick}
              className="inline-flex items-center gap-2 rounded-xl bg-terracotta px-5 py-2.5 font-sans text-xs font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              İlk Kelimeni Ekle
            </button>
            <button
              type="button"
              onClick={onBrowseAll}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-elevated px-5 py-2.5 font-sans text-xs font-semibold text-ink transition-colors hover:border-ink/30 active:scale-95"
            >
              <BookOpen className="h-4 w-4" />
              Tüm Kelimelere Göz At
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Custom Folders Bar */}
          <div className="space-y-2">
            <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <span className="inline-flex shrink-0 items-center gap-1 pr-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                <Folder className="h-3 w-3" />
                Klasörler
              </span>
              <button
                type="button"
                onClick={() => setFolderFilter('all')}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  folderFilter === 'all'
                    ? 'border-ink bg-ink text-surface'
                    : 'border-border bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                Tümü
              </button>
              {customFolders.map((folder) => {
                const count = notebookWords.filter((w) => w.tags.includes(folder)).length;
                const active = folderFilter === folder;
                return (
                  <div
                    key={folder}
                    className={`inline-flex shrink-0 items-center rounded-full border text-[11px] font-semibold transition-all ${
                      active
                        ? 'border-terracotta bg-terracotta text-[#FFFDF8]'
                        : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setFolderFilter(active ? 'all' : folder)}
                      className="inline-flex items-center gap-1 px-2.5 py-1"
                    >
                      <span>{folder}</span>
                      <span className="font-mono text-[11px] opacity-80">{count}</span>
                    </button>
                    {active && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteFolder(folder)}
                        aria-label={`${folder} klasörünü kaldır`}
                        className="pr-2 pl-0.5 opacity-80 hover:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              {!newFolderOpen ? (
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border bg-surface-elevated/60 px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:border-ink/35 hover:text-ink"
                >
                  <FolderPlus className="h-3 w-3" />
                  Yeni Klasör
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateFolder();
                  }}
                  className="inline-flex shrink-0 items-center gap-1"
                >
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Klasör adı"
                    autoFocus
                    className="w-28 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-ink focus:border-ink/40 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-surface"
                  >
                    Ekle
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewFolderOpen(false);
                      setNewFolderName('');
                    }}
                    className="rounded-full p-1 text-ink-muted hover:text-ink"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Search & Status Filters */}
          <div className="space-y-3 md:flex md:items-center md:justify-between md:gap-4 md:space-y-0">
            <div className="relative md:flex-1 md:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Defterimde ara..."
                aria-label="Kelime Defterimde ara"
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

          {/* Level Filters (only for levels present in notebook) */}
          {presentLevels.length > 0 && (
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
                <span>Tümü</span>
                <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                  {notebookWords.length}
                </span>
              </button>

              {presentLevels.map(({ level, count }) => {
                const active = levelFilter === level;
                const meta = LEVEL_META[level];
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() =>
                      setLevelFilter((prev) => (prev === level ? 'all' : level))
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
                    <span>{level}</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {filteredWords.length > 0 && <CardLayoutButton />}

          {/* Card Grid */}
          {filteredWords.length === 0 ? (
            <section className="paper-card flex flex-col items-center rounded-2xl px-6 py-10 text-center">
              <Search className="mb-3 h-7 w-7 text-ink-muted/60" />
              <h3 className="font-serif text-lg font-medium text-ink">
                Eşleşen kelime bulunamadı
              </h3>
              <p className="mt-1 max-w-[260px] font-sans text-xs text-ink-muted">
                Arama metnini veya filtreleri temizleyerek Kelime Defterindeki
                tüm kartları görebilirsin.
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
            <CardRail
              key={`${activeFilter}-${levelFilter}-${folderFilter}-${searchQuery}`}
              gridClassName="md:grid-cols-2 md:gap-4"
            >
              {filteredWords.map((word, index) => (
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
          )}
        </>
      )}
    </div>
  );
}
