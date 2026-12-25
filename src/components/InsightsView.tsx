import { useMemo } from 'react';
import { BookCheck, BookOpen, Droplets, Activity, ArrowRight } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { calculateDecay, isNeedsRefresh } from '../lib/decay';
import { ActivityHeatmap } from './ActivityHeatmap';
import { WordConstellation } from './WordConstellation';

interface InsightsViewProps {
  onStartDecayRefresh: () => void;
}

export function InsightsView({ onStartDecayRefresh }: InsightsViewProps) {
  const { words, reviewLogs, settings } = useVocab();

  const stats = useMemo(() => {
    let known = 0;
    let learning = 0;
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
      } else if (word.status === 'learning') {
        learning += 1;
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
      learning,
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

  return (
    <div className="space-y-4">
      <header className="pt-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
          Hafıza Panosu
        </p>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
          Mürekkep &amp; İzler
        </h1>
      </header>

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
            {stats.learning}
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

      {/* Decay distribution bar + CTA */}
      <section className="paper-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">
              Bozunum Dağılımı
            </h2>
            <p className="text-xs text-ink-muted">
              Yarı ömür: {settings.decayHalfLifeDays} gün · Öğrenilen kelimelerin mürekkep canlılığı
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
            Öğrenilenlere eklenen kelimelerin zamanla nasıl solduğunu burada takip edebilirsin.
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="lg:col-span-5">
          <ActivityHeatmap reviewLogs={reviewLogs} />
        </div>
        <div className="lg:col-span-7">
          <WordConstellation words={words} decayHalfLifeDays={settings.decayHalfLifeDays} />
        </div>
      </div>
    </div>
  );
}
