import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { WordLevel } from '../types/vocab';
import { useBackHandler } from '../lib/backButton';
import { LEVEL_META, WORD_LEVELS } from '../lib/levels';
import { MINI_STORIES, type MiniStory, type StoryKeyWord } from '../lib/storiesData';
import { findExactExistingWord } from '../lib/wordSearch';
import { preloadSpeech, speakEnglish, stopSpeaking } from '../lib/tts';
import { useVocab } from '../context/VocabContext';
import { LevelBadge } from './TagBadge';

export interface StoriesViewProps {
  onToast: (msg: string) => void;
}

const FINISHED_KEY = 'murekkep_finished_stories';

function loadFinishedStories(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(FINISHED_KEY) ?? '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveFinishedStories(ids: string[]): void {
  try {
    localStorage.setItem(FINISHED_KEY, JSON.stringify(ids));
  } catch {
    // Storage is full or blocked: the tick lasts until the page is closed
  }
}

/** Learners read about a hundred words a minute. */
function readingMinutes(story: MiniStory): number {
  const count = story.lines.reduce((sum, line) => sum + line.english.split(/\s+/).length, 0);
  return Math.max(1, Math.round(count / 100));
}

export function StoriesView({ onToast }: StoriesViewProps) {
  const { words, settings, addToNotebook, addWord } = useVocab();
  const [levelFilter, setLevelFilter] = useState<'all' | WordLevel>('all');
  const [activeStory, setActiveStory] = useState<MiniStory | null>(null);
  const [finished, setFinished] = useState<string[]>(loadFinishedStories);
  const [showTranslations, setShowTranslations] = useState(true);
  // The line that is being read aloud, or null when nothing is
  const [readingLine, setReadingLine] = useState<number | null>(null);
  const [selectedKw, setSelectedKw] = useState<StoryKeyWord | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  useEffect(() => stopSpeaking, []);

  // Fetch the recordings of the open book ahead, so every line starts at once
  useEffect(() => {
    if (activeStory) preloadSpeech(activeStory.lines.map((l) => l.english), settings.ttsAccent);
  }, [activeStory, settings.ttsAccent]);

  const levelGroups = useMemo(
    () =>
      WORD_LEVELS.filter((level) => levelFilter === 'all' || level === levelFilter).map((level) => ({
        level,
        stories: MINI_STORIES.filter((story) => story.level === level),
      })),
    [levelFilter],
  );

  const openStory = (story: MiniStory | null) => {
    stopSpeaking();
    setReadingLine(null);
    setActiveStory(story);
    setSelectedKw(null);
    setQuizAnswers({});
    window.scrollTo({ top: 0 });
  };

  useBackHandler(activeStory !== null, () => openStory(null));

  const handleSpeakLine = (text: string) => {
    setReadingLine(null);
    speakEnglish(text, { rate: settings.ttsRate, accent: settings.ttsAccent });
  };

  const readFrom = (story: MiniStory, index: number) => {
    const line = story.lines[index];
    const ok =
      line !== undefined &&
      speakEnglish(line.english, {
        rate: Math.max(0.75, settings.ttsRate * 0.95),
        accent: settings.ttsAccent,
        onEnd: () => readFrom(story, index + 1),
      });
    setReadingLine(ok ? index : null);
  };

  const handleToggleSpeakAll = () => {
    if (!activeStory) return;
    if (readingLine === null) {
      readFrom(activeStory, 0);
      return;
    }
    stopSpeaking();
    setReadingLine(null);
  };

  const handleAnswer = (question: number, option: number) => {
    if (!activeStory || quizAnswers[question] !== undefined) return;
    const next = { ...quizAnswers, [question]: option };
    setQuizAnswers(next);
    if (Object.keys(next).length === activeStory.questions.length && !finished.includes(activeStory.id)) {
      const ids = [...finished, activeStory.id];
      setFinished(ids);
      saveFinishedStories(ids);
    }
  };

  const handleSaveKeyWord = async (kw: StoryKeyWord) => {
    const existing = findExactExistingWord(words, kw.english);
    if (existing) {
      if (existing.inNotebook) {
        onToast(`“${existing.english}” zaten Kelime Defterinde`);
        return;
      }
      await addToNotebook(existing.id);
      onToast(`“${existing.english}” Kelime Defterine eklendi`);
      return;
    }

    await addWord({
      english: kw.english,
      turkish: kw.turkish,
      level: kw.level,
      tags: ['hikaye'],
      inNotebook: true,
    });
    onToast(`“${kw.english}” Kelime Defterine ve Tüm Kelimelere eklendi`);
  };

  const quizScore = useMemo(() => {
    let correct = 0;
    activeStory?.questions.forEach((q, idx) => {
      if (quizAnswers[idx] === q.correctIndex) correct += 1;
    });
    return {
      correct,
      answered: Object.keys(quizAnswers).length,
      total: activeStory?.questions.length ?? 0,
    };
  }, [activeStory, quizAnswers]);

  if (!activeStory) {
    return (
      <div className="space-y-5">
        <div className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(['all', ...WORD_LEVELS] as const).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={levelFilter === level}
              onClick={() => setLevelFilter(level)}
              className={`min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-all ${
                levelFilter === level
                  ? 'border-ink bg-ink text-surface shadow-sm'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              {level === 'all' ? `Tümü (${MINI_STORIES.length})` : level}
            </button>
          ))}
        </div>

        {levelGroups.map(({ level, stories }) => (
          <section key={level} aria-label={`${level} hikâyeleri`} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <LevelBadge level={level} size="sm" />
              <h2 className="font-serif text-lg font-semibold text-ink">{LEVEL_META[level].title}</h2>
              <span className="text-xs text-ink-muted">
                {stories.filter((story) => finished.includes(story.id)).length} / {stories.length} okundu
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {stories.map((story) => (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => openStory(story)}
                  className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-3.5 text-left transition-all hover:border-ink/30 active:scale-[0.99]"
                >
                  {finished.includes(story.id) ? (
                    <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-emerald" aria-label="Okundu" />
                  ) : (
                    <BookOpen className="mt-1 h-5 w-5 shrink-0 text-terracotta" aria-hidden="true" />
                  )}
                  <span className="min-w-0">
                    <span className="block font-serif text-base font-semibold leading-snug text-ink">
                      {story.titleTr}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{story.title}</span>
                    <span className="mt-1.5 block text-xs text-ink-muted">
                      {story.subtitle} · {readingMinutes(story)} dk · {story.questions.length} soru
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const nextStory = MINI_STORIES[MINI_STORIES.indexOf(activeStory) + 1];

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => openStory(null)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Kitaplığa Dön
      </button>

      {/* Active Story Reader */}
      <article className="paper-card space-y-4 rounded-2xl p-4 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <LevelBadge level={activeStory.level} size="sm" />
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                {activeStory.setting}
              </span>
            </div>
            <h2 className="mt-1.5 font-serif text-2xl font-medium text-ink">
              {activeStory.titleTr}
            </h2>
            <p className="text-xs text-ink-muted">{activeStory.title}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSpeakAll}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3 py-1.5 text-xs font-semibold text-emerald"
            >
              {readingLine !== null ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  Durdur
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Tümünü Dinle
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowTranslations((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink/35"
            >
              {showTranslations ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Çeviriyi Gizle
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Çeviriyi Göster
                </>
              )}
            </button>
          </div>
        </header>

        {/* Dialogue Lines */}
        <div className="space-y-2.5">
          {activeStory.lines.map((line, idx) => (
            <div
              key={`${activeStory.id}-line-${idx}`}
              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                readingLine === idx ? 'border-emerald/50 bg-[var(--emerald-soft)]' : 'border-border/80 bg-bg/65'
              }`}
            >
              <button
                type="button"
                onClick={() => handleSpeakLine(line.english)}
                aria-label={`${idx + 1}. bölümü dinle`}
                className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:border-ink/35 hover:text-ink"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
              <div className="min-w-0 flex-1">
                {line.speaker && (
                  <span className="text-xs font-semibold text-terracotta">{line.speaker}</span>
                )}
                <p className="mt-0.5 font-serif text-[15px] leading-relaxed text-ink">
                  {line.english}
                </p>
                {showTranslations && (
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                    {line.turkish}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Key Vocabulary Strip */}
        <section className="space-y-2.5 border-t border-border/70 pt-4">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Anahtar Kelimeler — Deftere eklemek için tıkla
          </p>
          <div className="flex flex-wrap gap-1.5">
            {activeStory.keyWords.map((kw) => {
              const existing = findExactExistingWord(words, kw.english);
              const inNotebook = Boolean(existing?.inNotebook);
              const selected = selectedKw?.english === kw.english;
              return (
                <button
                  key={kw.english}
                  type="button"
                  onClick={() => setSelectedKw(selected ? null : kw)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                    selected
                      ? 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta'
                      : inNotebook
                        ? 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald'
                        : 'border-border bg-surface-elevated text-ink hover:border-ink/35'
                  }`}
                >
                  <span>{kw.english}</span>
                  {inNotebook && <BookmarkCheck className="h-3 w-3" />}
                </button>
              );
            })}
          </div>

          {selectedKw && (() => {
            const existing = findExactExistingWord(words, selectedKw.english);
            const inNotebook = Boolean(existing?.inNotebook);
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-serif text-base font-semibold text-ink">
                      {selectedKw.english}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSpeakLine(selectedKw.english)}
                      aria-label="Kelimeyi dinle"
                      className="text-ink-muted hover:text-ink"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-ink-muted">{selectedKw.turkish}</p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleSaveKeyWord(selectedKw)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-opacity ${
                    inNotebook
                      ? 'border border-emerald/40 bg-[var(--emerald-soft)] text-emerald'
                      : 'bg-terracotta text-[#FFFDF8] hover:brightness-105'
                  }`}
                >
                  {inNotebook ? (
                    <>
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      Defterimde
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Defterime Ekle
                    </>
                  )}
                </button>
              </div>
            );
          })()}
        </section>

        {/* Comprehension Mini Quiz */}
        <section className="space-y-3 border-t border-border/70 pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-lg font-semibold text-ink">Anlama Testi</h3>
            {quizScore.answered > 0 && (
              <span className="rounded-full border border-emerald/35 bg-[var(--emerald-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald">
                {quizScore.correct} / {quizScore.total} doğru
              </span>
            )}
          </div>

          <div className="space-y-3">
            {activeStory.questions.map((q, qIdx) => {
              const chosen = quizAnswers[qIdx];
              const answered = chosen !== undefined;
              return (
                <div
                  key={`${activeStory.id}-q-${qIdx}`}
                  className="rounded-2xl border border-border bg-bg/60 p-3.5 space-y-2.5"
                >
                  <p className="text-sm font-medium text-ink">
                    <span className="mr-1.5 font-mono text-xs text-ink-muted">{qIdx + 1}.</span>
                    {q.prompt}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => {
                      const isCorrect = optIdx === q.correctIndex;
                      const isSelected = chosen === optIdx;
                      let cls =
                        'border-border bg-surface text-ink hover:border-ink/35';
                      if (answered) {
                        if (isCorrect) {
                          cls = 'border-emerald bg-[var(--emerald-soft)] text-emerald font-semibold';
                        } else if (isSelected) {
                          cls = 'border-terracotta bg-[var(--terracotta-soft)] text-terracotta';
                        } else {
                          cls = 'border-border/60 bg-surface/60 text-ink-muted';
                        }
                      }
                      return (
                        <button
                          key={`${qIdx}-${optIdx}`}
                          type="button"
                          onClick={() =>
                            handleAnswer(qIdx, optIdx)
                          }
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${cls}`}
                        >
                          <span className="min-w-0">{opt}</span>
                          {answered && isCorrect && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald" />
                          )}
                          {answered && isSelected && !isCorrect && (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-terracotta" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {answered && (
                    <p className="text-[11px] leading-relaxed text-ink-muted">
                      <strong className="text-ink">Açıklama:</strong> {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {nextStory && (
          <button
            type="button"
            onClick={() => openStory(nextStory)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-surface"
          >
            Sonraki Hikâye: {nextStory.titleTr}
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </article>
    </div>
  );
}
