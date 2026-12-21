// Ferry dataset (phase R0): data/ferries/{crossings.json, manual.json, routes.geojson} and the
// generated report docs/data-reports/ferries.md. Rebuild with: node scripts/build-ferries.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const data = JSON.parse(read('data/ferries/crossings.json'));
const manual = JSON.parse(read('data/ferries/manual.json'));
const routes = JSON.parse(read('data/ferries/routes.geojson'));
const report = read('docs/data-reports/ferries.md');
const { crossings } = data;

const CLASSES = ['AP1', 'AP2', 'MC'];
const VARIANTS = ['full', 'tag10', 'company40', 'private50'];
// Zone "0" crossings that are not free. Varaldsøy–Årsnes: the ferry part is free, the 48 kr is the
// toll share (bompenger) only. Add an entry here only after checking it in the report.
const ZONE0_PRICED = new Set(['1027:Varaldsøy-Årsnes']);
// Norway incl. coast and islands (Svalbard excluded; no AutoPASS ferries there).
const inNorway = (lat, lon) => lat >= 57.5 && lat <= 71.5 && lon >= 4 && lon <= 31.5;
const isPrice = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);

test('crossings.json: top-level sources and counts', () => {
  const { prices, geometry } = data.source;
  assert.equal(prices.kind, 'official');
  assert.equal(prices.url, 'https://autopassferje.no/priser');
  assert.match(prices.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(prices.licence, /permission requested/);
  assert.equal(geometry.licence, 'NLOD');
  assert.match(geometry.attribution, /NLOD/);
  assert.match(geometry.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(data.counts.crossings, crossings.length);
  assert.equal(data.counts.endpoints, 2 * crossings.length);
  const byMethod = Object.values(data.counts.endpointsByMethod).reduce((a, b) => a + b, 0);
  assert.equal(byMethod, data.counts.endpoints);
});

test('crossings.json: at least 780 crossings, unique ids, sorted by routeId then name', () => {
  assert.ok(crossings.length >= 780, `only ${crossings.length} crossings`);
  const ids = new Set(crossings.map((c) => c.id));
  assert.equal(ids.size, crossings.length, 'duplicate crossing ids');
  for (let i = 1; i < crossings.length; i++) {
    const a = crossings[i - 1], b = crossings[i];
    assert.ok(a.routeId < b.routeId || (a.routeId === b.routeId && a.name < b.name), `not sorted at ${b.id}`);
  }
});

test('crossings.json: every record has the expected shape', () => {
  for (const c of crossings) {
    assert.match(c.id, new RegExp(`^${c.routeId}:`), c.id);
    assert.equal(typeof c.routeId, 'number', c.id);
    for (const k of ['routeName', 'county', 'operator', 'zone', 'name']) assert.equal(typeof c[k], 'string', `${c.id} ${k}`);
    for (const k of ['free', 'tollIncluded']) assert.equal(typeof c[k], 'boolean', `${c.id} ${k}`);
    assert.match(c.validFrom, /^\d{4}-\d{2}-\d{2}$/, c.id);
    assert.match(c.validTo, /^\d{4}-\d{2}-\d{2}$/, c.id);
    assert.ok(c.validFrom < c.validTo, c.id);
    for (const end of [c.from, c.to]) {
      assert.deepEqual(Object.keys(end), ['name', 'lat', 'lon', 'quayId', 'nsr'], c.id);
      assert.equal(typeof end.name, 'string', c.id);
    }
    assert.deepEqual(Object.keys(c.prices), CLASSES, c.id);
    for (const cls of CLASSES) {
      const p = c.prices[cls];
      if (p === null) continue;
      assert.deepEqual(Object.keys(p), [...VARIANTS, 'zeroEmission', 'tollShare'], `${c.id} ${cls}`);
      assert.deepEqual(Object.keys(p.zeroEmission), VARIANTS, `${c.id} ${cls}`);
      assert.deepEqual(Object.keys(p.tollShare), [...VARIANTS, 'zeroEmission'], `${c.id} ${cls}`);
    }
  }
});

test('every price is a number >= 0 or null (crossings and manual)', () => {
  const walk = (v, path) => {
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    else assert.ok(isPrice(v), `${path} = ${v}`);
  };
  for (const c of crossings) walk(c.prices, c.id);
  for (const m of manual.crossings) walk(m.prices, m.id);
});

test('zone "0" means free, except the listed exceptions (whose ferry part is still 0)', () => {
  for (const c of crossings.filter((x) => x.zone === '0')) {
    const p = c.prices.AP1;
    if (ZONE0_PRICED.has(c.id)) {
      assert.ok(p.full > 0, `${c.id} is listed as an exception but is free`);
      assert.equal(p.full - p.tollShare.full, 0, `${c.id}: ferry part not 0`);
      assert.ok(c.tollIncluded, c.id);
      continue;
    }
    assert.equal(p.full, 0, `${c.id} is zone 0 but costs ${p.full}`);
    assert.ok(c.free, c.id);
  }
  for (const id of ZONE0_PRICED) assert.ok(crossings.some((c) => c.id === id), `exception ${id} no longer exists`);
});

test('discounts: tag −10 %, company −40 %, private −50 % on the ferry part; toll share added back', () => {
  const FACTOR = { tag10: 0.9, company40: 0.6, private50: 0.5 };
  for (const c of crossings) {
    for (const cls of CLASSES) {
      const p = c.prices[cls];
      if (!p) continue;
      for (const [blk, toll] of [[p, p.tollShare], [p.zeroEmission, p.tollShare.zeroEmission]]) {
        for (const [k, f] of Object.entries(FACTOR)) {
          const expected = f * (blk.full - toll.full) + toll[k];
          assert.ok(Math.abs(blk[k] - expected) <= 0.05, `${c.id} ${cls} ${k}: ${blk[k]} vs ${expected}`);
        }
      }
      if (!c.tollIncluded) assert.equal(p.tollShare.full, 0, `${c.id} ${cls}: toll share without bompenger`);
    }
  }
});

test('spot checks against the published price list', () => {
  const byId = (id) => crossings.find((c) => c.id === id);
  const mort = byId('1013:Arsvågen-Mortavika');
  assert.equal(mort.prices.AP1.full, 178);
  assert.equal(mort.prices.AP1.tollShare.full, 74);
  assert.equal(mort.prices.AP1.tag10, 167.6);
  assert.equal(byId('1002:Verket-Svelvik').prices.AP1.full, 51);
  const lavik = crossings.filter((c) => c.routeId === 1045);
  assert.ok(lavik.length >= 1);
  for (const c of lavik) for (const end of [c.from, c.to]) assert.ok(end.lat !== null && end.lon !== null, c.id);
});

test('quay coordinates are in Norway, or null and listed as unmatched in the report', () => {
  const unmatched = report.split('### Unmatched endpoints')[1]?.split('\n### ')[0] ?? '';
  for (const c of crossings) {
    for (const end of [c.from, c.to]) {
      if (end.lat === null || end.lon === null) {
        assert.equal(end.lat, null, c.id);
        assert.equal(end.lon, null, c.id);
        assert.ok(unmatched.includes(`- ${c.routeId} ${c.routeName}: ${end.name} (`), `${c.id}: ${end.name} not listed in the report`);
      } else {
        assert.ok(inNorway(end.lat, end.lon), `${c.id} ${end.name}: ${end.lat}, ${end.lon}`);
      }
    }
  }
});

test('routes.geojson: simplified NVDB sailing lines with attribution', () => {
  assert.equal(routes.type, 'FeatureCollection');
  assert.match(routes.attribution, /NLOD/);
  assert.equal(routes.source.licence, 'NLOD');
  assert.ok(routes.features.length >= 100, `${routes.features.length} routes`);
  assert.ok(read('data/ferries/routes.geojson').length < 250_000, 'routes.geojson grew past 250 KB');
  for (const f of routes.features) {
    assert.equal(typeof f.properties.routeId, 'number');
    assert.equal(typeof f.properties.autopass, 'boolean');
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const line of lines) {
      assert.ok(line.length >= 2, `route ${f.properties.routeId}`);
      for (const [lon, lat] of line) assert.ok(inNorway(lat, lon), `route ${f.properties.routeId}: ${lat}, ${lon}`);
    }
  }
});

test('manual.json: every entry is sourced and does not duplicate an AutoPASS route', () => {
  assert.ok(manual.crossings.length >= 1);
  for (const m of manual.crossings) {
    assert.match(m.source.url, /^https:\/\//, m.id);
    assert.equal(m.source.kind, 'official', m.id);
    assert.match(m.source.date, /^\d{4}-\d{2}-\d{2}$/, m.id);
    assert.ok(m.source.text.length > 20, m.id);
    assert.ok(!crossings.some((c) => c.routeId === m.routeId), `${m.id} duplicates an AutoPASS route`);
    for (const end of [m.from, m.to]) assert.ok(inNorway(end.lat, end.lon), `${m.id} ${end.name}`);
    assert.ok(report.includes(m.id), `${m.id} missing from the report`);
  }
});

test('price validity: dated inside the API window, an explicit end, never open (TURSUM_PLAN T1)', () => {
  const { asOf, window } = data.source.prices;
  assert.match(asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(window.from <= asOf && asOf <= window.to, `${asOf} outside ${window.from}…${window.to}`);
  const dayAfter = new Date(`${window.to}T00:00:00Z`);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  const end = dayAfter.toISOString().slice(0, 10);
  for (const c of crossings) {
    assert.ok(c.validFrom >= window.from && c.validFrom <= asOf, `${c.id} validFrom ${c.validFrom}`);
    // validTo is exclusive: the first day of a known next price, or the day after the window
    if (c.nextPeriods) {
      assert.equal(c.validTo, c.nextPeriods[0].validFrom, c.id);
      assert.equal(c.nextPeriods.at(-1).validTo, end, c.id);
    } else {
      assert.equal(c.validTo, end, c.id);
    }
  }
});
