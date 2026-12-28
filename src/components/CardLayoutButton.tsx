import { GalleryHorizontal, List } from 'lucide-react';
import { setCardLayout, useCardLayout } from '../lib/cardLayout';

/** Switches phones between swiping the cards and listing them. */
export function CardLayoutButton() {
  const isList = useCardLayout() === 'list';
  const Icon = isList ? GalleryHorizontal : List;
  return (
    <button
      type="button"
      onClick={() => setCardLayout(isList ? 'rail' : 'list')}
      aria-label={isList ? 'Kartları yan yana göster' : 'Kartları alt alta listele'}
      className="ml-auto flex min-h-9 w-fit items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-xs font-semibold text-ink transition-transform active:scale-95 md:hidden"
    >
      <Icon className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
      {isList ? 'Yan yana' : 'Listele'}
    </button>
  );
}
