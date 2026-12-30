import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Layers,
  Play,
  Trophy,
  Zap,
} from 'lucide-react';
import type { VocabWord, WordLevel } from '../types/vocab';
import { LEVEL_META, WORD_LEVELS } from '../lib/levels';
import { buildStudyUnits, unitTone, type StudyUnit, type UnitTone } from '../lib/units';
import { isToLearn } from '../lib/wordState';
import { playHintClick } from '../lib/audio';
import { preloadSpeech } from '../lib/tts';
import { useVocab } from '../context/VocabContext';
import { CardLayoutButton } from './CardLayoutButton';
import { CardRail } from './CardRail';
import { OfflinePicturesButton } from './OfflinePicturesButton';
import { FlashCard3D } from './FlashCard3D';
import { useBackHandler, useRememberedState } from '../lib/backButton';

export interface StudyUnitsPathProps {
  words: VocabWord[];
  onEditWord: (word: VocabWord) => void;
  onDeleteWord: (id: string) => void;
  onToggleNotebook: (word: VocabWord) => void;
  onToggleKnown: (word: VocabWord) => void;
  onStartUnitReview: (unit: StudyUnit) => void;
}

type UnitWordFilter = 'all' | 'unsorted' | 'tolearn' | 'known';

const TONE_LABEL: Record<UnitTone, string> = {
  done: 'Tamamlandı',
  started: 'Öğreniliyor',
  untouched: 'Başlanmadı',
};

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Subtle horizontal offsets for mobile zig-zag Duolingo stepping path
const MOBILE_STEP_OFFSETS = [
  'translate-x-0',
  'translate-x-6',
  'translate-x-0',
  '-translate-x-6',
] as const;

