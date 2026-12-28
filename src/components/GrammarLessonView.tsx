import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import type { GrammarExample, GrammarExercise, GrammarProgress, GrammarRule } from '../types/grammar';
import { GRAMMAR_CATEGORIES } from '../lib/grammarData';
import { useBackHandler } from '../lib/backButton';
import { calculateGrammarDecay, evaluateGrammarExercise } from '../lib/grammarEngine';
import { getVitalityStyle } from '../lib/decay';
import { splitHighlights } from '../lib/highlight';
import { speakEnglish } from '../lib/tts';
import { playCardFlip, playHintClick, playStampCorrect, playStampWrong } from '../lib/audio';
import { useVocab } from '../context/VocabContext';
import { OrderTiles } from './OrderTiles';
import { LevelBadge, StatusStamp, VitalityBar } from './TagBadge';

export interface GrammarLessonViewProps {
  rule: GrammarRule;
  progress?: GrammarProgress;
  onBack: () => void;
  onNextRule?: () => void;
  onToast: (msg: string) => void;
}

function renderHighlightedSentence(example: GrammarExample) {
  return splitHighlights(example.english, [
    example.highlight,
    ...(example.moreHighlights ?? []),
  ]).map((part, i) =>
    part.marked ? (
      <mark
        key={i}
        className="rounded bg-[var(--amber-soft)] px-1 py-0.5 font-semibold not-italic text-ink underline decoration-amber/70 decoration-2 underline-offset-4"
      >
        {part.text}
      </mark>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
}

function mapGrammarStatusToStamp(
  progress: GrammarProgress | undefined,
  decayState: 'fresh' | 'fading' | 'decayed',
): { label: string; classes: string } {
  if (!progress || progress.status === 'new') {
    return {
      label: 'YENİ',
      classes: 'border-border bg-surface-elevated text-ink-muted',
    };
  }
  if (progress.status === 'mastered') {
    if (decayState === 'decayed') {
      return {
        label: 'SİLİK',
        classes: 'border-amber/60 border-dashed bg-[var(--amber-soft)] text-amber opacity-90',
      };
    }
    if (decayState === 'fading') {
      return {
        label: 'SOLUYOR',
        classes: 'border-amber/65 bg-[var(--amber-soft)] text-amber',
      };
    }
    return {
      label: 'ÖĞRENİLDİ',
      classes: 'border-emerald/70 bg-[var(--emerald-soft)] text-emerald',
    };
  }
  return {
    label: 'ÖĞRENİLİYOR',
    classes: 'border-terracotta/70 bg-[var(--terracotta-soft)] text-terracotta',
  };
}

function buildFilledSentence(exercise: GrammarExercise): string {
  if (!exercise.sentence || exercise.kind === 'order') return exercise.answer;
  if (exercise.sentence.includes('___')) {
    return exercise.sentence.replace('___', exercise.answer);
  }
  return exercise.answer;
}

export function GrammarLessonView({
  rule,
  progress,
  onBack,
  onNextRule,
  onToast,
}: GrammarLessonViewProps) {
  const { settings, markGrammarLessonRead, recordGrammarPractice } = useVocab();
  const catMeta = GRAMMAR_CATEGORIES[rule.category];

  const [step, setStep] = useState<'learn' | 'practice'>('learn');
  const [phase, setPhase] = useState<'active' | 'summary'>('active');
  useBackHandler(step === 'practice', () => (phase === 'summary' ? onBack() : setStep('learn')));
  const [queue, setQueue] = useState<Array<{ ex: GrammarExercise; isRetry: boolean }>>([]);
  const [index, setIndex] = useState(0);
  const [retriedIds, setRetriedIds] = useState<Record<string, boolean>>({});
  const [inputValue, setInputValue] = useState('');
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [verdict, setVerdict] = useState<{ correct: boolean; userText: string } | null>(null);
  const [retryScheduled, setRetryScheduled] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);

  const decay = useMemo(
    () => calculateGrammarDecay(progress, settings.decayHalfLifeDays),
    [progress, settings.decayHalfLifeDays],
  );
  const vitalityStyle = useMemo(() => getVitalityStyle(decay), [decay]);
  const stampMeta = mapGrammarStatusToStamp(progress, decay.state);

  // Reset when rule changes
  useEffect(() => {
    setStep('learn');
    setPhase('active');
    setQueue(rule.exercises.map((ex) => ({ ex, isRetry: false })));
    setIndex(0);
    setRetriedIds({});
    setInputValue('');
    setSelectedOption(null);
    setShowHint(false);
    setVerdict(null);
    setRetryScheduled(false);
    setCorrectCount(0);
    setWrongCount(0);
  }, [rule]);

  const currentItem = step === 'practice' && phase === 'active' ? queue[index] ?? null : null;

  useEffect(() => {
    if (step !== 'practice' || phase !== 'active' || !currentItem || verdict !== null) return;
    if (currentItem.ex.kind === 'fill') {
      const t = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [step, phase, index, currentItem, verdict]);

  const startPractice = useCallback(async () => {
    await markGrammarLessonRead(rule.id);
    setQueue(rule.exercises.map((ex) => ({ ex, isRetry: false })));
    setIndex(0);
    setRetriedIds({});
    setInputValue('');
    setSelectedOption(null);
    setShowHint(false);
    setVerdict(null);
    setRetryScheduled(false);
    setCorrectCount(0);
    setWrongCount(0);
    setPhase('active');
    setStep('practice');
    playCardFlip(settings.soundEffects);
  }, [markGrammarLessonRead, rule, settings.soundEffects]);

  const handleNextQuestion = useCallback(() => {
    playCardFlip(settings.soundEffects);
    if (index + 1 >= queue.length) {
      setPhase('summary');
      return;
    }
    setIndex((prev) => prev + 1);
    setInputValue('');
    setSelectedOption(null);
    setShowHint(false);
    setVerdict(null);
    setRetryScheduled(false);
  }, [index, queue.length, settings.soundEffects]);

  useEffect(() => {
    if (step !== 'practice' || phase !== 'active' || verdict === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleNextQuestion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, phase, verdict, handleNextQuestion]);

  const submitAnswer = useCallback(
    async (rawAnswer: string) => {
      if (!currentItem || verdict !== null) return;
      const trimmed = rawAnswer.trim();
      if (!trimmed) {
        inputRef.current?.focus();
        return;
      }

      const { correct } = evaluateGrammarExercise(currentItem.ex, trimmed);
      setSelectedOption(trimmed);
      setVerdict({ correct, userText: trimmed });

      if (correct) {
        playStampCorrect(settings.soundEffects);
        setCorrectCount((c) => c + 1);
      } else {
        playStampWrong(settings.soundEffects);
        setWrongCount((w) => w + 1);
      }

      await recordGrammarPractice({
        ruleId: rule.id,
        correct,
        isStickyRetry: currentItem.isRetry,
      });

      if (!correct && settings.stickyRetryEnabled && !retriedIds[currentItem.ex.id]) {
        const insertAt = Math.min(queue.length, index + 2);
        const nextQueue = [...queue];
        nextQueue.splice(insertAt, 0, { ex: currentItem.ex, isRetry: true });
        setQueue(nextQueue);
        setRetriedIds((prev) => ({ ...prev, [currentItem.ex.id]: true }));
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
      rule.id,
      retriedIds,
      queue,
      index,
    ],
  );

  const handleSpeak = (text: string) => {
    const ok = speakEnglish(text, {
      rate: settings.ttsRate,
      accent: settings.ttsAccent,
    });
    if (!ok) {
      onToast('Tarayıcı sesli okumayı desteklemiyor');
    }
  };

  const progressPct = queue.length > 0 ? Math.round(((index + 1) / queue.length) * 100) : 0;
  const totalAnswered = correctCount + wrongCount;
  const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 pb-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-ink/30 hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kurallara Dön
        </button>

        <div className="inline-flex items-center rounded-full border border-border bg-surface-elevated p-1">
          <button
            type="button"
            onClick={() => setStep('learn')}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
              step === 'learn' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            1. Kural &amp; Örnekler
          </button>
          <button
            type="button"
            onClick={() => {
              if (step === 'learn') {
                void startPractice();
              } else {
                setStep('practice');
              }
            }}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
              step === 'practice'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            2. Pekiştir ({rule.exercises.length})
          </button>
        </div>
      </div>

      {/* Header Card */}
      <section className="paper-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-md bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
              {String(rule.order).padStart(2, '0')}
            </span>
            <LevelBadge level={rule.level} size="sm" />
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${catMeta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${catMeta.dotClass}`} />
              {catMeta.title}
            </span>
          </div>

          <span
            className={`inline-flex shrink-0 items-center rounded-[4px] border-[1.5px] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] ${stampMeta.classes}`}
          >
            {stampMeta.label}
          </span>
        </div>

        <h1 className="mt-3 font-serif text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {rule.title}
        </h1>
        <p className="mt-0.5 font-sans text-sm text-ink-muted">{rule.subtitle}</p>

        {progress && progress.lastReviewedAt && (
          <div className="mt-3 flex items-center gap-3 border-t border-border/70 pt-3">
            <VitalityBar vitality={decay.vitality} state={decay.state} className="max-w-[180px] flex-1" />
            <span className="font-mono text-[11px] text-ink-muted">
              {vitalityStyle.label} · Doğru {progress.correctCount} · Yanlış {progress.wrongCount}
            </span>
          </div>
        )}
      </section>

      {/* ================== STEP 1: ÖĞREN ================== */}
      {step === 'learn' && (
        <div className="space-y-4">
          {/* Summary & When to use */}
          <section className="paper-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-terracotta" />
              <h2 className="font-serif text-lg font-semibold text-ink">Kısaca Nedir?</h2>
            </div>
            <p className="font-sans text-sm leading-relaxed text-ink/90">{rule.summary}</p>

            <div className="pt-1">
              <p className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Ne Zaman Kullanılır?
              </p>
              <ul className="space-y-1.5">
                {rule.whenToUse.map((bullet, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-ink/90">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-terracotta" />
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Formula Card */}
          <section className="paper-card rounded-2xl p-5 space-y-3">
            <h2 className="font-serif text-lg font-semibold text-ink">Kalıp &amp; Formül</h2>
            <div className="grid grid-cols-1 gap-2">
              <div className="flex items-start gap-3 rounded-xl border border-emerald/30 bg-[var(--emerald-soft)] px-3.5 py-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald text-xs font-bold text-white">
                  +
                </span>
                <div className="min-w-0">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald">
                    Olumlu
                  </span>
                  <code className="font-mono text-xs font-medium text-ink sm:text-[13px]">
                    {rule.formula.affirmative}
                  </code>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] px-3.5 py-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-terracotta text-xs font-bold text-white">
                  −
                </span>
                <div className="min-w-0">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-terracotta">
                    Olumsuz
                  </span>
                  <code className="font-mono text-xs font-medium text-ink sm:text-[13px]">
                    {rule.formula.negative}
                  </code>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-amber/30 bg-[var(--amber-soft)] px-3.5 py-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber text-xs font-bold text-white">
                  ?
                </span>
                <div className="min-w-0">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-amber">
                    Soru
                  </span>
                  <code className="font-mono text-xs font-medium text-ink sm:text-[13px]">
                    {rule.formula.question}
                  </code>
                </div>
              </div>
            </div>

            {rule.signalWords.length > 0 && (
              <div className="pt-1">
                <span className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
                  İpucu Kelimeler
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {rule.signalWords.map((sw) => (
                    <span
                      key={sw}
                      className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink"
                    >
                      {sw}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Highlighted Spoken Examples */}
          <section className="paper-card rounded-2xl p-5 space-y-3">
            <h2 className="font-serif text-lg font-semibold text-ink">Örneklerle Anla</h2>
            <p className="-mt-2 text-xs text-ink-muted">Basitten karmaşığa ilerler, son örnekler kalıbı pekiştirir.</p>
            <div className="space-y-2.5">
              {rule.examples.map((ex, i) => (
                <div
                  key={i}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-bg/60 p-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-serif text-[16px] leading-snug text-ink sm:text-[17px]">
                      {renderHighlightedSentence(ex)}
                    </p>
                    <p className="font-sans text-xs font-medium text-ink-muted">{ex.turkish}</p>
                    {ex.note && (
                      <p className="font-sans text-[11px] italic text-amber">{ex.note}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSpeak(ex.english)}
                    aria-label={`${ex.english} cümlesini dinle`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink-muted transition-colors hover:border-ink/40 hover:text-ink"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Common Mistake & Memorable Tip */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <section className="rounded-2xl border border-terracotta/30 bg-[var(--terracotta-soft)] p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-terracotta">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                  Sık Yapılan Hata
                </h3>
              </div>
              <p className="flex items-center gap-1.5 font-serif text-sm text-terracotta line-through decoration-terracotta/70">
                <X className="h-3.5 w-3.5 shrink-0" />
                <span>{rule.commonMistake.wrong}</span>
              </p>
              <p className="flex items-center gap-1.5 font-serif text-sm font-semibold text-emerald">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{rule.commonMistake.right}</span>
              </p>
              <p className="text-xs leading-relaxed text-ink/90">{rule.commonMistake.explanation}</p>
            </section>

            <section className="rounded-2xl border border-amber/35 bg-[var(--amber-soft)] p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-amber">
                <Lightbulb className="h-4 w-4 shrink-0" />
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]">
                  Aklında Kalsın
                </h3>
              </div>
              <p className="font-sans text-sm leading-relaxed text-ink">{rule.tip}</p>
            </section>
          </div>

          {/* Primary Transition CTA */}
          <button
            type="button"
            onClick={() => void startPractice()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 py-3.5 text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.99]"
          >
            <span>Anladım, Pekiştirmeye Geç ({rule.exercises.length} Soru)</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ================== STEP 2: PEKİŞTİR ================== */}
      {step === 'practice' && phase === 'active' && currentItem && (
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-semibold text-ink">
              Soru {index + 1} / {queue.length}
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
              <span>Yapışkan Pekiştirme — Az Önce Takıldığın Soru</span>
            </div>
          )}

          <div className="paper-card-elevated rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {currentItem.ex.kind === 'fill'
                  ? 'Boşluk Doldur'
                  : currentItem.ex.kind === 'fix'
                    ? 'Hatayı Düzelt'
                    : currentItem.ex.kind === 'order'
                      ? 'Cümleyi Kur'
                      : 'Seç & Tamamla'}
              </span>
              <button
                type="button"
                onClick={() => setStep('learn')}
                className="text-xs font-medium text-ink-muted hover:text-ink underline underline-offset-2"
              >
                Kurala göz at
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">{currentItem.ex.prompt}</p>
              {currentItem.ex.sentence && (
                <div className="rounded-2xl border border-border bg-bg/70 px-4 py-3.5">
                  <p
                    className={`font-serif text-lg leading-snug sm:text-xl ${
                      currentItem.ex.kind === 'fix' && verdict === null
                        ? 'text-terracotta'
                        : 'text-ink'
                    }`}
                  >
                    {currentItem.ex.sentence}
                  </p>
                </div>
              )}
            </div>

            {/* Choice / Fix Options */}
            {(currentItem.ex.kind === 'choice' || currentItem.ex.kind === 'fix') &&
              currentItem.ex.options && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {currentItem.ex.options.map((opt) => {
                    const isPicked = selectedOption === opt;
                    const isRight = opt === currentItem.ex.answer;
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

            {currentItem.ex.kind === 'order' && (
              <OrderTiles
                key={index}
                sentence={currentItem.ex.answer}
                disabled={verdict !== null}
                onSubmit={(answer) => void submitAnswer(answer)}
              />
            )}

            {/* Fill Input */}
            {currentItem.ex.kind === 'fill' && (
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
                    {currentItem.ex.hint ? (
                      <button
                        type="button"
                        onClick={() => {
                          playHintClick(settings.soundEffects);
                          setShowHint(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-amber" />
                        {showHint ? currentItem.ex.hint : 'İpucu Göster'}
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-surface transition-transform active:scale-[0.98]"
                    >
                      Kontrol Et
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Verdict & Explanation */}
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
                    onClick={() => handleSpeak(buildFilledSentence(currentItem.ex))}
                    aria-label="Doğru cümleyi dinle"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Dinle
                  </button>
                </div>

                {!verdict.correct && (
                  <p className="text-xs text-ink">
                    Doğru cevap:{' '}
                    <strong className="font-serif text-sm text-emerald">
                      {currentItem.ex.answer}
                    </strong>
                  </p>
                )}

                <p className="text-xs leading-relaxed text-ink/90">{currentItem.ex.explanation}</p>

                {retryScheduled && (
                  <p className="text-[11px] font-semibold text-amber">
                    Pekiştirmek için bu soru 2 kart sonra tekrar karşına çıkacak.
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
                >
                  <span>{index + 1 >= queue.length ? 'Sonucu Gör' : 'Sonraki Soru'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ================== SUMMARY ================== */}
      {step === 'practice' && phase === 'summary' && (
        <section className="paper-card-elevated rounded-3xl p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] text-emerald">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-serif text-2xl font-semibold text-ink">Pekiştirme Tamamlandı</h2>
            <p className="mt-1 text-xs text-ink-muted">
              {rule.title} · Doğruluk oranınız{' '}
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

          {progress && (
            <div className="rounded-2xl border border-border bg-surface-elevated p-3.5 text-left space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">Kural Durumu</span>
                <StatusStamp
                  status={
                    progress.status === 'mastered'
                      ? 'known'
                      : progress.status === 'learning'
                        ? 'learning'
                        : 'new'
                  }
                  decayState={progress.status === 'mastered' ? decay.state : undefined}
                  size="sm"
                />
              </div>
              <VitalityBar vitality={decay.vitality} state={decay.state} />
              <p className="text-[11px] text-ink-muted">
                Zaman geçtikçe bu kuralın mürekkebi de solacak ve <strong>Geriye Dönük Tekrar</strong>{' '}
                ekranında yeniden karşına çıkacak.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {onNextRule && (
              <button
                type="button"
                onClick={onNextRule}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
              >
                <span>Sonraki Kurala Geç</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void startPractice()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink hover:border-ink/30"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Tekrar Çöz
              </button>
              <button
                type="button"
                onClick={() => setStep('learn')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink hover:border-ink/30"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Kurala Dön
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
