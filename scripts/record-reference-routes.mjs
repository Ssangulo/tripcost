// Records the reference routes used by tests/route-reference.test.js (R1 golden tests).
//
// Run by hand, never in CI:   node scripts/record-reference-routes.mjs [--force] [id …]
//   --rewrite  re-trim and re-serialise the stored fixtures (no network), after a trimming change.
//
// For each pair it asks two routers once:
//   (a) FOSSGIS Valhalla /route (the router the live page uses, D-030), and
//   (b) Statens vegvesen's open route API v2 (UTM33 coordinates; lists the toll stations it passes).
// The answers are trimmed to what the tests read and written to tests/fixtures/routes/<id>/
// {valhalla.json, vegvesen-v2.json, meta.json}. A pair whose fixture already exists is skipped
// unless --force is given. meta.json `expected` is preserved on re-recording (it holds the
// hand-verified known differences and the snapshot totals).
//
// Politeness: one request at a time, at least 1.5 s between two requests to the same host, and a hard
// cap of 40 requests per run. Licences: see tests/fixtures/routes/README.md.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { utm33ToWgs84, haversineM } from '../src/model/route/geo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'fixtures', 'routes');
const UA = 'tripcost-reference-recorder (github.com/Ssangulo/tripcost)';
const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
const VEGVESEN = 'https://www.vegvesen.no/ws/no/vegvesen/ruteplan/routingservice_v2_0/open/routingService';
const MIN_GAP_MS = 1500;
const MAX_REQUESTS = 40;

// ---------------------------------------------------------------------------------------------
// Reference pairs. Points are city-centre / address points on or next to a public road.
// ---------------------------------------------------------------------------------------------
const P = {
  trondheim: { name: 'Trondheim, Torvet', lat: 63.43049, lon: 10.39506 },
  oslo: { name: 'Oslo S (Jernbanetorget)', lat: 59.91116, lon: 10.75003 },
  stavanger: { name: 'Stavanger sentrum (Domkirken)', lat: 58.96998, lon: 5.73311 },
  bergen: { name: 'Bergen sentrum (Torgallmenningen)', lat: 60.39299, lon: 5.32415 },
  sogndal: { name: 'Sogndal sentrum', lat: 61.22955, lon: 7.10085 },
  drammen: { name: 'Drammen, Bragernes torg', lat: 59.74389, lon: 10.20449 },
  os: { name: 'Osøyro (Bjørnafjorden)', lat: 60.18665, lon: 5.46855 },
  heimdal: { name: 'Heimdal sentrum', lat: 63.35041, lon: 10.35758 },
  kristiansand: { name: 'Kristiansand sentrum (Torvet)', lat: 58.14634, lon: 7.99545 },
  bodo: { name: 'Bodø sentrum', lat: 67.28263, lon: 14.37960 },
  aa: { name: 'Å i Lofoten', lat: 67.87933, lon: 12.98081 },
  moss: { name: 'Moss sentrum', lat: 59.43403, lon: 10.65772 },
  horten: { name: 'Horten sentrum', lat: 59.41721, lon: 10.48332 },
  tynset: { name: 'Tynset sentrum', lat: 62.27560, lon: 10.78075 },
  alvdal: { name: 'Alvdal sentrum', lat: 62.10862, lon: 10.62738 },
};

