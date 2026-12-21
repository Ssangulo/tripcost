// Shared helpers for reading NVDB (Nasjonal vegdatabank, Statens vegvesen), API Les v4.
// Licence of the data: NLOD. Docs: https://nvdb-docs.atlas.vegvesen.no/
// Node 20+, no dependencies. Used by build-tolls.mjs and build-ferries.mjs.

export const NVDB_BASE = 'https://nvdbapiles.atlas.vegvesen.no';
export const NLOD_ATTRIBUTION =
  'Inneholder data under norsk lisens for offentlige data (NLOD) tilgjengeliggjort av Statens vegvesen';

// NVDB answers HTTP 400 without an X-Client header identifying the application.
const HEADERS = { 'X-Client': 'tursum (https://tursum.no; github.com/Ssangulo/tripcost)', Accept: 'application/json' };

/** GET a JSON document from NVDB, with a few retries on network errors / 5xx / 429. */
export async function getJson(url, { retries = 3 } = {}) {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { headers: HEADERS });
    } catch (err) {
      if (attempt >= retries) throw err;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (res.ok) return res.json();
    if (attempt < retries && (res.status >= 500 || res.status === 429)) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    throw new Error(`NVDB ${res.status} ${res.statusText} for ${url}: ${(await res.text()).slice(0, 200)}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * All road objects of one type. `params` are extra query parameters (e.g. { tidspunkt: '2027-01-01' }).
 * NVDB always returns a `neste` link, even after the last page, so we stop on an empty page.
 */
export async function vegobjekter(typeId, params = {}) {
  const q = new URLSearchParams({ inkluder: 'egenskaper,geometri,metadata,lokasjon', srid: '4326', antall: '1000', ...params });
  let url = `${NVDB_BASE}/vegobjekter/api/v4/vegobjekter/${typeId}?${q}`;
  const out = [];
  for (let page = 0; page < 100; page++) {
    const body = await getJson(url);
    const objs = body.objekter || [];
    out.push(...objs);
    const meta = body.metadata || {};
    if (!objs.length || !meta.neste?.href || objs.length < (meta.sidestørrelse ?? Infinity)) return out;
    url = meta.neste.href;
  }
  throw new Error(`NVDB type ${typeId}: more than 100 pages, giving up`);
}

/** Value of the egenskap (property) with this name, or undefined. */
export const egenskap = (obj, navn) => obj.egenskaper?.find((e) => e.navn === navn)?.verdi;

/**
 * Parse NVDB WKT with srid=4326. NVDB writes LAT LON (not lon lat), optionally with Z.
 * Returns { type, coords } where coords are [lon, lat] (GeoJSON order) for points, arrays of them
 * for lines, arrays of lines for multilines.
 */
export function parseWkt(wkt) {
  const m = /^\s*(POINT|LINESTRING|MULTILINESTRING|POLYGON)\s*(Z\s*)?\((.*)\)\s*$/is.exec(wkt || '');
  if (!m) throw new Error(`unsupported WKT: ${String(wkt).slice(0, 60)}`);
  const type = m[1].toUpperCase();
  const pt = (s) => {
    const [lat, lon] = s.trim().split(/\s+/).map(Number);
    return [lon, lat];
  };
  const line = (s) => s.split(',').map(pt);
  const body = m[3];
  if (type === 'POINT') return { type, coords: pt(body) };
  if (type === 'LINESTRING') return { type, coords: line(body) };
  // MULTILINESTRING ((...), (...)) and POLYGON ((outer), (holes)): list of rings/lines.
  const parts = [...body.matchAll(/\(([^()]*)\)/g)].map((x) => line(x[1]));
  return { type, coords: parts };
}

/** Round to n decimals (for deterministic, compact output). */
export const round = (x, n = 6) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** n) / 10 ** n);

/** Stable JSON: keys in insertion order as built by the scripts, 2-space indent, trailing newline. */
export const toJson = (data) => `${JSON.stringify(data, null, 2)}\n`;

/**
 * One road-link sequence (veglenkesekvens) from the NVDB road network, srid 4326.
 * Its `veglenker` carry startposisjon/sluttposisjon (0..1 along the sequence), startdato/sluttdato,
 * type (HOVED, KONNEKTERING, …) and a WKT line digitised in the sequence's direction.
 */
export const veglenkesekvens = (id) =>
  getJson(`${NVDB_BASE}/vegnett/api/v4/veglenkesekvenser/${encodeURIComponent(id)}?srid=4326`);

/** Map `items` through async `fn` with at most `limit` calls in flight; results keep input order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
