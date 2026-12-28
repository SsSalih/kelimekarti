import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { createBackupService } from './backup.mjs';
import { createChangeTracker } from './changes.mjs';
import {
  createRateLimiter,
  isAllowedHost,
  isAllowedOrigin,
  keysMatch,
  parseHostList,
  parseOriginList,
} from './security.mjs';
import { pruneTtsCache } from './ttsCache.mjs';
import { createWordImageService } from './wordImageService.mjs';

const PORT = Number.parseInt(process.env.PORT || '8080', 10);
const DB_PATH = path.resolve(process.cwd(), process.env.DB_PATH || './data/murekkep.db');
/** Long enough for one paragraph of a story. */
const MAX_TTS_CHARS = 700;
const TTS_CACHE_DIR = path.join(path.dirname(DB_PATH), 'tts-cache');
const DIST_DIR = path.resolve(process.cwd(), process.env.DIST_DIR || './dist');
const API_KEY = (process.env.MUREKKEP_API_KEY || '').trim();
const ALLOWED_ORIGINS = parseOriginList(process.env.MUREKKEP_ALLOWED_ORIGINS);
const ALLOWED_HOSTS = parseHostList(process.env.MUREKKEP_ALLOWED_HOSTS, ALLOWED_ORIGINS);
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(DB_PATH), 'yedekler'));
/** A second folder, best on another disk or a synced drive, that gets a copy of every backup. */
const BACKUP_COPY_DIR = (process.env.BACKUP_COPY_DIR || '').trim();
const PIXABAY_API_KEY = (process.env.PIXABAY_API_KEY || '').trim();
const PEXELS_API_KEY = (process.env.PEXELS_API_KEY || '').trim();
const MAX_BODY_BYTES = 25 * 1024 * 1024;
const MAX_TTS_CACHE_BYTES = 300 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
/** Speech and pictures are fetched from outside services; a person never needs more than this. */
const allowMediaRequest = createRateLimiter({ limit: 300, windowMs: 60_000 });
/** Slows down guessing the API key. */
const allowFailedLogin = createRateLimiter({ limit: 30, windowMs: 60_000 });

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  'img-src * data: blob:',
  'media-src * data: blob:',
  'connect-src *',
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });

