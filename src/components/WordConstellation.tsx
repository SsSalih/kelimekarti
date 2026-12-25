import { useMemo, useState } from 'react';
import { Volume2, X, Sparkles } from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { calculateDecay, getVitalityStyle } from '../lib/decay';
import { speakEnglish } from '../lib/tts';

interface WordConstellationProps {
  words: VocabWord[];
  decayHalfLifeDays: number;
  onSelectWord?: (word: VocabWord) => void;
}

interface PositionedNode {
  word: VocabWord;
  x: number;
  y: number;
  radius: number;
  color: string;
  cluster: string;
  vitality: number;
  statusLabel: string;
  degree: number;
}

interface ConstellationEdge {
  from: PositionedNode;
  to: PositionedNode;
  kind: 'tag' | 'prefix';
}

const VIEW_W = 360;
const VIEW_H = 264;
const CENTER_X = VIEW_W / 2;
const CENTER_Y = VIEW_H / 2;

function getNodeColor(word: VocabWord, decayState: 'fresh' | 'fading' | 'decayed'): string {
  if (word.status === 'known') {
    return decayState === 'fresh' ? 'var(--emerald)' : 'var(--amber)';
  }
  if (word.status === 'learning') {
    return 'var(--terracotta)';
  }
  return 'var(--ink-muted)';
}

