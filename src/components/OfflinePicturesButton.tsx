import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import type { VocabWord } from '../types/vocab';
import { countMissingImages, downloadImages } from '../lib/imageCache';
import { hasPhoto } from '../lib/wordVisuals';

/** Saves the pictures of a unit, so its cards also show them without a connection. */
export function OfflinePicturesButton({ words }: { words: readonly VocabWord[] }) {
  const urls = useMemo(
    () => [...new Set(words.map((word) => word.imageUrl).filter(hasPhoto))],
    [words],
  );
  const urlKey = urls.join('\n');
  const [missing, setMissing] = useState<number | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(0);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    setMissing(null);
    setProgress(null);
    setFailed(0);
    void countMissingImages(urls).then((count) => active && setMissing(count));
    return () => {
      active = false;
      stop.current?.abort();
    };
    // The list is rebuilt on every progress change; only other pictures matter
  }, [urlKey]);

  if (!missing && progress === null && failed === 0) {
    if (missing === null || urls.length === 0) return null;
    return (
      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald" aria-hidden="true" />
        Bu grubun resimleri çevrimdışı da açılır
      </p>
    );
  }

  const handleDownload = async () => {
    const abort = new AbortController();
    stop.current = abort;
    setProgress(0);
    setFailed(0);
    const failures = await downloadImages(urls, setProgress, abort.signal);
    if (abort.signal.aborted) return;
    setProgress(null);
    setFailed(failures);
    setMissing(failures);
  };

  return (
    <button
      type="button"
      disabled={progress !== null}
      onClick={() => void handleDownload()}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-ink-muted transition-colors hover:text-ink disabled:opacity-70"
    >
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
      <span aria-live="polite">
        {progress !== null
          ? `İndiriliyor ${progress}/${urls.length}`
          : failed > 0
            ? `${failed} resim inmedi, yeniden dene`
            : `Resimleri çevrimdışı için indir (${missing})`}
      </span>
    </button>
  );
}
