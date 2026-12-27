import fs from 'node:fs';
import path from 'node:path';

const DAILY_RE = /^murekkep-\d{4}-\d{2}-\d{2}\.db$/;
const SAFETY_RE = /^once-[a-z]+-\d{8}T\d{6}Z\.db$/;

/**
 * Copies of the database next to it: one per day, plus one before anything that erases data.
 * Only files with these names are ever removed.
 */
export function createBackupService({ db, dir, keepDaily = 14, keepSafety = 5, now = () => new Date() }) {
  fs.mkdirSync(dir, { recursive: true });

  function write(name) {
    const target = path.join(dir, name);
    const partial = `${target}.tmp`;
    fs.rmSync(partial, { force: true });
    db.prepare('VACUUM INTO ?').run(partial);
    fs.renameSync(partial, target);
    return target;
  }

  function prune(pattern, keep) {
    const names = fs.readdirSync(dir).filter((name) => pattern.test(name));
    const byTime = names.sort((a, b) => a.slice(-19).localeCompare(b.slice(-19)));
    for (const name of byTime.slice(0, Math.max(0, byTime.length - keep))) {
      fs.rmSync(path.join(dir, name), { force: true });
    }
  }

  return {
    /** Does nothing when today's copy exists or there is nothing to copy. */
    runDaily() {
      const name = `murekkep-${now().toISOString().slice(0, 10)}.db`;
      if (fs.existsSync(path.join(dir, name))) return null;
      if (Number(db.prepare('SELECT COUNT(*) AS n FROM words').get().n) === 0) return null;
      const target = write(name);
      prune(DAILY_RE, keepDaily);
      return target;
    },
    runBefore(action) {
      const stamp = now().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      const target = write(`once-${action}-${stamp}.db`);
      prune(SAFETY_RE, keepSafety);
      return target;
    },
    latest() {
      const names = fs.readdirSync(dir).filter((name) => DAILY_RE.test(name)).sort();
      return names.length > 0 ? names[names.length - 1].slice(9, 19) : null;
    },
  };
}
