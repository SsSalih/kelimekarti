import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  BookText,
  Check,
  ChevronDown,
  Droplets,
  GraduationCap,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { GrammarCategory, GrammarReviewFilter } from '../types/grammar';
import type { WordLevel } from '../types/vocab';
import {
  GRAMMAR_CATEGORIES,
  GRAMMAR_CATEGORY_ORDER,
  GRAMMAR_LEVEL_GOALS,
  GRAMMAR_RULES,
  getGrammarRuleById,
} from '../lib/grammarData';
import { useBackHandler } from '../lib/backButton';
import { calculateGrammarDecay, isGrammarNeedsRefresh } from '../lib/grammarEngine';
import { LEVEL_META, WORD_LEVELS } from '../lib/levels';
import { useVocab } from '../context/VocabContext';
import { LevelBadge, VitalityBar } from './TagBadge';
import { GrammarLessonView } from './GrammarLessonView';
import { GrammarReviewSession } from './GrammarReviewSession';
import { StoriesView } from './StoriesView';

export interface GrammarViewProps {
  /** Opens this lesson first. */
  initialRuleId?: string | null;
  onToast: (msg: string) => void;
}

type CategoryFilter = 'all' | GrammarCategory;

export function GrammarView({ initialRuleId = null, onToast }: GrammarViewProps) {
  const { grammarProgress, settings } = useVocab();

  const [mode, setMode] = useState<'lessons' | 'review' | 'stories'>('lessons');
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(initialRuleId);
  useBackHandler(mode !== 'lessons', () => setMode('lessons'));
  // A rule opened from another page goes back to that page
  useBackHandler(selectedRuleId !== null && selectedRuleId !== initialRuleId, () => setSelectedRuleId(null));
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<GrammarReviewFilter>('due');
  // Levels the user opened or closed by hand; the others follow the current lesson
  const [levelToggles, setLevelToggles] = useState<Partial<Record<WordLevel, boolean>>>({});

  const stats = useMemo(() => {
    let mastered = 0;
    let learning = 0;
    let decay = 0;
    for (const rule of GRAMMAR_RULES) {
      const p = grammarProgress[rule.id];
      if (p?.status === 'mastered') {
        mastered += 1;
        if (isGrammarNeedsRefresh(p, settings.decayHalfLifeDays)) {
          decay += 1;
        }
      } else if (p?.status === 'learning') {
        learning += 1;
      }
    }
    return {
      total: GRAMMAR_RULES.length,
      mastered,
      learning,
      decay,
      due: learning + decay,
    };
  }, [grammarProgress, settings.decayHalfLifeDays]);

  const activeRule = selectedRuleId ? getGrammarRuleById(selectedRuleId) ?? null : null;

  const nextRuleId = useMemo(() => {
    if (!activeRule) return null;
    const idx = GRAMMAR_RULES.findIndex((r) => r.id === activeRule.id);
    if (idx === -1 || idx + 1 >= GRAMMAR_RULES.length) return null;
    return GRAMMAR_RULES[idx + 1].id;
  }, [activeRule]);

  // The next lesson on the path: the first rule that is not learned yet
  const currentRule = useMemo(
    () => GRAMMAR_RULES.find((r) => grammarProgress[r.id]?.status !== 'mastered') ?? null,
    [grammarProgress],
  );

  const levelSections = useMemo(
    () =>
      WORD_LEVELS.map((level) => {
        const levelRules = GRAMMAR_RULES.filter((r) => r.level === level);
        return {
          level,
          total: levelRules.length,
          mastered: levelRules.filter((r) => grammarProgress[r.id]?.status === 'mastered').length,
          rules:
            categoryFilter === 'all'
              ? levelRules
              : levelRules.filter((r) => r.category === categoryFilter),
        };
      }).filter((section) => section.rules.length > 0),
    [categoryFilter, grammarProgress],
  );

  // If a lesson is open, render the full 2-step Lesson + Practice flow
  if (activeRule) {
    return (
      <GrammarLessonView
        rule={activeRule}
        progress={grammarProgress[activeRule.id]}
        onBack={() => setSelectedRuleId(null)}
        onNextRule={nextRuleId ? () => setSelectedRuleId(nextRuleId) : undefined}
        onToast={onToast}
      />
    );
  }

  return (
    <div className="space-y-4 pb-4">
      {/* Editorial Stats Strip */}
      <section className="paper-card rounded-2xl px-4 py-3.5 md:flex md:items-center md:justify-between md:gap-6 md:px-6 md:py-4">
        <div className="mb-2.5 md:mb-0">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
            Kural Kural Gramer
          </p>
          <h1 className="font-serif text-lg font-medium text-ink md:text-2xl">
            {stats.decay > 0
              ? `${stats.decay} kuralın mürekkebi soluyor`
              : stats.learning > 0
                ? `${stats.learning} kural pekiştirme bekliyor`
                : stats.mastered === stats.total
                  ? 'Tüm kurallar tamamlandı!'
                  : 'Örneklerle öğren, çözerek pekiştir'}
          </h1>
        </div>

        <div className="grid grid-cols-4 divide-x divide-border/70 border-t border-border/70 pt-2.5 md:min-w-[320px] md:border-t-0 md:pt-0">
          <div className="pr-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-ink">
              {stats.total}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Kural</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-emerald">
              {stats.mastered}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Öğrenilen</span>
          </div>
          <div className="px-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-terracotta">
              {stats.learning}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Çalışılan</span>
          </div>
          <div className="pl-2 text-center">
            <span className="block font-mono text-base font-semibold tabular-nums text-amber">
              {stats.decay}
            </span>
            <span className="font-sans text-[11px] text-ink-muted">Solan</span>
          </div>
        </div>
      </section>

      {/* Mode Switcher: Kurallar | Tekrar | Mini Hikâyeler */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-surface-elevated p-1">
        <button
          type="button"
          onClick={() => setMode('lessons')}
          className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition-all sm:gap-1.5 sm:px-3 sm:text-xs ${
            mode === 'lessons'
              ? 'bg-surface text-ink shadow-sm'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          <GraduationCap className="h-3.5 w-3.5 shrink-0 text-terracotta sm:h-4 sm:w-4" />
          <span className="truncate">Kurallar</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setReviewFilter(stats.due > 0 ? 'due' : 'all');
            setMode('review');
          }}
          className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition-all sm:gap-1.5 sm:px-3 sm:text-xs ${
            mode === 'review'
              ? 'bg-surface text-ink shadow-sm'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0 text-amber sm:h-4 sm:w-4" />
          <span className="truncate">Tekrar</span>
          {stats.due > 0 && (
            <span className="hidden rounded-full border border-amber/35 bg-[var(--amber-soft)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-amber sm:inline">
              {stats.due}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMode('stories')}
          className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[11px] font-semibold transition-all sm:gap-1.5 sm:px-3 sm:text-xs ${
            mode === 'stories'
              ? 'bg-surface text-ink shadow-sm'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          <BookText className="h-3.5 w-3.5 shrink-0 text-emerald sm:h-4 sm:w-4" />
          <span className="truncate">Hikâyeler</span>
        </button>
      </div>

      {/* ================== STORIES MODE ================== */}
      {mode === 'stories' ? (
        <StoriesView onToast={onToast} />
      ) : mode === 'review' ? (
        <GrammarReviewSession
          initialFilter={reviewFilter}
          onExit={() => setMode('lessons')}
          onOpenRule={(ruleId) => {
            setSelectedRuleId(ruleId);
            setMode('lessons');
          }}
          onToast={onToast}
        />
      ) : (
        <>
          {/* Category Filter Chips + Quick Review CTA */}
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0 md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                  categoryFilter === 'all'
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                }`}
              >
                <span>Tümü</span>
                <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none">
                  {GRAMMAR_RULES.length}
                </span>
              </button>

              {GRAMMAR_CATEGORY_ORDER.map((catId) => {
                const meta = GRAMMAR_CATEGORIES[catId];
                const active = categoryFilter === catId;
                const count = GRAMMAR_RULES.filter((r) => r.category === catId).length;
                return (
                  <button
                    key={catId}
                    type="button"
                    onClick={() => setCategoryFilter(catId)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                      active
                        ? 'border-ink bg-ink text-surface shadow-sm'
                        : 'border-border bg-surface text-ink-muted hover:border-ink/30 hover:text-ink'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active ? 'bg-surface' : meta.dotClass
                      }`}
                    />
                    <span>{meta.title}</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setReviewFilter(stats.due > 0 ? 'due' : 'all');
                setMode('review');
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3.5 py-1.5 text-xs font-semibold text-emerald transition-all hover:border-emerald/70 active:scale-95"
            >
              <Play className="h-3 w-3 fill-current" />
              Geriye Dönük Tekrar Başlat
            </button>
          </div>

          {/* Next lesson on the path */}
          {currentRule && categoryFilter === 'all' && (
            <button
              type="button"
              onClick={() => setSelectedRuleId(currentRule.id)}
              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-terracotta/35 bg-[var(--terracotta-soft)] px-4 py-3 text-left transition-colors hover:border-terracotta/60"
            >
              <span className="min-w-0">
                <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-terracotta">
                  Sıradaki ders · {currentRule.level}
                </span>
                <span className="block font-serif text-base font-semibold text-ink">
                  {currentRule.order}. {currentRule.title}
                </span>
                <span className="block text-xs text-ink-muted">{currentRule.subtitle}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-terracotta transition-transform group-hover:translate-x-0.5" />
            </button>
          )}

          {/* Rule cards by level, from the simplest to the most complex */}
          <div className="space-y-4">
            {levelSections.map(({ level, total, mastered, rules }) => {
              const meta = LEVEL_META[level];
              const isOpen =
                categoryFilter !== 'all' ||
                (levelToggles[level] ?? level === (currentRule?.level ?? 'A1'));
              const panelId = `grammar-level-${level}`;

              return (
                <section key={level} className="space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border/70 pb-2">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      disabled={categoryFilter !== 'all'}
                      onClick={() => setLevelToggles((prev) => ({ ...prev, [level]: !isOpen }))}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <LevelBadge level={level} size="sm" />
                        <span className="font-serif text-xl font-medium text-ink">{meta.title}</span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-elevated px-2 py-0.5 font-mono text-[11px] text-ink-muted">
                          {mastered === total && <Check className="h-3 w-3 text-emerald" />}
                          {categoryFilter === 'all'
                            ? `${mastered}/${total} öğrenildi`
                            : `${rules.length} kural`}
                        </span>
                        {categoryFilter === 'all' && (
                          <ChevronDown
                            className={`h-4 w-4 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          />
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {GRAMMAR_LEVEL_GOALS[level]}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewFilter(level);
                        setMode('review');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Bu seviyeyi tekrar et
                    </button>
                  </div>

                  <div
                    id={panelId}
                    hidden={!isOpen}
                    className={isOpen ? 'grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3' : undefined}
                  >
                    {isOpen && rules.map((rule) => {
                      const category = GRAMMAR_CATEGORIES[rule.category];
                      const progress = grammarProgress[rule.id];
                      const decay = calculateGrammarDecay(progress, settings.decayHalfLifeDays);
                      const isMastered = progress?.status === 'mastered';
                      const isLearning = progress?.status === 'learning';
                      const isDecaying = isMastered && decay.state !== 'fresh';

                      let badgeLabel = 'YENİ';
                      let badgeClass = 'border-border bg-surface-elevated text-ink-muted';
                      if (isMastered && decay.state === 'decayed') {
                        badgeLabel = 'SİLİK';
                        badgeClass = 'border-amber/60 border-dashed bg-[var(--amber-soft)] text-amber';
                      } else if (isMastered && decay.state === 'fading') {
                        badgeLabel = 'SOLUYOR';
                        badgeClass = 'border-amber/65 bg-[var(--amber-soft)] text-amber';
                      } else if (isMastered) {
                        badgeLabel = 'ÖĞRENİLDİ';
                        badgeClass = 'border-emerald/70 bg-[var(--emerald-soft)] text-emerald';
                      } else if (isLearning) {
                        badgeLabel = 'ÖĞRENİLİYOR';
                        badgeClass = 'border-terracotta/70 bg-[var(--terracotta-soft)] text-terracotta';
                      }

                      return (
                        <button
                          key={rule.id}
                          type="button"
                          onClick={() => setSelectedRuleId(rule.id)}
                          className="paper-card group flex flex-col justify-between rounded-2xl p-4 text-left transition-all hover:-translate-y-0.5 hover:border-ink/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/50"
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
                                  {String(rule.order).padStart(2, '0')}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                                  <span className={`h-1.5 w-1.5 rounded-full ${category.dotClass}`} />
                                  {category.shortTitle}
                                </span>
                              </div>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-[4px] border-[1.5px] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] ${badgeClass}`}
                              >
                                {isDecaying && <Droplets className="h-2.5 w-2.5" />}
                                {badgeLabel}
                              </span>
                            </div>

                            <div>
                              <h3 className="font-serif text-lg font-semibold leading-snug text-ink group-hover:text-terracotta transition-colors">
                                {rule.title}
                              </h3>
                              <p className="mt-0.5 text-xs font-medium text-ink-muted">
                                {rule.subtitle}
                              </p>
                            </div>

                            <p className="line-clamp-2 text-xs leading-relaxed text-ink/80">
                              {rule.summary}
                            </p>

                            <div className="rounded-xl border border-border/80 bg-bg/70 px-2.5 py-1.5">
                              <code className="block truncate font-mono text-[11px] text-emerald">
                                + {rule.formula.affirmative}
                              </code>
                            </div>
                          </div>

                          <div className="mt-3.5 space-y-2 border-t border-border/70 pt-2.5">
                            {progress && progress.lastReviewedAt ? (
                              <VitalityBar vitality={decay.vitality} state={decay.state} />
                            ) : (
                              <p className="font-mono text-[11px] text-ink-muted/80">
                                {rule.examples.length} örnek · {rule.exercises.length} pekiştirme sorusu
                              </p>
                            )}

                            <div className="flex items-center justify-between text-xs font-semibold text-ink">
                              <span className="inline-flex items-center gap-1.5">
                                <BookOpen className="h-3.5 w-3.5 text-terracotta" />
                                {progress && progress.status !== 'new'
                                  ? 'Tekrar Et & Pekiştir'
                                  : 'Dersi Başlat'}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
