import { Clock } from 'lucide-react';
import { formatDuration, getUsageSummary, type UsageByDay } from '../lib/usage';

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export function UsageCard({ usage }: { usage: UsageByDay }) {
  const summary = getUsageSummary(usage);
  const longest = Math.max(60, ...summary.days.map((day) => day.seconds));

  return (
    <section className="paper-card rounded-2xl p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Clock className="h-4.5 w-4.5 text-emerald" aria-hidden="true" />
        <div>
          <h2 className="font-serif text-lg font-semibold leading-tight text-ink">
            Uygulamada Geçirdiğin Süre
          </h2>
          <p className="text-xs text-ink-muted">Bu cihazda, ekran açık ve kullanımdayken sayılır</p>
        </div>
      </div>

      <div className="mt-3.5 grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-8">
        <div>
          <p className="text-xs font-medium text-ink-muted">Bugün</p>
          <p className="font-serif text-3xl font-semibold text-ink">
            {formatDuration(summary.todaySeconds)}
          </p>
          <dl className="mt-2 space-y-0.5 text-xs text-ink-muted">
            <div className="flex justify-between gap-4">
              <dt>Son 7 gün</dt>
              <dd className="font-semibold text-ink">{formatDuration(summary.weekSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Girdiğin gün ortalaması</dt>
              <dd className="font-semibold text-ink">{formatDuration(summary.averageSeconds)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Toplam</dt>
              <dd className="font-semibold text-ink">{formatDuration(summary.totalSeconds)}</dd>
            </div>
          </dl>
        </div>

        <ul className="grid grid-cols-7 gap-1.5" aria-label="Son 7 günün süreleri">
          {summary.days.map((day, index) => {
            const text = formatDuration(day.seconds);
            return (
              <li
                key={day.key}
                title={`${day.date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}: ${text}`}
                className="flex min-w-0 flex-col items-center text-[11px] text-ink-muted"
              >
                <span className="sr-only">{text}</span>
                <span aria-hidden="true" className="font-mono text-ink">
                  {day.seconds > 0 ? Math.max(1, Math.floor(day.seconds / 60)) : '–'}
                </span>
                <span
                  aria-hidden="true"
                  className="mt-1 flex h-20 w-full items-end justify-center border-b border-border"
                >
                  <span
                    className="w-full max-w-6 rounded-t bg-emerald"
                    style={{ height: day.seconds > 0 ? `${Math.max(4, (day.seconds / longest) * 100)}%` : 0 }}
                  />
                </span>
                <span className={`mt-1 ${index === 6 ? 'font-semibold text-ink' : ''}`}>
                  {index === 6 ? 'Bugün' : DAY_NAMES[day.date.getDay()]}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mt-2 text-[11px] text-ink-muted sm:text-right">Sütunların üstündeki sayılar dakikadır.</p>
    </section>
  );
}
