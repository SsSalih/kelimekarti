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
  Mic,
  MicOff,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import {
  evaluateTurkishAnswer,
  generateProgressiveHint,
  parseAcceptedMeanings,
} from '../lib/evaluator';
import { useBackHandler } from '../lib/backButton';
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
import {
  formatNextReviewLabel,
  isSrsDue,
  isBeforeReviewDay,
  previewSrsIntervals,
} from '../lib/srs';
import {
  PRACTICE_TYPE_GROUPS,
  PRACTICE_TYPE_META,
  buildMcqChoices,
  evaluateEnglishAnswer,
  type McqChoice,
  type PracticeExerciseType,
} from '../lib/practiceModes';
import {
  CHOICE_TYPES,
  MATCH_TYPES,
  SENTENCE_TYPES,
  TILE_TYPES,
  buildCloze,
  buildStudiedQueue,
  evaluateClozeAnswer,
  getWrongLanguageNotice,
  evaluateSentenceAnswer,
  isStudiedWord,
  pickScopedIds,
  planExerciseTypes,
  planLearnSession,
  repeatQueue,
  sentenceTiles,
  shuffleTiles,
} from '../lib/exercises';
import { MatchGameBoard } from './MatchGameBoard';
import { TileComposer } from './TileComposer';
import { PlacementTestModal } from './PlacementTestModal';
import {
  evaluateSpokenAttempt,
  isSpeechRecognitionSupported,
  listenEnglishOnce,
} from '../lib/speechRecognition';
import type { RecordReviewOutcome, SrsBaseSnapshot } from '../types/contracts';
import { preloadSpeech, speakEnglish } from '../lib/tts';
import { isToLearn } from '../lib/wordState';
import {
  playCardFlip,
  playStampCorrect,
  playStampWrong,
  playSprintTick,
  playHintClick,
} from '../lib/audio';
import { LevelBadge, WordTypeBadge } from './TagBadge';
import { WordIllustration } from './WordIllustration';
import type {
  EvaluationOutcome,
  SrsRating,
  VocabWord,
  WordLevel,
  WordType,
} from '../types/vocab';

interface ReviewViewProps {
  initialFilter?: ReviewDeckFilter;
  initialLevel?: WordLevel | 'all';
  initialWordType?: WordType | 'all';
  initialUnitWordIds?: string[];
  initialUnitLabel?: string;
  /** Words from the to-learn list: asked in rounds until they count as learned. */
  drill?: boolean;
  onAddClick: () => void;
  onToast: (msg: string, undo?: () => void) => void;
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
const SPRINT_DURATIONS = [60, 120, 180] as const;
const DEFAULT_SESSION_LIMIT = 20;
const SESSION_LIMITS = [10, 20, 30, 50, 100] as const;
const REPEAT_OPTIONS = [1, 2, 3] as const;
const MATCH_PAIRS_PER_ROUND = 6;
const MIN_MATCH_WORDS = 3;
/** Words per to-learn session; each comes up to three times. */
const DRILL_WORDS = 10;

/** One-tap tests over the words the user has already answered correctly. */
const STUDIED_TESTS: readonly PracticeExerciseType[] = [
  'match',
  'match_audio',
  'dictation',
  'sentence_dictation',
  'listen_choice',
  'mcq_reverse',
  'cloze',
  'sentence_order',
];

/** Exercises where the word may be heard without giving the answer away. */
const AUDIBLE_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'en_to_tr',
  'mcq',
  'speaking',
  'dictation',
  'listen_choice',
]);

const LISTENING_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'dictation',
  'listen_choice',
  'sentence_dictation',
]);

const ENGLISH_ANSWER_TYPES: ReadonlySet<PracticeExerciseType> = new Set([
  'tr_to_en',
  'dictation',
  'speaking',
  'scramble',
  'cloze',
  'cloze_choice',
  'mcq_reverse',
]);

function sprintBestKey(durationSec: number): string {
  return durationSec === 60 ? SPRINT_BEST_KEY : `${SPRINT_BEST_KEY}_${durationSec}`;
}

const DECK_FILTERS: Array<{ id: ReviewDeckFilter; label: string }> = [
  { id: 'all', label: 'Tümü' },
  { id: 'due', label: 'Zamanı Gelenler (SRS)' },
  { id: 'leech', label: 'Zorlanılanlar' },
  { id: 'notebook', label: 'Kelime Defterim' },
  { id: 'tolearn', label: 'Öğrenilecekler' },
  { id: 'learning', label: 'Bilmediklerim' },
  { id: 'known', label: 'Öğrenilenler' },
  { id: 'decay', label: 'Solanlar' },
  { id: 'new', label: 'Yeni' },
];

