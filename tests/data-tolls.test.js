// Toll-station dataset (data/tolls/stations.json, built by scripts/build-tolls.mjs from NVDB type 45).
// City price tables (data/tolls/projects/) are tested in a separate file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const data = JSON.parse(read('data/tolls/stations.json'));
const report = read('docs/data-reports/tolls.md');
const { stations } = data;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEYS = ['id', 'name', 'project', 'operatorId', 'type', 'lat', 'lon', 'road', 'prices', 'rush', 'hourRule', 'direction', 'url', 'validFrom', 'validTo'];
const isNullOr = (v, check) => v === null || check(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const isPrice = (v) => isNullOr(v, (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0);
const decimals = (x) => (String(x).split('.')[1] || '').length;
const validOn = (s, day) => s.validFrom <= day && (s.validTo === null || s.validTo > day);
const label = (s) => `${s.id} ${s.name ?? ''} (${s.validFrom})`;

test('toll stations: source is official NVDB data under NLOD, with attribution', () => {
  const { source } = data;
  assert.equal(source.kind, 'official');
  assert.equal(source.licence, 'NLOD');
  assert.match(source.attribution, /NLOD/);
  assert.match(source.attribution, /Statens vegvesen/);
  assert.match(source.url, /^https:\/\/nvdbapiles\.atlas\.vegvesen\.no\//);
  assert.match(source.date, DATE);
  assert.ok(isStr(source.text));
});

test('toll stations: every record has the expected schema', () => {
  for (const s of stations) {
    const at = label(s);
    assert.deepEqual(Object.keys(s), KEYS, at);
    assert.ok(Number.isInteger(s.id) && s.id > 0, at);
    for (const k of ['name', 'project', 'road', 'url']) assert.ok(isNullOr(s[k], isStr), `${at}: ${k}`);
    assert.ok(isNullOr(s.operatorId, Number.isInteger), at);
    assert.ok(['autopass', 'ferry', 'private'].includes(s.type), `${at}: type ${s.type}`);
    assert.ok(isNullOr(s.road, (r) => /^(E|Rv|Fv|Kv|Pv|Sv)\d+$/.test(r)), `${at}: road ${s.road}`);

    assert.deepEqual(Object.keys(s.prices), ['small', 'large', 'smallEv'], at);
    for (const v of Object.values(s.prices)) assert.ok(isPrice(v), `${at}: price ${v}`);

    if (s.rush !== null) {
      assert.deepEqual(Object.keys(s.rush), ['small', 'large', 'smallEv', 'windows'], at);
      for (const k of ['small', 'large', 'smallEv']) assert.ok(isPrice(s.rush[k]), `${at}: rush ${k}`);
      assert.ok(['small', 'large', 'smallEv'].some((k) => s.rush[k] !== null), `${at}: rush without any rush price`);
      assert.ok(Array.isArray(s.rush.windows), at);
      for (const w of s.rush.windows) {
        assert.equal(w.length, 2, at);
        assert.match(w[0], HHMM, at);
        assert.match(w[1], HHMM, at);
        assert.ok(w[0] < w[1], `${at}: rush window ${w.join('–')} must run forwards`);
      }
    }

    if (s.hourRule !== null) {
      assert.deepEqual(Object.keys(s.hourRule), ['rule', 'minutes', 'group'], at);
      assert.ok(['first', 'highest'].includes(s.hourRule.rule), at);
      assert.ok(isNullOr(s.hourRule.minutes, (m) => Number.isInteger(m) && m > 0), `${at}: hour-rule minutes`);
      assert.ok(isNullOr(s.hourRule.group, Number.isInteger), at);
    }

    const d = s.direction;
    assert.deepEqual(Object.keys(d), ['kind', 'chargedHeading', 'method'], at);
    assert.ok(['both', 'with', 'against', 'unknown'].includes(d.kind), at);
    assert.ok(isNullOr(d.chargedHeading, (h) => typeof h === 'number' && h >= 0 && h < 360), `${at}: heading ${d.chargedHeading}`);
    assert.ok(isStr(d.method), at);

    assert.match(s.validFrom, DATE, at);
    assert.ok(isNullOr(s.validTo, (t) => DATE.test(t) && t > s.validFrom), `${at}: validTo`);
  }
});

test('toll stations: coordinates lie inside Norway and are rounded for stable output', () => {
  for (const s of stations) {
    assert.ok(s.lat >= 57.5 && s.lat <= 71.5, `${label(s)}: lat ${s.lat}`);
    assert.ok(s.lon >= 4 && s.lon <= 31.5, `${label(s)}: lon ${s.lon}`);
    assert.ok(decimals(s.lat) <= 6 && decimals(s.lon) <= 6, label(s));
    if (s.direction.chargedHeading !== null) assert.ok(decimals(s.direction.chargedHeading) <= 1, label(s));
  }
});

test('toll stations: enough stations came back (guards against a truncated NVDB response)', () => {
  const current = stations.filter((s) => validOn(s, data.source.date));
  // NVDB 2026-12-04: 460 stations, 435 AutoPASS of which 425 have a small-car price.
  assert.ok(current.length >= 440, `${current.length} stations valid on ${data.source.date}`);
  const priced = current.filter((s) => s.type === 'autopass' && s.prices.small !== null);
  assert.ok(priced.length >= 420, `${priced.length} priced AutoPASS stations`);
  assert.equal(data.counts.validOnBuildDate, current.length);
  assert.equal(data.counts.records, stations.length);
  assert.equal(data.counts.stations, new Set(stations.map((s) => s.id)).size);
});

test('toll stations: one record per station and period, sorted, periods never overlap', () => {
  const keys = stations.map((s) => `${s.id}@${s.validFrom}`);
  assert.equal(new Set(keys).size, keys.length, 'duplicate (id, validFrom)');
  for (let i = 1; i < stations.length; i++) {
    const [a, b] = [stations[i - 1], stations[i]];
    assert.ok(a.id < b.id || (a.id === b.id && a.validFrom < b.validFrom), `not sorted at ${label(b)}`);
    if (a.id === b.id) assert.ok(a.validTo !== null && a.validTo <= b.validFrom, `overlapping periods for ${a.id}`);
  }
  // On any one day, each NVDB id appears at most once.
  const day = data.source.date;
  const ids = stations.filter((s) => validOn(s, day)).map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('toll stations: one-way stations have a charged heading or are listed as unresolved in the report', () => {
  const section = report.split('### Unresolved one-way stations')[1]?.split(/\n##/)[0];
  assert.ok(section !== undefined, 'report lacks the "Unresolved one-way stations" section');
  const listed = new Set([...section.matchAll(/^\| (\d+) \|/gm)].map((m) => Number(m[1])));
  for (const s of stations) {
    const oneWay = s.direction.kind === 'with' || s.direction.kind === 'against';
    if (oneWay && s.direction.chargedHeading === null) {
      assert.ok(listed.has(s.id), `${label(s)} has no heading and is not listed in docs/data-reports/tolls.md`);
      assert.equal(s.direction.method, 'unresolved', label(s));
    }
    if (!oneWay) assert.equal(s.direction.chargedHeading, null, `${label(s)}: heading on a ${s.direction.kind} station`);
  }
  for (const id of listed) {
    assert.ok(stations.some((s) => s.id === id && s.direction.chargedHeading === null), `report lists ${id} as unresolved but it has a heading`);
  }
});

test('toll stations: spot checks against known stations', () => {
  const byId = (id, day = data.source.date) => stations.find((s) => s.id === id && validOn(s, day));
  // Sandviken (Bomringen Bergen): one-way, charged inbound to Bergen (south-east). Prices change yearly, so not asserted.
  const sandviken = byId(82443541);
  if (sandviken) {
    assert.equal(sandviken.direction.kind, 'with');
    assert.ok(sandviken.direction.chargedHeading > 90 && sandviken.direction.chargedHeading < 180);
  }
  // Kroppan bru: NVDB's Innkrevningsretning contradicts its lanes; the names settle it.
  const north = byId(264832270);
  const south = byId(264832271);
  if (north) assert.ok(north.direction.chargedHeading < 45 || north.direction.chargedHeading > 315, 'Kroppan bru (Nordgående)');
  if (south) assert.ok(Math.abs(south.direction.chargedHeading - 180) < 45, 'Kroppan bru (Sørgående)');
});
