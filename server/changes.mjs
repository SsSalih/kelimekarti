import crypto from 'node:crypto';

/**
 * Remembers in which order words and logs changed, so a device that already has everything up to
 * a cursor only receives what came later. The order lives in temporary tables: after a restart
 * (or reset) old cursors no longer match and devices send and receive everything once.
 */
export function createChangeTracker(db) {
  db.exec(`
    CREATE TEMP TABLE word_changes (rev INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE);
    CREATE TEMP TABLE log_changes (rev INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE);
    CREATE TEMP TRIGGER word_added AFTER INSERT ON main.words BEGIN
      DELETE FROM word_changes WHERE id = NEW.id;
      INSERT INTO word_changes (id) VALUES (NEW.id);
    END;
    CREATE TEMP TRIGGER word_changed AFTER UPDATE ON main.words BEGIN
      DELETE FROM word_changes WHERE id = NEW.id;
      INSERT INTO word_changes (id) VALUES (NEW.id);
    END;
    CREATE TEMP TRIGGER log_added AFTER INSERT ON main.review_logs BEGIN
      INSERT INTO log_changes (id) VALUES (NEW.id);
    END;
  `);

  let epoch = crypto.randomUUID();
  const lastRev = db.prepare(`
    SELECT
      (SELECT COALESCE(MAX(rev), 0) FROM word_changes) AS words,
      (SELECT COALESCE(MAX(rev), 0) FROM log_changes) AS logs
  `);
  const wordsAfter = db.prepare(
    'SELECT words.* FROM word_changes JOIN words ON words.id = word_changes.id WHERE rev > ?',
  );
  const logsAfter = db.prepare(
    'SELECT review_logs.* FROM log_changes JOIN review_logs ON review_logs.id = log_changes.id WHERE rev > ?',
  );
  const wordById = db.prepare('SELECT * FROM words WHERE id = ?');

  return {
    /** Forget all cursors: the next sync of every device is a full one. */
    restart() {
      epoch = crypto.randomUUID();
    },
    cursor() {
      const { words, logs } = lastRev.get();
      return `${epoch}:${words}:${logs}`;
    },
    /** The position a device was at, or null when it has to sync everything. */
    parse(cursor) {
      const [from, words, logs] = typeof cursor === 'string' ? cursor.split(':') : [];
      if (from !== epoch || !/^\d+$/.test(words) || !/^\d+$/.test(logs)) return null;
      return { words: Number(words), logs: Number(logs) };
    },
    /** Rows changed after the position, plus the current state of the words the device sent. */
    since(position, sentIds) {
      const words = new Map(wordsAfter.all(position.words).map((row) => [row.id, row]));
      const missingIds = [];
      for (const id of sentIds) {
        if (words.has(id)) continue;
        const row = wordById.get(id);
        if (row) words.set(id, row);
        else missingIds.push(id);
      }
      return { words: [...words.values()], logs: logsAfter.all(position.logs), missingIds };
    },
  };
}
