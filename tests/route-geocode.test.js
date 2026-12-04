// Geocoding (src/route/geocode.js) against recorded Kartverket answers (tests/fixtures/geocode/,
// scripts/record-geocode.mjs). No network: a fake fetch maps each request URL to a fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  parseAddresses, parsePlaces, rankResults, parseCoordinates, createGeocoder, createAutocomplete, debounce,
  titleCase, normalizeName, round5, searchUrls, PLACE_HITS, isMatrikkel, looksLikeMatrikkel, GEO_ERROR_CODES,
} from '../src/route/geocode.js';

const DIR = new URL('./fixtures/geocode/', import.meta.url);
const FIXTURES = readdirSync(DIR).filter((f) => f.endsWith('.json'))
  .map((f) => ({ name: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) }));
const body = (name) => FIXTURES.find((f) => f.name === name).body;

// Parameters that pick a fixture; numbers compare numerically.
const KEYS = ['sok', 'fuzzy', 'lat', 'lon', 'nord', 'ost'];
const same = (a, b) => a === b || (a !== null && b !== null && a !== '' && Number(a) === Number(b));

/**
 * Fake fetch: finds the fixture with the same path and the same KEYS; if several match, the one
 * with the same treffPerSide. `fail` maps an API host to an HTTP status (or 'offline').
 * Records every URL in `.urls` and anything without a fixture in `.missing`.
 */
function fakeFetch({ fail = {} } = {}) {
  const urls = [];
  const missing = [];
  const fn = async (url, { signal } = {}) => {
    urls.push(url);
    if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    const u = new URL(url);
    const f = fail[u.host];
    if (f === 'offline') throw new TypeError('Failed to fetch');
    if (f) return { ok: false, status: f, json: async () => ({}) };
    const cands = FIXTURES.filter((fx) => {
      const r = new URL(fx.url);
      return r.host === u.host && r.pathname === u.pathname
        && KEYS.every((k) => same(r.searchParams.get(k), u.searchParams.get(k)));
    });
    const hit = cands.find((fx) => new URL(fx.url).searchParams.get('treffPerSide') === u.searchParams.get('treffPerSide'))
      ?? cands[0];
    if (!hit) { missing.push(url); return { ok: false, status: 404, json: async () => ({}) }; }
    return { ok: hit.status >= 200 && hit.status < 300, status: hit.status, json: async () => structuredClone(hit.body) };
  };
  fn.urls = urls;
  fn.missing = missing;
  return fn;
}

const params = (url) => Object.fromEntries(new URL(url).searchParams);
const ADDR_HOST = 'ws.geonorge.no';
const PLACE_HOST = 'api.kartverket.no';

// ---------------------------------------------------------------- parsing

test('parseAddresses: label, title-cased sublabel, ETRS89 lat/lon rounded to 5 dp', () => {
  const [a, b] = parseAddresses(body('addresses-kongens-gate-1-trondheim'));
  assert.deepEqual(a, {
    id: 'adr:276383913', label: 'Kongens gate 1', sublabel: '7011 Trondheim', kind: 'address', type: 'Vegadresse',
    lon: 10.4008, lat: 63.43013, // recorded 10.40080129235284, 63.43013147101376
  });
  assert.equal(b.label, 'Kong Inges gate 1');
  // Post town differs from the kommune -> both shown.
  const gjeving = parseAddresses(body('addresses-bergen')).find((r) => r.label === 'Bergendalshøgda 1');
  assert.equal(gjeving.sublabel, '4912 Gjeving · Tvedestrand');
});

test('parsePlaces: nord = latitude, øst = longitude; type and kommune kept apart', () => {
  const [steinkjer] = parsePlaces(body('places-steinkj'));
  // Recorded: representasjonspunkt { nord: 64.01484, øst: 11.49538 }
  assert.deepEqual(steinkjer, {
    id: 'sted:147082', label: 'Steinkjer', sublabel: 'Steinkjer', kind: 'place', type: 'By', lon: 11.49538, lat: 64.01484,
  });
  const multi = parsePlaces(body('places-al')).find((r) => r.label === 'Ålfjorden');
  assert.equal(multi.sublabel, 'Tysvær, Vindafjord, Sveio');
});

