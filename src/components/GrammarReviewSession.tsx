import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Lightbulb,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import type { GrammarReviewFilter, GrammarRule } from '../types/grammar';
import { LEVEL_META, WORD_LEVELS } from '../lib/levels';
import {
  GRAMMAR_CATEGORIES,
  GRAMMAR_CATEGORY_ORDER,
  GRAMMAR_RULES,
} from '../lib/grammarData';
import {
  buildGrammarReviewQueue,
  calculateGrammarDecay,
  evaluateGrammarExercise,
  isGrammarNeedsRefresh,
  type ExerciseKindFilter,
  type GrammarReviewItem,
} from '../lib/grammarEngine';
import { useBackHandler } from '../lib/backButton';
import { getVitalityStyle } from '../lib/decay';
import { speakEnglish } from '../lib/tts';
import { playCardFlip, playHintClick, playStampCorrect, playStampWrong } from '../lib/audio';
import { useVocab } from '../context/VocabContext';
import { OrderTiles } from './OrderTiles';
import { LevelBadge } from './TagBadge';

export interface GrammarReviewSessionProps {
  initialFilter?: GrammarReviewFilter;
  onExit: () => void;
  onOpenRule: (ruleId: string) => void;
  onToast: (msg: string) => void;
}

interface ReviewQueueItem extends GrammarReviewItem {
  isRetry: boolean;
}

const KIND_OPTIONS: ReadonlyArray<{ id: ExerciseKindFilter; label: string }> = [
  { id: 'all', label: 'Karışık' },
  { id: 'order', label: 'Cümle Kur' },
  { id: 'fill', label: 'Boşluk Doldur' },
  { id: 'choice', label: 'Doğruyu Seç' },
  { id: 'fix', label: 'Hatayı Bul' },
];

const LENGTH_OPTIONS = [12, 20, 40] as const;

