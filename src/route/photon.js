/**
 * Places across Europe (phase E3, decision D-096): the Photon geocoder, used beside Kartverket.
 *
 * Source: https://photon.komoot.io (komoot), on OpenStreetMap data (© OpenStreetMap contributors,
 * ODbL 1.0). No key, CORS `*`, made for search-as-you-type; fair use ("extensive usage will be
 * throttled"). `/api?q=` searches, `/reverse?lat=&lon=` names a point. Each hit is a GeoJSON Point
 * feature whose properties carry `osm_key`/`osm_value`, `type` (house, street, city, …), `name`,
 * `street`, `housenumber`, `postcode`, `city`, `county`, `state` and `countrycode`.
 *
 * This module is pure: request URLs and parsing. The network (fetch, AbortSignal, errors, the
 * merge with Kartverket) lives in geocode.js, which already does it for Kartverket.
 *
 * Decisions (evidence: tests/fixtures/geocode/photon/, recorded 2026-12-11):
 * - Results use the geocoder's shape (`id`, `label`, `sublabel`, `kind`, `type`, `lat`, `lon`) plus
 *   `country` (ISO code; the UI writes the country name in its own language) and, for addresses,
 *   `town`. Types are prefixed `osm:` so they never collide with Kartverket's Norwegian types.
 * - Only hits whose country is in data/countries/europe.json and whose point is inside its bbox are
 *   kept. In search, Norwegian hits are dropped too: Kartverket covers Norway better.
 * - Coordinates are rounded to 5 decimals (~1 m), as for Kartverket.
 */

export const PHOTON_API = 'https://photon.komoot.io';
/** Asked for more than we show: Norwegian and non-European hits are dropped after the answer. */
export const PHOTON_HITS = 15;
/** Photon is asked only from 3 characters: 2 letters give noise from all of Europe ("Ål" stays Kartverket's). */
export const PHOTON_MIN_LENGTH = 3;
/** A Photon search slower than this is given up, so Norwegian results never wait on it. */
export const PHOTON_TIMEOUT_MS = 4000;
/** After a 429 (throttled), Photon is left alone this long (fair use). */
export const PHOTON_PAUSE_MS = 60000;
export const PHOTON_REVERSE_HITS = 5;
/** Search radius for a map click, in km (Photon's unit). */
export const PHOTON_REVERSE_RADIUS_KM = 1;
/** Bias point when the map has no centre yet: Trondheim, the map's start centre (src/ui/map.js START_CENTER). */
export const DEFAULT_BIAS = [10.395, 63.43];
/** Languages Photon names places in; any other UI language gets the local names (`default`). */
export const PHOTON_LANGS = ['en', 'de', 'fr'];

/** UI language -> Photon `lang`: English names for en, local names (as on road signs) for nb and es. */
export const photonLang = (uiLang) => (PHOTON_LANGS.includes(uiLang) ? uiLang : 'default');

const round5 = (x) => Math.round(x * 1e5) / 1e5;
const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
  && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)).toString();

/**
 * Search URL. `bias` = [lon, lat] (the map centre, else DEFAULT_BIAS); `bbox` = [w, s, e, n]
 * (europe.json), which Photon applies as a hard filter.
 */
export function photonSearchUrl(q, { lang = 'default', bias = DEFAULT_BIAS, bbox, limit = PHOTON_HITS } = {}) {
  const [lon, lat] = bias ?? [];
  return `${PHOTON_API}/api?${query({
    q,
    limit,
    lang,
    lat: Number.isFinite(lat) ? round5(lat) : undefined,
    lon: Number.isFinite(lon) ? round5(lon) : undefined,
    bbox: bbox ? bbox.join(',') : undefined,
  })}`;
}

export function photonReverseUrl(lon, lat, { lang = 'default' } = {}) {
  return `${PHOTON_API}/reverse?${query({
    lat: round5(lat), lon: round5(lon), lang, limit: PHOTON_REVERSE_HITS, radius: PHOTON_REVERSE_RADIUS_KM,
  })}`;
}

