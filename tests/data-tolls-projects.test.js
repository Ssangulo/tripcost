// City toll tables (data/tolls/projects/*.json, D-032 / D-038): schema, periods, prices, sources,
// station ids. No network: station ids are checked against data/tolls/stations.json when it exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  FUELS, PRICE_KEYS, PROJECT_IDS, addDays, dayMs, ferryExpiry, ferryLastDay, loadTables, summarize, validateTable,
} from '../scripts/check-tables.mjs';

const tables = loadTables();
const byId = Object.fromEntries(tables.map((x) => [x.id, x.table]));
const STATIONS_FILE = new URL('../data/tolls/stations.json', import.meta.url);

// Where an operator publishes tag prices that differ from "price × (1 − stated rate)" by more than 0.01
// because of its own rounding, list the case here as [project, validFrom, zone, fuel, key] with a reason.
// None found on 2026-12-04: every stated rate reproduces the published figures exactly.
const ROUNDED_EXCEPTIONS = [];

const near = (a, b) => Math.abs(a - b) <= 0.01 + 1e-9;
const eachPrice = (fn) => {
  for (const { id, table } of tables) {
    for (const p of table.periods) for (const z of p.zones) for (const f of FUELS) fn(id, p, z, f, z.prices[f]);
  }
};

test('all five city tables exist and no others', () => {
  assert.deepEqual(tables.map((x) => x.id).sort(), [...PROJECT_IDS].sort());
});

test('every table passes the structural check (scripts/check-tables.mjs)', () => {
  for (const { id, table } of tables) assert.deepEqual(validateTable(table, id), [], id);
});

test('periods: sorted, contiguous, non-overlapping, validFrom <= validTo, only the last open-ended', () => {
  for (const { id, table } of tables) {
    table.periods.forEach((p, i) => {
      assert.ok(!Number.isNaN(dayMs(p.validFrom)), `${id} period ${i} validFrom`);
      if (p.validTo !== null) assert.ok(dayMs(p.validFrom) <= dayMs(p.validTo), `${id} period ${i}: validFrom > validTo`);
      else assert.equal(i, table.periods.length - 1, `${id}: open-ended period ${i} is not the last`);
      if (i > 0) assert.equal(p.validFrom, addDays(table.periods[i - 1].validTo, 1), `${id}: gap or overlap before period ${i}`);
    });
  }
});

