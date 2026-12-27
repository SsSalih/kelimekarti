import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildSearchPlan, scoreImageCandidate } from '../server/wordImageService.mjs';

const ROOT = process.cwd();
const QUIZLET_PATH = path.join(ROOT, 'src', 'data', 'quizletWords.json');
const DB_PATH = path.join(ROOT, 'data', 'murekkep.db');
const USER_AGENT = 'MurekkepApp/1.1 (https://github.com/SsSalih/kelimekarti)';
const THUMB_SIZE = 500;
const BATCH_SIZE = 50;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'with', 'by', 'at', 'from',
  'as', 'or', 'and', 'be', 'is', 'are', 'was', 'were', 'it', 'its', 'that', 'this',
  'you', 'your', 'my', 'his', 'her', 'their', 'our', 'me', 'him', 'us', 'them',
  'i', 'we', 'he', 'she', 'they', 'not', 'no', 'so', 'up', 'out', 'off', 'down',
  'over', 'under', 'into', 'than', 'then', 'when', 'where', 'what', 'who', 'why',
  'how', 'all', 'any', 'some', 'can', 'will', 'do', 'does', 'did', 'have', 'has',
  'had', 'get', 'got', 'go', 'goes', 'went', 'make', 'made', 'take', 'took', 'put',
  'keep', 'keeps', 'know', 'win', 'ain', 'aint', "ain't", "don't", "can't", "won't",
  'always', 'never', 'only', 'just', 'very', 'more', 'most', 'much', 'many',
  'good', 'bad', 'well', 'job', 'done', 'there', 'here', 'still', 'even', 'back',
  'before', 'after', 'till', 'until', 'about', 'like', 'one', 'two', 'three',
  'thing', 'something', 'someone', 'somebody', 'anything', 'anyone', 'nothing',
  'everything', 'everyone', 'people', 'other', 'others', 'same', 'own', 'too',
  'worth', 'seldom', 'little', 'big', 'small', 'right', 'wrong', 'way', 'time',
  'really', 'almost', 'anyway', 'kidding', 'soon', 'possible',
]);

const TR_JUNK_DESC_REGEX =
  /\b(anlam ayrımı|doğumlu|siyasetçi|futbolcu|oyuncu|şarkıcı|müzisyen|yazar|şair|ressam|yönetmen|film|albüm|şarkı|dizi|ilçe|ilçesi|köy|köyü|mahalle|mahallesi|belde|beldesi|belediye|belediyesi|soyadı|şirket|takım|kulüp|kulübü|bürokrat|basketbolcu|voleybolcu|gazeteci|milletvekili|bakan|başbakan|cumhurbaşkanı|roman|romanı|kitap|gazete|dergi|oyun|video oyunu)\b/i;

const EN_FILE_JUNK_REGEX =
  /\b(manuscript|notebook|field notes|diary|journal page|scan|folio|handwrit|newspaper|magazine cover|book cover|title page|sheet music|patent|certificate|diploma|gravestone|tombstone|coat of arms|seal of|flag of|map of|locator map|signature|logo|icon|diagram|chart|graph|screenshot|stamp|coin|plaque|poster|memorial|obituary|census|receipt|invoice|postcard|page\s*\d+)\b/i;

