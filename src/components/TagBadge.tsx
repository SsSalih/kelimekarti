import { X } from 'lucide-react';
import type { DecayState, WordLevel, WordStatus, WordType } from '../types/vocab';
import { LEVEL_META, WORD_TYPE_META } from '../lib/levels';

export interface TagBadgeProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function TagBadge({
  label,
  active = false,
  onClick,
  onRemove,
  size = 'sm',
  className = '',
}: TagBadgeProps) {
  const sizeClass =
    size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  const toneClass = active
    ? 'bg-ink text-surface border-ink shadow-sm'
    : 'bg-surface-elevated text-ink-muted border-border hover:text-ink hover:border-ink/30';

  if (onRemove) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border font-sans font-medium transition-colors ${sizeClass} ${toneClass} ${className}`}
      >
        <span>{label}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`${label} etiketini kaldır`}
          className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </span>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        className={`inline-flex shrink-0 items-center rounded-full border font-sans font-medium transition-all active:scale-95 ${sizeClass} ${toneClass} ${className}`}
      >
        {label}
      </button>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-sans font-medium ${sizeClass} ${toneClass} ${className}`}
    >
      {label}
    </span>
  );
}

export interface StatusStampProps {
  status: WordStatus;
  decayState?: DecayState;
  size?: 'sm' | 'md';
  animate?: boolean;
  className?: string;
}

interface StampConfig {
  label: string;
  classes: string;
}

function getStampConfig(status: WordStatus, decayState?: DecayState): StampConfig {
  if (status === 'known' && decayState === 'decayed') {
    return {
      label: 'SİLİK',
      classes:
        'border-amber/60 bg-[var(--amber-soft)] text-amber opacity-85 border-dashed',
    };
  }

  if (status === 'known' && decayState === 'fading') {
    return {
      label: 'SOLUYOR',
      classes: 'border-amber/65 bg-[var(--amber-soft)] text-amber',
    };
  }

  switch (status) {
    case 'known':
      return {
        label: 'ÖĞRENİLDİ',
        classes: 'border-emerald/70 bg-[var(--emerald-soft)] text-emerald',
      };
    case 'learning':
      return {
        label: 'ÖĞRENİLECEK',
        classes:
          'border-terracotta/70 bg-[var(--terracotta-soft)] text-terracotta',
      };
    case 'new':
    default:
      return {
        label: 'YENİ',
        classes: 'border-border bg-surface-elevated text-ink-muted',
      };
  }
}

export function StatusStamp({
  status,
  decayState,
  size = 'sm',
  animate = false,
  className = '',
}: StatusStampProps) {
  const { label, classes } = getStampConfig(status, decayState);
  const sizeClass =
    size === 'sm'
      ? 'px-1.5 py-0.5 text-[9.5px] tracking-[0.13em]'
      : 'px-2.5 py-1 text-[10.5px] tracking-[0.15em]';

  return (
    <span
      className={`inline-flex shrink-0 select-none items-center rounded-[4px] border-[1.5px] font-mono font-semibold uppercase leading-none ${sizeClass} ${classes} ${animate ? 'animate-stamp-pop' : ''} ${className}`}
    >
      {label}
    </span>
  );
}

export interface VitalityBarProps {
  vitality: number;
  state?: DecayState;
  showLabel?: boolean;
  className?: string;
}

export function VitalityBar({
  vitality,
  state,
  showLabel = true,
  className = '',
}: VitalityBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(vitality)));
  const resolvedState: DecayState =
    state ?? (clamped >= 70 ? 'fresh' : clamped >= 45 ? 'fading' : 'decayed');

  const fillClass =
    resolvedState === 'fresh'
      ? 'bg-emerald'
      : resolvedState === 'fading'
        ? 'bg-amber'
        : 'bg-terracotta';

  const textClass =
    resolvedState === 'fresh'
      ? 'text-emerald'
      : resolvedState === 'fading'
        ? 'text-amber'
        : 'text-terracotta';

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-elevated"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Hafıza canlılığı yüzde ${clamped}`}
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${fillClass}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel && (
        <span className={`font-mono text-[10px] font-medium tabular-nums ${textClass}`}>
          %{clamped}
        </span>
      )}
    </div>
  );
}

export interface LevelBadgeProps {
  level: WordLevel;
  showTitle?: boolean;
  size?: 'sm' | 'md';
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export function LevelBadge({
  level,
  showTitle = false,
  size = 'sm',
  active = false,
  onClick,
  className = '',
}: LevelBadgeProps) {
  const meta = LEVEL_META[level];
  const sizeClass =
    size === 'sm'
      ? 'gap-1 px-1.5 py-0.5 text-[9.5px] tracking-[0.1em]'
      : 'gap-1.5 px-2.5 py-1 text-[11px] tracking-[0.08em]';
  const dotSizeClass = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2';

  const toneClass = active
    ? 'border-ink bg-ink text-surface shadow-sm'
    : `${meta.badgeClass} ${onClick ? 'hover:border-ink/35' : ''}`;

  const content = (
    <>
      <span
        aria-hidden="true"
        className={`shrink-0 rounded-full ${dotSizeClass} ${
          active
            ? meta.dotClass === 'bg-ink'
              ? 'bg-surface'
              : `${meta.dotClass} ring-1 ring-surface/60`
            : meta.dotClass
        }`}
      />
      <span className="font-semibold leading-none">{meta.level}</span>
      {showTitle && (
        <span
          className={`font-sans font-medium tracking-normal leading-none ${
            active ? 'text-surface/85' : 'opacity-85'
          }`}
        >
          · {meta.title}
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-pressed={active}
        className={`inline-flex shrink-0 select-none items-center rounded-full border font-mono uppercase transition-all active:scale-95 ${sizeClass} ${toneClass} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 select-none items-center rounded-full border font-mono uppercase ${sizeClass} ${toneClass} ${className}`}
    >
      {content}
    </span>
  );
}

export interface WordTypeBadgeProps {
  wordType: WordType;
  size?: 'sm' | 'md';
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export function WordTypeBadge({
  wordType,
  size = 'sm',
  active = false,
  onClick,
  className = '',
}: WordTypeBadgeProps) {
  const meta = WORD_TYPE_META[wordType];
  const sizeClass =
    size === 'sm'
      ? 'gap-1 px-1.5 py-0.5 text-[9.5px] tracking-[0.06em]'
      : 'gap-1.5 px-2.5 py-1 text-[11px] tracking-[0.04em]';
  const dotSizeClass = size === 'sm' ? 'h-1.5 w-1.5' : 'h-2 w-2';

  const toneClass = active
    ? 'border-ink bg-ink text-surface shadow-sm'
    : `${meta.badgeClass} ${onClick ? 'hover:border-ink/35' : ''}`;

  const content = (
    <>
      <span
        aria-hidden="true"
        className={`shrink-0 rounded-full ${dotSizeClass} ${
          active ? `${meta.dotClass} ring-1 ring-surface/60` : meta.dotClass
        }`}
      />
      <span className="font-semibold leading-none">{meta.label}</span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        aria-pressed={active}
        className={`inline-flex shrink-0 select-none items-center rounded-full border font-sans transition-all active:scale-95 ${sizeClass} ${toneClass} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 select-none items-center rounded-full border font-sans ${sizeClass} ${toneClass} ${className}`}
    >
      {content}
    </span>
  );
}
