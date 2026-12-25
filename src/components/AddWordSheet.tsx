import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Plus,
  RotateCw,
  X,
} from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { useVocab } from '../context/VocabContext';
import { playCardFlip, playHintClick } from '../lib/audio';
import { StatusStamp, TagBadge } from './TagBadge';

const PRESET_TAGS = [
  'Günlük',
  'Edebiyat',
  'Teknoloji',
  'Duygu',
  'İş',
  'Akademik',
] as const;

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
  const { addWord, updateWord, settings } = useVocab();
  const isEditing = Boolean(editingWord);

  const [english, setEnglish] = useState('');
  const [turkish, setTurkish] = useState('');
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
  const justAddedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;

    if (editingWord) {
      setEnglish(editingWord.english);
      setTurkish(editingWord.turkish);
      setPhonetic(editingWord.phonetic ?? '');
      setExampleSentence(editingWord.exampleSentence ?? '');
      setExampleTranslation(editingWord.exampleTranslation ?? '');
      setMnemonic(editingWord.mnemonic ?? '');
      setTags(editingWord.tags ?? []);
      const hasExtras = Boolean(
        editingWord.phonetic ||
          editingWord.exampleSentence ||
          editingWord.exampleTranslation ||
          editingWord.mnemonic ||
          (editingWord.tags && editingWord.tags.length > 0),
      );
      setDetailsOpen(hasExtras);
    } else {
      setEnglish('');
      setTurkish('');
      setPhonetic('');
      setExampleSentence('');
      setExampleTranslation('');
      setMnemonic('');
      setTags([]);
      setDetailsOpen(false);
    }

    setCustomTag('');
    setPreviewFlipped(false);
    setError(null);
    setJustAdded(false);

    const focusTimer = window.setTimeout(() => {
      englishInputRef.current?.focus();
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
    };
  }, [open, editingWord]);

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

  if (!open) return null;

  const clearFormForNext = () => {
    setEnglish('');
    setTurkish('');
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
        await addWord(payload);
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
          onSaved?.(`“${cleanEnglish}” desteye eklendi`);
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
              <span className="animate-stamp-pop inline-flex items-center rounded-full border border-emerald/40 bg-[var(--emerald-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald">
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
          {/* Live mini index-card preview */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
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
                    <StatusStamp
                      status={editingWord?.status ?? 'new'}
                      size="sm"
                    />
                    {phonetic.trim() && (
                      <span className="truncate font-mono text-[10px] text-ink-muted">
                        {phonetic.trim()}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
                    <p
                      className={`font-serif text-xl font-medium ${
                        english.trim() ? 'text-ink' : 'italic text-ink-muted/45'
                      }`}
                    >
                      {english.trim() || 'ephemeral'}
                    </p>
                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {tags.slice(0, 2).map((t) => (
                          <TagBadge key={t} label={t} size="sm" />
                        ))}
                        {tags.length > 2 && (
                          <span className="font-mono text-[10px] text-ink-muted">
                            +{tags.length - 2}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Mini Back */}
                <div className="backface-hidden rotate-y-180 flex min-h-[96px] flex-col justify-between rounded-xl border border-border border-t-2 border-t-ink/20 bg-surface-elevated/70 p-3.5 [grid-area:1/1]">
                  <span className="font-serif text-[11px] italic text-ink-muted">
                    {english.trim() || 'ephemeral'}
                  </span>
                  <p
                    className={`mt-1 font-serif text-lg font-medium ${
                      turkish.trim() ? 'text-ink' : 'italic text-ink-muted/45'
                    }`}
                  >
                    {turkish.trim() || 'geçici, kısa ömürlü'}
                  </p>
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
                <span className="font-mono text-[10px] font-normal text-terracotta">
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
            </div>

            <div>
              <label
                htmlFor="word-turkish"
                className="mb-1 flex items-center justify-between text-xs font-semibold text-ink"
              >
                <span>Türkçe Anlamı</span>
                <span className="font-mono text-[10px] font-normal text-terracotta">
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
              <span>Bağlam, Telaffuz &amp; Çağrışım Ekle</span>
              {detailsOpen ? (
                <ChevronUp className="h-4 w-4 text-ink-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 text-ink-muted" />
              )}
            </button>

            {detailsOpen && (
              <div className="space-y-3.5 border-t border-border/70 px-4 pb-4 pt-3.5">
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
        </div>

        {/* Sticky Footer Submit Actions */}
        <div className="border-t border-border/80 bg-surface px-5 pb-safe pt-3 sm:pb-4">
          {isEditing ? (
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
