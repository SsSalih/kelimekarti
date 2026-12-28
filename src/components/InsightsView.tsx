import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BookCheck,
  BookOpen,
  BookmarkCheck,
  Droplets,
  Flame,
  GraduationCap,
  Shield,
  Sparkles,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { calculateDecay, isNeedsRefresh } from '../lib/decay';
import {
  getLeechWords,
  getLevelAccuracyBreakdown,
  getWeeklySummary,
} from '../lib/analytics';
import {
  canActivateStreakFreeze,
  evaluateAchievements,
  type AchievementItem,
} from '../lib/achievements';
import { computeLearningRoadmap, DEFAULT_DAILY_GOAL } from '../lib/roadmap';
import { buildInsightsStory, countToLearn } from '../lib/profile';
import { ProfileCard } from './ProfileCard';
import { ActivityHeatmap } from './ActivityHeatmap';
import { LevelBadge } from './TagBadge';

interface InsightsViewProps {
  onStartDecayRefresh: () => void;
  onStartLeechReview?: () => void;
  onToast?: (msg: string) => void;
}

function AchievementIcon({ icon, unlocked }: { icon: AchievementItem['icon']; unlocked: boolean }) {
  const cls = `h-4 w-4 ${unlocked ? 'text-amber' : 'text-ink-muted'}`;
  switch (icon) {
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'book':
      return <BookOpen className={cls} />;
    case 'trophy':
      return <Trophy className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'zap':
      return <Zap className={cls} />;
    case 'award':
      return <Award className={cls} />;
    case 'graduation':
      return <GraduationCap className={cls} />;
    case 'bookmark':
    default:
      return <BookmarkCheck className={cls} />;
  }
}

const NO_DATES: readonly string[] = [];

