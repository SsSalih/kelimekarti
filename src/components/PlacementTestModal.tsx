import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Compass, RotateCcw, Volume2, X } from 'lucide-react';
import type { WordLevel } from '../types/vocab';
import { LEVEL_META } from '../lib/levels';
import {
  buildPlacementQuestions,
  scorePlacementTest,
  type PlacementQuestion,
} from '../lib/placementTest';
import { speakEnglish } from '../lib/tts';
import { useVocab } from '../context/VocabContext';
import { LevelBadge } from './TagBadge';

export interface PlacementTestModalProps {
  open: boolean;
  onClose: () => void;
  onApplied?: (level: WordLevel, promotedCount: number) => void;
}

export function PlacementTestModal({
  open,
  onClose,
  onApplied,
}: PlacementTestModalProps) {
  const { words, settings, applyPlacementLevel } = useVocab();
  const [stage, setStage] = useState<'intro' | 'quiz' | 'result'>('intro');
  const [questions, setQuestions] = useState<PlacementQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [applying, setApplying] = useState(false);

  const result = useMemo(() => {
    if (stage !== 'result') return null;
    return scorePlacementTest(questions, answers);
  }, [stage, questions, answers]);

  if (!open) return null;

  const startTest = () => {
    const built = buildPlacementQuestions(words, 2);
    setQuestions(built);
    setIndex(0);
    setAnswers({});
    setStage(built.length > 0 ? 'quiz' : 'result');
  };

  const current = questions[index] ?? null;

  const handleAnswer = (choiceId: string | null) => {
    if (!current) return;
    const nextAnswers = { ...answers, [current.id]: choiceId };
    setAnswers(nextAnswers);
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
    } else {
      setStage('result');
    }
  };

  const handleApplyLevel = async () => {
    if (!result) return;
    setApplying(true);
    try {
      const promoted = await applyPlacementLevel(result.recommendedLevel);
      onApplied?.(result.recommendedLevel, promoted);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  const handleClose = () => {
    setStage('intro');
    onClose();
  };

  const progressPct =
    questions.length > 0 ? Math.round(((index + 1) / questions.length) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3 backdrop-blur-[3px] sm:p-4"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="placement-modal-title"
    >
      <div
        className="paper-card-elevated relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-surface"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Compass className="h-4.5 w-4.5 text-terracotta" />
            <h2 id="placement-modal-title" className="font-serif text-lg font-semibold text-ink">
              Seviye Tespit Sınavı
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Kapat"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {stage === 'intro' && (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-terracotta/25 bg-[var(--terracotta-soft)] text-terracotta">
                <Award className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif text-2xl font-medium text-ink">
                  Hangi CEFR seviyesindesin?
                </h3>
                <p className="mx-auto max-w-sm text-xs leading-relaxed text-ink-muted">
                  A1&apos;den C2&apos;ye her seviyeden 2 soru olmak üzere toplam{' '}
                  <strong className="font-semibold text-ink">12 kısa soru</strong> çözeceksin.
                  Sonuca göre alt seviyelerdeki kelimeleri tek dokunuşla{' '}
                  <strong className="font-semibold text-ink">Öğrenildi</strong> olarak işaretleyebilirsin.
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-border bg-bg/70 p-3 text-center text-[11px]">
                <div>
                  <span className="block font-mono text-sm font-semibold text-ink">12</span>
                  <span className="text-ink-muted">Soru</span>
                </div>
                <div>
                  <span className="block font-mono text-sm font-semibold text-ink">A1–C2</span>
                  <span className="text-ink-muted">Kapsam</span>
                </div>
                <div>
                  <span className="block font-mono text-sm font-semibold text-ink">~2 dk</span>
                  <span className="text-ink-muted">Süre</span>
                </div>
              </div>
              <button
                type="button"
                onClick={startTest}
                className="w-full rounded-xl bg-terracotta px-4 py-3 text-sm font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:scale-[0.99]"
              >
                Sınava Başla
              </button>
            </div>
          )}

          {stage === 'quiz' && current && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-ink-muted">
                    <span>
                      Soru {index + 1} / {questions.length}
                    </span>
                  </span>
                  <LevelBadge level={current.level} size="sm" />
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className="h-full rounded-full bg-terracotta transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-bg/80 px-4 py-5 text-center">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                  Bu kelimenin Türkçe anlamı nedir?
                </p>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <p className="font-serif text-3xl font-medium text-ink">{current.english}</p>
                  <button
                    type="button"
                    onClick={() =>
                      speakEnglish(current.english, {
                        rate: settings.ttsRate,
                        accent: settings.ttsAccent,
                      })
                    }
                    aria-label="Telaffuzu dinle"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:text-ink"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {current.phonetic && (
                  <p className="mt-1 font-mono text-xs text-ink-muted">{current.phonetic}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                {current.choices.map((choice, idx) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleAnswer(choice.id)}
                    className="flex items-center gap-3 rounded-xl border border-border bg-surface-elevated px-3.5 py-3 text-left text-sm font-medium text-ink transition-all hover:border-ink/40 hover:bg-bg active:scale-[0.99]"
                  >
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-border bg-surface font-mono text-[11px] font-semibold text-ink-muted">
                      {idx + 1}
                    </span>
                    <span className="min-w-0 flex-1">{choice.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => handleAnswer(null)}
                className="w-full rounded-xl border border-dashed border-border py-2 text-xs font-medium text-ink-muted hover:border-ink/30 hover:text-ink"
              >
                Bilmiyorum / Atla
              </button>
            </div>
          )}

          {stage === 'result' && result && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] px-4 py-4 text-center">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald">
                  Önerilen Başlangıç Seviyesi
                </p>
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  <span className="font-serif text-4xl font-semibold text-ink">
                    {result.recommendedLevel}
                  </span>
                  <span className="text-sm font-medium text-ink-muted">
                    {LEVEL_META[result.recommendedLevel].title}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Toplam doğru:{' '}
                  <strong className="font-mono text-ink">
                    {result.totalCorrect} / {result.totalQuestions}
                  </strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {result.breakdown
                  .filter((b) => b.total > 0)
                  .map((b) => (
                    <div
                      key={b.level}
                      className={`rounded-xl border p-2.5 text-center ${
                        b.passed
                          ? 'border-emerald/40 bg-[var(--emerald-soft)]'
                          : 'border-border bg-surface-elevated/60'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span className="font-mono text-xs font-semibold text-ink">{b.level}</span>
                        {b.passed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald" />}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted">
                        {b.correct}/{b.total}
                      </p>
                    </div>
                  ))}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void handleApplyLevel()}
                  className="w-full rounded-xl bg-emerald px-4 py-3 text-sm font-semibold text-surface shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {applying
                    ? 'Uygulanıyor…'
                    : `Seviyemi Uygula (${result.recommendedLevel})`}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={startTest}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2.5 text-xs font-semibold text-ink hover:border-ink/35"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Tekrar Çöz
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs font-semibold text-ink-muted hover:text-ink"
                  >
                    Kapat
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
