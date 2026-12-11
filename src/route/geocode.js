/**
 * Geocoding for the route planner (phase R2, decision D-048): turn what the user types into a point,
 * and a map click back into a name.
 *
 * Sources (no key, CORS, © Kartverket, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/):
 * - Addresses: https://ws.geonorge.no/adresser/v1/ (`/sok`, `/punktsok`).
 * - Place names: https://api.kartverket.no/stedsnavn/v1/ (`/navn`, `/punkt`).
 * Both are asked for ETRS89 (`utkoordsys=4258`), within a metre of WGS84. Addresses give
 * `representasjonspunkt.lat/lon`; place names give `representasjonspunkt.nord` (= latitude) and
 * `representasjonspunkt.øst` (= longitude).
 *
 * Decisions (evidence: tests/fixtures/geocode/, recorded 2026-12-04):
 * - One search = 2 requests in parallel (addresses + place names), plus a fuzzy retry of both only
 *   when both prefix searches found nothing (a typo such as "Lillehamer").
 * - Place names are asked for 50 hits (`PLACE_HITS`): for "Ål*" the town of Ål is not in the API's
 *   top 10 but is 16th of the top 50. We rank locally and return `limit`. With `filtrer` the 50 hits
 *   stay a few kB. Addresses are asked for 20 (`ADDRESS_HITS`): one street fills 10 hits with its
 *   house numbers ("Bergen*" gave 2 streets in 10), and only one per street is shown unless the
 *   query has a house number.
 * - The ranking is ours (the place-name API has no type filter); see `rankResults`.
 * - Foreign exonyms (place names with no Norwegian kommune, e.g. Danish "Ålborg") are dropped by
 *   `parsePlaces`: places abroad come from Photon (E3, below), with their country.
 * - Coordinates are rounded to 5 decimals (~1 m), the same rounding as the URL state and the router
 *   cache key.
 *
 * Europe (phase E3, D-096): Photon (src/route/photon.js, OpenStreetMap data) runs beside Kartverket
 * for places abroad. Its Norwegian hits are dropped (Kartverket covers Norway better), and a Photon
 * failure, timeout or throttle never breaks the Norwegian search: Kartverket's results come back
 * alone. Reverse lookup asks Photon only when Kartverket names nothing. Photon's hits carry
 * `country` (ISO code); Kartverket's do not (Norway).
 *
 * Runs in the browser (global fetch) and in Node tests (injected `fetchImpl`). No dependencies.
 */
import { haversineM } from '../model/route/geo.js';
import {
  parsePhoton, photonSearchUrl, photonReverseUrl, regionFrom, DEFAULT_BIAS,
  PHOTON_MIN_LENGTH, PHOTON_TIMEOUT_MS, PHOTON_PAUSE_MS,
} from './photon.js';

export const ADDRESS_API = 'https://ws.geonorge.no/adresser/v1';
export const PLACE_API = 'https://api.kartverket.no/stedsnavn/v1';
export const MIN_QUERY_LENGTH = 2;
export const ADDRESS_HITS = 20;
export const PLACE_HITS = 50;
export const REVERSE_ADDRESS_RADIUS_M = 200;
export const REVERSE_PLACE_RADIUS_M = 500;
export const REVERSE_ADDRESS_HITS = 5;
/** The /punkt answer is not sorted by distance (recorded: 129, 330, 44, 274, 21 m), so ask for more. */
export const REVERSE_PLACE_HITS = 50;
/** Same name within this distance = the same place. */
export const DEDUPE_M = 200;
/** A town and its "X kommune" merge when their points are this close (Bergen: 230 m, Steinkjer: 225 m). */
export const KOMMUNE_MERGE_M = 20000;

// Only the fields we parse (payload size). The fixtures keep every field.
const ADDRESS_FIELDS = ['adressetekst', 'postnummer', 'poststed', 'kommunenavn', 'objtype', 'adresseid', 'representasjonspunkt'];
export const ADDRESS_FILTER = ADDRESS_FIELDS.map((f) => `adresser.${f}`).join(',');
export const REVERSE_ADDRESS_FILTER = `${ADDRESS_FILTER},adresser.meterDistanseTilPunkt`;
export const PLACE_FILTER = ['skrivemåte', 'navneobjekttype', 'kommuner', 'representasjonspunkt', 'stedsnummer']
  .map((f) => `navn.${f}`).join(',');
