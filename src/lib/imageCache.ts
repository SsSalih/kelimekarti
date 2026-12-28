/**
 * Keeps the pictures of viewed cards on the device, so they also show without a connection.
 * Uses IndexedDB because the browser's own cache storage is unavailable on plain http pages.
 */
const DB_NAME = 'murekkep_images';
const STORE = 'images';
const MAX_IMAGES = 3000;
const MAX_BYTES = 1_500_000;

interface StoredImage {
  url: string;
  blob: Blob;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const pending = new Set<string>();

function openImages(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE, { keyPath: 'url' }).createIndex('savedAt', 'savedAt');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

const isRemote = (url: string) => /^https:\/\//i.test(url);

export async function readCachedImage(url: string): Promise<Blob | null> {
  const db = isRemote(url) ? await openImages() : null;
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE).objectStore(STORE).get(url);
      request.onsuccess = () => resolve((request.result as StoredImage | undefined)?.blob ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Saves a picture; the oldest ones make room when there are too many. True when it is on the device. */
export async function cacheImage(url: string, signal?: AbortSignal): Promise<boolean> {
  if (!isRemote(url)) return true;
  if (pending.has(url)) return false;
  pending.add(url);
  try {
    if (await readCachedImage(url)) return true;
    const db = await openImages();
    if (!db) return false;
    const response = await fetch(url, {
      signal,
      cache: 'force-cache',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const blob = response.ok ? await response.blob() : null;
    if (!blob?.type.startsWith('image/') || blob.size > MAX_BYTES) return false;

    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    const saved = store.put({ url, blob, savedAt: Date.now() } satisfies StoredImage);
    const count = store.count();
    count.onsuccess = () => {
      let extra = count.result - MAX_IMAGES;
      if (extra <= 0) return;
      const oldest = store.index('savedAt').openCursor();
      oldest.onsuccess = () => {
        if (!oldest.result || extra <= 0) return;
        oldest.result.delete();
        extra -= 1;
        oldest.result.continue();
      };
    };
    return await new Promise<boolean>((resolve) => {
      saved.transaction!.oncomplete = () => resolve(true);
      saved.transaction!.onabort = () => resolve(false);
    });
  } catch {
    // The picture stays available online; it is saved another time
    return false;
  } finally {
    pending.delete(url);
  }
}

export async function countMissingImages(urls: readonly string[]): Promise<number> {
  const found = await Promise.all(urls.map(async (url) => !isRemote(url) || Boolean(await readCachedImage(url))));
  return found.filter((isSaved) => !isSaved).length;
}

/** Saves the pictures a few at a time, so the picture site does not refuse them. Returns the failures. */
export async function downloadImages(
  urls: readonly string[],
  onProgress: (done: number) => void,
  signal: AbortSignal,
): Promise<number> {
  const queue = [...urls];
  let done = 0;
  let failures = 0;
  const work = async () => {
    for (let url = queue.shift(); url && !signal.aborted; url = queue.shift()) {
      if (!(await cacheImage(url, signal))) failures += 1;
      done += 1;
      if (!signal.aborted) onProgress(done);
    }
  };
  await Promise.all([work(), work(), work()]);
  return failures;
}
