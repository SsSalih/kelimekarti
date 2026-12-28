import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  BookmarkCheck,
  BookOpen,
  BookOpenText,
  CheckCircle2,
  Cloud,
  CloudOff,
  GraduationCap,
  HardDrive,
  ListTodo,
  Moon,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { ActiveTab } from './types/contracts';
import type { SyncStatus, VocabWord, WordLevel, WordType } from './types/vocab';
import type { ReviewDeckFilter } from './lib/sessionEngine';
import { runBackHandler, useBackHandler } from './lib/backButton';
import { isNeedsRefresh } from './lib/decay';
import { isGrammarNeedsRefresh } from './lib/grammarEngine';
import { isNativeCapacitor } from './lib/serverSync';
import { APP_VERSION, checkForAppUpdate, type AppUpdateInfo } from './lib/appUpdater';
import { useReportedWord } from './lib/cardReports';
import { listenForStorageProblem } from './lib/errorLog';
import { useVocab } from './context/VocabContext';
import type { StudyUnit } from './lib/units';
import { DeckView } from './components/DeckView';
import { NotebookView } from './components/NotebookView';
import { LearnedView } from './components/LearnedView';
import { LearnListView } from './components/LearnListView';
import { isToLearn } from './lib/wordState';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ReportCardDialog } from './components/ReportCardDialog';

