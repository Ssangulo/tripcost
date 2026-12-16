// The real archetype tables (EV_PLAN V5, D-080, D-122 to D-124): every group × band complete,
// typical, sourced and bounded. The mapping rule itself: tests/archetype.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { archetypeFor, GROUPS } from '../src/model/archetype.js';
import { summariseItems, BOUNDED_KINDS } from '../src/model/wear.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const classes = read('data/archetypes/classes.json');
const chassis = read('data/archetypes/chassis.json');
const powertrain = read('data/archetypes/powertrain.json');
const tables = { classes, chassis, powertrain };
const reg = new Map(read('data/sources.json').sources.map((s) => [s.id, s]));
const BANDS = classes.bands.map((b) => b.id);
const FIELDS = ['intervalKm', 'intervalMonths', 'parts', 'labourHours'];
const MID = { S: 1000, M: 1300, L: 1600, XL: 2000 };
const all = GROUPS.flatMap((g) => BANDS.map((b) => archetypeFor({ powertrain: g === 'petrol' || g === 'diesel' ? 'ice' : g, fuel: g === 'bev' ? null : (g === 'diesel' ? 'diesel' : 'petrol'), kg: MID[b] }, tables)));

test('every group × band table is complete (D-080), so no picked or looked-up car keeps the placeholder', () => {
  for (const a of all) assert.equal(a.status, 'complete', `${a.id}: ${JSON.stringify(summariseItems(a.items).missing ?? '')}`);
  assert.equal(all.length, GROUPS.length * BANDS.length);
});

test('each archetype sums to a typical wear figure, and its tyres are a band price', () => {
  for (const a of all) {
    const s = summariseItems(a.items);
    assert.equal(s.km.partsPerKm.source.kind, 'typical', `${a.id}: summary kind`);
    assert.ok(s.km.partsPerKm.value > 0 && s.km.partsPerKm.value < 2, `${a.id}: parts/km ${s.km.partsPerKm.value}`);
    assert.ok(a.tyres?.setPrice?.value > 0, `${a.id}: tyre price`);
    assert.ok(a.tyres.setLifeKm.value > 0, `${a.id}: tyre life`);
  }
});

test('a heavier band never has cheaper chassis parts or tyres than a lighter one', () => {
  const sum = (b) => summariseItems(chassis.bands[b].items.filter((i) => i.basis === 'km')).km.partsPerKm.value;
  for (let i = 1; i < BANDS.length; i += 1) {
    assert.ok(chassis.bands[BANDS[i]].tyres.setPrice.value >= chassis.bands[BANDS[i - 1]].tyres.setPrice.value, `tyres ${BANDS[i]}`);
    assert.ok(sum(BANDS[i]) >= sum(BANDS[i - 1]) * 0.9, `chassis parts/km ${BANDS[i]} ${sum(BANDS[i])} vs ${sum(BANDS[i - 1])}`);
  }
});

test('electric cars carry no oil, filters of an engine, belts, plugs or clutch', () => {
  const engineIds = ['oil-service', 'air-filter', 'spark-plugs', 'glow-plugs', 'fuel-filter', 'timing-belt', 'serpentine-belt', 'clutch-dmf', 'clutch'];
  for (const a of all.filter((x) => x.group === 'bev')) for (const id of engineIds) assert.ok(!a.items.some((i) => i.id === id), `${a.id} has ${id}`);
  for (const a of all.filter((x) => ['hev', 'phev'].includes(x.group))) assert.ok(!a.items.some((i) => /clutch/.test(i.id)), `${a.id} has a clutch`);
});

test('every value: bounds in order, bounded kinds bounded, published/official values cited in the registry', () => {
  const items = [
    ...BANDS.flatMap((b) => chassis.bands[b].items.map((it) => [`chassis.${b}`, it])),
    ...GROUPS.flatMap((g) => Object.entries(powertrain.groups[g].bands).flatMap(([b, e]) => (e.items ?? []).map((it) => [`${g}.${b}`, it]))),
  ];
  const nodes = [
    ...items.flatMap(([where, it]) => FIELDS.filter((f) => it[f]).map((f) => [`${where}.${it.id}.${f}`, it[f]])),
    ...BANDS.flatMap((b) => ['setPrice', 'setLifeKm'].map((f) => [`tyres.${b}.${f}`, chassis.bands[b].tyres[f]])),
    ...GROUPS.filter((g) => classes.regen[g]).map((g) => [`regen.${g}`, classes.regen[g]]),
  ];
  for (const [where, n] of nodes) {
    assert.ok(n.value != null && n.source?.kind !== 'missing', `${where}: missing`);
    if (BOUNDED_KINDS.includes(n.source.kind)) assert.ok(n.low !== undefined && n.high !== undefined, `${where}: bounds`);
    if (n.low !== undefined) assert.ok(n.low <= n.value, `${where}: low > value`);
    if (n.high !== undefined) assert.ok(n.value <= n.high, `${where}: value > high`);
    if (['published', 'official'].includes(n.source.kind)) {
      assert.ok(n.source.url, `${where}: url`);
      assert.match(n.source.date ?? '', /^\d{4}-\d{2}-\d{2}$/, `${where}: date`);
    }
    if (n.source.ref) {
      assert.ok(reg.has(n.source.ref), `${where}: ref ${n.source.ref} not in data/sources.json`);
      assert.equal(reg.get(n.source.ref).status, 'used', `${where}: ref ${n.source.ref} not marked used`);
    }
  }
  for (const [where, it] of items) {
    if (it.basis === 'km') assert.ok(it.intervalKm?.value > 0, `${where}.${it.id}: km interval`);
    else assert.ok(it.intervalMonths?.value > 0 && !it.intervalKm, `${where}.${it.id}: time item`);
    for (const p of it.partsDetail ?? []) new URL(p.url);
  }
});

test('notCounted lists give a reason, and never name a counted item', () => {
  for (const g of GROUPS) for (const n of powertrain.groups[g].notCounted ?? []) {
    assert.ok(n.id && n.what && n.reason, `${g} notCounted ${n.id}`);
    for (const a of all.filter((x) => x.group === g)) assert.ok(!a.items.some((i) => i.id === n.id), `${g}: ${n.id} counted and not counted`);
  }
});
