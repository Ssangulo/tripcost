#!/usr/bin/env node
// Build the ferry dataset for the route planner (phase R0, see docs/_archive/route-R0-R3.md).
//
//   node scripts/build-ferries.mjs
//
// Inputs (fetched live):
//   - https://autopassferje.no/priser : `var priceObject = [...]` (AutoPASS ferry prices; licence not
//     stated, copied with source + date while permission is requested, D-033).
//   - NVDB type 770 Ferjesamband (sailing lines + relations to quays) and type 64 Ferjekai (quays), NLOD.
//   - Entur geocoder (NSR stop places, NLOD): last-resort quay coordinates by name.
// Outputs (deterministic: same inputs give byte-identical files):
//   - data/ferries/crossings.json   one record per priced crossing ("strekning")
//   - data/ferries/routes.geojson   simplified NVDB 770 sailing lines for the map
//   - docs/data-reports/ferries.md  coverage report (match rates, gaps, anomalies)
// data/ferries/manual.json (Moss–Horten, hand-entered) is read and checked against NVDB, never written.
//
// Environment:
//   DATA_DATE=YYYY-MM-DD  source date to stamp (default: today, UTC). The only date that is not from
//                          the data itself.
//   FERRY_CACHE=<dir>     save raw responses there, and reuse them when present (offline rebuilds and
//                          byte-identical checks). Not used unless set.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { vegobjekter, egenskap, parseWkt, round, toJson, NLOD_ATTRIBUTION, NVDB_BASE } from './lib/nvdb.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_CROSSINGS = join(ROOT, 'data/ferries/crossings.json');
const OUT_ROUTES = join(ROOT, 'data/ferries/routes.geojson');
const OUT_REPORT = join(ROOT, 'docs/data-reports/ferries.md');
const MANUAL = join(ROOT, 'data/ferries/manual.json');

export const PRICE_URL = 'https://autopassferje.no/priser';
const PRICE_FETCH_URL = 'https://autopassferje.no/priser/'; // the bare URL 301-redirects here
const ENTUR_URL = 'https://api.entur.io/geocoder/v1/autocomplete';
const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const MIN_CROSSINGS = 780;
const CLASSES = ['AP1', 'AP2', 'MC'];
const MAX_QUAY_TO_LINE_KM = 20; // a name match farther than this from the route's sailing line …
const MAX_QUAY_TO_OTHER_END_KM = 40; // … and from the crossing's other end is rejected
const SIMPLIFY_M = 50;

// ---------------------------------------------------------------------------------------------
// Fetching (with optional raw cache)

const CACHE = process.env.FERRY_CACHE || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cached(name, fetcher) {
  if (CACHE) {
    const f = join(CACHE, name);
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
    const v = await fetcher();
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(f, JSON.stringify(v));
    return v;
  }
  return fetcher();
}

/** Extract the `priceObject` JSON from the autopassferje.no/priser HTML (wp_localize_script). */
export function extractPriceObject(html) {
  const i = html.indexOf('var priceObject');
  if (i < 0) throw new Error('priceObject not found in the price page');
  const start = html.indexOf('=', i) + 1;
  const end = html.indexOf('//# sourceURL=autopassprice-script-js-extra', start);
  if (end < 0) throw new Error('end marker of priceObject not found');
  let s = html.slice(start, end).trim();
  if (s.endsWith(';')) s = s.slice(0, -1);
  return JSON.parse(s);
}

