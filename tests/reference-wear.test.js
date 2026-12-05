// The reference car's component table (CAR_PLAN W4, D-086, D-087): complete, sourced, consistent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summariseItems, itemComplete, BOUNDED_KINDS } from '../src/model/wear.js';
import { wearNodes, serviceNodes, serviceInputs, defaultsFrom } from '../src/model/defaults.js';
import { ownershipPerYear } from '../src/model/cost.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const car = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const reg = new Map(read('data/sources.json').sources.map((s) => [s.id, s]));
const items = car.wear.items;
const FIELDS = ['intervalKm', 'intervalMonths', 'parts', 'labourHours'];
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('the reference table is complete, so it replaces the interim placeholder (D-080)', () => {
  assert.equal(summariseItems(items).status, 'complete');
  for (const it of items) assert.ok(itemComplete(it), `${it.id} incomplete`);
  assert.equal(wearNodes(car).status, 'complete');
  assert.equal(wearNodes(car).partsPerKm.source.kind, 'estimate');
});

test('item ids are unique and the not-counted list gives a reason for each', () => {
  const ids = items.map((it) => it.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const n of car.wear.notCounted) {
    assert.ok(n.id && n.what && n.reason, `notCounted ${n.id}: id, what and reason needed`);
    assert.ok(!ids.includes(n.id), `${n.id} is both counted and not counted`);
  }
});

test('every published/official value has a url, a date and a registry ref that is used', () => {
  for (const it of items) for (const f of FIELDS) {
    const n = it[f];
    if (!n || !['published', 'official'].includes(n.source.kind)) continue;
    const where = `${it.id}.${f}`;
    assert.ok(n.source.url, `${where}: url`);
    new URL(n.source.url);
    assert.match(n.source.date ?? '', /^\d{4}-\d{2}-\d{2}$/, `${where}: date`);
    assert.ok(reg.has(n.source.ref), `${where}: ref ${n.source.ref} not in data/sources.json`);
    assert.equal(reg.get(n.source.ref).status, 'used', `${where}: ref ${n.source.ref} is not marked used`);
  }
});

test('bounds run low ≤ value ≤ high, and bounded kinds carry both', () => {
  for (const it of items) for (const f of FIELDS) {
    const n = it[f];
    if (!n || n.value == null) continue;
    const where = `${it.id}.${f}`;
    if (BOUNDED_KINDS.includes(n.source.kind)) assert.ok(n.low !== undefined && n.high !== undefined, `${where}: bounds`);
    if (n.low !== undefined) assert.ok(n.low <= n.value, `${where}: low > value`);
    if (n.high !== undefined) assert.ok(n.value <= n.high, `${where}: value > high`);
  }
});

test('km items have a km interval; time items only months (D-075)', () => {
  for (const it of items) {
    if (it.basis === 'km') assert.ok(it.intervalKm?.value > 0, `${it.id}: km interval`);
    else { assert.equal(it.basis, 'time'); assert.equal(it.intervalKm, undefined, `${it.id}: time item with km`); }
  }
});

test('the summed wear inputs equal a hand sum over the km items', () => {
  const km = items.filter((it) => it.basis === 'km');
  const parts = km.reduce((s, it) => s + it.parts.value / it.intervalKm.value, 0);
  const hours = km.reduce((s, it) => s + (it.labourHours.value / it.intervalKm.value) * 1000, 0);
  const w = wearNodes(car);
  close(w.partsPerKm.value, parts);
  close(w.labourHoursPer1000Km.value, hours);
  // sanity: in the range the study found (0.25 NOK/km parts, 0.24 h/1000 km on 2026-12-05)
  assert.ok(parts > 0.1 && parts < 1, `parts ${parts}`);
  assert.ok(hours > 0.1 && hours < 1, `hours ${hours}`);
});

test('time items reach ownership at the current rate; DIY zeroes their labour (D-088)', () => {
  const t = serviceNodes(car);
  const time = items.filter((it) => it.basis === 'time');
  close(t.partsPerYear.value, time.reduce((s, it) => s + it.parts.value * 12 / it.intervalMonths.value, 0));
  const v = { ...defaultsFrom(car, country), ...serviceInputs(car) };
  const base = v.insurancePerYear + v.depreciationPerYear + v.otherPerYear;
  close(ownershipPerYear(v), base + t.partsPerYear.value + t.hoursPerYear.value * v.workshopRate);
  close(ownershipPerYear({ ...v, diy: true }), base + t.partsPerYear.value + t.hoursPerYear.value * v.diyRate);
});

test('a partial table adds no time-only service', () => {
  const partial = { ...car, wear: { ...car.wear, items: [...items, { id: 'x', basis: 'km', parts: { value: null, source: { kind: 'missing', text: '' } } }] } };
  assert.equal(serviceNodes(partial), null);
  assert.deepEqual(serviceInputs(partial), { servicePartsPerYear: 0, serviceHoursPerYear: 0 });
});
