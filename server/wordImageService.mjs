import fs from 'node:fs';
import path from 'node:path';

const USER_AGENT = 'MurekkepApp/1.1 (https://github.com/SsSalih/kelimekarti)';

const MAX_URL_CACHE_ENTRIES = 5000;
const URL_CACHE_SAVE_DEBOUNCE_MS = 1200;
const MAX_MEM_IMAGES = 64;
const MAX_MEM_BYTES = 8 * 1024 * 1024;
const MAX_SINGLE_IMAGE_BYTES = 450 * 1024;
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000;
const OPENVERSE_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_CONCURRENT_LOOKUPS = 3;
const MIN_ACCEPT_SCORE = 30;

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'in',
  'on',
  'to',
  'for',
  'with',
  'by',
  'at',
  'from',
  'as',
  'or',
  'and',
  'be',
  'is',
  'are',
  'sb',
  'sth',
  'somebody',
  'someone',
  'something',
  'one',
  'ones',
  'your',
  'my',
  'his',
  'her',
  'their',
]);

const TAG_CONTEXT_MAP = new Map([
  ['hayvanlar', 'animal'],
  ['animal', 'animal'],
  ['yeme-içme', 'food'],
  ['yeme içme', 'food'],
  ['yemek', 'food'],
  ['food', 'food'],
  ['giyim', 'clothing'],
  ['kıyafet', 'clothing'],
  ['clothing', 'clothing'],
  ['organlar', 'anatomy'],
  ['vücut', 'anatomy'],
  ['body', 'anatomy'],
  ['renkler', 'color'],
  ['renk', 'color'],
  ['color', 'color'],
  ['doğa', 'nature'],
  ['nature', 'nature'],
  ['seyahat', 'travel'],
  ['travel', 'travel'],
  ['meslekler', 'occupation'],
  ['meslek', 'occupation'],
  ['iş', 'work'],
  ['work', 'work'],
  ['teknoloji', 'technology'],
  ['tech', 'technology'],
  ['duygu', 'emotion'],
  ['emotion', 'emotion'],
  ['zaman', 'clock'],
  ['time', 'clock'],
  ['ilişkiler', 'people'],
  ['people', 'people'],
  ['ev', 'home'],
  ['home', 'home'],
  ['sanat', 'art'],
  ['art', 'art'],
  ['bilim', 'science'],
  ['science', 'science'],
]);

const CONCRETE_MOTIFS = new Set([
  'animal',
  'food',
  'clothing',
  'body',
  'color',
  'nature',
  'travel',
  'tech',
  'home',
  'art',
  'science',
]);

const MOTIF_CONTEXT_MAP = {
  animal: 'animal',
  food: 'food',
  clothing: 'clothing',
  body: 'anatomy',
  color: 'color',
  nature: 'nature',
  travel: 'travel',
  work: 'occupation',
  tech: 'technology',
  emotion: 'emotion',
  time: 'clock',
  people: 'people',
  home: 'home',
  art: 'art',
  science: 'science',
};

const JUNK_TERMS = [
  'manuscript',
  'notebook',
  'field notes',
  'diary',
  'journal page',
  'scan',
  'folio',
  'letter from',
  'handwrit',
  'newspaper',
  'magazine cover',
  'book cover',
  'title page',
  'sheet music',
  'patent',
  'certificate',
  'diploma',
  'gravestone',
  'tombstone',
  'coat of arms',
  'seal of',
  'flag of',
  'map of',
  'locator map',
  'signature',
  'logo',
  'icon',
  'diagram',
  'chart',
  'graph',
  'screenshot',
  'stamp',
  'coin',
  'plaque',
  'plakat',
  'poster',
  'memorial',
  'obituary',
  'census',
  'schedule',
  'timetable',
  'receipt',
  'invoice',
  'postcard',
];

const JUNK_PAGE_REGEX = /\bpage\s*\d+\b/i;

const BIO_MEDIA_DESC_REGEX =
  /\b(politician|prime minister|president|minister|senator|governor|mayor|diplomat|general|admiral|king|queen|prince|princess|emperor|bishop|saint|author|writer|poet|novelist|actor|actress|director|singer|musician|composer|rapper|band|footballer|soccer|basketball|baseball|cricketer|athlete|swimmer|boxer|cyclist|painter|sculptor|philosopher|economist|journalist|businessman|entrepreneur|municipality|village in|town in|city in|commune in|county in|district in|suburb of|province in|river in|surname|given name|family name|disambiguation|video game|television series|tv series|film series|animated film|short film|documentary film|feature film|studio album|debut album|live album|compilation album|soundtrack album|single by|song by|episode of|comic book|manga|anime|company|corporation|organization|political party|sports club|airline|record label|newspaper|magazine|born\s+\d{4})\b/i;

