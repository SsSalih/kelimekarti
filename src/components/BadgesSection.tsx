import { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  BookmarkCheck,
  Clock,
  Flame,
  GraduationCap,
  Map as MapIcon,
  RotateCcw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { BADGE_CATEGORIES, type AchievementItem, type BadgeCategory } from '../lib/achievements';

const CATEGORY_ICONS: Record<BadgeCategory, typeof Award> = {
  words: BookOpen,
  levels: Award,
  units: MapIcon,
  streak: Flame,
  reviews: RotateCcw,
  accuracy: Target,
  grammar: GraduationCap,
  notebook: BookmarkCheck,
  time: Clock,
  special: Sparkles,
};

type BadgeFilter = 'next' | 'earned' | BadgeCategory;
const NEXT_COUNT = 8;

const share = (badge: AchievementItem) => badge.current / Math.max(1, badge.target);

/** The next badge of every kind, the ones closest to done first. */
function pickNextBadges(achievements: readonly AchievementItem[]): AchievementItem[] {
  const locked = achievements.filter((badge) => !badge.unlocked).sort((a, b) => share(b) - share(a));
  const seen = new Set<BadgeCategory>();
  const firsts = locked.filter((badge) => !seen.has(badge.category) && seen.add(badge.category));
  return [...firsts, ...locked.filter((badge) => !firsts.includes(badge))].slice(0, NEXT_COUNT);
}

export function BadgesSection({ achievements }: { achievements: readonly AchievementItem[] }) {
  const [filter, setFilter] = useState<BadgeFilter>('next');
  const earned = useMemo(() => achievements.filter((badge) => badge.unlocked), [achievements]);

  const shown = useMemo(() => {
    if (filter === 'next') return pickNextBadges(achievements);
    if (filter === 'earned') return earned;
    return achievements.filter((badge) => badge.category === filter);
  }, [achievements, earned, filter]);

  const chips: Array<{ id: BadgeFilter; label: string }> = [
    { id: 'next', label: 'Sıradakiler' },
    { id: 'earned', label: `Kazandıkların ${earned.length}` },
    ...BADGE_CATEGORIES.map(({ id, title }) => {
      const group = achievements.filter((badge) => badge.category === id);
      return { id, label: `${title} ${group.filter((badge) => badge.unlocked).length}/${group.length}` };
    }),
  ];

  return (
    <section className="paper-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4.5 w-4.5 text-amber" aria-hidden="true" />
          <div>
            <h2 className="font-serif text-lg font-semibold leading-tight text-ink">Rozetlerin</h2>
            <p className="text-xs text-ink-muted">
              {earned.length > 0
                ? `${earned.length} rozet kazandın bile, sıradakiler seni bekliyor`
                : 'İlk rozetin çok yakında, düzenli çalış yeter'}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
          {earned.length} / {achievements.length}
        </span>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-1.5" role="group" aria-label="Rozet türü">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={filter === chip.id}
            onClick={() => setFilter(chip.id)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              filter === chip.id
                ? 'border-ink bg-ink text-bg'
                : 'border-border bg-surface-elevated text-ink-muted hover:text-ink'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="mt-3.5 rounded-xl border border-dashed border-border bg-surface-elevated/60 px-3 py-4 text-center text-xs text-ink-muted">
          {filter === 'next' ? 'Bütün rozetleri kazandın!' : 'Henüz rozetin yok, ilki bir tekrar uzağında.'}
        </p>
      ) : (
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {shown.map((badge) => {
            const Icon = CATEGORY_ICONS[badge.category];
            return (
              <div
                key={badge.id}
                className={`flex min-w-0 flex-col rounded-2xl border p-3 ${
                  badge.unlocked ? 'border-amber/45 bg-[var(--amber-soft)]' : 'border-border bg-bg/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                      badge.unlocked ? 'border-amber/40 bg-surface' : 'border-border bg-surface-elevated'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${badge.unlocked ? 'text-amber' : 'text-ink-muted'}`}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-ink-muted">
                    {badge.unlocked ? 'Kazanıldı' : `${badge.current}/${badge.target}`}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-ink">{badge.title}</p>
                <p className="mb-2 mt-0.5 text-[11px] leading-snug text-ink-muted">{badge.description}</p>
                <div className="mt-auto h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className={`h-full rounded-full ${badge.unlocked ? 'bg-amber' : 'bg-ink/30'}`}
                    style={{ width: `${Math.min(100, share(badge) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