test('every period has an official https source url, a quoted text and a checked date', () => {
  for (const { id, table } of tables) {
    assert.match(table.source.url, /^https:\/\//, id);
    for (const p of table.periods) {
      assert.match(p.source.url, /^https:\/\//, `${id} ${p.validFrom}`);
      assert.ok(p.source.text.length > 10, `${id} ${p.validFrom}: source.text`);
      assert.ok(!Number.isNaN(dayMs(p.source.checked)), `${id} ${p.validFrom}: source.checked`);
    }
  }
});

test('every price is null or a number >= 0, for all four fuels and four price keys', () => {
  eachPrice((id, p, z, f, pr) => {
    for (const k of PRICE_KEYS) {
      const v = pr[k];
      assert.ok(v === null || (typeof v === 'number' && v >= 0), `${id} ${p.validFrom} ${z.id} ${f}.${k} = ${v}`);
    }
  });
});

test('tag prices = price × (1 − stated discount) within ±0.01, where the operator states a rate', () => {
  let checked = 0;
  eachPrice((id, p, z, f, pr) => {
    const rate = p.tagDiscount.rates[f];
    if (rate === null) return;
    for (const [base, tagged] of [['normal', 'normalTag'], ['rush', 'rushTag']]) {
      if (pr[base] === null) continue;
      if (ROUNDED_EXCEPTIONS.some((e) => e.join() === [id, p.validFrom, z.id, f, tagged].join())) continue;
      assert.ok(near(pr[tagged], pr[base] * (1 - rate)), `${id} ${p.validFrom} ${z.id} ${f}: ${tagged} ${pr[tagged]} vs ${pr[base]} × ${1 - rate}`);
      checked++;
    }
  });
  assert.ok(checked > 0, 'no stated rate was checked at all');
});

test('where tag prices are published, the agreement discount is the same in and out of rush', () => {
  // Not every operator states its rate (Bergen, Nord-Jæren, Kristiansand publish only the figures), so
  // this checks the figures against each other instead: normalTag/normal must equal rushTag/rush.
  eachPrice((id, p, z, f, pr) => {
    if (!p.tagDiscount.pricesPublished || [pr.normal, pr.rush, pr.normalTag, pr.rushTag].includes(null)) return;
    if (pr.normal === 0 || pr.rush === 0) return;
    const ratio = pr.normalTag / pr.normal;
    assert.ok(near(pr.rushTag, pr.rush * ratio), `${id} ${p.validFrom} ${z.id} ${f}: rush discount differs from normal discount`);
  });
});

test('zones without rush carry no rush prices; tables without rush have no rush zones', () => {
  eachPrice((id, p, z, f, pr) => {
    if (!z.rushApplies) assert.ok(pr.rush === null && pr.rushTag === null, `${id} ${z.id} ${f}`);
    if (p.rush === null) assert.equal(z.rushApplies, false, `${id} ${z.id}`);
  });
});

test('station ids are unique within each period and every zone has stations', () => {
  for (const { id, table } of tables) {
    for (const p of table.periods) {
      const ids = p.zones.flatMap((z) => z.stations.map((s) => s.nvdbId));
      assert.equal(new Set(ids).size, ids.length, `${id} ${p.validFrom}: duplicate station id`);
      for (const z of p.zones) assert.ok(z.stations.length > 0, `${id} ${z.id}: no stations`);
    }
  }
});

test('every nvdbId exists in data/tolls/stations.json', (t) => {
  if (!existsSync(STATIONS_FILE)) {
    t.skip('data/tolls/stations.json not built yet (run: npm run data:tolls); station ids not checked');
    return;
  }
  const data = JSON.parse(readFileSync(STATIONS_FILE, 'utf8'));
  const known = new Set((data.stations ?? []).map((s) => s.id));
  const missing = [];
  for (const { id, table } of tables) {
    for (const p of table.periods) {
      for (const z of p.zones) for (const s of z.stations) if (!known.has(s.nvdbId)) missing.push(`${id}/${z.id}: ${s.nvdbId} ${s.name}`);
    }
  }
  assert.deepEqual([...new Set(missing)], [], 'NVDB ids in the city tables but not in stations.json');
});

test('spot checks from docs/_archive/route-R0-R3.md, R0 (verified by hand on the operator pages, 2026-12-04)', () => {
  const zone = (project, from, zoneId) => byId[project].periods.find((p) => p.validFrom === from).zones.find((z) => z.id === zoneId);
  const bergenDiesel = zone('bergen', '2026-03-25', 'rush-stations').prices.diesel;
  assert.deepEqual([bergenDiesel.normal, bergenDiesel.rush], [38, 70]);
  const oslo26 = zone('oslo', '2026-01-01', 'bygrensen').prices.diesel;
  const oslo27 = zone('oslo', '2027-01-01', 'bygrensen').prices.diesel;
  assert.deepEqual([oslo26.normal, oslo26.rush], [42, 50]);
  assert.deepEqual([oslo27.normal, oslo27.rush], [44, 52]);
});

test('check-tables summary: announced next period is not "expiring"; a gap is', () => {
  // The real tables on the day they were curated: nothing to flag (Oslo/Bergen 2027 prices are entered).
  assert.deepEqual(summarize(tables, '2026-12-04'), { expiringSoon: [], noCurrentPeriod: [] });
  const one = (validFrom, validTo) => ({ id: 'x', table: { periods: [{ validFrom, validTo }] } });
  assert.deepEqual(summarize([one('2026-01-01', '2026-12-31')], '2026-12-04').expiringSoon, [{ project: 'x', validTo: '2026-12-31' }]);
  assert.deepEqual(summarize([one('2026-01-01', '2026-12-31')], '2026-11-01').expiringSoon, []);
  assert.deepEqual(summarize([one('2026-01-01', '2026-12-31')], '2027-01-02').noCurrentPeriod, [{ project: 'x' }]);
  assert.deepEqual(summarize([one('2027-01-01', null)], '2026-12-04').noCurrentPeriod, [{ project: 'x' }]);
});

test('ferry expiry: manual nextPeriods extend the prices; AutoPASS window end is explained only while it lasts', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../data/ferries/${f}`, import.meta.url), 'utf8'));
  const manual = read('manual.json');
  const moss = manual.crossings.find((c) => c.routeId === 1000);
  assert.equal(ferryLastDay(moss), '2027-12-31'); // the 2027 list (inclusive) follows the 2026 one
  assert.equal(ferryLastDay({ validTo: '2027-01-01' }), '2026-12-31'); // AutoPASS: validTo exclusive
  assert.equal(ferryLastDay({ validTo: '2027-01-01', nextPeriods: [{ validFrom: '2027-01-01', validTo: '2027-07-01' }] }), '2027-06-30');
  assert.equal(ferryLastDay({ validTo: null }), null);
  const ap = {
    source: { prices: { window: { from: '2025-12-21', to: '2026-12-31' } } },
    crossings: [{ id: 'a', validTo: '2027-01-01' }, { id: 'b', validTo: '2027-01-01' }, { id: 'free', free: true, validTo: '2027-01-01' }],
  };
  const now = ferryExpiry(ap, manual, '2026-12-21');
  assert.equal(now.length, 1); // Moss–Horten is covered by its 2027 list
  assert.equal(now[0].count, 2); // free crossings have no price to go stale
  assert.equal(now[0].validTo, '2026-12-31');
  assert.match(now[0].reason, /price search answers dates only up to 2026-12-31/);
  // After the window has passed, the same end is no longer explained: the refresh is stale.
  assert.equal(ferryExpiry(ap, null, '2027-01-05')[0].reason, undefined);
  // An end that is not the window's last day is never explained.
  const odd = { ...ap, crossings: [{ id: 'c', validTo: '2026-12-15' }] };
  assert.equal(ferryExpiry(odd, null, '2026-12-10')[0].reason, undefined);
  // Moss–Horten's 2027 list ends 2027-12-31 with nothing after it: unexplained in December 2027.
  assert.deepEqual(ferryExpiry(null, manual, '2027-12-10'), [{ project: 'ferry Moss - Horten', validTo: '2027-12-31' }]);
});

test('validateTable catches overlapping periods, negative prices and duplicate stations', () => {
  const t = structuredClone(byId.kristiansand);
  t.periods.push({ ...structuredClone(t.periods[0]), validFrom: '2026-06-01', validTo: null });
  t.periods[0].validTo = '2026-07-01';
  t.periods[0].zones[0].prices.petrol.normal = -1;
  t.periods[0].zones[0].stations.push({ ...t.periods[0].zones[0].stations[0] });
  const errs = validateTable(t, 'kristiansand').join('\n');
  assert.match(errs, /not contiguous/);
  assert.match(errs, /prices\.petrol\.normal must be null or a number >= 0/);
  assert.match(errs, /listed twice/);
});
