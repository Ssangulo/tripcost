// Loads the route-pricing datasets (R0) for priceRoute (src/model/route/index.js), in the browser
// and in Node. D-049: they are loaded lazily, only when route mode is used (stations.json ~0.4 MB,
// crossings.json ~1 MB), and the page keeps working with manual values without them.
//
// The browser cannot list a folder, so the city toll tables are named here. tests/route-data.test.js
// checks this list against data/tolls/projects/, so a new table cannot be forgotten.
//
// E4 (D-097): data/countries/no-land-border.json (~0.1 MB) gives `inNorway`, the test that keeps the
// gantry trace and the toll pricing to Norway on routes that leave it.
import { norwayTest } from '../model/route/geo.js';

export const PROJECT_TABLES = ['bergen', 'kristiansand', 'nord-jaeren', 'oslo', 'trondheim'];

/** Paths relative to the site root (index.html), which is also the repo root. */
export const ROUTE_DATA_FILES = {
  stations: 'data/tolls/stations.json',
  tables: PROJECT_TABLES.map((t) => `data/tolls/projects/${t}.json`),
  crossings: ['data/ferries/crossings.json', 'data/ferries/manual.json'],
  border: 'data/countries/no-land-border.json',
};

/**
 * loadRouteData({ readJson }) -> Promise<{ stations, tables, crossings, inNorway }>
 * readJson(path) -> Promise<object> | object: in the browser `(p) => fetch(p).then((r) => r.json())`,
 * in Node a readFileSync wrapper. The shape is what priceRoute's `data` argument expects.
 */
export async function loadRouteData({ readJson }) {
  const [stationsFile, tables, crossingFiles, border] = await Promise.all([
    readJson(ROUTE_DATA_FILES.stations),
    Promise.all(ROUTE_DATA_FILES.tables.map((p) => readJson(p))),
    Promise.all(ROUTE_DATA_FILES.crossings.map((p) => readJson(p))),
    readJson(ROUTE_DATA_FILES.border),
  ]);
  return {
    stations: stationsFile.stations,
    tables,
    crossings: crossingFiles.flatMap((f) => f.crossings),
    inNorway: norwayTest(border),
  };
}

/**
 * Browser loader: fetches once per page and shares the promise (a failed load can be retried).
 * The paths are resolved from the project root (this module's URL), so the pages at /, /en/ and
 * /es/ load the same files (Tursum T9).
 */
let cached = null;
const ROOT = new URL('../../', import.meta.url);
export function loadRouteDataOnce(fetchImpl = globalThis.fetch) {
  if (!cached) {
    const readJson = async (p) => {
      const res = await fetchImpl(new URL(p, ROOT).href);
      if (!res.ok) throw new Error(`${p}: HTTP ${res.status}`);
      return res.json();
    };
    cached = loadRouteData({ readJson }).catch((err) => {
      cached = null;
      throw err;
    });
  }
  return cached;
}
