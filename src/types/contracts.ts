import type {
  AppSettings,
  EvalResult,
  ReviewLog,
  ReviewMode,
  ServerConfig,
  SrsRating,
  SyncConfig,
  SyncStatus,
  VocabWord,
  WordLevel,
  WordStatus,
  WordType,
} from './vocab';
import type { GrammarProgress, RecordGrammarPracticeParams } from './grammar';

export type ActiveTab =
  | 'deck'
  | 'notebook'
  | 'tolearn'
  | 'learned'
  | 'grammar'
  | 'review'
  | 'insights'
  | 'settings';

export type SeedWordInput = Omit<
  VocabWord,
  | 'id'
  | 'status'
  | 'strength'
  | 'correctCount'
  | 'wrongCount'
  | 'streak'
  | 'lastReviewedAt'
  | 'nextReviewAt'
  | 'createdAt'
  | 'updatedAt'
  | 'learnListAt'
  | 'listsUpdatedAt'
  | 'progressUpdatedAt'
  | 'deletedAt'
>;

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  fuzzyTolerance: true,
  ttsAutoPlay: false,
  ttsRate: 0.95,
  ttsAccent: 'en-US',
  decayHalfLifeDays: 7,
  stickyRetryEnabled: true,
  soundEffects: true,
  dailyGoalWords: 10,
  reminderEnabled: false,
  reminderTime: '20:00',
  streakFreezeCredits: 2,
  streakFreezeDates: [],
  customFolders: [],
  hideSensitiveWords: false,
  ttsVoiceName: '',
};

export interface RecordReviewParams {
  wordId: string;
  mode: ReviewMode;
  userAnswer: string;
  result: EvalResult;
  hintCount: number;
  responseMs: number;
  isStickyRetry?: boolean;
  /** Asked before in this session: counts for the to-learn list, not for the review interval. */
  isRepeat?: boolean;
}

export type SrsBaseSnapshot = Pick<
  VocabWord,
  'srsIntervalDays' | 'srsEaseFactor' | 'srsRepetitions' | 'nextReviewAt'
>;

export interface RecordReviewOutcome {
  nextStatus: WordStatus;
  masteryCount: number;
  countedDistinctTime: boolean;
  movedToKnown: boolean;
}

export interface ServerHealthResult {
  ok: boolean;
  wordsCount?: number;
  logsCount?: number;
  authRequired?: boolean;
  error?: string;
}

export interface LoadSeedDeckOptions {
  level?: WordLevel;
  wordType?: WordType;
  status?: WordStatus;
  shuffle?: boolean;
}

export interface VocabContextValue {
  words: VocabWord[];
  reviewLogs: ReviewLog[];
  grammarProgress: Record<string, GrammarProgress>;
  settings: AppSettings;
  syncStatus: SyncStatus;
  serverConfig: ServerConfig;
  syncConfig: SyncConfig | null;
  isLoading: boolean;
  addWord: (input: SeedWordInput) => Promise<VocabWord>;
  updateWord: (id: string, patch: Partial<SeedWordInput>) => Promise<VocabWord | null>;
  deleteWord: (id: string) => Promise<void>;
  addToNotebook: (id: string) => Promise<VocabWord | null>;
  removeFromNotebook: (id: string) => Promise<VocabWord | null>;
  toggleNotebook: (id: string) => Promise<VocabWord | null>;
  toggleLearnList: (id: string) => Promise<VocabWord | null>;
  recordReview: (params: RecordReviewParams) => Promise<RecordReviewOutcome>;
  promoteWordToKnown: (id: string) => Promise<void>;
  /** Undo: gives the card back the progress it had in `previous`. */
  restoreProgress: (previous: VocabWord) => Promise<void>;
  demoteWordToLearning: (id: string) => Promise<void>;
  toggleWordKnown: (id: string) => Promise<VocabWord | null>;
  rateWordSrs: (
    id: string,
    rating: SrsRating,
    baseSnapshot?: SrsBaseSnapshot,
  ) => Promise<VocabWord | null>;
  markGrammarLessonRead: (ruleId: string) => Promise<void>;
  recordGrammarPractice: (params: RecordGrammarPracticeParams) => Promise<void>;
  resetGrammarRule: (ruleId: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  loadSeedDeck: (words?: SeedWordInput[], options?: LoadSeedDeckOptions) => Promise<number>;
  exportBackupJson: () => string;
  importBackupJson: (json: string) => Promise<{ wordsImported: number; logsImported: number }>;
  resetAllData: () => Promise<void>;
  saveServerConfig: (config: ServerConfig) => Promise<void>;
  testServerConnection: (config: ServerConfig) => Promise<ServerHealthResult>;
  saveSyncConfig: (config: SyncConfig | null) => Promise<void>;
  signInSupabase: (email: string, password: string) => Promise<{ error?: string }>;
  signUpSupabase: (email: string, password: string) => Promise<{ error?: string }>;
  signOutSupabase: () => Promise<void>;
  triggerSync: () => Promise<void>;
  deduplicateDeck: () => Promise<{ removedCount: number; remainingCount: number }>;
  applyPlacementLevel: (targetLevel: WordLevel) => Promise<number>;
  activateStreakFreeze: (dateKey?: string) => Promise<boolean>;
  importTabularWords: (
    rows: Array<{
      english: string;
      turkish: string;
      level?: WordLevel;
      exampleSentence?: string;
      tags?: string[];
    }>,
  ) => Promise<{ added: number; updated: number; skipped: number }>;
}