const SPECIFIC_WORK_REGEX =
  /\b(18|19|20)\d{2}\s+(?:[a-z]+\s+){0,2}(film|album|song|novel|book|series|play|musical|game|show|single|episode|poem|painting|treaty|war|battle|election|act|crisis)\b/i;

const GENERIC_CONCEPT_WORDS = new Set([
  'film',
  'album',
  'song',
  'band',
  'novel',
  'book',
  'company',
  'city',
  'town',
  'village',
  'newspaper',
  'magazine',
  'river',
  'king',
  'queen',
  'author',
  'writer',
  'poet',
  'actor',
  'painter',
  'singer',
  'musician',
  'politician',
  'coin',
  'stamp',
  'map',
  'flag',
  'logo',
  'icon',
  'chart',
  'graph',
  'diagram',
  'notebook',
  'diary',
  'letter',
  'patent',
  'diploma',
  'certificate',
  'poster',
  'postcard',
  'scan',
  'signature',
]);

function normalizeText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isBadExtensionOrUrl(url) {
  if (!url || typeof url !== 'string') return true;
  if (!/^https?:\/\//i.test(url)) return true;
  const lower = url.toLowerCase();
  if (
    /\.(svg|tif|tiff|pdf|djvu|gif|ogv|ogg|webm|mp4|mp3|wav)(\?|#|$)/.test(lower) ||
    /\/svg\b|image\/svg|image\/tiff/i.test(lower)
  ) {
    return true;
  }
  return false;
}

function isBadMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (!m) return false;
  if (!m.startsWith('image/')) return true;
  if (
    m.includes('svg') ||
    m.includes('tiff') ||
    m.includes('gif') ||
    m.includes('pdf') ||
    m.includes('djvu')
  ) {
    return true;
  }
  return false;
}

function parseTagsArray(tags) {
  if (Array.isArray(tags)) {
    return tags.map((t) => normalizeText(t)).filter(Boolean);
  }
  if (typeof tags === 'string' && tags.trim()) {
    return tags
      .split(',')
      .map((t) => normalizeText(t))
      .filter(Boolean);
  }
  return [];
}

function resolveContextHint(tags, motif) {
  for (const tag of tags) {
    const key = tag.toLocaleLowerCase('tr-TR');
    if (TAG_CONTEXT_MAP.has(key)) {
      return {
        hint: TAG_CONTEXT_MAP.get(key),
        isConcrete: CONCRETE_MOTIFS.has(key) || ['hayvanlar', 'yeme-içme', 'yeme içme', 'yemek', 'giyim', 'kıyafet', 'organlar', 'vücut', 'renkler', 'renk', 'doğa', 'seyahat', 'teknoloji', 'ev', 'sanat', 'bilim'].includes(key),
      };
    }
  }
  const normMotif = normalizeText(motif).toLowerCase();
  if (normMotif && MOTIF_CONTEXT_MAP[normMotif]) {
    return {
      hint: MOTIF_CONTEXT_MAP[normMotif],
      isConcrete: CONCRETE_MOTIFS.has(normMotif),
    };
  }
  return { hint: '', isConcrete: false };
}

/**
 * Build normalized search queries and semantic context for a vocabulary word.
 */
export function buildSearchPlan({ word, turkish = '', wordType = '', tags = [], motif = '' } = {}) {
  const rawWord = normalizeText(word);
  let cleaned = rawWord
    .replace(/\([^)]*\)/g, ' ')
    .split(/[;/|]/)[0]
    .trim();

  // Strip leading "to " for verbs or verb-like infinitives
  cleaned = cleaned.replace(/^to\s+/i, '').trim();
  // Strip outer quotes or stray punctuation
  cleaned = cleaned.replace(/^["'`.,:;!?]+|["'`.,:;!?]+$/g, '').replace(/\s+/g, ' ').trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length > 6) {
    cleaned = words.slice(0, 6).join(' ');
  }

  let queryCore = cleaned;
  const splitCore = cleaned.split(/\s+/).filter(Boolean);
  if (splitCore.length > 3) {
    const contentWords = splitCore.filter((w) => {
      const bare = w.toLowerCase().replace(/[^a-z0-9'-]/g, '');
      return bare.length > 1 && !STOP_WORDS.has(bare);
    });
    if (contentWords.length >= 2) {
      queryCore = contentWords.slice(0, 4).join(' ');
    }
  }

  const parsedTags = parseTagsArray(tags);
  const { hint: contextHint, isConcrete } = resolveContextHint(parsedTags, motif);
  const normWordType = normalizeText(wordType).toLowerCase();
  const isSingleWord = queryCore.split(/\s+/).filter(Boolean).length === 1;

  const querySet = [];
  const pushUnique = (q) => {
    const norm = normalizeText(q);
    if (!norm) return;
    if (!querySet.some((existing) => existing.toLowerCase() === norm.toLowerCase())) {
      querySet.push(norm);
    }
  };

  if (queryCore) {
    if (isSingleWord && contextHint && isConcrete && normWordType !== 'verb') {
      pushUnique(`${queryCore} ${contextHint}`);
      pushUnique(queryCore);
    } else {
      pushUnique(queryCore);
      if (contextHint && !queryCore.toLowerCase().includes(contextHint.toLowerCase())) {
        pushUnique(`${queryCore} ${contextHint}`);
      }
    }
  }

  const cacheKeyParts = [
    queryCore.toLowerCase(),
    contextHint.toLowerCase(),
    normWordType,
  ];
  const cacheKey = cacheKeyParts.join('|');

  return {
    rawWord,
    cleanWord: queryCore,
    turkish: normalizeText(turkish),
    wordType: normWordType,
    tags: parsedTags,
    motif: normalizeText(motif).toLowerCase(),
    contextHint,
    cacheKey,
    queries: querySet,
  };
}

/**
 * Score a candidate image result and hard-reject irrelevant/junk entries.
 * Returns -1 for rejected candidates.
 */
export function scoreImageCandidate(candidate, plan) {
  if (!candidate || typeof candidate !== 'object') return -1;
  const url = normalizeText(candidate.url);
  if (isBadExtensionOrUrl(url)) return -1;
  if (isBadMime(candidate.mime)) return -1;
  if (candidate.isDisambiguation === true) return -1;

  const width = Number(candidate.width) || 0;
  const height = Number(candidate.height) || 0;
  if (width > 0 && height > 0) {
    if (width < 220 || height < 150) return -1;
    const ratio = width / height;
    if (ratio > 2.8 || ratio < 0.45) return -1;
  }

  const cleanWord = normalizeText(plan?.cleanWord).toLowerCase();
  const rawWord = normalizeText(plan?.rawWord).toLowerCase();
  const searchWords = cleanWord
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9'-]/g, ''))
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));

  const title = normalizeText(candidate.title);
  const titleLower = title.toLowerCase();
  const fileUrlText = (() => {
    try {
      return decodeURIComponent(url).toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  })();
  const desc = normalizeText(candidate.pageDescription);
  const descLower = desc.toLowerCase();

  // Check junk terms on title and filename (except when the word itself asks for it)
  const combinedTitleFile = `${titleLower} ${fileUrlText.replace(/[_-]+/g, ' ')}`;
  if (JUNK_PAGE_REGEX.test(titleLower) || JUNK_PAGE_REGEX.test(fileUrlText.replace(/[_-]+/g, ' '))) {
    if (!JUNK_PAGE_REGEX.test(cleanWord)) return -1;
  }

  for (const term of JUNK_TERMS) {
    const termInQuery =
      cleanWord.includes(term) ||
      rawWord.includes(term) ||
      term === 'scan' && cleanWord === 'scan';
    if (termInQuery) continue;

    // For short words like "coin", "icon", "scan", "logo", match word boundaries
    const pattern =
      term.length <= 5 && !term.includes(' ')
        ? new RegExp(`\\b${escapeRegExp(term)}\\b`, 'i')
        : new RegExp(escapeRegExp(term), 'i');

    if (pattern.test(combinedTitleFile)) {
      return -1;
    }
  }

  // Reject archive/library identifiers like scanned PDF page names
  if (/\b(psm|eb1911|meyers|bhl|ia_|archive\.org|commons_scan)\b/i.test(combinedTitleFile)) {
    return -1;
  }

  // Check Wikipedia biography / media / municipality / surname descriptions
  if (descLower) {
    if (/\bdisambiguation\b/i.test(descLower)) return -1;
    if (SPECIFIC_WORK_REGEX.test(descLower)) return -1;
    if (/\bborn\s+\d{4}\b/i.test(descLower)) return -1;

    const match = descLower.match(BIO_MEDIA_DESC_REGEX);
    if (match) {
      const matchedTerm = match[1].toLowerCase();
      const isDirectGenericMatch =
        GENERIC_CONCEPT_WORDS.has(cleanWord) &&
        titleLower === cleanWord &&
        !SPECIFIC_WORK_REGEX.test(descLower);
      const queryContainsMatched = cleanWord.includes(matchedTerm);
      if (!isDirectGenericMatch && !queryContainsMatched) {
        return -1;
      }
    }
  }

  // For single-word queries on Wikipedia, reject multi-word person/work titles
  // like "Menachem Begin" unless it's clearly a concept or contains context hint
  const source = normalizeText(candidate.source).toLowerCase();
  const contextHint = normalizeText(plan?.contextHint).toLowerCase();
  if (
    source === 'wikipedia' &&
    searchWords.length === 1 &&
    titleLower &&
    titleLower !== cleanWord
  ) {
    const titleTokens = titleLower.replace(/\([^)]*\)/g, '').trim().split(/\s+/).filter(Boolean);
    const hasContextInTitle =
      (contextHint && titleLower.includes(contextHint)) ||
      /\((clothing|garment|fruit|food|animal|bird|anatomy|color|tool|plant|tree|instrument|sport|furniture|vehicle)\)/i.test(titleLower);
    const startsWithOrContainsExact = titleTokens.some(
      (tok) => tok.replace(/[^a-z0-9'-]/g, '') === searchWords[0],
    );
    if (!startsWithOrContainsExact) return -1;
    if (titleTokens.length >= 2 && !hasContextInTitle) {
      // Reject titles that look like "FirstName LastName" or unrelated compound topics
      const looksLikeCompoundProper = title.split(/\s+/).length >= 2 && /^[A-Z]/.test(title) && /[A-Z]/.test(title.slice(1));
      if (looksLikeCompoundProper && !descLower) return -1;
      if (looksLikeCompoundProper && /\b(american|british|israeli|french|german|japanese|chinese|russian|italian|spanish|turkish|canadian|australian|indian|polish)\b/i.test(descLower)) {
        return -1;
      }
    }
  }

  let score = 0;
  if (source === 'pixabay' || source === 'pexels') score += 35;
  else if (source === 'wikipedia') score += 32;
  else if (source === 'openverse') score += 30;
  else if (source === 'wikimedia') score += 18;
  else score += 15;

  // Title relevance
  const titleStripped = titleLower
    .replace(/^file:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanWord && titleStripped === cleanWord) {
    score += 28;
  } else if (searchWords.length > 0) {
    const exactWordHits = searchWords.filter((sw) =>
      new RegExp(`\\b${escapeRegExp(sw)}\\b`, 'i').test(titleStripped),
    ).length;
    if (exactWordHits === searchWords.length) {
      score += searchWords.length === 1 && titleStripped.length <= cleanWord.length + 12 ? 22 : 16;
    } else if (exactWordHits > 0) {
      score += 12;
    } else if (
      descLower &&
      searchWords.some((sw) => new RegExp(`\\b${escapeRegExp(sw)}\\b`, 'i').test(descLower))
    ) {
      score += 6;
    } else if (source === 'wikimedia' || source === 'openverse') {
      // Unrelated filename/title
      score -= 10;
    }
  }

  // Context hint boost
  if (contextHint) {
    const haystack = `${titleStripped} ${descLower}`;
    if (new RegExp(`\\b${escapeRegExp(contextHint)}\\b`, 'i').test(haystack)) {
      score += 15;
    }
  }

  // Aspect ratio preference for 16:10 card banner
  if (width > 0 && height > 0) {
    const ratio = width / height;
    if (ratio >= 1.15 && ratio <= 2.0) score += 16;
    else if (ratio >= 0.85 && ratio < 1.15) score += 8;
    else if (ratio < 0.85) score -= 10;
  }

  // Clean thumbnail URL bonus
  if (/thumb|thumbnail|pithumb|webformat|small|medium|px-/i.test(url) || url.includes('/thumb/')) {
    score += 6;
  }

  return score >= MIN_ACCEPT_SCORE ? score : -1;
}

function createSemaphore(maxConcurrent) {
  let active = 0;
  const queue = [];

  return async function runLimited(fn) {
    if (active >= maxConcurrent) {
      await new Promise((resolve) => queue.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  };
}

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, filePath);
}

/**
 * Create a zero-bloat internet word image resolver service.
 * Stores only tiny JSON URL mappings on disk and keeps image buffers in a bounded RAM LRU cache.
 */
export function createWordImageService({
  dbPath,
  pixabayApiKey = '',
  pexelsApiKey = '',
} = {}) {
  const urlCachePath = path.join(path.dirname(dbPath), 'image-url-cache.json');
  const pxKey = String(pixabayApiKey || '').trim();
  const pexelsKey = String(pexelsApiKey || '').trim();

  // Persistent tiny JSON index: cacheKey -> { url, source, title, width, height, ts }
  const urlCache = new Map();
  let saveTimer = null;

  try {
    if (fs.existsSync(urlCachePath)) {
      const parsed = JSON.parse(fs.readFileSync(urlCachePath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [key, entry] of Object.entries(parsed)) {
          if (entry && typeof entry.url === 'string' && /^https?:\/\//i.test(entry.url)) {
            urlCache.set(key, entry);
          }
        }
      }
    }
  } catch {
    // Ignore corrupted cache file
  }

  function scheduleSaveUrlCache() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        if (urlCache.size > MAX_URL_CACHE_ENTRIES) {
          const sorted = Array.from(urlCache.entries()).sort(
            (a, b) => (a[1]?.ts || 0) - (b[1]?.ts || 0),
          );
          const dropCount = urlCache.size - MAX_URL_CACHE_ENTRIES;
          for (let i = 0; i < dropCount; i += 1) {
            urlCache.delete(sorted[i][0]);
          }
        }
        const obj = Object.fromEntries(urlCache.entries());
        writeFileAtomic(urlCachePath, JSON.stringify(obj));
      } catch {
        // Non-fatal
      }
    }, URL_CACHE_SAVE_DEBOUNCE_MS);
    if (typeof saveTimer.unref === 'function') {
      saveTimer.unref();
    }
  }

  // Bounded in-memory LRU buffer cache (zero binary disk storage)
  const memCache = new Map();
  let memBytes = 0;

  function getMem(key) {
    const entry = memCache.get(key);
    if (!entry) return null;
    memCache.delete(key);
    memCache.set(key, entry);
    return entry;
  }

  function setMem(key, entry) {
    if (!entry?.buffer || entry.buffer.length > MAX_SINGLE_IMAGE_BYTES) return;
    if (memCache.has(key)) {
      const prev = memCache.get(key);
      memBytes -= prev.buffer.length;
      memCache.delete(key);
    }
    while (
      (memCache.size >= MAX_MEM_IMAGES || memBytes + entry.buffer.length > MAX_MEM_BYTES) &&
      memCache.size > 0
    ) {
      const oldestKey = memCache.keys().next().value;
      const oldest = memCache.get(oldestKey);
      memCache.delete(oldestKey);
      memBytes -= oldest.buffer.length;
    }
    memCache.set(key, entry);
    memBytes += entry.buffer.length;
  }

  function deleteMem(key) {
    const prev = memCache.get(key);
    if (!prev) return;
    memBytes -= prev.buffer.length;
    memCache.delete(key);
  }

  // Short in-memory negative cache (only on clean non-429 misses)
  const negativeCache = new Map();
  let openverseCooldownUntil = 0;
  const inFlightSearches = new Map();
  const runLimited = createSemaphore(MAX_CONCURRENT_LOOKUPS);

  function cleanupLegacyDiskCache(legacyDir) {
    if (!legacyDir) return;
    try {
      if (!fs.existsSync(legacyDir)) return;
      const entries = fs.readdirSync(legacyDir);
      for (const name of entries) {
        const full = path.join(legacyDir, name);
        try {
          fs.rmSync(full, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
      try {
        fs.rmdirSync(legacyDir);
      } catch {
        // ignore if non-empty
      }
    } catch {
      // ignore
    }
  }

  async function fetchPixabay(query) {
    if (!pxKey) return { items: [], hadError: false };
    try {
      const pxUrl = `https://pixabay.com/api/?key=${encodeURIComponent(pxKey)}&q=${encodeURIComponent(query)}&image_type=photo&per_page=8&safesearch=true&orientation=horizontal`;
      const res = await fetch(pxUrl, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return { items: [], hadError: true };
      const data = await res.json();
      const hits = Array.isArray(data?.hits) ? data.hits : [];
      const items = hits
        .filter((h) => h?.webformatURL)
        .map((h) => ({
          url: h.webformatURL,
          title: String(h.tags || query),
          source: 'pixabay',
          width: Number(h.webformatWidth) || 0,
          height: Number(h.webformatHeight) || 0,
          mime: 'image/jpeg',
        }));
      return { items, hadError: false };
    } catch {
      return { items: [], hadError: true };
    }
  }

  async function fetchPexels(query) {
    if (!pexelsKey) return { items: [], hadError: false };
    try {
      const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=8&orientation=landscape`;
      const res = await fetch(url, {
        headers: { Authorization: pexelsKey },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return { items: [], hadError: true };
      const data = await res.json();
      const photos = Array.isArray(data?.photos) ? data.photos : [];
      const items = photos
        .filter((p) => p?.src?.medium || p?.src?.small)
        .map((p) => ({
          url: p.src.medium || p.src.small,
          title: String(p.alt || query),
          source: 'pexels',
          width: Number(p.width) || 0,
          height: Number(p.height) || 0,
          mime: 'image/jpeg',
        }));
      return { items, hadError: false };
    } catch {
      return { items: [], hadError: true };
    }
  }

  async function fetchWikipedia(query) {
    try {
      const wpUrl =
        `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6` +
        `&prop=pageimages|description|pageprops&pithumbsize=500&piprop=thumbnail` +
        `&ppprop=disambiguation&format=json`;
      const res = await fetch(wpUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return { items: [], hadError: true };
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      const items = [];
      for (const page of pages) {
        const thumb = page?.thumbnail;
        if (!thumb?.source) continue;
        const isDisambiguation = Boolean(
          page?.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation'),
        );
        items.push({
          url: thumb.source,
          title: String(page.title || ''),
          pageDescription: String(page.description || ''),
          isDisambiguation,
          source: 'wikipedia',
          width: Number(thumb.width) || 0,
          height: Number(thumb.height) || 0,
        });
      }
      return { items, hadError: false };
    } catch {
      return { items: [], hadError: true };
    }
  }

  async function fetchOpenverse(query) {
    if (Date.now() < openverseCooldownUntil) {
      return { items: [], hadError: true };
    }
    try {
      const ovUrl =
        `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
        `&page_size=10&mature=false&aspect_ratio=wide,square&category=photograph,illustration`;
      const res = await fetch(ovUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5500),
      });
      if (res.status === 429) {
        openverseCooldownUntil = Date.now() + OPENVERSE_COOLDOWN_MS;
        return { items: [], hadError: true };
      }
      if (!res.ok) return { items: [], hadError: true };
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      const items = results
        .filter((item) => item?.thumbnail)
        .map((item) => ({
          url: item.thumbnail,
          title: String(item.title || ''),
          source: 'openverse',
          width: Number(item.width) || 0,
          height: Number(item.height) || 0,
        }));
      return { items, hadError: false };
    } catch {
      return { items: [], hadError: true };
    }
  }

  async function fetchWikimediaCommons(query) {
    try {
      const wmUrl =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=8` +
        `&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=500&format=json`;
      const res = await fetch(wmUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return { items: [], hadError: true };
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      const items = [];
      for (const page of pages) {
        const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
        if (!info) continue;
        const thumb = info.thumburl || info.url;
        if (!thumb) continue;
        items.push({
          url: thumb,
          title: String(page.title || ''),
          source: 'wikimedia',
          mime: String(info.mime || ''),
          width: Number(info.thumbwidth || info.width) || 0,
          height: Number(info.thumbheight || info.height) || 0,
        });
      }
      return { items, hadError: false };
    } catch {
      return { items: [], hadError: true };
    }
  }

  function rankCandidates(rawItems, plan, limit) {
    const seenUrls = new Set();
    const scored = [];
    for (const item of rawItems) {
      if (!item?.url || seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      const score = scoreImageCandidate(item, plan);
      if (score < 0) continue;
      scored.push({
        url: item.url,
        title: item.title || plan.cleanWord,
        source: item.source,
        width: item.width || 0,
        height: item.height || 0,
        score,
      });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  async function searchCandidates(params, limit = 6) {
    const plan = buildSearchPlan(params);
    if (plan.queries.length === 0) return [];

    const clampedLimit = Math.max(1, Math.min(8, Number(limit) || 6));
    const collected = [];
    let hadUpstreamError = false;

    await runLimited(async () => {
      for (const q of plan.queries) {
        if (pxKey) {
          const r = await fetchPixabay(q);
          collected.push(...r.items);
          if (r.hadError) hadUpstreamError = true;
        }
        if (pexelsKey) {
          const r = await fetchPexels(q);
          collected.push(...r.items);
          if (r.hadError) hadUpstreamError = true;
        }

        const rankedSoFar = rankCandidates(collected, plan, clampedLimit);
        if (rankedSoFar.length >= clampedLimit && rankedSoFar[0].score >= 55) break;

        const wp = await fetchWikipedia(q);
        collected.push(...wp.items);
        if (wp.hadError) hadUpstreamError = true;

        if (rankCandidates(collected, plan, clampedLimit).length >= clampedLimit) break;

        const ov = await fetchOpenverse(q);
        collected.push(...ov.items);
        if (ov.hadError) hadUpstreamError = true;

        if (rankCandidates(collected, plan, clampedLimit).length >= clampedLimit) break;

        const wm = await fetchWikimediaCommons(q);
        collected.push(...wm.items);
        if (wm.hadError) hadUpstreamError = true;

        if (rankCandidates(collected, plan, clampedLimit).length >= 2) break;
      }
    });

    const ranked = rankCandidates(collected, plan, clampedLimit);
    if (ranked.length === 0 && !hadUpstreamError) {
      negativeCache.set(plan.cacheKey, Date.now() + NEGATIVE_CACHE_TTL_MS);
    }
    return ranked;
  }

  async function downloadThumbnail(url) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('image/') || ct.includes('svg') || ct.includes('tiff')) {
        return null;
      }
      const lenHeader = Number(res.headers.get('content-length') || 0);
      if (lenHeader > MAX_SINGLE_IMAGE_BYTES) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 600 || buf.length > MAX_SINGLE_IMAGE_BYTES) return null;
      return {
        buffer: buf,
        contentType: ct.split(';')[0].trim() || 'image/jpeg',
      };
    } catch {
      return null;
    }
  }

  async function resolveAndFetchImage(params, { refresh = false } = {}) {
    const plan = buildSearchPlan(params);
    if (plan.queries.length === 0) return null;
    const key = plan.cacheKey;

    if (!refresh) {
      const memHit = getMem(key);
      if (memHit) return memHit;

      const negExpiry = negativeCache.get(key);
      if (negExpiry && Date.now() < negExpiry) return null;
      if (negExpiry) negativeCache.delete(key);

      const urlHit = urlCache.get(key);
      if (urlHit?.url) {
        const downloaded = await downloadThumbnail(urlHit.url);
        if (downloaded) {
          const entry = {
            buffer: downloaded.buffer,
            contentType: downloaded.contentType,
            source: urlHit.source || 'cache',
            url: urlHit.url,
          };
          setMem(key, entry);
          return entry;
        }
        // Cached URL expired or became unavailable — invalidate and re-search once
        urlCache.delete(key);
        scheduleSaveUrlCache();
      }
    } else {
      deleteMem(key);
      negativeCache.delete(key);
      urlCache.delete(key);
      scheduleSaveUrlCache();
    }

    if (inFlightSearches.has(key)) {
      return inFlightSearches.get(key);
    }

    const promise = (async () => {
      const candidates = await searchCandidates(params, 5);
      for (const candidate of candidates) {
        const downloaded = await downloadThumbnail(candidate.url);
        if (!downloaded) continue;

        urlCache.set(key, {
          url: candidate.url,
          source: candidate.source,
          title: candidate.title,
          width: candidate.width,
          height: candidate.height,
          ts: Date.now(),
        });
        scheduleSaveUrlCache();

        const entry = {
          buffer: downloaded.buffer,
          contentType: downloaded.contentType,
          source: candidate.source,
          url: candidate.url,
        };
        setMem(key, entry);
        negativeCache.delete(key);
        return entry;
      }
      return null;
    })();

    inFlightSearches.set(key, promise);
    try {
      return await promise;
    } finally {
      inFlightSearches.delete(key);
    }
  }

  return {
    searchCandidates,
    resolveAndFetchImage,
    cleanupLegacyDiskCache,
    urlCachePath,
  };
}