export function InsightsView({
  onStartDecayRefresh,
  onStartLeechReview,
  onToast,
}: InsightsViewProps) {
  const { words, reviewLogs, grammarProgress, settings, activateStreakFreeze } = useVocab();
  const [freezing, setFreezing] = useState(false);

  const freezeCredits = settings.streakFreezeCredits ?? 2;
  const freezeDates = settings.streakFreezeDates ?? NO_DATES;

  const roadmap = useMemo(
    () =>
      computeLearningRoadmap(
        words,
        reviewLogs,
        settings.dailyGoalWords ?? DEFAULT_DAILY_GOAL,
        new Date(),
        freezeDates,
      ),
    [words, reviewLogs, settings.dailyGoalWords, freezeDates],
  );

  const weekly = useMemo(
    () => getWeeklySummary(reviewLogs, words),
    [reviewLogs, words],
  );

  const levelBreakdown = useMemo(
    () => getLevelAccuracyBreakdown(words),
    [words],
  );

  const leechWords = useMemo(() => getLeechWords(words, 8), [words]);

  const achievements = useMemo(
    () =>
      evaluateAchievements({
        words,
        reviewLogs,
        grammarProgress,
        roadmap,
      }),
    [words, reviewLogs, grammarProgress, roadmap],
  );

  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements],
  );

  const freezeState = useMemo(
    () => canActivateStreakFreeze(freezeDates, freezeCredits),
    [freezeDates, freezeCredits],
  );

  const stats = useMemo(() => {
    let known = 0;
    let freshKnown = 0;
    let fadingKnown = 0;
    let decayedKnown = 0;
    let needsRefresh = 0;
    let vitalitySum = 0;
    let vitalityCount = 0;

    for (const word of words) {
      const decay = calculateDecay(word, settings.decayHalfLifeDays);
      if (word.status === 'known') {
        known += 1;
        if (decay.state === 'fresh') freshKnown += 1;
        else if (decay.state === 'fading') fadingKnown += 1;
        else decayedKnown += 1;
        if (isNeedsRefresh(word, settings.decayHalfLifeDays)) {
          needsRefresh += 1;
        }
      }

      if (word.status !== 'new') {
        vitalitySum += decay.vitality;
        vitalityCount += 1;
      }
    }

    const avgVitality =
      vitalityCount > 0
        ? Math.round(vitalitySum / vitalityCount)
        : words.length > 0
          ? 100
          : 0;

    const totalKnown = known || 1;
    return {
      known,
      toLearn: countToLearn(words),
      needsRefresh,
      avgVitality,
      freshKnown,
      fadingKnown,
      decayedKnown,
      freshPct: known > 0 ? Math.round((freshKnown / totalKnown) * 100) : 0,
      fadingPct: known > 0 ? Math.round((fadingKnown / totalKnown) * 100) : 0,
      decayedPct: known > 0 ? Math.round((decayedKnown / totalKnown) * 100) : 0,
    };
  }, [words, settings.decayHalfLifeDays]);

  const name = settings.profileName ?? '';
  const story = buildInsightsStory({
    name,
    known: stats.known,
    toLearn: stats.toLearn,
    needsRefresh: stats.needsRefresh,
    weekly,
    streakDays: roadmap.daily.streakDays,
    remainingToday: roadmap.daily.remainingToday,
    hardestWord: leechWords[0]?.english,
  });

  const handleFreezeStreak = async () => {
    setFreezing(true);
    try {
      const ok = await activateStreakFreeze();
      if (ok) {
        onToast?.('Seri donduruldu — bugünkü serin korundu!');
      } else {
        onToast?.('Bugün için seri zaten korundu veya hakkın kalmadı.');
      }
    } finally {
      setFreezing(false);
    }
  };

  return (
    <div className="space-y-4">
      <ProfileCard story={story} onToast={onToast} />

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="paper-card rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-emerald">
            <span className="text-xs font-medium text-ink-muted">Öğrenilenler</span>
            <BookCheck className="h-4 w-4" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-ink">
            {stats.known}
          </p>
        </div>

        <div className="paper-card rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-terracotta">
            <span className="text-xs font-medium text-ink-muted">Öğrenilecekler</span>
            <BookOpen className="h-4 w-4" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-ink">
            {stats.toLearn}
          </p>
        </div>

        <div className="paper-card rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-amber">
            <span className="text-xs font-medium text-ink-muted">Solanlar</span>
            <Droplets className="h-4 w-4" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-ink">
            {stats.needsRefresh}
          </p>
        </div>

        <div className="paper-card rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">Ort. Canlılık</span>
            <Activity className="h-4 w-4 text-emerald" />
          </div>
          <p className="mt-1.5 font-serif text-3xl font-semibold text-ink">
            {words.length > 0 ? `%${stats.avgVitality}` : '—'}
          </p>
        </div>
      </div>

      {/* Weekly Summary + Streak Freeze */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="paper-card rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4.5 w-4.5 text-emerald" />
              <div>
                <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                  Bu Haftan Nasıl Geçti?
                </h2>
                <p className="text-xs text-ink-muted">Son 7 günde birlikte yaptıklarımız</p>
              </div>
            </div>
            {weekly.deltaPct !== null && (
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  weekly.deltaPct >= 0
                    ? 'border-emerald/40 bg-[var(--emerald-soft)] text-emerald'
                    : 'border-terracotta/40 bg-[var(--terracotta-soft)] text-terracotta'
                }`}
              >
                {weekly.deltaPct >= 0 ? `+${weekly.deltaPct}%` : `${weekly.deltaPct}%`} geçen haftaya göre
              </span>
            )}
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-bg/65 p-3 text-center">
              <span className="block font-serif text-2xl font-semibold text-ink">
                {weekly.reviewsCount}
              </span>
              <span className="text-[11px] text-ink-muted">Tekrar</span>
            </div>
            <div className="rounded-xl border border-border bg-bg/65 p-3 text-center">
              <span className="block font-serif text-2xl font-semibold text-emerald">
                %{weekly.accuracyPct}
              </span>
              <span className="text-[11px] text-ink-muted">Doğruluk</span>
            </div>
            <div className="rounded-xl border border-border bg-bg/65 p-3 text-center">
              <span className="block font-serif text-2xl font-semibold text-amber">
                {weekly.activeDays}/7
              </span>
              <span className="text-[11px] text-ink-muted">Aktif Gün</span>
            </div>
            <div className="rounded-xl border border-border bg-bg/65 p-3 text-center">
              <span className="block font-serif text-2xl font-semibold text-terracotta">
                {weekly.masteredThisWeek}
              </span>
              <span className="text-[11px] text-ink-muted">Öğrenilen</span>
            </div>
          </div>
        </section>

        <section className="paper-card rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4.5 w-4.5 text-amber" />
              <div>
                <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                  Seri Koruma
                </h2>
                <p className="text-xs text-ink-muted">
                  Bugün vaktin yoksa dert etme, serini senin için koruyayım
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-amber/40 bg-[var(--amber-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber">
              {freezeCredits} hak
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated/70 px-3 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <Flame className="h-4 w-4 text-terracotta" />
              Serin:{' '}
              <strong className="font-mono">{roadmap.daily.streakDays} gün</strong>
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              {freezeDates.length} gün korundu
            </span>
          </div>

          <button
            type="button"
            disabled={!freezeState.canFreeze || freezing}
            onClick={() => void handleFreezeStreak()}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber/45 bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-semibold text-amber transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Shield className="h-3.5 w-3.5" />
            {freezeState.alreadyFrozenToday
              ? 'Bugün İçin Seri Zaten Korundu ✓'
              : freezeCredits <= 0
                ? 'Seri Dondurma Hakkın Kalmadı'
                : 'Bugün İçin Seriyi Dondur'}
          </button>
        </section>
      </div>

      {/* Level Accuracy Breakdown + Weak Words ("Zayıf Halkalar") */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="paper-card rounded-2xl p-4 sm:p-5 lg:col-span-6">
          <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">
            Hangi Seviyede Nasılsın?
          </h2>
          <p className="text-xs text-ink-muted">
            A1&apos;den C2&apos;ye ne kadarını öğrendin, cevaplarının ne kadarı doğru
          </p>

          <div className="mt-3.5 space-y-2.5">
            {levelBreakdown.map((item) => (
              <div key={item.level} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <LevelBadge level={item.level} size="sm" />
                    <span className="font-mono text-[11px] text-ink-muted">
                      {item.known}/{item.total}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span className="text-ink">%{item.knownPct}</span>
                    {item.totalAttempts > 0 && (
                      <span className="text-emerald">doğruluk %{item.accuracyPct}</span>
                    )}
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className="h-full rounded-full bg-emerald transition-all duration-300"
                    style={{ width: `${item.knownPct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="paper-card rounded-2xl p-4 sm:p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4.5 w-4.5 text-terracotta" />
              <div>
                <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                  Seni Uğraştıranlar
                </h2>
                <p className="text-xs text-ink-muted">Biraz daha ilgi isteyen kelimelerin</p>
              </div>
            </div>
            {leechWords.length > 0 && onStartLeechReview && (
              <button
                type="button"
                onClick={onStartLeechReview}
                className="inline-flex items-center gap-1 rounded-full border border-terracotta/40 bg-[var(--terracotta-soft)] px-3 py-1.5 text-xs font-semibold text-terracotta transition-transform active:scale-[0.98]"
              >
                <span>Birlikte Çalışalım</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {leechWords.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-border bg-surface-elevated/60 px-3 py-4 text-center text-xs text-ink-muted">
              Harika gidiyorsun! Seni sürekli zorlayan bir kelime yok.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-border/70">
              {leechWords.map((word) => (
                <div
                  key={word.id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-serif text-sm font-semibold text-ink">
                        {word.english}
                      </span>
                      {word.level && <LevelBadge level={word.level} size="sm" />}
                    </div>
                    <p className="truncate text-xs text-ink-muted">{word.turkish}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px]">
                    <span className="rounded-full bg-[var(--terracotta-soft)] px-2 py-0.5 text-terracotta">
                      {word.wrongCount} yanlış
                    </span>
                    <span className="rounded-full bg-[var(--emerald-soft)] px-2 py-0.5 text-emerald">
                      {word.correctCount} doğru
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Achievements / Badges Grid */}
      <section className="paper-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4.5 w-4.5 text-amber" />
            <div>
              <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
                Rozetlerin
              </h2>
              <p className="text-xs text-ink-muted">
                {unlockedCount > 0
                  ? `${unlockedCount} rozet kazandın bile, sıradakiler seni bekliyor`
                  : 'İlk rozetin çok yakında, düzenli çalış yeter'}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
            {unlockedCount} / {achievements.length}
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {achievements.map((badge) => {
            const pct = Math.min(
              100,
              Math.round((badge.current / Math.max(1, badge.target)) * 100),
            );
            return (
              <div
                key={badge.id}
                className={`rounded-2xl border p-3 transition-colors ${
                  badge.unlocked
                    ? 'border-amber/45 bg-[var(--amber-soft)]/70'
                    : 'border-border bg-bg/60 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
                      badge.unlocked
                        ? 'border-amber/40 bg-surface'
                        : 'border-border bg-surface-elevated'
                    }`}
                  >
                    <AchievementIcon icon={badge.icon} unlocked={badge.unlocked} />
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-ink-muted">
                    {badge.current}/{badge.target}
                  </span>
                </div>
                <p className="mt-2 text-xs font-semibold text-ink">{badge.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                  {badge.description}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                  <div
                    className={`h-full rounded-full transition-all ${
                      badge.unlocked ? 'bg-amber' : 'bg-ink/30'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Decay distribution bar + CTA */}
      <section className="paper-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">
              Kelimelerin Ne Kadar Taze?
            </h2>
            <p className="text-xs text-ink-muted">
              Öğrendiklerin tekrar etmedikçe yavaş yavaş solar (yarı ömür: {settings.decayHalfLifeDays} gün)
            </p>
          </div>
          {stats.needsRefresh > 0 && (
            <button
              type="button"
              onClick={onStartDecayRefresh}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-semibold text-amber transition-transform active:scale-[0.98]"
            >
              <span>{stats.needsRefresh} Kelimeyi Tazele</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {stats.known > 0 ? (
          <>
            <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full border border-border bg-surface-elevated">
              {stats.freshKnown > 0 && (
                <div
                  className="h-full bg-emerald transition-all duration-300"
                  style={{ width: `${stats.freshPct}%` }}
                  title={`Canlı: ${stats.freshKnown}`}
                />
              )}
              {stats.fadingKnown > 0 && (
                <div
                  className="h-full bg-amber transition-all duration-300"
                  style={{ width: `${stats.fadingPct}%` }}
                  title={`Soluyor: ${stats.fadingKnown}`}
                />
              )}
              {stats.decayedKnown > 0 && (
                <div
                  className="h-full bg-terracotta transition-all duration-300"
                  style={{ width: `${stats.decayedPct}%` }}
                  title={`Silik: ${stats.decayedKnown}`}
                />
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald" />
                Canlı: <strong className="font-mono text-ink">{stats.freshKnown}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber" />
                Soluyor: <strong className="font-mono text-ink">{stats.fadingKnown}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-terracotta" />
                Silik: <strong className="font-mono text-ink">{stats.decayedKnown}</strong>
              </span>
            </div>
          </>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-surface-elevated/60 px-3 py-3 text-xs text-ink-muted">
            Bir kelimeyi öğrendiğinde ne kadar taze kaldığını burada göstereceğim.
          </p>
        )}
      </section>

      <ActivityHeatmap words={words} reviewLogs={reviewLogs} freezeDates={freezeDates} />
    </div>
  );
}