export const PAIRS = [
  { id: 'trondheim-oslo', from: P.trondheim, to: P.oslo, purpose: 'Long E6 route; direction pair with oslo-trondheim. Also carries the cross-January case (no own fixture): same geometry, departure 2026-12-31 23:30 Oslo time, so passings after midnight use the 2027 station records.' },
  { id: 'oslo-trondheim', from: P.oslo, to: P.trondheim, purpose: 'Reverse of trondheim-oslo: one-way stations must flip.' },
  { id: 'stavanger-bergen', from: P.stavanger, to: P.bergen, purpose: 'Two ferries (Mortavika–Arsvågen, Halhjem–Sandvikvåg), Nord-Jæren and the Bergen ring; Vegvesen sums without the hour rule.' },
  { id: 'bergen-sogndal', from: P.bergen, to: P.sogndal, purpose: 'Sognefjord ferry (Lavik–Oppedal or Hella–Vangsnes, whichever the router takes).' },
  { id: 'oslo-inbound', from: P.drammen, to: P.oslo, purpose: 'Crosses Bygrensen inbound: rush hour (07:30) vs 11:00.' },
  { id: 'oslo-outbound', from: P.oslo, to: P.drammen, purpose: 'Reverse of oslo-inbound: Bygrensen is charged inbound only.' },
  { id: 'bergen-ring-in', from: P.os, to: P.bergen, purpose: 'Into the Bergen ring from the south (E39 from Os).' },
  { id: 'bergen-ring-out', from: P.bergen, to: P.os, purpose: 'Out of the Bergen ring (reverse of bergen-ring-in).' },
  { id: 'trondheim-cordons', from: P.heimdal, to: P.trondheim, purpose: 'Heimdal → Trondheim sentrum across the Miljøpakken cordons.' },
  { id: 'kristiansand-stavanger', from: P.kristiansand, to: P.stavanger, purpose: 'E39 Sørlandet: Kristiansand ring, E39 projects, Nord-Jæren.' },
  { id: 'bodo-moskenes', from: P.bodo, to: P.aa, purpose: 'Bodø → Å i Lofoten via the Bodø–Moskenes ferry (a router may instead drive via Lofast; record what it returns).' },
  { id: 'moss-horten', from: P.moss, to: P.horten, purpose: 'Moss–Horten ferry (manual crossing, data/ferries/manual.json).' },
  { id: 'no-toll', from: P.tynset, to: P.alvdal, purpose: 'Short rural route in Innlandet (Rv3 Tynset–Alvdal) with no toll stations.' },
];

// ---------------------------------------------------------------------------------------------
// WGS84 → UTM zone 33N (EPSG:25833), forward Krüger series to the 4th order, GRS80.
// The inverse in geo.js uses the same series; the round trip is checked below (< 1 m).
// ---------------------------------------------------------------------------------------------
export function wgs84ToUtm33(lon, lat) {
  const rad = (d) => (d * Math.PI) / 180;
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9996;
  const n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const alpha = [
    n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3 + (41 / 180) * n ** 4,
    (13 / 48) * n ** 2 - (3 / 5) * n ** 3 + (557 / 1440) * n ** 4,
    (61 / 240) * n ** 3 - (103 / 140) * n ** 4,
    (49561 / 161280) * n ** 4,
  ];
  const phi = rad(lat);
  const dl = rad(lon) - rad(15);
  const c = (2 * Math.sqrt(n)) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - c * Math.atanh(c * Math.sin(phi)));
  const xiP = Math.atan2(t, Math.cos(dl));
  const etaP = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let xi = xiP;
  let eta = etaP;
  for (let j = 1; j <= 4; j++) {
    xi += alpha[j - 1] * Math.sin(2 * j * xiP) * Math.cosh(2 * j * etaP);
    eta += alpha[j - 1] * Math.cos(2 * j * xiP) * Math.sinh(2 * j * etaP);
  }
  return [500000 + k0 * A * eta, k0 * A * xi];
}

function utmChecked(pt) {
  const [e, n] = wgs84ToUtm33(pt.lon, pt.lat);
  const back = utm33ToWgs84(e, n);
  const err = haversineM([pt.lon, pt.lat], back);
  if (!(err < 1)) throw new Error(`UTM33 round trip for ${pt.name} is off by ${err.toFixed(3)} m`);
  return [e, n];
}