export function GrammarReviewSession({
  initialFilter = 'due',
  onExit,
  onOpenRule,
  onToast,
}: GrammarReviewSessionProps) {
  const { grammarProgress, settings, recordGrammarPractice } = useVocab();

  const [filter, setFilter] = useState<GrammarReviewFilter>(initialFilter);
  const [kind, setKind] = useState<ExerciseKindFilter>('all');
  const [length, setLength] = useState<number>(12);
  const [phase, setPhase] = useState<'idle' | 'active' | 'summary'>('idle');
  useBackHandler(phase !== 'idle', () => setPhase('idle'));
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [index, setIndex] = useState(0);
  const [peekOpen, setPeekOpen] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<{ correct: boolean; userText: string } | null>(null);
  const [retriedKeys, setRetriedKeys] = useState<Record<string, boolean>>({});
  const [retryScheduled, setRetryScheduled] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [missedRuleIds, setMissedRuleIds] = useState<string[]>([]);
  const [practicedRuleIds, setPracticedRuleIds] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFilter(initialFilter);
    setPhase('idle');
  }, [initialFilter]);

  const counts = useMemo(() => {
    let due = 0;
    let decay = 0;
    let mastered = 0;
    for (const rule of GRAMMAR_RULES) {
      const p = grammarProgress[rule.id];
      if (p?.status === 'mastered') {
        mastered += 1;
        if (isGrammarNeedsRefresh(p, settings.decayHalfLifeDays)) {
          decay += 1;
          due += 1;
        }
      } else if (p?.status === 'learning') {
        due += 1;
      }
    }
    const studied = GRAMMAR_RULES.filter((r) => {
      const p = grammarProgress[r.id];
      return p && (p.status !== 'new' || p.lessonReadAt !== null);
    }).length;

    return {
      due,
      decay,
      mastered,
      all: studied > 0 ? studied : GRAMMAR_RULES.length,
    };
  }, [grammarProgress, settings.decayHalfLifeDays]);

  const previewQueueCount = useMemo(
    () =>
      buildGrammarReviewQueue(
        GRAMMAR_RULES,
        grammarProgress,
        filter,
        settings.decayHalfLifeDays,
        Date.now(),
        length,
        kind,
      ).length,
    [grammarProgress, filter, settings.decayHalfLifeDays, length, kind],
  );

  const currentItem = phase === 'active' ? queue[index] ?? null : null;
  const currentDecay = useMemo(
    () =>
      currentItem
        ? calculateGrammarDecay(
            grammarProgress[currentItem.rule.id],
            settings.decayHalfLifeDays,
          )
        : null,
    [currentItem, grammarProgress, settings.decayHalfLifeDays],
  );
  const currentVitalityStyle = useMemo(
    () => (currentDecay ? getVitalityStyle(currentDecay) : null),
    [currentDecay],
  );

  const startSession = useCallback(
    (overrideFilter?: GrammarReviewFilter) => {
      const targetFilter = overrideFilter ?? filter;
      const items = buildGrammarReviewQueue(
        GRAMMAR_RULES,
        grammarProgress,
        targetFilter,
        settings.decayHalfLifeDays,
        Date.now(),
        length,
        kind,
      );
      if (items.length === 0) {
        onToast('Bu filtrede tekrar bekleyen kural yok — Tüm Kurallar ile başlayabilirsin');
        return;
      }
      setQueue(items.map((it) => ({ ...it, isRetry: false })));
      setIndex(0);
      setPeekOpen(false);
      setShowHint(false);
      setInputValue('');
      setSelectedOption(null);
      setVerdict(null);
      setRetriedKeys({});
      setRetryScheduled(false);
      setCorrectCount(0);
      setWrongCount(0);
      setMissedRuleIds([]);
      setPracticedRuleIds([]);
      setPhase('active');
      playCardFlip(settings.soundEffects);
    },
    [filter, length, kind, grammarProgress, settings.decayHalfLifeDays, settings.soundEffects, onToast],
  );

  useEffect(() => {
    if (phase !== 'active' || !currentItem || verdict !== null) return;
    if (currentItem.exercise.kind === 'fill') {
      const t = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [phase, index, currentItem, verdict]);

  const handleNext = useCallback(() => {
    playCardFlip(settings.soundEffects);
    if (index + 1 >= queue.length) {
      setPhase('summary');
      return;
    }
    setIndex((prev) => prev + 1);
    setPeekOpen(false);
    setShowHint(false);
    setInputValue('');
    setSelectedOption(null);
    setVerdict(null);
    setRetryScheduled(false);
  }, [index, queue.length, settings.soundEffects]);

  useEffect(() => {
    if (phase !== 'active' || verdict === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, verdict, handleNext]);

  const submitAnswer = useCallback(
    async (rawAnswer: string) => {
      if (!currentItem || verdict !== null) return;
      const trimmed = rawAnswer.trim();
      if (!trimmed) {
        inputRef.current?.focus();
        return;
      }

      const { correct } = evaluateGrammarExercise(currentItem.exercise, trimmed);
      setSelectedOption(trimmed);
      setVerdict({ correct, userText: trimmed });

      setPracticedRuleIds((prev) =>
        prev.includes(currentItem.rule.id) ? prev : [...prev, currentItem.rule.id],
      );

      if (correct) {
        playStampCorrect(settings.soundEffects);
        setCorrectCount((c) => c + 1);
      } else {
        playStampWrong(settings.soundEffects);
        setWrongCount((w) => w + 1);
        setMissedRuleIds((prev) =>
          prev.includes(currentItem.rule.id) ? prev : [...prev, currentItem.rule.id],
        );
      }

      await recordGrammarPractice({
        ruleId: currentItem.rule.id,
        correct,
        isStickyRetry: currentItem.isRetry,
      });

      const retryKey = `${currentItem.rule.id}:${currentItem.exercise.id}`;
      if (!correct && settings.stickyRetryEnabled && !retriedKeys[retryKey]) {
        const insertAt = Math.min(queue.length, index + 2);
        const nextQueue = [...queue];
        nextQueue.splice(insertAt, 0, {
          rule: currentItem.rule,
          exercise: currentItem.exercise,
          isRetry: true,
        });
        setQueue(nextQueue);
        setRetriedKeys((prev) => ({ ...prev, [retryKey]: true }));
        setRetryScheduled(true);
      } else {
        setRetryScheduled(false);
      }
    },
    [
      currentItem,
      verdict,
      settings.soundEffects,
      settings.stickyRetryEnabled,
      recordGrammarPractice,
      retriedKeys,
      queue,
      index,
    ],
  );

  const handleSpeak = (text: string) => {
    speakEnglish(text, {
      rate: settings.ttsRate,
      accent: settings.ttsAccent,
    });
  };

  const progressPct = queue.length > 0 ? Math.round(((index + 1) / queue.length) * 100) : 0;
  const totalAnswered = correctCount + wrongCount;
  const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

  const filterButtons: Array<{ id: GrammarReviewFilter; label: string; count: number; icon?: 'decay' }> = [
    { id: 'due', label: 'Tekrar Gereken', count: counts.due },
    { id: 'decay', label: 'Solanlar', count: counts.decay, icon: 'decay' },
    { id: 'all', label: 'Tüm Çalışılan / Karışık', count: counts.all },
    { id: 'mastered', label: 'Öğrenilenler', count: counts.mastered },
    ...WORD_LEVELS.map((level) => ({
      id: level,
      label: `${level} · ${LEVEL_META[level].title}`,
      count: GRAMMAR_RULES.filter((r) => r.level === level).length,
    })),
    ...GRAMMAR_CATEGORY_ORDER.map((cat) => ({
      id: cat,
      label: GRAMMAR_CATEGORIES[cat].shortTitle,
      count: GRAMMAR_RULES.filter((r) => r.category === cat).length,
    })),
  ];

  const practicedRules: GrammarRule[] = practicedRuleIds
    .map((id) => GRAMMAR_RULES.find((r) => r.id === id))
    .filter((r): r is GrammarRule => Boolean(r));

  // ================== IDLE SETUP ==================
  if (phase === 'idle') {
    return (
      <section className="paper-card mx-auto max-w-2xl rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber">
              Geriye Dönük Gramer Tekrarı
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-semibold text-ink">
              Hangi kuralları tazeleyelim?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Tıpkı kelimeler gibi gramer kurallarının mürekkebi de {settings.decayHalfLifeDays}{' '}
              günlük yarı ömürle solar. Karışık sorularla eski kuralları canlı tut.
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="shrink-0 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
          >
            Kurallar
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                  active
                    ? 'border-ink bg-ink text-surface shadow-sm'
                    : 'border-border bg-surface-elevated text-ink hover:border-ink/35'
                }`}
              >
                {btn.icon === 'decay' && (
                  <Droplets className={`h-3.5 w-3.5 ${active ? 'text-amber' : 'text-amber'}`} />
                )}
                <span>{btn.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${
                    active ? 'bg-surface/20 text-surface' : 'bg-surface text-ink-muted'
                  }`}
                >
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5 border-t border-border/70 pt-4">
          {[
            {
              title: 'Alıştırma türü',
              options: KIND_OPTIONS.map((option) => ({
                key: option.id,
                label: option.label,
                active: kind === option.id,
                pick: () => setKind(option.id),
              })),
            },
            {
              title: 'Soru sayısı',
              options: LENGTH_OPTIONS.map((value) => ({
                key: String(value),
                label: String(value),
                active: length === value,
                pick: () => setLength(value),
              })),
            },
          ].map((group) => (
            <div key={group.title} role="group" aria-label={group.title} className="flex flex-wrap items-center gap-1.5">
              <span className="w-full text-xs text-ink-muted sm:w-28">{group.title}</span>
              {group.options.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={option.active}
                  onClick={option.pick}
                  className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-all active:scale-95 ${
                    option.active
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : 'border-border bg-surface-elevated text-ink-muted hover:text-ink'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          ))}
        </div>

        {previewQueueCount === 0 && (filter === 'due' || filter === 'decay' || filter === 'mastered') ? (
          <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-4 space-y-2.5">
            <p className="font-serif text-base font-medium text-emerald">
              {filter === 'decay'
                ? 'Solan gramer kuralı yok — tüm mürekkepler canlı!'
                : filter === 'due'
                  ? 'Harika! Bekleyen tekrar kuralı kalmadı.'
                  : 'Henüz "Öğrenildi" seviyesine ulaşan kural yok.'}
            </p>
            <p className="text-xs text-ink-muted">
              İstersen tüm kurallardan oluşan karışık bir tekrar turu başlatabilir ya da kuralları
              sırayla çalışabilirsin.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                startSession('all');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-surface"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Tüm Kurallardan Karışık Başlat
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={previewQueueCount === 0}
            onClick={() => startSession()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3.5 text-sm font-semibold text-surface transition-transform active:scale-[0.99] disabled:opacity-45"
          >
            <Shuffle className="h-4 w-4" />
            <span>Karışık Gramer Tekrarını Başlat ({previewQueueCount} Soru)</span>
          </button>
        )}
      </section>
    );
  }

  // ================== ACTIVE REVIEW ==================
  if (phase === 'active' && currentItem && currentDecay && currentVitalityStyle) {
    const catMeta = GRAMMAR_CATEGORIES[currentItem.rule.category];
    const ex = currentItem.exercise;
    const speakTarget = ex.kind !== 'order' && ex.sentence?.includes('___')
      ? ex.sentence.replace('___', ex.answer)
      : ex.answer;

    return (
      <section className="mx-auto max-w-2xl space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={() => setPhase('idle')}
            className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Çık
          </button>
          <span className="font-mono font-semibold text-ink">
            {index + 1} / {queue.length}
          </span>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="text-emerald">+{correctCount}</span>
            <span className="text-terracotta">-{wrongCount}</span>
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
          <div
            className="h-full rounded-full bg-ink transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {currentItem.isRetry && (
          <div className="flex items-center justify-center gap-1.5 rounded-full border border-amber/50 bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-semibold text-amber">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Yapışkan Tekrar — Pekiştirme</span>
          </div>
        )}

        <div className="paper-card-elevated rounded-3xl p-5 sm:p-6 space-y-4">
          {/* Rule Meta + Peek Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <LevelBadge level={currentItem.rule.level} size="sm" />
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${catMeta.badgeClass}`}
              >
                {catMeta.shortTitle}
              </span>
              <span className="font-serif text-xs font-medium text-ink-muted">
                {currentItem.rule.title}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] text-ink-muted">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: currentVitalityStyle.colorVar }}
              />
              %{currentDecay.vitality}
            </span>
          </div>

          {/* Toggleable "Kuralı Hatırla" Peek Drawer */}
          <div className="overflow-hidden rounded-xl border border-border bg-bg/60">
            <button
              type="button"
              onClick={() => {
                playHintClick(settings.soundEffects);
                setPeekOpen((v) => !v);
              }}
              aria-expanded={peekOpen}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-ink-muted hover:text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-amber" />
                Kuralı Hatırla
              </span>
              {peekOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {peekOpen && (
              <div className="border-t border-border/70 px-3 py-2.5 text-xs space-y-1.5">
                <p className="leading-relaxed text-ink/90">{currentItem.rule.summary}</p>
                <div className="grid grid-cols-1 gap-1 pt-1 font-mono text-[11px]">
                  <p className="text-emerald">+ {currentItem.rule.formula.affirmative}</p>
                  <p className="text-terracotta">− {currentItem.rule.formula.negative}</p>
                  <p className="text-amber">? {currentItem.rule.formula.question}</p>
                </div>
              </div>
            )}
          </div>

          {/* Question */}
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">{ex.prompt}</p>
            {ex.sentence && (
              <div className="rounded-2xl border border-border bg-bg/70 px-4 py-3.5">
                <p
                  className={`font-serif text-lg leading-snug sm:text-xl ${
                    ex.kind === 'fix' && verdict === null ? 'text-terracotta' : 'text-ink'
                  }`}
                >
                  {ex.sentence}
                </p>
              </div>
            )}
          </div>

          {/* Options / Input */}
          {(ex.kind === 'choice' || ex.kind === 'fix') && ex.options && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ex.options.map((opt) => {
                const isPicked = selectedOption === opt;
                const isRight = opt === ex.answer;
                let cls =
                  'border-border bg-surface hover:border-ink/40 hover:bg-surface-elevated text-ink';
                if (verdict !== null) {
                  if (isRight) {
                    cls = 'border-emerald bg-[var(--emerald-soft)] text-emerald font-semibold';
                  } else if (isPicked && !isRight) {
                    cls = 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta';
                  } else {
                    cls = 'border-border/60 bg-surface/60 text-ink-muted opacity-65';
                  }
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={verdict !== null}
                    onClick={() => void submitAnswer(opt)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left font-serif text-[15px] transition-all active:scale-[0.99] disabled:cursor-default ${cls}`}
                  >
                    <span>{opt}</span>
                    {verdict !== null && isRight && <Check className="h-4 w-4 shrink-0" />}
                    {verdict !== null && isPicked && !isRight && <X className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {ex.kind === 'order' && (
            <OrderTiles
              key={index}
              sentence={ex.answer}
              disabled={verdict !== null}
              onSubmit={(answer) => void submitAnswer(answer)}
            />
          )}

          {ex.kind === 'fill' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitAnswer(inputValue);
              }}
              className="space-y-2.5"
            >
              <input
                ref={inputRef}
                type="text"
                disabled={verdict !== null}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Cevabını İngilizce yaz..."
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full rounded-2xl border border-border bg-bg px-4 py-3 text-center font-serif text-lg text-ink placeholder:text-ink-muted/60 focus:border-ink focus:outline-none disabled:opacity-75"
              />
              {verdict === null && (
                <div className="flex items-center justify-between gap-2">
                  {ex.hint ? (
                    <button
                      type="button"
                      onClick={() => {
                        playHintClick(settings.soundEffects);
                        setShowHint(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber" />
                      {showHint ? ex.hint : 'İpucu Göster'}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-surface"
                  >
                    Kontrol Et
                  </button>
                </div>
              )}
            </form>
          )}

          {verdict !== null && (
            <div
              className={`space-y-2.5 rounded-2xl border p-4 ${
                verdict.correct
                  ? 'border-emerald/40 bg-[var(--emerald-soft)]'
                  : 'border-terracotta/40 bg-[var(--terracotta-soft)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`animate-stamp-pop inline-flex items-center gap-1.5 rounded-lg border-[1.5px] px-2.5 py-1 font-mono text-xs font-bold tracking-[0.08em] ${
                    verdict.correct
                      ? 'border-emerald text-emerald'
                      : 'border-terracotta text-terracotta'
                  }`}
                >
                  {verdict.correct ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                  {verdict.correct ? 'DOĞRU' : 'YANLIŞ'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSpeak(speakTarget)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Dinle
                </button>
              </div>
              {!verdict.correct && (
                <p className="text-xs text-ink">
                  Doğru cevap:{' '}
                  <strong className="font-serif text-sm text-emerald">{ex.answer}</strong>
                </p>
              )}
              <p className="text-xs leading-relaxed text-ink/90">{ex.explanation}</p>
              {retryScheduled && (
                <p className="text-[11px] font-semibold text-amber">
                  Pekiştirmek için bu soru 2 kart sonra yeniden sorulacak.
                </p>
              )}
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
              >
                <span>{index + 1 >= queue.length ? 'Özeti Gör' : 'Sonraki Soru'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // ================== SUMMARY ==================
  return (
    <section className="paper-card-elevated mx-auto max-w-2xl rounded-3xl p-6 text-center space-y-5">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] text-emerald">
        <Trophy className="h-6 w-6" />
      </div>
      <div>
        <h2 className="font-serif text-2xl font-semibold text-ink">Tekrar Turu Tamamlandı</h2>
        <p className="mt-1 text-xs text-ink-muted">
          {totalAnswered} yanıt · Başarı oranı{' '}
          <strong className="font-mono text-ink">%{accuracy}</strong>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-3">
          <p className="font-mono text-2xl font-bold text-emerald">{correctCount}</p>
          <p className="text-[11px] text-ink-muted">Doğru</p>
        </div>
        <div className="rounded-2xl border border-terracotta/30 bg-[var(--terracotta-soft)] p-3">
          <p className="font-mono text-2xl font-bold text-terracotta">{wrongCount}</p>
          <p className="text-[11px] text-ink-muted">Yanlış</p>
        </div>
      </div>

      {practicedRules.length > 0 && (
        <div className="space-y-2 text-left">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Çalışılan Kurallar
          </p>
          <div className="space-y-1.5">
            {practicedRules.map((rule) => {
              const missed = missedRuleIds.includes(rule.id);
              return (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <LevelBadge level={rule.level} size="sm" />
                    <span className="truncate font-serif text-sm font-medium text-ink">
                      {rule.title}
                    </span>
                    {missed && (
                      <span className="shrink-0 rounded-full bg-[var(--terracotta-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-terracotta">
                        Tekrar önerilir
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRule(rule.id)}
                    className="shrink-0 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink/40"
                  >
                    Dersi Aç
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => startSession(filter)}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
        >
          <RotateCcw className="h-4 w-4" />
          Yeni Karışık Tur
        </button>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-surface-elevated px-4 py-3 text-sm font-semibold text-ink"
        >
          Kurallara Dön
        </button>
      </div>
    </section>
  );
}