test('parsePlaces drops foreign exonyms (no Norwegian kommune): Ålborg, Ålbæk', () => {
  const raw = body('places-al-50').navn.map((n) => n['skrivemåte']);
  assert.ok(raw.includes('Ålborg') && raw.includes('Ålbæk') && raw.includes('Ålbæk bugt'));
  const labels = parsePlaces(body('places-al-50')).map((r) => r.label);
  for (const foreign of ['Ålborg', 'Ålbæk', 'Ålbæk bugt']) assert.ok(!labels.includes(foreign), foreign);
  assert.equal(labels.length, raw.length - 3);
});

test('parsePlaces reads /punkt answers (names in stedsnavn[], no kommune)', () => {
  const r = parsePlaces(body('reverse-places-trondheim'));
  assert.equal(r.length, 5);
  assert.deepEqual(r[0], {
    id: 'sted:1091966', label: 'Bybroen videregående skole', sublabel: '', kind: 'place', type: 'Skole',
    lon: 10.40028, lat: 63.42896,
  });
});

test('parsers reject answers of the wrong shape with code bad-response', () => {
  assert.throws(() => parseAddresses({ navn: [] }), (e) => e.code === 'bad-response');
  assert.throws(() => parsePlaces(null), (e) => e.code === 'bad-response');
  assert.deepEqual(parseAddresses(body('addresses-empty')), []);
});

test('round5, titleCase, normalizeName', () => {
  assert.equal(round5(10.40080129235284), 10.4008);
  assert.equal(round5(63.430131), 63.43013);
  assert.equal(round5(-5.123456), -5.12346);
  assert.equal(titleCase('TRONDHEIM'), 'Trondheim');
  assert.equal(titleCase('MO I RANA'), 'Mo i Rana');
  assert.equal(titleCase('ØVRE ÅRDAL'), 'Øvre Årdal');
  assert.equal(titleCase('BØ I TELEMARK'), 'Bø i Telemark');
  assert.equal(titleCase('I'), 'I');
  assert.equal(titleCase('Snåase - Snåsa'), 'Snåase - Snåsa'); // mixed case is kept
  assert.equal(normalizeName('Ålesund'), 'alesund');
  assert.equal(normalizeName('TROMSØ'), 'tromso');
  assert.equal(normalizeName('Øvre-Ålsvegen'), 'ovre alsvegen');
});

// ---------------------------------------------------------------- coordinates

test('parseCoordinates: accepted formats, latitude first', () => {
  for (const s of ['63.43, 10.40', '63.43 N 10.40 E', '63,43 10,40', '63.43N 10.40E', '63.43;10.40', '63.43,10.40',
    ' 63.430  10.400 ', '63.43° N, 10.40° E', 'N63.43 E10.40', '63.43 N 10.40 Ø']) {
    const r = parseCoordinates(s);
    assert.ok(r, s);
    assert.deepEqual(r, { id: 'coords:63.43,10.4', label: '63.43, 10.4', sublabel: '', kind: 'coords', type: 'coords', lon: 10.4, lat: 63.43 }, s);
  }
  // Explicit letters may swap the order; S/W are negative; 5-dp rounding.
  assert.deepEqual([parseCoordinates('10.4E 63.4N').lat, parseCoordinates('10.4E 63.4N').lon], [63.4, 10.4]);
  assert.deepEqual([parseCoordinates('33.9 S 18.4 W').lat, parseCoordinates('33.9 S 18.4 W').lon], [-33.9, -18.4]);
  assert.equal(parseCoordinates('63.4301234, 10.4008765').lat, 63.43012);
});