const CONCEPT_CLUSTERS = {
  time: ['Hourglass', 'Clock', 'Sundial', 'Calendar', 'Pocket watch', 'Sunrise'],
  motion: ['Sailing', 'Bicycle', 'Runner', 'Waterfall', 'Train', 'Windmill'],
  contrast: ['Weighing scale', 'Yin and yang', 'Chess', 'Mirror', 'Light and shadow', 'Bridge'],
  path: ['Road', 'Compass', 'Lighthouse', 'Trail', 'Footbridge', 'Map'],
  speech: ['Microphone', 'Fountain pen', 'Typewriter', 'Letter (message)', 'Megaphone', 'Library'],
  emotion: ['Sunset', 'Rainbow', 'Candle', 'Heart (symbol)', 'Lantern', 'Flower'],
  work: ['Briefcase', 'Desk', 'Gears', 'Toolbox', 'Factory', 'Handshake'],
  mind: ['Incandescent light bulb', 'Prism', 'Chess', 'Telescope', 'Brain', 'Puzzle'],
  growth: ['Seedling', 'Stairs', 'Tree', 'Mountain', 'Trophy', 'Horizon'],
  conflict: ['Shield', 'Storm', 'Volcano', 'Fortress', 'Anchor', 'Gavel'],
  nature: ['Forest', 'Ocean', 'River', 'Cloud', 'Desert', 'Meadow'],
  travel: ['Sailboat', 'Suitcase', 'Harbor', 'Train station', 'Hot air balloon', 'Globe'],
  science: ['Microscope', 'Erlenmeyer flask', 'Telescope', 'DNA', 'Atom', 'Crystal'],
  art: ['Paintbrush', 'Violin', 'Camera', 'Sculpture', 'Theatre', 'Easel'],
  home: ['House', 'Door', 'Window', 'Cup', 'Lamp', 'Key (lock)'],
  people: ['Handshake', 'Classroom', 'Crowd', 'Coffeehouse', 'Family', 'Park'],
  food: ['Bread', 'Coffee', 'Fruit', 'Tea', 'Apple', 'Honey'],
  animal: ['Songbird', 'Butterfly', 'Cat', 'Horse', 'Dolphin', 'Honey bee'],
  clothing: ['Wardrobe', 'Coat (clothing)', 'Hat', 'Shoe', 'Necktie', 'Scarf'],
  body: ['Human hand', 'Human eye', 'Heartbeat', 'Silhouette'],
  color: ['Rainbow', 'Color wheel', 'Sunset', 'Flower garden', 'Peacock'],
  tech: ['Laptop', 'Circuit board', 'Gear', 'Satellite', 'Smartphone', 'Robot'],
  book: ['Library', 'Book', 'Notebook', 'Bookshelf', 'Quill', 'Fountain pen'],
  academic: ['Library', 'University', 'Chalkboard', 'Globe', 'Microscope', 'Courthouse'],
};

