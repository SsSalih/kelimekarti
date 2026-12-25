import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  Lightbulb,
  ArrowRight,
  RotateCcw,
  Zap,
  Droplets,
  Shuffle,
  Check,
  X,
  Trophy,
  Plus,
  SkipForward,
  Sparkles,
  ArrowLeft,
  Compass,
  Flame,
  Image as ImageIcon,
  ImageOff,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import {
  evaluateTurkishAnswer,
  generateProgressiveHint,
  parseAcceptedMeanings,
} from '../lib/evaluator';
import { calculateDecay, getVitalityStyle, isNeedsRefresh } from '../lib/decay';
import { WORD_LEVELS, LEVEL_META, WORD_TYPES, WORD_TYPE_META } from '../lib/levels';
import {
  buildReviewQueue,
  insertStickyRetry,
  computeSprintScore,
  isReviewableWord,
  type ReviewDeckFilter,
} from '../lib/sessionEngine';
import { MASTERY_TARGET_COUNT } from '../lib/mastery';
import {
  DAILY_GOAL_OPTIONS,
  DEFAULT_DAILY_GOAL,
  buildStructuredLearningQueue,
  computeLearningRoadmap,
} from '../lib/roadmap';
import type { RecordReviewOutcome } from '../types/contracts';
import { speakEnglish } from '../lib/tts';
import {
  playCardFlip,
  playStampCorrect,
  playStampWrong,
  playSprintTick,
  playHintClick,
} from '../lib/audio';
import { LevelBadge, WordTypeBadge } from './TagBadge';
import { WordIllustration } from './WordIllustration';
import type { EvaluationOutcome, VocabWord, WordLevel, WordType } from '../types/vocab';

interface ReviewViewProps {
  initialFilter?: ReviewDeckFilter;
  initialLevel?: WordLevel | 'all';
  initialWordType?: WordType | 'all';
  onAddClick: () => void;
  onToast: (msg: string) => void;
}

type UiMode = 'classic' | 'sprint' | 'decay_refresh';

interface SessionSummary {
  exact: number;
  close: number;
  wrong: number;
  movedToKnown: number;
  movedToLearning: number;
  wrongWordIds: string[];
}

interface SprintFlash {
  kind: 'correct' | 'wrong';
  text: string;
  sub?: string;
}

const SPRINT_BEST_KEY = 'murekkep_sprint_best';
const SPRINT_DURATION_SEC = 60;

const DECK_FILTERS: Array<{ id: ReviewDeckFilter; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'notebook', label: 'Kelime Defterim' },
  { id: 'learning', label: 'Öğrenilecekler' },
  { id: 'known', label: 'Öğrenilenler' },
  { id: 'decay', label: 'Solanlar' },
  { id: 'new', label: 'Yeni' },
];