test('parseCoordinates: rejects out-of-range, ambiguous and non-coordinate input', () => {
  for (const s of ['95, 10', '95.0, 10.0', '63.4, 190.5', '-91.0 10.0', 'abc', '', '63,43', '63.43', '7011 1',
    '63 10', 'Kongens gate 1', '63.43 N 10.40 N', '63.43 10.40 N', '63,43,10,40', '1.2, 3.4, 5.6', 'E6 Trondheim']) {
    assert.equal(parseCoordinates(s), null, s);
  }
});

// ---------------------------------------------------------------- ranking

const ranked = (q, places, addresses) => rankResults(q, [
  ...(places ? parsePlaces(body(places)) : []), ...(addresses ? parseAddresses(body(addresses)) : []),
]);

test('rankResults: "Steinkj" -> Steinkjer (By) first, its kommune merged, nature last', () => {
  const r = ranked('Steinkj', 'places-steinkj', 'addresses-steinkj');
  assert.equal(r[0].label, 'Steinkjer');
  assert.equal(r[0].type, 'By');
  assert.ok(!r.some((x) => x.label === 'Steinkjer kommune'), 'kommune merged into the town (225 m apart)');
  // Without a house number, one address per street.
  assert.deepEqual(r.filter((x) => x.kind === 'address').map((x) => x.label), ['Steinkjersannan 1']);
  assert.equal(r[1].label, 'Steinkjersannan 1');
  const firstNature = r.findIndex((x) => x.type === 'Fjord');
  assert.ok(r.slice(firstNature).every((x) => x.kind === 'place' && x.type !== 'By'));
});

test('rankResults: "Bergen" -> Bergen town first, "Bergen" and "Bergen kommune" (Kommune) deduped into it', () => {
  const r = ranked('Bergen', 'places-bergen', 'addresses-bergen');
  assert.equal(r[0].label, 'Bergen');
  assert.equal(r[0].type, 'By');
  assert.equal(r.filter((x) => x.type === 'Kommune').length, 0);
  // Bergenhus first among addresses (API order), lowest house number, one per street.
  const addr = r.filter((x) => x.kind === 'address').map((x) => x.label);
  assert.deepEqual(addr, ['Bergenhus 3', 'Bergendalshøgda 1']);
  // Two Bergensbanen far apart are different places and both stay.
  assert.equal(r.filter((x) => x.label === 'Bergensbanen').length, 2);
  assert.equal(r.at(-1).type, 'Fjell');
});

test('rankResults: exact match beats prefix within a class; settlement types beat other names', () => {
  const r = ranked('Ål', 'places-al-50', 'addresses-al');
  assert.deepEqual(r.slice(0, 4).map((x) => `${x.label}|${x.type}`), ['Ål|Tettsted', 'Ålesund|By', 'Ålvik|Tettsted', 'Ålgård|Tettsted']);
  assert.ok(!r.some((x) => x.label === 'Ål kommune'));
  assert.ok(!r.some((x) => x.label === 'Ålesund kommune'), 'Ålesund kommune merged into Ålesund (By)');
  const lastSettlement = r.findLastIndex((x) => x.type === 'Bygdelag (bygd)');
  const firstAddress = r.findIndex((x) => x.kind === 'address');
  const firstNature = r.findIndex((x) => x.type === 'Øy i sjø');
  assert.ok(lastSettlement < firstAddress && firstAddress < firstNature);
});

test('rankResults: a query with a house number puts addresses first; the address matching every word wins', () => {
  const places = [{ id: 'sted:1', label: 'Kongens gate', sublabel: 'Trondheim', kind: 'place', type: 'By', lon: 10.4, lat: 63.43 }];
  const r = rankResults('Kongens gate 1 Trondheim', [...places, ...parseAddresses(body('addresses-kongens-gate-1-trondheim'))]);
  assert.deepEqual(r.map((x) => x.label), ['Kongens gate 1', 'Kong Inges gate 1', 'Kongens gate']);
});