function getStatusLabel(word: VocabWord, vitalityLabel: string): string {
  if (word.status === 'known') return `Bilinen · ${vitalityLabel}`;
  if (word.status === 'learning') return 'Öğrenilecek';
  return 'Yeni';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function WordConstellation({
  words,
  decayHalfLifeDays,
  onSelectWord,
}: WordConstellationProps) {
  const [activeTag, setActiveTag] = useState<string>('Tümü');
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of words) {
      for (const tag of w.tags) {
        const clean = tag.trim();
        if (!clean) continue;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr-TR'))
      .map(([tag]) => tag);
  }, [words]);

  const filteredWords = useMemo(() => {
    if (activeTag === 'Tümü') return words;
    return words.filter((w) => w.tags.includes(activeTag));
  }, [words, activeTag]);

  const { nodes, edges } = useMemo(() => {
    if (filteredWords.length === 0) {
      return { nodes: [] as PositionedNode[], edges: [] as ConstellationEdge[] };
    }

    // Group words deterministically by primary tag
    const sortedWords = [...filteredWords].sort((a, b) =>
      a.english.localeCompare(b.english, 'en-US')
    );
    const groups = new Map<string, VocabWord[]>();
    for (const w of sortedWords) {
      const primary = w.tags[0]?.trim() || 'Genel';
      const list = groups.get(primary) ?? [];
      list.push(w);
      groups.set(primary, list);
    }

    const clusterEntries = Array.from(groups.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], 'tr-TR')
    );
    const clusterCount = clusterEntries.length;

    const rawNodes: PositionedNode[] = [];

    clusterEntries.forEach(([clusterName, clusterWords], cIdx) => {
      const angle = (cIdx / Math.max(1, clusterCount)) * Math.PI * 2 - Math.PI / 2;
      const clusterRadiusX = clusterCount === 1 ? 0 : 94;
      const clusterRadiusY = clusterCount === 1 ? 0 : 66;
      const cx = CENTER_X + Math.cos(angle) * clusterRadiusX;
      const cy = CENTER_Y + Math.sin(angle) * clusterRadiusY;

      const count = clusterWords.length;
      clusterWords.forEach((word, wIdx) => {
        const decay = calculateDecay(word, decayHalfLifeDays);
        const vitalityStyle = getVitalityStyle(decay);

        let x = cx;
        let y = cy;
        if (count > 1) {
          const ringSpread = clusterCount === 1 ? Math.min(92, 26 + count * 4.2) : Math.min(48, 22 + count * 4.5);
          const localAngle = (wIdx / count) * Math.PI * 2 + cIdx * 0.7;
          const radialFactor = count > 6 ? 0.55 + (wIdx % 2) * 0.45 : 1;
          x = cx + Math.cos(localAngle) * ringSpread * radialFactor;
          y = cy + Math.sin(localAngle) * (ringSpread * (clusterCount === 1 ? 0.72 : 0.85)) * radialFactor;
        }

        rawNodes.push({
          word,
          x: clamp(x, 28, VIEW_W - 28),
          y: clamp(y, 24, VIEW_H - 28),
          radius: 6,
          color: getNodeColor(word, decay.state),
          cluster: clusterName,
          vitality: decay.vitality,
          statusLabel: getStatusLabel(word, vitalityStyle.label),
          degree: 0,
        });
      });
    });

    // Connect words that share any tag or a 2-letter English prefix
    const computedEdges: ConstellationEdge[] = [];
    for (let i = 0; i < rawNodes.length; i++) {
      const a = rawNodes[i];
      const prefixA = a.word.english.trim().toLowerCase().slice(0, 2);
      const tagsA = new Set(a.word.tags.map((t) => t.trim().toLowerCase()));

      for (let j = i + 1; j < rawNodes.length; j++) {
        const b = rawNodes[j];
        const prefixB = b.word.english.trim().toLowerCase().slice(0, 2);
        const sharesPrefix = prefixA.length === 2 && prefixA === prefixB;
        let sharesTag = false;
        for (const tag of b.word.tags) {
          if (tagsA.has(tag.trim().toLowerCase())) {
            sharesTag = true;
            break;
          }
        }

        if (sharesTag || sharesPrefix) {
          computedEdges.push({
            from: a,
            to: b,
            kind: sharesTag ? 'tag' : 'prefix',
          });
          a.degree += 1;
          b.degree += 1;
        }
      }
    }

    // Scale node radii softly by connectivity
    for (const node of rawNodes) {
      node.radius = clamp(5.5 + Math.min(node.degree, 5) * 0.7, 5.5, 9);
    }

    return { nodes: rawNodes, edges: computedEdges };
  }, [filteredWords, decayHalfLifeDays]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.word.id === selectedWordId) ?? null,
    [nodes, selectedWordId]
  );

  const handleSelect = (node: PositionedNode) => {
    setSelectedWordId((prev) => (prev === node.word.id ? null : node.word.id));
    onSelectWord?.(node.word);
  };

  const showAllLabels = nodes.length <= 16;

  return (
    <section className="paper-card rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg font-semibold tracking-tight text-ink">
            Kelime Takımyıldızı
          </h2>
          <p className="text-xs text-ink-muted">
            Ortak etiket veya önek paylaşan kelimeler ince mürekkep çizgileriyle bağlanır
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[11px] text-ink-muted">
          {filteredWords.length}
        </span>
      </div>

      {words.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-elevated/60 px-4 py-10 text-center">
          <Sparkles className="mb-2 h-6 w-6 text-ink-muted" />
          <p className="font-serif text-base text-ink">Henüz yıldız yok</p>
          <p className="mt-1 max-w-[240px] text-xs text-ink-muted">
            Kelime eklediğinde aralarındaki bağlar burada takımyıldızı olarak belirecek.
          </p>
        </div>
      ) : (
        <>
          {/* Tag filter pills */}
          {allTags.length > 0 && (
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {['Tümü', ...allTags].map((tag) => {
                const isActive = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setActiveTag(tag);
                      setSelectedWordId(null);
                    }}
                    className={[
                      'shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                      isActive
                        ? 'border-ink bg-ink text-surface'
                        : 'border-border bg-surface-elevated text-ink-muted hover:text-ink',
                    ].join(' ')}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          {/* SVG Graph */}
          <div className="overflow-hidden rounded-xl border border-border bg-[var(--surface-elevated)]/65">
            <svg
              viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
              className="block h-auto w-full touch-manipulation"
              role="img"
              aria-label="Kelime ağı grafiği"
            >
              {/* Delicate background rings */}
              <ellipse
                cx={CENTER_X}
                cy={CENTER_Y}
                rx="132"
                ry="94"
                fill="none"
                stroke="var(--border)"
                strokeWidth="0.75"
                strokeDasharray="3 5"
                opacity="0.7"
              />
              <ellipse
                cx={CENTER_X}
                cy={CENTER_Y}
                rx="68"
                ry="48"
                fill="none"
                stroke="var(--border)"
                strokeWidth="0.75"
                strokeDasharray="2 4"
                opacity="0.6"
              />

              {/* Edges */}
              <g>
                {edges.slice(0, 140).map((edge, idx) => {
                  const isHighlighted =
                    selectedWordId !== null &&
                    (edge.from.word.id === selectedWordId || edge.to.word.id === selectedWordId);
                  return (
                    <line
                      key={`${edge.from.word.id}-${edge.to.word.id}-${idx}`}
                      x1={edge.from.x}
                      y1={edge.from.y}
                      x2={edge.to.x}
                      y2={edge.to.y}
                      stroke={isHighlighted ? 'var(--ink)' : edge.kind === 'prefix' ? 'var(--amber)' : 'var(--ink-muted)'}
                      strokeWidth={isHighlighted ? 1.4 : edge.kind === 'prefix' ? 0.9 : 0.65}
                      strokeDasharray={edge.kind === 'prefix' ? '3 3' : undefined}
                      opacity={isHighlighted ? 0.65 : selectedWordId ? 0.12 : edge.kind === 'prefix' ? 0.35 : 0.22}
                    />
                  );
                })}
              </g>

              {/* Nodes */}
              <g>
                {nodes.map((node) => {
                  const isSelected = node.word.id === selectedWordId;
                  const dimmed = selectedWordId !== null && !isSelected;
                  const showLabel = isSelected || showAllLabels;
                  return (
                    <g
                      key={node.word.id}
                      className="cursor-pointer"
                      onClick={() => handleSelect(node)}
                    >
                      {isSelected && (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={node.radius + 5}
                          fill="none"
                          stroke={node.color}
                          strokeWidth="1.5"
                          opacity="0.55"
                        />
                      )}
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius + 6}
                        fill="transparent"
                      />
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={node.radius}
                        fill={node.color}
                        stroke="var(--surface)"
                        strokeWidth="1.5"
                        opacity={dimmed ? 0.42 : 0.96}
                      />
                      {showLabel && (
                        <text
                          x={node.x}
                          y={node.y - node.radius - 4}
                          textAnchor="middle"
                          fontSize={isSelected ? '10.5' : '8.5'}
                          fontWeight={isSelected ? '700' : '500'}
                          fill="var(--ink)"
                          opacity={dimmed ? 0.45 : 0.92}
                          className="pointer-events-none select-none font-serif"
                        >
                          {node.word.english}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>

          {/* Legend */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald" />
                Bilinen
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber" />
                Solan
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-terracotta" />
                Öğrenilecek
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-ink-muted" />
                Yeni
              </span>
            </div>
            <span className="text-[10px]">Detay için düğüme dokun</span>
          </div>

          {/* Selected node detail card */}
          {selectedNode && (
            <div className="mt-3 rounded-xl border border-border bg-surface p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-serif text-xl font-semibold text-ink">
                      {selectedNode.word.english}
                    </h3>
                    <button
                      type="button"
                      onClick={() => speakEnglish(selectedNode.word.english)}
                      aria-label={`${selectedNode.word.english} seslendir`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated text-ink transition-colors hover:border-ink/40"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {selectedNode.word.phonetic && (
                    <p className="font-mono text-xs text-ink-muted">
                      {selectedNode.word.phonetic}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWordId(null)}
                  aria-label="Detayı kapat"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-elevated hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-1.5 font-serif text-base text-ink">
                {selectedNode.word.turkish}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span
                  className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 font-mono text-[10px] font-medium text-ink"
                  style={{ borderColor: selectedNode.color }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: selectedNode.color }}
                  />
                  {selectedNode.statusLabel} · %{selectedNode.vitality}
                </span>
                {selectedNode.word.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[10px] text-ink-muted"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
