import { useMemo, useState } from 'react';
import {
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
import { WORD_LEVELS } from '../lib/levels';
import { MINI_STORIES, type StoryKeyWord } from '../lib/storiesData';
import { findExactExistingWord } from '../lib/wordSearch';
import { speakEnglish, stopSpeaking } from '../lib/tts';
import { useVocab } from '../context/VocabContext';
import { LevelBadge } from './TagBadge';

export interface StoriesViewProps {
  onToast: (msg: string) => void;
}

export function StoriesView({ onToast }: StoriesViewProps) {
  const { words, settings, addToNotebook, addWord } = useVocab();
  const [levelFilter, setLevelFilter] = useState<'all' | WordLevel>('all');
  const [selectedStoryId, setSelectedStoryId] = useState<string>(MINI_STORIES[0].id);
  const [showTranslations, setShowTranslations] = useState(true);
  const [speakingAll, setSpeakingAll] = useState(false);
  const [selectedKw, setSelectedKw] = useState<StoryKeyWord | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  const filteredStories = useMemo(
    () =>
      levelFilter === 'all'
        ? MINI_STORIES
        : MINI_STORIES.filter((s) => s.level === levelFilter),
    [levelFilter],
  );

  const activeStory = useMemo(() => {
    return (
      filteredStories.find((s) => s.id === selectedStoryId) ??
      filteredStories[0] ??
      MINI_STORIES[0]
    );
  }, [filteredStories, selectedStoryId]);

  const selectStory = (id: string) => {
    stopSpeaking();
    setSpeakingAll(false);
    setSelectedStoryId(id);
    setSelectedKw(null);
    setQuizAnswers({});
  };

  const handleSpeakLine = (text: string) => {
    setSpeakingAll(false);
    speakEnglish(text, { rate: settings.ttsRate, accent: settings.ttsAccent });
  };

  const handleToggleSpeakAll = () => {
    if (speakingAll) {
      stopSpeaking();
      setSpeakingAll(false);
      return;
    }
    const fullText = activeStory.lines.map((l) => l.english).join(' ');
    const ok = speakEnglish(fullText, {
      rate: Math.max(0.75, settings.ttsRate * 0.95),
      accent: settings.ttsAccent,
    });
    if (ok) {
      setSpeakingAll(true);
      window.setTimeout(() => setSpeakingAll(false), Math.min(20000, fullText.length * 75));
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
    activeStory.questions.forEach((q, idx) => {
      if (quizAnswers[idx] === q.correctIndex) correct += 1;
    });
    return {
      correct,
      answered: Object.keys(quizAnswers).length,
      total: activeStory.questions.length,
    };
  }, [activeStory, quizAnswers]);

  return (
    <div className="space-y-4">
      {/* Level Filter */}
      <div className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setLevelFilter('all')}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
            levelFilter === 'all'
              ? 'border-ink bg-ink text-surface shadow-sm'
              : 'border-border bg-surface text-ink-muted hover:text-ink'
          }`}
        >
          Tümü ({MINI_STORIES.length})
        </button>
        {WORD_LEVELS.map((lvl) => {
          const active = levelFilter === lvl;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => {
                setLevelFilter(lvl);
                const first = MINI_STORIES.find((s) => s.level === lvl);
                if (first) selectStory(first.id);
              }}
              className={`shrink-0 rounded-full border px-3 py-1.5 font-mono text-xs font-semibold transition-all ${
                active
                  ? 'border-ink bg-ink text-surface shadow-sm'
                  : 'border-border bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              {lvl}
            </button>
          );
        })}
      </div>

      {/* Story Selector Cards */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredStories.map((story) => {
          const active = story.id === activeStory.id;
          return (
            <button
              key={story.id}
              type="button"
              onClick={() => selectStory(story.id)}
              className={`rounded-2xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-terracotta bg-surface shadow-sm ring-1 ring-terracotta/25'
                  : 'border-border bg-surface-elevated/60 hover:border-ink/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <LevelBadge level={story.level} size="sm" />
                <span className="font-mono text-[10px] text-ink-muted">
                  {story.lines.length} replik · {story.keyWords.length} kelime
                </span>
              </div>
              <h3 className="mt-2 font-serif text-base font-semibold text-ink">
                {story.title}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">{story.subtitle}</p>
            </button>
          );
        })}
      </div>

      {/* Active Story Reader */}
      <article className="paper-card space-y-4 rounded-2xl p-4 sm:p-5">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 pb-3.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <LevelBadge level={activeStory.level} size="sm" />
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                {activeStory.setting}
              </span>
            </div>
            <h2 className="mt-1.5 font-serif text-2xl font-medium text-ink">
              {activeStory.title}
            </h2>
            <p className="text-xs text-ink-muted">{activeStory.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSpeakAll}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-3 py-1.5 text-xs font-semibold text-emerald"
            >
              {speakingAll ? (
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
              className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-bg/65 px-3 py-2.5"
            >
              <button
                type="button"
                onClick={() => handleSpeakLine(line.english)}
                aria-label={`${line.speaker} repliğini dinle`}
                className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-ink-muted hover:border-ink/35 hover:text-ink"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
              <div className="min-w-0 flex-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-terracotta">
                  {line.speaker}
                </span>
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
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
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
                            setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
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
      </article>
    </div>
  );
}