test('rankResults: same name within 200 m shows once; is pure (input untouched)', () => {
  const a = { id: 'sted:1', label: 'Hell', sublabel: 'Stjørdal', kind: 'place', type: 'Tettsted', lon: 10.9, lat: 63.445 };
  const b = { ...a, id: 'sted:2', type: 'Grend', lon: 10.9015 }; // ~75 m east
  const c = { ...a, id: 'sted:3', lat: 63.5 }; // 6 km north: another Hell
  const input = [b, a, c];
  const copy = structuredClone(input);
  const r = rankResults('hell', input);
  assert.deepEqual(r.map((x) => x.id), ['sted:1', 'sted:3']);
  assert.deepEqual(input, copy);
  assert.deepEqual(rankResults('hell', input), r);
});

// ---------------------------------------------------------------- search

test('search "Steinkj": 2 requests in parallel with the chosen parameters, Steinkjer first', async () => {
  const fetchImpl = fakeFetch();
  const r = await createGeocoder({ fetchImpl }).search('Steinkj');
  assert.equal(r[0].label, 'Steinkjer');
  assert.ok(r.length <= 8);
  assert.equal(fetchImpl.urls.length, 2);
  const [a, p] = fetchImpl.urls.map(params);
  assert.deepEqual({ ...a, filtrer: undefined }, { sok: 'Steinkj*', treffPerSide: '20', utkoordsys: '4258', filtrer: undefined });
  assert.match(a.filtrer, /adresser\.representasjonspunkt/);
  assert.equal(p.sok, 'Steinkj*');
  assert.equal(p.treffPerSide, String(PLACE_HITS));
  assert.equal(p.utkoordsys, '4258');
  assert.match(p.filtrer, /navn\.representasjonspunkt/);
  assert.deepEqual(fetchImpl.missing, []);
});

test('search "Ål": the 50-hit place page finds the town of Ål (not in the top 10) and ranks it first', async () => {
  const top10 = parsePlaces(body('places-al')).map((x) => x.label);
  assert.ok(!top10.includes('Ål'), 'evidence: Ål is missing from the 10-hit page');
  const fetchImpl = fakeFetch();
  const r = await createGeocoder({ fetchImpl }).search('Ål');
  assert.equal(r[0].label, 'Ål');
  assert.equal(r[0].type, 'Tettsted');
  assert.deepEqual([r[0].lat, r[0].lon], [60.63024, 8.56071]);
  assert.equal(r.length, 8);
  assert.deepEqual(fetchImpl.urls, Object.values(searchUrls('Ål')));
  assert.equal(params(fetchImpl.urls[1]).sok, 'Ål*');
  assert.equal(params(fetchImpl.urls[1]).treffPerSide, '50');
  assert.deepEqual(fetchImpl.missing, []);
});

test('search "Bergen": town first, kommune deduped', async () => {
  const r = await createGeocoder({ fetchImpl: fakeFetch() }).search('Bergen');
  assert.equal(r[0].label, 'Bergen');
  assert.equal(r.filter((x) => /^Bergen( kommune)?$/.test(x.label)).length, 1);
});

test('search "Lillehamer": fuzzy retry only after both prefix searches return 0; Lillehammer first', async () => {
  const fetchImpl = fakeFetch();
  const r = await createGeocoder({ fetchImpl }).search('Lillehamer');
  assert.equal(r[0].label, 'Lillehammer');
  assert.equal(r[0].type, 'By');
  const p = fetchImpl.urls.map(params);
  assert.deepEqual(p.map((x) => [x.sok, x.fuzzy]), [
    ['Lillehamer*', undefined], ['Lillehamer*', undefined], ['Lillehamer', 'true'], ['Lillehamer', 'true'],
  ]);
  assert.deepEqual(fetchImpl.missing, []);
});

test('search: no fuzzy retry when one prefix search has hits', async () => {
  const fetchImpl = fakeFetch();
  await createGeocoder({ fetchImpl }).search('Kongens gate 1 Trondheim'); // places 0, addresses 2
  assert.equal(fetchImpl.urls.length, 2);
  assert.ok(fetchImpl.urls.every((u) => !params(u).fuzzy));
});