function readSprintBest(durationSec: number): number {
  try {
    const raw = window.localStorage.getItem(sprintBestKey(durationSec));
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function writeSprintBest(score: number, durationSec: number): void {
  try {
    window.localStorage.setItem(sprintBestKey(durationSec), String(Math.floor(score)));
  } catch {
    // ignore storage errors
  }
}

const SCOPED_TESTS: readonly PracticeExerciseType[] = [
  'mcq',
  'en_to_tr',
  'tr_to_en',
  'match',
  'dictation',
  'cloze_choice',
  'sentence_order',
  'speaking',
];

const chipClass = (active: boolean) =>
  `min-h-9 rounded-full border px-3 text-xs font-semibold transition-all active:scale-95 ${
    active
      ? 'border-ink bg-ink text-surface shadow-sm'
      : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/35 hover:text-ink'
  }`;

/** Start page for a chosen set of words: nothing on it leads to any other word. */
function ScopedStart({
  label,
  count,
  limit,
  drillCount,
  repeatCount,
  onRepeatCount,
  onLimit,
  onStartDrill,
  onStart,
  onClear,
}: {
  label: string;
  count: number;
  limit: number;
  /** Words left to learn, or null when this is not the to-learn list. */
  drillCount: number | null;
  repeatCount: number;
  onRepeatCount: (times: number) => void;
  onLimit: (limit: number) => void;
  onStartDrill: () => void;
  onStart: (type: PracticeExerciseType) => void;
  onClear: () => void;
}) {
  const asked = limit > 0 ? Math.min(limit, count) : count;
  return (
    <section className="paper-card space-y-4 rounded-2xl p-4 sm:p-5">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-ink">{label}</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          {drillCount !== null
            ? `Öğrenilecek ${drillCount} kelime kaldı. Her kelime önce seçmeli, sonra cümlede, sonra yazarak sorulur; 3 doğruda Öğrendiklerim’e geçer.`
            : `Yalnızca bu ${count} kelime sorulur.`}
        </p>
      </div>

      {drillCount !== null && (
        <button
          type="button"
          disabled={drillCount === 0}
          onClick={onStartDrill}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber px-4 text-sm font-semibold text-surface shadow-sm active:scale-[0.99] disabled:opacity-45"
        >
          <Compass className="h-4 w-4" aria-hidden="true" />
          {drillCount === 0
            ? 'Hepsini öğrendin'
            : `Öğrenmeye Başla (${Math.min(DRILL_WORDS, drillCount)} kelime)`}
        </button>
      )}

      <button
        type="button"
        disabled={count === 0}
        onClick={() => onStart('mixed')}
        className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold active:scale-[0.99] disabled:opacity-45 ${
          drillCount === null
            ? 'bg-emerald text-surface shadow-sm'
            : 'border border-border bg-surface-elevated text-ink'
        }`}
      >
        <Shuffle className="h-4 w-4" aria-hidden="true" />
        Karışık Test ({asked}{repeatCount > 1 ? ` × ${repeatCount}` : ''})
      </button>

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {SCOPED_TESTS.map((type) => (
          <button
            key={type}
            type="button"
            disabled={count === 0}
            title={PRACTICE_TYPE_META[type].description}
            onClick={() => onStart(type)}
            className="min-h-11 rounded-xl border border-border bg-surface-elevated px-2 text-xs font-semibold text-ink transition-colors hover:border-ink/40 disabled:opacity-45"
          >
            {PRACTICE_TYPE_META[type].shortLabel}
          </button>
        ))}
      </div>

      <div className="space-y-2.5 border-t border-border/70 pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2" role="group" aria-label="Kelime başına tekrar">
          <span className="text-xs text-ink-muted">Her kelime kaç kez sorulsun?</span>
          <span className="flex gap-1.5">
            {REPEAT_OPTIONS.map((times) => (
              <button
                key={times}
                type="button"
                aria-pressed={repeatCount === times}
                onClick={() => onRepeatCount(times)}
                className={chipClass(repeatCount === times)}
              >
                {times} kez
              </button>
            ))}
          </span>
        </div>
        {count > SESSION_LIMITS[0] && (
          <div className="flex flex-wrap items-center justify-between gap-2" role="group" aria-label="Seans uzunluğu">
            <span className="text-xs text-ink-muted">Kaç kelime?</span>
            <span className="flex flex-wrap gap-1.5">
              {[...SESSION_LIMITS.filter((value) => value < count), 0].map((value) => {
                const active = value === 0 ? asked === count : value === limit;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onLimit(value)}
                    className={chipClass(active)}
                  >
                    {value === 0 ? `Hepsi (${count})` : value}
                  </button>
                );
              })}
            </span>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onClear}
        className="min-h-11 w-full text-xs font-semibold text-ink-muted underline-offset-4 hover:text-ink hover:underline"
      >
        Tüm tekrar seçeneklerini göster
      </button>
    </section>
  );
}

export function ReviewView({
  initialFilter = 'all',
  initialLevel = 'all',
  initialWordType = 'all',
  initialUnitWordIds,
  initialUnitLabel,
  drill = false,
  onAddClick,
  onToast,
}: ReviewViewProps) {
  const {
    words,
    reviewLogs,
    settings,
    recordReview,
    promoteWordToKnown,
    restoreProgress,
    rateWordSrs,
    updateSettings,
  } = useVocab();

  const dailyGoal = settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL;
  const [uiMode, setUiMode] = useState<UiMode>(
    initialFilter === 'decay' ? 'decay_refresh' : 'classic'
  );
  const [selectedFilter, setSelectedFilter] = useState<ReviewDeckFilter>(initialFilter);
  const [selectedLevel, setSelectedLevel] = useState<WordLevel | 'all'>(initialLevel);
  const [selectedWordType, setSelectedWordType] = useState<WordType | 'all'>(initialWordType);
  const [selectedType, setSelectedType] = useState<PracticeExerciseType>(
    initialUnitWordIds ? 'mixed' : 'en_to_tr',
  );
  const [selectedMcqId, setSelectedMcqId] = useState<string | null>(null);
  const [matchSessionKey, setMatchSessionKey] = useState(0);
  const [sessionLimit, setSessionLimit] = useState<number>(
    Math.max(dailyGoal, DEFAULT_SESSION_LIMIT),
  );
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [isStudiedSession, setIsStudiedSession] = useState(false);
  const [isDrillSession, setIsDrillSession] = useState(false);
  const matchedOnceRef = useRef<Set<string>>(new Set());
  const [unitWordIds, setUnitWordIds] = useState<string[] | null>(
    initialUnitWordIds && initialUnitWordIds.length > 0 ? initialUnitWordIds : null,
  );
  const [unitLabel, setUnitLabel] = useState<string | null>(initialUnitLabel ?? null);
  const [showImageCue, setShowImageCue] = useState(true);
  const [placementOpen, setPlacementOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [speechError, setSpeechError] = useState<string | null>(null);
  const speechStopRef = useRef<(() => void) | null>(null);
  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);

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
  // The exercise of each card, in step with the queue
  const [cardTypes, setCardTypes] = useState<PracticeExerciseType[]>([]);
  const practiceType: PracticeExerciseType =
    sessionPhase === 'active' ? (cardTypes[currentIndex] ?? selectedType) : selectedType;
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [retryCounts, setRetryCounts] = useState<Record<string, number>>({});
  const [inputValue, setInputValue] = useState('');
  const [languageNotice, setLanguageNotice] = useState<{
    index: number;
    input: string;
    text: string;
  } | null>(null);
  const [hintStep, setHintStep] = useState(0);
  const [verdict, setVerdict] = useState<EvaluationOutcome | null>(null);
  const [lastReviewMeta, setLastReviewMeta] = useState<RecordReviewOutcome | null>(null);
  const [preReviewSrs, setPreReviewSrs] = useState<SrsBaseSnapshot | null>(null);
  const [selectedSrsRating, setSelectedSrsRating] = useState<SrsRating | null>(null);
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
  useBackHandler(sessionPhase !== 'idle', () => setSessionPhase('idle'));
  useBackHandler(sprintPhase !== 'idle', () => setSprintPhase('idle'));
  useBackHandler(placementOpen, () => setPlacementOpen(false));
  const [sprintQueue, setSprintQueue] = useState<string[]>([]);
  const [sprintIndex, setSprintIndex] = useState(0);
  const [sprintTimeLeft, setSprintTimeLeft] = useState<number>(SPRINT_DURATIONS[0]);
  const [sprintDuration, setSprintDuration] = useState<number>(SPRINT_DURATIONS[0]);
  const [sprintScope, setSprintScope] = useState<'all' | 'studied'>('all');
  const sprintCorrectIdsRef = useRef<Set<string>>(new Set());
  const [sprintScore, setSprintScore] = useState(0);
  const [sprintStreak, setSprintStreak] = useState(0);
  const [sprintBest, setSprintBest] = useState<number>(() => readSprintBest(SPRINT_DURATIONS[0]));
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
      if (filter === 'due') return isSrsDue(w);
      if (filter === 'leech') return w.wrongCount >= 1;
      if (filter === 'notebook') return Boolean(w.inNotebook);
      if (filter === 'learning') return w.status === 'learning';
      if (filter === 'tolearn') return isToLearn(w);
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
    () =>
      computeLearningRoadmap(
        words,
        reviewLogs,
        dailyGoal,
        new Date(),
        settings.streakFreezeDates ?? [],
      ),
    [words, reviewLogs, dailyGoal, settings.streakFreezeDates]
  );

  const filterCounts = useMemo(() => {
    const scoped = reviewableWords.filter((w) => {
      if (selectedLevel !== 'all' && w.level !== selectedLevel) return false;
      if (selectedWordType !== 'all' && w.wordType !== selectedWordType) return false;
      return true;
    });
    let due = 0;
    let leech = 0;
    let notebook = 0;
    let learning = 0;
    let tolearn = 0;
    let known = 0;
    let decay = 0;
    let freshNew = 0;
    for (const w of scoped) {
      if (isSrsDue(w)) due += 1;
      if (w.wrongCount >= 1) leech += 1;
      if (w.inNotebook) notebook += 1;
      if (isToLearn(w)) tolearn += 1;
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
      due,
      leech,
      notebook,
      learning,
      tolearn,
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
      adverb: 0,
      connector: 0,
      phrase: 0,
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
  const mcqChoices = useMemo<McqChoice[]>(() => {
    if (!CHOICE_TYPES.has(practiceType) || !currentWord) return [];
    const language = practiceType === 'mcq' || practiceType === 'listen_choice' ? 'tr' : 'en';
    return buildMcqChoices(currentWord, reviewableWords, 4, language);
  }, [practiceType, currentWord, reviewableWords]);
  const cloze = useMemo(
    () =>
      currentWord && (practiceType === 'cloze' || practiceType === 'cloze_choice')
        ? buildCloze(currentWord)
        : null,
    [practiceType, currentWord],
  );
  const currentEnglish = currentWord?.english ?? '';
  const currentSentence = currentWord?.exampleSentence ?? '';
  const tiles = useMemo<string[]>(() => {
    if (practiceType === 'scramble') return shuffleTiles([...currentEnglish.trim().toLowerCase()]);
    if (practiceType === 'sentence_order') return shuffleTiles(sentenceTiles(currentSentence));
    return [];
  }, [practiceType, currentEnglish, currentSentence]);
  const promptAudio =
    practiceType === 'sentence_dictation'
      ? currentSentence
      : AUDIBLE_TYPES.has(practiceType)
        ? currentEnglish
        : '';
  const maxHintStep =
    CHOICE_TYPES.has(practiceType) || TILE_TYPES.has(practiceType)
      ? 0
      : practiceType === 'sentence_dictation'
        ? 1
        : currentWord?.mnemonic
          ? 4
          : 3;
  const studiedCount = useMemo(() => words.filter(isStudiedWord).length, [words]);
  const matchWords = useMemo<VocabWord[]>(() => {
    if (!MATCH_TYPES.has(practiceType)) return [];
    return queue
      .map((id) => wordMap.get(id))
      .filter((w): w is VocabWord => Boolean(w));
  }, [practiceType, queue, wordMap]);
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
    (
      customIds?: string[],
      overrideFilter?: ReviewDeckFilter,
      overrideType?: PracticeExerciseType,
      plannedTypes?: PracticeExerciseType[],
    ) => {
      const type = overrideType ?? selectedType;
      const isMatch = MATCH_TYPES.has(type);
      // Fill whole matching rounds instead of leaving a last round with one or two pairs
      const limit =
        isMatch && sessionLimit > 0
          ? Math.ceil(sessionLimit / MATCH_PAIRS_PER_ROUND) * MATCH_PAIRS_PER_ROUND
          : sessionLimit;
      const targetFilter =
        overrideFilter ?? (uiMode === 'decay_refresh' ? 'decay' : selectedFilter);
      const rawIds =
        customIds ??
        buildStructuredLearningQueue(reviewableWords, {
              filter: targetFilter,
              level: selectedLevel,
              wordType: selectedWordType,
              baseHalfLifeDays: settings.decayHalfLifeDays,
              limit: limit > 0 ? limit : undefined,
            });
      if (rawIds.length === 0) {
        onToast('Bu filtrede çalışılacak kelime bulunamadı');
        return;
      }
      // The matching board repeats its own rounds
      const ids = isMatch || plannedTypes ? rawIds : repeatQueue(rawIds, repeatCount);
      const queueWords = ids
        .map((id) => wordMap.get(id))
        .filter((w): w is VocabWord => Boolean(w));
      setSelectedType(type);
      setCardTypes(plannedTypes ?? planExerciseTypes(queueWords, type));
      setIsStudiedSession(false);
      setPracticeOnly(false);
      matchedOnceRef.current = new Set();
      setQueue(ids);
      setStickyFlags(ids.map(() => false));
      setCurrentIndex(0);
      setRetryCounts({});
      setInputValue('');
      setHintStep(0);
      setVerdict(null);
      setLastReviewMeta(null);
      setPreReviewSrs(null);
      setSelectedSrsRating(null);
      setSelectedMcqId(null);
      setMatchSessionKey((k) => k + 1);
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
      selectedType,
      repeatCount,
      wordMap,
      reviewableWords,
      settings.decayHalfLifeDays,
      onToast,
    ]
  );

  const startStudiedSession = (type: PracticeExerciseType) => {
    const ids = buildStudiedQueue(words, sessionLimit);
    if (MATCH_TYPES.has(type) && ids.length < MIN_MATCH_WORDS) {
      onToast(`Eşleştirme için en az ${MIN_MATCH_WORDS} çalışılmış kelime gerekli`);
      return;
    }
    if (ids.length === 0) {
      onToast('Önce birkaç kelimeyi doğru yanıtla, sonra burada test et');
      return;
    }
    startSession(ids, 'all', type);
    setIsStudiedSession(true);
  };

  const scopedWords = useMemo(
    () =>
      (unitWordIds ?? [])
        .map((id) => wordMap.get(id))
        .filter((w): w is VocabWord => Boolean(w)),
    [unitWordIds, wordMap],
  );
  /** What is still on the list, so a second round leaves out words that were just learned. */
  const drillWords = drill ? scopedWords.filter(isToLearn) : [];

  /** Asks only the words this page was opened with. */
  const startScopedSession = (type: PracticeExerciseType) => {
    if (MATCH_TYPES.has(type) && scopedWords.length < MIN_MATCH_WORDS) {
      onToast(`Eşleştirme için en az ${MIN_MATCH_WORDS} kelime gerekli`);
      return;
    }
    startSession(pickScopedIds(scopedWords, sessionLimit), 'all', type);
    setIsDrillSession(false);
  };

  const startDrillSession = () => {
    if (drillWords.length === 0) {
      onToast('Bu gruptaki kelimelerin hepsini öğrendin');
      return;
    }
    const plan = planLearnSession(drillWords, DRILL_WORDS);
    startSession(plan.ids, 'all', 'mixed', plan.types);
    setIsDrillSession(true);
  };

  const restartSession = () => {
    if (unitWordIds) {
      if (isDrillSession && drillWords.length === 0) setSessionPhase('idle');
      else if (isDrillSession) startDrillSession();
      else startScopedSession(selectedType);
    } else if (isStudiedSession) startStudiedSession(selectedType);
    else startSession();
  };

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

  // Fetch what the next cards may say, so it plays at once when they come up
  useEffect(() => {
    if (sessionPhase !== 'active') return;
    const texts = queue.slice(currentIndex, currentIndex + 5).flatMap((id, offset) => {
      const word = wordMap.get(id);
      if (!word) return [];
      const type = cardTypes[currentIndex + offset];
      return SENTENCE_TYPES.has(type) ? [word.exampleSentence ?? '', word.english] : [word.english];
    });
    preloadSpeech(texts, settings.ttsAccent);
    // Only a new card changes what comes next, not the progress saved on the words
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPhase, currentIndex, queue, cardTypes, settings.ttsAccent]);

  // Auto-play TTS & focus input on new active card
  useEffect(() => {
    if (sessionPhase !== 'active' || !currentWord || verdict !== null || MATCH_TYPES.has(practiceType)) {
      return;
    }
    cardStartTimeRef.current = Date.now();
    if (promptAudio && (settings.ttsAutoPlay || LISTENING_TYPES.has(practiceType))) {
      speakEnglish(promptAudio, {
        rate: settings.ttsRate,
        accent: settings.ttsAccent,
      });
    }
    if (!CHOICE_TYPES.has(practiceType) && !TILE_TYPES.has(practiceType)) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [
    sessionPhase,
    currentIndex,
    currentWord,
    verdict,
    practiceType,
    promptAudio,
    settings.ttsAutoPlay,
    settings.ttsRate,
    settings.ttsAccent,
  ]);

  const activeLanguageNotice =
    languageNotice?.index === currentIndex && languageNotice.input === inputValue
      ? languageNotice.text
      : null;

  const handleNextCard = useCallback(() => {
    playCardFlip(settings.soundEffects);
    speechStopRef.current?.();
    speechStopRef.current = null;
    setIsListening(false);
    setSpokenTranscript('');
    setSpeechError(null);
    if (currentIndex + 1 >= queue.length) {
      setSessionPhase('summary');
      return;
    }
    setCurrentIndex((prev) => prev + 1);
    setInputValue('');
    setHintStep(0);
    setVerdict(null);
    setLastReviewMeta(null);
    setPreReviewSrs(null);
    setSelectedSrsRating(null);
    setSelectedMcqId(null);
    setStickyScheduled(false);
    setPracticeOnly(false);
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
    async (rawAnswer: string, forceSkip = false, mcqChoice?: McqChoice) => {
      if (!currentWord || verdict !== null) return;
      const responseMs = Math.max(0, Date.now() - cardStartTimeRef.current);
      const isEnglishTarget = ENGLISH_ANSWER_TYPES.has(practiceType);
      const isSentenceTarget = SENTENCE_TYPES.has(practiceType);

      const outcome: EvaluationOutcome = forceSkip
        ? {
            result: 'wrong',
            acceptedMeanings: isEnglishTarget
              ? [currentWord.english]
              : parseAcceptedMeanings(currentWord.turkish),
            distance: Infinity,
            note: 'Gösterildi',
          }
        : mcqChoice
          ? {
              result: mcqChoice.isCorrect ? 'exact' : 'wrong',
              matchedMeaning: mcqChoice.label,
              acceptedMeanings: parseAcceptedMeanings(currentWord.turkish),
              distance: mcqChoice.isCorrect ? 0 : 1,
            }
          : isSentenceTarget
            ? evaluateSentenceAnswer(
                rawAnswer,
                currentWord.exampleSentence ?? '',
                practiceType === 'sentence_dictation' && settings.fuzzyTolerance,
              )
          : cloze
            ? evaluateClozeAnswer(
                rawAnswer,
                cloze,
                currentWord.english,
                settings.fuzzyTolerance,
              )
          : practiceType === 'speaking'
            ? evaluateSpokenAttempt(
                rawAnswer,
                currentWord.english,
                settings.fuzzyTolerance,
              )
            : isEnglishTarget
              ? evaluateEnglishAnswer(
                  rawAnswer,
                  currentWord.english,
                  // All letters are given in a scramble, so a swapped pair is a real mistake
                  settings.fuzzyTolerance && practiceType !== 'scramble',
                )
              : evaluateTurkishAnswer(
                  rawAnswer,
                  currentWord.turkish,
                  settings.fuzzyTolerance,
                );

      // Treat empty non-skip submit gently by focusing input
      if (!forceSkip && !mcqChoice && outcome.result === 'skipped') {
        inputRef.current?.focus();
        return;
      }
      if (!forceSkip && !mcqChoice && outcome.result === 'wrong') {
        const text = getWrongLanguageNotice(rawAnswer, currentWord, practiceType);
        if (text) {
          setInputValue(rawAnswer);
          setLanguageNotice({ index: currentIndex, input: rawAnswer, text });
          inputRef.current?.select();
          return;
        }
      }
      if (mcqChoice) {
        setSelectedMcqId(mcqChoice.id);
        setInputValue(mcqChoice.label);
      }

      const isCorrect = outcome.result === 'exact' || outcome.result === 'close';
      setVerdict(outcome);
      playCardFlip(settings.soundEffects);

      if (isCorrect) {
        playStampCorrect(settings.soundEffects);
      } else {
        playStampWrong(settings.soundEffects);
      }

      // Repeats within a session must not stretch the review interval again, and a slip in a
      // whole sentence must not send a learned word back to the start.
      const isRepeat = !currentIsSticky && queue.indexOf(currentWord.id) < currentIndex;
      const countsAsPractice = isCorrect ? isRepeat && !isToLearn(currentWord) : isSentenceTarget;
      setPracticeOnly(countsAsPractice);
      if (countsAsPractice) {
        setSummary((prev) => ({
          ...prev,
          exact: prev.exact + (outcome.result === 'exact' ? 1 : 0),
          close: prev.close + (outcome.result === 'close' ? 1 : 0),
          wrong: prev.wrong + (isCorrect ? 0 : 1),
          wrongWordIds:
            !isCorrect && !prev.wrongWordIds.includes(currentWord.id)
              ? [...prev.wrongWordIds, currentWord.id]
              : prev.wrongWordIds,
        }));
        return;
      }

      const modeForLog =
        uiMode === 'decay_refresh' ? 'decay_refresh' : currentIsSticky ? 'sticky' : 'classic';

      const srsSnapshot: SrsBaseSnapshot = {
        srsIntervalDays: currentWord.srsIntervalDays,
        srsEaseFactor: currentWord.srsEaseFactor,
        srsRepetitions: currentWord.srsRepetitions,
        nextReviewAt: currentWord.nextReviewAt,
      };
      setPreReviewSrs(srsSnapshot);

      const outcomeMeta = await recordReview({
        wordId: currentWord.id,
        mode: modeForLog,
        userAnswer: forceSkip
          ? ''
          : mcqChoice
            ? mcqChoice.label
            : rawAnswer.trim(),
        result: outcome.result,
        hintCount: hintStep,
        responseMs,
        isStickyRetry: currentIsSticky,
        isRepeat,
      });
      setLastReviewMeta(outcomeMeta);
      setSelectedSrsRating(
        outcome.result === 'exact'
          ? 'good'
          : outcome.result === 'close'
            ? 'hard'
            : 'again',
      );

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
          setCardTypes((prev) => {
            const next = [...prev];
            next.splice(insertedAt, 0, planExerciseTypes([currentWord], selectedType)[0]);
            return next;
          });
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
      practiceType,
      selectedType,
      cloze,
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

  // Keyboard shortcuts: R (replay audio), H (hint), 1-4 (MCQ)
  useEffect(() => {
    if (
      sessionPhase !== 'active' ||
      verdict !== null ||
      MATCH_TYPES.has(practiceType) ||
      !currentWord
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const lower = e.key.toLowerCase();
      if (lower === 'r') {
        e.preventDefault();
        if (!promptAudio) return;
        speakEnglish(promptAudio, {
          rate: settings.ttsRate,
          accent: settings.ttsAccent,
        });
        return;
      }
      if (lower === 'h' && maxHintStep > 0) {
        e.preventDefault();
        playHintClick(settings.soundEffects);
        setHintStep((prev) => Math.min(maxHintStep, prev + 1));
        return;
      }
      if (mcqChoices.length > 0) {
        const idx = Number.parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < mcqChoices.length) {
          e.preventDefault();
          void processAnswer('', false, mcqChoices[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    sessionPhase,
    verdict,
    practiceType,
    mcqChoices,
    currentWord,
    promptAudio,
    maxHintStep,
    settings.ttsRate,
    settings.ttsAccent,
    settings.soundEffects,
    processAnswer,
  ]);

  const handleStartSpeaking = async () => {
    if (!currentWord || verdict !== null) return;
    if (isListening) {
      speechStopRef.current?.();
      speechStopRef.current = null;
      setIsListening(false);
      return;
    }
    setSpeechError(null);
    setSpokenTranscript('');
    setIsListening(true);
    const { promise, stop } = listenEnglishOnce({
      accent: settings.ttsAccent,
      timeoutMs: 8000,
    });
    speechStopRef.current = stop;
    try {
      const { transcript } = await promise;
      setSpokenTranscript(transcript);
      setInputValue(transcript);
      await processAnswer(transcript, false);
    } catch (err) {
      setSpeechError(
        err instanceof Error ? err.message : 'Ses algılanamadı, tekrar dene.',
      );
    } finally {
      speechStopRef.current = null;
      setIsListening(false);
    }
  };

  const handleRevealHint = () => {
    if (!currentWord) return;
    playHintClick(settings.soundEffects);
    setHintStep((prev) => Math.min(maxHintStep, prev + 1));
  };

  const handlePromote = async () => {
    if (!currentWord || promotedCurrent) return;
    await promoteWordToKnown(currentWord.id);
    setPromotedCurrent(true);
    setSummary((prev) => ({ ...prev, movedToKnown: prev.movedToKnown + 1 }));
    playStampCorrect(settings.soundEffects);
    onToast(`“${currentWord.english}” Öğrenilenlere aktarıldı`, () => {
      void restoreProgress(currentWord);
      setPromotedCurrent(false);
      setSummary((prev) => ({ ...prev, movedToKnown: Math.max(0, prev.movedToKnown - 1) }));
    });
  };

  const handleSelectSrsRating = async (rating: SrsRating) => {
    if (!currentWord || !preReviewSrs) return;
    playHintClick(settings.soundEffects);
    setSelectedSrsRating(rating);
    await rateWordSrs(currentWord.id, rating, preReviewSrs);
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
    const ids =
      sprintScope === 'studied'
        ? buildStudiedQueue(words, 0)
        : buildReviewQueue(reviewableWords, 'all', settings.decayHalfLifeDays);
    if (ids.length === 0) {
      onToast(
        sprintScope === 'studied'
          ? 'Henüz çalıştığın kelime yok, tüm kelimelerle dene'
          : 'Sprint için önce en az bir kelime ekle',
      );
      return;
    }
    setSprintQueue(ids);
    setSprintIndex(0);
    setSprintTimeLeft(sprintDuration);
    sprintCorrectIdsRef.current = new Set();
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
      writeSprintBest(sprintScore, sprintDuration);
      playStampCorrect(settings.soundEffects);
    }
  }, [sprintTimeLeft, sprintPhase, sprintScore, sprintBest, sprintDuration, settings.soundEffects]);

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
      // A short list comes round again within one sprint; count each word once
      if (sprintCorrectIdsRef.current.has(currentSprintWord.id)) {
        sprintInputRef.current?.focus();
        return;
      }
      sprintCorrectIdsRef.current.add(currentSprintWord.id);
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
  const sprintProgressPct = (sprintTimeLeft / sprintDuration) * 100;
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
      {!unitWordIds && (
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-surface-elevated p-1">
        {(
          [
            { id: 'classic', label: 'Sıralı Eğitim', icon: Compass },
            { id: 'sprint', label: 'Hız Sprinti', icon: Zap },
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

      )}

      {/* ================== CLASSIC & DECAY REFRESH ================== */}
      {unitWordIds && sessionPhase === 'idle' && (
        <ScopedStart
          label={unitLabel ?? 'Seçili kelimeler'}
          count={scopedWords.length}
          limit={sessionLimit}
          drillCount={drill ? drillWords.length : null}
          repeatCount={repeatCount}
          onRepeatCount={setRepeatCount}
          onLimit={setSessionLimit}
          onStartDrill={startDrillSession}
          onStart={startScopedSession}
          onClear={() => {
            setUnitWordIds(null);
            setUnitLabel(null);
          }}
        />
      )}
      {!unitWordIds && uiMode !== 'sprint' && sessionPhase === 'idle' && (
        <div className="space-y-4">
        {uiMode === 'classic' && (
          <section className="paper-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="font-serif text-xl font-semibold text-ink">Öğrendiklerini Test Et</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                {studiedCount > 0
                  ? `En az bir kez doğru bildiğin ${studiedCount} kelimeden, en uzun süredir görmediklerin önce gelir.`
                  : 'Kelimeleri doğru yanıtladıkça burada test edebilirsin.'}
              </p>
            </div>
            <button
              type="button"
              disabled={studiedCount === 0}
              onClick={() => startStudiedSession('mixed')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 py-3 text-sm font-semibold text-surface shadow-sm transition-all hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Shuffle className="h-4 w-4" />
              Karışık Test Başlat
            </button>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {STUDIED_TESTS.map((typeId) => (
                <button
                  key={typeId}
                  type="button"
                  disabled={studiedCount === 0}
                  title={PRACTICE_TYPE_META[typeId].description}
                  onClick={() => startStudiedSession(typeId)}
                  className="min-h-11 rounded-xl border border-border bg-surface-elevated px-2 py-2 text-xs font-semibold text-ink transition-colors hover:border-ink/40 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {PRACTICE_TYPE_META[typeId].shortLabel}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
              <span className="text-xs text-ink-muted">Her kelime kaç kez sorulsun?</span>
              <div className="flex gap-1.5" role="group" aria-label="Kelime başına tekrar">
                {REPEAT_OPTIONS.map((times) => (
                  <button
                    key={times}
                    type="button"
                    aria-pressed={repeatCount === times}
                    onClick={() => setRepeatCount(times)}
                    className={[
                          'rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer',
                          repeatCount === times
                            ? 'border-ink bg-ink text-surface shadow-sm'
                            : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/35 hover:text-ink',
                        ].join(' ')}
                  >
                    {times} kez
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}
        {uiMode === 'classic' && (
          <section className="paper-card rounded-2xl p-4 sm:p-5 space-y-4">
            {/* Daily Goal Header & Progress */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-terracotta">
                    Öğrenme Yol Haritası
                  </p>
                  <h2 className="font-serif text-xl font-semibold text-ink">
                    Bugünkü Hedef: {roadmap.daily.todayCompleted} / {roadmap.daily.dailyGoal} kelime
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlacementOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-terracotta/40 bg-[var(--terracotta-soft)] px-2.5 py-1 text-[11px] font-semibold text-terracotta transition-opacity hover:opacity-90 cursor-pointer"
                  >
                    <Compass className="h-3 w-3" />
                    Seviye Testi
                  </button>
                  {roadmap.daily.streakDays > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber/40 bg-[var(--amber-soft)] px-2.5 py-1 font-mono text-xs font-semibold text-amber">
                      <Flame className="h-3.5 w-3.5" />
                      {roadmap.daily.streakDays} gün
                    </span>
                  )}
                </div>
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
                  <span className="mr-1 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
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
                          setSessionLimit(Math.max(goal, DEFAULT_SESSION_LIMIT));
                        }}
                        className={[
                          'rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors cursor-pointer',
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
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  A1 → C2 Öğrenme Eğrisi
                </p>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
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
                        <span className={`font-sans text-[11px] font-semibold ${stateClass}`}>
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
                      <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                        {node.knownWords}/{node.totalWords}
                        {node.inProgressWords > 0 ? ` · ${node.inProgressWords} sürüyor` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Practice Mode Selector */}
            <div className="border-t border-border/70 pt-3.5 space-y-2">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                Alıştırma Türü
              </p>
              <div className="space-y-2" role="group" aria-label="Alıştırma türü seç">
                {PRACTICE_TYPE_GROUPS.map((group) => (
                  <div key={group.title} className="flex items-start gap-2">
                    <span className="w-20 shrink-0 pt-2 text-[11px] text-ink-muted">{group.title}</span>
                    <div className="flex min-w-0 flex-wrap gap-1.5">
                      {group.types.map((typeId) => (
                        <button
                          key={typeId}
                          type="button"
                          aria-pressed={selectedType === typeId}
                          onClick={() => setSelectedType(typeId)}
                          className={[
                          'rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer',
                          selectedType === typeId
                            ? 'border-ink bg-ink text-surface shadow-sm'
                            : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/35 hover:text-ink',
                        ].join(' ')}
                        >
                          {PRACTICE_TYPE_META[typeId].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-ink-muted">
                {PRACTICE_TYPE_META[selectedType].description}
              </p>
            </div>

            {/* Primary Daily Study CTA */}
            {filterCounts.due > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/35 bg-[var(--amber-soft)] px-3.5 py-2.5">
                <span className="text-xs font-medium text-ink">
                  <strong className="font-mono text-amber">{filterCounts.due}</strong> kelimenin aralıklı tekrar (SRS) zamanı geldi
                </span>
                <button
                  type="button"
                  onClick={() => startSession(undefined, 'due')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber px-3 py-1 text-[11px] font-semibold text-surface transition-opacity hover:opacity-90 cursor-pointer"
                >
                  Zamanı Gelenleri Çalış ({filterCounts.due})
                </button>
              </div>
            )}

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
                          'rounded-full px-1.5 py-0.5 font-mono text-[11px]',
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
                <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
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
                        'rounded-full px-1.5 py-0.5 font-mono text-[11px]',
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
                        <span className="rounded-full bg-current/15 px-1.5 py-0.5 text-[11px] leading-none tabular-nums">
                          {levelCounts[level]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* WordType Subgroup Filter */}
              <div className="mt-3.5 border-t border-border/70 pt-3.5">
                <p className="mb-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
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
                    <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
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
                        <span className="rounded-full bg-current/15 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums">
                          {wordTypeCounts[wt]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Session Length Picker */}
              <div className="mt-3.5 border-t border-border/70 pt-3.5 flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Seans Uzunluğu
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...SESSION_LIMITS.map((value) => ({ value, label: `${value} kelime` })),
                    { value: 0, label: 'Tümü' },
                  ]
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
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-ink hover:border-ink/40 cursor-pointer"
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
                }${repeatCount > 1 ? ` × ${repeatCount}` : ''})`
              : uiMode === 'decay_refresh'
                ? 'Solan kelime yok — her şey canlı!'
                : 'Bu filtrede kelime yok'}
          </button>
        </section>
        </div>
      )}

      {uiMode !== 'sprint' && sessionPhase === 'active' && MATCH_TYPES.has(practiceType) && (
        <MatchGameBoard
          key={matchSessionKey}
          words={matchWords}
          variant={practiceType === 'match_audio' ? 'audio' : 'text'}
          passes={repeatCount}
          onExit={() => setSessionPhase('idle')}
          onReplay={restartSession}
          onRecordMatch={async (wordId, correct, responseMs) => {
            if (correct) {
              if (matchedOnceRef.current.has(wordId)) return;
              matchedOnceRef.current.add(wordId);
            }
            await recordReview({
              wordId,
              mode: 'classic',
              userAnswer: correct ? 'match' : '',
              result: correct ? 'exact' : 'wrong',
              hintCount: 0,
              responseMs,
            });
          }}
        />
      )}

      {uiMode !== 'sprint' &&
        sessionPhase === 'active' &&
        !MATCH_TYPES.has(practiceType) &&
        currentWord &&
        currentDecay &&
        currentVitalityStyle && (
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
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer',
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
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-medium text-ink-muted"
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

                  {/* Visual association cue image (hidden in dictation so audio is tested) */}
                  {showImageCue &&
                    !LISTENING_TYPES.has(practiceType) &&
                    practiceType !== 'sentence_order' && (
                    <WordIllustration
                      word={currentWord}
                      variant="banner"
                      className="mx-auto mt-4 max-w-[320px] rounded-2xl shadow-sm"
                    />
                  )}

                  {/* Prompt Area based on practiceType */}
                  {cloze ? (
                    <div className="py-5 text-center">
                      <span className="inline-block rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                        {practiceType === 'cloze' ? 'Eksik kelimeyi yaz' : 'Boşluğa uyan kelimeyi seç'}
                      </span>
                      <p className="mt-3 font-serif text-2xl font-semibold leading-relaxed text-ink">
                        {cloze.before}
                        <span
                          aria-label="boşluk"
                          className="mx-1 inline-block w-20 border-b-2 border-dashed border-terracotta"
                        />
                        {cloze.after}
                      </p>
                      <p className="mt-2 text-sm text-ink-muted">{currentWord.exampleTranslation}</p>
                      <p className="mt-1 text-xs font-semibold text-terracotta">
                        Kelimenin anlamı: {currentWord.turkish}
                      </p>
                    </div>
                  ) : practiceType === 'sentence_order' ? (
                    <div className="py-5 text-center">
                      <span className="inline-block rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                        İngilizce cümleyi kur
                      </span>
                      <p className="mt-3 font-serif text-2xl font-semibold leading-snug text-ink">
                        {currentWord.exampleTranslation}
                      </p>
                    </div>
                  ) : practiceType === 'tr_to_en' ||
                    practiceType === 'mcq_reverse' ||
                    practiceType === 'scramble' ? (
                    <div className={`${showImageCue ? 'py-5' : 'py-7'} text-center`}>
                      <span className="inline-block rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                        {practiceType === 'mcq_reverse'
                          ? 'İngilizce karşılığını seç'
                          : practiceType === 'scramble'
                            ? 'Harfleri sıraya koy'
                            : 'İngilizce karşılığını yaz'}
                      </span>
                      <p className="mt-3 font-serif text-3xl font-semibold leading-snug tracking-tight text-ink sm:text-4xl">
                        {currentWord.turkish}
                      </p>
                    </div>
                  ) : LISTENING_TYPES.has(practiceType) ? (
                    <div className="py-7 text-center">
                      <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber/35 bg-[var(--amber-soft)] text-amber">
                        <Volume2 className="h-8 w-8" />
                      </div>
                      <p className="font-serif text-xl font-semibold text-ink">
                        {practiceType === 'listen_choice'
                          ? 'Duyduğun kelimenin anlamını seç'
                          : practiceType === 'sentence_dictation'
                            ? 'Duyduğun İngilizce cümleyi yaz'
                            : 'Duyduğun İngilizce kelimeyi yaz'}
                      </p>
                      <p className="mt-1 text-xs text-ink-muted">
                        Ses otomatik oynatılır — tekrar dinlemek için aşağıdaki düğmeleri kullan.
                      </p>
                      <div className="mt-4 inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            speakEnglish(promptAudio, {
                              rate: settings.ttsRate,
                              accent: settings.ttsAccent,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-surface transition-opacity hover:opacity-90 cursor-pointer"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          Sesi Dinle
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            speakEnglish(promptAudio, {
                              rate: 0.7,
                              accent: settings.ttsAccent,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-3.5 py-2 font-mono text-xs font-semibold text-ink transition-colors hover:border-ink/40 cursor-pointer"
                        >
                          0.7x Yavaş
                        </button>
                      </div>
                    </div>
                  ) : (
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
                  )}

                  {/* Progressive Hint Display */}
                  {hintStep > 0 && (
                    <div className="mb-4 space-y-2 rounded-2xl border border-amber/35 bg-[var(--amber-soft)] p-3 text-center">
                      <p className="font-mono text-sm font-semibold tracking-[0.14em] text-ink">
                        {practiceType === 'sentence_dictation'
                          ? currentWord.exampleTranslation || currentWord.turkish
                          : generateProgressiveHint(
                              cloze
                                ? cloze.answer
                                : practiceType === 'tr_to_en' || practiceType === 'dictation'
                                  ? currentWord.english
                                  : currentWord.turkish,
                              Math.min(hintStep, 3),
                            )}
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

                  {/* Answer Input: MCQ / Speaking / Typing Form */}
                  {practiceType === 'speaking' ? (
                    <div className="space-y-3">
                      <p className="text-center text-xs text-ink-muted">
                        Türkçe anlam:{' '}
                        <strong className="font-semibold text-ink">
                          {currentWord.turkish}
                        </strong>
                      </p>

                      {speechSupported ? (
                        <div className="flex flex-col items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleStartSpeaking()}
                            className={`inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold transition-all active:scale-[0.98] ${
                              isListening
                                ? 'bg-terracotta text-[#FFFDF8] shadow-md animate-pulse'
                                : 'bg-ink text-surface hover:opacity-95'
                            }`}
                          >
                            {isListening ? (
                              <>
                                <MicOff className="h-4.5 w-4.5" />
                                Dinleniyor… (Durdurmak için tıkla)
                              </>
                            ) : (
                              <>
                                <Mic className="h-4.5 w-4.5" />
                                Mikrofona Konuş
                              </>
                            )}
                          </button>

                          {spokenTranscript && (
                            <p className="font-mono text-xs text-emerald">
                              Duyulan: &ldquo;{spokenTranscript}&rdquo;
                            </p>
                          )}
                          {speechError && (
                            <p className="text-center text-xs text-terracotta">
                              {speechError}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-amber/35 bg-[var(--amber-soft)] px-3 py-2 text-center text-[11px] leading-relaxed text-ink">
                          Bu tarayıcıda sesli tanıma desteklenmiyor — aşağıdan yazarak veya Dinle &amp; Yaz moduyla devam edebilirsin.
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void processAnswer(inputValue, false);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          ref={inputRef}
                          type="text"
                          value={inputValue}
                          onChange={(e) => setInputValue(e.target.value)}
                          placeholder="Yine de yaz: İngilizce kelime..."
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2.5 text-center text-sm text-ink placeholder:text-ink-muted/70 focus:border-ink focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="shrink-0 rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink/40"
                        >
                          Kontrol Et
                        </button>
                      </form>
                    </div>
                  ) : TILE_TYPES.has(practiceType) ? (
                    <TileComposer
                      key={currentIndex}
                      tiles={tiles}
                      separator={practiceType === 'scramble' ? '' : ' '}
                      onSubmit={(answer) => {
                        setInputValue(answer);
                        void processAnswer(answer);
                      }}
                    />
                  ) : CHOICE_TYPES.has(practiceType) ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {mcqChoices.map((choice, idx) => {
                        const selected = selectedMcqId === choice.id;
                        return (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => void processAnswer('', false, choice)}
                            className={[
                              'flex min-h-[52px] w-full items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left text-sm font-medium transition-all active:scale-[0.98] cursor-pointer',
                              selected
                                ? 'border-ink bg-ink text-surface shadow-sm'
                                : 'border-border bg-bg text-ink hover:border-ink/40 hover:bg-surface-elevated',
                            ].join(' ')}
                          >
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated font-mono text-[11px] font-semibold text-ink-muted">
                              {idx + 1}
                            </span>
                            <span className="min-w-0 flex-1 leading-snug break-words">
                              {choice.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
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
                        placeholder={
                          practiceType === 'sentence_dictation'
                            ? 'Duyduğun cümleyi yaz...'
                            : practiceType === 'tr_to_en' || practiceType === 'cloze'
                            ? 'İngilizce kelimeyi yaz...'
                            : practiceType === 'dictation'
                              ? 'Duyduğun İngilizce kelimeyi yaz...'
                              : 'Türkçe anlamını yaz...'
                        }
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
                  )}

                  {activeLanguageNotice && (
                    <p
                      role="status"
                      className="mt-3 rounded-xl border border-amber/35 bg-[var(--amber-soft)] px-3 py-2 text-center text-sm font-medium text-ink"
                    >
                      {activeLanguageNotice}
                    </p>
                  )}

                  {/* Secondary helper actions */}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    {maxHintStep > 0 ? (
                      <button
                        type="button"
                        onClick={handleRevealHint}
                        disabled={hintStep >= maxHintStep}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-amber/50 disabled:opacity-45"
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-amber" />
                        {hintStep === 0
                          ? 'İpucu Aç'
                          : hintStep === 3 && currentWord.mnemonic
                            ? 'Çağrışım İpucu'
                            : hintStep >= maxHintStep
                              ? 'Tüm İpuçları Açık'
                              : `Daha Fazla (${hintStep}/${maxHintStep})`}
                      </button>
                    ) : (
                      <span className="font-mono text-[11px] text-ink-muted">
                        {CHOICE_TYPES.has(practiceType) ? 'İpucu: 1–4 tuşlarıyla da seçebilirsin' : ''}
                      </span>
                    )}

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
                            {practiceOnly ? (
                              <>
                                <div className="animate-stamp-pop inline-flex max-w-full items-center justify-center gap-1.5 rounded-xl border-2 border-emerald bg-[var(--emerald-soft)] px-3.5 py-1.5 font-mono text-xs font-bold tracking-[0.06em] text-emerald">
                                  <Check className="h-4 w-4 shrink-0" />
                                  <span>{verdict.result === 'close' ? 'YAKIN DOĞRU' : 'DOĞRU'}</span>
                                </div>
                                <span className="text-[11px] font-medium text-ink-muted">
                                  Seans içi tekrar, sayaç daha önce ilerlemişti.
                                </span>
                              </>
                            ) : lastReviewMeta?.movedToKnown ? (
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
                                        )} ${isDrillSession ? '' : 'farklı zamanlı '}doğru cevap daha.`}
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
                              <span>{!practiceOnly && isToLearn(currentWord) ? 'YANLIŞ · ÖĞRENİLECEKLERDE' : 'YANLIŞ'}</span>
                            </div>
                            {practiceOnly && (
                              <span className="text-[11px] font-medium text-ink-muted">
                                Cümle hataları kelimenin öğrenme sayacını düşürmez.
                              </span>
                            )}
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
                        <span
                          className={
                            ENGLISH_ANSWER_TYPES.has(practiceType)
                              ? 'font-serif text-3xl font-semibold leading-snug text-ink'
                              : 'font-serif text-lg text-ink-muted'
                          }
                        >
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
                      <p
                        className={
                          ENGLISH_ANSWER_TYPES.has(practiceType)
                            ? 'mt-1.5 font-serif text-lg text-ink-muted'
                            : 'mt-1.5 font-serif text-3xl font-semibold leading-snug text-ink'
                        }
                      >
                        {currentWord.turkish}
                      </p>

                      {(cloze || SENTENCE_TYPES.has(practiceType)) && (
                        <div className="mx-auto mt-3 max-w-md rounded-xl border border-border bg-surface-elevated px-3 py-2.5">
                          <div className="flex items-center justify-center gap-2">
                            <p className="font-serif text-base font-semibold text-ink">{currentSentence}</p>
                            <button
                              type="button"
                              onClick={() =>
                                speakEnglish(currentSentence, {
                                  rate: settings.ttsRate,
                                  accent: settings.ttsAccent,
                                })
                              }
                              aria-label="Cümleyi dinle"
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">{currentWord.exampleTranslation}</p>
                        </div>
                      )}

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

                    {/* SM-2 Spaced Repetition Rating Strip */}
                    {verdict &&
                      (verdict.result === 'exact' || verdict.result === 'close') &&
                      !currentIsSticky &&
                      preReviewSrs &&
                      (() => {
                        if (isBeforeReviewDay(preReviewSrs, Date.now())) {
                          return (
                            <p className="mt-4 rounded-xl border border-border bg-surface-elevated/70 p-3 text-xs text-ink-muted">
                              Tekrar günü henüz gelmediği için aralık değişmedi. Sonraki tekrar:{' '}
                              <span className="font-medium text-emerald">
                                {formatNextReviewLabel(currentWord.nextReviewAt)}
                              </span>
                            </p>
                          );
                        }
                        const previews = previewSrsIntervals(preReviewSrs);
                        const nextLabel =
                          formatNextReviewLabel(currentWord.nextReviewAt) ??
                          (selectedSrsRating
                            ? `${previews[selectedSrsRating].label} sonra`
                            : null);
                        return (
                          <div className="mt-4 rounded-xl border border-border bg-surface-elevated/70 p-3">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                                Hatırlama Zorluğu (SM-2)
                              </span>
                              {nextLabel && (
                                <span className="font-mono text-[11px] font-medium text-emerald">
                                  Sonraki tekrar: {nextLabel}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(
                                [
                                  { id: 'hard', label: 'Zor', activeClass: 'border-amber bg-amber text-surface' },
                                  { id: 'good', label: 'İyi', activeClass: 'border-emerald bg-emerald text-surface' },
                                  { id: 'easy', label: 'Kolay', activeClass: 'border-ink bg-ink text-surface' },
                                ] as const
                              ).map((opt) => {
                                const active = selectedSrsRating === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => void handleSelectSrsRating(opt.id)}
                                    className={[
                                      'flex flex-col items-center justify-center rounded-lg border px-2 py-2 transition-all active:scale-[0.98] cursor-pointer',
                                      active
                                        ? opt.activeClass
                                        : 'border-border bg-surface text-ink hover:border-ink/35',
                                    ].join(' ')}
                                  >
                                    <span className="text-xs font-semibold leading-tight">
                                      {opt.label}
                                    </span>
                                    <span
                                      className={`mt-0.5 font-mono text-[11px] leading-none ${
                                        active ? 'opacity-90' : 'text-ink-muted'
                                      }`}
                                    >
                                      {previews[opt.id].label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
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
                  <p className="mt-1.5 text-center text-[11px] text-ink-muted">
                    İpucu: Enter tuşuyla da ilerleyebilirsin
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="hidden items-center justify-center gap-3 font-mono text-[11px] text-ink-muted md:flex">
            <span><kbd className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-ink">R</kbd> Dinle</span>
            <span><kbd className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-ink">H</kbd> İpucu</span>
            <span><kbd className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-ink">1-4</kbd> Şık Seç</span>
            <span><kbd className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-ink">Enter</kbd> Sonraki</span>
          </p>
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
              onClick={restartSession}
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
            Hız Sprinti
          </h2>
          <p className="mx-auto mt-1.5 max-w-[270px] text-xs leading-relaxed text-ink-muted">
            Süre dolmadan olabildiğince çok Türkçe anlam yaz. Arka arkaya doğrular kombo çarpanını{' '}
            <strong className="font-mono text-ink">x5</strong>’e çıkarır! Yanlış ve paslar doğrudan
            Öğrenileceklere eklenir.
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Sprint süresi">
            {SPRINT_DURATIONS.map((duration) => (
              <button
                key={duration}
                type="button"
                aria-pressed={sprintDuration === duration}
                onClick={() => {
                  setSprintDuration(duration);
                  setSprintBest(readSprintBest(duration));
                }}
                className={[
                          'rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer',
                          sprintDuration === duration
                            ? 'border-ink bg-ink text-surface shadow-sm'
                            : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/35 hover:text-ink',
                        ].join(' ')}
              >
                {duration} sn
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Sprint kelimeleri">
            {(
              [
                { id: 'all', label: 'Tüm kelimeler' },
                { id: 'studied', label: `Çalıştıklarım (${studiedCount})` },
              ] as const
            ).map((scope) => (
              <button
                key={scope.id}
                type="button"
                aria-pressed={sprintScope === scope.id}
                onClick={() => setSprintScope(scope.id)}
                className={[
                          'rounded-full border px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer',
                          sprintScope === scope.id
                            ? 'border-ink bg-ink text-surface shadow-sm'
                            : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/35 hover:text-ink',
                        ].join(' ')}
              >
                {scope.label}
              </button>
            ))}
          </div>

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
            Sprint Başlat ({sprintDuration} sn)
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
              <p className="text-[11px] text-ink-muted">Yanıtlanan</p>
            </div>
            <div className="rounded-2xl border border-emerald/30 bg-[var(--emerald-soft)] p-3">
              <p className="font-mono text-xl font-bold text-emerald">{sprintCorrect}</p>
              <p className="text-[11px] text-ink-muted">Doğru</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface-elevated p-3">
              <p className="font-mono text-xl font-bold text-ink">%{sprintAccuracy}</p>
              <p className="text-[11px] text-ink-muted">Doğruluk</p>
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
            Tekrar Sprint ({sprintDuration} sn)
          </button>
        </section>
      )}

      <PlacementTestModal
        open={placementOpen}
        onClose={() => setPlacementOpen(false)}
        onApplied={(lvl, promoted) => {
          setSelectedLevel(lvl);
          setSelectedFilter('learning');
          onToast(
            promoted > 0
              ? `${lvl} seviyesi uygulandı (${promoted} alt seviye kelime Öğrenildi olarak işaretlendi)`
              : `Önerilen seviye: ${lvl}`,
          );
        }}
      />
    </div>
  );
}