async function fetchPrices() {
  return cached('priceObject.json', async () => {
    const res = await fetch(PRICE_FETCH_URL, { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html' } });
    if (!res.ok) throw new Error(`price page: HTTP ${res.status}`);
    return extractPriceObject(await res.text());
  });
}

const fetchNvdb = (type) =>
  cached(`nvdb${type}.json`, () => vegobjekter(type, { inkluder: 'egenskaper,geometri,metadata,relasjoner' }));

// Entur lookups are cached per name (in FERRY_CACHE if set) and rate-limited.
let enturCache = null;
async function entur(text) {
  if (!enturCache) {
    enturCache = CACHE && existsSync(join(CACHE, 'entur.json')) ? JSON.parse(readFileSync(join(CACHE, 'entur.json'), 'utf8')) : {};
  }
  if (text in enturCache) return enturCache[text];
  const q = new URLSearchParams({ text, layers: 'venue', size: '20', lang: 'no' });
  let body = null;
  for (let attempt = 0; attempt < 3 && !body; attempt++) {
    await sleep(300 * (attempt + 1)); // polite: at most ~3 requests a second
    try {
      const res = await fetch(`${ENTUR_URL}?${q}`, { headers: { 'ET-Client-Name': 'tripcost-calculator', Accept: 'application/json' } });
      if (res.ok) body = await res.json();
      else if (res.status < 500 && res.status !== 429) throw new Error(`Entur HTTP ${res.status}`);
    } catch (err) {
      if (attempt === 2) throw err;
    }
  }
  const feats = (body?.features || []).map((f) => ({
    id: f.properties.id,
    name: f.properties.name,
    category: [...(f.properties.category || [])].sort(),
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  }));
  enturCache[text] = feats;
  if (CACHE) writeFileSync(join(CACHE, 'entur.json'), JSON.stringify(enturCache));
  return feats;
}

// ---------------------------------------------------------------------------------------------
// Names

// Words that only say "this is a quay" (last word of a name). Stripped before comparing names.
const QUAY_WORDS = new Set([
  'ferjekai', 'fergekai', 'ferjekaibru', 'ferjeleie', 'fergeleie', 'ferjestø', 'ferjeterminal', 'fergeterminal',
  'kai', 'kaia', 'hurtigbåtkai', 'hurtigbåtterminal', 'kombibåtkai', 'brygge', 'brygga', 'terminal', 'fk', 'ferjelem',
]);

/** Lowercase, æøå and accents folded, quay words and punctuation removed. */
export function normName(s) {
  let t = String(s || '').normalize('NFC').toLowerCase();
  t = t.replace(/\(.*?\)/g, ' ');
  let words = t.split(/[\s,./\-–]+/).filter(Boolean);
  while (words.length > 1 && QUAY_WORDS.has(words[words.length - 1])) words.pop();
  t = words.join(' ');
  t = t.replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a');
  t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return t.replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
}

/** Display name without the quay word, for ids. */
function shortName(s) {
  const words = String(s).trim().split(/\s+/);
  while (words.length > 1 && QUAY_WORDS.has(words[words.length - 1].toLowerCase())) words.pop();
  return words.join(' ');
}
const slug = (s) => shortName(s).replace(/[\s\-–/]+/g, '_').replace(/[^\p{L}\p{N}_]/gu, '');

// ---------------------------------------------------------------------------------------------
// Geometry

const R = 6371008.8;
const toRad = (d) => (d * Math.PI) / 180;
export function haversineM([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Local equirectangular projection around lat0 (metres); fine for lines a few tens of km long. */
const proj = (lat0) => ([lon, lat]) => [toRad(lon) * R * Math.cos(toRad(lat0)), toRad(lat) * R];

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas–Peucker on [lon,lat] coordinates with a tolerance in metres (iterative, deterministic). */
export function simplify(coords, tolM) {
  if (coords.length <= 2) return coords.slice();
  const P = proj(coords[0][1]);
  const xy = coords.map(P);
  const keep = new Uint8Array(coords.length);
  keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let maxD = -1, idx = -1;
    for (let k = i + 1; k < j; k++) {
      const d = segDist(xy[k], xy[i], xy[j]);
      if (d > maxD) { maxD = d; idx = k; }
    }
    if (maxD > tolM) {
      keep[idx] = 1;
      stack.push([i, idx], [idx, j]);
    }
  }
  return coords.filter((_, k) => keep[k]);
}

/** Distance in metres from a point to a set of lines ([lon,lat] arrays). */
function distToLines(pt, lines) {
  const P = proj(pt[1]);
  const p = P(pt);
  let best = Infinity;
  for (const line of lines) {
    const xy = line.map(P);
    if (xy.length === 1) best = Math.min(best, Math.hypot(p[0] - xy[0][0], p[1] - xy[0][1]));
    for (let k = 1; k < xy.length; k++) best = Math.min(best, segDist(p, xy[k - 1], xy[k]));
  }
  return best;
}

/** Area centroid of a polygon's outer ring ([lon,lat]); vertex mean if the area is degenerate. */
function ringCentroid(ring) {
  const P = proj(ring[0][1]);
  const xy = ring.map(P);
  let a = 0, cx = 0, cy = 0;
  for (let k = 0; k < xy.length - 1; k++) {
    const [x0, y0] = xy[k], [x1, y1] = xy[k + 1];
    const c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  let lon, lat;
  if (Math.abs(a) < 1e-6) {
    lon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  } else {
    cx /= 3 * a; cy /= 3 * a;
    lat = (cy / R) * (180 / Math.PI);
    lon = (cx / (R * Math.cos(toRad(ring[0][1])))) * (180 / Math.PI);
  }
  return [lon, lat];
}

function quayPoint(wkt) {
  const g = parseWkt(wkt);
  if (g.type === 'POINT') return g.coords;
  if (g.type === 'POLYGON') return ringCentroid(g.coords[0]);
  throw new Error(`unexpected quay geometry ${g.type}`);
}

export function levenshtein(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

const r5 = (x) => round(x, 5);
const r2 = (x) => (typeof x === 'number' && Number.isFinite(x) ? round(x, 2) : null);

// ---------------------------------------------------------------------------------------------
// Prices

const day = (s) => (s ? String(s).slice(0, 10) : null);

/** Price variants keyed by our names → priceObject base field. */
const VARIANTS = { full: 'full_pris', tag10: 'easygo', company40: 'stl_firma_avtale', private50: 'stl_privat_avtale' };

function priceBlock(row) {
  const pick = (suffix) => Object.fromEntries(Object.entries(VARIANTS).map(([k, f]) => [k, r2(row[f + suffix])]));
  return {
    ...pick(''),
    zeroEmission: pick('_nullutslipp'),
    // Toll share ALREADY INCLUDED in the prices above, per variant (it differs: e.g. zero-emission
    // vehicles with a tag pay a lower toll share on Mortavika–Arsvågen).
    tollShare: { ...pick('_bompenger'), zeroEmission: pick('_bompenger_nullutslipp') },
  };
}

// ---------------------------------------------------------------------------------------------
// Build

async function main() {
  const date = process.env.DATA_DATE || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`DATA_DATE must be YYYY-MM-DD, got ${date}`);

  const [priceObject, t770, t64] = await Promise.all([fetchPrices(), fetchNvdb(770), fetchNvdb(64)]);

  // --- NVDB quays and routes
  const quays = new Map(); // id -> quay
  for (const o of t64) {
    if (!o.geometri?.wkt) continue;
    const [lon, lat] = quayPoint(o.geometri.wkt);
    const navn = egenskap(o, 'Navn') ?? null;
    quays.set(o.id, {
      id: o.id, name: navn, norm: normName(navn), lon, lat,
      nsr: egenskap(o, 'NSR_Stopplace_ID') ?? null,
      status: egenskap(o, 'Driftsstatus') ?? null,
      parents: (o.relasjoner?.foreldre || []).filter((r) => r.type?.id === 770).flatMap((r) => r.vegobjekter),
    });
  }
  const routes = new Map(); // FDB id -> route
  for (const o of t770) {
    const fdb = egenskap(o, 'FDB_Ferjesambands_Id');
    const g = o.geometri?.wkt ? parseWkt(o.geometri.wkt) : null;
    const lines = !g ? [] : g.type === 'LINESTRING' ? [g.coords] : g.coords;
    const quayIds = new Set((o.relasjoner?.barn || []).filter((r) => r.type?.id === 64).flatMap((r) => r.vegobjekter));
    for (const q of quays.values()) if (q.parents.includes(o.id)) quayIds.add(q.id);
    const r = {
      nvdbId: o.id, routeId: fdb ?? null, name: egenskap(o, 'Navn') ?? null,
      type: egenskap(o, 'Sambandstype') ?? null, autopass: egenskap(o, 'AutoPASS for ferje') ?? null,
      status: egenskap(o, 'Driftsstatus') ?? null, lines, quayIds: [...quayIds].sort((a, b) => a - b),
    };
    if (fdb == null) continue;
    if (routes.has(fdb)) throw new Error(`NVDB 770: duplicate FDB_Ferjesambands_Id ${fdb}`);
    routes.set(fdb, r);
  }
  const quaysByNorm = new Map();
  for (const q of quays.values()) {
    if (!q.norm) continue;
    if (!quaysByNorm.has(q.norm)) quaysByNorm.set(q.norm, []);
    quaysByNorm.get(q.norm).push(q);
  }
  for (const list of quaysByNorm.values()) list.sort((a, b) => a.id - b.id);

  // --- endpoint matching
  // plausibility of a name match: near the route's sailing line, or near the crossing's other end;
  // with neither available (no NVDB line, other end unknown) a unique name is accepted
  const near = (route, pt, otherPt) => {
    if (route?.lines.length && distToLines(pt, route.lines) <= MAX_QUAY_TO_LINE_KM * 1000) return true;
    if (otherPt) return haversineM(pt, otherPt) <= MAX_QUAY_TO_OTHER_END_KM * 1000;
    return !route?.lines.length;
  };
  const fromQuay = (name, q, method) => ({ name, lat: r5(q.lat), lon: r5(q.lon), quayId: q.id, nsr: q.nsr, method });

  async function matchEndpoint(name, route, otherPt) {
    const n = normName(name);
    // 1. quays related to this route in NVDB
    if (route) {
      const own = route.quayIds.map((id) => quays.get(id)).filter(Boolean);
      const exact = own.filter((q) => q.norm === n);
      if (exact.length === 1) return fromQuay(name, exact[0], 'route-quay');
      const loose = own.filter((q) => q.norm && (q.norm.startsWith(`${n} `) || n.startsWith(`${q.norm} `)));
      if (exact.length === 0 && loose.length === 1) return fromQuay(name, loose[0], 'route-quay');
      // spelling variants (Hufthammar/Hufthamar, Ågskaret/Ågskardet): edit distance ≤ 2, only among
      // this route's own quays, only if exactly one is that close
      if (exact.length === 0 && loose.length === 0 && n.length >= 5) {
        const fuzzy = own.filter((q) => q.norm && levenshtein(q.norm, n) <= 2);
        if (fuzzy.length === 1) return fromQuay(name, fuzzy[0], 'route-quay-fuzzy');
      }
    }
    // 2. any NVDB quay with the same name, near this route's line (or, without a line, unique)
    const cands = (quaysByNorm.get(n) || []).filter((q) => near(route, [q.lon, q.lat], otherPt));
    const live = cands.filter((q) => q.status !== 'Nedlagt');
    const pool = live.length ? live : cands;
    if (pool.length === 1) return fromQuay(name, pool[0], 'nvdb-quay');
    if (pool.length > 1 && otherPt) {
      // several same-named quays: take the one nearest the other end of the crossing, if clear-cut
      const d = pool.map((q) => [haversineM(otherPt, [q.lon, q.lat]), q]).sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
      if (d[0][0] < 50000 && d[1][0] > 2 * d[0][0]) return fromQuay(name, d[0][1], 'nvdb-quay');
    }
    // 2b. spelling variant of a nearby NVDB quay (same plausibility rule, must be unique)
    if (n.length >= 5) {
      const fz = [...quays.values()].filter((q) => q.norm && levenshtein(q.norm, n) <= 2 && near(route, [q.lon, q.lat], otherPt));
      if (fz.length === 1 && (route?.lines.length || otherPt)) return fromQuay(name, fz[0], 'nvdb-quay-fuzzy');
    }
    // 3. Entur / NSR stop places by name (ferry or harbour stops only)
    const feats = (await entur(shortName(name))).filter(
      (f) => normName(f.name) === n && f.category.some((c) => c === 'ferryStop' || c === 'harbourPort'),
    );
    const ok = feats.filter((f) => near(route, [f.lon, f.lat], otherPt));
    let pick = ok.length === 1 ? ok[0] : null;
    if (!pick && ok.length > 1 && otherPt) {
      const d = ok.map((f) => [haversineM(otherPt, [f.lon, f.lat]), f]).sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1));
      if (d[0][0] < 50000 && d[1][0] > 2 * d[0][0]) pick = d[0][1];
    }
    if (pick) return { name, lat: r5(pick.lat), lon: r5(pick.lon), quayId: null, nsr: pick.id, method: 'entur-nsr' };
    return { name, lat: null, lon: null, quayId: null, nsr: null, method: 'unmatched' };
  }

  // --- crossings
  const crossings = [];
  const anomalies = { multiPeriod: [], validityMismatch: [] };
  const endpointMemo = new Map(); // routeId|name -> endpoint (a quay name repeats across a route's crossings)
  const memoMatch = async (name, route, routeId, otherPt) => {
    // memoised per route + name; an unmatched end is retried once the other end gives a position
    const k = `${routeId}|${name}`;
    const prev = endpointMemo.get(k);
    if (prev && (prev.method !== 'unmatched' || !otherPt)) return prev;
    const res = await matchEndpoint(name, route, otherPt);
    if (!prev || res.method !== 'unmatched') endpointMemo.set(k, res);
    return res;
  };

  const samband = [...priceObject].sort((a, b) => a.sambandsID - b.sambandsID);
  for (const s of samband) {
    const route = routes.get(s.sambandsID) || null;
    // source order is not meaningful; sort so tie-breaking in matching is order-independent
    const strekninger = [...s.strekninger].sort((x, y) => (x.strekning < y.strekning ? -1 : x.strekning > y.strekning ? 1 : 0));
    for (const st of strekninger) {
      const parts = st.strekning.split(' - ').map((x) => x.trim());
      if (parts.length !== 2) throw new Error(`cannot split crossing name "${st.strekning}" (${s.sambandsID})`);
      // first pass: route quays only; second pass uses the other end to break ties
      let a = await memoMatch(parts[0], route, s.sambandsID, null);
      const b = await memoMatch(parts[1], route, s.sambandsID, a.lat != null ? [a.lon, a.lat] : null);
      if (a.method === 'unmatched' && b.lat != null) a = await memoMatch(parts[0], route, s.sambandsID, [b.lon, b.lat]);

      const byClass = {};
      for (const row of st.priser) (byClass[row.takstklasse] ||= []).push(row);
      const prices = {};
      const periods = [];
      for (const cls of CLASSES) {
        const rows = (byClass[cls] || []).slice().sort((x, y) => String(x.gyldig_fra_dato).localeCompare(String(y.gyldig_fra_dato)));
        if (rows.length > 1) {
          anomalies.multiPeriod.push(`${s.sambandsID} ${st.strekning} ${cls}: ${rows.length} rows`);
          periods.push(...rows.map((r) => ({ class: cls, validFrom: day(r.gyldig_fra_dato), validTo: day(r.gyldig_til_dato), prices: priceBlock(r) })));
        }
        // the row valid on DATA_DATE, else the latest one
        const cur = rows.find((r) => day(r.gyldig_fra_dato) <= date && date < (day(r.gyldig_til_dato) || '9999')) || rows[rows.length - 1];
        prices[cls] = cur ? priceBlock(cur) : null;
      }
      const ref = (byClass.AP1 || st.priser)[0] || {};
      const validFrom = day(ref.gyldig_fra_dato), validTo = day(ref.gyldig_til_dato);
      for (const row of st.priser) {
        if (day(row.gyldig_fra_dato) !== validFrom || day(row.gyldig_til_dato) !== validTo) {
          anomalies.validityMismatch.push(`${s.sambandsID} ${st.strekning} ${row.takstklasse}: ${day(row.gyldig_fra_dato)}…${day(row.gyldig_til_dato)}`);
        }
      }
      const fulls = CLASSES.flatMap((c) => (prices[c] ? [prices[c].full, prices[c].zeroEmission.full] : []));
      const strip = ({ method, ...rest }) => rest;
      const c = {
        id: `${s.sambandsID}:${slug(parts[0])}-${slug(parts[1])}`,
        routeId: s.sambandsID,
        routeName: s.sambandsnavn,
        county: s.fylke ?? null,
        operator: s.operatør_navn ?? null,
        zone: String(st.takstsone),
        name: st.strekning,
        from: strip(a),
        to: strip(b),
        free: fulls.length > 0 && fulls.every((v) => v === 0),
        tollIncluded: Boolean(st.bompenger),
        validFrom,
        validTo,
        prices,
      };
      if (periods.length) c.periods = periods;
      c._match = [a.method, b.method];
      crossings.push(c);
    }
  }
  crossings.sort((x, y) => x.routeId - y.routeId || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  if (crossings.length < MIN_CROSSINGS) {
    throw new Error(`only ${crossings.length} crossings parsed (< ${MIN_CROSSINGS}); refusing to write`);
  }
  const ids = new Set();
  for (const c of crossings) {
    if (ids.has(c.id)) throw new Error(`duplicate crossing id ${c.id}`);
    ids.add(c.id);
  }

  // --- manual crossings (Moss–Horten): check their quays against NVDB
  const manual = JSON.parse(readFileSync(MANUAL, 'utf8'));
  const manualChecks = [];
  for (const m of manual.crossings) {
    for (const end of ['from', 'to']) {
      const q = quays.get(m[end].quayId);
      manualChecks.push({
        id: m.id, end, name: m[end].name, quayId: m[end].quayId,
        nvdbName: q?.name ?? null,
        distM: q && m[end].lat != null ? Math.round(haversineM([m[end].lon, m[end].lat], [q.lon, q.lat])) : null,
      });
    }
    if (crossings.some((c) => c.routeId === m.routeId)) throw new Error(`manual crossing ${m.id} duplicates an AutoPASS route`);
  }

  // --- counts
  const ends = crossings.flatMap((c) => c._match);
  const byMethod = {};
  for (const m of ends) byMethod[m] = (byMethod[m] || 0) + 1;
  const counts = {
    routes: samband.length,
    crossings: crossings.length,
    free: crossings.filter((c) => c.free).length,
    tollIncluded: crossings.filter((c) => c.tollIncluded).length,
    endpoints: ends.length,
    endpointsMatched: ends.filter((m) => m !== 'unmatched').length,
    endpointsByMethod: Object.fromEntries(['route-quay', 'route-quay-fuzzy', 'nvdb-quay', 'nvdb-quay-fuzzy', 'entur-nsr', 'unmatched'].map((k) => [k, byMethod[k] || 0])),
    nvdbRoutes: routes.size,
  };

  const geomSource = {
    kind: 'official',
    text: 'NVDB (Statens vegvesen): object types 770 Ferjesamband (sailing lines, FDB_Ferjesambands_Id) and 64 Ferjekai (quays). Quays not found in NVDB by name: Entur/NSR stop places (NLOD).',
    url: `${NVDB_BASE}/vegobjekter/api/v4/vegobjekter/770`,
    date,
    licence: 'NLOD',
    attribution: NLOD_ATTRIBUTION,
  };
  const out = {
    source: {
      prices: {
        kind: 'official',
        text: 'AutoPASS for ferje price list (autopassferje.no/priser, embedded priceObject). Each crossing is listed in one direction only; the same price is assumed both ways. Toll shares are already included in the prices.',
        url: PRICE_URL,
        date,
        licence: 'not stated; permission requested (D-033)',
      },
      geometry: geomSource,
    },
    counts,
    crossings: crossings.map(({ _match, ...c }) => c),
  };

  // --- routes.geojson
  const features = [...routes.values()]
    .filter((r) => r.lines.length)
    .sort((a, b) => a.routeId - b.routeId)
    .map((r) => {
      const lines = r.lines.map((l) => simplify(l.map(([lon, lat]) => [lon, lat]), SIMPLIFY_M).map(([lon, lat]) => [r5(lon), r5(lat)]));
      return {
        type: 'Feature',
        properties: { routeId: r.routeId, name: r.name, type: r.type, autopass: r.autopass === 'Ja' },
        geometry: lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines },
      };
    });
  const geoText = `{"type":"FeatureCollection","source":${JSON.stringify(geomSource)},"attribution":${JSON.stringify(NLOD_ATTRIBUTION)},"features":[\n${features.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`;
  JSON.parse(geoText); // sanity

  // crossings.json: envelope pretty-printed, one crossing per line (small and diff-friendly)
  const head = toJson({ source: out.source, counts: out.counts }).trimEnd().slice(0, -1).trimEnd();
  const crossText = `${head},\n  "crossings": [\n${out.crossings.map((c) => `    ${JSON.stringify(c)}`).join(',\n')}\n  ]\n}\n`;
  JSON.parse(crossText); // sanity

  const report = renderReport({ quayNames: new Map([...quays.values()].map((q) => [q.id, q.name])), out, crossings, routes, samband, anomalies, manual, manualChecks, geoBytes: Buffer.byteLength(geoText), crossBytes: Buffer.byteLength(crossText), features });

  mkdirSync(dirname(OUT_CROSSINGS), { recursive: true });
  mkdirSync(dirname(OUT_REPORT), { recursive: true });
  writeFileSync(OUT_CROSSINGS, crossText);
  writeFileSync(OUT_ROUTES, geoText);
  writeFileSync(OUT_REPORT, report);
  console.log(`ferries: ${counts.crossings} crossings, ${counts.endpointsMatched}/${counts.endpoints} endpoints located; ` +
    `crossings.json ${crossText.length} B, routes.geojson ${geoText.length} B`);
}

// ---------------------------------------------------------------------------------------------
// Report

function renderReport({ quayNames, out, crossings, routes, samband, anomalies, manual, manualChecks, geoBytes, crossBytes, features }) {
  const L = [];
  const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
  const pct = (a, b) => `${((100 * a) / b).toFixed(1)} %`;
  const tbl = (rows) => rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
  const c = out.counts;
  const ap1 = (x) => x.prices.AP1;

  L.push('# Ferry data report', '');
  L.push('Generated by `node scripts/build-ferries.mjs`. Do not edit by hand.', '');
  L.push(`- Prices: ${out.source.prices.url} (checked ${out.source.prices.date}; licence ${out.source.prices.licence}).`);
  L.push(`- Geometry: NVDB 770/64 (checked ${out.source.geometry.date}; NLOD). ${NLOD_ATTRIBUTION}.`);
  L.push(`- Files: \`data/ferries/crossings.json\` ${kb(crossBytes)}, \`data/ferries/routes.geojson\` ${kb(geoBytes)} (${features.length} routes, Douglas–Peucker ${SIMPLIFY_M} m, 5 dp).`);
  L.push('');
  L.push('## Assumptions', '');
  L.push('- Each crossing appears in the price list in one direction only ("A - B"). The same price is assumed for B → A.');
  L.push('- Prices already include the toll share (`bompenger`) where `tollIncluded` is true; `tollShare` says how much, per discount variant. Do not add the toll again.');
  L.push('- `validTo` is copied as published (`gyldig_til_dato`); whether that day is inclusive is not stated.');
  L.push('- Only classes AP1 (car 0–6 m), AP2 (6–8 m) and MC are kept.');
  L.push('');

  L.push('## Counts', '');
  L.push(tbl([['Item', 'Count'], ['---', '---:'],
    ['Routes (samband) in the price list', c.routes], ['Crossings (strekninger)', c.crossings],
    ['Free crossings (every kept class 0 kr)', c.free], ['Crossings with toll included', c.tollIncluded],
    ['NVDB 770 routes', c.nvdbRoutes]]));
  L.push('');
  const by = (key) => {
    const m = new Map();
    for (const x of crossings) {
      const k = key(x) ?? '(none)';
      const e = m.get(k) || { routes: new Set(), n: 0, free: 0 };
      e.routes.add(x.routeId); e.n++; if (x.free) e.free++;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  };
  L.push('### By county', '');
  L.push(tbl([['County', 'Routes', 'Crossings', 'Free'], ['---', '---:', '---:', '---:'],
    ...by((x) => x.county).map(([k, e]) => [k, e.routes.size, e.n, e.free])]));
  L.push('');
  L.push('### By NVDB route type (Sambandstype)', '');
  L.push(tbl([['Type', 'Routes', 'Crossings', 'Free'], ['---', '---:', '---:', '---:'],
    ...by((x) => routes.get(x.routeId)?.type ?? '(no NVDB route)').map(([k, e]) => [k, e.routes.size, e.n, e.free])]));
  L.push('');

  L.push('## Zones and anomalies', '');
  const zones = new Map();
  for (const x of crossings) zones.set(x.zone, (zones.get(x.zone) || 0) + 1);
  const zsort = [...zones.entries()].sort((a, b) => {
    const na = Number(a[0]), nb = Number(b[0]);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    return Number.isFinite(na) ? -1 : Number.isFinite(nb) ? 1 : a[0] < b[0] ? -1 : 1;
  });
  L.push(`Zones: ${zsort.map(([z, n]) => `${z} (${n})`).join(', ')}.`, '');
  const z0priced = crossings.filter((x) => x.zone === '0' && !x.free);
  L.push(`**Zone 0 but not free (${z0priced.length}):**`, '');
  for (const x of z0priced) {
    L.push(`- ${x.id} (${x.routeName}): AP1 ${ap1(x)?.full} kr, of which toll share ${ap1(x)?.tollShare.full} kr.`);
  }
  if (!z0priced.length) L.push('- none');
  L.push('');
  const freeNon0 = crossings.filter((x) => x.zone !== '0' && x.free);
  L.push(`**Free but not zone 0 (${freeNon0.length}):** ${freeNon0.map((x) => x.id).join(', ') || 'none'}`, '');
  const tz = crossings.filter((x) => !/^\d+$/.test(x.zone));
  L.push(`**Non-numeric zones (${tz.length}):**`, '');
  for (const x of tz) L.push(`- zone ${x.zone}: ${x.id}, AP1 ${ap1(x)?.full ?? 'n/a'} kr${x.tollIncluded ? ` (toll share ${ap1(x)?.tollShare.full} kr)` : ''}; classes kept: ${CLASSES.filter((k) => x.prices[k]).join(', ')}`);
  L.push('');
  const z34 = crossings.filter((x) => x.zone === '34');
  const z34p = [...new Set(z34.map((x) => ap1(x)?.full))].sort((a, b) => a - b);
  L.push(`**Zone 34 (${z34.length} crossings, routes ${[...new Set(z34.map((x) => x.routeId))].join(', ')}):** AP1 price(s) ${z34p.join(', ')} kr — one flat price for every pair of stops.`, '');
  const missing = crossings.filter((x) => CLASSES.some((k) => !x.prices[k]));
  L.push(`**Crossings missing a kept class (${missing.length}):** ${missing.map((x) => `${x.id} (${CLASSES.filter((k) => !x.prices[k]).join(', ')})`).join('; ') || 'none'}`, '');
  L.push(`**Several price periods for one class:** ${anomalies.multiPeriod.length ? anomalies.multiPeriod.join('; ') : 'none'}`, '');
  L.push(`**Classes with a different validity period than AP1:** ${anomalies.validityMismatch.length ? anomalies.validityMismatch.join('; ') : 'none'}`, '');
  const vf = new Map();
  for (const x of crossings) vf.set(`${x.validFrom} → ${x.validTo}`, (vf.get(`${x.validFrom} → ${x.validTo}`) || 0) + 1);
  L.push(`**Validity periods:** ${[...vf.entries()].sort().map(([k, n]) => `${k} (${n})`).join(', ')}`, '');

  L.push('## Toll included', '');
  for (const x of crossings.filter((y) => y.tollIncluded)) {
    const p = ap1(x);
    L.push(`- ${x.id}: AP1 ${p?.full} kr incl. ${p?.tollShare.full} kr toll; with tag ${p?.tag10} kr incl. ${p?.tollShare.tag10} kr toll.`);
  }
  L.push('');

  L.push('## Quay matching', '');
  const ends = crossings.flatMap((x) => [['from', x, x._match[0]], ['to', x, x._match[1]]]);
  const count = (m) => ends.filter((e) => e[2] === m).length;
  L.push('Each crossing name "A - B" is split and each end is located by, in order:', '',
    '1. `route-quay`: a quay related to the route in NVDB (770 → 64) with the same name; `route-quay-fuzzy`: the only one of those quays within edit distance 2 (spelling variants).',
    `2. \`nvdb-quay\`: any NVDB quay with the same name within ${MAX_QUAY_TO_LINE_KM} km of the route's sailing line or ${MAX_QUAY_TO_OTHER_END_KM} km of the crossing's other end (with no NVDB line and no known other end, a unique name is accepted).`,
    '   `nvdb-quay-fuzzy`: the only NVDB quay within edit distance 2 that passes the same distance rule (never used without a line or a known other end).',
    '3. `entur-nsr`: an Entur/NSR stop place of category ferryStop or harbourPort with the same name, same distance rule.', '',
    'When several same-named quays qualify, the one clearly nearest the other end wins. Names are compared lowercase with æ/ø/å and accents folded and trailing quay words (ferjekai, kai, hurtigbåtkai, …) removed.', '');
  L.push(tbl([['Method', 'Endpoints', 'Share'], ['---', '---:', '---:'],
    ...['route-quay', 'route-quay-fuzzy', 'nvdb-quay', 'nvdb-quay-fuzzy', 'entur-nsr', 'unmatched'].map((m) => [m, count(m), pct(count(m), ends.length)]),
    ['**located**', ends.length - count('unmatched'), pct(ends.length - count('unmatched'), ends.length)]]));
  L.push('');
  const located = crossings.filter((x) => x.from.lat != null && x.to.lat != null).length;
  L.push(`Crossings with both ends located: ${located} of ${crossings.length} (${pct(located, crossings.length)}). Unlocated ends keep \`lat/lon: null\` and must be priced "unknown", never 0.`, '');
  const un = new Map();
  for (const [, x, m] of ends) if (m === 'unmatched') {
    for (const end of [x.from, x.to]) if (end.lat == null) {
      const k = `${x.routeId} ${x.routeName}: ${end.name}`;
      un.set(k, (un.get(k) || 0) + 1);
    }
  }
  L.push(`### Unmatched endpoints (${count('unmatched')} endpoint slots, ${un.size} distinct quay names)`, '');
  for (const [k, n] of [...un.entries()].sort()) L.push(`- ${k} (${n} crossing${n > 1 ? 's' : ''})`);
  if (!un.size) L.push('- none');
  L.push('');
  const fz = new Map();
  for (const [side, x, m] of ends) if (m.endsWith('-fuzzy')) {
    const e = x[side];
    fz.set(`${x.routeId} (${m}): "${e.name}" → NVDB quay ${e.quayId} ${JSON.stringify(quayNames.get(e.quayId) ?? '')}`, 1);
  }
  L.push(`### Spelling-variant matches (${fz.size}; check these)`, '');
  for (const k of [...fz.keys()].sort()) L.push(`- ${k}`);
  if (!fz.size) L.push('- none');
  L.push('');

  const lens = crossings
    .filter((x) => x.from.lat != null && x.to.lat != null)
    .map((x) => [haversineM([x.from.lon, x.from.lat], [x.to.lon, x.to.lat]) / 1000, x])
    .sort((a, b) => b[0] - a[0] || (a[1].id < b[1].id ? -1 : 1));
  L.push('### Longest straight-line crossings (plausibility check of the matching)', '');
  for (const [km, x] of lens.slice(0, 10)) L.push(`- ${x.id}: ${km.toFixed(1)} km`);
  L.push(`- shortest: ${lens.slice(-3).reverse().map(([km, x]) => `${x.id} ${km.toFixed(2)} km`).join(', ')}`);
  L.push('');

  L.push('## Price list vs NVDB routes', '');
  const priced = new Set(samband.map((s) => s.sambandsID));
  const noPrice = [...routes.values()].filter((r) => !priced.has(r.routeId)).sort((a, b) => a.routeId - b.routeId);
  const manualIds = new Set(manual.crossings.map((m) => m.routeId));
  L.push(`### NVDB 770 routes with no AutoPASS prices (${noPrice.length})`, '');
  for (const r of noPrice) L.push(`- ${r.routeId} ${r.name} (${r.type}; AutoPASS for ferje: ${r.autopass ?? 'n/a'}; ${r.status ?? 'n/a'})${manualIds.has(r.routeId) ? ' — priced by hand in manual.json' : ''}`);
  L.push('');
  const noGeom = samband.filter((s) => !routes.get(s.sambandsID)?.lines.length);
  L.push(`### Priced routes with no NVDB sailing line (${noGeom.length})`, '');
  for (const s of noGeom) L.push(`- ${s.sambandsID} ${s.sambandsnavn} (${s.strekninger.length} crossings)`);
  if (!noGeom.length) L.push('- none');
  L.push('');

  L.push('## Manual crossings (data/ferries/manual.json)', '');
  for (const m of manual.crossings) {
    L.push(`- ${m.id}: AP1 ${m.prices.AP1?.full ?? 'n/a'} kr full, ${m.prices.AP1?.tag10 ?? 'n/a'} kr with tag; source ${m.source.url} (checked ${m.source.date}; valid ${m.validFrom ?? '?'} → ${m.validTo ?? '?'}).`);
  }
  for (const k of manualChecks) L.push(`  - ${k.id} ${k.end} "${k.name}" vs NVDB quay ${k.quayId} "${k.nvdbName ?? 'NOT FOUND'}": ${k.distM ?? '?'} m apart.`);
  L.push('');
  return `${L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