test('search "Kongens gate 1 Trondheim" -> the address first', async () => {
  const r = await createGeocoder({ fetchImpl: fakeFetch() }).search('  Kongens gate 1 Trondheim ');
  assert.equal(r[0].label, 'Kongens gate 1');
  assert.equal(r[0].sublabel, '7011 Trondheim');
  assert.equal(r[0].kind, 'address');
});

test('search with no hits anywhere -> [] after prefix + fuzzy (4 requests)', async () => {
  const fetchImpl = fakeFetch();
  assert.deepEqual(await createGeocoder({ fetchImpl }).search('xqzvw'), []);
  assert.equal(fetchImpl.urls.length, 4);
});

test('search: under 2 characters (trimmed) -> [] with no request', async () => {
  const fetchImpl = fakeFetch();
  const g = createGeocoder({ fetchImpl });
  assert.deepEqual(await g.search('S'), []);
  assert.deepEqual(await g.search('  Å  '), []);
  assert.deepEqual(await g.search(''), []);
  assert.equal(fetchImpl.urls.length, 0);
});

test('search: a coordinate string short-circuits (no request)', async () => {
  const fetchImpl = fakeFetch();
  const r = await createGeocoder({ fetchImpl }).search('63,43 10,40');
  assert.deepEqual(r.map((x) => [x.kind, x.lat, x.lon]), [['coords', 63.43, 10.4]]);
  assert.equal(fetchImpl.urls.length, 0);
});

test('search: one API failing (503) still returns the other\'s results', async () => {
  const placesDown = await createGeocoder({ fetchImpl: fakeFetch({ fail: { [PLACE_HOST]: 503 } }) }).search('Steinkj');
  assert.ok(placesDown.length > 0 && placesDown.every((x) => x.kind === 'address'));
  const addrDown = await createGeocoder({ fetchImpl: fakeFetch({ fail: { [ADDR_HOST]: 'offline' } }) }).search('Steinkj');
  assert.equal(addrDown[0].label, 'Steinkjer');
});

test('search: a fuzzy retry skips the API that failed', async () => {
  const fetchImpl = fakeFetch({ fail: { [ADDR_HOST]: 503 } });
  const r = await createGeocoder({ fetchImpl }).search('Lillehamer');
  assert.equal(r[0].label, 'Lillehammer');
  assert.equal(fetchImpl.urls.filter((u) => u.includes(ADDR_HOST)).length, 1);
  // …and if the other API then fails its fuzzy retry, the error keeps the first API's code.
  const flaky = async (url) => {
    if (url.includes(ADDR_HOST)) return { ok: false, status: 503, json: async () => ({}) };
    if (url.includes('fuzzy=true')) throw new TypeError('Failed to fetch');
    return { ok: true, status: 200, json: async () => body('places-lillehamer') };
  };
  await assert.rejects(createGeocoder({ fetchImpl: flaky }).search('Lillehamer'), (e) => e.code === 'offline' && e.causes.length === 2);
});

test('search: both APIs failing -> Error with .code', async () => {
  const cases = [
    [{ [ADDR_HOST]: 503, [PLACE_HOST]: 503 }, 'unavailable'],
    [{ [ADDR_HOST]: 429, [PLACE_HOST]: 502 }, 'unavailable'],
    [{ [ADDR_HOST]: 'offline', [PLACE_HOST]: 'offline' }, 'offline'],
    [{ [ADDR_HOST]: 'offline', [PLACE_HOST]: 503 }, 'offline'],
    [{ [ADDR_HOST]: 400, [PLACE_HOST]: 404 }, 'bad-response'],
  ];
  for (const [fail, code] of cases) {
    await assert.rejects(createGeocoder({ fetchImpl: fakeFetch({ fail }) }).search('Bergen'), (e) => e.code === code, code);
  }
});

