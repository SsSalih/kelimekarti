import { useMemo, useState } from 'react';
import { Flame, Calendar, Award } from 'lucide-react';
import type { ReviewLog } from '../types/vocab';

interface ActivityHeatmapProps {
  reviewLogs: ReviewLog[];
}

interface DayCell {
  key: string;
  date: Date;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
}

const TURKISH_MONTHS = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLevel(count: number, maxCount: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (maxCount <= 4) {
    return Math.min(4, count) as 1 | 2 | 3 | 4;
  }
  const ratio = count / maxCount;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[var(--surface-elevated)] border-[var(--border)]',
  1: 'bg-emerald/20 border-emerald/25',
  2: 'bg-emerald/45 border-emerald/40',
  3: 'bg-emerald/75 border-emerald/70',
  4: 'bg-emerald border-emerald',
};

export function ActivityHeatmap({ reviewLogs }: ActivityHeatmapProps) {
  const [selectedCell, setSelectedCell] = useState<DayCell | null>(null);

  const { weeks, monthLabels, currentStreak, longestStreak, totalReviews, activeDays } =
    useMemo(() => {
      const counts = new Map<string, number>();
      for (const log of reviewLogs) {
        const parsed = new Date(log.reviewedAt);
        if (Number.isNaN(parsed.getTime())) continue;
        const key = toLocalDateKey(parsed);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Build 12 weeks (84 days) ending today, aligned to Monday-first rows where possible
      const totalDays = 84;
      const start = new Date(today);
      start.setDate(today.getDate() - (totalDays - 1));

      let maxCount = 0;
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const c = counts.get(toLocalDateKey(d)) ?? 0;
        if (c > maxCount) maxCount = c;
      }

      const cells: DayCell[] = [];
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const key = toLocalDateKey(d);
        const count = counts.get(key) ?? 0;
        const label = `${d.getDate()} ${TURKISH_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        cells.push({
          key,
          date: d,
          count,
          level: getLevel(count, maxCount),
          label,
        });
      }

      const groupedWeeks: DayCell[][] = [];
      for (let w = 0; w < 12; w++) {
        groupedWeeks.push(cells.slice(w * 7, w * 7 + 7));
      }

      const labels: Array<{ col: number; name: string }> = [];
      let lastMonth = -1;
      for (let w = 0; w < groupedWeeks.length; w++) {
        const firstDay = groupedWeeks[w][0];
        if (firstDay) {
          const m = firstDay.date.getMonth();
          if (m !== lastMonth) {
            labels.push({ col: w, name: TURKISH_MONTHS[m] });
            lastMonth = m;
          }
        }
      }

      // Compute current streak ending today (or yesterday if today has 0)
      let current = 0;
      const cursor = new Date(today);
      const todayCount = counts.get(toLocalDateKey(cursor)) ?? 0;
      if (todayCount === 0) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while ((counts.get(toLocalDateKey(cursor)) ?? 0) > 0) {
        current += 1;
        cursor.setDate(cursor.getDate() - 1);
      }

      // Compute longest streak across all recorded dates
      const sortedKeys = Array.from(counts.keys()).sort();
      let longest = 0;
      let run = 0;
      let prevDate: Date | null = null;
      for (const key of sortedKeys) {
        const [y, m, d] = key.split('-').map(Number);
        const dt = new Date(y, m - 1, d);
        if (prevDate) {
          const diffDays = Math.round((dt.getTime() - prevDate.getTime()) / 86400000);
          run = diffDays === 1 ? run + 1 : 1;
        } else {
          run = 1;
        }
        if (run > longest) longest = run;
        prevDate = dt;
      }

      return {
        weeks: groupedWeeks,
        monthLabels: labels,
        currentStreak: current,
        longestStreak: longest,
        totalReviews: reviewLogs.length,
        activeDays: counts.size,
      };
    }, [reviewLogs]);

  return (
    <section className="paper-card rounded-2xl p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">
            Çalışma İzi
          </h2>
          <p className="text-xs text-ink-muted">Son 12 haftalık mürekkep yoğunluğu</p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink">
          <Flame className="h-3.5 w-3.5 text-terracotta" />
          <span className="font-mono">{currentStreak}</span>
          <span className="text-ink-muted">gün seri</span>
        </div>
      </div>

      {/* Month hints */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[290px]">
          <div className="mb-1.5 grid grid-cols-12 gap-1 text-[10px] font-medium text-ink-muted">
            {weeks.map((_, colIdx) => {
              const found = monthLabels.find((m) => m.col === colIdx);
              return (
                <div key={colIdx} className="truncate">
                  {found ? found.name : ''}
                </div>
              );
            })}
          </div>

          {/* 12 x 7 grid */}
          <div className="grid grid-cols-12 gap-1" role="grid" aria-label="12 haftalık tekrar aktivitesi">
            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1">
                {week.map((cell) => {
                  const isSelected = selectedCell?.key === cell.key;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => setSelectedCell(isSelected ? null : cell)}
                      onMouseEnter={() => setSelectedCell(cell)}
                      title={`${cell.label}: ${cell.count} tekrar`}
                      aria-label={`${cell.label}: ${cell.count} tekrar`}
                      className={[
                        'aspect-square w-full rounded-[4px] border transition-transform duration-150 focus:outline-none',
                        LEVEL_STYLES[cell.level],
                        isSelected ? 'scale-110 ring-2 ring-ink/50' : 'hover:scale-105',
                      ].join(' ')}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Legend & selected day note */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span className="min-h-[1rem] font-medium text-ink">
          {selectedCell
            ? `${selectedCell.label} · ${selectedCell.count} tekrar`
            : `${activeDays} aktif gün kaydedildi`}
        </span>
        <div className="flex items-center gap-1">
          <span>Az</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`inline-block h-2.5 w-2.5 rounded-[2px] border ${LEVEL_STYLES[lvl]}`}
            />
          ))}
          <span>Çok</span>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 shrink-0 text-terracotta" />
          <div>
            <p className="font-mono text-sm font-semibold text-ink">{currentStreak}</p>
            <p className="text-[10px] text-ink-muted">Mevcut Seri</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 shrink-0 text-amber" />
          <div>
            <p className="font-mono text-sm font-semibold text-ink">{longestStreak}</p>
            <p className="text-[10px] text-ink-muted">En Uzun Seri</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-emerald" />
          <div>
            <p className="font-mono text-sm font-semibold text-ink">{totalReviews}</p>
            <p className="text-[10px] text-ink-muted">Toplam Tekrar</p>
          </div>
        </div>
      </div>
    </section>
  );
}
