import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ImageOff,
  ImagePlus,
  Lightbulb,
  Loader2,
  Plus,
  RotateCw,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import type { VocabWord, WordLevel, WordType } from '../types/vocab';
import { useVocab } from '../context/VocabContext';
import { playCardFlip, playHintClick } from '../lib/audio';
import { LEVEL_META, WORD_LEVELS, WORD_TYPES, WORD_TYPE_META } from '../lib/levels';
import { speakEnglish } from '../lib/tts';
import { computeLearningRoadmap } from '../lib/roadmap';
import { findExactExistingWord, findMatchingWords } from '../lib/wordSearch';
import {
  formatImageSourceLabel,
  searchWordImages,
  type WordImageCandidate,
} from '../lib/wordImageApi';
import { LevelBadge, StatusStamp, TagBadge, WordTypeBadge } from './TagBadge';
import { WordExtrasNote } from './WordExtrasNote';
import { WordIllustration } from './WordIllustration';
import { NO_PHOTO, hasPhoto } from '../lib/wordVisuals';

const PRESET_TAGS = [
  'Günlük',
  'Edebiyat',
  'Teknoloji',
  'Duygu',
  'İş',
  'Akademik',
] as const;

const MAX_UPLOAD_IMAGE_WIDTH = 480;
const UPLOAD_JPEG_QUALITY = 0.8;

function resizeImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('invalid-type'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read-failed'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('read-empty'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('decode-failed'));
      img.onload = () => {
        const sourceWidth = img.naturalWidth || img.width;
        const sourceHeight = img.naturalHeight || img.height;
        if (sourceWidth <= 0 || sourceHeight <= 0) {
          reject(new Error('invalid-dimensions'));
          return;
        }

        const scale =
          sourceWidth > MAX_UPLOAD_IMAGE_WIDTH
            ? MAX_UPLOAD_IMAGE_WIDTH / sourceWidth
            : 1;
        const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
        const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('canvas-failed'));
          return;
        }

        ctx.fillStyle = '#F7F3EB';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        resolve(canvas.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export interface AddWordSheetProps {
  open: boolean;
  editingWord?: VocabWord | null;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

export function AddWordSheet({
  open,
  editingWord = null,
  onClose,
  onSaved,
}: AddWordSheetProps) {
  const { words, reviewLogs, addWord, updateWord, addToNotebook, settings } = useVocab();
  const isEditing = Boolean(editingWord);

  const currentLevel = useMemo(
    () =>
      computeLearningRoadmap(words, reviewLogs, settings.dailyGoalWords)
        .currentLevel,
    [words, reviewLogs, settings.dailyGoalWords],
  );

  const [selectedExisting, setSelectedExisting] = useState<VocabWord | null>(null);
  const [speakingExisting, setSpeakingExisting] = useState(false);

  const [english, setEnglish] = useState('');
  const [turkish, setTurkish] = useState('');
  const [level, setLevel] = useState<WordLevel | undefined>(undefined);
  const [wordType, setWordType] = useState<WordType | undefined>(undefined);
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageSearchQuery, setImageSearchQuery] = useState('');
  const [imageSearchResults, setImageSearchResults] = useState<WordImageCandidate[]>([]);
  const [imageSearching, setImageSearching] = useState(false);
  const [imageSearchError, setImageSearchError] = useState<string | null>(null);
  const [imageSearchRan, setImageSearchRan] = useState(false);
  const [phonetic, setPhonetic] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [exampleTranslation, setExampleTranslation] = useState('');
  const [mnemonic, setMnemonic] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const englishInputRef = useRef<HTMLInputElement>(null);
  const turkishInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const justAddedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setImageError(false);
  }, [imageUrl]);

  useEffect(() => {
    if (!open) return;

    if (editingWord) {
      setEnglish(editingWord.english);
      setTurkish(editingWord.turkish);
      setLevel(editingWord.level);
      setWordType(editingWord.wordType);
      setImageUrl(hasPhoto(editingWord.imageUrl) ? editingWord.imageUrl : '');
      setPhonetic(editingWord.phonetic ?? '');
      setExampleSentence(editingWord.exampleSentence ?? '');
      setExampleTranslation(editingWord.exampleTranslation ?? '');
      setMnemonic(editingWord.mnemonic ?? '');
      setTags(editingWord.tags ?? []);
      const hasExtras = Boolean(
        editingWord.phonetic ||
          hasPhoto(editingWord.imageUrl) ||
          editingWord.exampleSentence ||
          editingWord.exampleTranslation ||
          editingWord.mnemonic ||
          (editingWord.tags && editingWord.tags.length > 0),
      );
      setDetailsOpen(hasExtras);
    } else {
      setEnglish('');
      setTurkish('');
      setLevel(currentLevel);
      setWordType(undefined);
      setImageUrl('');
      setPhonetic('');
      setExampleSentence('');
      setExampleTranslation('');
      setMnemonic('');
      setTags([]);
      setDetailsOpen(false);
    }

    setImageError(false);
    setUploadError(null);
    setImageSearchQuery(editingWord ? editingWord.english : '');
    setImageSearchResults([]);
    setImageSearching(false);
    setImageSearchError(null);
    setImageSearchRan(false);
    setCustomTag('');
    setPreviewFlipped(false);
    setSelectedExisting(null);
    setSpeakingExisting(false);
    setError(null);
    setJustAdded(false);

    const focusTimer = window.setTimeout(() => {
      englishInputRef.current?.focus();
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [open, editingWord, currentLevel]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      if (justAddedTimerRef.current !== null) {
        window.clearTimeout(justAddedTimerRef.current);
      }
    };
  }, []);

  const matches = useMemo(
    () =>
      isEditing || selectedExisting
        ? []
        : findMatchingWords(words, english, 5),
    [isEditing, selectedExisting, words, english],
  );

  const hasExactMatch = useMemo(
    () => matches.some((m) => m.matchKind === 'exact'),
    [matches],
  );

  if (!open) return null;

  const handleSearchImages = async () => {
    const targetQuery = imageSearchQuery.trim() || english.trim();
    if (!targetQuery) {
      setImageSearchError('Görsel aramak için önce İngilizce bir kelime yaz.');
      return;
    }
    if (!imageSearchQuery.trim()) {
      setImageSearchQuery(targetQuery);
    }

    setImageSearching(true);
    setImageSearchError(null);
    setImageSearchRan(true);

    try {
      const { results } = await searchWordImages({
        word: english.trim() || targetQuery,
        query: targetQuery,
        wordType,
        tags,
        limit: 6,
      });
      setImageSearchResults(results);
      if (results.length === 0) {
        setImageSearchError('Uygun görsel bulunamadı. Daha genel bir İngilizce kelime dene.');
      }
    } catch {
      setImageSearchResults([]);
      setImageSearchError('İnternetten görsel aranırken bağlantı hatası oluştu.');
    } finally {
      setImageSearching(false);
    }
  };

  const trimmedImageUrl = imageUrl.trim();
  const hasPreviewImage = Boolean(trimmedImageUrl && !imageError);

  const clearFormForNext = () => {
    setSelectedExisting(null);
    setSpeakingExisting(false);
    setEnglish('');
    setTurkish('');
    setLevel(currentLevel);
    setWordType(undefined);
    setImageUrl('');
    setImageError(false);
    setUploadError(null);
    setImageSearchQuery('');
    setImageSearchResults([]);
    setImageSearching(false);
    setImageSearchError(null);
    setImageSearchRan(false);
    setPhonetic('');
    setExampleSentence('');
    setExampleTranslation('');
    setMnemonic('');
    setTags([]);
    setCustomTag('');
    setPreviewFlipped(false);
    setError(null);
    englishInputRef.current?.focus();
  };

  const handleImageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      setImageError(false);
      setImageUrl(dataUrl);
    } catch {
      setUploadError(
        'Görsel okunamadı. Lütfen geçerli bir JPG, PNG veya WebP dosyası seç.',
      );
    }
  };

  const togglePresetTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleAddCustomTag = () => {
    const trimmed = customTag.trim();
    if (!trimmed) return;
    const exists = tags.some(
      (t) => t.toLocaleLowerCase('tr-TR') === trimmed.toLocaleLowerCase('tr-TR'),
    );
    if (!exists) {
      setTags((prev) => [...prev, trimmed]);
    }
    setCustomTag('');
  };

  const handleSelectExisting = (word: VocabWord) => {
    playHintClick(settings.soundEffects);
    setSelectedExisting(word);
    setError(null);
  };

  const handleBackToSearch = () => {
    setSelectedExisting(null);
    setSpeakingExisting(false);
    setEnglish('');
    setError(null);
    window.setTimeout(() => {
      englishInputRef.current?.focus();
    }, 30);
  };

  const handleSpeakExisting = () => {
    if (!selectedExisting) return;
    const ok = speakEnglish(selectedExisting.english, {
      rate: settings.ttsRate,
      accent: settings.ttsAccent,
    });
    if (ok) {
      setSpeakingExisting(true);
      window.setTimeout(() => setSpeakingExisting(false), 900);
    }
  };

  const handleAddExistingToNotebook = async (keepOpen: boolean) => {
    if (!selectedExisting) return;
    setSaving(true);
    setError(null);
    try {
      await addToNotebook(selectedExisting.id);
      if (keepOpen) {
        setJustAdded(true);
        if (justAddedTimerRef.current !== null) {
          window.clearTimeout(justAddedTimerRef.current);
        }
        justAddedTimerRef.current = window.setTimeout(() => {
          setJustAdded(false);
        }, 1800);
        clearFormForNext();
      } else {
        onSaved?.(`“${selectedExisting.english}” Kelime Defterine eklendi`);
        onClose();
      }
    } catch {
      setError('Kelime Defterine eklenirken bir sorun oluştu. Tekrar dene.');
    } finally {
      setSaving(false);
    }
  };

  const submit = async (keepOpen: boolean) => {
    const cleanEnglish = english.trim();
    const cleanTurkish = turkish.trim();

    if (!cleanEnglish) {
      setError('Lütfen İngilizce kelimeyi yaz.');
      englishInputRef.current?.focus();
      return;
    }
    if (!cleanTurkish) {
      setError('Lütfen Türkçe anlamını yaz.');
      turkishInputRef.current?.focus();
      return;
    }

    setError(null);
    setSaving(true);

    const pendingCustom = customTag.trim();
    const finalTags = [...tags];
    if (
      pendingCustom &&
      !finalTags.some(
        (t) =>
          t.toLocaleLowerCase('tr-TR') ===
          pendingCustom.toLocaleLowerCase('tr-TR'),
      )
    ) {
      finalTags.push(pendingCustom);
    }

    const payload = {
      english: cleanEnglish,
      turkish: cleanTurkish,
      level: level || undefined,
      wordType: wordType || undefined,
      imageUrl: imageUrl.trim() || (editingWord?.imageUrl === NO_PHOTO ? NO_PHOTO : undefined),
      phonetic: phonetic.trim() || undefined,
      exampleSentence: exampleSentence.trim() || undefined,
      exampleTranslation: exampleTranslation.trim() || undefined,
      mnemonic: mnemonic.trim() || undefined,
      tags: finalTags,
    };

    try {
      if (editingWord) {
        await updateWord(editingWord.id, payload);
        onSaved?.(`“${cleanEnglish}” güncellendi`);
        onClose();
      } else {
        const exact = findExactExistingWord(words, cleanEnglish);
        if (exact) {
          if (!exact.inNotebook) {
            await addToNotebook(exact.id);
          }
          const toastMsg = exact.inNotebook
            ? `“${exact.english}” zaten Kelime Defterinde`
            : `“${exact.english}” zaten kayıtlıydı — Kelime Defterine eklendi`;
          if (keepOpen) {
            setJustAdded(true);
            onSaved?.(toastMsg);
            if (justAddedTimerRef.current !== null) {
              window.clearTimeout(justAddedTimerRef.current);
            }
            justAddedTimerRef.current = window.setTimeout(() => {
              setJustAdded(false);
            }, 1800);
            clearFormForNext();
          } else {
            onSaved?.(toastMsg);
            onClose();
          }
          return;
        }

        await addWord({ ...payload, inNotebook: true });
        if (keepOpen) {
          setJustAdded(true);
          if (justAddedTimerRef.current !== null) {
            window.clearTimeout(justAddedTimerRef.current);
          }
          justAddedTimerRef.current = window.setTimeout(() => {
            setJustAdded(false);
          }, 1800);
          clearFormForNext();
        } else {
          onSaved?.(`“${cleanEnglish}” Kelime Defterim ve Tüm Kelimeler'e eklendi`);
          onClose();
        }
      }
    } catch {
      setError('Kaydetme sırasında bir sorun oluştu. Tekrar dene.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrimaryKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    field: 'english' | 'turkish',
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (field === 'english' && !turkish.trim()) {
      turkishInputRef.current?.focus();
      return;
    }
    void submit(!isEditing && e.shiftKey);
  };

  const handleFlipPreview = () => {
    playCardFlip(settings.soundEffects);
    setPreviewFlipped((prev) => !prev);
  };

  const handleToggleDetails = () => {
    playHintClick(settings.soundEffects);
    setDetailsOpen((prev) => !prev);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 backdrop-blur-[3px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-word-sheet-title"
    >
      <div
        className="paper-card-elevated relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-surface sm:max-w-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-5 pb-3 pt-3 sm:pt-4">
          <div className="flex items-center gap-2.5">
            <h2
              id="add-word-sheet-title"
              className="font-serif text-xl font-medium text-ink"
            >
              {isEditing ? 'Kelimeyi Düzenle' : 'Yeni Kelime Ekle'}
            </h2>
            {justAdded && (
              <span className="animate-stamp-pop inline-flex items-center rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald">
                Eklendi ✓
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {selectedExisting && !isEditing ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleBackToSearch}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1 font-sans text-xs font-medium text-ink transition-colors hover:border-ink/30"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Farklı kelime ara
                </button>
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                  Kayıtlı Kelime
                </span>
              </div>

              <div className="paper-card rounded-2xl p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusStamp status={selectedExisting.status} size="sm" />
                    {selectedExisting.level && (
                      <LevelBadge level={selectedExisting.level} size="sm" />
                    )}
                    {selectedExisting.wordType && (
                      <WordTypeBadge wordType={selectedExisting.wordType} size="sm" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSpeakExisting}
                    aria-label={`${selectedExisting.english} telaffuzunu dinle`}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated text-ink-muted transition-all hover:border-ink/30 hover:text-ink active:scale-90 ${
                      speakingExisting ? 'border-emerald/50 text-emerald' : ''
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <WordIllustration word={selectedExisting} variant="banner" />

                <div>
                  <h3 className="font-serif text-2xl font-medium leading-tight text-ink">
                    {selectedExisting.english}
                  </h3>
                  {selectedExisting.phonetic && (
                    <p className="mt-0.5 font-mono text-xs text-ink-muted">
                      {selectedExisting.phonetic}
                    </p>
                  )}
                  <p className="mt-2 font-serif text-xl text-ink">
                    {selectedExisting.turkish}
                  </p>
                </div>

                {selectedExisting.exampleSentence && (
                  <div className="border-l-2 border-border pl-3">
                    <p className="font-serif text-sm italic leading-relaxed text-ink/90">
                      “{selectedExisting.exampleSentence}”
                    </p>
                    {selectedExisting.exampleTranslation && (
                      <p className="mt-0.5 font-sans text-xs text-ink-muted">
                        {selectedExisting.exampleTranslation}
                      </p>
                    )}
                  </div>
                )}

                {selectedExisting.mnemonic && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber/25 bg-[var(--amber-soft)] px-3 py-2">
                    <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber" />
                    <div className="min-w-0">
                      <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-amber">
                        Çağrışım İpucu
                      </span>
                      <p className="mt-0.5 font-sans text-xs leading-relaxed text-ink/90">
                        {selectedExisting.mnemonic}
                      </p>
                    </div>
                  </div>
                )}

                <WordExtrasNote
                  english={selectedExisting.english}
                  turkish={selectedExisting.turkish}
                />

                {selectedExisting.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedExisting.tags.map((tag) => (
                      <TagBadge key={tag} label={tag} size="sm" />
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${
                  selectedExisting.inNotebook
                    ? 'border-emerald/35 bg-[var(--emerald-soft)] text-emerald'
                    : 'border-amber/35 bg-[var(--amber-soft)] text-ink'
                }`}
              >
                <BookmarkCheck
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    selectedExisting.inNotebook ? 'text-emerald' : 'text-amber'
                  }`}
                />
                <p>
                  {selectedExisting.inNotebook
                    ? 'Bu kelime zaten Kelime Defterim bölümünde kayıtlı.'
                    : "Bu kelime Tüm Kelimeler koleksiyonunda zaten var. Tekrar oluşturmadan doğrudan Kelime Defterim'e ekleyebilirsin."}
                </p>
              </div>

              {error && (
                <p className="rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] px-3 py-2 text-xs font-medium text-terracotta">
                  {error}
                </p>
              )}
            </div>
          ) : (
          <>
          {/* Live mini index-card preview */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">
                Canlı Kart Önizleme
              </span>
              <button
                type="button"
                onClick={handleFlipPreview}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-sans text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
              >
                <RotateCw className="h-3 w-3" />
                {previewFlipped ? 'Ön Yüz' : 'Arka Yüz'}
              </button>
            </div>

            <div className="perspective-1200">
              <div
                onClick={handleFlipPreview}
                className={`preserve-3d relative grid cursor-pointer rounded-xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  previewFlipped ? 'rotate-y-180' : ''
                }`}
              >
                {/* Mini Front */}
                <div className="backface-hidden flex min-h-[96px] flex-col justify-between rounded-xl border border-border bg-bg/90 p-3.5 [grid-area:1/1]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusStamp
                        status={editingWord?.status ?? 'new'}
                        size="sm"
                      />
                      {level && <LevelBadge level={level} size="sm" />}
                      {wordType && <WordTypeBadge wordType={wordType} size="sm" />}
                    </div>
                    {phonetic.trim() && (
                      <span className="truncate font-mono text-[11px] text-ink-muted">
                        {phonetic.trim()}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate font-serif text-xl font-medium ${
                          english.trim() ? 'text-ink' : 'italic text-ink-muted/45'
                        }`}
                      >
                        {english.trim() || 'ephemeral'}
                      </p>
                      {tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {tags.slice(0, 2).map((t) => (
                            <TagBadge key={t} label={t} size="sm" />
                          ))}
                          {tags.length > 2 && (
                            <span className="font-mono text-[11px] text-ink-muted">
                              +{tags.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <WordIllustration
                      word={{
                        english: english.trim() || 'ephemeral',
                        turkish: turkish.trim() || 'geçici',
                        tags,
                        wordType,
                        imageUrl: hasPreviewImage ? trimmedImageUrl : undefined,
                      }}
                      variant="thumb"
                      className="h-12 w-[76px]"
                    />
                  </div>
                </div>

                {/* Mini Back */}
                <div className="backface-hidden rotate-y-180 flex min-h-[96px] flex-col justify-between rounded-xl border border-border border-t-2 border-t-ink/20 bg-surface-elevated/70 p-3.5 [grid-area:1/1]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-serif text-[11px] italic text-ink-muted">
                      {english.trim() || 'ephemeral'}
                    </span>
                    <div className="flex items-center gap-1">
                      {level && <LevelBadge level={level} size="sm" />}
                      {wordType && <WordTypeBadge wordType={wordType} size="sm" />}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-2.5">
                    <WordIllustration
                      word={{
                        english: english.trim() || 'ephemeral',
                        turkish: turkish.trim() || 'geçici',
                        tags,
                        wordType,
                        imageUrl: hasPreviewImage ? trimmedImageUrl : undefined,
                      }}
                      variant="thumb"
                      className="h-10 w-16"
                    />
                    <p
                      className={`min-w-0 flex-1 font-serif text-lg font-medium ${
                        turkish.trim() ? 'text-ink' : 'italic text-ink-muted/45'
                      }`}
                    >
                      {turkish.trim() || 'geçici, kısa ömürlü'}
                    </p>
                  </div>
                  {mnemonic.trim() ? (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-amber">
                      <Lightbulb className="h-3 w-3 shrink-0" />
                      <span className="truncate">{mnemonic.trim()}</span>
                    </div>
                  ) : exampleSentence.trim() ? (
                    <p className="mt-1 truncate font-serif text-[11.5px] italic text-ink-muted">
                      “{exampleSentence.trim()}”
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Required Fields */}
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="word-english"
                className="mb-1 flex items-center justify-between text-xs font-semibold text-ink"
              >
                <span>İngilizce</span>
                <span className="font-mono text-[11px] font-normal text-terracotta">
                  Zorunlu
                </span>
              </label>
              <input
                ref={englishInputRef}
                id="word-english"
                type="text"
                autoFocus
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={english}
                onChange={(e) => {
                  setEnglish(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => handlePrimaryKeyDown(e, 'english')}
                placeholder="örn. ephemeral"
                className="w-full rounded-xl border border-border bg-bg/60 px-3.5 py-2.5 font-serif text-lg text-ink placeholder:text-ink-muted/45 focus:border-ink/50 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-ink/10"
              />

              {!isEditing && matches.length > 0 && (
                <div
                  className="mt-2.5 overflow-hidden rounded-2xl border border-amber/35 bg-[var(--amber-soft)]/70"
                  role="region"
                  aria-label="Kayıtlı kelime önerileri"
                >
                  <div className="flex items-center gap-1.5 border-b border-amber/20 px-3 py-2">
                    <Search className="h-3.5 w-3.5 shrink-0 text-amber" />
                    <span className="font-sans text-[11px] font-semibold text-ink">
                      {hasExactMatch
                        ? 'Bu kelime uygulamada zaten kayıtlı — öneriden seçebilirsin'
                        : 'Kayıtlı kelimeler arasında bulundu'}
                    </span>
                  </div>
                  <div className="divide-y divide-border/60 bg-surface/90">
                    {matches.map(({ word }) => (
                      <button
                        key={word.id}
                        type="button"
                        onClick={() => handleSelectExisting(word)}
                        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-elevated"
                      >
                        <WordIllustration
                          word={word}
                          variant="thumb"
                          className="h-10 w-14 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-serif text-sm font-semibold text-ink">
                              {word.english}
                            </span>
                            {word.phonetic && (
                              <span className="truncate font-mono text-[11px] text-ink-muted">
                                {word.phonetic}
                              </span>
                            )}
                            {word.level && <LevelBadge level={word.level} size="sm" />}
                            {word.wordType && (
                              <WordTypeBadge wordType={word.wordType} size="sm" />
                            )}
                          </div>
                          <p className="truncate font-sans text-xs text-ink-muted">
                            {word.turkish}
                          </p>
                        </div>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-sans text-[11px] font-semibold ${
                            word.inNotebook
                              ? 'border-emerald/35 bg-[var(--emerald-soft)] text-emerald'
                              : 'border-border bg-surface-elevated text-ink'
                          }`}
                        >
                          {word.inNotebook ? 'Defterde ✓' : 'Ekrana Getir'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="word-turkish"
                className="mb-1 flex items-center justify-between text-xs font-semibold text-ink"
              >
                <span>Türkçe Anlamı</span>
                <span className="font-mono text-[11px] font-normal text-terracotta">
                  Zorunlu
                </span>
              </label>
              <input
                ref={turkishInputRef}
                id="word-turkish"
                type="text"
                autoComplete="off"
                value={turkish}
                onChange={(e) => {
                  setTurkish(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => handlePrimaryKeyDown(e, 'turkish')}
                placeholder="örn. geçici, kısa ömürlü"
                className="w-full rounded-xl border border-border bg-bg/60 px-3.5 py-2.5 font-serif text-lg text-ink placeholder:text-ink-muted/45 focus:border-ink/50 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-ink/10"
              />
              <p className="mt-1 font-sans text-[11px] leading-snug text-ink-muted">
                Birden fazla anlam için virgül kullan: geçici, kısa ömürlü
              </p>
            </div>

            {/* CEFR Level Pills */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-ink">
                Seviye (CEFR)
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="CEFR seviyesi seç">
                <button
                  type="button"
                  onClick={() => setLevel(undefined)}
                  aria-pressed={!level}
                  className={`inline-flex shrink-0 select-none items-center rounded-full border px-2.5 py-1 font-sans text-[11px] font-medium transition-all active:scale-95 ${
                    !level
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  Seçilmedi
                </button>
                {WORD_LEVELS.map((lvl) => (
                  <LevelBadge
                    key={lvl}
                    level={lvl}
                    size="md"
                    active={level === lvl}
                    onClick={() => setLevel(lvl)}
                  />
                ))}
              </div>
              {level && (
                <p className="mt-1 font-sans text-[11px] leading-snug text-ink-muted">
                  <span className="font-medium text-ink">{LEVEL_META[level].title}</span>
                  {' · '}
                  {!isEditing
                    ? level === currentLevel
                      ? `Aktif seviyen (${currentLevel}) seçildi — yeni kelime ${currentLevel} seviyesinin sonuna eklenecek.`
                      : `Yeni kelime ${level} seviyesinin sonuna eklenecek.`
                    : LEVEL_META[level].subtitle}
                </p>
              )}
            </div>

            {/* Word Type Subgroup Pills */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-ink">
                Alt Grup (Tür)
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kelime türü seç">
                <button
                  type="button"
                  onClick={() => setWordType(undefined)}
                  aria-pressed={!wordType}
                  className={`inline-flex shrink-0 select-none items-center rounded-full border px-2.5 py-1 font-sans text-[11px] font-medium transition-all active:scale-95 ${
                    !wordType
                      ? 'border-ink bg-ink text-surface shadow-sm'
                      : 'border-border bg-surface-elevated text-ink-muted hover:border-ink/30 hover:text-ink'
                  }`}
                >
                  Seçilmedi
                </button>
                {WORD_TYPES.map((wt) => (
                  <WordTypeBadge
                    key={wt}
                    wordType={wt}
                    size="md"
                    active={wordType === wt}
                    onClick={() => setWordType(wt)}
                  />
                ))}
              </div>
              {wordType && (
                <p className="mt-1 font-sans text-[11px] leading-snug text-ink-muted">
                  {WORD_TYPE_META[wordType].description}
                </p>
              )}
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-terracotta/30 bg-[var(--terracotta-soft)] px-3 py-2 text-xs font-medium text-terracotta">
              {error}
            </p>
          )}

          {/* Expandable Context / Phonetic / Mnemonic / Tags Section */}
          <div className="overflow-hidden rounded-2xl border border-border bg-bg/45">
            <button
              type="button"
              onClick={handleToggleDetails}
              aria-expanded={detailsOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-ink transition-colors hover:bg-surface-elevated/60"
            >
              <span>Bağlam, Telaffuz, Görsel &amp; Çağrışım Ekle</span>
              {detailsOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-muted" />
              )}
            </button>

            {detailsOpen && (
              <div className="space-y-3.5 border-t border-border/70 px-4 pb-4 pt-3.5">
                {/* Image URL & Upload */}
                <div>
                  <label
                    htmlFor="word-image-url"
                    className="mb-1 flex items-center justify-between text-xs font-medium text-ink-muted"
                  >
                    <span>Kart Görseli</span>
                    <span className="font-mono text-[11px] font-normal opacity-80">
                      URL veya yükle
                    </span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="word-image-url"
                      type="text"
                      value={imageUrl}
                      onChange={(e) => {
                        setImageUrl(e.target.value);
                        setUploadError(null);
                      }}
                      placeholder="https://... veya /word-images/..."
                      className="min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/45 focus:border-ink/40 focus:outline-none"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleImageFileChange(e)}
                      className="hidden"
                      aria-label="Görsel dosyası seç"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-2 font-sans text-xs font-medium text-ink transition-colors hover:border-ink/30 active:scale-95"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Dosya Seç</span>
                    </button>
                  </div>

                  {uploadError && (
                    <p className="mt-1.5 rounded-lg border border-terracotta/30 bg-[var(--terracotta-soft)] px-2.5 py-1.5 font-sans text-[11px] text-terracotta">
                      {uploadError}
                    </p>
                  )}

                  {/* Internet image finder (zero local file bloat) */}
                  <div className="mt-2.5 rounded-xl border border-border/80 bg-bg/55 p-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-ink">
                        İnternetten Görsel Bul
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        Boyut artmaz
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={imageSearchQuery}
                        onChange={(e) => {
                          setImageSearchQuery(e.target.value);
                          if (imageSearchError) setImageSearchError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSearchImages();
                          }
                        }}
                        placeholder="İngilizce anahtar kelime (örn. umbrella)"
                        className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-sans text-xs text-ink placeholder:text-ink-muted/50 focus:border-ink/40 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={imageSearching}
                        onClick={() => void handleSearchImages()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ink/20 bg-surface-elevated px-2.5 py-1.5 font-sans text-xs font-medium text-ink transition-colors hover:border-ink/40 active:scale-95 disabled:opacity-60"
                      >
                        {imageSearching ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Search className="h-3.5 w-3.5" />
                        )}
                        <span>{imageSearching ? 'Aranıyor' : 'İnternetten Bul'}</span>
                      </button>
                    </div>

                    {imageSearchError && (
                      <p className="mt-2 font-sans text-[11px] text-terracotta">
                        {imageSearchError}
                      </p>
                    )}

                    {imageSearchResults.length > 0 && (
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {imageSearchResults.map((item) => {
                          const isSelected = trimmedImageUrl === item.url;
                          return (
                            <button
                              key={item.url}
                              type="button"
                              onClick={() => {
                                setImageUrl(item.url);
                                setImageError(false);
                                setUploadError(null);
                              }}
                              title={item.title}
                              className={`group/pick relative aspect-[16/10] w-full overflow-hidden rounded-lg border bg-surface-elevated transition-all active:scale-95 ${
                                isSelected
                                  ? 'border-emerald ring-2 ring-emerald/35'
                                  : 'border-border hover:border-ink/40'
                              }`}
                            >
                              <img
                                src={item.url}
                                alt={item.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute bottom-1 left-1 rounded bg-ink/70 px-1 py-0.5 font-mono text-[11px] font-medium leading-none text-white backdrop-blur-sm">
                                {formatImageSourceLabel(item.source)}
                              </span>
                              {isSelected && (
                                <span className="absolute right-1 top-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald text-white shadow-sm">
                                  <Check className="h-2.5 w-2.5" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {imageSearchRan && !imageSearching && (
                      <p className="mt-1.5 font-sans text-[11px] leading-snug text-ink-muted">
                        Seçilen görsel internet bağlantısıyla yüklenir, uygulama dosya boyutu artmaz.
                      </p>
                    )}
                  </div>

                  {trimmedImageUrl && (
                    <div className="mt-2 flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface p-2">
                      {imageError ? (
                        <div className="flex min-w-0 flex-1 items-center gap-2 px-1 text-terracotta">
                          <ImageOff className="h-4 w-4 shrink-0" />
                          <span className="font-sans text-[11px] leading-snug">
                            Görsel yüklenemedi. URL&apos;yi kontrol et veya başka bir dosya seç.
                          </span>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <img
                            src={trimmedImageUrl}
                            alt={english.trim() || 'Seçili görsel'}
                            referrerPolicy="no-referrer"
                            onError={() => setImageError(true)}
                            className="h-12 w-20 shrink-0 rounded-lg border border-border/80 bg-surface-elevated object-cover"
                          />
                          <span className="truncate font-mono text-[11px] text-ink-muted">
                            {trimmedImageUrl.startsWith('data:')
                              ? 'Yüklenen görsel (JPEG, max 480px)'
                              : trimmedImageUrl}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl('');
                          setImageError(false);
                          setUploadError(null);
                        }}
                        aria-label="Görseli kaldır"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-ink-muted transition-colors hover:border-terracotta/40 hover:text-terracotta"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="word-phonetic"
                    className="mb-1 block text-xs font-medium text-ink-muted"
                  >
                    Fonetik Telaffuz
                  </label>
                  <input
                    id="word-phonetic"
                    type="text"
                    value={phonetic}
                    onChange={(e) => setPhonetic(e.target.value)}
                    placeholder="/ɪˈfem.ər.əl/"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted/45 focus:border-ink/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="word-example"
                    className="mb-1 block text-xs font-medium text-ink-muted"
                  >
                    Örnek Cümle (İngilizce)
                  </label>
                  <textarea
                    id="word-example"
                    rows={2}
                    value={exampleSentence}
                    onChange={(e) => setExampleSentence(e.target.value)}
                    placeholder="Cherry blossoms are ephemeral beauties of spring."
                    className="w-full resize-none rounded-xl border border-border bg-surface px-3 py-2 font-serif text-sm italic text-ink placeholder:text-ink-muted/45 focus:border-ink/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="word-example-tr"
                    className="mb-1 block text-xs font-medium text-ink-muted"
                  >
                    Cümle Çevirisi (Türkçe)
                  </label>
                  <input
                    id="word-example-tr"
                    type="text"
                    value={exampleTranslation}
                    onChange={(e) => setExampleTranslation(e.target.value)}
                    placeholder="Kiraz çiçekleri baharın geçici güzellikleridir."
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-sans text-xs text-ink placeholder:text-ink-muted/45 focus:border-ink/40 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="word-mnemonic"
                    className="mb-1 flex items-center gap-1.5 text-xs font-medium text-amber"
                  >
                    <Lightbulb className="h-3.5 w-3.5" />
                    <span>Çağrışım İpucu (Mnemonic)</span>
                  </label>
                  <textarea
                    id="word-mnemonic"
                    rows={2}
                    value={mnemonic}
                    onChange={(e) => setMnemonic(e.target.value)}
                    placeholder="Aklında kalacak küçük bir hikaye veya benzetme..."
                    className="w-full resize-none rounded-xl border border-amber/30 bg-[var(--amber-soft)] px-3 py-2 font-sans text-xs text-ink placeholder:text-ink-muted/55 focus:border-amber/60 focus:outline-none"
                  />
                </div>

                {/* Tags */}
                <div>
                  {(settings.customFolders ?? []).length > 0 && (
                    <div className="mb-3">
                      <span className="mb-1.5 block text-xs font-medium text-ink-muted">
                        Özel Klasörler
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(settings.customFolders ?? []).map((folder) => (
                          <TagBadge
                            key={`folder-${folder}`}
                            label={folder}
                            size="sm"
                            active={tags.includes(folder)}
                            onClick={() => togglePresetTag(folder)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <span className="mb-1.5 block text-xs font-medium text-ink-muted">
                    Etiketler
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_TAGS.map((tag) => (
                      <TagBadge
                        key={tag}
                        label={tag}
                        size="sm"
                        active={tags.includes(tag)}
                        onClick={() => togglePresetTag(tag)}
                      />
                    ))}
                  </div>

                  {/* Custom tags added by user */}
                  {tags.filter((t) => !PRESET_TAGS.includes(t as (typeof PRESET_TAGS)[number])).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tags
                        .filter(
                          (t) =>
                            !PRESET_TAGS.includes(
                              t as (typeof PRESET_TAGS)[number],
                            ),
                        )
                        .map((tag) => (
                          <TagBadge
                            key={tag}
                            label={tag}
                            size="sm"
                            active
                            onRemove={() =>
                              setTags((prev) => prev.filter((item) => item !== tag))
                            }
                          />
                        ))}
                    </div>
                  )}

                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={customTag}
                      onChange={(e) => setCustomTag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomTag();
                        }
                      }}
                      placeholder="Özel etiket ekle..."
                      className="flex-1 rounded-xl border border-border bg-surface px-3 py-1.5 font-sans text-xs text-ink placeholder:text-ink-muted/45 focus:border-ink/40 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomTag}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface-elevated px-3 py-1.5 font-sans text-xs font-medium text-ink transition-colors hover:border-ink/30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ekle
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {!isEditing && (
            <p className="rounded-xl border border-border/70 bg-bg/60 px-3 py-2 font-sans text-[11px] leading-relaxed text-ink-muted">
              Uygulamada olmayan yeni kelimeler hem <strong className="font-semibold text-ink">Kelime Defterim</strong>&apos;e hem de <strong className="font-semibold text-ink">Tüm Kelimeler</strong>&apos;e eklenir.
            </p>
          )}
          </>
          )}
        </div>

        {/* Sticky Footer Submit Actions */}
        <div className="border-t border-border/80 bg-surface px-5 pb-safe pt-3 sm:pb-4">
          {selectedExisting && !isEditing ? (
            selectedExisting.inNotebook ? (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleBackToSearch}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-3 font-sans text-xs font-semibold text-ink transition-all hover:border-ink/30 active:scale-[0.98]"
                >
                  Başka Kelime Ara
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-ink px-4 py-3 font-sans text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.98]"
                >
                  Kapat
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddExistingToNotebook(true)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-3 font-sans text-xs font-semibold text-ink transition-all hover:border-ink/30 active:scale-[0.98] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Deftere Ekle &amp; Yeni Ara
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddExistingToNotebook(false)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-terracotta px-3 py-3 font-sans text-xs font-semibold text-[#FFFDF8] shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60 sm:text-sm"
                >
                  <BookmarkCheck className="h-4 w-4" />
                  {saving ? 'Ekleniyor...' : 'Kelime Defterime Ekle'}
                </button>
              </div>
            )
          ) : isEditing ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void submit(false)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 font-sans text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {saving ? 'Güncelleniyor...' : 'Güncelle'}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void submit(true)}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-elevated px-3 py-3 font-sans text-xs font-semibold text-ink transition-all hover:border-ink/30 active:scale-[0.98] disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                Kaydet &amp; Yeni Ekle
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void submit(false)}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-ink px-4 py-3 font-sans text-sm font-semibold text-surface shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {saving ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