test('search: unreadable JSON -> bad-response; abort -> aborted', async () => {
  const badJson = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  await assert.rejects(createGeocoder({ fetchImpl: badJson }).search('Bergen'), (e) => e.code === 'bad-response');
  const ctl = new AbortController();
  ctl.abort();
  const fetchImpl = fakeFetch();
  await assert.rejects(createGeocoder({ fetchImpl }).search('Bergen', { signal: ctl.signal }), (e) => e.code === 'aborted');
  assert.equal(fetchImpl.urls.length, 0);
  // Aborted mid-flight: one answered, one aborted -> still 'aborted', never partial results.
  const ctl2 = new AbortController();
  const half = async (url, { signal }) => {
    if (url.includes(ADDR_HOST)) return { ok: true, status: 200, json: async () => body('addresses-bergen') };
    ctl2.abort();
    throw Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
  };
  await assert.rejects(createGeocoder({ fetchImpl: half }).search('Bergen', { signal: ctl2.signal }), (e) => e.code === 'aborted');
});

test('search: results are cached per query; a partial answer is not cached', async () => {
  const fetchImpl = fakeFetch();
  const g = createGeocoder({ fetchImpl, limit: 3 });
  const first = await g.search('Bergen');
  assert.equal(first.length, 3);
  assert.deepEqual(await g.search('bergen'), first);
  assert.equal(fetchImpl.urls.length, 2);
  const flaky = fakeFetch({ fail: { [PLACE_HOST]: 503 } });
  const g2 = createGeocoder({ fetchImpl: flaky });
  await g2.search('Bergen');
  await g2.search('Bergen');
  assert.equal(flaky.urls.length, 4);
});

// ---------------------------------------------------------------- reverse

test('reverse Trondheim centre -> nearest address; parameters as recorded', async () => {
  const fetchImpl = fakeFetch();
  const r = await createGeocoder({ fetchImpl }).reverse(10.4008, 63.4301);
  assert.equal(r.kind, 'address');
  assert.equal(r.label, 'Kongens gate 1');
  assert.equal(r.sublabel, '7011 Trondheim');
  assert.deepEqual(fetchImpl.missing, []);
  const [a, p] = fetchImpl.urls.map(params);
  assert.deepEqual([a.lat, a.lon, a.radius, a.koordsys, a.utkoordsys], ['63.4301', '10.4008', '200', '4258', '4258']);
  assert.deepEqual([p.nord, p.ost, p.radius, p.koordsys, p.utkoordsys], ['63.4301', '10.4008', '500', '4258', '4258']);
});

test('reverse in a fjord (nothing within reach) -> null', async () => {
  assert.equal(await createGeocoder({ fetchImpl: fakeFetch() }).reverse(10.55, 63.55), null);
});

test('reverse: no address -> nearest settlement; only non-settlement names -> null', async () => {
  const place = (type, name, nord, øst, m) => ({
    navneobjekttype: type, representasjonspunkt: { nord, øst }, stedsnavn: [{ navnestatus: 'hovednavn', skrivemåte: name }],
    stedsnummer: m, meterFraPunkt: m,
  });
  const fetchFor = (navn) => async (url) => ({
    ok: true, status: 200,
    json: async () => (url.includes(ADDR_HOST) ? { adresser: [] } : { navn }),
  });
  const g = createGeocoder({
    fetchImpl: fetchFor([place('Fjell', 'Topp', 62.0001, 9.0, 11), place('Grend', 'Far', 62.003, 9.0, 330), place('Grend', 'Near', 62.001, 9.0, 110)]),
  });
  assert.equal((await g.reverse(9.0, 62.0)).label, 'Near');
  const none = createGeocoder({ fetchImpl: fetchFor([place('Fjell', 'Topp', 62.0001, 9.0, 11)]) });
  assert.equal(await none.reverse(9.0, 62.0), null);
});

test('reverse: one API down still answers; both down -> error code', async () => {
  const r = await createGeocoder({ fetchImpl: fakeFetch({ fail: { [PLACE_HOST]: 500 } }) }).reverse(10.4008, 63.4301);
  assert.equal(r.label, 'Kongens gate 1');
  await assert.rejects(
    createGeocoder({ fetchImpl: fakeFetch({ fail: { [PLACE_HOST]: 500, [ADDR_HOST]: 500 } }) }).reverse(10.4008, 63.4301),
    (e) => e.code === 'unavailable',
  );
});