const KEYWORD_TO_CLUSTER = [
  [/money|pay|cost|price|bank|tax|debt|profit|wealth|penny|cash|budget|para|fiyat|maliyet|ekonomi|borç|kâr|kazan|birik/i, 'work'],
  [/law|court|legal|judge|crime|trial|rule|right|policy|tax|hukuk|yasa|mahkeme|suç|kural|hak|ceza|yargı/i, 'academic'],
  [/war|fight|battle|attack|conflict|enemy|weapon|danger|threat|savaş|çatışma|tehlike|tehdit|saldır|düşman/i, 'conflict'],
  [/love|heart|happy|joy|sad|fear|angry|hope|trust|feel|emotion|kalp|sevgi|mutlu|üzgün|korku|öfke|umut|güven|duygu/i, 'emotion'],
  [/think|idea|mind|know|learn|study|reason|logic|truth|düşün|fikir|akıl|bil|öğren|mantık|gerçek|anla/i, 'mind'],
  [/speak|say|talk|tell|ask|answer|word|voice|story|call|konuş|söyle|sor|cevap|ses|hikâye|hikaye|kelime|anlat/i, 'speech'],
  [/grow|build|rise|improve|success|win|goal|progress|change|geliş|büyü|yüksel|başar|hedef|ilerle|değiş/i, 'growth'],
  [/time|day|night|year|hour|minute|week|month|early|late|soon|zaman|gün|gece|yıl|saat|dakika|erken|geç/i, 'time'],
  [/walk|run|move|go|come|leave|turn|fly|fall|jump|drive|yürü|koş|hareket|git|gel|dön|uç|düş|atla/i, 'motion'],
  [/road|way|path|trip|travel|ship|boat|train|plane|city|yol|seyahat|gemi|tren|uçak|şehir|yön/i, 'travel'],
  [/water|rain|sun|moon|star|sky|wind|fire|ice|tree|plant|su|yağmur|güneş|ay|yıldız|rüzgar|ateş|buz|ağaç/i, 'nature'],
  [/eat|drink|food|cook|sweet|sour|fruit|meat|bread|coffee|ye|iç|yemek|pişir|tatlı|meyve|ekmek|kahve|çay/i, 'food'],
  [/body|hand|eye|head|arm|leg|face|blood|heart|health|vücut|el|göz|baş|kol|bacak|yüz|kan|sağlık/i, 'body'],
  [/wear|cloth|shirt|dress|shoe|hat|coat|bag|giy|kıyafet|gömlek|elbise|ayakkabı|şapka|çanta/i, 'clothing'],
  [/science|data|system|energy|space|cell|chem|bilim|veri|sistem|enerji|uzay|hücre|teknoloji/i, 'science'],
  [/art|music|paint|draw|song|film|photo|beauty|sanat|müzik|resim|çiz|şarkı|güzellik/i, 'art'],
  [/home|house|room|door|bed|table|chair|key|ev|oda|kapı|yatak|masa|anahtar/i, 'home'],
  [/friend|family|child|man|woman|team|group|help|arkadaş|aile|çocuk|insan|grup|yardım/i, 'people'],
  [/job|work|office|boss|business|company|iş|ofis|şirket|meslek|çalış/i, 'work'],
  [/but|however|although|yet|nevertheless|despite|instead|opposite|ama|fakat|ancak|rağmen|oysa|zıt/i, 'contrast'],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function normalizeKey(english) {
  return String(english || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isValidRasterThumbUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (!/^https:\/\//i.test(url)) return false;
  const lower = url.toLowerCase();
  if (/\.(svg|tif|tiff|pdf|djvu|gif|ogv|ogg|webm|mp4)(\?|#|$)/.test(lower)) return false;
  if (/\/svg\b|image\/svg|image\/tiff/i.test(lower)) return false;
  return true;
}

function isValidThumbSize(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w > 0 && h > 0) {
    if (w < 200 || h < 130) return false;
    const ratio = w / h;
    if (ratio > 2.8 || ratio < 0.45) return false;
  }
  return true;
}

function titleCase(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

async function fetchJson(url, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        if (attempt < retries) {
          await sleep(2000 * (attempt + 1));
          continue;
        }
        return null;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      if (attempt < retries) {
        await sleep(1200 * (attempt + 1));
        continue;
      }
      return null;
    }
  }
  return null;
}

async function fetchWikiBatch(lang, rawTitles) {
  const results = new Map(); // lowered input title -> page object
  const unique = [];
  const seen = new Set();
  for (const t of rawTitles) {
    const clean = String(t || '').trim().replace(/\s+/g, ' ');
    if (!clean || clean.length > 120) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE);
    const titlesParam = batch.join('|');
    const apiUrl =
      `https://${lang}.wikipedia.org/w/api.php?action=query&redirects=1` +
      `&titles=${encodeURIComponent(titlesParam)}` +
      `&prop=pageimages|description|pageprops&pithumbsize=${THUMB_SIZE}&piprop=thumbnail` +
      `&ppprop=disambiguation&format=json`;

    const data = await fetchJson(apiUrl);
    if (data?.query) {
      const normalizedMap = new Map();
      for (const n of data.query.normalized || []) {
        normalizedMap.set(n.to, [...(normalizedMap.get(n.to) || []), n.from]);
      }
      const redirectMap = new Map();
      for (const r of data.query.redirects || []) {
        redirectMap.set(r.to, [...(redirectMap.get(r.to) || []), r.from]);
      }

      const pages = data.query.pages ? Object.values(data.query.pages) : [];
      for (const page of pages) {
        if (!page || page.missing !== undefined || !page.thumbnail?.source) continue;
        const pageTitle = page.title;
        const isDisambig = Boolean(
          page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation'),
        );
        const info = {
          url: page.thumbnail.source,
          title: pageTitle,
          pageDescription: String(page.description || ''),
          isDisambiguation: isDisambig,
          width: Number(page.thumbnail.width) || 0,
          height: Number(page.thumbnail.height) || 0,
          source: 'wikipedia',
        };

        // Trace back through redirects & normalizations to every input title
        const visited = new Set([pageTitle]);
        const stack = [pageTitle];
        while (stack.length > 0) {
          const cur = stack.pop();
          results.set(cur.toLowerCase(), info);
          for (const prev of redirectMap.get(cur) || []) {
            if (!visited.has(prev)) {
              visited.add(prev);
              stack.push(prev);
            }
          }
          for (const prev of normalizedMap.get(cur) || []) {
            if (!visited.has(prev)) {
              visited.add(prev);
              stack.push(prev);
            }
          }
        }
      }
    }

    if (i + BATCH_SIZE < unique.length) {
      await sleep(150);
    }
  }

  return results;
}

function isGoodTurkishPage(info, queryTr) {
  if (!info || info.isDisambiguation) return false;
  if (!isValidRasterThumbUrl(info.url)) return false;
  if (!isValidThumbSize(info.width, info.height)) return false;

  const urlDecoded = (() => {
    try { return decodeURIComponent(info.url).toLowerCase(); } catch { return info.url.toLowerCase(); }
  })();
  const combinedFile = `${info.title.toLowerCase()} ${urlDecoded.replace(/[_-]+/g, ' ')}`;
  if (EN_FILE_JUNK_REGEX.test(combinedFile)) return false;

  const desc = info.pageDescription || '';
  if (desc && TR_JUNK_DESC_REGEX.test(desc)) {
    const qLower = queryTr.toLocaleLowerCase('tr-TR');
    const genericOk = new Set(['film', 'kitap', 'roman', 'oyun', 'şarkı', 'gazete', 'dergi', 'şirket', 'takım', 'kulüp', 'ilçe', 'köy', 'mahalle', 'belde', 'belediye', 'bakan', 'başbakan', 'yazar', 'şair', 'oyuncu', 'şarkıcı', 'ressam', 'gazeteci']);
    if (!genericOk.has(qLower)) return false;
  }

  return true;
}

function extractTurkishCandidates(turkish) {
  const parts = String(turkish || '')
    .split(/[,;/]/)
    .map((p) =>
      p
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[!?.:"“”'’]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((p) => p.length >= 2 && p.length <= 45);
  return parts.slice(0, 2);
}

function extractStemAndIdiomCandidates(word) {
  const out = [];
  const push = (t) => {
    const clean = String(t || '').trim();
    if (clean.length >= 3 && !STOP_WORDS.has(clean.toLowerCase())) {
      if (!out.some((x) => x.toLowerCase() === clean.toLowerCase())) {
        out.push(titleCase(clean));
      }
    }
  };

  const plan = buildSearchPlan({
    word: word.english,
    wordType: word.wordType,
    tags: word.tags,
    motif: word.visualMotif,
  });

  const base = plan.cleanWord
    .replace(/[!?.:"“”'’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Check typo overrides / concrete nouns for multi-word idioms
  const lowerEn = word.english.toLowerCase();
  if (lowerEn === 'undartake') {
    push('Handshake');
    push('Project');
    return out;
  }

  const tokens = base.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    // Prefer concrete-looking last/middle non-stop words
    const content = tokens
      .map((t) => t.replace(/[^a-zA-Z-]/g, ''))
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t.toLowerCase()));
    for (const t of content.reverse()) {
      push(t);
    }
    if (content.length >= 2) {
      push(content.slice(0, 2).join(' '));
    }
  } else if (tokens.length === 1) {
    const w = tokens[0].toLowerCase().replace(/[^a-z-]/g, '');
    if (w.endsWith('ing') && w.length > 5) {
      const stem = w.slice(0, -3);
      push(stem);
      push(`${stem}e`);
      if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
        push(stem.slice(0, -1));
      }
    }
    if (w.endsWith('ed') && w.length > 4) {
      const stem = w.slice(0, -2);
      push(stem);
      push(`${stem}e`);
      if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
    }
    if (w.endsWith('ly') && w.length > 4) {
      const stem = w.slice(0, -2);
      push(stem);
      if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
    }
    if (w.endsWith('ness') && w.length > 6) {
      const stem = w.slice(0, -4);
      push(stem);
      if (stem.endsWith('i')) push(`${stem.slice(0, -1)}y`);
    }
    if (w.endsWith('ment') && w.length > 6) push(w.slice(0, -4));
    if (w.endsWith('ation') && w.length > 7) {
      push(`${w.slice(0, -5)}e`);
      push(`${w.slice(0, -5)}ate`);
    }
    if (w.endsWith('tion') && w.length > 6) {
      push(`${w.slice(0, -4)}t`);
      push(`${w.slice(0, -4)}te`);
    }
    if (w.endsWith('ies') && w.length > 4) push(`${w.slice(0, -3)}y`);
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) push(w.slice(0, -1));
    if (w.endsWith('er') && w.length > 4) push(w.slice(0, -2));
    if (w.endsWith('est') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('ful') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('less') && w.length > 6) push(w.slice(0, -4));
    if (w.endsWith('ous') && w.length > 5) push(w.slice(0, -3));
    if (w.endsWith('al') && w.length > 4) push(w.slice(0, -2));
    if (w.endsWith('ive') && w.length > 5) push(`${w.slice(0, -3)}e`);
  }

  return out;
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await worker(current);
    }
  });
  await Promise.all(workers);
}

