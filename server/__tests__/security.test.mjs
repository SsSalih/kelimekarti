// @vitest-environment node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackupService } from '../backup.mjs';
import { createRateLimiter, isAllowedHost, parseHostList } from '../security.mjs';
import { pruneTtsCache } from '../ttsCache.mjs';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'murekkep-sec-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

describe('host names', () => {
  it('accepts addresses at home and refuses public domains', () => {
    const good = ['192.168.0.153:8080', '100.88.190.73:8080', 'localhost:8080', '[::1]:8080', 'evsunucu', 'pi.local', 'ev.tail1234.ts.net'];
    for (const host of good) expect(isAllowedHost(host), host).toBe(true);
    for (const host of ['evil.example:8080', '192.168.0.153.nip.io', '', undefined]) {
      expect(isAllowedHost(host), String(host)).toBe(false);
    }
    const extra = parseHostList('kelime.ornek.com:443', ['https://app.ornek.com']);
    expect(isAllowedHost('kelime.ornek.com', extra)).toBe(true);
    expect(isAllowedHost('app.ornek.com:8080', extra)).toBe(true);
  });
});

it('limits calls per client and window', () => {
  let time = 0;
  const allow = createRateLimiter({ limit: 2, windowMs: 100, now: () => time });
  expect([allow('a'), allow('a'), allow('a'), allow('b')]).toEqual([true, true, false, true]);
  time = 100;
  expect(allow('a')).toBe(true);
});

it('removes the recordings that were not used for longest', () => {
  for (const [name, age] of [['old', 30], ['mid', 20], ['new', 10]]) {
    const file = path.join(dir, `${name}.mp3`);
    fs.writeFileSync(file, Buffer.alloc(100));
    fs.utimesSync(file, 1000 - age, 1000 - age);
  }
  expect(pruneTtsCache(dir, 300)).toBe(0);
  expect(pruneTtsCache(dir, 230)).toBe(1);
  expect(fs.readdirSync(dir).sort()).toEqual(['mid.mp3', 'new.mp3']);
});

it('puts a copy of each backup in the second folder, and goes on without it', () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE words (id TEXT); INSERT INTO words VALUES ('a')");
  const copyDir = path.join(dir, 'kopya');
  createBackupService({ db, dir: path.join(dir, 'a'), copyDir }).runDaily();
  expect(fs.readdirSync(copyDir)).toHaveLength(1);
  fs.writeFileSync(path.join(dir, 'dosya'), '');
  const broken = createBackupService({ db, dir: path.join(dir, 'b'), copyDir: path.join(dir, 'dosya', 'x') });
  expect(broken.runDaily()).toBeTruthy();
  db.close();
});

it('with a key, tells strangers nothing and takes the key only as a header', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, PORT: String(port), DB_PATH: path.join(dir, 'a.db'), MUREKKEP_API_KEY: 'deneme' },
    stdio: 'ignore',
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let health;
    for (let i = 0; i < 100 && !health; i += 1) {
      health = await fetch(`${base}/api/health`).then((r) => r.json(), () => null);
      if (!health) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(health).toEqual({ ok: true, app: 'murekkep', authRequired: true, authorized: false });
    const headers = { 'X-Api-Key': 'deneme' };
    expect(await (await fetch(`${base}/api/health`, { headers })).json()).toMatchObject({ authorized: true, wordsCount: 0 });
    expect((await fetch(`${base}/api/sync`, { headers })).status).toBe(200);
    expect((await fetch(`${base}/api/word-image?word=a&apiKey=deneme`)).status).toBe(401);
    const statuses = [];
    for (let i = 0; i < 32; i += 1) statuses.push((await fetch(`${base}/api/reset`, { method: 'POST' })).status);
    expect(statuses[0]).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  } finally {
    const closed = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await closed;
  }
});
