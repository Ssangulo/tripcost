// Places across Europe (E3, D-096): src/route/photon.js and its merge with Kartverket in
// src/route/geocode.js, against recorded answers (tests/fixtures/geocode/ and .../photon/,
// scripts/record-geocode.mjs + scripts/record-photon.mjs). No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  parsePhoton, photonSearchUrl, photonReverseUrl, photonLang, regionFrom, inRegion,
  DEFAULT_BIAS, PHOTON_HITS, PHOTON_PAUSE_MS,
} from '../src/route/photon.js';
import { createGeocoder, SETTLEMENT_TYPES } from '../src/route/geocode.js';
import { placeFromResult, placeKind } from '../src/ui/routeview.js';

const root = new URL('../', import.meta.url);
const EUROPE = JSON.parse(readFileSync(new URL('data/countries/europe.json', root), 'utf8'));
const REGION = regionFrom(EUROPE);
const load = (dir) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith('.json'))
  .map((f) => ({ name: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(new URL(dir + f, root), 'utf8')) }));
const KART = load('tests/fixtures/geocode/');
const PHOTON = load('tests/fixtures/geocode/photon/');
const FIXTURES = [...KART, ...PHOTON];
const photon = (name) => PHOTON.find((f) => f.name === name).body;

const PHOTON_HOST = 'photon.komoot.io';
// Parameters that pick a fixture; numbers compare numerically.
const KEYS = ['sok', 'fuzzy', 'lat', 'lon', 'nord', 'ost', 'q', 'lang'];
const same = (a, b) => a === b || (a !== null && b !== null && a !== '' && Number(a) === Number(b));

