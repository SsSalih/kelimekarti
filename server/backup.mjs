import fs from 'node:fs';
import path from 'node:path';

const DAILY_RE = /^murekkep-\d{4}-\d{2}-\d{2}\.db$/;
const SAFETY_RE = /^once-[a-z]+-\d{8}T\d{6}Z\.db$/;

/**
 * Copies of the database next to it: one per day, plus one before anything that erases data.
 * Only files with these names are ever removed.
 */
export function createBackupService({
  db,
  dir,
  copyDir = '',
  keepDaily = 14,
  keepSafety = 5,
  now = () => new Date(),
}) {
  fs.mkdirSync(dir, { recursive: true });

  function write(name) {
    const target = path.join(dir, name);
    const partial = `${target}.tmp`;
    fs.rmSync(partial, { force: true });
    db.prepare('VACUUM INTO ?').run(partial);
    fs.renameSync(partial, target);
    return target;
  }

  /** A missing second disk must not stop the backup, nor whatever waits for it. */
  function copyAway(target, pattern, keep) {
    if (!copyDir) return;
    try {
      fs.mkdirSync(copyDir, { recursive: true });
      const copy = path.join(copyDir, path.basename(target));
      fs.copyFileSync(target, `${copy}.tmp`);
      fs.renameSync(`${copy}.tmp`, copy);
      prune(pattern, keep, copyDir);
    } catch (err) {
      console.error('Yedek ikinci klasöre kopyalanamadı:', err);
    }
  }

  function prune(pattern, keep, from = dir) {
    const names = fs.readdirSync(from).filter((name) => pattern.test(name));
    const byTime = names.sort((a, b) => a.slice(-19).localeCompare(b.slice(-19)));
    for (const name of byTime.slice(0, Math.max(0, byTime.length - keep))) {
      fs.rmSync(path.join(from, name), { force: true });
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
      copyAway(target, DAILY_RE, keepDaily);
      return target;
    },
    runBefore(action) {
      const stamp = now().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      const target = write(`once-${action}-${stamp}.db`);
      prune(SAFETY_RE, keepSafety);
      copyAway(target, SAFETY_RE, keepSafety);
      return target;
    },
    latest() {
      const names = fs.readdirSync(dir).filter((name) => DAILY_RE.test(name)).sort();
      return names.length > 0 ? names[names.length - 1].slice(9, 19) : null;
    },
  };
}