export function StudyUnitsPath({
  words,
  onEditWord,
  onDeleteWord,
  onToggleNotebook,
  onToggleKnown,
  onStartUnitReview,
}: StudyUnitsPathProps) {
  const summary = useMemo(() => buildStudyUnits(words), [words]);
  const { settings } = useVocab();
  const detailRef = useRef<HTMLElement | null>(null);

  const [selectedLevel, setSelectedLevel] = useRememberedState<WordLevel>(
    'unit-level',
    () => summary.currentUnit?.level ?? 'A1',
  );
  const [selectedUnitId, setSelectedUnitId] = useRememberedState<string | null>(
    'unit-id',
    () => summary.currentUnit?.id ?? null,
  );
  const [wordFilter, setWordFilter] = useState<UnitWordFilter>('all');
  /** Set while going through the skipped words: marking one then leads to the next skipped one. */
  const visitingSkippedRef = useRef(false);
  const nextStepRef = useRef<HTMLDivElement | null>(null);
  const [pathOpen, setPathOpen] = useState(false);
  useBackHandler(pathOpen, () => setPathOpen(false));

  const resolvedLevel = useMemo<WordLevel>(() => {
    if ((summary.unitsByLevel[selectedLevel] ?? []).length > 0) {
      return selectedLevel;
    }
    return (
      WORD_LEVELS.find((lvl) => (summary.unitsByLevel[lvl] ?? []).length > 0) ??
      'A1'
    );
  }, [selectedLevel, summary.unitsByLevel]);

  const levelUnits = summary.unitsByLevel[resolvedLevel] ?? [];

  const activeUnit = useMemo(() => {
    if (selectedUnitId) {
      const found = summary.allUnits.find((u) => u.id === selectedUnitId);
      if (found && found.level === resolvedLevel) return found;
    }
    return (
      levelUnits.find((u) => u.state === 'current') ??
      levelUnits[0] ??
      summary.currentUnit
    );
  }, [selectedUnitId, resolvedLevel, levelUnits, summary.allUnits, summary.currentUnit]);

  const visibleUnitWords = useMemo(() => {
    if (!activeUnit) return [];
    if (wordFilter === 'unsorted') {
      return activeUnit.words.filter((w) => w.status !== 'known' && !isToLearn(w));
    }
    if (wordFilter === 'tolearn') {
      return activeUnit.words.filter(isToLearn);
    }
    if (wordFilter === 'known') {
      return activeUnit.words.filter((w) => w.status === 'known');
    }
    return activeUnit.words;
  }, [activeUnit, wordFilter]);

  const unitTexts = activeUnit?.words.map((word) => word.english).join('|') ?? '';
  useEffect(() => {
    preloadSpeech(unitTexts.split('|'), settings.ttsAccent);
  }, [unitTexts, settings.ttsAccent]);

  const nextUnit = activeUnit
    ? (summary.allUnits[summary.allUnits.findIndex((u) => u.id === activeUnit.id) + 1] ?? null)
    : null;

  const handleNextUnit = () => {
    if (!nextUnit) return;
    setSelectedLevel(nextUnit.level);
    setSelectedUnitId(nextUnit.id);
    setWordFilter('all');
    window.setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const skippedWords = useMemo(
    () => activeUnit?.words.filter((w) => w.status !== 'known' && !isToLearn(w)) ?? [],
    [activeUnit],
  );

  useEffect(() => {
    visitingSkippedRef.current = false;
  }, [activeUnit?.id, wordFilter]);

  const showWordCard = useCallback((wordId: string) => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      detailRef.current
        ?.querySelector(`[data-word-id="${CSS.escape(wordId)}"]`)
        ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center', inline: 'center' });
    }, 60);
  }, []);

  const handleVisitSkipped = () => {
    const target = skippedWords[0];
    if (!target) return;
    if (wordFilter === 'tolearn' || wordFilter === 'known') setWordFilter('all');
    // After the filter change above, whose effect clears the mark
    window.setTimeout(() => {
      visitingSkippedRef.current = true;
    }, 60);
    showWordCard(target.id);
  };

  const handleAdvance = useCallback(
    (wordId: string) => {
      if (!visitingSkippedRef.current) return false;
      const unitWords = activeUnit?.words ?? [];
      const position = unitWords.findIndex((w) => w.id === wordId);
      const others = skippedWords.filter((w) => w.id !== wordId);
      const next = others.find((w) => unitWords.indexOf(w) > position) ?? others[0];
      if (next) {
        showWordCard(next.id);
      } else {
        visitingSkippedRef.current = false;
        // The button for the next lesson is active now
        window.setTimeout(
          () => nextStepRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
          60,
        );
      }
      return true;
    },
    [activeUnit, skippedWords, showWordCard],
  );

  const handleSelectLevel = (level: WordLevel) => {
    setSelectedLevel(level);
    const units = summary.unitsByLevel[level];
    const target = units.find((u) => !u.completed) ?? units[0] ?? null;
    setSelectedUnitId(target?.id ?? null);
    setWordFilter('all');
  };

  const handleSelectUnit = (unit: StudyUnit) => {
    setSelectedUnitId(unit.id);
    setWordFilter('all');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setPathOpen(false);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      window.setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  if (summary.allUnits.length === 0) {
    return (
      <section className="paper-card rounded-2xl p-6 text-center space-y-2">
        <p className="font-serif text-lg font-medium text-ink">
          Ünite yolu için henüz kelime bulunamadı
        </p>
        <p className="text-xs text-ink-muted">
          Yeni kelime ekleyerek veya &ldquo;Tüm Kelimeler&rdquo; sekmesinden başlangıç destesini yükleyerek üniteleri oluşturabilirsin.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {/* Chic Hero Banner: XP + Active Unit */}
      <section className="paper-card relative overflow-hidden rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-terracotta/30 bg-[var(--terracotta-soft)] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-terracotta">
              <Flame className="h-3 w-3" />
              <span>Ünite Yolculuğu</span>
            </div>
            <h2 className="font-serif text-xl font-semibold tracking-tight text-ink sm:text-2xl">
              {summary.completedUnitsCount === summary.totalUnitsCount
                ? 'Tüm üniteleri tamamladın!'
                : `${resolvedLevel} · ${LEVEL_META[resolvedLevel].title}`}
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Bildiklerine Biliyorum, bilmediklerine Öğren de. Hepsini öğrendiğin ünite <strong className="font-semibold text-emerald">yeşil</strong>, sürenler <strong className="font-semibold text-amber">turuncu</strong>, başlanmayanlar gri görünür.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <div className="flex items-center gap-2 rounded-2xl border border-amber/35 bg-[var(--amber-soft)] px-3 py-2">
              <Zap className="h-4 w-4 text-amber" />
              <div>
                <span className="block font-mono text-sm font-bold leading-none tabular-nums text-ink">
                  {summary.totalXp} XP
                </span>
                <span className="font-sans text-[11px] text-ink-muted">Skor</span>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] px-3 py-2">
              <Trophy className="h-4 w-4 text-emerald" />
              <div>
                <span className="block font-mono text-sm font-bold leading-none tabular-nums text-ink">
                  {summary.completedUnitsCount}/{summary.totalUnitsCount}
                </span>
                <span className="font-sans text-[11px] text-ink-muted">Yeşil Ünite</span>
              </div>
            </div>

            {summary.currentUnit && (
              <button
                type="button"
                onClick={() => onStartUnitReview(summary.currentUnit!)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-b-[3px] border-[#8F2E1D] bg-terracotta px-4 py-2.5 text-xs font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:translate-y-0.5 active:border-b-0 sm:flex-initial sm:text-sm"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{summary.currentUnit.code} Başlat</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main CEFR Level Selector Pills (always visible & selectable: A1..C2) */}
      <div className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {WORD_LEVELS.map((level) => {
          const units = summary.unitsByLevel[level];
          const completedInLevel = units.filter((u) => u.completed).length;
          const tone = unitTone(
            units.reduce((sum, u) => sum + u.knownCount, 0),
            units.reduce((sum, u) => sum + u.toLearnCount, 0),
            units.reduce((sum, u) => sum + u.totalCount, 0),
          );
          const active = resolvedLevel === level;
          const meta = LEVEL_META[level];
          return (
            <button
              key={level}
              type="button"
              disabled={units.length === 0}
              onClick={() => handleSelectLevel(level)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-xs font-semibold transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                active
                  ? 'border-ink bg-ink text-surface shadow-sm'
                  : tone === 'done'
                    ? 'border-emerald/55 bg-[var(--emerald-soft)] text-emerald'
                    : tone === 'started'
                      ? 'border-amber/55 bg-[var(--amber-soft)] text-amber'
                      : 'border-border bg-surface text-ink-muted hover:border-ink/35 hover:text-ink'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  active
                    ? 'bg-surface'
                    : tone === 'done'
                      ? 'bg-emerald'
                      : tone === 'started'
                        ? 'bg-amber'
                        : 'bg-ink/25'
                }`}
              />
              <span>{level}</span>
              <span className="hidden sm:inline font-sans text-[11px] font-medium opacity-85">
                {meta.title}
              </span>
              <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
                {completedInLevel}/{units.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Collapsible Ünite Yolu + Selected Unit Cards */}
      <div className="space-y-4">
        {/* Collapsible Path Card */}
        <section className="paper-card rounded-3xl p-3.5 sm:p-4">
          <button
            type="button"
            aria-expanded={pathOpen}
            onClick={() => setPathOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] text-terracotta">
                <Layers className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-serif text-base font-semibold text-ink sm:text-lg">
                    {resolvedLevel} Ünite Yolu
                  </h3>
                  {activeUnit && (
                    <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                      {activeUnit.code} ({activeUnit.knownCount}/{activeUnit.totalCount})
                    </span>
                  )}
                </div>
                <p className="truncate text-[11px] text-ink-muted">
                  {pathOpen
                    ? `${levelUnits.length} ünite · Kapatmak için dokun`
                    : `${levelUnits.length} ünite · Başka bir ünite seçmek için aç`}
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-semibold text-ink-muted">
              <span>{pathOpen ? 'Gizle' : 'Üniteler'}</span>
              {pathOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {/* Collapsible Winding Path Body */}
          {pathOpen && (
          <div className="mt-4 border-t border-border/70 pt-4">
          <div className="relative space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0 lg:grid-cols-3">
            {levelUnits.map((unit, idx) => {
              const isSelected = activeUnit?.id === unit.id;
              const dashOffset =
                RING_CIRCUMFERENCE *
                (1 - Math.min(1, (unit.knownCount + unit.toLearnCount) / Math.max(1, unit.totalCount)));
              const zigZag = MOBILE_STEP_OFFSETS[idx % MOBILE_STEP_OFFSETS.length];

              const cardStyle = unit.completed
                ? isSelected
                  ? 'border-emerald border-b-[4px] bg-[var(--emerald-soft)] ring-2 ring-emerald/30'
                  : 'border-emerald/75 border-b-[3px] bg-[var(--emerald-soft)]/80 hover:border-emerald'
                : unit.tone === 'started'
                  ? isSelected
                    ? 'border-amber border-b-[4px] bg-[var(--amber-soft)] ring-2 ring-amber/30'
                    : 'border-amber/70 border-b-[3px] bg-[var(--amber-soft)]/80 hover:border-amber'
                  : isSelected
                    ? 'border-ink border-b-[4px] bg-surface-elevated shadow-sm'
                    : 'border-border border-b-[3px] bg-bg/75 hover:border-ink/35';

              return (
                <div
                  key={unit.id}
                  className={`flex justify-center sm:block ${zigZag} sm:translate-x-0 transition-transform`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectUnit(unit)}
                    className={`group flex w-full max-w-[270px] sm:max-w-none items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-all active:translate-y-0.5 cursor-pointer ${cardStyle}`}
                  >
                    {/* Tactile Circular Progress Ring Node */}
                    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                      <svg
                        className="h-14 w-14 -rotate-90"
                        viewBox="0 0 60 60"
                        aria-hidden="true"
                      >
                        <circle
                          cx="30"
                          cy="30"
                          r={RING_RADIUS}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          className="text-border/75"
                        />
                        <circle
                          cx="30"
                          cy="30"
                          r={RING_RADIUS}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray={RING_CIRCUMFERENCE}
                          strokeDashoffset={dashOffset}
                          className={
                            unit.completed
                              ? 'text-emerald'
                              : unit.tone === 'started'
                                ? 'text-amber'
                                : 'text-ink/30'
                          }
                        />
                      </svg>

                      <div
                        className={`absolute inset-1.5 flex items-center justify-center rounded-full shadow-inner ${
                          unit.completed
                            ? 'bg-emerald text-surface'
                            : unit.tone === 'started'
                              ? 'bg-amber text-surface'
                              : 'bg-ink/15 text-ink'
                        }`}
                      >
                        {unit.completed ? (
                          <CheckCircle2 className="h-5 w-5" />
                        ) : (
                          <span className="font-mono text-[11px] font-bold">
                            {unit.indexInLevel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Unit Meta */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-sm font-bold text-ink">
                          {unit.code}
                        </span>
                        {unit.completed ? (
                          <span className="rounded-full bg-emerald/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald">
                            +{unit.xpEarned} XP
                          </span>
                        ) : unit.state === 'current' ? (
                          <span className="rounded-full bg-terracotta px-1.5 py-0.5 font-sans text-[11px] font-bold text-[#FFFDF8]">
                            Sıradaki
                          </span>
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 text-ink-muted opacity-60 group-hover:translate-x-0.5 transition-transform" />
                        )}
                      </div>

                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
                        {unit.knownCount}/{unit.totalCount} öğrenildi
                        {unit.toLearnCount > 0 && ` · ${unit.toLearnCount} öğrenilecek`}
                      </p>

                      {!unit.completed && unit.xpEarned > 0 && (
                        <p className="mt-0.5 font-mono text-[11px] font-semibold text-amber">
                          +{unit.xpEarned} XP
                        </p>
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
          </div>
          )}
        </section>

        {/* Selected Unit Cards Column */}
        {activeUnit && (
          <section ref={detailRef} className="space-y-3.5">
            <div
              className={`rounded-3xl border p-4 sm:p-5 space-y-3 ${
                activeUnit.completed
                  ? 'border-emerald/60 bg-[var(--emerald-soft)]/55'
                  : activeUnit.tone === 'started'
                    ? 'border-amber/60 bg-[var(--amber-soft)]/55'
                    : 'paper-card'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-xl font-semibold text-ink">
                      {activeUnit.code} Grubu
                    </h3>
                    {activeUnit.completed ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald px-2.5 py-0.5 text-[11px] font-semibold text-surface">
                        <CheckCircle2 className="h-3 w-3" />
                        Tamamlandı
                      </span>
                    ) : (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          activeUnit.tone === 'started'
                            ? 'border-amber/50 bg-[var(--amber-soft)] text-amber'
                            : 'border-border bg-surface-elevated text-ink-muted'
                        }`}
                      >
                        {TONE_LABEL[activeUnit.tone]}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    <strong className="font-mono text-ink">
                      {activeUnit.knownCount}/{activeUnit.totalCount}
                    </strong>{' '}
                    kelime öğrenildi (%{activeUnit.percent}) · Skor:{' '}
                    <strong className="font-mono text-amber">
                      +{activeUnit.xpEarned} / {activeUnit.xpMax} XP
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onStartUnitReview(activeUnit)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition-all active:scale-95 ${
                    activeUnit.completed
                      ? 'bg-emerald text-surface'
                      : 'bg-ink text-surface'
                  }`}
                >
                  <Play className="h-3 w-3 fill-current" />
                  Bu Grubu Tekrar Et ({activeUnit.code})
                </button>
              </div>

              <div className="flex h-2 w-full overflow-hidden rounded-full bg-ink/10">
                <div
                  className="h-full bg-emerald transition-all duration-300"
                  style={{ width: `${activeUnit.percent}%` }}
                />
                <div
                  className="h-full bg-amber transition-all duration-300"
                  style={{ width: `${(activeUnit.toLearnCount / activeUnit.totalCount) * 100}%` }}
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Tümü', count: activeUnit.totalCount },
                    {
                      id: 'unsorted',
                      label: 'Seçilmedi',
                      count: activeUnit.remainingCount - activeUnit.toLearnCount,
                    },
                    { id: 'tolearn', label: 'Öğrenilecek', count: activeUnit.toLearnCount },
                    { id: 'known', label: 'Öğrenilen', count: activeUnit.knownCount },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      playHintClick(settings.soundEffects);
                      setWordFilter(chip.id);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                      wordFilter === chip.id
                        ? 'border-ink bg-ink text-surface'
                        : 'border-border bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="font-mono text-[11px] opacity-80">{chip.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <OfflinePicturesButton words={activeUnit.words} />
              <div className="ml-auto">
                <CardLayoutButton />
              </div>
            </div>

            {visibleUnitWords.length === 0 ? (
              <div className="paper-card rounded-2xl p-6 text-center text-xs text-ink-muted">
                Bu filtrede gösterilecek kelime yok.
              </div>
            ) : (
              <CardRail
                key={`${activeUnit.id}-${wordFilter}`}
                gridClassName="md:grid-cols-2 md:gap-4"
                onAdvance={handleAdvance}
              >
                {visibleUnitWords.map((word, index) => (
                  <FlashCard3D
                    key={word.id}
                    word={word}
                    onEdit={onEditWord}
                    onDelete={onDeleteWord}
                    onToggleNotebook={onToggleNotebook}
                    onToggleKnown={onToggleKnown}
                    showFlipHint={index === 0}
                  />
                ))}
              </CardRail>
            )}

            <div ref={nextStepRef} className="scroll-mb-28">
            {activeUnit.sorted ? (
              nextUnit ? (
                <button
                  type="button"
                  onClick={handleNextUnit}
                  className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald px-5 text-base font-semibold text-surface shadow-sm transition-all hover:brightness-105 active:scale-[0.99]"
                >
                  Sonraki Derse Geç ({nextUnit.code})
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </button>
              ) : (
                <p className="rounded-2xl border border-emerald/40 bg-[var(--emerald-soft)] px-4 py-4 text-center text-sm font-semibold text-emerald">
                  Son dersi de tamamladın!
                </p>
              )
            ) : (
              <button
                type="button"
                onClick={handleVisitSkipped}
                className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl border border-dashed border-amber/60 bg-[var(--amber-soft)] px-5 py-2.5 text-center text-ink transition-all hover:border-amber active:scale-[0.99]"
              >
                <span className="min-w-0">
                  <span className="block text-base font-semibold">
                    {nextUnit ? `Sonraki Derse Geç (${nextUnit.code})` : 'Dersi Bitir'}
                  </span>
                  <span className="block truncate text-xs text-ink-muted">
                    Önce {skippedWords.length} kelime kaldı:{' '}
                    <strong className="font-semibold text-ink">{skippedWords[0]?.english}</strong>
                  </span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 text-amber" aria-hidden="true" />
              </button>
            )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