/** Fake fetch over both fixture folders. `fail` maps a host to an HTTP status, 'offline' or 'hang'. */
function fakeFetch({ fail = {} } = {}) {
  const urls = [];
  const fn = async (url, { signal } = {}) => {
    urls.push(url);
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    const u = new URL(url);
    const f = typeof fail[u.host] === 'function' ? fail[u.host]() : fail[u.host];
    if (f === 'offline') throw new TypeError('Failed to fetch');
    if (f === 'hang') {
      return new Promise((_, reject) => signal?.addEventListener('abort',
        () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    if (f) return { ok: false, status: f, json: async () => ({}) };
    const cands = FIXTURES.filter((fx) => {
      const r = new URL(fx.url);
      return r.host === u.host && r.pathname === u.pathname
        && KEYS.every((k) => same(r.searchParams.get(k), u.searchParams.get(k)));
    });
    const hit = cands.find((fx) => new URL(fx.url).searchParams.get('treffPerSide') === u.searchParams.get('treffPerSide'))
      ?? cands[0];
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: hit.status >= 200 && hit.status < 300, status: hit.status, json: async () => structuredClone(hit.body) };
  };
  fn.urls = urls;
  fn.photonCalls = () => urls.filter((x) => new URL(x).host === PHOTON_HOST).length;
  return fn;
}

const geocoder = (fetchImpl, o = {}) => createGeocoder({ fetchImpl, region: () => EUROPE, lang: () => 'en', ...o });
const norwayOnly = (fetchImpl) => createGeocoder({ fetchImpl });
const brief = (rs) => rs.map((r) => `${r.label}|${r.country ?? 'NO'}`);

// ---------------------------------------------------------------- data

test('europe.json: allow-list and bbox (D-096); the bbox is the map pan limit', () => {
  const codes = EUROPE.countries.value;
  assert.equal(new Set(codes).size, codes.length, 'no duplicate code');
  for (const c of codes) assert.match(c, /^[A-Z]{2}$/);
  for (const c of ['DE', 'ES', 'FR', 'SE', 'NO', 'GB', 'CH', 'IS', 'UA', 'XK']) assert.ok(codes.includes(c), c);
  for (const c of ['RU', 'BY', 'TR', 'MA']) assert.ok(!codes.includes(c), `${c} must be left out`);
  assert.equal(codes.length, 27 + 17);
  assert.equal(EUROPE.countries.source.ref, 'eu-countries');
  const mapJs = readFileSync(new URL('src/ui/map.js', root), 'utf8');
  const [, w, s, e, n] = /MAX_BOUNDS = \[\[(-?[\d.]+), (-?[\d.]+)\], \[(-?[\d.]+), (-?[\d.]+)\]\]/.exec(mapJs).map(Number);
  assert.deepEqual(EUROPE.bbox.value, [w, s, e, n]);
  assert.match(mapJs, new RegExp(`START_CENTER = \\[${DEFAULT_BIAS[0]}, ${DEFAULT_BIAS[1]}\\]`), 'bias = map start centre');
});

// ---------------------------------------------------------------- photon.js

test('photonSearchUrl / photonReverseUrl: parameters as recorded', () => {
  const p = Object.fromEntries(new URL(photonSearchUrl('Sevilla', { lang: 'en', bbox: EUROPE.bbox.value })).searchParams);
  assert.deepEqual(p, { q: 'Sevilla', limit: String(PHOTON_HITS), lang: 'en', lat: '63.43', lon: '10.395', bbox: '-32,27,50,75' });
  assert.equal(photonSearchUrl('Sevilla', { lang: 'en', bbox: EUROPE.bbox.value }), PHOTON.find((f) => f.name === 'sevilla').url);
  const biased = new URL(photonSearchUrl('x', { bias: [2.3522219, 48.856614] })).searchParams;
  assert.equal(biased.get('lat'), '48.85661');
  assert.equal(biased.get('lon'), '2.35222');
  assert.equal(photonReverseUrl(9.99302, 53.55034, { lang: 'en' }), PHOTON.find((f) => f.name === 'reverse-hamburg').url);
});

test('photonLang: English names for en, local names for nb and es', () => {
  assert.equal(photonLang('en'), 'en');
  assert.equal(photonLang('nb'), 'default');
  assert.equal(photonLang('es'), 'default');
});

test('parsePhoton: Sevilla -> Seville city in Spain; Norwegian streams dropped in search, kept in reverse', () => {
  const rs = parsePhoton(photon('sevilla'), { region: REGION, dropNorway: true });
  const city = rs.find((r) => r.type === 'osm:city');
  assert.deepEqual(city, {
    id: 'osm:R342563', label: 'Seville', sublabel: 'Sevilla', kind: 'place', type: 'osm:city',
    lon: -5.99534, lat: 37.38863, country: 'ES', // recorded -5.9953403, 37.3886303
  });
  assert.ok(rs.every((r) => r.country === 'ES'));
  const all = parsePhoton(photon('sevilla'), { region: REGION });
  assert.equal(all.filter((r) => r.country === 'NO').length, 3);
  assert.ok(all.filter((r) => r.country === 'NO').every((r) => r.type === 'osm:nature'), 'streams and rivers are nature');
  assert.equal(parsePhoton(photon('sevilla-default'), { region: REGION }).find((r) => r.type === 'osm:city').label, 'Sevilla');
});

test('parsePhoton: a named station is a place with its address; repeated street ways collapse', () => {
  const sev = parsePhoton(photon('sevilla'), { region: REGION, dropNorway: true });
  const station = sev.find((r) => r.sublabel.startsWith('Calle Alcalá'));
  assert.equal(station.kind, 'place');
  assert.equal(station.town, 'Madrid');
  const paris = parsePhoton(photon('rue-de-rivoli-1-paris'), { region: REGION });
  const streets = paris.filter((r) => r.type === 'osm:street');
  assert.equal(streets.length, 1, 'three OSM ways of Rue de Rivoli -> one result');
  assert.deepEqual([streets[0].label, streets[0].sublabel, streets[0].town, streets[0].kind], ['Rue de Rivoli', '75001 Paris', 'Paris', 'address']);
});

test('parsePhoton: outside the allow-list or the bbox -> dropped; no features -> bad-response', () => {
  const feat = (cc, lon, lat) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { osm_type: 'N', osm_id: 1, osm_key: 'place', osm_value: 'city', type: 'city', name: 'X', countrycode: cc },
  });
  const json = { features: [feat('RU', 37.6, 55.75), feat('BY', 27.56, 53.9), feat('FR', 55.45, -20.88), feat('TR', 28.97, 41.01), feat('FR', 2.35, 48.86)] };
  assert.deepEqual(parsePhoton(json, { region: REGION }).map((r) => [r.country, r.lon]), [['FR', 2.35]]);
  assert.deepEqual(parsePhoton(json, {}), [], 'no region -> nothing kept');
  assert.equal(inRegion({ country: 'FR', lon: 55.45, lat: -20.88 }, REGION), false, 'Réunion carries FR but is outside the box');
  assert.throws(() => parsePhoton({}), (e) => e.code === 'bad-response');
});