// ---------------------------------------------------------------- autocomplete

/** Manual clock: setTimeout/clearTimeout that run only when `tick(ms)` is called. */
function fakeClock() {
  let now = 0;
  let next = 1;
  const timers = new Map();
  return {
    setTimeout: (fn, ms) => { const id = next++; timers.set(id, { fn, at: now + ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
    tick(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now) { timers.delete(id); t.fn(); }
      }
    },
    pending: () => timers.size,
  };
}

/** A geocoder whose searches resolve only when the test says so. */
function manualGeocoder() {
  const calls = [];
  return {
    calls,
    search(q, { signal }) {
      return new Promise((resolve, reject) => {
        const call = { q, signal, resolve, reject };
        signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { code: 'aborted' })));
        calls.push(call);
      });
    },
  };
}

const flush = () => new Promise((r) => setImmediate(r));

test('autocomplete: rapid inputs coalesce into one search after 250 ms', async () => {
  const clock = fakeClock();
  const geocoder = manualGeocoder();
  const got = [];
  const ac = createAutocomplete({ geocoder, onResults: (r, q) => got.push([q, r]), ...clock });
  for (const q of ['St', 'Ste', 'Stei', 'Steinkj']) { ac.input(q); clock.tick(100); }
  assert.equal(geocoder.calls.length, 0);
  clock.tick(150);
  assert.deepEqual(geocoder.calls.map((c) => c.q), ['Steinkj']);
  geocoder.calls[0].resolve([{ label: 'Steinkjer' }]);
  await flush();
  assert.deepEqual(got, [['Steinkj', [{ label: 'Steinkjer' }]]]);
});

test('autocomplete: a newer input aborts the in-flight search and its results are never delivered', async () => {
  const clock = fakeClock();
  const geocoder = manualGeocoder();
  const got = [];
  const errors = [];
  const ac = createAutocomplete({ geocoder, onResults: (r, q) => got.push(q), onError: (e) => errors.push(e), ...clock });
  ac.input('Berg');
  clock.tick(250);
  const [old] = geocoder.calls;
  ac.input('Bergen');
  assert.equal(old.signal.aborted, true, 'aborted as soon as the user types again');
  clock.tick(250);
  old.resolve(['stale']); // a server that ignores the abort: still dropped
  geocoder.calls[1].resolve(['fresh']);
  await flush();
  assert.deepEqual(got, ['Bergen']);
  assert.deepEqual(errors, []);
});

test('autocomplete: stale results resolving late are dropped; errors of the current search are reported', async () => {
  const clock = fakeClock();
  const calls = [];
  const geocoder = { search: (q) => new Promise((resolve, reject) => calls.push({ q, resolve, reject })) }; // ignores abort
  const got = [];
  const errors = [];
  const ac = createAutocomplete({ geocoder, onResults: (r, q) => got.push(q), onError: (e, q) => errors.push([e.code, q]), ...clock });
  ac.input('Tro');
  clock.tick(250);
  ac.input('Trondheim');
  clock.tick(250);
  calls[1].reject(Object.assign(new Error('down'), { code: 'unavailable' }));
  calls[0].resolve(['late']);
  await flush();
  assert.deepEqual(got, []);
  assert.deepEqual(errors, [['unavailable', 'Trondheim']]);
});

test('autocomplete: short input clears at once, cancels pending work, sends nothing', async () => {
  const clock = fakeClock();
  const geocoder = manualGeocoder();
  const got = [];
  const ac = createAutocomplete({ geocoder, onResults: (r, q) => got.push([q, r]), ...clock });
  ac.input('Os');
  ac.input('O');
  assert.deepEqual(got, [['O', []]]);
  clock.tick(1000);
  assert.equal(geocoder.calls.length, 0);
  ac.input('Oslo');
  clock.tick(250);
  ac.cancel();
  assert.equal(geocoder.calls[0].signal.aborted, true);
  assert.equal(clock.pending(), 0);
});

