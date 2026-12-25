import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PORT = Number.parseInt(process.env.PORT || '8080', 10);
const DB_PATH = path.resolve(process.cwd(), process.env.DB_PATH || './data/murekkep.db');
const TTS_CACHE_DIR = path.join(path.dirname(DB_PATH), 'tts-cache');
const DIST_DIR = path.resolve(process.cwd(), process.env.DIST_DIR || './dist');
const API_KEY = (process.env.MUREKKEP_API_KEY || '').trim();
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });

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
    last_mastery_at TEXT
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

const selectAllWordsStmt = db.prepare('SELECT * FROM words ORDER BY created_at DESC');
const selectAllLogsStmt = db.prepare('SELECT * FROM review_logs ORDER BY reviewed_at DESC');
const selectWordUpdatedStmt = db.prepare('SELECT updated_at FROM words WHERE id = ?');
const countWordsStmt = db.prepare('SELECT COUNT(*) AS count FROM words WHERE deleted_at IS NULL');
const countLogsStmt = db.prepare('SELECT COUNT(*) AS count FROM review_logs');

const upsertWordStmt = db.prepare(`
  INSERT INTO words (
    id, english, turkish, phonetic, example_sentence, example_translation,
    mnemonic, level, word_type, image_url, visual_motif, tags, status, strength, correct_count, wrong_count, streak,
    last_reviewed_at, next_review_at, created_at, updated_at, deleted_at, in_notebook, notebook_added_at, mastery_count, last_mastery_at
  ) VALUES (
    ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?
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
    last_mastery_at = excluded.last_mastery_at
`);

const insertLogStmt = db.prepare(`
  INSERT OR IGNORE INTO review_logs (
    id, word_id, mode, user_answer, result, hint_count, response_ms, reviewed_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

const VALID_STATUSES = new Set(['new', 'learning', 'known']);
const VALID_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const VALID_WORD_TYPES = new Set(['term', 'adjective', 'verb']);
const VALID_MODES = new Set(['classic', 'sticky', 'sprint', 'decay_refresh']);
const VALID_RESULTS = new Set(['exact', 'close', 'wrong', 'skipped']);

function parseTs(value) {
  if (!value || typeof value !== 'string') return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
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
    masteryCount: Number.isFinite(Number(row.mastery_count)) ? Math.max(0, Number(row.mastery_count)) : 0,
    lastMasteryAt: row.last_mastery_at ?? null,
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
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Api-Key');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function isAuthorized(req) {
  if (!API_KEY) return true;
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim() === API_KEY) {
    return true;
  }
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim() === API_KEY;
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
        req.destroy();
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text.trim() ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', reject);
  });
}

function getAllCanonical() {
  const words = selectAllWordsStmt.all().map(rowToWord);
  const reviewLogs = selectAllLogsStmt.all().map(rowToLog);
  return {
    words,
    reviewLogs,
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

  const buffers = [];
  for (const chunk of chunks) {
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(accent)}&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(ttsUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length <= 200) return null;
    buffers.push(buf);
  }

  return Buffer.concat(buffers);
}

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
    setCorsHeaders(res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (pathname === '/api/health' && req.method === 'GET') {
      const wordsCount = Number(countWordsStmt.get()?.count ?? 0);
      const logsCount = Number(countLogsStmt.get()?.count ?? 0);
      sendJson(res, 200, {
        ok: true,
        app: 'murekkep',
        db: 'sqlite',
        wordsCount,
        logsCount,
        authRequired: Boolean(API_KEY),
        serverTime: new Date().toISOString(),
      });
      return;
    }

    if (!isAuthorized(req)) {
      sendJson(res, 401, { error: 'API anahtarı geçersiz veya eksik.' });
      return;
    }

    if (pathname === '/api/tts' && req.method === 'GET') {
      const rawText = url.searchParams.get('text') || '';
      const cleanText = rawText.trim().replace(/\s+/g, ' ').slice(0, 240);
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
          fs.createReadStream(cachePath).pipe(res);
          return;
        }
      } catch {
        // Cache miss
      }

      let audioBuffer = null;

      if (/^[a-z][a-z'-]{0,35}$/i.test(cleanText)) {
        try {
          audioBuffer = await fetchDictionaryAudio(cleanText, accent);
        } catch {
          audioBuffer = null;
        }
      }

      if (!audioBuffer) {
        try {
          audioBuffer = await fetchGoogleTtsAudio(cleanText, accent);
        } catch {
          audioBuffer = null;
        }
      }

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
        sendJson(res, 200, getAllCanonical());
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
          sendJson(res, 413, { error: 'İstek boyutu çok büyük (maks. 10 MB).' });
          return;
        }
        sendJson(res, 400, { error: 'Geçersiz JSON gövdesi.' });
        return;
      }

      const incomingWords = Array.isArray(body?.words) ? body.words : [];
      const incomingLogs = Array.isArray(body?.reviewLogs) ? body.reviewLogs : [];
      const nowIso = new Date().toISOString();

      try {
        db.exec('BEGIN IMMEDIATE;');

        for (const w of incomingWords) {
          if (!w || typeof w.id !== 'string' || !w.id.trim()) continue;
          if (typeof w.english !== 'string' || typeof w.turkish !== 'string') continue;

          const incomingUpdatedAt =
            typeof w.updatedAt === 'string' && parseTs(w.updatedAt) > 0
              ? w.updatedAt
              : nowIso;
          const existing = selectWordUpdatedStmt.get(w.id);

          if (!existing || parseTs(incomingUpdatedAt) > parseTs(existing.updated_at)) {
            const tagsJson = JSON.stringify(
              Array.isArray(w.tags) ? w.tags.filter((t) => typeof t === 'string') : [],
            );
            const status = VALID_STATUSES.has(w.status) ? w.status : 'new';
            const createdAt =
              typeof w.createdAt === 'string' && parseTs(w.createdAt) > 0
                ? w.createdAt
                : incomingUpdatedAt;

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
              incomingUpdatedAt,
              typeof w.deletedAt === 'string' ? w.deletedAt : null,
              w.inNotebook ? 1 : 0,
              typeof w.notebookAddedAt === 'string' ? w.notebookAddedAt : null,
              Number.isFinite(Number(w.masteryCount)) ? Math.max(0, Math.round(Number(w.masteryCount))) : 0,
              typeof w.lastMasteryAt === 'string' ? w.lastMasteryAt : null,
            );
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

        db.exec('COMMIT;');
        sendJson(res, 200, getAllCanonical());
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

    if (pathname === '/api/reset' && req.method === 'POST') {
      try {
        db.exec('BEGIN IMMEDIATE;');
        db.exec('DELETE FROM words;');
        db.exec('DELETE FROM review_logs;');
        db.exec('COMMIT;');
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

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Mürekkep server listening on http://0.0.0.0:${PORT} (DB: ${DB_PATH})`);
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