test('Photon types: settlements rank among the Norwegian ones and get localised kinds', () => {
  for (const t of ['osm:city', 'osm:town', 'osm:village', 'osm:hamlet', 'osm:suburb', 'osm:municipality']) {
    assert.ok(SETTLEMENT_TYPES.includes(t), t);
  }
  assert.ok(SETTLEMENT_TYPES.indexOf('By') < SETTLEMENT_TYPES.indexOf('osm:city'), 'a Norwegian city wins a tie');
  const kind = (type, k = 'place') => placeKind({ kind: k, type });
  assert.deepEqual(['osm:city', 'osm:town', 'osm:village', 'osm:hamlet', 'osm:suburb', 'osm:airport', 'osm:quay', 'osm:nature', 'osm:locality'].map((t) => kind(t)),
    ['city', 'city', 'village', 'village', 'district', 'airport', 'quay', 'nature', 'place']);
  assert.equal(kind('osm:street', 'address'), 'address');
});

// ---------------------------------------------------------------- merge (geocode.js)

test('search Bergen: Bergen NO first, the Dutch and German Bergens after it', async () => {
  const rs = await geocoder(fakeFetch()).search('Bergen');
  assert.deepEqual(brief(rs).slice(0, 1), ['Bergen|NO']);
  assert.ok(rs.some((r) => r.country === 'NL' && r.type === 'osm:city'), 'Bergen NL is offered');
  assert.ok(rs.findIndex((r) => r.country) > 0);
});

test('search Hamburg / Sevilla: the city abroad first, before Norwegian namesakes', async () => {
  const f = fakeFetch();
  const g = geocoder(f);
  const ham = await g.search('Hamburg');
  assert.deepEqual([ham[0].label, ham[0].country, ham[0].type], ['Hamburg', 'DE', 'osm:city']);
  const sev = await g.search('Sevilla');
  assert.deepEqual([sev[0].label, sev[0].country, sev[0].type], ['Seville', 'ES', 'osm:city']);
  assert.ok(sev.length <= 8);
});

test('search Kongens gate 1 Trondheim: Photon\'s Norwegian hits are dropped, Kartverket\'s order unchanged', async () => {
  const merged = await geocoder(fakeFetch()).search('Kongens gate 1 Trondheim');
  const alone = await norwayOnly(fakeFetch()).search('Kongens gate 1 Trondheim');
  assert.deepEqual(merged, alone);
  assert.equal(merged[0].label, 'Kongens gate 1');
});

test('search Lillehamer: Photon\'s hit abroad does not stop Kartverket\'s fuzzy retry', async () => {
  const rs = await geocoder(fakeFetch()).search('Lillehamer');
  assert.equal(rs[0].label, 'Lillehammer');
  assert.equal(rs[0].country, undefined);
});

test('Photon failing (503, offline, throttled, timeout, region missing) -> the Norway-only answer, not cached', async () => {
  const alone = await norwayOnly(fakeFetch()).search('Bergen');
  for (const fail of [503, 'offline', 429, 'hang']) {
    const f = fakeFetch({ fail: { [PHOTON_HOST]: fail } });
    const g = geocoder(f, { photonTimeoutMs: 20 });
    assert.deepEqual(await g.search('Bergen'), alone, String(fail));
    const before = f.urls.length;
    await g.search('Bergen');
    assert.ok(f.urls.length > before, `${fail}: a partial answer is not cached`);
  }
  const noRegion = geocoder(fakeFetch(), { region: () => Promise.reject(new Error('404')) });
  assert.deepEqual(await noRegion.search('Bergen'), alone);
});