export const REVERSE_PLACE_FILTER = ['stedsnavn', 'navneobjekttype', 'representasjonspunkt', 'stedsnummer', 'meterFraPunkt']
  .map((f) => `navn.${f}`).join(',');

/**
 * Settlement types, in the order they rank among themselves. Kartverket's Norwegian types, with
 * Photon's `osm:` types (src/route/photon.js) slotted in beside their nearest Norwegian match.
 */
export const SETTLEMENT_TYPES = [
  'By', 'osm:city', 'Tettsted', 'osm:town', 'Tettbebyggelse', 'Bydel', 'Tettsteddel', 'osm:suburb',
  'Bygdelag (bygd)', 'Bygd', 'osm:village', 'Grend', 'osm:hamlet', 'Boligfelt', 'Kommune', 'osm:municipality',
];
/** Nature features: ranked last (you rarely drive to a fjord). Any other type ranks between. */
export const NATURE_TYPES = new Set([
  'Fjord', 'Fjordmunning', 'Elv', 'Elvesving', 'Bekk', 'Foss', 'Stryk', 'Innsjø', 'Tjern', 'Pytt', 'Lon', 'Gruppe av tjern',
  'Gruppe av vann', 'Øy i sjø', 'Øy i ferskvann', 'Holme i sjø', 'Holme i ferskvann', 'Øygruppe i sjø', 'Øygruppe i ferskvann',
  'Holmegruppe i sjø', 'Holmegruppe i ferskvann', 'Skjær', 'Båe i sjø', 'Grunne i sjø', 'Grunne i ferskvann', 'Fjell',
  'Fjellområde', 'Fjellside', 'Fjellkant', 'Topp', 'Berg', 'Ås', 'Høyde', 'Haug', 'Hei', 'Bakke', 'Li', 'Dal', 'Skar', 'Juv',
  'Kløft', 'Egg', 'Rygg', 'Ur', 'Stein', 'Hylle', 'Slette', 'Vidde', 'Myr', 'Skog', 'Mo', 'Eid', 'Isbre', 'Fonn', 'Bre',
  'Vik i sjø', 'Vik i ferskvann', 'Bukt i sjø', 'Bukt i ferskvann', 'Sund i sjø', 'Sund i ferskvann', 'Sjøstykke', 'Havområde',
  'Havdyp', 'Nes i sjø', 'Nes i ferskvann', 'Nes ved elver', 'Halvøy i sjø', 'Halvøy i ferskvann', 'Strand', 'Botn',
  'Senkning', 'Klakk', 'Verneområde', 'osm:nature',
]);

const ERROR_CODES = ['aborted', 'offline', 'unavailable', 'bad-response'];
/** Every geocoder error code, for the UI's localised messages (R3). */
export const GEO_ERROR_CODES = [...ERROR_CODES];

/**
 * Matrikkel addresses ("115/66": gnr/bnr, no street) mean nothing to most users. Search hides
 * them unless the query itself looks like one; reverse lookup uses them only as a last resort.
 */
export const isMatrikkel = (r) => r.kind === 'address' && r.type === 'Matrikkeladresse';
export const looksLikeMatrikkel = (q) => /\d+\s*\/\s*\d+/.test(q ?? '');

// ---------------------------------------------------------------- small pure helpers

/** Round to 5 decimals (~1 m). */
export const round5 = (x) => Math.round(x * 1e5) / 1e5;

