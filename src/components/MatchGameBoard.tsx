import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, RotateCcw, Trophy, Volume2 } from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { useVocab } from '../context/VocabContext';
import { buildMatchBoard, normalizeEnglishAnswer, type MatchBoard } from '../lib/practiceModes';
import { normalizeTurkish, parseAcceptedMeanings } from '../lib/evaluator';
import { shuffleArray } from '../lib/sessionEngine';
import { speakEnglish } from '../lib/tts';
import { playStampCorrect, playStampWrong } from '../lib/audio';

const PAIRS_PER_ROUND = 6;

export interface MatchGameBoardProps {
  words: VocabWord[];
  /** 'audio' hides the English words: the left column can only be listened to. */
  variant?: 'text' | 'audio';
  /** How many times each pair is asked; every pass is shuffled into new rounds. */
  passes?: number;
  onExit: () => void;
  onRecordMatch: (wordId: string, correct: boolean, responseMs: number) => Promise<void>;
  onReplay: () => void;
  onToast?: (msg: string) => void;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function buildFrozenBoards(words: readonly VocabWord[]): MatchBoard[] {
  const usedEn = new Set<string>();
  const usedTr = new Set<string>();
  const uniqueWords: VocabWord[] = [];

  for (const w of words) {
    if (w.deletedAt) continue;
    const enKey = normalizeEnglishAnswer(w.english);
    const trLabel = parseAcceptedMeanings(w.turkish)[0] ?? w.turkish.trim();
    const trKey = normalizeTurkish(trLabel);
    if (!enKey || !trKey) continue;
    if (usedEn.has(enKey) || usedTr.has(trKey)) continue;
    usedEn.add(enKey);
    usedTr.add(trKey);
    uniqueWords.push(w);
  }

  const out: MatchBoard[] = [];
  for (let i = 0; i < uniqueWords.length; i += PAIRS_PER_ROUND) {
    const chunk = uniqueWords.slice(i, i + PAIRS_PER_ROUND);
    const board = buildMatchBoard(chunk, PAIRS_PER_ROUND);
    if (board.totalPairs > 0) {
      out.push(board);
    }
  }
  return out;
}

export function MatchGameBoard({
  words,
  variant = 'text',
  passes = 1,
  onExit,
  onRecordMatch,
  onReplay,
}: MatchGameBoardProps) {
  const { settings } = useVocab();
  const isAudio = variant === 'audio';
  const speak = (text: string) =>
    speakEnglish(text, { rate: settings.ttsRate, accent: settings.ttsAccent });

  // Freeze round boards once on mount so parent `words` updates after each match
  // never reshuffle or shift items mid-round.
  const [boards] = useState<MatchBoard[]>(() =>
    Array.from({ length: passes }, (_, pass) =>
      buildFrozenBoards(pass === 0 ? words : shuffleArray(words)),
    ).flat(),
  );

  const [roundIdx, setRoundIdx] = useState(0);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(() => new Set());
  const [errorPair, setErrorPair] = useState<{ left: string; right: string } | null>(null);
  const [penalizedIds, setPenalizedIds] = useState<Set<string>>(() => new Set());
  const [totalMatched, setTotalMatched] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [completed, setCompleted] = useState(false);

  const pairStartRef = useRef<number>(Date.now());
  const errorTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const board: MatchBoard = boards[roundIdx] ?? {
    leftItems: [],
    rightItems: [],
    totalPairs: 0,
  };
  const totalPairsAllRounds = useMemo(
    () => boards.reduce((acc, b) => acc + b.totalPairs, 0),
    [boards],
  );

  useEffect(() => {
    if (completed) return;
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [completed]);

  useEffect(() => {
    return () => {
      if (errorTimerRef.current !== null) window.clearTimeout(errorTimerRef.current);
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const wordById = useMemo(() => {
    const map = new Map<string, VocabWord>();
    for (const w of words) map.set(w.id, w);
    return map;
  }, [words]);

  const evaluatePair = async (leftId: string, rightId: string) => {
    const elapsedMs = Math.max(0, Date.now() - pairStartRef.current);

    if (leftId === rightId) {
      playStampCorrect(settings.soundEffects);
      const matchedWord = wordById.get(leftId);
      if (matchedWord && settings.ttsAutoPlay && !isAudio) {
        speakEnglish(matchedWord.english, {
          rate: settings.ttsRate,
          accent: settings.ttsAccent,
        });
      }

      const nextMatched = new Set(matchedIds);
      nextMatched.add(leftId);
      setMatchedIds(nextMatched);
      setSelectedLeft(null);
      setSelectedRight(null);
      setTotalMatched((prev) => prev + 1);
      pairStartRef.current = Date.now();

      await onRecordMatch(leftId, true, elapsedMs);

      if (nextMatched.size >= board.totalPairs) {
        if (advanceTimerRef.current !== null) {
          window.clearTimeout(advanceTimerRef.current);
        }
        advanceTimerRef.current = window.setTimeout(() => {
          if (roundIdx + 1 >= boards.length) {
            setCompleted(true);
          } else {
            setRoundIdx((prev) => prev + 1);
            setMatchedIds(new Set());
            setPenalizedIds(new Set());
            setSelectedLeft(null);
            setSelectedRight(null);
            pairStartRef.current = Date.now();
          }
        }, 420);
      }
    } else {
      playStampWrong(settings.soundEffects);
      setMistakes((prev) => prev + 1);
      setErrorPair({ left: leftId, right: rightId });

      if (!penalizedIds.has(leftId)) {
        const nextPenalized = new Set(penalizedIds);
        nextPenalized.add(leftId);
        setPenalizedIds(nextPenalized);
        await onRecordMatch(leftId, false, elapsedMs);
      }

      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = window.setTimeout(() => {
        setErrorPair(null);
        setSelectedLeft(null);
        setSelectedRight(null);
      }, 450);
    }
  };

  const handleLeftClick = (wordId: string) => {
    if (matchedIds.has(wordId) || errorPair) return;
    if (selectedLeft === wordId) {
      setSelectedLeft(null);
      return;
    }
    setSelectedLeft(wordId);
    if (isAudio) {
      const word = wordById.get(wordId);
      if (word) speak(word.english);
    }
    if (selectedRight) {
      void evaluatePair(wordId, selectedRight);
    }
  };

  const handleRightClick = (wordId: string) => {
    if (matchedIds.has(wordId) || errorPair) return;
    if (selectedRight === wordId) {
      setSelectedRight(null);
      return;
    }
    setSelectedRight(wordId);
    if (selectedLeft) {
      void evaluatePair(selectedLeft, wordId);
    }
  };

  if (board.totalPairs === 0 && !completed) {
    return (
      <section className="paper-card rounded-2xl p-6 text-center space-y-3">
        <p className="font-serif text-lg text-ink">Eşleştirme için yeterli benzersiz kelime yok.</p>
        <button
          type="button"
          onClick={onExit}
          className="rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-surface"
        >
          Filtreye Dön
        </button>
      </section>
    );
  }

  if (completed) {
    const attempts = totalMatched + mistakes;
    const accuracy = attempts > 0 ? Math.round((totalMatched / attempts) * 100) : 100;

    return (
      <section className="paper-card-elevated rounded-3xl p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] text-emerald">
          <Trophy className="h-6 w-6" />
        </div>
        <h2 className="font-serif text-2xl font-semibold text-ink">
          Eşleştirme Tamamlandı
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Süre <strong className="font-mono text-ink">{formatTimer(elapsedSec)}</strong> · Doğruluk{' '}
          <strong className="font-mono text-ink">%{accuracy}</strong>
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-3">
            <p className="font-mono text-2xl font-bold text-emerald">{totalMatched}</p>
            <p className="text-[11px] font-medium text-ink-muted">Eşleşme</p>
          </div>
          <div className="rounded-2xl border border-terracotta/30 bg-[var(--terracotta-soft)] p-3">
            <p className="font-mono text-2xl font-bold text-terracotta">{mistakes}</p>
            <p className="text-[11px] font-medium text-ink-muted">Hata</p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-elevated p-3">
            <p className="font-mono text-2xl font-bold text-ink">{formatTimer(elapsedSec)}</p>
            <p className="text-[11px] font-medium text-ink-muted">Süre</p>
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
          >
            <RotateCcw className="h-4 w-4" />
            Tekrar Oyna
          </button>
          <button
            type="button"
            onClick={onExit}
            className="w-full rounded-2xl border border-border bg-surface-elevated px-4 py-2.5 text-xs font-semibold text-ink"
          >
            Filtreye Dön
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Çık
        </button>

        <span className="font-mono font-semibold text-ink tabular-nums">
          Tur {roundIdx + 1}/{boards.length} · {totalMatched}/{totalPairsAllRounds}
        </span>

        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="text-ink-muted">{formatTimer(elapsedSec)}</span>
          <span className="text-terracotta">-{mistakes}</span>
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
        <div
          className="h-full rounded-full bg-emerald transition-all duration-300"
          style={{
            width: `${
              totalPairsAllRounds > 0
                ? Math.round((totalMatched / totalPairsAllRounds) * 100)
                : 0
            }%`,
          }}
        />
      </div>

      <div className="paper-card-elevated rounded-3xl p-4 sm:p-5 space-y-3">
        <p className="text-center text-xs text-ink-muted">
          {isAudio
            ? 'Soldaki sese dokunup dinle, sağdaki doğru Türkçe karşılığıyla eşleştir.'
            : 'Soldaki İngilizce kelimeyi sağdaki doğru Türkçe karşılığıyla eşleştir.'}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Left column: English */}
          <div className="min-w-0 space-y-2">
            <p className="text-center font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              {isAudio ? 'Ses' : 'İngilizce'}
            </p>
            {board.leftItems.map((item, itemIdx) => {
              const isMatched = matchedIds.has(item.wordId);
              const isSelected = selectedLeft === item.wordId;
              const isError = errorPair?.left === item.wordId;

              return (
                <button
                  key={`en-${item.wordId}`}
                  type="button"
                  disabled={isMatched}
                  onClick={() => handleLeftClick(item.wordId)}
                  className={[
                    'flex min-h-[54px] w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3 py-2.5 text-left font-serif text-sm font-medium transition-all break-words cursor-pointer',
                    isMatched
                      ? 'border-emerald/75 bg-[var(--emerald-soft)] text-emerald font-semibold cursor-default'
                      : isError
                        ? 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta'
                        : isSelected
                          ? 'border-ink bg-ink text-surface shadow-sm'
                          : 'border-border bg-bg text-ink hover:border-ink/40 active:scale-[0.98]',
                  ].join(' ')}
                >
                  <span className="min-w-0 flex-1 leading-snug">
                    {isAudio && !isMatched ? `Ses ${itemIdx + 1}` : item.text}
                  </span>
                  {isMatched ? (
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  ) : isAudio ? (
                    <Volume2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <span
                      role="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        speakEnglish(item.text, {
                          rate: settings.ttsRate,
                          accent: settings.ttsAccent,
                        });
                      }}
                      aria-label={`${item.text} dinle`}
                      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                        isSelected
                          ? 'text-surface/85 hover:bg-surface/15'
                          : 'text-ink-muted hover:bg-surface-elevated hover:text-ink'
                      }`}
                    >
                      <Volume2 className="h-3 w-3" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right column: Turkish */}
          <div className="min-w-0 space-y-2">
            <p className="text-center font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Türkçe
            </p>
            {board.rightItems.map((item) => {
              const isMatched = matchedIds.has(item.wordId);
              const isSelected = selectedRight === item.wordId;
              const isError = errorPair?.right === item.wordId;

              return (
                <button
                  key={`tr-${item.wordId}`}
                  type="button"
                  disabled={isMatched}
                  onClick={() => handleRightClick(item.wordId)}
                  className={[
                    'flex min-h-[54px] w-full min-w-0 items-center justify-between gap-1.5 rounded-xl border px-3 py-2.5 text-left font-sans text-xs font-medium transition-all break-words cursor-pointer sm:text-sm',
                    isMatched
                      ? 'border-emerald/75 bg-[var(--emerald-soft)] text-emerald font-semibold cursor-default'
                      : isError
                        ? 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta'
                        : isSelected
                          ? 'border-ink bg-ink text-surface shadow-sm'
                          : 'border-border bg-bg text-ink hover:border-ink/40 active:scale-[0.98]',
                  ].join(' ')}
                >
                  <span className="min-w-0 flex-1 leading-snug">{item.text}</span>
                  {isMatched && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
