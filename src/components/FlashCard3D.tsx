import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Flag,
  ListTodo,
  Image as ImageIcon,
  Lightbulb,
  Pencil,
  RotateCw,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { useVocab } from '../context/VocabContext';
import { calculateDecay, getVitalityStyle } from '../lib/decay';
import { formatNextReviewLabel, isSrsDue } from '../lib/srs';
import { speakEnglish } from '../lib/tts';
import { playCardFlip, playKnow, playLearn, playSave, playUndo } from '../lib/audio';
import { askCardReport } from '../lib/cardReports';
import { isToLearn } from '../lib/wordState';
import { StatusStamp, TagBadge, VitalityBar, LevelBadge, WordTypeBadge } from './TagBadge';
import { useCardAdvance } from './CardRail';
import { WordIllustration } from './WordIllustration';
import { WordExtrasNote } from './WordExtrasNote';

export interface FlashCard3DProps {
  word: VocabWord;
  onEdit?: (word: VocabWord) => void;
  onDelete?: (id: string) => void;
  onToggleNotebook?: (word: VocabWord) => void;
  onToggleKnown?: (word: VocabWord) => void;
  defaultFlipped?: boolean;
  compact?: boolean;
  showFlipHint?: boolean;
}

export function FlashCard3D({
  word,
  onEdit,
  onDelete,
  onToggleNotebook,
  onToggleKnown,
  defaultFlipped = false,
  compact = false,
  showFlipHint = false,
}: FlashCard3DProps) {
  const { settings, toggleLearnList } = useVocab();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const advance = useCardAdvance();
  const toLearn = isToLearn(word);
  const stampStatus = word.status === 'known' ? 'known' : toLearn ? 'learning' : 'new';
  const [flipped, setFlipped] = useState(defaultFlipped);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const decay = calculateDecay(word, settings.decayHalfLifeDays);
  const vitalityStyle = getVitalityStyle(decay);
  const isKnownWithDecay = word.status === 'known' && decay.state !== 'fresh';

  useEffect(() => {
    setFlipped(defaultFlipped);
  }, [defaultFlipped, word.id]);

  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = window.setTimeout(() => setConfirmingDelete(false), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmingDelete]);

  const handleToggleFlip = () => {
    playCardFlip(settings.soundEffects);
    setConfirmingDelete(false);
    setFlipped((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleToggleFlip();
    }
  };

  const handleSpeak = (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = speakEnglish(word.english, {
      rate: settings.ttsRate,
      accent: settings.ttsAccent,
    });
    if (ok) {
      setSpeaking(true);
      window.setTimeout(() => setSpeaking(false), 900);
    }
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit?.(word);
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setConfirmingDelete(false);
    onDelete?.(word.id);
  };

  const handleCancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmingDelete(false);
  };

  const handleToggleNotebookClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (word.inNotebook) playUndo(settings.soundEffects);
    else playSave(settings.soundEffects);
    onToggleNotebook?.(word);
  };

  const handleToggleKnownClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (word.status === 'known') {
      playUndo(settings.soundEffects);
    } else {
      playKnow(settings.soundEffects);
      advance(cardRef.current);
    }
    onToggleKnown?.(word);
  };

  const handleToggleLearnClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (toLearn) {
      playUndo(settings.soundEffects);
    } else {
      playLearn(settings.soundEffects);
      advance(cardRef.current);
    }
    void toggleLearnList(word.id);
  };

  const renderLearnButton = (size: string) => (
    <button
      type="button"
      onClick={handleToggleLearnClick}
      aria-pressed={toLearn}
      aria-label={
        toLearn
          ? `${word.english} kelimesini Öğreneceklerimden çıkar`
          : `${word.english} kelimesini Öğreneceklerime ekle`
      }
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border font-sans font-semibold transition-all active:scale-95 ${size} ${
        toLearn
          ? 'border-amber bg-amber text-surface hover:opacity-90'
          : 'border-amber/45 bg-[var(--amber-soft)] text-amber hover:border-amber/75'
      }`}
    >
      <ListTodo className="h-3 w-3 shrink-0" />
      <span>{toLearn ? 'Öğrenilecek' : 'Öğren'}</span>
    </button>
  );

  const masteryCount = Math.min(3, Math.max(0, word.masteryCount ?? 0));
  const nextReviewLabel = formatNextReviewLabel(word.nextReviewAt);
  const dueNow = isSrsDue(word);

  const cardPadding = compact ? 'p-4' : 'p-5';
  // Every card takes the same space: the picture gives way to long words, long backs scroll
  const cardHeight = 'h-[27rem]';

  return (
    <div
      ref={cardRef}
      data-word-id={word.id}
      className="perspective-1200 group w-full min-w-0"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={handleToggleFlip}
        onKeyDown={handleKeyDown}
        aria-label={
          flipped
            ? `${word.english} arka yüzü — çevirmek için dokun`
            : `${word.english} ön yüzü — çevirmek için dokun`
        }
        aria-pressed={flipped}
        className={`preserve-3d relative grid w-full min-w-0 grid-cols-[minmax(0,1fr)] cursor-pointer select-none rounded-2xl text-left outline-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-ink/30 focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${
          flipped ? 'rotate-y-180' : ''
        }`}
      >
        {/* Front Face */}
        <div
          className={`paper-card backface-hidden relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl [grid-area:1/1] ${cardPadding} ${cardHeight} ${
            flipped ? 'pointer-events-none' : ''
          }`}
        >
          {/* Decorative index-card top margin rule */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusStamp
                status={stampStatus}
                decayState={word.status === 'known' ? decay.state : undefined}
              />
              {word.status !== 'known' && masteryCount > 0 && (
                <span
                  title="Farklı zamanlarda doğru cevap ilerlemesi"
                  className="inline-flex shrink-0 items-center rounded-full border border-emerald/35 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none tabular-nums text-emerald"
                >
                  {masteryCount}/3
                </span>
              )}
              {word.level && <LevelBadge level={word.level} size="sm" />}
              {word.wordType && <WordTypeBadge wordType={word.wordType} size="sm" />}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isKnownWithDecay && (
                <span className="mr-1 rounded-full bg-[var(--amber-soft)] px-2 py-0.5 font-mono text-[11px] font-medium text-amber">
                  {vitalityStyle.label}
                </span>
              )}
              {onToggleNotebook && (
                <button
                  type="button"
                  onClick={handleToggleNotebookClick}
                  aria-label={
                    word.inNotebook
                      ? 'Kelime Defterinden çıkar'
                      : 'Kelime Defterine ekle'
                  }
                  title={
                    word.inNotebook
                      ? 'Kelime Defterinden çıkar'
                      : 'Kelime Defterine ekle'
                  }
                  aria-pressed={Boolean(word.inNotebook)}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-all active:scale-90 ${
                    word.inNotebook
                      ? 'border-terracotta/45 bg-[var(--terracotta-soft)] text-terracotta hover:border-terracotta/70'
                      : 'border-border bg-surface-elevated/70 text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  {word.inNotebook ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={handleEdit}
                  aria-label="Görseli veya kartı düzenle"
                  title="Görseli veya kartı düzenle"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface-elevated/70 text-ink-muted transition-all hover:border-ink/30 hover:text-ink active:scale-90"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Editorial Illustration Banner */}
          <div className="relative mt-3 min-h-0 flex-1">
            <WordIllustration word={word} variant="banner" className="aspect-auto! h-full" />
            <button
              type="button"
              onClick={handleSpeak}
              aria-label={`${word.english} telaffuzunu dinle`}
              title="Dinle"
              className={`absolute bottom-2 right-2 inline-flex h-10 w-10 items-center justify-center rounded-full border bg-surface/90 shadow-sm backdrop-blur-sm transition-all hover:border-ink/40 hover:bg-surface hover:text-ink active:scale-90 ${
                speaking ? 'scale-105 border-emerald/50 text-emerald' : 'border-border/80 text-ink-muted'
              }`}
            >
              <Volume2 className="h-[18px] w-[18px]" />
            </button>
          </div>

          {/* English Word */}
          <div className="my-3 flex flex-col items-start gap-1">
            <h3
              className={`font-serif font-medium leading-tight tracking-tight text-ink transition-all duration-300 line-clamp-3 ${
                compact || word.english.length > 24 ? 'text-2xl' : 'text-[1.9rem] sm:text-[2.1rem]'
              } ${isKnownWithDecay ? vitalityStyle.className : ''}`}
              style={
                isKnownWithDecay
                  ? {
                      opacity: vitalityStyle.opacity,
                      filter: vitalityStyle.filter,
                    }
                  : undefined
              }
            >
              {word.english}
            </h3>
            {word.phonetic && (
              <span className="font-mono text-xs tracking-wide text-ink-muted">
                {word.phonetic}
              </span>
            )}
          </div>

          {/* Tags + Vitality + Flip Cue */}
          <div className="flex flex-col gap-2.5">
            {word.tags.length > 0 && (
              <div className="flex h-6 flex-wrap gap-1.5 overflow-hidden">
                {word.tags.slice(0, 4).map((tag) => (
                  <TagBadge key={tag} label={tag} size="sm" />
                ))}
                {word.tags.length > 4 && (
                  <span className="inline-flex items-center px-1.5 font-mono text-[11px] text-ink-muted">
                    +{word.tags.length - 4}
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 border-t border-border/70 pt-2.5">
              {word.lastReviewedAt && (
                <VitalityBar
                  vitality={decay.vitality}
                  state={decay.state}
                  className="w-full"
                />
              )}
              {nextReviewLabel && (
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium leading-none ${
                      dueNow
                        ? 'border-amber/45 bg-[var(--amber-soft)] text-amber'
                        : 'border-border/70 bg-surface-elevated text-ink-muted'
                    }`}
                  >
                    SRS: {nextReviewLabel}
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {onToggleKnown ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleKnownClick}
                    aria-pressed={word.status === 'known'}
                    aria-label={
                      word.status === 'known'
                        ? `${word.english} kelimesini Öğrendiklerimden çıkar`
                        : `${word.english} kelimesini biliyorum olarak işaretle`
                    }
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                      word.status === 'known'
                        ? 'border-emerald bg-emerald text-surface hover:opacity-90'
                        : 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald hover:border-emerald/70'
                    }`}
                  >
                    {word.status === 'known' ? (
                      <>
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>Öğrenildi</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3 shrink-0" />
                        <span>Biliyorum</span>
                      </>
                    )}
                  </button>
                  {renderLearnButton('px-2.5 py-1 text-[11px]')}
                  </div>
                ) : !word.lastReviewedAt ? (
                  <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted/80">
                    Henüz tekrar edilmedi
                  </span>
                ) : (
                  <span />
                )}
                <span
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-sans text-[11px] font-medium ${
                    showFlipHint ? 'text-terracotta' : 'text-ink-muted'
                  }`}
                >
                  <RotateCw className="h-3 w-3 shrink-0" />
                  <span className="min-[390px]:hidden">Çevir</span>
                  <span className="hidden min-[390px]:inline">Çevirmek için dokun</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Back Face */}
        <div
          className={`paper-card-elevated backface-hidden rotate-y-180 relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border-t-[3px] border-t-ink/15 [grid-area:1/1] ${cardPadding} ${cardHeight} ${
            !flipped ? 'pointer-events-none' : ''
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="truncate font-serif text-sm italic text-ink-muted">
                {word.english}
              </span>
              <StatusStamp
                status={stampStatus}
                decayState={word.status === 'known' ? decay.state : undefined}
                size="sm"
              />
              {word.status !== 'known' && masteryCount > 0 && (
                <span className="inline-flex shrink-0 items-center rounded-full border border-emerald/35 bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none tabular-nums text-emerald">
                  {masteryCount}/3
                </span>
              )}
              {word.level && <LevelBadge level={word.level} size="sm" />}
              {word.wordType && <WordTypeBadge wordType={word.wordType} size="sm" />}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onToggleNotebook && (
                <button
                  type="button"
                  onClick={handleToggleNotebookClick}
                  aria-label={
                    word.inNotebook
                      ? 'Kelime Defterinden çıkar'
                      : 'Kelime Defterine ekle'
                  }
                  title={
                    word.inNotebook
                      ? 'Kelime Defterinden çıkar'
                      : 'Kelime Defterine ekle'
                  }
                  aria-pressed={Boolean(word.inNotebook)}
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
                    word.inNotebook
                      ? 'border-terracotta/45 bg-[var(--terracotta-soft)] text-terracotta hover:border-terracotta/70'
                      : 'border-border bg-surface-elevated/70 text-ink-muted hover:text-ink'
                  }`}
                >
                  {word.inNotebook ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleSpeak}
                aria-label={`${word.english} telaffuzunu dinle`}
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated/70 text-ink-muted transition-all hover:text-ink active:scale-90 ${
                  speaking ? 'border-emerald/50 text-emerald' : ''
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Turkish Meaning + Context */}
          <div className="my-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto [&>*]:shrink-0">
            <div className="flex items-center gap-3">
              <WordIllustration word={word} variant="thumb" />
              <p
                className={`min-w-0 flex-1 font-serif font-medium leading-snug text-ink ${
                  compact ? 'text-xl' : 'text-2xl'
                }`}
              >
                {word.turkish}
              </p>
            </div>

            {word.exampleSentence && (
              <div className="border-l-2 border-border pl-3">
                <p className="font-serif text-[13.5px] italic leading-relaxed text-ink/90">
                  “{word.exampleSentence}”
                </p>
                {word.exampleTranslation && (
                  <p className="mt-0.5 font-sans text-xs leading-relaxed text-ink-muted">
                    {word.exampleTranslation}
                  </p>
                )}
              </div>
            )}

            {word.mnemonic && (
              <div className="flex items-start gap-2 rounded-xl border border-amber/25 bg-[var(--amber-soft)] px-3 py-2">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
                <div className="min-w-0">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-amber">
                    Çağrışım İpucu
                  </span>
                  <p className="mt-0.5 font-sans text-xs leading-relaxed text-ink/90">
                    {word.mnemonic}
                  </p>
                </div>
              </div>
            )}

            <WordExtrasNote english={word.english} turkish={word.turkish} />
          </div>

          {/* Footer: Stats + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-ink-muted">
              <span>
                Doğru <strong className="font-semibold text-emerald">{word.correctCount}</strong>
              </span>
              <span className="opacity-40">·</span>
              <span>
                Yanlış <strong className="font-semibold text-terracotta">{word.wrongCount}</strong>
              </span>
              <span className="opacity-40">·</span>
              <span>
                Seri <strong className="font-semibold text-ink">{word.streak}</strong>
              </span>
            </div>

            {(onToggleKnown || onEdit || onDelete) && (
              <div className="flex flex-wrap items-center gap-1 max-md:w-full max-md:justify-between">
                {onToggleKnown && !confirmingDelete && (
                  <div className="flex items-center gap-1 max-md:order-2">
                  <button
                    type="button"
                    onClick={handleToggleKnownClick}
                    aria-pressed={word.status === 'known'}
                    aria-label={
                      word.status === 'known'
                        ? `${word.english} kelimesini Öğrendiklerimden çıkar`
                        : `${word.english} kelimesini biliyorum olarak işaretle`
                    }
                    className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 font-sans text-[11px] font-semibold transition-all active:scale-95 ${
                      word.status === 'known'
                        ? 'border-emerald bg-emerald text-surface hover:opacity-90'
                        : 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald hover:border-emerald/70'
                    }`}
                  >
                    {word.status === 'known' ? (
                      <>
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>Öğrenildi</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3 shrink-0" />
                        <span>Biliyorum</span>
                      </>
                    )}
                  </button>
                  {renderLearnButton('h-7 px-2 text-[11px]')}
                  </div>
                )}
                <div className="flex items-center gap-1 max-md:order-1">
                {onEdit && !confirmingDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      askCardReport(word);
                    }}
                    aria-label="Bu kartta hata var"
                    title="Hata bildir"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {onEdit && !confirmingDelete && (
                  <button
                    type="button"
                    onClick={handleEdit}
                    aria-label="Kelimeyi düzenle"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDelete &&
                  (confirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleDeleteClick}
                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-terracotta px-2.5 font-sans text-[11px] font-semibold text-white shadow-sm transition-transform active:scale-95"
                      >
                        Emin misin? Sil
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelDelete}
                        aria-label="Silmeyi iptal et"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-elevated text-ink-muted hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleDeleteClick}
                      aria-label="Kelimeyi sil"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-[var(--terracotta-soft)] hover:text-terracotta"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
