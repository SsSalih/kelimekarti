/**
 * Keeps the pictures of viewed cards on the device, so they also show without a connection.
 * Uses IndexedDB because the browser's own cache storage is unavailable on plain http pages.
 */
const DB_NAME = 'murekkep_images';
const STORE = 'images';
const MAX_IMAGES = 800;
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

/** Saves a picture that was just shown; the oldest ones make room when there are too many. */
export async function cacheImage(url: string): Promise<void> {
  if (!isRemote(url) || pending.has(url)) return;
  pending.add(url);
  try {
    if (await readCachedImage(url)) return;
    const db = await openImages();
    if (!db) return;
    const response = await fetch(url, {
      cache: 'force-cache',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const blob = response.ok ? await response.blob() : null;
    if (!blob?.type.startsWith('image/') || blob.size > MAX_BYTES) return;

    const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
    store.put({ url, blob, savedAt: Date.now() } satisfies StoredImage);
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
  } catch {
    // The picture stays available online; it is saved another time
  } finally {
    pending.delete(url);
  }
}