/** Case- and diacritic-insensitive form for comparing names: "Ålesund" -> "alesund", "Tromsø" -> "tromso". */
export function normalizeName(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o')
    .normalize('NFKD').replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const SMALL_WORDS = new Set(['i', 'på', 'og', 'ved', 'av', 'til']);

/** "TRONDHEIM" -> "Trondheim", "MO I RANA" -> "Mo i Rana". Strings that are not all upper case are kept. */
export function titleCase(s) {
  const str = String(s ?? '').trim();
  if (!str || str !== str.toUpperCase() || str === str.toLowerCase()) return str;
  return str.toLowerCase().split(/(\s+)/).map((word, i) => {
    if (/^\s+$/.test(word) || (i > 0 && SMALL_WORDS.has(word))) return word;
    return word.replace(/(^|[-/])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase());
  }).join('');
}

function geoError(code, message, extra = {}) {
  const err = new Error(message ?? `geocoding ${code}`);
  err.code = code;
  return Object.assign(err, extra);
}

const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// ---------------------------------------------------------------- parsing

/**
 * Results from an address answer (`/sok` or `/punktsok`). Label "Kongens gate 1", sublabel
 * "7011 Trondheim" (plus " · <kommune>" when the post town is in another kommune).
 */
export function parseAddresses(json) {
  if (!json || !Array.isArray(json.adresser)) throw geoError('bad-response', 'address answer without "adresser"');
  const out = [];
  for (const a of json.adresser) {
    const lat = Number(a?.representasjonspunkt?.lat);
    const lon = Number(a?.representasjonspunkt?.lon);
    if (!validPoint(lat, lon) || !a.adressetekst) continue;
    const town = titleCase(a.poststed);
    const kommune = titleCase(a.kommunenavn);
    const place = [a.postnummer, town].filter(Boolean).join(' ');
    const sublabel = kommune && normalizeName(kommune) !== normalizeName(town)
      ? [place, kommune].filter(Boolean).join(' · ') : place;
    out.push({
      id: `adr:${a.adresseid ?? `${round5(lat)},${round5(lon)}`}`,
      label: a.adressetekst,
      sublabel,
      kind: 'address',
      type: a.objtype ?? 'Adresse',
      lon: round5(lon),
      lat: round5(lat),
    });
  }
  return out;
}

/**
 * Results from a place-name answer (`/navn` or `/punkt`). Label = the name, sublabel = its
 * kommune(s) ("Steinkjer"); the Norwegian type ("By") is in `type` for the UI to localise.
 * `/navn` hits with no kommune are foreign exonyms (Ålborg, Ålbæk) and are dropped.
 * `/punkt` hits carry their names in `stedsnavn[]` and no kommune at all.
 */
export function parsePlaces(json) {
  if (!json || !Array.isArray(json.navn)) throw geoError('bad-response', 'place-name answer without "navn"');
  const out = [];
  for (const n of json.navn) {
    const lat = Number(n?.representasjonspunkt?.nord);
    const lon = Number(n?.representasjonspunkt?.['øst']);
    if (!validPoint(lat, lon)) continue;
    let name = n['skrivemåte'];
    let kommuner = [];
    if (Array.isArray(n.stedsnavn)) { // /punkt shape
      const main = n.stedsnavn.find((s) => s?.navnestatus === 'hovednavn') ?? n.stedsnavn[0];
      name = main?.['skrivemåte'];
    } else {
      if (!Array.isArray(n.kommuner) || n.kommuner.length === 0) continue; // abroad
      kommuner = n.kommuner.map((k) => k?.kommunenavn).filter(Boolean);
    }
    if (!name) continue;
    out.push({
      id: `sted:${n.stedsnummer ?? `${round5(lat)},${round5(lon)}`}`,
      label: name,
      sublabel: kommuner.join(', '),
      kind: 'place',
      type: n.navneobjekttype ?? '',
      lon: round5(lon),
      lat: round5(lat),
    });
  }
  return out;
}

// ---------------------------------------------------------------- coordinates

const NUM = String.raw`[+-]?\d{1,3}(?:[.,]\d+)?`;
const PART = new RegExp(String.raw`^([NSEWØ])?\s*(${NUM})\s*°?\s*([NSEWØ])?$`);

function parsePart(s) {
  const m = PART.exec(s.trim());
  if (!m || (m[1] && m[3])) return null;
  const hemi = (m[1] ?? m[3] ?? '').replace('Ø', 'E');
  const hasDecimals = /[.,]/.test(m[2]);
  return { value: Number(m[2].replace(',', '.')), hemi, explicit: hasDecimals || Boolean(hemi) };
}

/**
 * A typed coordinate pair, latitude first: "63.43, 10.40", "63.43 N 10.40 E", "63,43 10,40"
 * (decimal commas), "63.43N 10.40E", "63.43;10.40". Hemisphere letters, when both are given, may
 * swap the order ("10.4 E 63.4 N"). Each number needs decimals or a letter, so "7011 1" is not a
 * coordinate. Out-of-range or ambiguous input ("63,43" alone) -> null.
 */
export function parseCoordinates(q) {
  const s = String(q ?? '').trim().toUpperCase().replace(/°/g, '');
  if (!s) return null;
  let parts;
  if (s.includes(';')) parts = s.split(';');
  else if (/,\s/.test(s)) parts = s.split(/,\s+/);
  else if (/\s/.test(s)) {
    // Glue loose hemisphere letters to their number: "63.43 N 10.40 E" -> ["63.43N", "10.40E"].
    const tokens = s.split(/\s+/);
    parts = [];
    for (const t of tokens) {
      if (/^[NSEWØ]$/.test(t) && parts.length && !/[NSEWØ]$/.test(parts[parts.length - 1])) parts[parts.length - 1] += t;
      else parts.push(t);
    }
  } else if ((s.match(/,/g) ?? []).length === 1 && /\./.test(s)) parts = s.split(',');
  else return null;
  if (parts.length !== 2) return null;
  let [a, b] = parts.map(parsePart);
  if (!a || !b || !a.explicit || !b.explicit) return null;
  if (/[EW]/.test(a.hemi) && /[NS]/.test(b.hemi)) [a, b] = [b, a];
  if (/[EW]/.test(a.hemi) || /[NS]/.test(b.hemi)) return null;
  const lat = a.hemi === 'S' ? -Math.abs(a.value) : a.value;
  const lon = b.hemi === 'W' ? -Math.abs(b.value) : b.value;
  if (!validPoint(lat, lon)) return null;
  const rl = round5(lat);
  const ro = round5(lon);
  return { id: `coords:${rl},${ro}`, label: `${rl}, ${ro}`, sublabel: '', kind: 'coords', type: 'coords', lon: ro, lat: rl };
}

// ---------------------------------------------------------------- ranking

const KOMMUNE_SUFFIX = / kommune$/;
/** The name used to compare: "Bergen kommune" (type Kommune) compares as "bergen". */
const compareName = (r) => {
  const n = normalizeName(r.label);
  return r.kind === 'place' && r.type === 'Kommune' ? n.replace(KOMMUNE_SUFFIX, '') : n;
};
const isSettlement = (r) => r.kind === 'place' && SETTLEMENT_TYPES.includes(r.type);
/** Street + post town of an address: "Bergenhus 10" / "5003 Bergen" -> "Bergenhus|Bergen". */
const streetOf = (r) => `${r.label.replace(/\s+\d+\s*[A-Za-z]?$/, '')}|${r.sublabel.replace(/^\d+\s*/, '')}`;
const dist = (a, b) => haversineM([a.lon, a.lat], [b.lon, b.lat]);

function classRank(r) {
  if (r.kind === 'coords') return -1;
  if (isSettlement(r)) return 0;
  if (r.kind === 'address') return 1;
  if (NATURE_TYPES.has(r.type)) return 3;
  return 2;
}

/** 0 exact, 1 name starts with the query, 2 every query word starts a word of label+sublabel, 3 other. */
function matchTier(nq, r) {
  const name = compareName(r);
  if (name === nq) return 0;
  if (name.startsWith(nq)) return 1;
  const words = normalizeName(`${r.label} ${r.sublabel}`).split(' ');
  if (nq.split(' ').every((w) => words.some((x) => x.startsWith(w)))) return 2;
  return 3;
}

/** Natural order for labels: "Bergenhus 3" before "Bergenhus 10". */
function naturalCompare(a, b) {
  const re = /(\d+)|(\D+)/g;
  const ta = a.match(re) ?? [];
  const tb = b.match(re) ?? [];
  for (let i = 0; i < Math.min(ta.length, tb.length); i++) {
    const na = /^\d/.test(ta[i]);
    const nb = /^\d/.test(tb[i]);
    if (na && nb && Number(ta[i]) !== Number(tb[i])) return Number(ta[i]) - Number(tb[i]);
    if (ta[i] !== tb[i]) return ta[i] < tb[i] ? -1 : 1;
  }
  return ta.length - tb.length;
}

function sameResult(a, b, collapseStreets) {
  if (a.id === b.id) return true;
  if (a.kind === 'address' && b.kind === 'address') {
    if (collapseStreets && streetOf(a) === streetOf(b)) return true;
    return false;
  }
  if (a.kind !== b.kind) return false;
  const na = compareName(a);
  if (na !== compareName(b)) return false;
  if (dist(a, b) <= DEDUPE_M) return true;
  // A town and its kommune: same name and kommune, one of them type Kommune.
  const kommunePair = (a.type === 'Kommune') !== (b.type === 'Kommune') && isSettlement(a) && isSettlement(b);
  return kommunePair && a.sublabel === b.sublabel && dist(a, b) <= KOMMUNE_MERGE_M;
}

/**
 * Rank and dedupe results for query `q`. Pure and deterministic. Sort keys, in order:
 * 1. query has a digit (house number) -> addresses first;
 * 2. class: coordinates, settlements, addresses, other places (farms, buildings, roads…), nature;
 * 3. exact name match (case/diacritic-insensitive; "X kommune" counts as "X") before the rest;
 * 4. among settlements, `SETTLEMENT_TYPES` order (By before Tettsted … before Kommune);
 * 5. match tier (prefix, then all words, then fuzzy);
 * 6. Norway before abroad (Kartverket hits have no `country`): "Bergen" gives Bergen NO before
 *    Bergen NL when nothing above separates them;
 * 7. the API's own order (input order), except that the house numbers of one street come in
 *    natural order ("Bergenhus 3" before "Bergenhus 10"; the API sorts them as text).
 * Dedupe keeps the first of: the same id; the same name within `DEDUPE_M`; a town and its
 * "X kommune"; and, when the query has no digit, one address per street and post town.
 */
export function rankResults(q, results) {
  const nq = normalizeName(q);
  const digit = /\d/.test(q ?? '');
  const streetFirst = new Map();
  results.forEach((r, i) => {
    if (r.kind === 'address' && !streetFirst.has(streetOf(r))) streetFirst.set(streetOf(r), i);
  });
  const keyed = results.map((r, index) => ({
    r,
    index: r.kind === 'address' ? streetFirst.get(streetOf(r)) : index,
    order: index,
    key: [
      digit && r.kind === 'address' ? 0 : 1,
      classRank(r),
      compareName(r) === nq ? 0 : 1,
      isSettlement(r) ? SETTLEMENT_TYPES.indexOf(r.type) : 0,
      matchTier(nq, r),
      r.country && r.country !== 'NO' ? 1 : 0,
    ],
  }));
  keyed.sort((x, y) => {
    for (let i = 0; i < x.key.length; i++) if (x.key[i] !== y.key[i]) return x.key[i] - y.key[i];
    if (x.index !== y.index) return x.index - y.index;
    return naturalCompare(x.r.label, y.r.label) || x.order - y.order;
  });
  const kept = [];
  for (const { r } of keyed) if (!kept.some((k) => sameResult(k, r, !digit))) kept.push(r);
  return kept;
}

// ---------------------------------------------------------------- network

const ERROR_PRIORITY = (code) => { const i = ERROR_CODES.indexOf(code); return i < 0 ? ERROR_CODES.length : i; };

/** One GET; every failure becomes an Error with `.code` (see the module header). */
async function getJson(fetchImpl, url, signal) {
  if (signal?.aborted) throw geoError('aborted', 'aborted');
  let res;
  try {
    res = await fetchImpl(url, { signal });
  } catch (e) {
    const aborted = e?.name === 'AbortError' || signal?.aborted;
    throw geoError(aborted ? 'aborted' : 'offline', aborted ? 'aborted' : `network error: ${e?.message ?? e}`, { cause: e, url });
  }
  if (!res || !res.ok) {
    const status = res?.status;
    const code = status === 429 || status >= 500 ? 'unavailable' : 'bad-response';
    throw geoError(code, `HTTP ${status} from ${url}`, { status, url });
  }
  try {
    return await res.json();
  } catch (e) {
    if (e?.name === 'AbortError' || signal?.aborted) throw geoError('aborted', 'aborted', { cause: e, url });
    throw geoError('bad-response', `unreadable JSON from ${url}`, { cause: e, url });
  }
}

/** Run two lookups; keep whichever answered. Both failed -> throw the most telling error. */
async function both(tasks) {
  const settled = await Promise.allSettled(tasks);
  const ok = settled.map((s) => (s.status === 'fulfilled' ? s.value : null));
  const errors = settled.filter((s) => s.status === 'rejected').map((s) => s.reason);
  const aborted = errors.find((e) => e?.code === 'aborted');
  if (aborted) throw aborted; // a cancelled search never returns partial results
  if (errors.length === tasks.length) {
    const first = [...errors].sort((a, b) => ERROR_PRIORITY(a?.code) - ERROR_PRIORITY(b?.code))[0];
    const code = ERROR_CODES.includes(first?.code) ? first.code : 'bad-response';
    throw geoError(code, `geocoding failed: ${errors.map((e) => e?.message).join('; ')}`, { causes: errors });
  }
  return { ok, errors: settled.map((s) => (s.status === 'rejected' ? s.reason : null)) };
}

const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined)).toString();