// ---------------------------------------------------------------------------------------------
// Polite fetch: serial, ≥ 1.5 s per host, hard cap per run.
// ---------------------------------------------------------------------------------------------
let requests = 0;
const lastByHost = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function politeFetch(url, init = {}) {
  if (requests >= MAX_REQUESTS) throw new Error(`request cap (${MAX_REQUESTS}) reached; stopping`);
  const host = new URL(url).host;
  const wait = (lastByHost.get(host) || 0) + MIN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  requests++;
  try {
    const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`${host} HTTP ${res.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text);
  } finally {
    lastByHost.set(host, Date.now());
  }
}

// ---------------------------------------------------------------------------------------------
// Trimming
// ---------------------------------------------------------------------------------------------
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

function trimValhallaTrip(trip) {
  return {
    legs: trip.legs.map((leg) => ({
      shape: leg.shape,
      maneuvers: leg.maneuvers.map((m) =>
        pick(m, ['type', 'begin_shape_index', 'end_shape_index', 'time', 'length', 'toll', 'street_names', 'instruction']),
      ),
    })),
    summary: trip.summary,
  };
}

function trimValhalla(res) {
  return {
    trip: trimValhallaTrip(res.trip),
    alternates: (res.alternates || []).map((a) => ({ trip: trimValhallaTrip(a.trip) })),
  };
}

const KEEP_ROAD_FEATURES = new Set(['nvdb:bomstasjon', 'nvdb:ferge']);
// Vegvesen alternatives longer than this multiple of its first route are long detours (e.g. Bodø→Å
// by road instead of the ferry). They add nothing to the matcher test and would bloat the repo.
const MAX_ALT_RATIO = 1.5;

/** Idempotent: a trimmed answer trims to itself, so --rewrite can re-apply new rules offline. */
function trimVegvesen(res) {
  const main = res.routes.features[0].attributes.Total_Meters;
  const keep = res.routes.features.map((f, i) => i === 0 || f.attributes.Total_Meters <= MAX_ALT_RATIO * main);
  return {
    routes: {
      features: res.routes.features
        .filter((_, i) => keep[i])
        .map((f) => ({ attributes: f.attributes, geometry: { paths: f.geometry.paths } })),
    },
    directions: res.directions
      .filter((_, i) => keep[i])
      .map((d) => ({
        routeId: d.routeId,
        routeName: d.routeName,
        summary: { statistics: d.summary.statistics, totalLength: d.summary.totalLength, totalTime: d.summary.totalTime },
        features: d.features.map((m) => {
          const a = m.attributes;
          const out = pick(a, ['text', 'length', 'time']);
          const rf = (a.roadFeatures || [])
            .filter((r) => KEEP_ROAD_FEATURES.has(r.attributeType))
            .map((r) => pick(r, ['attributeType', 'id', 'location', 'values']));
          if (rf.length) out.roadFeatures = rf;
          return { attributes: out };
        }),
      })),
  };
}

// ---------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------
/** Stable JSON, 2-space indent, but arrays of numbers (coordinates) stay on one line. */
export function stable(o) {
  const isNums = (a) => Array.isArray(a) && a.every((x) => typeof x === 'number');
  const ser = (v, ind) => {
    if (Array.isArray(v)) {
      if (v.length === 0) return '[]';
      if (isNums(v)) return JSON.stringify(v);
      if (v.every(isNums)) return `[${v.map((x) => JSON.stringify(x)).join(',')}]`;
      const i2 = ind + '  ';
      return `[\n${v.map((x) => i2 + ser(x, i2)).join(',\n')}\n${ind}]`;
    }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length === 0) return '{}';
      const i2 = ind + '  ';
      return `{\n${keys.map((k) => `${i2}${JSON.stringify(k)}: ${ser(v[k], i2)}`).join(',\n')}\n${ind}}`;
    }
    return JSON.stringify(v);
  };
  return ser(o, '') + '\n';
}
const exists = (p) => access(p).then(() => true, () => false);

async function writePair(pair, rawValhalla, rawVegvesen) {
  const dir = join(OUT, pair.id);
  await mkdir(dir, { recursive: true });
  const metaPath = join(dir, 'meta.json');
  const old = (await exists(metaPath)) ? JSON.parse(await readFile(metaPath, 'utf8')) : {};
  const v = trimValhalla(rawValhalla);
  const g = trimVegvesen(rawVegvesen);
  const meta = {
    id: pair.id,
    from: pair.from,
    to: pair.to,
    recorded: old.recorded && !rawValhalla.fresh ? old.recorded : new Date().toISOString().slice(0, 10),
    purpose: pair.purpose,
    recordedSummary: {
      valhallaKm: [v.trip, ...v.alternates.map((a) => a.trip)].map((t) => t.summary.length),
      vegvesenKm: g.routes.features.map((f) => Math.round(f.attributes.Total_Meters / 100) / 10),
      vegvesenTollSmall: g.routes.features.map((f) => f.attributes['Total_Toll small']),
    },
    expected: old.expected || {},
  };
  await writeFile(join(dir, 'valhalla.json'), stable(v));
  await writeFile(join(dir, 'vegvesen-v2.json'), stable(g));
  await writeFile(metaPath, stable(meta));
  const s = meta.recordedSummary;
  console.log(`${pair.id}: valhalla ${s.valhallaKm.join('/')} km; vegvesen ${s.vegvesenKm.join('/')} km, toll_small ${s.vegvesenTollSmall.join('/')}`);
}

async function recordPair(pair) {
  const valhalla = await politeFetch(VALHALLA, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      locations: [
        { lat: pair.from.lat, lon: pair.from.lon },
        { lat: pair.to.lat, lon: pair.to.lon },
      ],
      costing: 'auto',
      alternates: 2,
      units: 'kilometers',
    }),
  });
  const [e1, n1] = utmChecked(pair.from);
  const [e2, n2] = utmChecked(pair.to);
  const stops = `${e1.toFixed(1)},${n1.toFixed(1)};${e2.toFixed(1)},${n2.toFixed(1)}`;
  const vegvesen = await politeFetch(`${VEGVESEN}?stops=${stops}&returnGeometry=true&format=json`);
  if (vegvesen.error) throw new Error(`Vegvesen error for ${pair.id}: ${JSON.stringify(vegvesen.error)}`);
  Object.defineProperty(valhalla, 'fresh', { value: true });
  await writePair(pair, valhalla, vegvesen);
}

/** --rewrite: re-apply the trimming and serialisation to the stored fixtures, without any request. */
async function rewritePair(pair) {
  const dir = join(OUT, pair.id);
  const v = JSON.parse(await readFile(join(dir, 'valhalla.json'), 'utf8'));
  const g = JSON.parse(await readFile(join(dir, 'vegvesen-v2.json'), 'utf8'));
  await writePair(pair, v, g);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const rewrite = args.includes('--rewrite');
  const ids = args.filter((a) => !a.startsWith('--'));
  const unknown = ids.filter((id) => !PAIRS.some((p) => p.id === id));
  if (unknown.length) throw new Error(`unknown pair id(s): ${unknown.join(', ')}`);
  const todo = PAIRS.filter((p) => ids.length === 0 || ids.includes(p.id));
  for (const pair of todo) {
    const done = (await exists(join(OUT, pair.id, 'valhalla.json'))) && (await exists(join(OUT, pair.id, 'vegvesen-v2.json')));
    if (rewrite) {
      if (done) await rewritePair(pair);
      else console.log(`${pair.id}: no fixture to rewrite`);
      continue;
    }
    if (done && !force) {
      console.log(`${pair.id}: fixture exists, skipped (use --force to re-record)`);
      continue;
    }
    try {
      await recordPair(pair);
    } catch (err) {
      console.error(`${pair.id}: FAILED: ${err.message}`);
      if (/request cap/.test(err.message)) break;
    }
  }
  console.log(`${requests} request(s) made.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