function readSprintBest(): number {
  try {
    const raw = window.localStorage.getItem(SPRINT_BEST_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function writeSprintBest(score: number): void {
  try {
    window.localStorage.setItem(SPRINT_BEST_KEY, String(Math.floor(score)));
  } catch {
    // ignore storage errors
  }
}

export function ReviewView({
  initialFilter = 'all',
  initialLevel = 'all',
  initialWordType = 'all',
  onAddClick,
  onToast,
}: ReviewViewProps) {
  const { words, reviewLogs, settings, recordReview, promoteWordToKnown, updateSettings } =
    useVocab();

  const dailyGoal = settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL;
  const [uiMode, setUiMode] = useState<UiMode>(
    initialFilter === 'decay' ? 'decay_refresh' : 'classic'
  );
  const [selectedFilter, setSelectedFilter] = useState<ReviewDeckFilter>(initialFilter);
  const [selectedLevel, setSelectedLevel] = useState<WordLevel | 'all'>(initialLevel);
  const [selectedWordType, setSelectedWordType] = useState<WordType | 'all'>(initialWordType);
  const [sessionLimit, setSessionLimit] = useState<number>(dailyGoal);
  const [showImageCue, setShowImageCue] = useState(true);

  // Sync mode/filter/level/wordType when parent navigates with specific initial props
  useEffect(() => {
    setSelectedFilter(initialFilter);
    setSelectedLevel(initialLevel);
    setSelectedWordType(initialWordType);
    if (initialFilter === 'decay') {
      setUiMode('decay_refresh');
      setSessionPhase('idle');
    } else if (
      initialFilter !== 'all' ||
      initialLevel !== 'all' ||
      initialWordType !== 'all'
    ) {
      setUiMode('classic');
      setSessionPhase('idle');
    }
  }, [initialFilter, initialLevel, initialWordType]);

  // --- Classic / Decay Refresh State ---
  const [sessionPhase, setSessionPhase] = useState<'idle' | 'active' | 'summary'>('idle');
  const [queue, setQueue] = useState<string[]>([]);
  const [stickyFlags, setStickyFlags] = useState<boolean[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [retryCounts, setRetryCounts] = useState<Record<string, number>>({});
  const [inputValue, setInputValue] = useState('');
  const [hintStep, setHintStep] = useState(0);
  const [verdict, setVerdict] = useState<EvaluationOutcome | null>(null);
  const [lastReviewMeta, setLastReviewMeta] = useState<RecordReviewOutcome | null>(null);
  const [stickyScheduled, setStickyScheduled] = useState(false);
  const [promotedCurrent, setPromotedCurrent] = useState(false);
  const [summary, setSummary] = useState<SessionSummary>({
    exact: 0,
    close: 0,
    wrong: 0,
    movedToKnown: 0,
    movedToLearning: 0,
    wrongWordIds: [],
  });
  const cardStartTimeRef = useRef<number>(Date.now());
  const inputRef = useRef<HTMLInputElement>(null);

  // --- Sprint State ---
  const [sprintPhase, setSprintPhase] = useState<'idle' | 'active' | 'summary'>('idle');
  const [sprintQueue, setSprintQueue] = useState<string[]>([]);
  const [sprintIndex, setSprintIndex] = useState(0);
  const [sprintTimeLeft, setSprintTimeLeft] = useState(SPRINT_DURATION_SEC);
  const [sprintScore, setSprintScore] = useState(0);
  const [sprintStreak, setSprintStreak] = useState(0);
  const [sprintBest, setSprintBest] = useState<number>(() => readSprintBest());
  const [sprintNewRecord, setSprintNewRecord] = useState(false);
  const [sprintInput, setSprintInput] = useState('');
  const [sprintAnswered, setSprintAnswered] = useState(0);
  const [sprintCorrect, setSprintCorrect] = useState(0);
  const [sprintMissed, setSprintMissed] = useState<VocabWord[]>([]);
  const [sprintFlash, setSprintFlash] = useState<SprintFlash | null>(null);
  const sprintCardStartRef = useRef<number>(Date.now());
  const sprintInputRef = useRef<HTMLInputElement>(null);
  const sprintFlashTimerRef = useRef<number | null>(null);

  const wordMap = useMemo(() => {
    const map = new Map<string, VocabWord>();
    for (const w of words) map.set(w.id, w);
    return map;
  }, [words]);

  const matchesFilter = useCallback(
    (w: VocabWord, filter: ReviewDeckFilter) => {
      if (filter === 'notebook') return Boolean(w.inNotebook);
      if (filter === 'learning') return w.status === 'learning';
      if (filter === 'known') return w.status === 'known';
      if (filter === 'decay') return isNeedsRefresh(w, settings.decayHalfLifeDays);
      if (filter === 'new') return w.status === 'new';
      return true;
    },
    [settings.decayHalfLifeDays]
  );

  const reviewableWords = useMemo(
    () => words.filter((w) => isReviewableWord(w)),
    [words]
  );

  const roadmap = useMemo(
    () => computeLearningRoadmap(words, reviewLogs, dailyGoal),
    [words, reviewLogs, dailyGoal]
  );

  const filterCounts = useMemo(() => {
    const scoped = reviewableWords.filter((w) => {
      if (selectedLevel !== 'all' && w.level !== selectedLevel) return false;
      if (selectedWordType !== 'all' && w.wordType !== selectedWordType) return false;
      return true;
    });
    let notebook = 0;
    let learning = 0;
    let known = 0;
    let decay = 0;
    let freshNew = 0;
    for (const w of scoped) {
      if (w.inNotebook) notebook += 1;
      if (w.status === 'learning') learning += 1;
      else if (w.status === 'known') {
        known += 1;
        if (isNeedsRefresh(w, settings.decayHalfLifeDays)) decay += 1;
      } else {
        freshNew += 1;
      }
    }
    return {
      all: scoped.length,
      notebook,
      learning,
      known,
      decay,
      new: freshNew,
    };
  }, [reviewableWords, selectedLevel, selectedWordType, settings.decayHalfLifeDays]);

  const levelCounts = useMemo(() => {
    const targetFilter: ReviewDeckFilter = uiMode === 'decay_refresh' ? 'decay' : selectedFilter;
    const map: Record<WordLevel | 'all', number> = {
      all: 0,
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
    };
    for (const w of reviewableWords) {
      if (!matchesFilter(w, targetFilter)) continue;
      if (selectedWordType !== 'all' && w.wordType !== selectedWordType) continue;
      map.all += 1;
      if (w.level) map[w.level] += 1;
    }
    return map;
  }, [reviewableWords, uiMode, selectedFilter, selectedWordType, matchesFilter]);

  const wordTypeCounts = useMemo(() => {
    const targetFilter: ReviewDeckFilter = uiMode === 'decay_refresh' ? 'decay' : selectedFilter;
    const map: Record<WordType | 'all', number> = {
      all: 0,
      term: 0,
      adjective: 0,
      verb: 0,
    };
    for (const w of reviewableWords) {
      if (!matchesFilter(w, targetFilter)) continue;
      if (selectedLevel !== 'all' && w.level !== selectedLevel) continue;
      map.all += 1;
      if (w.wordType) map[w.wordType] += 1;
    }
    return map;
  }, [reviewableWords, uiMode, selectedFilter, selectedLevel, matchesFilter]);

  const currentWord = sessionPhase === 'active' ? wordMap.get(queue[currentIndex]) ?? null : null;
  const currentIsSticky = Boolean(stickyFlags[currentIndex]);
  const currentDecay = useMemo(
    () => (currentWord ? calculateDecay(currentWord, settings.decayHalfLifeDays) : null),
    [currentWord, settings.decayHalfLifeDays]
  );
  const currentVitalityStyle = useMemo(
    () => (currentDecay ? getVitalityStyle(currentDecay) : null),
    [currentDecay]
  );

  const currentSprintWord =
    sprintPhase === 'active' && sprintQueue.length > 0
      ? wordMap.get(sprintQueue[sprintIndex % sprintQueue.length]) ?? null
      : null;

  // Start a classic or decay_refresh session
  const startSession = useCallback(
    (customIds?: string[], overrideFilter?: ReviewDeckFilter) => {
      const targetFilter =
        overrideFilter ?? (uiMode === 'decay_refresh' ? 'decay' : selectedFilter);
      const rawIds =
        customIds ??
        buildStructuredLearningQueue(reviewableWords, {
          filter: targetFilter,
          level: selectedLevel,
          wordType: selectedWordType,
          baseHalfLifeDays: settings.decayHalfLifeDays,
          limit: sessionLimit > 0 ? sessionLimit : undefined,
        });
      const ids = rawIds;
      if (ids.length === 0) {
        onToast('Bu filtrede çalışılacak kelime bulunamadı');
        return;
      }
      setQueue(ids);
      setStickyFlags(ids.map(() => false));
      setCurrentIndex(0);
      setRetryCounts({});
      setInputValue('');
      setHintStep(0);
      setVerdict(null);
      setLastReviewMeta(null);
      setStickyScheduled(false);
      setPromotedCurrent(false);
      setSummary({
        exact: 0,
        close: 0,
        wrong: 0,
        movedToKnown: 0,
        movedToLearning: 0,
        wrongWordIds: [],
      });
      setSessionPhase('active');
      cardStartTimeRef.current = Date.now();
    },
    [
      uiMode,
      selectedFilter,
      selectedLevel,
      selectedWordType,
      sessionLimit,
      reviewableWords,
      settings.decayHalfLifeDays,
      onToast,
    ]
  );

  const startStructuredDailySession = useCallback(() => {
    const targetLevelNode = roadmap.levels.find((n) => n.level === roadmap.currentLevel);
    const available = targetLevelNode?.remainingWords ?? 0;
    const batchCount = roadmap.daily.goalMet
      ? Math.min(roadmap.daily.dailyGoal, Math.max(0, available))
      : Math.min(roadmap.daily.remainingToday, Math.max(0, available));

    if (batchCount === 0) {
      onToast(`${roadmap.currentLevel} seviyesinde tamamlanmamış kelime kalmadı!`);
      return;
    }

    const ids = buildStructuredLearningQueue(reviewableWords, {
      filter: 'learning',
      level: roadmap.currentLevel,
      baseHalfLifeDays: settings.decayHalfLifeDays,
      limit: batchCount,
    });
    startSession(ids, 'learning');
  }, [roadmap, reviewableWords, settings.decayHalfLifeDays, startSession, onToast]);

  // Auto-play TTS & focus input on new active card
  useEffect(() => {
    if (sessionPhase !== 'active' || !currentWord || verdict !== null) return;
    cardStartTimeRef.current = Date.now();
    if (settings.ttsAutoPlay) {
      speakEnglish(currentWord.english, {
        rate: settings.ttsRate,
        accent: settings.ttsAccent,
      });
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [sessionPhase, currentIndex, currentWord, verdict, settings.ttsAutoPlay, settings.ttsRate, settings.ttsAccent]);

  const handleNextCard = useCallback(() => {
    playCardFlip(settings.soundEffects);
    if (currentIndex + 1 >= queue.length) {
      setSessionPhase('summary');
      return;
    }
    setCurrentIndex((prev) => prev + 1);
    setInputValue('');
    setHintStep(0);
    setVerdict(null);
    setLastReviewMeta(null);
    setStickyScheduled(false);
    setPromotedCurrent(false);
  }, [currentIndex, queue.length, settings.soundEffects]);

  // Allow Enter key anywhere after verdict to advance effortlessly
  useEffect(() => {
    if (sessionPhase !== 'active' || verdict === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'BUTTON' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleNextCard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sessionPhase, verdict, handleNextCard]);

  const processAnswer = useCallback(
    async (rawAnswer: string, forceSkip = false) => {
      if (!currentWord || verdict !== null) return;
      const responseMs = Math.max(0, Date.now() - cardStartTimeRef.current);
      const outcome: EvaluationOutcome = forceSkip
        ? {
            result: 'wrong',
            acceptedMeanings: parseAcceptedMeanings(currentWord.turkish),
            distance: Infinity,
            note: 'Gösterildi',
          }
        : evaluateTurkishAnswer(rawAnswer, currentWord.turkish, settings.fuzzyTolerance);

      // Treat empty non-skip submit gently by focusing input
      if (!forceSkip && outcome.result === 'skipped') {
        inputRef.current?.focus();
        return;
      }

      const isCorrect = outcome.result === 'exact' || outcome.result === 'close';
      setVerdict(outcome);
      playCardFlip(settings.soundEffects);

      if (isCorrect) {
        playStampCorrect(settings.soundEffects);
      } else {
        playStampWrong(settings.soundEffects);
      }

      const modeForLog =
        uiMode === 'decay_refresh' ? 'decay_refresh' : currentIsSticky ? 'sticky' : 'classic';

      const outcomeMeta = await recordReview({
        wordId: currentWord.id,
        mode: modeForLog,
        userAnswer: forceSkip ? '' : rawAnswer.trim(),
        result: outcome.result,
        hintCount: hintStep,
        responseMs,
        isStickyRetry: currentIsSticky,
      });
      setLastReviewMeta(outcomeMeta);

      let scheduled = false;
      if (!isCorrect && settings.stickyRetryEnabled) {
        const prevRetries = retryCounts[currentWord.id] ?? 0;
        if (prevRetries < 2) {
          const nextQueue = insertStickyRetry(queue, currentIndex, currentWord.id);
          // Find where the extra occurrence was inserted so stickyFlags mirrors queue cleanly
          let insertedAt = nextQueue.length - 1;
          for (let i = currentIndex + 1; i < queue.length; i++) {
            if (nextQueue[i] !== queue[i]) {
              insertedAt = i;
              break;
            }
          }
          const nextFlags = [...stickyFlags];
          nextFlags.splice(insertedAt, 0, true);
          setQueue(nextQueue);
          setStickyFlags(nextFlags);
          setRetryCounts((prev) => ({ ...prev, [currentWord.id]: prevRetries + 1 }));
          scheduled = true;
        }
      }
      setStickyScheduled(scheduled);

      setSummary((prev) => ({
        exact: prev.exact + (outcome.result === 'exact' ? 1 : 0),
        close: prev.close + (outcome.result === 'close' ? 1 : 0),
        wrong: prev.wrong + (isCorrect ? 0 : 1),
        movedToKnown: prev.movedToKnown + (outcomeMeta.movedToKnown ? 1 : 0),
        movedToLearning: prev.movedToLearning + (isCorrect ? 0 : 1),
        wrongWordIds:
          !isCorrect && !prev.wrongWordIds.includes(currentWord.id)
            ? [...prev.wrongWordIds, currentWord.id]
            : prev.wrongWordIds,
      }));
    },
    [
      currentWord,
      verdict,
      settings.fuzzyTolerance,
      settings.soundEffects,
      settings.stickyRetryEnabled,
      uiMode,
      currentIsSticky,
      recordReview,
      hintStep,
      retryCounts,
      queue,
      currentIndex,
      stickyFlags,
    ]
  );

  const handleRevealHint = () => {
    if (!currentWord) return;
    playHintClick(settings.soundEffects);
    setHintStep((prev) => Math.min(4, prev + 1));
  };

  const handlePromote = async () => {
    if (!currentWord || promotedCurrent) return;
    await promoteWordToKnown(currentWord.id);
    setPromotedCurrent(true);
    setSummary((prev) => ({ ...prev, movedToKnown: prev.movedToKnown + 1 }));
    playStampCorrect(settings.soundEffects);
    onToast(`“${currentWord.english}” Öğrenilenlere aktarıldı`);
  };

  // --- Sprint Logic ---
  const showFlash = useCallback((flash: SprintFlash) => {
    if (sprintFlashTimerRef.current) {
      window.clearTimeout(sprintFlashTimerRef.current);
    }
    setSprintFlash(flash);
    sprintFlashTimerRef.current = window.setTimeout(() => {
      setSprintFlash(null);
    }, 900);
  }, []);

  useEffect(() => {
    return () => {
      if (sprintFlashTimerRef.current) {
        window.clearTimeout(sprintFlashTimerRef.current);
      }
    };
  }, []);

  const startSprint = () => {
    const ids = buildReviewQueue(reviewableWords, 'all', settings.decayHalfLifeDays);
    if (ids.length === 0) {
      onToast('Sprint için önce en az bir kelime ekle');
      return;
    }
    setSprintQueue(ids);
    setSprintIndex(0);
    setSprintTimeLeft(SPRINT_DURATION_SEC);
    setSprintScore(0);
    setSprintStreak(0);
    setSprintNewRecord(false);
    setSprintInput('');
    setSprintAnswered(0);
    setSprintCorrect(0);
    setSprintMissed([]);
    setSprintFlash(null);
    setSprintPhase('active');
    sprintCardStartRef.current = Date.now();
    window.setTimeout(() => sprintInputRef.current?.focus(), 60);
  };

  // Countdown timer for Sprint
  useEffect(() => {
    if (sprintPhase !== 'active') return;
    const interval = window.setInterval(() => {
      setSprintTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        const next = prev - 1;
        if (next <= 10) {
          playSprintTick(settings.soundEffects);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [sprintPhase, settings.soundEffects]);

  // End sprint cleanly when timer hits 0
  useEffect(() => {
    if (sprintPhase !== 'active' || sprintTimeLeft > 0) return;
    setSprintPhase('summary');
    if (sprintScore > sprintBest) {
      setSprintBest(sprintScore);
      setSprintNewRecord(true);
      writeSprintBest(sprintScore);
      playStampCorrect(settings.soundEffects);
    }
  }, [sprintTimeLeft, sprintPhase, sprintScore, sprintBest, settings.soundEffects]);

  const handleSprintSubmit = async (isPass = false) => {
    if (!currentSprintWord || sprintPhase !== 'active') return;
    const raw = sprintInput.trim();
    if (!isPass && !raw) {
      sprintInputRef.current?.focus();
      return;
    }

    const responseMs = Math.max(0, Date.now() - sprintCardStartRef.current);
    const outcome = isPass
      ? { result: 'wrong' as const, acceptedMeanings: parseAcceptedMeanings(currentSprintWord.turkish), distance: Infinity }
      : evaluateTurkishAnswer(raw, currentSprintWord.turkish, settings.fuzzyTolerance);

    const isCorrect = outcome.result === 'exact' || outcome.result === 'close';

    setSprintAnswered((n) => n + 1);
    setSprintInput('');
    setSprintIndex((n) => n + 1);
    sprintCardStartRef.current = Date.now();

    if (isCorrect) {
      const nextStreak = sprintStreak + 1;
      const { points, multiplier } = computeSprintScore(nextStreak, responseMs);
      setSprintStreak(nextStreak);
      setSprintCorrect((c) => c + 1);
      setSprintScore((s) => s + points);
      playStampCorrect(settings.soundEffects);
      showFlash({
        kind: 'correct',
        text: `+${points}`,
        sub: multiplier > 1 ? `Kombo x${multiplier}` : currentSprintWord.turkish,
      });
      await recordReview({
        wordId: currentSprintWord.id,
        mode: 'sprint',
        userAnswer: raw,
        result: outcome.result,
        hintCount: 0,
        responseMs,
      });
    } else {
      setSprintStreak(0);
      setSprintMissed((prev) =>
        prev.some((w) => w.id === currentSprintWord.id) ? prev : [...prev, currentSprintWord]
      );
      playStampWrong(settings.soundEffects);
      showFlash({
        kind: 'wrong',
        text: isPass ? 'Pas geçildi' : 'Yanlış',
        sub: `${currentSprintWord.english} → ${parseAcceptedMeanings(currentSprintWord.turkish)[0] ?? currentSprintWord.turkish}`,
      });
      await recordReview({
        wordId: currentSprintWord.id,
        mode: 'sprint',
        userAnswer: isPass ? '' : raw,
        result: 'wrong',
        hintCount: 0,
        responseMs,
      });
    }

    sprintInputRef.current?.focus();
  };

  const handleModeSwitch = (mode: UiMode) => {
    setUiMode(mode);
    setSessionPhase('idle');
    setSprintPhase('idle');
    if (mode === 'decay_refresh') {
      setSelectedFilter('decay');
      setSelectedLevel('all');
    } else if (mode === 'classic' && selectedFilter === 'decay') {
      setSelectedFilter('all');
    }
  };

  // --- Empty deck state ---
  if (words.length === 0) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 md:space-y-5">
        <header className="pt-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
            Pratik Masası
          </p>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
            Tekrar &amp; Test
          </h1>
        </header>
        <div className="paper-card flex flex-col items-center rounded-2xl px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-elevated text-ink-muted">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-ink">
            Masada henüz kart yok
          </h2>
          <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-ink-muted">
            Yazım pratiği, 60 sn sprint ve mürekkep tazeleme modları için önce birkaç kelime ekle.
          </p>
          <button
            type="button"
            onClick={onAddClick}
            className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-surface transition-transform active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            İlk Kelimeni Ekle
          </button>
        </div>
      </div>
    );
  }

  const activeDeckFilter: ReviewDeckFilter = uiMode === 'decay_refresh' ? 'decay' : selectedFilter;
  const activeDeckCount = filterCounts[activeDeckFilter];
  const progressPct = queue.length > 0 ? Math.round(((currentIndex + 1) / queue.length) * 100) : 0;
  const sprintCombo = Math.min(5, 1 + Math.floor(sprintStreak / 2));
  const sprintProgressPct = (sprintTimeLeft / SPRINT_DURATION_SEC) * 100;
  const sessionTotal = summary.exact + summary.close + summary.wrong;
  const sessionAccuracy =
    sessionTotal > 0 ? Math.round(((summary.exact + summary.close) / sessionTotal) * 100) : 0;
  const sprintAccuracy =
    sprintAnswered > 0 ? Math.round((sprintCorrect / sprintAnswered) * 100) : 0;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 md:space-y-5">
      <header className="pt-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
          Pratik Masası
        </p>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
          Tekrar &amp; Test
        </h1>
      </header>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-surface-elevated p-1">
        {(
          [
            { id: 'classic', label: 'Sıralı Eğitim', icon: Compass },
            { id: 'sprint', label: '60 sn Sprint', icon: Zap },
            { id: 'decay_refresh', label: 'Mürekkep Tazele', icon: Droplets },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = uiMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleModeSwitch(tab.id)}
              className={[
                'flex flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] font-semibold transition-all',
                active
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink',
              ].join(' ')}
            >
              <Icon
                className={[
                  'h-4 w-4',
                  active && tab.id === 'decay_refresh'
                    ? 'text-amber'
                    : active && tab.id === 'sprint'
                      ? 'text-terracotta'
                      : active
                        ? 'text-emerald'
                        : '',
                ].join(' ')}
              />
              <span className="leading-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================== CLASSIC & DECAY REFRESH ================== */}
      {uiMode !== 'sprint' && sessionPhase === 'idle' && (
        <div className="space-y-4">
        {uiMode === 'classic' && (
          <section className="paper-card rounded-2xl p-4 sm:p-5 space-y-4">
            {/* Daily Goal Header & Progress */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-terracotta">
                    Öğrenme Yol Haritası
                  </p>
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    Bugünkü Hedef: {roadmap.daily.todayCompleted} / {roadmap.daily.dailyGoal} kelime
                  </h2>
                </div>
                {roadmap.daily.streakDays > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber/40 bg-[var(--amber-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-amber">
                    <Flame className="h-3.5 w-3.5" />
                    {roadmap.daily.streakDays} gün
                  </span>
                )}
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                <div
                  className="h-full rounded-full bg-emerald transition-all duration-300"
                  style={{ width: `${roadmap.daily.percent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-ink-muted">
                  {roadmap.daily.goalMet
                    ? 'Harika! Günlük hedefini tamamladın — istersen ekstra çalışabilirsin.'
                    : `Hedefini tamamlamak için ${roadmap.daily.remainingToday} kelime kaldı.`}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                    Hedef:
                  </span>
                  {DAILY_GOAL_OPTIONS.map((goal) => {
                    const active = dailyGoal === goal;
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => {
                          void updateSettings({ dailyGoalWords: goal });
                          setSessionLimit(goal);
                        }}
                        className={[
                          'rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold transition-colors cursor-pointer',
                          active
                            ? 'border-ink bg-ink text-surface'
                            : 'border-border bg-surface-elevated text-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        {goal}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* A1 -> C2 Roadmap Grid */}
            <div className="border-t border-border/70 pt-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  A1 → C2 Öğrenme Eğrisi
                </p>
                <span className="font-mono text-[10.5px] text-ink-muted tabular-nums">
                  {roadmap.totalKnown} / {roadmap.totalWords} (%{roadmap.overallPercent})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {roadmap.levels.map((node) => {
                  const meta = LEVEL_META[node.level];
                  const isSelected = selectedLevel === node.level;
                  const stateLabel =
                    node.state === 'completed'
                      ? 'Tamamlandı ✓'
                      : node.state === 'current'
                        ? 'Aktif'
                        : 'Sıradaki';
                  const stateClass =
                    node.state === 'completed'
                      ? 'text-emerald'
                      : node.state === 'current'
                        ? 'text-terracotta'
                        : 'text-ink-muted';

                  return (
                    <button
                      key={node.level}
                      type="button"
                      onClick={() => {
                        setSelectedLevel(node.level);
                        setSelectedFilter('learning');
                      }}
                      className={[
                        'flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] cursor-pointer',
                        isSelected
                          ? 'border-ink bg-surface-elevated shadow-sm'
                          : node.state === 'current'
                            ? 'border-terracotta/45 bg-[var(--terracotta-soft)]/50 hover:border-terracotta/70'
                            : node.state === 'completed'
                              ? 'border-emerald/40 bg-[var(--emerald-soft)]/45 hover:border-emerald/70'
                              : 'border-border bg-bg/60 hover:border-ink/30',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink">
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {node.level}
                        </span>
                        <span className={`font-sans text-[10px] font-semibold ${stateClass}`}>
                          {stateLabel}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            node.state === 'completed' ? 'bg-emerald' : meta.dotClass
                          }`}
                          style={{ width: `${node.percent}%` }}
                        />
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                        {node.knownWords}/{node.totalWords}
                        {node.inProgressWords > 0 ? ` · ${node.inProgressWords} sürüyor` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Daily Study CTA */}
            {(() => {
              const currentNode = roadmap.levels.find((n) => n.level === roadmap.currentLevel);
              const remainingInLevel = currentNode?.remainingWords ?? 0;
              const batchCount = roadmap.daily.goalMet
                ? Math.min(roadmap.daily.dailyGoal, remainingInLevel)
                : Math.min(roadmap.daily.remainingToday, remainingInLevel);
              return (
                <button
                  type="button"
                  disabled={batchCount === 0}
                  onClick={startStructuredDailySession}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-terracotta px-4 py-3 text-sm font-semibold text-[#FFFDF8] shadow-sm transition-all hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Compass className="h-4 w-4" />
                  <span>
                    {batchCount === 0
                      ? 'Tüm seviyeler tamamlandı!'
                      : roadmap.daily.goalMet
                        ? `Ekstra Çalış (${roadmap.currentLevel} · ${batchCount} kelime)`
                        : `Günlük Hedefe Başla (${roadmap.currentLevel} · ${batchCount} kelime)`}
                  </span>
                </button>
              );
            })()}
          </section>
        )}

        <section className="paper-card rounded-2xl p-5">
          {uiMode === 'classic' ? (
            <>
              <h2 className="font-serif text-lg font-semibold text-ink">
                Sıralı Pratik &amp; Özel Filtreler
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Kelimeler A1→C2 sırasıyla, yarım kalanlar öncelikli ve yeni eklenenler aktif
                seviyenin sonunda gelecek şekilde gelir. Akıllı tolerans{' '}
                {settings.fuzzyTolerance ? 'açık' : 'kapalı'}, yapışkan tekrar{' '}
                {settings.stickyRetryEnabled ? 'açık' : 'kapalı'}.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {DECK_FILTERS.map((f) => {
                  const count = filterCounts[f.id];
                  const active = selectedFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFilter(f.id)}
                      className={[
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                        active
                          ? 'border-ink bg-ink text-surface'
                          : 'border-border bg-surface-elevated text-ink hover:border-ink/40',
                      ].join(' ')}
                    >
                      <span>{f.label}</span>
                      <span
                        className={[
                          'rounded-full px-1.5 py-0.5 font-mono text-[10px]',
                          active ? 'bg-surface/20 text-surface' : 'bg-surface text-ink-muted',
                        ].join(' ')}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 border-t border-border/70 pt-3.5">
                <p className="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Seviye
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedLevel('all')}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                      selectedLevel === 'all'
                        ? 'border-ink bg-ink text-surface'
                        : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/40 hover:text-ink',
                    ].join(' ')}
                  >
                    <span>Tümü</span>
                    <span
                      className={[
                        'rounded-full px-1.5 py-0.5 font-mono text-[10px]',
                        selectedLevel === 'all'
                          ? 'bg-surface/20 text-surface'
                          : 'bg-surface text-ink-muted',
                      ].join(' ')}
                    >
                      {levelCounts.all}
                    </span>
                  </button>

                  {WORD_LEVELS.map((level) => {
                    const meta = LEVEL_META[level];
                    const active = selectedLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() =>
                          setSelectedLevel((prev) => (prev === level ? 'all' : level))
                        }
                        title={`${level} · ${meta.title}`}
                        className={[
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold transition-colors cursor-pointer',
                          active
                            ? 'border-ink bg-ink text-surface'
                            : `${meta.badgeClass} hover:brightness-95`,
                        ].join(' ')}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-surface' : meta.dotClass}`}
                        />
                        <span>{level}</span>
                        <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                          {levelCounts[level]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* WordType Subgroup Filter */}
              <div className="mt-3.5 border-t border-border/70 pt-3.5">
                <p className="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Alt Grup (Tür)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedWordType('all')}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer',
                      selectedWordType === 'all'
                        ? 'border-ink bg-ink text-surface'
                        : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/40 hover:text-ink',
                    ].join(' ')}
                  >
                    <span>Tümü</span>
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                      {wordTypeCounts.all}
                    </span>
                  </button>
                  {WORD_TYPES.map((wt) => {
                    const meta = WORD_TYPE_META[wt];
                    const active = selectedWordType === wt;
                    return (
                      <button
                        key={wt}
                        type="button"
                        onClick={() =>
                          setSelectedWordType((prev) => (prev === wt ? 'all' : wt))
                        }
                        className={[
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                          active
                            ? 'border-ink bg-ink text-surface'
                            : `${meta.badgeClass} hover:brightness-95`,
                        ].join(' ')}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-surface' : meta.dotClass}`}
                        />
                        <span>{meta.pluralLabel}</span>
                        <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums">
                          {wordTypeCounts[wt]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Session Length Picker */}
              <div className="mt-3.5 border-t border-border/70 pt-3.5 flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Seans Uzunluğu
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { value: dailyGoal, label: `Günlük (${dailyGoal})` },
                    { value: 15, label: '15 kart' },
                    { value: 30, label: '30 kart' },
                    { value: 0, label: 'Tümü' },
                  ]
                    .filter((opt, idx, arr) => arr.findIndex((o) => o.value === opt.value) === idx)
                    .map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSessionLimit(opt.value)}
                      className={[
                        'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                        sessionLimit === opt.value
                          ? 'border-ink bg-ink text-surface'
                          : 'border-border bg-surface-elevated text-ink-muted hover:text-ink',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber/35 bg-[var(--amber-soft)] text-amber">
                  <Droplets className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    Mürekkep Tazele
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {settings.decayHalfLifeDays} günlük yarı ömre göre canlılığı %45’in altına düşen
                    bilinen kelimeler burada toplanır. Yeniden hatırladığında mürekkebi tazelenir.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated px-3.5 py-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-ink-muted">
                    Tazelenmeyi bekleyen
                  </span>
                  {selectedLevel !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedLevel('all')}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-ink hover:border-ink/40 cursor-pointer"
                      title="Seviye filtresini temizle"
                    >
                      {selectedLevel} ×
                    </button>
                  )}
                </div>
                <span className="font-mono text-lg font-semibold text-amber">
                  {filterCounts.decay} kelime
                </span>
              </div>
            </>
          )}

          <button
            type="button"
            disabled={activeDeckCount === 0}
            onClick={() => startSession()}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-surface transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Compass className="h-4 w-4" />
            {activeDeckCount > 0
              ? `Sıralı Başlat (${
                  sessionLimit > 0 ? Math.min(activeDeckCount, sessionLimit) : activeDeckCount
                })`
              : uiMode === 'decay_refresh'
                ? 'Solan kelime yok — her şey canlı!'
                : 'Bu filtrede kelime yok'}
          </button>
        </section>
        </div>
      )}

      {uiMode !== 'sprint' && sessionPhase === 'active' && currentWord && currentDecay && currentVitalityStyle && (
        <section className="space-y-3">
          {/* Top progress bar */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSessionPhase('idle')}
              className="inline-flex items-center gap-1 font-medium text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Çık
            </button>

            <span className="font-mono font-semibold text-ink">
              {currentIndex + 1} / {queue.length}
            </span>

            <div className="flex items-center gap-2 font-mono text-[11px]">
              <span className="text-emerald">+{summary.exact + summary.close}</span>
              <span className="text-terracotta">-{summary.wrong}</span>
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="h-full rounded-full bg-ink transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Sticky retry banner */}
          {currentIsSticky && (
            <div className="flex items-center justify-center gap-1.5 rounded-full border border-amber/50 bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-semibold text-amber shadow-[0_0_20px_-6px_var(--amber)]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Yapışkan Tekrar — Pekiştirme</span>
            </div>
          )}

          {/* 3D Flip Card Container (grid stack preserves natural height on mobile) */}
          <div className="perspective-1200 overflow-x-clip">
            <div
              className={[
                'preserve-3d grid transition-transform duration-500 ease-out',
                verdict !== null ? 'rotate-y-180' : '',
              ].join(' ')}
            >
              {/* FRONT FACE */}
              <div className="backface-hidden col-start-1 row-start-1">
                <div className="paper-card-elevated rounded-3xl p-5 sm:p-6">
                  {/* Top metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {currentWord.level && (
                        <LevelBadge level={currentWord.level} size="sm" />
                      )}
                      {currentWord.wordType && (
                        <WordTypeBadge wordType={currentWord.wordType} size="sm" />
                      )}
                      {currentWord.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-ink-muted"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowImageCue((prev) => !prev)}
                        aria-pressed={showImageCue}
                        title="Görsel ipucunu aç/kapat"
                        className={[
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer',
                          showImageCue
                            ? 'border-amber/40 bg-[var(--amber-soft)] text-amber'
                            : 'border-border bg-surface-elevated text-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        {showImageCue ? (
                          <ImageIcon className="h-3 w-3" />
                        ) : (
                          <ImageOff className="h-3 w-3" />
                        )}
                        <span>Görsel İpucu</span>
                      </button>
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-medium text-ink-muted"
                        title="Mürekkep canlılığı"
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: currentVitalityStyle.colorVar }}
                        />
                        %{currentDecay.vitality} · {currentVitalityStyle.label}
                      </span>
                    </div>
                  </div>

                  {/* Visual association cue image */}
                  {showImageCue && (
                    <WordIllustration
                      word={currentWord}
                      variant="banner"
                      className="mx-auto mt-4 max-w-[320px] rounded-2xl shadow-sm"
                    />
                  )}

                  {/* English word */}
                  <div className={`${showImageCue ? 'py-5' : 'py-7'} text-center`}>
                    <p
                      className={`font-serif text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl ${currentWord.status === 'known' ? currentVitalityStyle.className : ''}`}
                    >
                      {currentWord.english}
                    </p>
                    {currentWord.phonetic && (
                      <p className="mt-2 font-mono text-sm text-ink-muted">
                        {currentWord.phonetic}
                      </p>
                    )}

                    {/* TTS buttons */}
                    <div className="mt-4 inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(currentWord.english, {
                            rate: settings.ttsRate,
                            accent: settings.ttsAccent,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-ink/40"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        Dinle
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(currentWord.english, {
                            rate: 0.7,
                            accent: settings.ttsAccent,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-3 py-1.5 font-mono text-xs font-semibold text-ink-muted transition-colors hover:border-ink/40 hover:text-ink"
                      >
                        0.7x
                      </button>
                    </div>
                  </div>

                  {/* Progressive Hint Display */}
                  {hintStep > 0 && (
                    <div className="mb-4 space-y-2 rounded-2xl border border-amber/35 bg-[var(--amber-soft)] p-3 text-center">
                      <p className="font-mono text-sm font-semibold tracking-[0.14em] text-ink">
                        {generateProgressiveHint(currentWord.turkish, Math.min(hintStep, 3))}
                      </p>
                      {hintStep >= 4 && currentWord.mnemonic && (
                        <p className="border-t border-amber/25 pt-2 text-xs italic leading-relaxed text-ink">
                          <span className="font-semibold not-italic text-amber">Çağrışım: </span>
                          {currentWord.mnemonic}
                        </p>
                      )}
                      {hintStep === 3 && currentWord.mnemonic && (
                        <p className="text-[11px] text-amber">
                          Bir ipucu daha açarsan çağrışım notu görünecek.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Typing Form */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void processAnswer(inputValue, false);
                    }}
                    className="space-y-2.5"
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder="Türkçe anlamını yaz..."
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="done"
                      className="w-full rounded-2xl border border-border bg-bg px-4 py-3.5 text-center font-sans text-base text-ink placeholder:text-ink-muted/70 focus:border-ink focus:outline-none"
                    />

                    <button
                      type="submit"
                      className="w-full rounded-2xl bg-ink px-4 py-3.5 text-sm font-semibold text-surface transition-transform active:scale-[0.99]"
                    >
                      Kontrol Et
                    </button>
                  </form>

                  {/* Secondary helper actions */}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleRevealHint}
                      disabled={hintStep >= (currentWord.mnemonic ? 4 : 3)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-amber/50 disabled:opacity-45"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber" />
                      {hintStep === 0
                        ? 'İpucu Aç'
                        : hintStep === 3 && currentWord.mnemonic
                          ? 'Çağrışım İpucu'
                          : hintStep >= (currentWord.mnemonic ? 4 : 3)
                            ? 'Tüm İpuçları Açık'
                            : `Daha Fazla (${hintStep}/${currentWord.mnemonic ? 4 : 3})`}
                    </button>

                    <button
                      type="button"
                      onClick={() => void processAnswer('', true)}
                      className="rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-elevated hover:text-terracotta"
                    >
                      Bilmiyorum / Göster
                    </button>
                  </div>
                </div>
              </div>

              {/* BACK FACE (Verdict & Reveal) */}
              <div className="backface-hidden rotate-y-180 col-start-1 row-start-1">
                <div className="paper-card-elevated flex h-full flex-col justify-between rounded-3xl p-5 sm:p-6">
                  <div>
                    {/* Stamp Verdict */}
                    {verdict && (
                      <div className="mb-4 flex flex-col items-center gap-2 overflow-hidden px-2 py-3 text-center">
                        {(verdict.result === 'exact' || verdict.result === 'close') && (
                          <>
                            {lastReviewMeta?.movedToKnown ? (
                              <div className="animate-stamp-pop inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border-2 border-emerald bg-[var(--emerald-soft)] px-3.5 py-1.5 text-center font-mono text-xs font-bold leading-snug tracking-[0.06em] text-emerald">
                                <Check className="h-4 w-4 shrink-0" />
                                <span>
                                  {verdict.result === 'close' ? 'YAKIN DOĞRU · ' : ''}
                                  {MASTERY_TARGET_COUNT}/{MASTERY_TARGET_COUNT} — ÖĞRENİLENLERE AKTARILDI
                                </span>
                              </div>
                            ) : lastReviewMeta?.nextStatus === 'known' ? (
                              <div className="animate-stamp-pop inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border-2 border-emerald bg-[var(--emerald-soft)] px-3.5 py-1.5 text-center font-mono text-xs font-bold leading-snug tracking-[0.06em] text-emerald">
                                <Check className="h-4 w-4 shrink-0" />
                                <span>
                                  {verdict.result === 'close' ? 'YAKIN DOĞRU' : 'DOĞRU'} — MÜREKKEP TAZELENDİ
                                </span>
                              </div>
                            ) : (
                              <>
                                <div
                                  className={`animate-stamp-pop inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border-2 px-3.5 py-1.5 text-center font-mono text-xs font-bold leading-snug tracking-[0.06em] ${
                                    verdict.result === 'close'
                                      ? 'border-amber bg-[var(--amber-soft)] text-amber'
                                      : 'border-emerald bg-[var(--emerald-soft)] text-emerald'
                                  }`}
                                >
                                  <Check className="h-4 w-4 shrink-0" />
                                  <span>
                                    {verdict.result === 'close' ? 'YAKIN DOĞRU' : 'DOĞRU'} ·{' '}
                                    {Math.min(MASTERY_TARGET_COUNT, lastReviewMeta?.masteryCount ?? 0)}/
                                    {MASTERY_TARGET_COUNT}
                                  </span>
                                </div>
                                <span className="max-w-xs text-[11px] font-medium leading-snug text-ink-muted">
                                  {currentIsSticky
                                    ? 'Seans içi pekiştirme — farklı zamanda doğru cevapladığında 3/3 sayacı ilerler.'
                                    : lastReviewMeta && !lastReviewMeta.countedDistinctTime
                                      ? 'Aynı zaman diliminde tekrarlandı — ilerlemek için en az 1 saat sonra tekrar et.'
                                      : `Öğrenilenlere geçmek için ${Math.max(
                                          1,
                                          MASTERY_TARGET_COUNT - (lastReviewMeta?.masteryCount ?? 0)
                                        )} farklı zamanlı doğru cevap daha.`}
                                </span>
                                <button
                                  type="button"
                                  disabled={promotedCurrent}
                                  onClick={() => void handlePromote()}
                                  className="mt-0.5 rounded-full bg-emerald px-3 py-1 text-[11px] font-semibold text-surface transition-opacity disabled:opacity-60"
                                >
                                  {promotedCurrent
                                    ? 'Öğrenilenlerde ✓'
                                    : 'Hemen Öğrenilenlere Aktar'}
                                </button>
                              </>
                            )}
                            {verdict.result === 'close' && verdict.note && (
                              <span className="text-[11px] font-medium text-ink-muted">
                                {verdict.note}
                              </span>
                            )}
                          </>
                        )}
                        {(verdict.result === 'wrong' || verdict.result === 'skipped') && (
                          <>
                            <div className="animate-stamp-pop inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border-2 border-terracotta bg-[var(--terracotta-soft)] px-3.5 py-1.5 text-center font-mono text-xs font-bold leading-snug tracking-[0.08em] text-terracotta">
                              <X className="h-4 w-4 shrink-0" />
                              <span>ÖĞRENİLECEKLERE EKLENDİ</span>
                            </div>
                            {stickyScheduled && (
                              <span className="rounded-full border border-amber/35 bg-[var(--amber-soft)] px-2.5 py-0.5 text-[11px] font-medium text-amber">
                                Yapışkan Tekrar: 2–3 kart sonra yeniden sorulacak
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* Word & Turkish Answer */}
                    <div className="border-y border-border py-4 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {currentWord.level && (
                          <LevelBadge level={currentWord.level} size="sm" />
                        )}
                        <span className="font-serif text-lg text-ink-muted">
                          {currentWord.english}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            speakEnglish(currentWord.english, {
                              rate: settings.ttsRate,
                              accent: settings.ttsAccent,
                            })
                          }
                          aria-label="Telaffuzu dinle"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface-elevated text-ink"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1.5 font-serif text-3xl font-semibold leading-snug text-ink">
                        {currentWord.turkish}
                      </p>

                      <WordIllustration
                        word={currentWord}
                        variant="banner"
                        className="mx-auto mt-3 max-w-[260px] shadow-sm"
                      />

                      {parseAcceptedMeanings(currentWord.turkish).length > 1 && (
                        <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                          {parseAcceptedMeanings(currentWord.turkish).map((m) => (
                            <span
                              key={m}
                              className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-ink-muted"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}

                      {verdict && verdict.result !== 'exact' && inputValue.trim() && (
                        <p className="mt-2 text-xs text-ink-muted">
                          Senin cevabın:{' '}
                          <span className="font-medium text-ink line-through decoration-terracotta/60">
                            {inputValue.trim()}
                          </span>
                        </p>
                      )}
                    </div>

                    {/* Mnemonic only (sentences removed from Review view) */}
                    {currentWord.mnemonic && (
                      <div className="mt-4">
                        <div className="rounded-xl border border-amber/30 bg-[var(--amber-soft)] p-3 text-left">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber">
                            Çağrışım İpucu
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-ink">
                            {currentWord.mnemonic}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleNextCard}
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3.5 text-sm font-semibold text-surface transition-transform active:scale-[0.99]"
                  >
                    <span>
                      {currentIndex + 1 >= queue.length ? 'Özeti Gör' : 'Sonraki Kart'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <p className="mt-1.5 text-center text-[10px] text-ink-muted">
                    İpucu: Enter tuşuyla da ilerleyebilirsin
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {uiMode !== 'sprint' && sessionPhase === 'summary' && (
        <section className="paper-card-elevated rounded-3xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald/35 bg-[var(--emerald-soft)] text-emerald">
            <Trophy className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            Seans Tamamlandı
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Toplam {sessionTotal} yanıt · Başarı oranı{' '}
            <strong className="font-mono text-ink">%{sessionAccuracy}</strong>
          </p>

          <div className="mt-5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-3">
              <p className="font-mono text-2xl font-bold text-emerald">{summary.exact}</p>
              <p className="text-[11px] font-medium text-ink-muted">Tam Doğru</p>
            </div>
            <div className="rounded-2xl border border-amber/30 bg-[var(--amber-soft)] p-3">
              <p className="font-mono text-2xl font-bold text-amber">{summary.close}</p>
              <p className="text-[11px] font-medium text-ink-muted">Yakın</p>
            </div>
            <div className="rounded-2xl border border-terracotta/30 bg-[var(--terracotta-soft)] p-3">
              <p className="font-mono text-2xl font-bold text-terracotta">{summary.wrong}</p>
              <p className="text-[11px] font-medium text-ink-muted">Yanlış</p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-xs">
            <span className="text-ink-muted">
              Öğrenilenlere: <strong className="font-mono text-emerald">+{summary.movedToKnown}</strong>
            </span>
            <span className="text-ink-muted">
              Öğrenileceklere:{' '}
              <strong className="font-mono text-terracotta">+{summary.movedToLearning}</strong>
            </span>
          </div>

          <div className="mt-5 space-y-2">
            {summary.wrongWordIds.length > 0 && (
              <button
                type="button"
                onClick={() => startSession(summary.wrongWordIds)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3 text-sm font-semibold text-white"
              >
                <RotateCcw className="h-4 w-4" />
                Sadece Yanlışları Çalış ({summary.wrongWordIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => startSession()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
            >
              <Shuffle className="h-4 w-4" />
              Tekrar Başlat
            </button>
            <button
              type="button"
              onClick={() => setSessionPhase('idle')}
              className="w-full rounded-2xl border border-border bg-surface-elevated px-4 py-2.5 text-xs font-semibold text-ink"
            >
              Filtreye Dön
            </button>
          </div>
        </section>
      )}

      {/* ================== 60 SN HIZ SPRINTİ ================== */}
      {uiMode === 'sprint' && sprintPhase === 'idle' && (
        <section className="paper-card rounded-2xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-terracotta/35 bg-[var(--terracotta-soft)] text-terracotta">
            <Zap className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-2xl font-semibold text-ink">
            60 sn Hız Sprinti
          </h2>
          <p className="mx-auto mt-1.5 max-w-[270px] text-xs leading-relaxed text-ink-muted">
            Süre dolmadan olabildiğince çok Türkçe anlam yaz. Arka arkaya doğrular kombo çarpanını{' '}
            <strong className="font-mono text-ink">x5</strong>’e çıkarır! Yanlış ve paslar doğrudan
            Öğrenileceklere eklenir.
          </p>

          <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated px-4 py-1.5 text-xs">
            <Trophy className="h-3.5 w-3.5 text-amber" />
            <span className="text-ink-muted">Kişisel Rekor:</span>
            <strong className="font-mono text-ink">{sprintBest}</strong>
          </div>

          <button
            type="button"
            onClick={startSprint}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3.5 text-sm font-semibold text-white transition-transform active:scale-[0.99]"
          >
            <Zap className="h-4 w-4" />
            Sprint Başlat (60 sn)
          </button>
        </section>
      )}

      {uiMode === 'sprint' && sprintPhase === 'active' && currentSprintWord && (
        <section className="space-y-3">
          {/* HUD */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={[
                  'font-mono text-xl font-bold',
                  sprintTimeLeft <= 10 ? 'text-terracotta' : 'text-ink',
                ].join(' ')}
              >
                {sprintTimeLeft}s
              </span>
              <span className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
                {sprintScore} puan
              </span>
            </div>

            <span
              className={[
                'rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold transition-transform',
                sprintCombo >= 3
                  ? 'border-amber/50 bg-[var(--amber-soft)] text-amber scale-105'
                  : 'border-border bg-surface-elevated text-ink-muted',
              ].join(' ')}
            >
              x{sprintCombo}
            </span>
          </div>

          {/* Smooth countdown bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className={[
                'h-full rounded-full transition-all duration-1000 ease-linear',
                sprintTimeLeft <= 10 ? 'bg-terracotta' : 'bg-emerald',
              ].join(' ')}
              style={{ width: `${sprintProgressPct}%` }}
            />
          </div>

          {/* Sprint Card */}
          <div className="paper-card-elevated relative overflow-hidden rounded-3xl p-5 sm:p-6">
            {sprintFlash && (
              <div
                className={[
                  'animate-stamp-pop mb-3 rounded-xl border px-3 py-1.5 text-center text-xs font-semibold',
                  sprintFlash.kind === 'correct'
                    ? 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald'
                    : 'border-terracotta/40 bg-[var(--terracotta-soft)] text-terracotta',
                ].join(' ')}
              >
                <span className="font-mono">{sprintFlash.text}</span>
                {sprintFlash.sub && (
                  <span className="ml-2 font-sans font-normal text-ink">{sprintFlash.sub}</span>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {currentSprintWord.level && (
                  <LevelBadge level={currentSprintWord.level} size="sm" />
                )}
                {currentSprintWord.wordType && (
                  <WordTypeBadge wordType={currentSprintWord.wordType} size="sm" />
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  speakEnglish(currentSprintWord.english, {
                    rate: Math.max(1, settings.ttsRate),
                    accent: settings.ttsAccent,
                  })
                }
                aria-label="Telaffuz"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-elevated text-ink"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>

            <WordIllustration
              word={currentSprintWord}
              variant="banner"
              className="mx-auto mt-2 max-w-[160px] shadow-sm"
            />

            <div className="py-4 text-center">
              <p className="font-serif text-4xl font-semibold tracking-tight text-ink">
                {currentSprintWord.english}
              </p>
              {currentSprintWord.phonetic && (
                <p className="mt-1.5 font-mono text-xs text-ink-muted">
                  {currentSprintWord.phonetic}
                </p>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSprintSubmit(false);
              }}
              className="space-y-2.5"
            >
              <input
                ref={sprintInputRef}
                type="text"
                value={sprintInput}
                onChange={(e) => setSprintInput(e.target.value)}
                placeholder="Hızlıca Türkçe anlamı yaz..."
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                className="w-full rounded-2xl border border-border bg-bg px-4 py-3.5 text-center text-base text-ink placeholder:text-ink-muted/70 focus:border-ink focus:outline-none"
              />

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void handleSprintSubmit(true)}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl border border-border bg-surface-elevated py-3 text-xs font-semibold text-ink-muted hover:text-terracotta"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                  Pas
                </button>
                <button
                  type="submit"
                  className="col-span-2 rounded-2xl bg-ink py-3 text-sm font-semibold text-surface"
                >
                  Gönder
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {uiMode === 'sprint' && sprintPhase === 'summary' && (
        <section className="paper-card-elevated rounded-3xl p-6 text-center">
          {sprintNewRecord && (
            <div className="animate-stamp-pop mb-3 inline-flex items-center gap-1.5 rounded-full border border-amber/50 bg-[var(--amber-soft)] px-3.5 py-1 text-xs font-bold text-amber">
              <Trophy className="h-3.5 w-3.5" />
              Yeni Rekor!
            </div>
          )}

          <p className="font-mono text-xs uppercase tracking-widest text-ink-muted">
            Süre Doldu
          </p>
          <p className="mt-1 font-serif text-5xl font-bold text-ink">{sprintScore}</p>
          <p className="text-xs text-ink-muted">puan (Rekor: {sprintBest})</p>

          <div className="mt-5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-border bg-surface-elevated p-3">
              <p className="font-mono text-xl font-bold text-ink">{sprintAnswered}</p>
              <p className="text-[10px] text-ink-muted">Yanıtlanan</p>
            </div>
            <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-3">
              <p className="font-mono text-xl font-bold text-emerald">{sprintCorrect}</p>
              <p className="text-[10px] text-ink-muted">Doğru</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface-elevated p-3">
              <p className="font-mono text-xl font-bold text-ink">%{sprintAccuracy}</p>
              <p className="text-[10px] text-ink-muted">Doğruluk</p>
            </div>
          </div>

          {sprintMissed.length > 0 && (
            <div className="mt-4 text-left">
              <p className="mb-2 text-xs font-semibold text-terracotta">
                Öğrenileceklere eklenenler ({sprintMissed.length})
              </p>
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {sprintMissed.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-serif text-sm font-semibold text-ink">
                        {w.english}
                      </p>
                      <p className="truncate text-xs text-ink-muted">{w.turkish}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        speakEnglish(w.english, {
                          rate: settings.ttsRate,
                          accent: settings.ttsAccent,
                        })
                      }
                      aria-label={`${w.english} dinle`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={startSprint}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3.5 text-sm font-semibold text-white"
          >
            <RotateCcw className="h-4 w-4" />
            Tekrar Sprint (60 sn)
          </button>
        </section>
      )}
    </div>
  );
}
