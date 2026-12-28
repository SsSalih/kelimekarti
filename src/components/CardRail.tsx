import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useCardLayout } from '../lib/cardLayout';

const CardAdvanceContext = createContext<(card: HTMLElement | null) => void>(() => undefined);

/** Moves on from a card that was just marked. Call it before the change that marks the card. */
export function useCardAdvance() {
  return useContext(CardAdvanceContext);
}

interface CardRailProps {
  children: ReactNode;
  /** Grid columns for wider screens, where the cards are not in a rail. */
  gridClassName: string;
  /** All cards in the list, when more than the rendered ones exist. */
  total?: number;
  /** Asks for more cards shortly before the last rendered one. */
  onNearEnd?: () => void;
  /** Takes over what follows a marked card; returns false to go to the next one as usual. */
  onAdvance?: (wordId: string) => boolean;
}

/** Cards to swipe through or list on phones, as the user chose, and a normal grid from md up. */
export function CardRail({ children, gridClassName, total, onNearEnd, onAdvance }: CardRailProps) {
  const isList = useCardLayout() === 'list';
  const slides = Children.toArray(children);
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const askedAtCount = useRef(0);
  const railRef = useRef<HTMLDivElement | null>(null);
  const current = Math.min(index, count - 1);
  const fullCount = total ?? count;

  // The list can shrink back to a length it asked for more at before
  useEffect(() => {
    askedAtCount.current = 0;
  }, [count]);

  // Switching back to the rail starts at the first card
  useEffect(() => setIndex(0), [isList]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const rail = e.currentTarget;
    const [first, second] = rail.children as unknown as HTMLElement[];
    if (!first || !second) return;
    const step = second.offsetLeft - first.offsetLeft;
    // On wider screens this is a grid, which does not scroll sideways
    if (step <= 0 || rail.scrollWidth <= rail.clientWidth) return;
    const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 4;
    const next = atEnd ? count - 1 : Math.min(count - 1, Math.round(rail.scrollLeft / step));
    setIndex(next);
    if (onNearEnd && count < fullCount && next >= count - 3 && askedAtCount.current !== count) {
      askedAtCount.current = count;
      onNearEnd();
    }
  };

  const advance = useCallback(
    (card: HTMLElement | null) => {
      if (card?.dataset.wordId && onAdvance?.(card.dataset.wordId)) return;
      const rail = railRef.current;
      const slide = card?.closest<HTMLElement>('[data-slide]');
      const next = slide?.nextElementSibling as HTMLElement | null | undefined;
      if (!rail || !slide || !next) return;
      window.requestAnimationFrame(() => {
        // A list that drops marked cards already shows the next one in this place
        if (!slide.isConnected || !next.isConnected) return;
        const first = rail.firstElementChild as HTMLElement;
        const isSideways = getComputedStyle(rail).display === 'flex';
        if (!isSideways) return;
        const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        rail.scrollTo({
          left: next.offsetLeft - first.offsetLeft,
          behavior: calm ? 'auto' : 'smooth',
        });
      });
    },
    [onAdvance],
  );

  return (
    <CardAdvanceContext.Provider value={advance}>
    <div className="min-w-0 space-y-2">
      <div
        ref={railRef}
        onScroll={handleScroll}
        className={`md:grid ${gridClassName} ${
          isList
            ? 'grid grid-cols-1 gap-3.5'
            : '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:-mx-3.5 max-md:flex max-md:snap-x max-md:snap-mandatory max-md:gap-7 max-md:overflow-x-auto max-md:overscroll-x-contain max-md:px-3.5 max-md:pb-3 max-md:pt-1'
        }`}
      >
        {slides.map((slide, i) => (
          <div
            key={(slide as { key?: string }).key ?? i}
            data-slide
            className={isList ? 'min-w-0' : 'min-w-0 max-md:w-full max-md:shrink-0 max-md:snap-center max-md:snap-always'}
          >
            {slide}
          </div>
        ))}
      </div>
      {count > 1 && !isList && (
        <div className="flex items-center gap-3 md:hidden" aria-hidden="true">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink/10">
            <div
              className="h-full rounded-full bg-terracotta transition-[width] duration-200"
              style={{ width: `${((current + 1) / fullCount) * 100}%` }}
            />
          </div>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {current + 1} / {fullCount}
          </span>
        </div>
      )}
    </div>
    </CardAdvanceContext.Provider>
  );
}
