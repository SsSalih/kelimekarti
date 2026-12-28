import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronRight, Trophy, Volume2, X } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { playStampCorrect, playStampWrong } from '../lib/audio';
import { useBackHandler } from '../lib/backButton';
import {
  PRACTICE_SETS,
  buildPracticeRound,
  isPracticeAnswerRight,
  type PracticeQuestion,
  type PracticeSetId,
} from '../lib/specialPractice';
import { speakEnglish } from '../lib/tts';

const MISSED_KEY = 'murekkep_practice_missed';

function readMissed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(MISSED_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? (stored as string[]) : []);
  } catch {
    return new Set();
  }
}

function writeMissed(ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(MISSED_KEY, JSON.stringify([...ids].slice(-300)));
  } catch {
    // Only the order of later rounds depends on it
  }
}

export function SpecialPracticeView() {
  const { settings } = useVocab();
  const [setId, setSetId] = useState<PracticeSetId | null>(null);
  const [round, setRound] = useState<PracticeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [given, setGiven] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [rightCount, setRightCount] = useState(0);
  const missed = useRef<Set<string> | null>(null);
  missed.current ??= readMissed();
  const nextRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useBackHandler(setId !== null, () => setSetId(null));

  useEffect(() => {
    if (given !== null) nextRef.current?.focus();
    else inputRef.current?.focus();
  }, [given, index]);

  const start = (id: PracticeSetId) => {
    setRound(buildPracticeRound(id, missed.current!));
    setSetId(id);
    setIndex(0);
    setGiven(null);
    setTyped('');
    setRightCount(0);
  };

  if (setId === null) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <p className="px-1 text-sm leading-relaxed text-ink-muted">
          Kartlardan bağımsız kısa çalışmalar. Yanlış yaptıkların sonraki turda yeniden gelir.
        </p>
        {(Object.keys(PRACTICE_SETS) as PracticeSetId[]).map((id) => {
          const set = PRACTICE_SETS[id];
          const missedCount = set.questions.filter((question) => missed.current!.has(question.id)).length;
          return (
            <button
              key={id}
              type="button"
              onClick={() => start(id)}
              className="paper-card flex w-full items-center justify-between gap-3 rounded-2xl p-4 text-left transition-transform active:scale-[0.99]"
            >
              <span className="min-w-0">
                <span className="block font-serif text-lg font-semibold text-ink">{set.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{set.description}</span>
                <span className="mt-1.5 block text-xs font-medium text-ink-muted">
                  {set.questions.length} soru
                  {missedCount > 0 && <span className="text-terracotta"> · {missedCount} yanlış bekliyor</span>}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-ink-muted" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    );
  }

  const question = round[index];

  if (!question) {
    return (
      <section className="paper-card-elevated mx-auto max-w-2xl space-y-4 rounded-3xl p-6 text-center">
        <Trophy className="mx-auto h-8 w-8 text-emerald" aria-hidden="true" />
        <h2 className="font-serif text-2xl font-semibold text-ink">
          {round.length} sorudan {rightCount} doğru
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSetId(null)}
            className="min-h-11 rounded-xl border border-border bg-surface-elevated text-sm font-semibold text-ink"
          >
            Diğer çalışmalar
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => start(setId)}
            className="min-h-11 rounded-xl bg-ink text-sm font-semibold text-surface"
          >
            Yeni tur
          </button>
        </div>
      </section>
    );
  }

  const isRight = given !== null && isPracticeAnswerRight(question, given);

  const answer = (value: string) => {
    if (given !== null || !value.trim()) return;
    const right = isPracticeAnswerRight(question, value);
    setGiven(value);
    if (right) {
      setRightCount((count) => count + 1);
      missed.current!.delete(question.id);
      playStampCorrect(settings.soundEffects);
    } else {
      missed.current!.add(question.id);
      playStampWrong(settings.soundEffects);
    }
    writeMissed(missed.current!);
  };

  const next = () => {
    setGiven(null);
    setTyped('');
    setIndex((i) => i + 1);
  };

  return (
    <section className="paper-card mx-auto max-w-2xl space-y-4 rounded-3xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 text-xs font-medium text-ink-muted">
        <button
          type="button"
          onClick={() => setSetId(null)}
          className="min-h-9 rounded-full border border-border px-3 hover:text-ink"
        >
          Turdan çık
        </button>
        <span className="font-mono tabular-nums">
          {index + 1}/{round.length}
        </span>
      </div>

      <div className="space-y-2 text-center">
        <p className="text-sm text-ink-muted">{question.prompt}</p>
        <p className="font-serif text-2xl font-medium leading-snug text-ink">{question.text}</p>
        <p className="text-sm text-ink-muted">{question.turkish}</p>
      </div>

      {question.options ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {question.options.map((option) => {
            const optionIsRight = isPracticeAnswerRight(question, option);
            const tone =
              given === null
                ? 'border-border bg-surface text-ink hover:border-ink/40'
                : optionIsRight
                  ? 'border-emerald bg-[var(--emerald-soft)] font-semibold text-emerald'
                  : option === given
                    ? 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta'
                    : 'border-border/60 text-ink-muted opacity-65';
            return (
              <button
                key={option}
                type="button"
                disabled={given !== null}
                onClick={() => answer(option)}
                className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-4 text-left font-serif text-base ${tone}`}
              >
                {option}
                {given !== null && optionIsRight && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                {option === given && !optionIsRight && <X className="h-4 w-4 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            answer(typed);
          }}
          className="flex gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            aria-label="Cevabın"
            value={typed}
            disabled={given !== null}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-border bg-bg px-4 font-serif text-lg text-ink focus:border-ink focus:outline-none"
          />
          <button
            type="submit"
            disabled={given !== null}
            className="min-h-12 rounded-xl bg-ink px-4 text-sm font-semibold text-surface disabled:opacity-50"
          >
            Kontrol et
          </button>
        </form>
      )}

      {given !== null && (
        <div
          role="status"
          className={`space-y-3 rounded-2xl border p-4 ${
            isRight ? 'border-emerald/40 bg-[var(--emerald-soft)]' : 'border-terracotta/40 bg-[var(--terracotta-soft)]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${isRight ? 'text-emerald' : 'text-terracotta'}`}>
                {isRight ? 'Doğru' : `Doğru cevap: ${question.answers[0]}`}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink">{question.explanation}</p>
            </div>
            <button
              type="button"
              aria-label="Dinle"
              onClick={() => speakEnglish(question.spoken, { rate: settings.ttsRate, accent: settings.ttsAccent })}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <button
            ref={nextRef}
            type="button"
            onClick={next}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-surface"
          >
            {index + 1 >= round.length ? 'Sonucu gör' : 'Sonraki soru'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
