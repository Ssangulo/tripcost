// Compares two copies of data/ for the weekly refresh (D-039) and decides whether the change is
// small enough to commit unreviewed. Prints GitHub Actions outputs:
//   changed=true|false  large=true|false  summary=<one line>
// Usage: node scripts/compare-data.mjs <old data dir> <new data dir>
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const LIMITS = { addedOrRemovedShare: 0.05, priceMoveShare: 0.5 };

const load = (dir, file) => {
  const p = join(dir, file);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
};

/** JSON replacer that drops `date` keys inside `source` objects. */
function undated(key, value) {
  if (key === 'source' && value && typeof value === 'object') return JSON.parse(JSON.stringify(value, (k, v) => (k === 'date' ? undefined : v)));
  return value;
}

/** Prices to watch per record, as [label, value] pairs. */
const watched = {
  // A station has one record per price period, so it is keyed by id + validFrom.
  'tolls/stations.json': { key: (s) => `${s.id}@${s.validFrom}`, list: (d) => d.stations, prices: (s) => [['small', s.prices?.small], ['large', s.prices?.large]] },
  'ferries/crossings.json': { key: (c) => c.id, list: (d) => d.crossings, prices: (c) => [['AP1', c.prices?.AP1?.full], ['MC', c.prices?.MC?.full]] },
};

export function compare(oldDir, newDir) {
  const findings = [];
  let large = false;
  let changed = false;
  for (const [file, w] of Object.entries(watched)) {
    const a = load(oldDir, file);
    const b = load(newDir, file);
    if (!b) continue;
    if (!a) { changed = true; large = true; findings.push(`${file}: new dataset`); continue; }
    // The build stamps today's date on the source; a new date alone is not a change worth committing.
    if (JSON.stringify(a, undated) !== JSON.stringify(b, undated)) changed = true;
    const before = new Map(w.list(a).map((r) => [w.key(r), r]));
    const after = new Map(w.list(b).map((r) => [w.key(r), r]));
    const added = [...after.keys()].filter((k) => !before.has(k));
    const removed = [...before.keys()].filter((k) => !after.has(k));
    const share = (added.length + removed.length) / Math.max(1, before.size);
    let moved = 0;
    const bigMoves = [];
    for (const [id, r] of after) {
      const old = before.get(id);
      if (!old) continue;
      const pb = Object.fromEntries(w.prices(old));
      for (const [k, v] of w.prices(r)) {
        const o = pb[k];
        if (o == null || v == null || o === v) continue;
        moved++;
        const rel = Math.abs(v - o) / Math.max(o, v);
        if (rel > LIMITS.priceMoveShare) bigMoves.push(`${id} ${k} ${o}→${v}`);
      }
    }
    if (share > LIMITS.addedOrRemovedShare || bigMoves.length) large = true;
    if (added.length || removed.length || moved) {
      findings.push(`${file}: +${added.length} −${removed.length} records, ${moved} prices changed` +
        (bigMoves.length ? ` (over 50 %: ${bigMoves.slice(0, 5).join(', ')}${bigMoves.length > 5 ? ', …' : ''})` : ''));
    }
  }
  return { changed, large, summary: findings.join('; ') || (changed ? 'metadata only' : 'no change') };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [oldDir, newDir] = process.argv.slice(2);
  if (!oldDir || !newDir) {
    console.error('usage: node scripts/compare-data.mjs <old data dir> <new data dir>');
    process.exit(2);
  }
  const r = compare(oldDir, newDir);
  console.log(`changed=${r.changed}`);
  console.log(`large=${r.large}`);
  console.log(`summary=${r.summary.replace(/\n/g, ' ')}`);
}
