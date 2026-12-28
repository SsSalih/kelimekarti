import fs from 'node:fs';
import path from 'node:path';

/** Keeps the saved recordings under a size; the ones not used for longest go first. */
export function pruneTtsCache(dir, maxBytes) {
  const files = [];
  let total = 0;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.mp3')) continue;
    const file = path.join(dir, name);
    try {
      const stat = fs.statSync(file);
      files.push({ file, size: stat.size, usedAt: stat.mtimeMs });
      total += stat.size;
    } catch {
      // removed meanwhile
    }
  }
  if (total <= maxBytes) return 0;
  files.sort((a, b) => a.usedAt - b.usedAt);
  let removed = 0;
  for (const { file, size } of files) {
    // Leaves some room, so not every new recording starts a cleanup
    if (total <= maxBytes * 0.9) break;
    fs.rmSync(file, { force: true });
    total -= size;
    removed += 1;
  }
  return removed;
}