/** Request URLs, exported for tests and for the attribution/debug view. */
export function searchUrls(q, { fuzzy = false } = {}) {
  const sok = fuzzy ? q : `${q}*`;
  const f = fuzzy ? 'true' : undefined;
  return {
    addresses: `${ADDRESS_API}/sok?${query({ sok, fuzzy: f, treffPerSide: ADDRESS_HITS, utkoordsys: 4258, filtrer: ADDRESS_FILTER })}`,
    places: `${PLACE_API}/navn?${query({ sok, fuzzy: f, treffPerSide: PLACE_HITS, utkoordsys: 4258, filtrer: PLACE_FILTER })}`,
  };
}

export function reverseUrls(lon, lat) {
  const la = round5(lat);
  const lo = round5(lon);
  return {
    addresses: `${ADDRESS_API}/punktsok?${query({
      lat: la, lon: lo, radius: REVERSE_ADDRESS_RADIUS_M, koordsys: 4258, utkoordsys: 4258,
      treffPerSide: REVERSE_ADDRESS_HITS, filtrer: REVERSE_ADDRESS_FILTER,
    })}`,
    places: `${PLACE_API}/punkt?${query({
      nord: la, ost: lo, radius: REVERSE_PLACE_RADIUS_M, koordsys: 4258, utkoordsys: 4258,
      treffPerSide: REVERSE_PLACE_HITS, filtrer: REVERSE_PLACE_FILTER,
    })}`,
  };
}

