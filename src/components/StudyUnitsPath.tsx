import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Play,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { VocabWord, WordLevel } from '../types/vocab';
import { LEVEL_META, WORD_LEVELS } from '../lib/levels';
import { buildStudyUnits, type StudyUnit } from '../lib/units';
import { FlashCard3D } from './FlashCard3D';

export interface StudyUnitsPathProps {
  words: VocabWord[];
  onEditWord: (word: VocabWord) => void;
  onDeleteWord: (id: string) => void;
  onToggleNotebook: (word: VocabWord) => void;
  onToggleKnown: (word: VocabWord) => void;
  onStartUnitReview: (unit: StudyUnit) => void;
}

type UnitWordFilter = 'all' | 'learning' | 'known';

export function StudyUnitsPath({
  words,
  onEditWord,
  onDeleteWord,
  onToggleNotebook,
  onToggleKnown,
  onStartUnitReview,
}: StudyUnitsPathProps) {
  const summary = useMemo(() => buildStudyUnits(words), [words]);

  const [selectedLevel, setSelectedLevel] = useState<WordLevel>(
    () => summary.currentUnit?.level ?? 'A1',
  );
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(
    () => summary.currentUnit?.id ?? null,
  );
  const [wordFilter, setWordFilter] = useState<UnitWordFilter>('all');

  const levelUnits = summary.unitsByLevel[selectedLevel] ?? [];

  const activeUnit = useMemo(() => {
    if (selectedUnitId) {
      const found = summary.allUnits.find((u) => u.id === selectedUnitId);
      if (found && found.level === selectedLevel) return found;
    }
    return (
      levelUnits.find((u) => u.state === 'current') ??
      levelUnits[0] ??
      summary.currentUnit
    );
  }, [selectedUnitId, selectedLevel, levelUnits, summary.allUnits, summary.currentUnit]);

  const visibleUnitWords = useMemo(() => {
    if (!activeUnit) return [];
    if (wordFilter === 'learning') {
      return activeUnit.words.filter((w) => w.status !== 'known');
    }
    if (wordFilter === 'known') {
      return activeUnit.words.filter((w) => w.status === 'known');
    }
    return activeUnit.words;
  }, [activeUnit, wordFilter]);

  const handleSelectLevel = (level: WordLevel) => {
    setSelectedLevel(level);
    const units = summary.unitsByLevel[level];
    const target = units.find((u) => !u.completed) ?? units[0] ?? null;
    setSelectedUnitId(target?.id ?? null);
    setWordFilter('all');
  };

  if (summary.allUnits.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Duolingo-style Score & Active Unit Banner */}
      <section className="paper-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-terracotta">
              Ünite Yolu · Duolingo Tarzı
            </p>
            <h2 className="font-serif text-xl font-semibold text-ink sm:text-2xl">
              {summary.completedUnitsCount === summary.totalUnitsCount
                ? 'Tüm üniteler tamamlandı!'
                : `Adım adım ilerle: Her grup ${activeUnit?.totalCount ?? 15} kelime`}
            </h2>
            <p className="text-xs text-ink-muted">
              Bir gruptaki tüm kelimeleri öğrendiğinde ünite yeşile döner ve <strong className="font-semibold text-ink">+50 XP</strong> bonus skor kazanırsın.
            </p>
          </div>

          {summary.currentUnit && (
            <button
              type="button"
              onClick={() => onStartUnitReview(summary.currentUnit!)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3 text-xs font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:scale-[0.98] sm:text-sm"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Aktif Üniteyi Çalış ({summary.currentUnit.code})</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-border/70 pt-3">
          <div className="rounded-xl border border-amber/35 bg-[var(--amber-soft)] px-2.5 py-2 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-amber">
              <Zap className="h-3.5 w-3.5" />
              <span className="font-mono text-base font-bold tabular-nums">
                {summary.totalXp}
              </span>
            </div>
            <span className="block text-[10px] font-medium text-ink-muted">
              Toplam XP
            </span>
          </div>

          <div className="rounded-xl border border-emerald/35 bg-[var(--emerald-soft)] px-2.5 py-2 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-emerald">
              <Trophy className="h-3.5 w-3.5" />
              <span className="font-mono text-base font-bold tabular-nums">
                {summary.completedUnitsCount}/{summary.totalUnitsCount}
              </span>
            </div>
            <span className="block text-[10px] font-medium text-ink-muted">
              Yeşil Ünite
            </span>
          </div>

          <div className="rounded-xl border border-border bg-bg/70 px-2.5 py-2 text-center">
            <div className="inline-flex items-center justify-center gap-1 text-ink">
              <Sparkles className="h-3.5 w-3.5 text-terracotta" />
              <span className="font-mono text-base font-bold tabular-nums">
                {summary.currentUnit?.code ?? '—'}
              </span>
            </div>
            <span className="block text-[10px] font-medium text-ink-muted">
              {summary.currentUnit
                ? `${summary.currentUnit.knownCount}/${summary.currentUnit.totalCount} kelime`
                : 'Tamam'}
            </span>
          </div>
        </div>
      </section>

      {/* Level Selector Pills */}
      <div className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {WORD_LEVELS.map((level) => {
          const units = summary.unitsByLevel[level];
          if (units.length === 0) return null;
          const completedInLevel = units.filter((u) => u.completed).length;
          const allDone = completedInLevel === units.length;
          const active = selectedLevel === level;
          const meta = LEVEL_META[level];
          return (
            <button
              key={level}
              type="button"
              onClick={() => handleSelectLevel(level)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-xs font-semibold transition-all active:scale-95 ${
                active
                  ? 'border-ink bg-ink text-surface shadow-sm'
                  : allDone
                    ? 'border-emerald/55 bg-[var(--emerald-soft)] text-emerald'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/35 hover:text-ink'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  active ? 'bg-surface' : allDone ? 'bg-emerald' : meta.dotClass
                }`}
              />
              <span>{level}</span>
              <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                {completedInLevel}/{units.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Unit Path Node Grid */}
      <section className="paper-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold text-ink">
              {selectedLevel} · {LEVEL_META[selectedLevel].title} Üniteleri
            </h3>
            <p className="text-xs text-ink-muted">
              Çalışmak istediğin küçük gruba dokun — kartlar hemen aşağıda açılır.
            </p>
          </div>
          <span className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
            {levelUnits.length} grup
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {levelUnits.map((unit) => {
            const isSelected = activeUnit?.id === unit.id;
            const cls = unit.completed
              ? isSelected
                ? 'border-2 border-emerald bg-[var(--emerald-soft)] text-emerald shadow-sm ring-2 ring-emerald/25'
                : 'border border-emerald/75 bg-[var(--emerald-soft)] text-emerald hover:border-emerald'
              : isSelected
                ? 'border-2 border-ink bg-surface-elevated text-ink shadow-sm'
                : unit.state === 'current'
                  ? 'border border-terracotta/65 bg-[var(--terracotta-soft)]/55 text-ink hover:border-terracotta'
                  : 'border border-border bg-bg/70 text-ink hover:border-ink/35';

            return (
              <button
                key={unit.id}
                type="button"
                onClick={() => {
                  setSelectedUnitId(unit.id);
                  setWordFilter('all');
                }}
                className={`flex min-w-0 flex-col justify-between gap-1.5 rounded-2xl p-2.5 text-left transition-all active:scale-[0.97] cursor-pointer ${cls}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold tracking-tight">
                    {unit.code}
                  </span>
                  {unit.completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald" />
                  ) : unit.state === 'current' ? (
                    <span className="rounded-full bg-terracotta px-1.5 py-0.5 font-sans text-[9px] font-bold leading-none text-[#FFFDF8]">
                      Aktif
                    </span>
                  ) : null}
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface/80">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      unit.completed
                        ? 'bg-emerald'
                        : unit.state === 'current'
                          ? 'bg-terracotta'
                          : 'bg-ink/40'
                    }`}
                    style={{ width: `${unit.percent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-1 font-mono text-[10px] leading-none tabular-nums">
                  <span className={unit.completed ? 'text-emerald font-semibold' : 'text-ink-muted'}>
                    {unit.knownCount}/{unit.totalCount}
                  </span>
                  <span className={unit.completed ? 'text-emerald font-semibold' : 'text-amber'}>
                    +{unit.xpEarned}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Unit Cards */}
      {activeUnit && (
        <section className="space-y-3.5">
          <div
            className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
              activeUnit.completed
                ? 'border-emerald/60 bg-[var(--emerald-soft)]/55'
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
                  ) : activeUnit.state === 'current' ? (
                    <span className="rounded-full border border-terracotta/40 bg-[var(--terracotta-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-terracotta">
                      Aktif Ünite
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  <strong className="font-mono text-ink">{activeUnit.knownCount}/{activeUnit.totalCount}</strong> kelime öğrenildi (%{activeUnit.percent}) · Skor:{' '}
                  <strong className="font-mono text-amber">+{activeUnit.xpEarned} / {activeUnit.xpMax} XP</strong>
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

            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  activeUnit.completed ? 'bg-emerald' : 'bg-terracotta'
                }`}
                style={{ width: `${activeUnit.percent}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'Tümü', count: activeUnit.totalCount },
                  { id: 'learning', label: 'Öğrenilecek', count: activeUnit.remainingCount },
                  { id: 'known', label: 'Öğrenilen', count: activeUnit.knownCount },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setWordFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                    wordFilter === chip.id
                      ? 'border-ink bg-ink text-surface'
                      : 'border-border bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{chip.count}</span>
                </button>
              ))}
            </div>
          </div>

          {visibleUnitWords.length === 0 ? (
            <div className="paper-card rounded-2xl p-6 text-center text-xs text-ink-muted">
              Bu filtrede gösterilecek kelime yok.
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-3.5 md:grid-cols-2 md:gap-4">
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
            </div>
          )}
        </section>
      )}
    </div>
  );
}
