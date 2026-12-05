// Car catalogue helpers (CAR_PLAN W2/W3). Pure: no DOM, no fetch.
// Index format (data/catalogue/index.json, built in W3):
//   { source: {ref, retrieved, …}, columns: ['id','make','model','fuels','yearFrom','yearTo','makeFile'], rows: [[…], …] }

/** Lower case, no accents, single spaces: "Škoda  Octavia" → "skoda octavia". */
export const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Index rows as objects. */
export function indexEntries(index) {
  const cols = index.columns;
  return index.rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}

/**
 * Models matching what the user typed: every typed word must start a word of "make model"
 * ("cor" finds Toyota Corolla, "vw gol" does not unless an alias says so).
 * Ranked: the make itself matches the first word, then fewer extra words, then A–Z.
 */
export function searchIndex(index, query, { limit = 8 } = {}) {
  const q = fold(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  const hits = [];
  for (const e of indexEntries(index)) {
    const words = fold(`${e.make} ${e.model}`).split(' ');
    if (!q.every((w) => words.some((x) => x.startsWith(w)))) continue;
    const makeFirst = fold(e.make).startsWith(q[0]) ? 0 : 1;
    hits.push({ e, rank: [makeFirst, words.length - q.length, fold(`${e.make} ${e.model}`)] });
  }
  hits.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2].localeCompare(b.rank[2]));
  return hits.slice(0, limit).map((h) => h.e);
}

/** The years a model was registered, newest first. */
export const yearsOf = (entry) => Array.from({ length: entry.yearTo - entry.yearFrom + 1 }, (_, i) => entry.yearTo - i);

/** The entry with this id, or null. */
export const findEntry = (index, id) => indexEntries(index).find((e) => e.id === id) ?? null;