const wordImageService = createWordImageService({
  dbPath: DB_PATH,
  pixabayApiKey: PIXABAY_API_KEY,
  pexelsApiKey: PEXELS_API_KEY,
});
wordImageService.cleanupLegacyDiskCache(path.join(path.dirname(DB_PATH), 'image-cache'));

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS words (
    id TEXT PRIMARY KEY,
    english TEXT NOT NULL,
    turkish TEXT NOT NULL,
    phonetic TEXT,
    example_sentence TEXT,
    example_translation TEXT,
    mnemonic TEXT,
    level TEXT,
    word_type TEXT,
    image_url TEXT,
    visual_motif TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'new',
    strength INTEGER NOT NULL DEFAULT 100,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    last_reviewed_at TEXT,
    next_review_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    in_notebook INTEGER NOT NULL DEFAULT 0,
    notebook_added_at TEXT,
    mastery_count INTEGER NOT NULL DEFAULT 0,
    last_mastery_at TEXT,
    srs_interval_days INTEGER NOT NULL DEFAULT 0,
    srs_ease_factor REAL NOT NULL DEFAULT 2.5,
    srs_repetitions INTEGER NOT NULL DEFAULT 0,
    learn_list_at TEXT,
    lists_updated_at TEXT,
    progress_updated_at TEXT
  );

  CREATE TABLE IF NOT EXISTS review_logs (
    id TEXT PRIMARY KEY,
    word_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    user_answer TEXT NOT NULL DEFAULT '',
    result TEXT NOT NULL,
    hint_count INTEGER NOT NULL DEFAULT 0,
    response_ms INTEGER NOT NULL DEFAULT 0,
    reviewed_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_words_updated_at ON words (updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_review_logs_reviewed_at ON review_logs (reviewed_at DESC);

  CREATE TABLE IF NOT EXISTS grammar_progress (
    rule_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'new',
    strength INTEGER NOT NULL DEFAULT 100,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    last_reviewed_at TEXT,
    lesson_read_at TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

// Idempotent schema migrations for existing SQLite databases
try {
  db.exec('ALTER TABLE words ADD COLUMN level TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN image_url TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN word_type TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN visual_motif TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN in_notebook INTEGER NOT NULL DEFAULT 0;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN notebook_added_at TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN mastery_count INTEGER NOT NULL DEFAULT 0;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN last_mastery_at TEXT;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN srs_interval_days INTEGER NOT NULL DEFAULT 0;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN srs_ease_factor REAL NOT NULL DEFAULT 2.5;');
} catch {
  // Column already exists
}
try {
  db.exec('ALTER TABLE words ADD COLUMN srs_repetitions INTEGER NOT NULL DEFAULT 0;');
} catch {
  // Column already exists
}

for (const column of ['learn_list_at', 'lists_updated_at', 'progress_updated_at']) {
  try {
    db.exec(`ALTER TABLE words ADD COLUMN ${column} TEXT;`);
  } catch {
    // Column already exists
  }
}

const changes = createChangeTracker(db);
const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const selectAllWordsStmt = db.prepare('SELECT * FROM words ORDER BY created_at DESC');
const selectAllLogsStmt = db.prepare('SELECT * FROM review_logs ORDER BY reviewed_at DESC');
const selectWordUpdatedStmt = db.prepare('SELECT * FROM words WHERE id = ?');
const countWordsStmt = db.prepare('SELECT COUNT(*) AS count FROM words WHERE deleted_at IS NULL');
const countLogsStmt = db.prepare('SELECT COUNT(*) AS count FROM review_logs');
const selectAllGrammarStmt = db.prepare('SELECT * FROM grammar_progress ORDER BY rule_id ASC');
const selectGrammarUpdatedStmt = db.prepare('SELECT updated_at FROM grammar_progress WHERE rule_id = ?');
const countGrammarStmt = db.prepare('SELECT COUNT(*) AS count FROM grammar_progress');
const upsertGrammarStmt = db.prepare(`
  INSERT INTO grammar_progress (
    rule_id, status, strength, correct_count, wrong_count, streak,
    last_reviewed_at, lesson_read_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(rule_id) DO UPDATE SET
    status = excluded.status,
    strength = excluded.strength,
    correct_count = excluded.correct_count,
    wrong_count = excluded.wrong_count,
    streak = excluded.streak,
    last_reviewed_at = excluded.last_reviewed_at,
    lesson_read_at = excluded.lesson_read_at,
    updated_at = excluded.updated_at
`);
const selectAppMetaStmt = db.prepare('SELECT value, updated_at FROM app_meta WHERE key = ?');
const upsertAppMetaStmt = db.prepare(`
  INSERT INTO app_meta (key, value, updated_at)
  VALUES (?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    value = excluded.value,
    updated_at = excluded.updated_at
`);
const VALID_GRAMMAR_STATUSES = new Set(['new', 'learning', 'mastered']);

const upsertWordStmt = db.prepare(`
  INSERT INTO words (
    id, english, turkish, phonetic, example_sentence, example_translation,
    mnemonic, level, word_type, image_url, visual_motif, tags, status, strength, correct_count, wrong_count, streak,
    last_reviewed_at, next_review_at, created_at, updated_at, deleted_at, in_notebook, notebook_added_at, mastery_count, last_mastery_at,
    srs_interval_days, srs_ease_factor, srs_repetitions, learn_list_at, lists_updated_at, progress_updated_at
  ) VALUES (
    ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?
  )
  ON CONFLICT(id) DO UPDATE SET
    english = excluded.english,
    turkish = excluded.turkish,
    phonetic = excluded.phonetic,
    example_sentence = excluded.example_sentence,
    example_translation = excluded.example_translation,
    mnemonic = excluded.mnemonic,
    level = excluded.level,
    word_type = excluded.word_type,
    image_url = excluded.image_url,
    visual_motif = excluded.visual_motif,
    tags = excluded.tags,
    status = excluded.status,
    strength = excluded.strength,
    correct_count = excluded.correct_count,
    wrong_count = excluded.wrong_count,
    streak = excluded.streak,
    last_reviewed_at = excluded.last_reviewed_at,
    next_review_at = excluded.next_review_at,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at,
    deleted_at = excluded.deleted_at,
    in_notebook = excluded.in_notebook,
    notebook_added_at = excluded.notebook_added_at,
    mastery_count = excluded.mastery_count,
    last_mastery_at = excluded.last_mastery_at,
    srs_interval_days = excluded.srs_interval_days,
    srs_ease_factor = excluded.srs_ease_factor,
    srs_repetitions = excluded.srs_repetitions,
    learn_list_at = excluded.learn_list_at,
    lists_updated_at = excluded.lists_updated_at,
    progress_updated_at = excluded.progress_updated_at
`);

const insertLogStmt = db.prepare(`
  INSERT OR IGNORE INTO review_logs (
    id, word_id, mode, user_answer, result, hint_count, response_ms, reviewed_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

const VALID_STATUSES = new Set(['new', 'learning', 'known']);
const VALID_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const VALID_WORD_TYPES = new Set(['term', 'adjective', 'verb', 'adverb', 'connector', 'phrase']);
const VALID_MODES = new Set(['classic', 'sticky', 'sprint', 'decay_refresh']);
const VALID_RESULTS = new Set(['exact', 'close', 'wrong', 'skipped']);

/** A card without a photo has the text 'none' there. */
function hasPicture(imageUrl) {
  const url = String(imageUrl ?? '').trim();
  return url !== '' && url !== 'none';
}

function parseTs(value) {
  if (!value || typeof value !== 'string') return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

const LIST_FIELDS = ['inNotebook', 'notebookAddedAt', 'learnListAt', 'listsUpdatedAt'];
const PROGRESS_FIELDS = [
  'status',
  'strength',
  'correctCount',
  'wrongCount',
  'streak',
  'lastReviewedAt',
  'nextReviewAt',
  'masteryCount',
  'lastMasteryAt',
  'srsIntervalDays',
  'srsEaseFactor',
  'srsRepetitions',
  'progressUpdatedAt',
];

/**
 * Same rule as mergeWordCopies in src/lib/wordState.ts: the newer copy wins, but the user's lists
 * and the progress come from whichever copy changed those last.
 */
function mergeWordCopies(a, b) {
  const latest = (...values) => Math.max(0, ...values.map(parseTs));
  const listsTime = (w) => latest(w.listsUpdatedAt, w.notebookAddedAt, w.learnListAt);
  const progressTime = (w) => latest(w.progressUpdatedAt, w.lastReviewedAt, w.lastMasteryAt);
  const [newer, older] = parseTs(a.updatedAt) > parseTs(b.updatedAt) ? [a, b] : [b, a];
  const merged = { ...newer };
  if (listsTime(older) > listsTime(newer)) for (const f of LIST_FIELDS) merged[f] = older[f];
  if (progressTime(older) > progressTime(newer)) for (const f of PROGRESS_FIELDS) merged[f] = older[f];
  return merged;
}

function rowToWord(row) {
  let tags = [];
  if (typeof row.tags === 'string') {
    try {
      const parsed = JSON.parse(row.tags);
      if (Array.isArray(parsed)) {
        tags = parsed.filter((t) => typeof t === 'string');
      }
    } catch {
      tags = [];
    }
  }

  return {
    id: row.id,
    english: row.english,
    turkish: row.turkish,
    phonetic: row.phonetic ?? undefined,
    exampleSentence: row.example_sentence ?? undefined,
    exampleTranslation: row.example_translation ?? undefined,
    mnemonic: row.mnemonic ?? undefined,
    level: VALID_LEVELS.has(row.level) ? row.level : undefined,
    wordType: VALID_WORD_TYPES.has(row.word_type) ? row.word_type : undefined,
    imageUrl:
      typeof row.image_url === 'string' && row.image_url.trim()
        ? row.image_url.trim()
        : undefined,
    visualMotif:
      typeof row.visual_motif === 'string' && row.visual_motif.trim()
        ? row.visual_motif.trim()
        : undefined,
    tags,
    status: VALID_STATUSES.has(row.status) ? row.status : 'new',
    strength: Number(row.strength ?? 100),
    correctCount: Number(row.correct_count ?? 0),
    wrongCount: Number(row.wrong_count ?? 0),
    streak: Number(row.streak ?? 0),
    lastReviewedAt: row.last_reviewed_at ?? null,
    nextReviewAt: row.next_review_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at ?? null,
    inNotebook: Boolean(row.in_notebook),
    notebookAddedAt: row.notebook_added_at ?? null,
    learnListAt: row.learn_list_at ?? null,
    listsUpdatedAt: row.lists_updated_at ?? null,
    progressUpdatedAt: row.progress_updated_at ?? null,
    masteryCount: Number.isFinite(Number(row.mastery_count)) ? Math.max(0, Number(row.mastery_count)) : 0,
    lastMasteryAt: row.last_mastery_at ?? null,
    srsIntervalDays: Number.isFinite(Number(row.srs_interval_days))
      ? Math.max(0, Number(row.srs_interval_days))
      : 0,
    srsEaseFactor: Number.isFinite(Number(row.srs_ease_factor))
      ? Number(row.srs_ease_factor)
      : 2.5,
    srsRepetitions: Number.isFinite(Number(row.srs_repetitions))
      ? Math.max(0, Number(row.srs_repetitions))
      : 0,
  };
}

function rowToLog(row) {
  return {
    id: row.id,
    wordId: row.word_id,
    mode: VALID_MODES.has(row.mode) ? row.mode : 'classic',
    userAnswer: row.user_answer ?? '',
    result: VALID_RESULTS.has(row.result) ? row.result : 'wrong',
    hintCount: Number(row.hint_count ?? 0),
    responseMs: Number(row.response_ms ?? 0),
    reviewedAt: row.reviewed_at,
  };
}

function setCorsHeaders(res) {
  const origin = res.req?.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (!origin || !isAllowedOrigin(origin, res.req.headers.host, ALLOWED_ORIGINS)) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Api-Key');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const sendPlain = () => {
    res.writeHead(statusCode, headers);
    res.end(body);
  };
  if (body.length < 2048 || !/\bgzip\b/.test(res.req?.headers['accept-encoding'] ?? '')) {
    sendPlain();
    return;
  }
  res.setHeader('Vary', 'Origin, Accept-Encoding');
  gzip(body).then((packed) => {
    res.writeHead(statusCode, { ...headers, 'Content-Encoding': 'gzip' });
    res.end(packed);
  }, sendPlain);
}

function isAuthorized(req) {
  if (!API_KEY) return true;
  const headerKey = req.headers['x-api-key'];
  if (keysMatch(headerKey, API_KEY)) {
    return true;
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return keysMatch(auth.slice(7), API_KEY);
  }
  return false;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        // The rest is read and dropped, so the sender still receives the answer
        chunks.length = 0;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (total > MAX_BODY_BYTES) return;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        let data = Buffer.concat(chunks);
        if (req.headers['content-type'] === 'application/gzip') {
          data = await gunzip(data, { maxOutputLength: MAX_UNPACKED_BYTES });
        }
        const text = data.toString('utf8');
        resolve(text.trim() ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function rowToGrammar(row) {
  return {
    ruleId: row.rule_id,
    status: VALID_GRAMMAR_STATUSES.has(row.status) ? row.status : 'new',
    strength: Number.isFinite(Number(row.strength)) ? Number(row.strength) : 100,
    correctCount: Number.isFinite(Number(row.correct_count)) ? Number(row.correct_count) : 0,
    wrongCount: Number.isFinite(Number(row.wrong_count)) ? Number(row.wrong_count) : 0,
    streak: Number.isFinite(Number(row.streak)) ? Number(row.streak) : 0,
    lastReviewedAt: row.last_reviewed_at ?? null,
    lessonReadAt: row.lesson_read_at ?? null,
    updatedAt: row.updated_at,
  };
}

/** Everything the server has, or only what a device at `position` does not have yet. */
function getCanonical(position = null, sentIds = []) {
  const delta = position ? changes.since(position, sentIds) : null;
  const words = (delta ? delta.words : selectAllWordsStmt.all()).map(rowToWord);
  const reviewLogs = (delta ? delta.logs : selectAllLogsStmt.all()).map(rowToLog);
  const grammarRows = selectAllGrammarStmt.all();
  const grammarProgress = {};
  for (const row of grammarRows) {
    grammarProgress[row.rule_id] = rowToGrammar(row);
  }

  let settings = null;
  let settingsUpdatedAt = null;
  const metaRow = selectAppMetaStmt.get('settings');
  if (metaRow && typeof metaRow.value === 'string') {
    try {
      const parsed = JSON.parse(metaRow.value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        settings = parsed;
        settingsUpdatedAt = metaRow.updated_at ?? null;
      }
    } catch {
      settings = null;
    }
  }

  return {
    words,
    reviewLogs,
    grammarProgress,
    settings,
    settingsUpdatedAt,
    cursor: changes.cursor(),
    ...(delta ? { delta: true, missingIds: delta.missingIds } : {}),
    serverTime: new Date().toISOString(),
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let filePath = path.resolve(DIST_DIR, relativePath);

  // Prevent path traversal outside DIST_DIR
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let stat = null;
  try {
    stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = fs.statSync(filePath);
    }
  } catch {
    // SPA fallback to index.html for extension-less routes or missing files
    filePath = path.join(DIST_DIR, 'index.html');
    try {
      stat = fs.statSync(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('dist/index.html not found. Run npm run build first.');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const relFromDist = path.relative(DIST_DIR, filePath).replace(/\\/g, '/');

  let cacheControl = 'public, max-age=3600';
  if (
    relFromDist === 'index.html' ||
    relFromDist === 'sw.js' ||
    relFromDist === 'manifest.webmanifest'
  ) {
    cacheControl = 'no-cache, no-store, must-revalidate';
  } else if (relFromDist.startsWith('assets/')) {
    cacheControl = 'public, max-age=31536000, immutable';
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...(ext === '.html' || relFromDist === 'index.html'
      ? { 'Content-Security-Policy': CONTENT_SECURITY_POLICY }
      : {}),
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

function splitTextIntoChunks(text, maxLen = 180) {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word.length > maxLen ? word.slice(0, maxLen) : word;
      continue;
    }
    if (current.length + 1 + word.length <= maxLen) {
      current += ` ${word}`;
    } else {
      chunks.push(current);
      current = word.length > maxLen ? word.slice(0, maxLen) : word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function sendAudioBuffer(res, buffer) {
  setCorsHeaders(res);
  res.writeHead(200, {
    'Content-Type': 'audio/mpeg',
    'Content-Length': buffer.length,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buffer);
}

function writeCacheAtomic(cachePath, buffer) {
  const tmpPath = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, cachePath);
}

async function fetchDictionaryAudio(word, accent) {
  const dictUrl = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`;
  const res = await fetch(dictUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;

  const data = await res.json();
  if (!Array.isArray(data) || !data[0] || !Array.isArray(data[0].phonetics)) {
    return null;
  }

  const urls = data[0].phonetics
    .map((p) => (p && typeof p.audio === 'string' ? p.audio.trim() : ''))
    .filter((u) => u.startsWith('http') && u.toLowerCase().endsWith('.mp3'));

  if (urls.length === 0) return null;

  const preferred =
    accent === 'en-GB'
      ? urls.find((u) => /(-uk|\/uk|-gb|\/gb)/i.test(u))
      : urls.find((u) => /(-us|\/us)/i.test(u));
  const chosenUrl = preferred || urls[0];

  const audioRes = await fetch(chosenUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(5000),
  });
  if (!audioRes.ok) return null;

  const buf = Buffer.from(await audioRes.arrayBuffer());
  return buf.length > 500 ? buf : null;
}

async function fetchGoogleTtsAudio(text, accent) {
  const chunks = splitTextIntoChunks(text, 180);
  if (chunks.length === 0) return null;

  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(accent)}&q=${encodeURIComponent(chunk)}`;
      const res = await fetch(ttsUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 200 ? buf : null;
    }),
  );
  if (buffers.some((buf) => buf === null)) return null;

  return Buffer.concat(buffers);
}

/**
 * Asks both sources at once. A human recording is nicer, but nobody should wait for it: once the
 * spoken version is there, the recording only gets a moment longer.
 */
async function fetchSpeech(text, accent) {
  const spoken = fetchGoogleTtsAudio(text, accent).catch(() => null);
  if (!/^[a-z][a-z'-]{0,35}$/i.test(text)) return spoken;
  const recorded = fetchDictionaryAudio(text, accent).catch(() => null);
  const moment = spoken.then(() => new Promise((resolve) => setTimeout(resolve, 250, null)));
  return (await Promise.race([recorded, moment])) ?? (await spoken) ?? (await recorded);
}

function sendImageBuffer(res, buffer, contentType = 'image/jpeg', source = '') {
  setCorsHeaders(res);
  const headers = {
    'Content-Type': contentType,
    'Content-Length': buffer.length,
    'Cache-Control': 'public, max-age=604800',
    'X-Content-Type-Options': 'nosniff',
  };
  if (source) {
    headers['X-Image-Source'] = source;
  }
  res.writeHead(200, headers);
  res.end(buffer);
}

const backups = createBackupService({ db, dir: BACKUP_DIR, copyDir: BACKUP_COPY_DIR });

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || `127.0.0.1:${PORT}`;
  let url;
  try {
    url = new URL(req.url || '/', `http://${host}`);
  } catch {
    sendJson(res, 400, { error: 'Geçersiz istek adresi.' });
    return;
  }

  const pathname = url.pathname;

  // API Routes
  if (pathname.startsWith('/api/')) {
    if (!isAllowedHost(req.headers.host, ALLOWED_HOSTS)) {
      sendJson(res, 403, { error: 'Bu adresten gelen isteklere izin verilmiyor.' });
      return;
    }

    setCorsHeaders(res);

    if (!isAllowedOrigin(req.headers.origin, req.headers.host, ALLOWED_ORIGINS)) {
      sendJson(res, 403, { error: 'Bu siteden gelen isteklere izin verilmiyor.' });
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      // Numbers about the data are only for those who may read it
      if (!isAuthorized(req)) {
        sendJson(res, 200, { ok: true, app: 'murekkep', authRequired: true, authorized: false });
        return;
      }
      const wordsCount = Number(countWordsStmt.get()?.count ?? 0);
      const logsCount = Number(countLogsStmt.get()?.count ?? 0);
      const grammarCount = Number(countGrammarStmt.get()?.count ?? 0);
      sendJson(res, 200, {
        ok: true,
        app: 'murekkep',
        db: 'sqlite',
        wordsCount,
        logsCount,
        grammarCount,
        authRequired: Boolean(API_KEY),
        authorized: true,
        lastBackup: backups.latest(),
        serverTime: new Date().toISOString(),
      });
      return;
    }

    if (!isAuthorized(req)) {
      if (!allowFailedLogin(req.socket.remoteAddress)) {
        sendJson(res, 429, { error: 'Çok fazla hatalı deneme. Bir dakika sonra tekrar dene.' });
        return;
      }
      sendJson(res, 401, { error: 'API anahtarı geçersiz veya eksik.' });
      return;
    }

    if (
      (pathname === '/api/tts' || pathname.startsWith('/api/word-image')) &&
      !allowMediaRequest(req.socket.remoteAddress)
    ) {
      sendJson(res, 429, { error: 'Çok fazla istek. Bir dakika sonra tekrar dene.' });
      return;
    }

    if (pathname === '/api/word-image-search' && req.method === 'GET') {
      const rawWord = url.searchParams.get('word') || '';
      const rawQuery = url.searchParams.get('q') || rawWord;
      const cleanQuery = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 120);
      if (!cleanQuery) {
        sendJson(res, 400, { error: 'word veya q parametresi gerekli.' });
        return;
      }

      const wordType = (url.searchParams.get('type') || '').trim();
      const tags = (url.searchParams.get('tags') || '').trim();
      const motif = (url.searchParams.get('motif') || '').trim();
      const rawLimit = Number.parseInt(url.searchParams.get('limit') || '6', 10);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(8, rawLimit)) : 6;

      try {
        const results = await wordImageService.searchCandidates(
          {
            word: cleanQuery,
            turkish: (url.searchParams.get('tr') || '').trim(),
            wordType,
            tags,
            motif,
          },
          limit,
        );
        sendJson(res, 200, {
          ok: true,
          query: cleanQuery,
          results: results.map(({ url: imgUrl, title, source, width, height }) => ({
            url: imgUrl,
            title,
            source,
            width,
            height,
          })),
        });
      } catch (err) {
        console.error('GET /api/word-image-search failed:', err);
        sendJson(res, 500, { error: 'Görsel arama hatası.' });
      }
      return;
    }

    if (pathname === '/api/word-image' && req.method === 'GET') {
      const rawWord = url.searchParams.get('word') || '';
      const cleanWord = rawWord.trim().replace(/\s+/g, ' ').slice(0, 120);
      if (!cleanWord) {
        sendJson(res, 400, { error: 'word parametresi gerekli.' });
        return;
      }

      const turkish = (url.searchParams.get('tr') || '').trim();
      const wordType = (url.searchParams.get('type') || '').trim();
      const tags = (url.searchParams.get('tags') || '').trim();
      const motif = (url.searchParams.get('motif') || '').trim();
      const refresh = url.searchParams.get('refresh') === '1';

      try {
        const resolved = await wordImageService.resolveAndFetchImage(
          {
            word: cleanWord,
            turkish,
            wordType,
            tags,
            motif,
          },
          { refresh },
        );
        if (!resolved) {
          sendJson(res, 404, { error: 'Görsel bulunamadı.' });
          return;
        }
        sendImageBuffer(res, resolved.buffer, resolved.contentType, resolved.source);
      } catch (err) {
        console.error('GET /api/word-image failed:', err);
        sendJson(res, 500, { error: 'Görsel yükleme hatası.' });
      }
      return;
    }

    if (pathname === '/api/tts' && req.method === 'GET') {
      const rawText = url.searchParams.get('text') || '';
      const cleanText = rawText.trim().replace(/\s+/g, ' ').slice(0, MAX_TTS_CHARS);
      if (!cleanText) {
        sendJson(res, 400, { error: 'text parametresi gerekli.' });
        return;
      }

      const rawAccent = url.searchParams.get('accent');
      const accent = rawAccent === 'en-GB' ? 'en-GB' : 'en-US';
      const cacheKey = crypto
        .createHash('sha1')
        .update(`${accent}|${cleanText.toLowerCase()}`)
        .digest('hex');
      const cachePath = path.join(TTS_CACHE_DIR, `${cacheKey}.mp3`);

      try {
        const stat = fs.statSync(cachePath);
        if (stat.isFile() && stat.size > 200) {
          setCorsHeaders(res);
          res.writeHead(200, {
            'Content-Type': 'audio/mpeg',
            'Content-Length': stat.size,
            'Cache-Control': 'public, max-age=31536000, immutable',
            'X-Content-Type-Options': 'nosniff',
          });
          const usedAt = new Date();
          fs.utimes(cachePath, usedAt, usedAt, () => {});
          fs.createReadStream(cachePath).pipe(res);
          return;
        }
      } catch {
        // Cache miss
      }

      const audioBuffer = await fetchSpeech(cleanText, accent);

      if (!audioBuffer) {
        sendJson(res, 503, { error: 'TTS kaynağına ulaşılamadı.' });
        return;
      }

      try {
        writeCacheAtomic(cachePath, audioBuffer);
      } catch {
        // Still return audio even if disk write fails
      }

      sendAudioBuffer(res, audioBuffer);
      return;
    }

    if (pathname === '/api/sync' && req.method === 'GET') {
      try {
        sendJson(res, 200, getCanonical());
      } catch (err) {
        console.error('GET /api/sync failed:', err);
        sendJson(res, 500, { error: 'Veritabanı okuma hatası.' });
      }
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'İstek boyutu çok büyük (maks. 25 MB).' });
          return;
        }
        sendJson(res, 400, { error: 'Geçersiz JSON gövdesi.' });
        return;
      }

      // A device with a cursor sends only its changes, so an outdated cursor needs a full sync
      const position = changes.parse(body?.cursor);
      if (body?.cursor && !position) {
        sendJson(res, 200, { resync: true });
        return;
      }

      const incomingWords = Array.isArray(body?.words) ? body.words : [];
      const incomingLogs = Array.isArray(body?.reviewLogs) ? body.reviewLogs : [];
      const incomingGrammar =
        body?.grammarProgress &&
        typeof body.grammarProgress === 'object' &&
        !Array.isArray(body.grammarProgress)
          ? body.grammarProgress
          : null;
      const incomingSettings =
        body?.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)
          ? body.settings
          : null;
      const incomingSettingsUpdatedAt =
        typeof body?.settingsUpdatedAt === 'string' && parseTs(body.settingsUpdatedAt) > 0
          ? body.settingsUpdatedAt
          : null;
      const nowIso = new Date().toISOString();

      try {
        db.exec('BEGIN IMMEDIATE;');

        // Guard against fresh clients auto-seeding duplicate UUIDs for already-existing active words
        const existingActiveByKey = new Map();
        for (const row of selectAllWordsStmt.all()) {
          if (row.deleted_at) continue;
          const k = String(row.english || '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ');
          if (k && !existingActiveByKey.has(k)) {
            existingActiveByKey.set(k, row);
          }
        }

        const mergeDupStmt = db.prepare(`
          UPDATE words SET
            tags = ?,
            status = ?,
            strength = ?,
            correct_count = ?,
            wrong_count = ?,
            streak = ?,
            mastery_count = ?,
            last_mastery_at = ?,
            last_reviewed_at = ?,
            in_notebook = ?,
            notebook_added_at = ?,
            learn_list_at = ?,
            lists_updated_at = ?,
            progress_updated_at = ?,
            updated_at = ?
          WHERE id = ?
        `);

        for (const sent of incomingWords) {
          let w = sent;
          if (!w || typeof w.id !== 'string' || !w.id.trim()) continue;
          if (typeof w.english !== 'string' || typeof w.turkish !== 'string') continue;

          const incomingUpdatedAt =
            typeof w.updatedAt === 'string' && parseTs(w.updatedAt) > 0
              ? w.updatedAt
              : nowIso;
          const existing = selectWordUpdatedStmt.get(w.id);

          if (!existing && !w.deletedAt) {
            const enKey = w.english.trim().toLowerCase().replace(/\s+/g, ' ');
            const sameWord = enKey ? existingActiveByKey.get(enKey) : null;
            if (sameWord) {
              const incomingHasProgress =
                w.status === 'known' ||
                Number(w.correctCount || 0) > 0 ||
                Number(w.wrongCount || 0) > 0 ||
                Boolean(w.inNotebook) ||
                Number(w.masteryCount || 0) > 0;
              if (!incomingHasProgress) {
                continue;
              }
              let existingTags = [];
              try {
                const p = JSON.parse(sameWord.tags || '[]');
                if (Array.isArray(p)) existingTags = p.filter((t) => typeof t === 'string');
              } catch {
                existingTags = [];
              }
              const mergedTags = Array.from(
                new Set([
                  ...existingTags,
                  ...(Array.isArray(w.tags) ? w.tags.filter((t) => typeof t === 'string') : []),
                ]),
              );
              const nextStatus =
                sameWord.status === 'known' || w.status === 'known'
                  ? 'known'
                  : VALID_STATUSES.has(w.status)
                    ? w.status
                    : sameWord.status;
              const nextInNotebook = sameWord.in_notebook || w.inNotebook ? 1 : 0;
              const nextLearnListAt =
                nextStatus === 'known'
                  ? null
                  : sameWord.learn_list_at ||
                    (typeof w.learnListAt === 'string' ? w.learnListAt : null);
              const nextNotebookAt =
                nextInNotebook === 1
                  ? sameWord.notebook_added_at ||
                    (typeof w.notebookAddedAt === 'string' ? w.notebookAddedAt : nowIso)
                  : null;
              mergeDupStmt.run(
                JSON.stringify(mergedTags),
                nextStatus,
                Math.max(Number(sameWord.strength || 0), Number(w.strength || 0)),
                Math.max(Number(sameWord.correct_count || 0), Number(w.correctCount || 0)),
                Math.max(Number(sameWord.wrong_count || 0), Number(w.wrongCount || 0)),
                Math.max(Number(sameWord.streak || 0), Number(w.streak || 0)),
                Math.max(Number(sameWord.mastery_count || 0), Number(w.masteryCount || 0)),
                sameWord.last_mastery_at || (typeof w.lastMasteryAt === 'string' ? w.lastMasteryAt : null),
                sameWord.last_reviewed_at || (typeof w.lastReviewedAt === 'string' ? w.lastReviewedAt : null),
                nextInNotebook,
                nextNotebookAt,
                nextLearnListAt,
                nowIso,
                nowIso,
                incomingUpdatedAt,
                sameWord.id,
              );
              continue;
            }
          }

          const stored = existing ? rowToWord(existing) : null;
          const incoming = { ...w, updatedAt: incomingUpdatedAt };
          if (stored) w = mergeWordCopies(incoming, stored);
          const listsOrProgressChanged =
            stored &&
            [...LIST_FIELDS, ...PROGRESS_FIELDS].some((f) => (w[f] ?? null) !== (stored[f] ?? null));

          if (
            !stored ||
            parseTs(incomingUpdatedAt) > parseTs(stored.updatedAt) ||
            listsOrProgressChanged
          ) {
            const rowUpdatedAt = stored ? w.updatedAt : incomingUpdatedAt;
            const tagsJson = JSON.stringify(
              Array.isArray(w.tags) ? w.tags.filter((t) => typeof t === 'string') : [],
            );
            const status = VALID_STATUSES.has(w.status) ? w.status : 'new';
            const createdAt =
              typeof w.createdAt === 'string' && parseTs(w.createdAt) > 0
                ? w.createdAt
                : rowUpdatedAt;
            const enKey = w.english.trim().toLowerCase().replace(/\s+/g, ' ');
            const finalInNotebook = w.inNotebook ? 1 : 0;
            const finalNotebookAt =
              finalInNotebook === 1 && typeof w.notebookAddedAt === 'string'
                ? w.notebookAddedAt
                : null;

            upsertWordStmt.run(
              w.id,
              w.english,
              w.turkish,
              typeof w.phonetic === 'string' && w.phonetic.trim() ? w.phonetic : null,
              typeof w.exampleSentence === 'string' && w.exampleSentence.trim()
                ? w.exampleSentence
                : null,
              typeof w.exampleTranslation === 'string' && w.exampleTranslation.trim()
                ? w.exampleTranslation
                : null,
              typeof w.mnemonic === 'string' && w.mnemonic.trim() ? w.mnemonic : null,
              VALID_LEVELS.has(w.level) ? w.level : null,
              VALID_WORD_TYPES.has(w.wordType) ? w.wordType : null,
              typeof w.imageUrl === 'string' && w.imageUrl.trim() ? w.imageUrl.trim() : null,
              typeof w.visualMotif === 'string' && w.visualMotif.trim() ? w.visualMotif.trim() : null,
              tagsJson,
              status,
              Number.isFinite(Number(w.strength)) ? Number(w.strength) : 100,
              Number.isFinite(Number(w.correctCount)) ? Number(w.correctCount) : 0,
              Number.isFinite(Number(w.wrongCount)) ? Number(w.wrongCount) : 0,
              Number.isFinite(Number(w.streak)) ? Number(w.streak) : 0,
              typeof w.lastReviewedAt === 'string' ? w.lastReviewedAt : null,
              typeof w.nextReviewAt === 'string' ? w.nextReviewAt : null,
              createdAt,
              rowUpdatedAt,
              typeof w.deletedAt === 'string' ? w.deletedAt : null,
              finalInNotebook,
              finalNotebookAt,
              Number.isFinite(Number(w.masteryCount)) ? Math.max(0, Math.round(Number(w.masteryCount))) : 0,
              typeof w.lastMasteryAt === 'string' ? w.lastMasteryAt : null,
              Number.isFinite(Number(w.srsIntervalDays)) ? Math.max(0, Math.round(Number(w.srsIntervalDays))) : 0,
              Number.isFinite(Number(w.srsEaseFactor)) ? Number(w.srsEaseFactor) : 2.5,
              Number.isFinite(Number(w.srsRepetitions)) ? Math.max(0, Math.round(Number(w.srsRepetitions))) : 0,
              typeof w.learnListAt === 'string' && status !== 'known' ? w.learnListAt : null,
              typeof w.listsUpdatedAt === 'string' ? w.listsUpdatedAt : null,
              typeof w.progressUpdatedAt === 'string' ? w.progressUpdatedAt : null,
            );
            if (!w.deletedAt && enKey) {
              existingActiveByKey.set(enKey, {
                id: w.id,
                tags: tagsJson,
                status,
                strength: Number(w.strength ?? 100),
                correct_count: Number(w.correctCount ?? 0),
                wrong_count: Number(w.wrongCount ?? 0),
                streak: Number(w.streak ?? 0),
                mastery_count: Number(w.masteryCount ?? 0),
                last_mastery_at: typeof w.lastMasteryAt === 'string' ? w.lastMasteryAt : null,
                last_reviewed_at: typeof w.lastReviewedAt === 'string' ? w.lastReviewedAt : null,
                in_notebook: finalInNotebook,
                notebook_added_at: finalNotebookAt,
                learn_list_at: typeof w.learnListAt === 'string' ? w.learnListAt : null,
              });
            }
          }
        }

        for (const l of incomingLogs) {
          if (!l || typeof l.id !== 'string' || !l.id.trim()) continue;
          if (typeof l.wordId !== 'string' || !l.wordId.trim()) continue;

          const mode = VALID_MODES.has(l.mode) ? l.mode : 'classic';
          const result = VALID_RESULTS.has(l.result) ? l.result : 'wrong';
          const reviewedAt =
            typeof l.reviewedAt === 'string' && parseTs(l.reviewedAt) > 0
              ? l.reviewedAt
              : nowIso;

          insertLogStmt.run(
            l.id,
            l.wordId,
            mode,
            typeof l.userAnswer === 'string' ? l.userAnswer : '',
            result,
            Number.isFinite(Number(l.hintCount)) ? Number(l.hintCount) : 0,
            Number.isFinite(Number(l.responseMs)) ? Number(l.responseMs) : 0,
            reviewedAt,
          );
        }

        if (incomingGrammar) {
          for (const [key, g] of Object.entries(incomingGrammar)) {
            if (!g || typeof g !== 'object') continue;
            const ruleId =
              typeof g.ruleId === 'string' && g.ruleId.trim() ? g.ruleId.trim() : key.trim();
            if (!ruleId) continue;

            const updatedAt =
              typeof g.updatedAt === 'string' && parseTs(g.updatedAt) > 0
                ? g.updatedAt
                : nowIso;
            const existingGrammar = selectGrammarUpdatedStmt.get(ruleId);
            if (!existingGrammar || parseTs(updatedAt) > parseTs(existingGrammar.updated_at)) {
              const status = VALID_GRAMMAR_STATUSES.has(g.status) ? g.status : 'new';
              upsertGrammarStmt.run(
                ruleId,
                status,
                Number.isFinite(Number(g.strength)) ? Math.min(100, Math.max(0, Number(g.strength))) : 100,
                Number.isFinite(Number(g.correctCount)) ? Math.max(0, Math.round(Number(g.correctCount))) : 0,
                Number.isFinite(Number(g.wrongCount)) ? Math.max(0, Math.round(Number(g.wrongCount))) : 0,
                Number.isFinite(Number(g.streak)) ? Math.max(0, Math.round(Number(g.streak))) : 0,
                typeof g.lastReviewedAt === 'string' ? g.lastReviewedAt : null,
                typeof g.lessonReadAt === 'string' ? g.lessonReadAt : null,
                updatedAt,
              );
            }
          }
        }

        if (incomingSettings && incomingSettingsUpdatedAt) {
          const existingMeta = selectAppMetaStmt.get('settings');
          if (!existingMeta || parseTs(incomingSettingsUpdatedAt) > parseTs(existingMeta.updated_at)) {
            upsertAppMetaStmt.run(
              'settings',
              JSON.stringify(incomingSettings),
              incomingSettingsUpdatedAt,
            );
          }
        }

        db.exec('COMMIT;');
        const sentIds = incomingWords.map((w) => w?.id).filter((id) => typeof id === 'string');
        sendJson(res, 200, getCanonical(position, sentIds));
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore rollback error
        }
        console.error('POST /api/sync failed:', err);
        sendJson(res, 500, { error: 'Veritabanı senkronizasyon hatası.' });
      }
      return;
    }

    if (pathname === '/api/deduplicate' && req.method === 'POST') {
      try {
        backups.runBefore('birlestirme');
        const nowIso = new Date().toISOString();
        const activeRows = selectAllWordsStmt.all().filter((r) => !r.deleted_at);
        const groups = new Map();
        for (const row of activeRows) {
          const key = String(row.english || '')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ');
          if (!key) continue;
          const list = groups.get(key) || [];
          list.push(row);
          groups.set(key, list);
        }

        const scoreRow = (r) => {
          let score = 0;
          if (r.status === 'known') score += 1000;
          else if (r.status === 'learning') score += 500;
          score +=
            (Math.max(0, Number(r.correct_count || 0)) +
              Math.max(0, Number(r.mastery_count || 0)) * 3 +
              Math.max(0, Number(r.srs_repetitions || 0)) * 2) *
            10;
          if (r.in_notebook) score += 120;
          if (hasPicture(r.image_url)) score += 40;
          if (r.example_sentence && String(r.example_sentence).trim()) score += 20;
          if (r.mnemonic && String(r.mnemonic).trim()) score += 15;
          if (r.phonetic && String(r.phonetic).trim()) score += 10;
          if (r.level) score += 10;
          if (r.word_type) score += 5;
          return score;
        };

        const softDeleteStmt = db.prepare(
          'UPDATE words SET deleted_at = ?, updated_at = ? WHERE id = ?',
        );
        const updateWinnerStmt = db.prepare(`
          UPDATE words SET
            tags = ?,
            in_notebook = ?,
            notebook_added_at = ?,
            learn_list_at = ?,
            lists_updated_at = ?,
            image_url = ?,
            visual_motif = ?,
            example_sentence = ?,
            example_translation = ?,
            mnemonic = ?,
            phonetic = ?,
            level = ?,
            word_type = ?,
            updated_at = ?
          WHERE id = ?
        `);

        let removedCount = 0;
        db.exec('BEGIN IMMEDIATE;');

        for (const group of groups.values()) {
          if (group.length <= 1) continue;
          group.sort((a, b) => {
            const diff = scoreRow(b) - scoreRow(a);
            if (diff !== 0) return diff;
            const cDiff = parseTs(a.created_at) - parseTs(b.created_at);
            if (cDiff !== 0) return cDiff;
            return String(a.id).localeCompare(String(b.id));
          });

          const winner = group[0];
          const losers = group.slice(1);

          let tagsArr = [];
          try {
            const parsed = JSON.parse(winner.tags || '[]');
            if (Array.isArray(parsed)) tagsArr = parsed.filter((t) => typeof t === 'string');
          } catch {
            tagsArr = [];
          }
          const tagSet = new Set(tagsArr);
          let inNotebook = Boolean(winner.in_notebook);
          let notebookAddedAt = winner.notebook_added_at || null;
          let learnListAt = winner.learn_list_at || null;
          let imageUrl = winner.image_url || null;
          let visualMotif = winner.visual_motif || null;
          let exampleSentence = winner.example_sentence || null;
          let exampleTranslation = winner.example_translation || null;
          let mnemonic = winner.mnemonic || null;
          let phonetic = winner.phonetic || null;
          let level = winner.level || null;
          let wordType = winner.word_type || null;
          let changedWinner = false;

          for (const loser of losers) {
            let lTags = [];
            try {
              const parsed = JSON.parse(loser.tags || '[]');
              if (Array.isArray(parsed)) lTags = parsed.filter((t) => typeof t === 'string');
            } catch {
              lTags = [];
            }
            for (const tag of lTags) {
              if (!tagSet.has(tag)) {
                tagSet.add(tag);
                changedWinner = true;
              }
            }
            if (loser.in_notebook) {
              if (!inNotebook) {
                inNotebook = true;
                changedWinner = true;
              }
              if (
                loser.notebook_added_at &&
                (!notebookAddedAt || parseTs(loser.notebook_added_at) < parseTs(notebookAddedAt))
              ) {
                notebookAddedAt = loser.notebook_added_at;
                changedWinner = true;
              }
            }
            if (loser.learn_list_at && !learnListAt && winner.status !== 'known') {
              learnListAt = loser.learn_list_at;
              changedWinner = true;
            }
            if (!hasPicture(imageUrl) && hasPicture(loser.image_url)) {
              imageUrl = loser.image_url;
              changedWinner = true;
            }
            if (!visualMotif && loser.visual_motif) {
              visualMotif = loser.visual_motif;
              changedWinner = true;
            }
            if (!exampleSentence && loser.example_sentence) {
              exampleSentence = loser.example_sentence;
              changedWinner = true;
            }
            if (!exampleTranslation && loser.example_translation) {
              exampleTranslation = loser.example_translation;
              changedWinner = true;
            }
            if (!mnemonic && loser.mnemonic) {
              mnemonic = loser.mnemonic;
              changedWinner = true;
            }
            if (!phonetic && loser.phonetic) {
              phonetic = loser.phonetic;
              changedWinner = true;
            }
            if (!level && loser.level) {
              level = loser.level;
              changedWinner = true;
            }
            if (!wordType && loser.word_type) {
              wordType = loser.word_type;
              changedWinner = true;
            }

            softDeleteStmt.run(nowIso, nowIso, loser.id);
            removedCount += 1;
          }

          if (changedWinner) {
            updateWinnerStmt.run(
              JSON.stringify(Array.from(tagSet)),
              inNotebook ? 1 : 0,
              notebookAddedAt,
              learnListAt,
              nowIso,
              imageUrl,
              visualMotif,
              exampleSentence,
              exampleTranslation,
              mnemonic,
              phonetic,
              level,
              wordType,
              nowIso,
              winner.id,
            );
          }
        }

        db.exec('COMMIT;');
        const remainingCount = Number(countWordsStmt.get()?.count ?? 0);
        sendJson(res, 200, {
          ok: true,
          removedCount,
          remainingCount,
          ...getCanonical(),
        });
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        console.error('POST /api/deduplicate failed:', err);
        sendJson(res, 500, { error: 'Tekilleştirme hatası.' });
      }
      return;
    }

    if (pathname === '/api/reset' && req.method === 'POST') {
      try {
        backups.runBefore('sifirlama');
        db.exec('BEGIN IMMEDIATE;');
        db.exec('DELETE FROM words;');
        db.exec('DELETE FROM review_logs;');
        db.exec('DELETE FROM grammar_progress;');
        db.exec('DELETE FROM app_meta;');
        db.exec('COMMIT;');
        changes.restart();
        sendJson(res, 200, { ok: true, serverTime: new Date().toISOString() });
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        console.error('POST /api/reset failed:', err);
        sendJson(res, 500, { error: 'Veritabanı sıfırlama hatası.' });
      }
      return;
    }

    sendJson(res, 404, { error: 'API uç noktası bulunamadı.' });
    return;
  }

  // Static PWA assets
  serveStatic(req, res, pathname);
});

function runDailyBackup() {
  try {
    const target = backups.runDaily();
    if (target) console.log(`Yedek alındı: ${target}`);
  } catch (err) {
    console.error('Otomatik yedek alınamadı:', err);
  }
}
function cleanTtsCache() {
  try {
    pruneTtsCache(TTS_CACHE_DIR, MAX_TTS_CACHE_BYTES);
  } catch (err) {
    console.error('Ses önbelleği temizlenemedi:', err);
  }
}

function runHourlyJobs() {
  runDailyBackup();
  cleanTtsCache();
}
runHourlyJobs();
setInterval(runHourlyJobs, 60 * 60 * 1000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Mürekkep server listening on http://0.0.0.0:${PORT} (DB: ${DB_PATH})`);
  if (!API_KEY) {
    console.warn(
      'UYARI: MUREKKEP_API_KEY tanımlı değil. Bu ağdaki her cihaz verilerini okuyabilir ve silebilir. Kurulum: README.md',
    );
  }
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
