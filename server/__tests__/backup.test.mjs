// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createBackupService } from '../backup.mjs';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'murekkep-yedek-'));
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE words (id TEXT)');

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

it('keeps one copy per day, removes the oldest and leaves other files alone', () => {
  let day = 1;
  const service = createBackupService({
    db,
    dir,
    keepDaily: 3,
    now: () => new Date(Date.UTC(2026, 0, day)),
  });
  fs.writeFileSync(path.join(dir, 'benim-dosyam.db'), 'x');

  expect(service.runDaily()).toBeNull();
  db.exec("INSERT INTO words VALUES ('a')");
  for (; day <= 5; day += 1) {
    expect(service.runDaily()).toBeTruthy();
    expect(service.runDaily()).toBeNull();
  }

  expect(fs.readdirSync(dir).sort()).toEqual([
    'benim-dosyam.db',
    'murekkep-2026-01-03.db',
    'murekkep-2026-01-04.db',
    'murekkep-2026-01-05.db',
  ]);
  expect(service.latest()).toBe('2026-01-05');
});