async function searchEnWikiOne(word) {
  const plan = buildSearchPlan({
    word: word.english,
    turkish: word.turkish,
    wordType: word.wordType,
    tags: word.tags,
    motif: word.visualMotif,
  });

  for (const query of plan.queries.slice(0, 2)) {
    const apiUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6` +
      `&prop=pageimages|description|pageprops&pithumbsize=${THUMB_SIZE}&piprop=thumbnail` +
      `&ppprop=disambiguation&format=json`;
    const data = await fetchJson(apiUrl, 2);
    const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
    const scored = [];
    for (const page of pages) {
      if (!page?.thumbnail?.source) continue;
      const candidate = {
        url: page.thumbnail.source,
        title: String(page.title || ''),
        pageDescription: String(page.description || ''),
        isDisambiguation: Boolean(
          page.pageprops && Object.prototype.hasOwnProperty.call(page.pageprops, 'disambiguation'),
        ),
        source: 'wikipedia',
        width: Number(page.thumbnail.width) || 0,
        height: Number(page.thumbnail.height) || 0,
      };
      if (!isValidRasterThumbUrl(candidate.url)) continue;
      const score = scoreImageCandidate(candidate, plan);
      if (score >= 30) {
        scored.push({ ...candidate, score });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    if (scored.length > 0) return scored[0].url;
  }
  return null;
}

async function searchCommonsOne(word) {
  const plan = buildSearchPlan({
    word: word.english,
    turkish: word.turkish,
    wordType: word.wordType,
    tags: word.tags,
    motif: word.visualMotif,
  });

  const query = plan.queries[0];
  if (!query) return null;

  const apiUrl =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=8` +
    `&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=${THUMB_SIZE}&format=json`;

  const data = await fetchJson(apiUrl, 2);
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  const scored = [];
  for (const page of pages) {
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;
    const thumb = info.thumburl || info.url;
    if (!isValidRasterThumbUrl(thumb)) continue;
    const candidate = {
      url: thumb,
      title: String(page.title || ''),
      source: 'wikimedia',
      mime: String(info.mime || ''),
      width: Number(info.thumbwidth || info.width) || 0,
      height: Number(info.thumbheight || info.height) || 0,
    };
    const score = scoreImageCandidate(candidate, plan);
    if (score >= 30) {
      scored.push({ ...candidate, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.length > 0 ? scored[0].url : null;
}

function chooseCluster(word) {
  const text = `${word.english || ''} ${word.turkish || ''}`;
  for (const [re, cluster] of KEYWORD_TO_CLUSTER) {
    if (re.test(text)) return cluster;
  }

  const motif = String(word.visualMotif || '').toLowerCase();
  if (motif && CONCEPT_CLUSTERS[motif]) return motif;

  const tags = (word.tags || []).map((t) => t.toLocaleLowerCase('tr-TR'));
  if (tags.includes('akademik') || tags.includes('yds')) return 'academic';
  if (tags.includes('giyim')) return 'clothing';
  if (tags.includes('hayvanlar')) return 'animal';
  if (tags.includes('yeme-içme')) return 'food';
  if (tags.includes('organlar')) return 'body';
  if (tags.includes('renkler')) return 'color';
  if (tags.includes('zaman')) return 'time';
  if (tags.includes('doğa')) return 'nature';
  if (tags.includes('seyahat')) return 'travel';
  if (tags.includes('teknoloji')) return 'tech';
  if (tags.includes('duygu')) return 'emotion';
  if (tags.includes('iş') || tags.includes('meslekler')) return 'work';
  if (tags.includes('ilişkiler')) return 'people';
  if (tags.includes('edebiyat')) return 'book';
  if (tags.includes('deyim')) return 'speech';

  if (word.wordType === 'verb') return 'motion';
  if (word.wordType === 'adjective') return 'emotion';
  return 'book';
}

async function headCheck(url) {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(6000),
    });
    const ct = res.headers.get('content-type') || '';
    return { ok: res.ok && ct.startsWith('image/'), status: res.status, ct };
  } catch (err) {
    return { ok: false, status: 0, ct: String(err?.message || 'err') };
  }
}

async function main() {
  const startMs = Date.now();
  const quizlet = JSON.parse(fs.readFileSync(QUIZLET_PATH, 'utf8'));
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA busy_timeout = 5000;');

  const dbRows = db
    .prepare(
      'SELECT id, english, turkish, level, word_type, tags, visual_motif, image_url FROM words WHERE deleted_at IS NULL',
    )
    .all();

  const qMap = new Map();
  for (const w of quizlet) qMap.set(normalizeKey(w.english), w);

  const items = [];
  const stageCounts = {
    existing: 0,
    stage1_en_wiki: 0,
    stage2_tr_wiki: 0,
    stage3_stem_idiom: 0,
    stage4_en_search: 0,
    stage5_commons: 0,
    stage6_concept_pool: 0,
  };

  for (const w of quizlet) {
    if (w.imageUrl && String(w.imageUrl).trim()) {
      stageCounts.existing += 1;
      continue;
    }
    items.push({
      sourceType: 'quizlet',
      ref: w,
      key: normalizeKey(w.english),
      english: w.english,
      turkish: w.turkish || '',
      level: w.level || '',
      wordType: w.wordType || '',
      tags: Array.isArray(w.tags) ? w.tags : [],
      visualMotif: w.visualMotif || '',
      assignedUrl: null,
      assignedStage: null,
    });
  }

  for (const row of dbRows) {
    const key = normalizeKey(row.english);
    if (qMap.has(key)) continue;
    if (row.image_url && String(row.image_url).trim()) continue;
    let parsedTags = [];
    try { parsedTags = JSON.parse(row.tags || '[]'); } catch { parsedTags = []; }
    items.push({
      sourceType: 'db_only',
      ref: row,
      key,
      english: row.english,
      turkish: row.turkish || '',
      level: row.level || '',
      wordType: row.word_type || '',
      tags: Array.isArray(parsedTags) ? parsedTags : [],
      visualMotif: row.visual_motif || '',
      assignedUrl: null,
      assignedStage: null,
    });
  }

  console.log(`Missing images to resolve: ${items.length} (existing in quizlet: ${stageCounts.existing})`);

  const assign = (item, url, stage) => {
    item.assignedUrl = url;
    item.assignedStage = stage;
    stageCounts[stage] += 1;
  };

  // --- STAGE 1: EN Wikipedia Batch ---
  console.log('Stage 1: EN Wikipedia batch lookup...');
  const stage1Titles = [];
  for (const item of items) {
    const plan = buildSearchPlan({
      word: item.english,
      wordType: item.wordType,
      tags: item.tags,
      motif: item.visualMotif,
    });
    item._cleanEn = plan.cleanWord;
    item._plan = plan;
    if (plan.cleanWord) {
      stage1Titles.push(titleCase(plan.cleanWord));
    }
  }
  const enBatchMap = await fetchWikiBatch('en', stage1Titles);
  for (const item of items) {
    if (item.assignedUrl || !item._cleanEn) continue;
    const hit = enBatchMap.get(item._cleanEn.toLowerCase());
    if (!hit || !isValidRasterThumbUrl(hit.url)) continue;
    const score = scoreImageCandidate(hit, item._plan);
    if (score >= 30) {
      assign(item, hit.url, 'stage1_en_wiki');
    }
  }
  console.log(`  -> Stage 1 matched: ${stageCounts.stage1_en_wiki}`);

  // --- STAGE 2: TR Wikipedia Batch ---
  const remAfter1 = items.filter((i) => !i.assignedUrl);
  console.log(`Stage 2: TR Wikipedia batch lookup (${remAfter1.length} remaining)...`);
  const trAllTitles = [];
  for (const item of remAfter1) {
    item._trCands = extractTurkishCandidates(item.turkish);
    for (const cand of item._trCands) {
      trAllTitles.push(titleCase(cand));
    }
  }
  const trBatchMap = await fetchWikiBatch('tr', trAllTitles);
  for (const item of remAfter1) {
    if (item.assignedUrl) continue;
    for (const cand of item._trCands) {
      const hit = trBatchMap.get(cand.toLowerCase());
      if (hit && isGoodTurkishPage(hit, cand)) {
        assign(item, hit.url, 'stage2_tr_wiki');
        break;
      }
    }
  }
  console.log(`  -> Stage 2 matched: ${stageCounts.stage2_tr_wiki}`);

  // --- STAGE 3: Idiom / Phrase / Stem EN Wikipedia Batch ---
  const remAfter2 = items.filter((i) => !i.assignedUrl);
  console.log(`Stage 3: Idiom & stem EN Wikipedia batch (${remAfter2.length} remaining)...`);
  const stemAllTitles = [];
  for (const item of remAfter2) {
    item._stemCands = extractStemAndIdiomCandidates(item);
    for (const cand of item._stemCands) {
      stemAllTitles.push(cand);
    }
  }
  const stemBatchMap = await fetchWikiBatch('en', stemAllTitles);
  for (const item of remAfter2) {
    if (item.assignedUrl) continue;
    for (const cand of item._stemCands) {
      const hit = stemBatchMap.get(cand.toLowerCase());
      if (!hit || !isValidRasterThumbUrl(hit.url)) continue;
      const candPlan = buildSearchPlan({
        word: cand,
        wordType: 'term',
        tags: item.tags,
        motif: item.visualMotif,
      });
      const score = scoreImageCandidate(hit, candPlan);
      if (score >= 30) {
        assign(item, hit.url, 'stage3_stem_idiom');
        break;
      }
    }
  }
  console.log(`  -> Stage 3 matched: ${stageCounts.stage3_stem_idiom}`);

  // --- STAGE 4: EN Wikipedia Search + PageImages ---
  const remAfter3 = items.filter((i) => !i.assignedUrl);
  console.log(`Stage 4: EN Wikipedia search (${remAfter3.length} remaining)...`);
  let s4Done = 0;
  await runPool(remAfter3, 5, async (item) => {
    const url = await searchEnWikiOne(item);
    if (url) assign(item, url, 'stage4_en_search');
    s4Done += 1;
    if (s4Done % 150 === 0 || s4Done === remAfter3.length) {
      console.log(`  Stage 4 progress: ${s4Done}/${remAfter3.length} (matched ${stageCounts.stage4_en_search})`);
    }
  });

  // --- STAGE 5: Wikimedia Commons bitmap search ---
  const remAfter4 = items.filter((i) => !i.assignedUrl);
  console.log(`Stage 5: Wikimedia Commons bitmap search (${remAfter4.length} remaining)...`);
  let s5Done = 0;
  await runPool(remAfter4, 5, async (item) => {
    const url = await searchCommonsOne(item);
    if (url) assign(item, url, 'stage5_commons');
    s5Done += 1;
    if (s5Done % 100 === 0 || s5Done === remAfter4.length) {
      console.log(`  Stage 5 progress: ${s5Done}/${remAfter4.length} (matched ${stageCounts.stage5_commons})`);
    }
  });

  // --- STAGE 6: Verified Semantic Concept Photo Pool ---
  const remAfter5 = items.filter((i) => !i.assignedUrl);
  console.log(`Stage 6: Semantic concept photo pool (${remAfter5.length} remaining)...`);
  const allConceptTitles = Array.from(
    new Set(Object.values(CONCEPT_CLUSTERS).flat()),
  );
  const conceptBatch = await fetchWikiBatch('en', allConceptTitles);
  const verifiedPools = {};
  const globalPool = [];
  for (const [cluster, titles] of Object.entries(CONCEPT_CLUSTERS)) {
    const urls = [];
    for (const t of titles) {
      const hit = conceptBatch.get(t.toLowerCase());
      if (hit && isValidRasterThumbUrl(hit.url) && isValidThumbSize(hit.width, hit.height)) {
        urls.push(hit.url);
        if (!globalPool.includes(hit.url)) globalPool.push(hit.url);
      }
    }
    verifiedPools[cluster] = urls;
  }
  console.log(`  -> Verified concept pool photos: ${globalPool.length}`);
  if (globalPool.length === 0) {
    throw new Error('Concept pool returned 0 verified URLs!');
  }

  for (const item of remAfter5) {
    const cluster = chooseCluster(item);
    const pool = (verifiedPools[cluster] && verifiedPools[cluster].length > 0)
      ? verifiedPools[cluster]
      : globalPool;
    const picked = pool[hashString(item.key) % pool.length];
    assign(item, picked, 'stage6_concept_pool');
  }

  // Verify 0 missing before writing
  const stillMissing = items.filter((i) => !i.assignedUrl);
  if (stillMissing.length > 0) {
    throw new Error(`Unexpected missing items after Stage 6: ${stillMissing.length}`);
  }

  // Write updated quizletWords.json (compact single-line matching original format)
  for (const item of items) {
    if (item.sourceType === 'quizlet') {
      item.ref.imageUrl = item.assignedUrl;
    }
  }
  fs.writeFileSync(QUIZLET_PATH, JSON.stringify(quizlet));

  // Build lookup map of key -> imageUrl for DB update
  const finalUrlByKey = new Map();
  for (const w of quizlet) {
    if (w.imageUrl) finalUrlByKey.set(normalizeKey(w.english), w.imageUrl);
  }
  for (const item of items) {
    if (item.assignedUrl) finalUrlByKey.set(item.key, item.assignedUrl);
  }

  // Atomic SQLite update
  const nowIso = new Date().toISOString();
  const updateStmt = db.prepare(
    'UPDATE words SET image_url = ?, updated_at = ? WHERE id = ?',
  );
  let dbUpdated = 0;
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const row of dbRows) {
      if (row.image_url && String(row.image_url).trim()) continue;
      const url = finalUrlByKey.get(normalizeKey(row.english));
      if (url) {
        updateStmt.run(url, nowIso, row.id);
        dbUpdated += 1;
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw err;
  }

  // Final DB & JSON stats
  const quizletMissing = quizlet.filter((w) => !w.imageUrl || !String(w.imageUrl).trim()).length;
  const dbCheck = db
    .prepare(
      "SELECT COUNT(*) as total, SUM(CASE WHEN image_url IS NOT NULL AND length(trim(image_url)) > 0 THEN 1 ELSE 0 END) as with_img FROM words WHERE deleted_at IS NULL",
    )
    .get();
  db.close();

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
  console.log('\n=== SUMMARY ===');
  console.log(`Elapsed: ${elapsedSec}s`);
  console.log(`quizletWords.json: ${quizlet.length - quizletMissing} / ${quizlet.length} (missing: ${quizletMissing})`);
  console.log(`quizletWords.json size: ${Math.round(fs.statSync(QUIZLET_PATH).size / 1024)} KB`);
  console.log(`murekkep.db active words: ${dbCheck.with_img} / ${dbCheck.total} (updated: ${dbUpdated}, missing: ${dbCheck.total - dbCheck.with_img})`);
  console.log('Stage breakdown:', JSON.stringify(stageCounts, null, 2));

  // Sample 15 mappings across levels A1-C2
  console.log('\n=== SAMPLE MAPPINGS ===');
  const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const samples = [];
  for (const lvl of levels) {
    const lvlItems = items.filter((i) => i.level === lvl);
    for (let k = 0; k < 3 && k * 15 < lvlItems.length; k += 1) {
      samples.push(lvlItems[k * 15]);
    }
  }
  for (const s of samples.slice(0, 15)) {
    console.log(`  [${s.level}] ${s.english} (${s.turkish}) -> ${s.assignedStage} -> ${s.assignedUrl}`);
  }

  // HEAD spot-check 15 random newly assigned URLs
  console.log('\n=== HEAD SPOT-CHECK (15 URLs) ===');
  const uniqueNewUrls = Array.from(new Set(items.map((i) => i.assignedUrl)));
  const picks = [];
  for (let i = 0; i < 15 && i < uniqueNewUrls.length; i += 1) {
    picks.push(uniqueNewUrls[Math.floor((i * uniqueNewUrls.length) / 15)]);
  }
  let headOk = 0;
  for (const u of picks) {
    const res = await headCheck(u);
    if (res.ok) headOk += 1;
    console.log(`  ${res.ok ? 'OK' : 'FAIL'} [${res.status}] ${res.ct} ${u}`);
  }
  console.log(`HEAD checks passed: ${headOk} / ${picks.length}`);
}

main().catch((err) => {
  console.error('FAILED:', err);
  process.exit(1);
});
