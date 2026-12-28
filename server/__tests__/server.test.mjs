// @vitest-environment node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let base;
let port;
let child;
let dir;

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => resolve(free));
    });
  });

/** Plain http, because fetch does not let a test choose its Origin. */
function call(method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${base}${url}`, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks) }),
      );
    });
    req.on('error', reject);
    if (body !== undefined) req.write(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    req.end();
  });
}

const json = (res) => JSON.parse(res.raw.toString('utf8'));
const word = (id, updatedAt, extra = {}) => ({
  id,
  english: id,
  turkish: `${id}-tr`,
  status: 'learning',
  updatedAt,
  ...extra,
});
const sync = async (body) => json(await call('POST', '/api/sync', { body }));

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'murekkep-test-'));
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'a.db'), MUREKKEP_API_KEY: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await call('GET', '/api/health')).status === 200) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw new Error('server did not start');
}, 15_000);

afterAll(async () => {
  const closed = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await closed;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

describe('server protection', () => {
  it('refuses requests that come from another website', async () => {
    await sync({ words: [word('keep', '2026-12-01T00:00:00.000Z')] });
    for (const origin of ['https://ornek.example', 'null', 'http://localhost.evil.example', 'http://localhost:9999']) {
      const res = await call('POST', '/api/reset', { headers: { Origin: origin } });
      expect(res.status).toBe(403);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
    expect(json(await call('GET', '/api/health')).wordsCount).toBe(1);
  });

  it('accepts its own page, the Android app and local development', async () => {
    for (const origin of [base, 'https://localhost', 'capacitor://localhost', 'http://localhost:5173']) {
      const res = await call('GET', '/api/sync', { headers: { Origin: origin } });
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }
  });

  it('refuses a foreign domain that points at the server', async () => {
    const headers = { Host: `evil.example:${port}`, Origin: `http://evil.example:${port}` };
    expect((await call('GET', '/api/sync', { headers })).status).toBe(403);
    expect((await call('GET', '/api/health', { headers })).status).toBe(403);
  });

  it('answers a request that is too large instead of dropping it', async () => {
    const res = await call('POST', '/api/sync', { body: Buffer.alloc(26 * 1024 * 1024, 32) });
    expect(res.status).toBe(413);
  });

  it('copies the database before erasing it', async () => {
    await sync({ words: [word('saved', '2026-12-01T00:00:00.000Z')] });
    expect((await call('POST', '/api/reset')).status).toBe(200);
    expect(json(await call('GET', '/api/health')).wordsCount).toBe(0);

    const copy = fs.readdirSync(path.join(dir, 'yedekler')).find((n) => n.startsWith('once-sifirlama'));
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(path.join(dir, 'yedekler', copy), { readOnly: true });
    expect(db.prepare("SELECT COUNT(*) AS n FROM words WHERE id = 'saved'").get().n).toBe(1);
    db.close();
  });
});

describe('packed sync requests', () => {
  const headers = { 'Content-Type': 'application/gzip' };

  it('unpacks a gzip body and refuses a broken one', async () => {
    const body = zlib.gzipSync(JSON.stringify({ words: [word('packed', '2026-12-01T00:00:00.000Z')] }));
    const res = json(await call('POST', '/api/sync', { headers, body }));
    expect(res.words.find((item) => item.id === 'packed')).toMatchObject({ turkish: 'packed-tr' });
    const broken = await call('POST', '/api/sync', { headers, body: Buffer.from('bozuk') });
    expect(broken.status).toBe(400);
  });
});

describe('lists and progress from two devices', () => {
  const at = (minute) => `2026-12-05T10:0${minute}:00.000Z`;
  const send = async (w) => (await sync({ words: [w] })).words.find((x) => x.id === w.id);

  it('keeps a notebook mark when another device reviews its older copy of the word', async () => {
    await send(word('nb', at(0)));
    await send(word('nb', at(1), { inNotebook: true, notebookAddedAt: at(1), listsUpdatedAt: at(1) }));
    const review = { correctCount: 1, lastReviewedAt: at(2), progressUpdatedAt: at(2) };
    const stored = await send(word('nb', at(2), review));
    expect(stored).toMatchObject({ inNotebook: true, correctCount: 1, updatedAt: at(2) });
  });

  it('accepts a mark that arrives late, and a later removal', async () => {
    await send(word('late', at(3), { correctCount: 2, lastReviewedAt: at(3), progressUpdatedAt: at(3) }));
    const marked = { learnListAt: at(2), listsUpdatedAt: at(2) };
    expect(await send(word('late', at(2), marked))).toMatchObject({ learnListAt: at(2), correctCount: 2 });
    const removed = await send(word('late', at(4), { learnListAt: null, listsUpdatedAt: at(4) }));
    expect(removed).toMatchObject({ learnListAt: null, correctCount: 2 });
  });

  it('leaves learned words in the notebook', async () => {
    const known = { status: 'known', inNotebook: true, notebookAddedAt: at(1), learnListAt: at(1) };
    expect(await send(word('done', at(1), known))).toMatchObject({ inNotebook: true, learnListAt: null });
  });
});

describe('syncing only what changed', () => {
  const T1 = '2026-12-02T00:00:00.000Z';
  const T2 = '2026-12-03T00:00:00.000Z';
  const log = (id) => ({ id, wordId: 'a', mode: 'classic', result: 'exact', reviewedAt: T1 });
  const ids = (list) => list.map((item) => item.id).sort();

  it('answers a cursor with later changes and the current state of what was sent', async () => {
    const start = await sync({ words: [word('a', T1), word('b', T1), word('c', T1)], reviewLogs: [log('l1')] });
    expect(start.delta).toBeUndefined();

    const idle = await sync({ cursor: start.cursor, words: [], reviewLogs: [] });
    expect([idle.delta, idle.words, idle.reviewLogs]).toEqual([true, [], []]);

    await sync({ words: [word('b', T2, { turkish: 'yeni' })], reviewLogs: [log('l2')] });
    const later = await sync({ cursor: idle.cursor, words: [word('a', '2026-12-01T00:00:00.000Z')] });
    expect(ids(later.words)).toEqual(['a', 'b']);
    expect(later.words.find((w) => w.id === 'a').updatedAt).toBe(T1);
    expect(later.words.find((w) => w.id === 'b').turkish).toBe('yeni');
    expect(ids(later.reviewLogs)).toEqual(['l2']);

    const duplicate = await sync({ cursor: later.cursor, words: [{ ...word('a2', T2), english: 'a' }] });
    expect(duplicate.missingIds).toEqual(['a2']);
  });

  it('asks for a full sync after a reset and for an unknown cursor', async () => {
    const { cursor } = await sync({ words: [word('a', T1)] });
    await call('POST', '/api/reset');
    for (const stale of [cursor, 'eski:1:1', 'bozuk']) {
      expect(await sync({ cursor: stale, words: [word('z', T1)] })).toEqual({ resync: true });
    }
    expect(json(await call('GET', '/api/health')).wordsCount).toBe(0);
  });

  it('compresses large answers for clients that accept it', async () => {
    await sync({ words: Array.from({ length: 200 }, (_, i) => word(`w${i}`, T1)) });
    const plain = await call('GET', '/api/sync');
    const packed = await call('GET', '/api/sync', { headers: { 'Accept-Encoding': 'gzip' } });
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(packed.headers['content-encoding']).toBe('gzip');
    expect(JSON.parse(zlib.gunzipSync(packed.raw)).words).toEqual(json(plain).words);
    expect(packed.raw.length).toBeLessThan(plain.raw.length / 5);
  });
});