/** OSM place=* values that are settlements, mapped to our `osm:` type (ranked in geocode.js SETTLEMENT_TYPES). */
const SETTLEMENT = {
  city: 'osm:city', town: 'osm:town', village: 'osm:village', hamlet: 'osm:hamlet',
  suburb: 'osm:suburb', quarter: 'osm:suburb', neighbourhood: 'osm:suburb', borough: 'osm:suburb',
  municipality: 'osm:municipality',
};
const NATURE_KEYS = new Set(['natural', 'waterway', 'water', 'glacier']);

/** The `osm:` type of a non-address hit. */
function placeType(p) {
  if (p.osm_key === 'place' && SETTLEMENT[p.osm_value]) return SETTLEMENT[p.osm_value];
  // A city mapped only as its boundary (Photon type "city", e.g. some capitals).
  if (p.osm_key === 'boundary' && p.type === 'city') return 'osm:city';
  if (p.osm_key === 'aeroway' && p.osm_value === 'aerodrome') return 'osm:airport';
  if (p.osm_key === 'amenity' && p.osm_value === 'ferry_terminal') return 'osm:quay';
  if (NATURE_KEYS.has(p.osm_key) || (p.osm_key === 'place' && /^(island|islet|archipelago)$/.test(p.osm_value))) return 'osm:nature';
  return `osm:${p.type ?? 'other'}`;
}

/** A Photon region filter from europe.json: { countries: Set, bbox: [w, s, e, n] }. */
export function regionFrom(europe) {
  return { countries: new Set(europe.countries.value), bbox: europe.bbox.value };
}

/** Is a parsed result inside the region (country listed, point in the box)? */
export function inRegion(r, region) {
  if (!region) return false;
  const [w, s, e, n] = region.bbox;
  return region.countries.has(r.country) && r.lon >= w && r.lon <= e && r.lat >= s && r.lat <= n;
}

/**
 * Photon answer -> results, in Photon's order. Hits outside `region` are dropped; with
 * `dropNorway`, Norwegian hits too (search; reverse keeps them, as Kartverket found nothing there).
 * - house: label "Street 12", sublabel "75001 Paris", town "Paris". A named building, shop or
 *   station is a place: label its name, sublabel its address, plus `town`.
 * - street: label the street name, sublabel "postcode city"; repeated ways of one street are dropped.
 * - everything else: label the name, sublabel the region it lies in (county or state, when it
 *   differs from the name).
 */
export function parsePhoton(json, { region, dropNorway = false } = {}) {
  if (!json || !Array.isArray(json.features)) {
    const err = new Error('Photon answer without "features"');
    err.code = 'bad-response';
    throw err;
  }
  const out = [];
  const streets = new Set();
  for (const f of json.features) {
    const p = f?.properties ?? {};
    const [lon, lat] = (f?.geometry?.coordinates ?? []).map(Number);
    if (!validPoint(lat, lon)) continue;
    const country = String(p.countrycode ?? '').toUpperCase();
    const base = { lon: round5(lon), lat: round5(lat), country };
    if (!inRegion(base, region) || (dropNorway && country === 'NO')) continue;
    const town = p.city ?? p.town ?? p.village ?? p.district ?? p.county ?? '';
    const postTown = [p.postcode, town].filter(Boolean).join(' ');
    const id = `osm:${p.osm_type ?? ''}${p.osm_id ?? `${base.lat},${base.lon}`}`;
    const streetAddress = [p.street, p.housenumber].filter(Boolean).join(' ');
    let r;
    if (p.type === 'house' && p.name) {
      // A named building, shop or station ("Sevilla" metro station in Madrid): a place, its address below.
      r = { id, label: p.name, sublabel: [streetAddress, postTown].filter(Boolean).join(', '), kind: 'place', type: placeType(p), town };
    } else if (p.type === 'house' && streetAddress) {
      r = { id, label: streetAddress, sublabel: postTown, kind: 'address', type: 'osm:house', town };
    } else if (p.type === 'street') {
      // One street often comes as several OSM ways: keep the first per name and post town.
      const key = `${p.name}|${postTown}`;
      if (!p.name || streets.has(key)) continue;
      streets.add(key);
      r = { id, label: p.name, sublabel: postTown, kind: 'address', type: 'osm:street', town };
    } else {
      if (!p.name) continue;
      const area = [p.county, p.state].find((x) => x && x !== p.name) ?? '';
      r = { id, label: p.name, sublabel: area, kind: 'place', type: placeType(p) };
    }
    out.push({ ...r, ...base });
  }
  return out;
}