// Pages other than the word lists load when they are first opened
const GrammarView = lazy(() => import('./components/GrammarView').then((m) => ({ default: m.GrammarView })));
const GrammarReviewSession = lazy(() => import('./components/GrammarReviewSession').then((m) => ({ default: m.GrammarReviewSession })));
const ReviewView = lazy(() => import('./components/ReviewView').then((m) => ({ default: m.ReviewView })));
const SpecialPracticeView = lazy(() => import('./components/SpecialPracticeView').then((m) => ({ default: m.SpecialPracticeView })));
const InsightsView = lazy(() => import('./components/InsightsView').then((m) => ({ default: m.InsightsView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const AddWordSheet = lazy(() => import('./components/AddWordSheet').then((m) => ({ default: m.AddWordSheet })));

const SYNC_PILL_META: Record<
  SyncStatus['state'],
  { label: string; className: string }
> = {
  local_only: {
    label: 'Cihazda',
    className: 'border-border bg-surface-elevated text-ink-muted',
  },
  idle: {
    label: 'Senkron',
    className: 'border-emerald/35 bg-[var(--emerald-soft)] text-emerald',
  },
  syncing: {
    label: 'Senkronize…',
    className: 'border-amber/35 bg-[var(--amber-soft)] text-amber',
  },
  offline: {
    label: 'Çevrimdışı',
    className: 'border-amber/35 bg-[var(--amber-soft)] text-amber',
  },
  error: {
    label: 'Hata',
    className: 'border-terracotta/35 bg-[var(--terracotta-soft)] text-terracotta',
  },
};

function SyncPillIcon({ state }: { state: SyncStatus['state'] }) {
  switch (state) {
    case 'idle':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'syncing':
      return <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />;
    case 'offline':
      return <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'error':
      return <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'local_only':
    default:
      return <HardDrive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
}

export function App() {
  const { words, grammarProgress, settings, syncStatus, isLoading, updateSettings } = useVocab();

  const [activeTab, setActiveTab] = useState<ActiveTab>('deck');
  const [reviewFilter, setReviewFilter] = useState<ReviewDeckFilter>('all');
  const [reviewLevel, setReviewLevel] = useState<WordLevel | 'all'>('all');
  const [reviewWordType, setReviewWordType] = useState<WordType | 'all'>('all');
  const [reviewUnitWordIds, setReviewUnitWordIds] = useState<string[] | undefined>(undefined);
  const [reviewUnitLabel, setReviewUnitLabel] = useState<string | undefined>(undefined);
  const [reviewDrill, setReviewDrill] = useState(false);
  const [reviewLaunchKey, setReviewLaunchKey] = useState(0);
  const [reviewKind, setReviewKind] = useState<'words' | 'grammar' | 'special'>('words');
  const [grammarRuleId, setGrammarRuleId] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingWord, setEditingWord] = useState<VocabWord | null>(null);

  const [sheetWasOpened, setSheetWasOpened] = useState(false);
  useEffect(() => {
    if (sheetOpen) setSheetWasOpened(true);
  }, [sheetOpen]);
  const reportedWord = useReportedWord();

  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  useEffect(() => {
    if (!isNativeCapacitor()) return;
    let active = true;
    checkForAppUpdate()
      .then((info) => {
        if (active && info.hasUpdate) {
          setUpdateInfo(info);
        }
      })
      .catch(() => {
        // Silent background check on APK launch
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((message: string, undo?: () => void) => {
    setToast({ message, undo });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, undo ? 6000 : 2800);
  }, []);

  useEffect(
    () =>
      listenForStorageProblem(() =>
        showToast('Cihazda yer kalmadı ya da kayıt kapalı: yeni ilerleme kaydedilmiyor.'),
      ),
    [showToast],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const isDark = useMemo(() => {
    if (settings.theme === 'dark') return true;
    if (settings.theme === 'light') return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }, [settings.theme]);

  const notebookCount = useMemo(
    () => words.filter((w) => Boolean(w.inNotebook)).length,
    [words],
  );

  const toLearnCount = useMemo(() => words.filter(isToLearn).length, [words]);

  const knownCount = useMemo(
    () => words.filter((w) => w.status === 'known').length,
    [words],
  );

  const decayCount = useMemo(() => {
    let count = 0;
    for (const word of words) {
      if (isNeedsRefresh(word, settings.decayHalfLifeDays)) {
        count += 1;
      }
    }
    return count;
  }, [words, settings.decayHalfLifeDays]);

  const grammarDueCount = useMemo(() => {
    let count = 0;
    for (const p of Object.values(grammarProgress)) {
      if (p.status === 'learning' || isGrammarNeedsRefresh(p, settings.decayHalfLifeDays)) {
        count += 1;
      }
    }
    return count;
  }, [grammarProgress, settings.decayHalfLifeDays]);

  const handleToggleTheme = useCallback(() => {
    void updateSettings({ theme: isDark ? 'light' : 'dark' });
  }, [isDark, updateSettings]);

  const handleOpenAdd = useCallback(() => {
    setEditingWord(null);
    setSheetOpen(true);
  }, []);

  const handleEditWord = useCallback((word: VocabWord) => {
    setEditingWord(word);
    setSheetOpen(true);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setSheetOpen(false);
    setEditingWord(null);
  }, []);

  const handleStartReview = useCallback(
    (
      filter: ReviewDeckFilter,
      level: WordLevel | 'all' = 'all',
      wordType: WordType | 'all' = 'all',
    ) => {
      setReviewFilter(filter);
      setReviewLevel(level);
      setReviewWordType(wordType);
      setReviewUnitWordIds(undefined);
      setReviewUnitLabel(undefined);
      setReviewLaunchKey((k) => k + 1);
      setActiveTab('review');
    },
    []
  );

  /** Opens the review page with these words and no others. */
  const handleStudyWords = useCallback(
    (studied: readonly VocabWord[], label: string, drill = false) => {
      setReviewFilter('all');
      setReviewLevel('all');
      setReviewWordType('all');
      setReviewUnitWordIds(studied.map((word) => word.id));
      setReviewUnitLabel(label);
      setReviewDrill(drill);
      setReviewLaunchKey((k) => k + 1);
      setActiveTab('review');
      window.scrollTo({ top: 0 });
    },
    [],
  );

  const handleStartUnitReview = useCallback(
    (unit: StudyUnit) => handleStudyWords(unit.words, `${unit.code} Grubu`),
    [handleStudyWords],
  );

  /** The review tab itself always opens the general page. */
  const handleOpenReview = useCallback(() => {
    setReviewUnitWordIds(undefined);
    setReviewUnitLabel(undefined);
    setReviewLaunchKey((k) => (activeTab === 'review' ? k : k + 1));
    setActiveTab('review');
  }, [activeTab]);

  const handleOpenGrammar = useCallback(() => {
    setGrammarRuleId(null);
    setActiveTab('grammar');
  }, []);

  // A word session that was just started always shows the words side
  useEffect(() => setReviewKind('words'), [reviewLaunchKey]);

  const handleStartDecayRefresh = useCallback(() => {
    setReviewFilter('decay');
    setReviewLevel('all');
    setReviewWordType('all');
    setReviewUnitWordIds(undefined);
    setReviewUnitLabel(undefined);
    setReviewLaunchKey((k) => k + 1);
    setActiveTab('review');
  }, []);

  const handleStartLeechReview = useCallback(() => {
    setReviewFilter('leech');
    setReviewLevel('all');
    setReviewWordType('all');
    setReviewUnitWordIds(undefined);
    setReviewUnitLabel(undefined);
    setReviewLaunchKey((k) => k + 1);
    setActiveTab('review');
  }, []);

  useBackHandler(sheetOpen, handleCloseSheet);

  // Pages visited before this one, for the back button
  const tabHistory = useRef<ActiveTab[]>([]);
  const shownTab = useRef(activeTab);
  useEffect(() => {
    if (shownTab.current === activeTab) return;
    tabHistory.current = [...tabHistory.current, shownTab.current].slice(-20);
    shownTab.current = activeTab;
  }, [activeTab]);

  const lastExitPress = useRef(0);
  useEffect(() => {
    window.murekkepBack = () => {
      if (runBackHandler()) return true;
      const previous = tabHistory.current.pop();
      if (previous) {
        shownTab.current = previous;
        setActiveTab(previous);
        return true;
      }
      if (Date.now() - lastExitPress.current < 2500) {
        lastExitPress.current = 0;
        return false;
      }
      lastExitPress.current = Date.now();
      showToast('Çıkmak için bir kez daha geri bas');
      return true;
    };
    return () => {
      delete window.murekkepBack;
    };
  }, [showToast]);

  const syncMeta = SYNC_PILL_META[syncStatus.state];

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-bg text-ink md:flex">
      {/* Desktop Editorial Left Sidebar */}
      <aside
        aria-label="Masaüstü gezinme"
        className="hidden md:flex md:w-64 lg:w-72 shrink-0 sticky top-0 h-dvh flex-col justify-between border-r border-border/80 bg-surface/75 backdrop-blur-md px-4 py-6"
      >
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setActiveTab('deck')}
            className="block text-left cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/50 rounded-xl px-2 py-1"
            aria-label="Mürekkep ana sayfa"
          >
            <div className="inline-flex items-baseline gap-1.5">
              <span className="font-serif text-[1.7rem] font-semibold tracking-tight leading-none text-ink group-hover:opacity-85 transition-opacity">
                Mürekkep
              </span>
              <span
                className="inline-block w-1.5 h-1.5 rounded-full bg-terracotta mb-0.5 shrink-0"
                aria-hidden="true"
              />
              <span className="font-mono text-[11px] text-ink-muted ml-0.5 leading-none">
                v{APP_VERSION}
              </span>
            </div>
            <p className="mt-1 font-sans text-xs text-ink-muted">
              Kişisel Kelime Defteri
            </p>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-terracotta px-4 py-3 text-sm font-semibold text-[#FFFDF8] shadow-[0_6px_16px_-6px_rgba(184,66,44,0.5)] transition-all hover:brightness-105 active:scale-[0.98] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            <span>Yeni Kelime Ekle</span>
          </button>

          <nav aria-label="Ana bölümler" className="space-y-1">
            <button
              type="button"
              onClick={() => setActiveTab('deck')}
              aria-current={activeTab === 'deck' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'deck'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <BookOpen
                  className={`w-4.5 h-4.5 ${activeTab === 'deck' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Tüm Kelimeler</span>
              </span>
              <span className="rounded-full bg-bg px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink-muted border border-border/60">
                {words.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notebook')}
              aria-current={activeTab === 'notebook' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'notebook'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <BookmarkCheck
                  className={`w-4.5 h-4.5 ${activeTab === 'notebook' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Kelime Defterim</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums border ${
                  notebookCount > 0
                    ? 'bg-[var(--terracotta-soft)] border-terracotta/30 text-terracotta'
                    : 'bg-bg border-border/60 text-ink-muted'
                }`}
              >
                {notebookCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tolearn')}
              aria-current={activeTab === 'tolearn' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'tolearn'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <ListTodo
                  className={`w-4.5 h-4.5 ${activeTab === 'tolearn' ? 'stroke-[2.2] text-amber' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Öğrenilecekler</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums border ${
                  toLearnCount > 0
                    ? 'bg-[var(--amber-soft)] border-amber/35 text-amber'
                    : 'bg-bg border-border/60 text-ink-muted'
                }`}
              >
                {toLearnCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('learned')}
              aria-current={activeTab === 'learned' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'learned'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <BookCheck
                  className={`w-4.5 h-4.5 ${activeTab === 'learned' ? 'stroke-[2.2] text-emerald' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Öğrendiklerim</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums border ${
                  knownCount > 0
                    ? 'bg-[var(--emerald-soft)] border-emerald/30 text-emerald'
                    : 'bg-bg border-border/60 text-ink-muted'
                }`}
              >
                {knownCount}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenGrammar}
              aria-current={activeTab === 'grammar' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'grammar'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <GraduationCap
                  className={`w-4.5 h-4.5 ${activeTab === 'grammar' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Gramer</span>
              </span>
              {grammarDueCount > 0 ? (
                <span className="rounded-full bg-[var(--amber-soft)] border border-amber/35 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber">
                  {grammarDueCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={handleOpenReview}
              aria-current={activeTab === 'review' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'review'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <RotateCcw
                  className={`w-4.5 h-4.5 ${activeTab === 'review' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Tekrar Et</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('insights')}
              aria-current={activeTab === 'insights' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'insights'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Network
                  className={`w-4.5 h-4.5 ${activeTab === 'insights' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Analiz</span>
              </span>
              {decayCount > 0 && (
                <span className="rounded-full bg-[var(--amber-soft)] border border-amber/35 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber">
                  {decayCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-current={activeTab === 'settings' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-surface-elevated text-ink shadow-sm border border-border/80'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated/60 border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <SlidersHorizontal
                  className={`w-4.5 h-4.5 ${activeTab === 'settings' ? 'stroke-[2.2] text-terracotta' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span>Ayarlar</span>
              </span>
            </button>
          </nav>
        </div>

        <div className="space-y-2 border-t border-border/70 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-medium tracking-tight transition-colors cursor-pointer hover:opacity-85 ${syncMeta.className}`}
            title={syncStatus.errorMessage || `Bulut durumu: ${syncMeta.label}`}
          >
            <span className="inline-flex items-center gap-1.5">
              <SyncPillIcon state={syncStatus.state} />
              <span>{syncMeta.label}</span>
            </span>
            <span className="text-[11px] opacity-75">Ayarlar</span>
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            className="w-full flex items-center justify-between gap-2 rounded-xl border border-border bg-bg px-3 py-2 text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
            aria-label={isDark ? 'Açık kağıt temasına geç' : 'Gece masası temasına geç'}
          >
            <span className="inline-flex items-center gap-2">
              {isDark ? (
                <Sun className="w-4 h-4 text-amber" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isDark ? 'Gece Masası' : 'Açık Kağıt'}</span>
            </span>
            <span className="text-[11px] opacity-70">Değiştir</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 max-w-full flex flex-col relative min-h-dvh">
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 w-full max-w-full overflow-x-clip pt-safe bg-bg/90 backdrop-blur-md border-b border-border/80">
          <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab('deck')}
              className="min-w-0 shrink inline-flex items-baseline gap-1 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/50 rounded-lg px-1 py-0.5 -ml-1"
              aria-label="Mürekkep ana sayfa"
            >
              <span className="truncate font-serif text-[1.35rem] sm:text-[1.45rem] font-semibold tracking-tight leading-none text-ink group-hover:opacity-85 transition-opacity">
                Mürekkep
              </span>
              <span
                className="inline-block w-1.5 h-1.5 rounded-full bg-terracotta mb-0.5 shrink-0"
                aria-hidden="true"
              />
              <span className="hidden sm:inline font-mono text-[11px] text-ink-muted ml-0.5 leading-none shrink-0">
                v{APP_VERSION}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('notebook')}
                aria-current={activeTab === 'notebook' ? 'page' : undefined}
                className={`h-8 inline-flex items-center gap-1 px-2 min-[400px]:px-2.5 rounded-full border text-[11px] font-semibold tracking-tight transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'notebook'
                    ? 'border-terracotta bg-terracotta text-[#FFFDF8]'
                    : 'border-terracotta/35 bg-[var(--terracotta-soft)] text-terracotta hover:border-terracotta/60'
                }`}
                aria-label={`Kelime Defterim (${notebookCount})`}
                title="Kelime Defterim"
              >
                <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden min-[400px]:inline leading-none">Defterim</span>
                <span className="font-mono text-[11px] tabular-nums leading-none opacity-90">
                  {notebookCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`h-8 inline-flex items-center gap-1.5 px-2 min-[450px]:px-2.5 rounded-full border text-[11px] font-medium tracking-tight transition-colors cursor-pointer shrink-0 hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${syncMeta.className}`}
                title={syncStatus.errorMessage || `Bulut durumu: ${syncMeta.label}`}
                aria-label={`Senkronizasyon durumu: ${syncMeta.label}. Ayarlara git`}
              >
                <SyncPillIcon state={syncStatus.state} />
                <span className="hidden min-[450px]:inline leading-none">{syncMeta.label}</span>
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                className="w-8 h-8 shrink-0 rounded-full border border-border bg-surface text-ink-muted hover:text-ink hover:bg-surface-elevated inline-flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40"
                aria-label={isDark ? 'Açık kağıt temasına geç' : 'Gece masası temasına geç'}
                title={isDark ? 'Açık Kağıt' : 'Gece Masası'}
              >
                {isDark ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                aria-current={activeTab === 'settings' ? 'page' : undefined}
                className={`w-8 h-8 shrink-0 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'settings'
                    ? 'border-ink bg-ink text-surface'
                    : 'border-border bg-surface text-ink-muted hover:text-ink hover:bg-surface-elevated'
                }`}
                aria-label="Ayarlar"
                title="Ayarlar"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Update Banner (Android APK only) */}
        {updateInfo?.hasUpdate && !updateDismissed && (
          <div className="w-full max-w-6xl mx-auto px-4 md:px-8 lg:px-10 pt-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber/40 bg-[var(--amber-soft)] px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">
                  Yeni sürüm hazır (v{updateInfo.latestVersion})
                </p>
                <p className="text-[11px] text-ink-muted">
                  Mevcut sürüm: v{updateInfo.currentVersion}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={updateInfo.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-amber px-3 py-1.5 text-[11px] font-semibold text-[#FFFDF8] transition-opacity hover:opacity-90"
                >
                  Güncelle
                </a>
                <button
                  type="button"
                  onClick={() => setUpdateDismissed(true)}
                  aria-label="Güncelleme uyarısını kapat"
                  className="rounded-full p-1 text-ink-muted hover:bg-surface/60 hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="w-full min-w-0 max-w-6xl mx-auto flex-1 overflow-x-clip px-3.5 sm:px-4 pt-4 pb-safe-nav md:px-8 md:py-7 lg:px-10 lg:py-8">
          <ErrorBoundary resetKey={activeTab}>
          <Suspense fallback={<p role="status" className="py-16 text-center text-sm text-ink-muted">Sayfa açılıyor…</p>}>
          {isLoading ? (
            <div className="paper-card rounded-2xl p-8 mt-6 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[var(--terracotta-soft)] text-terracotta flex items-center justify-center">
                <Cloud className="w-4 h-4 animate-pulse" aria-hidden="true" />
              </div>
              <p className="font-serif text-lg text-ink">Mürekkep hazırlanıyor…</p>
              <p className="text-xs text-ink-muted">Kart desten cihazından yükleniyor.</p>
            </div>
          ) : activeTab === 'deck' ? (
            <DeckView
              onAddClick={handleOpenAdd}
              onEditWord={handleEditWord}
              onOpenNotebook={() => setActiveTab('notebook')}
              onStartReview={handleStartReview}
              onStartUnitReview={handleStartUnitReview}
              onToast={showToast}
            />
          ) : activeTab === 'notebook' ? (
            <NotebookView
              onAddClick={handleOpenAdd}
              onEditWord={handleEditWord}
              onStudy={handleStudyWords}
              onBrowseAll={() => setActiveTab('deck')}
              onOpenList={setActiveTab}
              onToast={showToast}
            />
          ) : activeTab === 'learned' ? (
            <LearnedView
              onEditWord={handleEditWord}
              onStudy={handleStudyWords}
              onOpenList={setActiveTab}
              onToast={showToast}
            />
          ) : activeTab === 'tolearn' ? (
            <LearnListView
              onEditWord={handleEditWord}
              onStudy={handleStudyWords}
              onOpenList={setActiveTab}
              onBrowseUnits={() => setActiveTab('deck')}
              onToast={showToast}
            />
          ) : activeTab === 'grammar' ? (
            <GrammarView key={grammarRuleId ?? 'path'} initialRuleId={grammarRuleId} onToast={showToast} />
          ) : activeTab === 'review' ? (
            <div className="space-y-4">
              {!reviewUnitWordIds && (
                <div
                  role="tablist"
                  aria-label="Tekrar türü"
                  className="mx-auto grid max-w-2xl grid-cols-3 gap-1 rounded-2xl border border-border bg-surface-elevated p-1"
                >
                  {(
                    [
                      { id: 'words', label: 'Kelimeler', icon: BookOpenText },
                      { id: 'grammar', label: 'Gramer', icon: GraduationCap },
                      { id: 'special', label: 'Özel', icon: Sparkles },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={reviewKind === id}
                      onClick={() => setReviewKind(id)}
                      className={`flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-all ${
                        reviewKind === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {reviewKind === 'special' && !reviewUnitWordIds ? (
                <SpecialPracticeView />
              ) : reviewKind === 'grammar' && !reviewUnitWordIds ? (
                <GrammarReviewSession
                  initialFilter="all"
                  onExit={handleOpenGrammar}
                  onOpenRule={(ruleId) => {
                    setGrammarRuleId(ruleId);
                    setActiveTab('grammar');
                  }}
                  onToast={showToast}
                />
              ) : (
            <ReviewView
              key={reviewLaunchKey}
              initialFilter={reviewFilter}
              initialLevel={reviewLevel}
              initialWordType={reviewWordType}
              initialUnitWordIds={reviewUnitWordIds}
              initialUnitLabel={reviewUnitLabel}
              drill={reviewDrill}
              onAddClick={handleOpenAdd}
              onToast={showToast}
            />
              )}
            </div>
          ) : activeTab === 'insights' ? (
            <InsightsView
              onStartDecayRefresh={handleStartDecayRefresh}
              onStartLeechReview={handleStartLeechReview}
              onToast={showToast}
            />
          ) : (
            <SettingsView onToast={showToast} />
          )}
          </Suspense>
          </ErrorBoundary>
        </main>

        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6 md:left-[calc(50%+8rem)] lg:left-[calc(50%+9rem)] z-40 w-max max-w-[calc(100vw-2rem)] pointer-events-none"
          >
            <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-ink text-bg text-xs font-medium leading-snug text-center tracking-tight shadow-lg break-words animate-toast-in">
              <span className="min-w-0">{toast.message}</span>
              {toast.undo && (
                <button
                  type="button"
                  onClick={() => {
                    toast.undo?.();
                    setToast(null);
                  }}
                  className="pointer-events-auto -my-1 min-h-9 shrink-0 rounded-full border border-bg/40 px-3 font-semibold"
                >
                  Geri al
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mobile Fixed 5-Slot Bottom Navigation */}
        <nav
          aria-label="Ana gezinme"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 pointer-events-none"
        >
          <div className="w-full overflow-x-clip pointer-events-auto bg-surface/95 backdrop-blur-md border-t border-border/90 pb-safe px-2 pt-1.5 shadow-[0_-4px_20px_-10px_rgba(28,25,23,0.12)]">
            <div className="grid grid-cols-5 items-end">
              <button
                type="button"
                onClick={() => setActiveTab('deck')}
                aria-current={activeTab === 'deck' ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'deck'
                    ? 'text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <BookOpen
                  className={`w-5 h-5 ${activeTab === 'deck' ? 'stroke-[2.2]' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium leading-none tracking-tight">
                  Kartlar
                </span>
              </button>

              <button
                type="button"
                onClick={handleOpenGrammar}
                aria-current={activeTab === 'grammar' ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'grammar'
                    ? 'text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span className="relative">
                  <GraduationCap
                    className={`w-5 h-5 ${activeTab === 'grammar' ? 'stroke-[2.2]' : 'stroke-[1.7]'}`}
                    aria-hidden="true"
                  />
                  {grammarDueCount > 0 && (
                    <span
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber ring-2 ring-surface"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="text-[11px] font-medium leading-none tracking-tight">
                  Gramer
                </span>
              </button>

              <div className="flex flex-col items-center justify-end pb-0.5">
                <button
                  type="button"
                  onClick={handleOpenAdd}
                  aria-label="Yeni kelime ekle"
                  className="-mt-5 w-12 h-12 rounded-2xl bg-terracotta text-[#FFFDF8] border-2 border-surface shadow-[0_6px_16px_-4px_rgba(184,66,44,0.45)] flex items-center justify-center transition-transform active:scale-95 hover:brightness-105 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta"
                >
                  <Plus className="w-6 h-6 stroke-[2.4]" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-semibold leading-none tracking-tight text-terracotta mt-1">
                  Ekle
                </span>
              </div>

              <button
                type="button"
                onClick={handleOpenReview}
                aria-current={activeTab === 'review' ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'review'
                    ? 'text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <RotateCcw
                  className={`w-5 h-5 ${activeTab === 'review' ? 'stroke-[2.2]' : 'stroke-[1.7]'}`}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium leading-none tracking-tight">
                  Tekrar
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('insights')}
                aria-current={activeTab === 'insights' ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-terracotta/40 ${
                  activeTab === 'insights'
                    ? 'text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span className="relative">
                  <Network
                    className={`w-5 h-5 ${activeTab === 'insights' ? 'stroke-[2.2]' : 'stroke-[1.7]'}`}
                    aria-hidden="true"
                  />
                  {decayCount > 0 && (
                    <span
                      className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber ring-2 ring-surface"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="text-[11px] font-medium leading-none tracking-tight">
                  Analiz
                </span>
              </button>
            </div>
          </div>
        </nav>

        {/* Add / Edit Word Sheet */}
        {sheetWasOpened && (
          <Suspense fallback={null}>
            <AddWordSheet
              open={sheetOpen}
              editingWord={editingWord}
              onClose={handleCloseSheet}
              onSaved={showToast}
            />
          </Suspense>
        )}
        {reportedWord && (
          <ReportCardDialog
            key={reportedWord.id}
            word={reportedWord}
            onToast={showToast}
            onEdit={handleEditWord}
          />
        )}
      </div>
    </div>
  );
}

export default App;
