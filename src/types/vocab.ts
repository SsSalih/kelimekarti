export type WordStatus = 'new' | 'learning' | 'known';

export type WordLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type WordType = 'term' | 'adjective' | 'verb' | 'adverb' | 'connector' | 'phrase';

export type DecayState = 'fresh' | 'fading' | 'decayed';

export type ReviewMode = 'classic' | 'sticky' | 'sprint' | 'decay_refresh';

export type EvalResult = 'exact' | 'close' | 'wrong' | 'skipped';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export interface VocabWord {
  id: string;
  english: string;
  turkish: string;
  phonetic?: string;
  exampleSentence?: string;
  exampleTranslation?: string;
  mnemonic?: string;
  level?: WordLevel;
  wordType?: WordType;
  imageUrl?: string;
  visualMotif?: string;
  tags: string[];
  status: WordStatus;
  strength: number;
  correctCount: number;
  wrongCount: number;
  streak: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  inNotebook?: boolean;
  notebookAddedAt?: string | null;
  /** When the word was put on the to-learn list; null when it is not on it. */
  learnListAt?: string | null;
  /** When the notebook or to-learn mark last changed, and when the progress did. */
  listsUpdatedAt?: string | null;
  progressUpdatedAt?: string | null;
  masteryCount?: number;
  lastMasteryAt?: string | null;
  srsIntervalDays?: number;
  srsEaseFactor?: number;
  srsRepetitions?: number;
}

export interface ReviewLog {
  id: string;
  wordId: string;
  mode: ReviewMode;
  userAnswer: string;
  result: EvalResult;
  hintCount: number;
  responseMs: number;
  reviewedAt: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  fuzzyTolerance: boolean;
  ttsAutoPlay: boolean;
  ttsRate: number;
  ttsAccent: 'en-US' | 'en-GB';
  decayHalfLifeDays: number;
  stickyRetryEnabled: boolean;
  soundEffects: boolean;
  hideSensitiveWords?: boolean;
  dailyGoalWords?: number;
  reminderEnabled?: boolean;
  /** The single time of older versions; `reminderTimes` replaced it. */
  reminderTime?: string;
  reminderTimes?: string[];
  streakFreezeCredits?: number;
  streakFreezeDates?: string[];
  customFolders?: string[];
  ttsVoiceName?: string;
  profileName?: string;
  /** A small picture as a data: address */
  profilePhoto?: string;
}

export interface ServerConfig {
  serverUrl: string;
  apiKey?: string;
  enabled: boolean;
}

export interface SyncConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface SyncStatus {
  state: 'local_only' | 'idle' | 'syncing' | 'error' | 'offline';
  mode?: 'server' | 'supabase' | 'local';
  lastSyncedAt: string | null;
  pendingCount: number;
  userEmail: string | null;
  errorMessage?: string;
}

export interface EvaluationOutcome {
  result: EvalResult;
  matchedMeaning?: string;
  acceptedMeanings: string[];
  distance: number;
  note?: string;
}

export interface DecayInfo {
  vitality: number;
  state: DecayState;
  daysSinceReview: number | null;
  effectiveHalfLifeDays: number;
}
