import { useRef, useState } from 'react';
import { Camera, Check, Pencil, Trash2, UserRound } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { buildGreeting, cleanProfileName, createProfilePhoto, PROFILE_NAME_MAX } from '../lib/profile';

interface ProfileCardProps {
  story: readonly string[];
  onToast?: (message: string) => void;
}

/** The user's name and photo, and how they are doing in a few friendly lines. */
export function ProfileCard({ story, onToast }: ProfileCardProps) {
  const { settings, updateSettings } = useVocab();
  const name = settings.profileName ?? '';
  const photo = settings.profilePhoto ?? '';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState<string | null>(null);

  const saveName = () => {
    if (draft === null) return;
    const next = cleanProfileName(draft);
    setDraft(null);
    if (next !== name) updateSettings({ profileName: next });
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same file can then be chosen again
    e.target.value = '';
    if (!file) return;
    try {
      updateSettings({ profilePhoto: await createProfilePhoto(file) });
      onToast?.('Profil resmin güncellendi');
    } catch {
      onToast?.('Bu resim açılamadı, başka bir resim dene');
    }
  };

  return (
    <section className="paper-card rounded-3xl p-4 sm:p-5">
      <div className="flex items-start gap-4">
        <div className="shrink-0 text-center">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label={photo ? 'Profil resmini değiştir' : 'Profil resmi ekle'}
            className="relative block h-20 w-20 rounded-full transition-transform active:scale-95"
          >
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-terracotta/35 bg-[var(--terracotta-soft)] text-terracotta">
              {photo ? (
                <img src={photo} alt="" className="h-full w-full object-cover" />
              ) : name ? (
                <span className="font-serif text-3xl font-semibold">
                  {name[0].toLocaleUpperCase('tr')}
                </span>
              ) : (
                <UserRound className="h-9 w-9" aria-hidden="true" />
              )}
            </span>
            <span className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-ink text-surface">
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleFile(e)}
            className="hidden"
            aria-label="Profil resmi seç"
          />
          {photo && (
            <button
              type="button"
              onClick={() => updateSettings({ profilePhoto: '' })}
              className="mt-1.5 inline-flex min-h-7 items-center gap-1 text-[11px] font-medium text-ink-muted hover:text-terracotta"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Kaldır
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="break-words font-serif text-2xl font-semibold leading-tight tracking-tight text-ink">
            {buildGreeting(name, new Date().getHours())}
          </h1>
          {draft !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
              className="mt-2 flex items-center gap-2"
            >
              <input
                autoFocus
                type="text"
                value={draft}
                maxLength={PROFILE_NAME_MAX}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDraft(null);
                }}
                placeholder="Adın"
                aria-label="Adın"
                autoComplete="given-name"
                className="min-w-0 flex-1 rounded-xl border border-border bg-bg px-3 py-2 text-base text-ink placeholder:text-ink-muted/70 focus:border-ink focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-10 shrink-0 items-center gap-1 rounded-xl bg-ink px-3 text-xs font-semibold text-surface"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Kaydet
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setDraft(name)}
              className={`mt-1.5 inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold ${
                name ? 'text-ink-muted hover:text-ink' : 'text-terracotta'
              }`}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              {name ? 'Adını değiştir' : 'Sana nasıl hitap edeyim?'}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-border/70 pt-3">
        {story.map((line) => (
          <p key={line} className="text-sm leading-relaxed text-ink">
            {line}
          </p>
        ))}
      </div>
    </section>
  );
}