/** User text -> what we send: trimmed, inner spaces collapsed, API wildcards removed. */
const cleanQuery = (q) => String(q ?? '').replace(/[*?]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * The geocoder. `search` returns ranked, deduped results (at most `limit`); `reverse` the nearest
 * address, else the nearest settlement, else (abroad, or where Kartverket has no name) Photon's
 * nearest hit, else null. Successful searches are cached (small LRU) so backspacing does not
 * re-query.
 * Photon options (E3): `region()` -> the parsed data/countries/europe.json (or a promise of it;
 * null or a failure = no Photon); `lang()` -> Photon `lang` (photonLang); `bias()` -> [lon, lat]
 * (the map centre; null = DEFAULT_BIAS). `now` and `photonTimeoutMs` are injectable for tests.
 */
export function createGeocoder({
  fetchImpl = globalThis.fetch, limit = 8, cacheSize = 50,
  region = null, lang = () => 'default', bias = () => null,
  photonTimeoutMs = PHOTON_TIMEOUT_MS, now = () => Date.now(),
} = {}) {
  const cache = new Map();
  const remember = (key, value) => {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
  };

  // ---- Photon (Europe). The region is loaded once; a failed load is tried again next time.
  let regionPromise = null;
  const getRegion = () => {
    if (!region) return Promise.resolve(null);
    regionPromise ??= Promise.resolve().then(region).then((e) => (e ? regionFrom(e) : null))
      .catch(() => { regionPromise = null; return null; });
    return regionPromise;
  };
  let photonPausedUntil = 0;
  /** One Photon GET with its own timeout; the caller's abort still cancels it. */
  async function photonGet(url, signal) {
    if (now() < photonPausedUntil) throw geoError('unavailable', 'Photon paused after a 429');
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    if (signal?.aborted) ctl.abort();
    const timer = setTimeout(() => ctl.abort(), photonTimeoutMs);
    try {
      return await getJson(fetchImpl, url, ctl.signal);
    } catch (e) {
      if (e?.status === 429) photonPausedUntil = now() + PHOTON_PAUSE_MS;
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    }
  }
  /** Photon search -> { results } | { error }; never throws. Too short or no region -> no results. */
  async function photonSearch(text, signal) {
    try {
      if (text.length < PHOTON_MIN_LENGTH) return { results: [] };
      const reg = await getRegion();
      if (!reg) return { results: [] };
      const url = photonSearchUrl(text, { lang: lang(), bias: bias() ?? DEFAULT_BIAS, bbox: reg.bbox });
      return { results: parsePhoton(await photonGet(url, signal), { region: reg, dropNorway: true }) };
    } catch (error) {
      return { error };
    }
  }

  /** Both searches; an API that already failed (`prior[i]`) is not asked again and keeps its error. */
  async function lookup(q, fuzzy, signal, prior = [null, null]) {
    const urls = searchUrls(q, { fuzzy });
    return both([
      prior[0] ? Promise.reject(prior[0]) : getJson(fetchImpl, urls.addresses, signal).then(parseAddressAnswer),
      prior[1] ? Promise.reject(prior[1]) : getJson(fetchImpl, urls.places, signal).then(parsePlaceAnswer),
    ]);
  }

  async function search(q, { signal } = {}) {
    const text = cleanQuery(q);
    if (text.length < MIN_QUERY_LENGTH) return [];
    const coords = parseCoordinates(text);
    if (coords) return [coords];
    const cacheKey = `${lang()}|${text.toLowerCase()}`;
    if (cache.has(cacheKey)) {
      const hit = cache.get(cacheKey);
      remember(cacheKey, hit); // most recently used last
      return hit;
    }

    const abroad = photonSearch(text, signal); // in parallel with Kartverket
    let ok = [null, null];
    let errors = [null, null];
    let kartError = null;
    try {
      ({ ok, errors } = await lookup(text, false, signal));
      const hits = ok.reduce((n, a) => n + (a ? a.raw : 0), 0);
      if (hits === 0) {
        // Typo fallback, only when neither Kartverket prefix search found anything (Photon's hits do
        // not count: "Lillehamer" finds Lillemer FR there); skip an API that just failed.
        ({ ok, errors } = await lookup(text, true, signal, errors));
      }
    } catch (e) {
      if (e?.code === 'aborted') throw e;
      kartError = e;
    }
    const photon = await abroad;
    if (signal?.aborted) throw geoError('aborted', 'aborted');
    // Kartverket failed and Photon has nothing to show (failed, not asked, or empty): report the error.
    if (kartError && !photon.results?.length) throw kartError;
    const [addresses, places] = ok.map((a) => (a ? a.results : []));
    const shown = looksLikeMatrikkel(text) ? addresses : addresses.filter((r) => !isMatrikkel(r));
    // Kartverket first: rankResults keeps input order on a tie (Norway first).
    const ranked = rankResults(text, [...places, ...shown, ...(photon.results ?? [])]).slice(0, limit);
    if (!kartError && !errors.some(Boolean) && !photon.error) remember(cacheKey, ranked);
    return ranked;
  }

  async function reverse(lon, lat, { signal } = {}) {
    if (!validPoint(Number(lat), Number(lon))) throw new RangeError(`not a point: ${lon}, ${lat}`);
    const urls = reverseUrls(lon, lat);
    const here = { lon: Number(lon), lat: Number(lat) };
    const nearest = (list) => list.reduce((best, r) => (!best || dist(here, r) < dist(here, best) ? r : best), null);
    let kartError = null;
    try {
      const { ok } = await both([
        getJson(fetchImpl, urls.addresses, signal).then(parseAddresses),
        getJson(fetchImpl, urls.places, signal).then(parsePlaces),
      ]);
      if (signal?.aborted) throw geoError('aborted', 'aborted');
      const [addresses, places] = ok;
      const adr = addresses ?? [];
      const found = nearest(adr.filter((r) => !isMatrikkel(r)))
        ?? nearest((places ?? []).filter(isSettlement))
        ?? nearest(adr.filter(isMatrikkel));
      if (found) return found;
    } catch (e) {
      if (e?.code === 'aborted') throw e;
      kartError = e;
    }
    // Abroad (or nothing named nearby in Norway): Photon's nearest hit, Norway included.
    try {
      const reg = await getRegion();
      if (reg) {
        const json = await photonGet(photonReverseUrl(lon, lat, { lang: lang() }), signal);
        const found = nearest(parsePhoton(json, { region: reg }));
        if (found) return found;
      }
    } catch { /* Photon is a fallback: its failure leaves Kartverket's answer */ }
    if (signal?.aborted) throw geoError('aborted', 'aborted');
    if (kartError) throw kartError;
    return null;
  }

  return { search, reverse };
}

const parseAddressAnswer = (json) => ({ results: parseAddresses(json), raw: json.adresser.length });
const parsePlaceAnswer = (json) => ({ results: parsePlaces(json), raw: json.navn.length });

// ---------------------------------------------------------------- autocomplete

/**
 * Debounce for async work: `run(...args)` waits `ms`, aborts the previous call's AbortController,
 * then calls `fn(...args, signal)`. `run.cancel()` drops a pending call and aborts the running one.
 * Timers are injectable for tests.
 */
export function debounce(fn, ms = 250, { setTimeout: setT = globalThis.setTimeout, clearTimeout: clearT = globalThis.clearTimeout } = {}) {
  let timer = null;
  let controller = null;
  const abort = () => { controller?.abort(); controller = null; };
  const run = (...args) => {
    if (timer !== null) clearT(timer);
    abort(); // whatever was in flight is stale now
    timer = setT(() => {
      timer = null;
      controller = new AbortController();
      fn(...args, controller.signal);
    }, ms);
  };
  run.cancel = () => {
    if (timer !== null) clearT(timer);
    timer = null;
    abort();
  };
  return run;
}

/**
 * Search-as-you-type for one input box. `input(q)` on every keystroke; after `delayMs` of quiet the
 * search runs. A newer input aborts the older search at once, and stale results are never
 * delivered. Text shorter than `minLength` clears the list (onResults([], q)) without a request.
 * onResults(results, q); onError(err, q) for every error except an abort.
 */
export function createAutocomplete({
  geocoder, delayMs = 250, minLength = MIN_QUERY_LENGTH, onResults = () => {}, onError = () => {},
  setTimeout: setT = globalThis.setTimeout, clearTimeout: clearT = globalThis.clearTimeout,
} = {}) {
  let seq = 0;
  const run = debounce(async (q, id, signal) => {
    try {
      const results = await geocoder.search(q, { signal });
      if (id === seq && !signal.aborted) onResults(results, q);
    } catch (err) {
      if (id === seq && !signal.aborted && err?.code !== 'aborted') onError(err, q);
    }
  }, delayMs, { setTimeout: setT, clearTimeout: clearT });

  return {
    input(q) {
      const id = ++seq;
      if (cleanQuery(q).length < minLength) {
        run.cancel();
        onResults([], q);
        return;
      }
      run(q, id);
    },
    cancel() {
      seq++;
      run.cancel();
    },
  };
}