test('Photon 429 -> left alone for PHOTON_PAUSE_MS, then asked again', async () => {
  let clock = 1000;
  let throttled = true;
  const f = fakeFetch({ fail: { [PHOTON_HOST]: () => (throttled ? 429 : null) } });
  const g = geocoder(f, { now: () => clock });
  await g.search('Bergen');
  assert.equal(f.photonCalls(), 1);
  throttled = false;
  await g.search('Hamburg');
  assert.equal(f.photonCalls(), 1, 'paused: no request');
  clock += PHOTON_PAUSE_MS;
  const rs = await g.search('Sevilla');
  assert.equal(f.photonCalls(), 2);
  assert.equal(rs[0].country, 'ES');
});

test('Photon: not asked under 3 characters; the cache keeps languages apart', async () => {
  const f = fakeFetch();
  let lang = 'en';
  const g = geocoder(f, { lang: () => lang });
  await g.search('Ål');
  assert.equal(f.photonCalls(), 0);
  await g.search('Sevilla');
  lang = 'default';
  const local = await g.search('Sevilla');
  assert.equal(f.photonCalls(), 2);
  assert.equal(local[0].label, 'Sevilla');
});

test('Kartverket down, Photon up -> Photon\'s places; both down -> Kartverket\'s error', async () => {
  const kartDown = { 'ws.geonorge.no': 503, 'api.kartverket.no': 503 };
  const rs = await geocoder(fakeFetch({ fail: kartDown })).search('Hamburg');
  assert.equal(rs[0].country, 'DE');
  await assert.rejects(geocoder(fakeFetch({ fail: { ...kartDown, [PHOTON_HOST]: 503 } })).search('Hamburg'), { code: 'unavailable' });
});

test('reverse: Kartverket first (Trondheim, no Photon call); abroad -> Photon\'s nearest hit', async () => {
  const f = fakeFetch();
  const g = geocoder(f);
  const trd = await g.reverse(10.4008, 63.4301);
  assert.equal(trd.label, 'Kongens gate 1');
  assert.equal(f.photonCalls(), 0);
  const ham = await g.reverse(9.99302, 53.55034);
  assert.equal(ham.country, 'DE');
  assert.equal(f.photonCalls(), 1);
  // Photon failing abroad leaves Kartverket's outcome: here its error (no fixture -> HTTP 404).
  await assert.rejects(geocoder(fakeFetch({ fail: { [PHOTON_HOST]: 503 } })).reverse(9.99302, 53.55034), { code: 'bad-response' });
});

// ---------------------------------------------------------------- the chosen place's label

test('placeFromResult: places abroad carry the country name; Norway stays as before', async () => {
  const name = (cc) => ({ ES: 'Spain', FR: 'France', DE: 'Germany' })[cc];
  const sev = parsePhoton(photon('sevilla'), { region: REGION, dropNorway: true });
  assert.equal(placeFromResult(sev.find((r) => r.type === 'osm:city'), name).label, 'Seville, Spain');
  assert.equal(placeFromResult(sev.find((r) => r.sublabel.startsWith('Calle Alcalá')), name).label, 'Sevilla, Madrid, Spain');
  const street = parsePhoton(photon('rue-de-rivoli-1-paris'), { region: REGION }).find((r) => r.type === 'osm:street');
  assert.equal(placeFromResult(street, name).label, 'Rue de Rivoli, Paris, France');
  const kong = (await norwayOnly(fakeFetch()).search('Kongens gate 1 Trondheim'))[0];
  assert.equal(placeFromResult(kong, name).label, 'Kongens gate 1, Trondheim');
  assert.equal(placeFromResult(sev.find((r) => r.type === 'osm:city')).label, 'Seville, ES', 'no name function -> the ISO code');
});
