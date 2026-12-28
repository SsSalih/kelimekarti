import type { VocabWord, WordType } from '../types/vocab';
import { loadServerConfig, normalizeServerUrl } from './serverSync';

export interface WordImageCandidate {
  url: string;
  title: string;
  source: string;
  width?: number;
  height?: number;
}

export interface SearchWordImagesParams {
  word: string;
  query?: string;
  wordType?: WordType;
  tags?: string[];
  visualMotif?: string;
  limit?: number;
}

const SOURCE_LABELS: Record<string, string> = {
  wikipedia: 'Wikipedia',
  wikimedia: 'Wikimedia',
  openverse: 'Openverse',
  pixabay: 'Pixabay',
  pexels: 'Pexels',
};

const BROWSER_JUNK_DESC_REGEX =
  /\b(disambiguation|politician|prime minister|president|surname|given name|municipality|village in|town in|film|album|song|band|actor|actress|footballer|video game|tv series|born\s+\d{4})\b/i;

export function formatImageSourceLabel(source: string): string {
  return SOURCE_LABELS[source.toLowerCase()] ?? source;
}

export function buildAutoWordImageUrl(
  word: Pick<VocabWord, 'english' | 'wordType' | 'tags' | 'visualMotif'>,
): string | null {
  const cleaned = word.english.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  if (cleaned.split(' ').length > 6) return null;

  const cfg = loadServerConfig();
  const base = normalizeServerUrl(cfg.serverUrl);
  if (!cfg.enabled || !base) return null;

  const params = new URLSearchParams();
  params.set('v', '2');
  params.set('word', cleaned);
  if (word.wordType) {
    params.set('type', word.wordType);
  }
  if (Array.isArray(word.tags) && word.tags.length > 0) {
    params.set('tags', word.tags.slice(0, 3).join(','));
  }
  if (word.visualMotif) {
    params.set('motif', word.visualMotif);
  }

  return `${base}/api/word-image?${params.toString()}`;
}

/** The headers a picture from the own server needs, or null when an <img> can load it directly. */
function getImageAuthHeaders(url: string): Record<string, string> | null {
  const cfg = loadServerConfig();
  const base = normalizeServerUrl(cfg.serverUrl);
  const key = cfg.apiKey?.trim();
  return key && base && url.startsWith(`${base}/api/`) ? { 'X-Api-Key': key } : null;
}

export function needsImageAuth(url: string): boolean {
  return getImageAuthHeaders(url) !== null;
}

/** Loads a protected picture with the key in a header, so the key never becomes part of a URL. */
export async function fetchProtectedImage(url: string, signal?: AbortSignal): Promise<Blob | null> {
  const headers = getImageAuthHeaders(url);
  if (!headers) return null;
  try {
    const res = await fetch(url, { headers, signal });
    const blob = res.ok ? await res.blob() : null;
    return blob?.type.startsWith('image/') ? blob : null;
  } catch {
    return null;
  }
}

async function searchWikipediaDirect(
  query: string,
  limit: number,
): Promise<WordImageCandidate[]> {
  const wpUrl =
    `https://en.wikipedia.org/w/api.php?action=query&origin=*&generator=search` +
    `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${Math.max(6, limit + 4)}` +
    `&prop=pageimages|description|pageprops&pithumbsize=500&piprop=thumbnail` +
    `&ppprop=disambiguation&format=json`;

  const res = await fetch(wpUrl);
  if (!res.ok) return [];

  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          description?: string;
          pageprops?: Record<string, unknown>;
          thumbnail?: { source?: string; width?: number; height?: number };
        }
      >;
    };
  };

  const pages = data.query?.pages ? Object.values(data.query.pages) : [];
  const results: WordImageCandidate[] = [];

  for (const page of pages) {
    const thumb = page.thumbnail;
    if (!thumb?.source) continue;
    const lowerUrl = thumb.source.toLowerCase();
    if (/\.(svg|tif|tiff|gif|pdf)(\?|#|$)/.test(lowerUrl)) continue;
    if (page.pageprops && 'disambiguation' in page.pageprops) continue;

    const desc = String(page.description ?? '');
    if (desc && BROWSER_JUNK_DESC_REGEX.test(desc)) continue;

    const width = Number(thumb.width) || 0;
    const height = Number(thumb.height) || 0;
    if (width > 0 && height > 0 && (width < 200 || height < 120)) continue;

    results.push({
      url: thumb.source,
      title: String(page.title ?? query),
      source: 'wikipedia',
      width,
      height,
    });
    if (results.length >= limit) break;
  }

  return results;
}

export async function searchWordImages(
  params: SearchWordImagesParams,
): Promise<{ results: WordImageCandidate[]; via: 'server' | 'wikipedia' }> {
  const word = params.word.trim().replace(/\s+/g, ' ');
  const query = (params.query ?? params.word).trim().replace(/\s+/g, ' ');
  const limit = Math.max(1, Math.min(8, params.limit ?? 6));

  if (!query) {
    return { results: [], via: 'server' };
  }

  const cfg = loadServerConfig();
  const base = normalizeServerUrl(cfg.serverUrl);

  if (cfg.enabled && base) {
    try {
      const qs = new URLSearchParams();
      if (word) qs.set('word', word);
      if (query) qs.set('q', query);
      if (params.wordType) qs.set('type', params.wordType);
      if (Array.isArray(params.tags) && params.tags.length > 0) {
        qs.set('tags', params.tags.slice(0, 3).join(','));
      }
      if (params.visualMotif) qs.set('motif', params.visualMotif);
      qs.set('limit', String(limit));

      const headers: Record<string, string> = {};
      if (cfg.apiKey?.trim()) {
        headers['X-Api-Key'] = cfg.apiKey.trim();
      }

      const res = await fetch(`${base}/api/word-image-search?${qs.toString()}`, {
        headers,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          results?: WordImageCandidate[];
        };
        if (Array.isArray(data.results)) {
          return { results: data.results, via: 'server' };
        }
      }
    } catch {
      // Fall through to CORS Wikipedia search
    }
  }

  const wikiResults = await searchWikipediaDirect(query, limit);
  return { results: wikiResults, via: 'wikipedia' };
}