test('autocomplete end to end with the real geocoder and fixtures', async () => {
  const clock = fakeClock();
  const fetchImpl = fakeFetch();
  const got = [];
  const ac = createAutocomplete({ geocoder: createGeocoder({ fetchImpl }), onResults: (r) => got.push(r), ...clock });
  ac.input('Ste');
  ac.input('Steinkj');
  clock.tick(250);
  await flush();
  await flush();
  assert.equal(got.length, 1);
  assert.equal(got[0][0].label, 'Steinkjer');
  assert.equal(fetchImpl.urls.length, 2);
});

test('debounce: passes args + an AbortSignal, aborts the previous call, cancel() stops everything', () => {
  const clock = fakeClock();
  const seen = [];
  const run = debounce((x, signal) => seen.push([x, signal]), 250, clock);
  run(1);
  clock.tick(250);
  run(2);
  assert.equal(seen[0][1].aborted, true);
  clock.tick(249);
  assert.equal(seen.length, 1);
  clock.tick(1);
  assert.equal(seen[1][0], 2);
  run.cancel();
  assert.equal(seen[1][1].aborted, true);
  run(3);
  run.cancel();
  clock.tick(500);
  assert.equal(seen.length, 2);
});

// ---------------------------------------------------------------- matrikkel addresses (R3)

test('search hides matrikkel addresses ("115/66") unless the query looks like gnr/bnr', async () => {
  const all = parseAddresses(body('addresses-lillehamer-fuzzy'));
  assert.ok(all.some(isMatrikkel), 'fixture holds a matrikkel address');
  const r = await createGeocoder({ fetchImpl: fakeFetch(), limit: 50 }).search('Lillehamer');
  assert.equal(r.filter(isMatrikkel).length, 0);
  assert.equal(r[0].label, 'Lillehammer');
  assert.ok(looksLikeMatrikkel('115/66') && looksLikeMatrikkel('115 / 66 Lillehammer'));
  assert.ok(!looksLikeMatrikkel('Kongens gate 1') && !looksLikeMatrikkel(''));
});

test('reverse: a real address, then a settlement, then a matrikkel address', async () => {
  const adr = (text, objtype, lat) => ({
    adressetekst: text, objtype, poststed: 'X', postnummer: '1', kommunenavn: 'X', adresseid: text,
    representasjonspunkt: { lat, lon: 9.0 },
  });
  const town = { navneobjekttype: 'Tettsted', representasjonspunkt: { nord: 62.002, øst: 9.0 },
    stedsnavn: [{ navnestatus: 'hovednavn', skrivemåte: 'Grenda' }], stedsnummer: 1, meterFraPunkt: 220 };
  const fetchFor = (adresser, navn) => async (url) => ({
    ok: true, status: 200, json: async () => (url.includes(ADDR_HOST) ? { adresser } : { navn }),
  });
  const g = (a, n) => createGeocoder({ fetchImpl: fetchFor(a, n) });
  // The matrikkel address is nearer, but the street address wins.
  assert.equal((await g([adr('1/2', 'Matrikkeladresse', 62.0001), adr('Vegen 3', 'Vegadresse', 62.001)], [town]).reverse(9.0, 62.0)).label, 'Vegen 3');
  // Only a matrikkel address: the settlement wins.
  assert.equal((await g([adr('1/2', 'Matrikkeladresse', 62.0001)], [town]).reverse(9.0, 62.0)).label, 'Grenda');
  // Nothing else: the matrikkel address is still better than nothing.
  assert.equal((await g([adr('1/2', 'Matrikkeladresse', 62.0001)], []).reverse(9.0, 62.0)).label, '1/2');
});

test('GEO_ERROR_CODES lists every code the geocoder throws', () => {
  assert.deepEqual([...GEO_ERROR_CODES].sort(), ['aborted', 'bad-response', 'offline', 'unavailable']);
});
