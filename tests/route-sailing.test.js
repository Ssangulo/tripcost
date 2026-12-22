// Sailing is not driving (Tursum T3, D-145): the per-km costs (energy, tyres, wear, ownership) use the
// km driven = route length − each sailing segment once; the full line stays for the map, matching and
// time. Replays the recorded reference routes offline and checks the audit's "road only" figures
// (docs/TURSUM_PLAN.md → Inputs: reference diesel, no tag, departure 2026-12-08 11:00 Oslo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { compute } from '../src/model/cost.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import { sailedM } from '../src/model/route/normalize.js';
import { priceOptsFor, fillValues, cardModel, legKmOf, sailedPerWay, ROUTE_KEYS, pickAlt } from '../src/ui/routeview.js';
import { loadTraced } from './helpers/trace-fixture.js';
import { FROZEN_COUNTRY } from './helpers/frozen-prices.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = FROZEN_COUNTRY; // pinned kroner: October 2026 prices
const DEP = '2026-12-08T11:00';
const SEL = { out: 0, back: 0 };

/** A fake Valhalla client serving the first recorded trip of each fixture, way out then way back. */
function fakeValhalla(ids) {
  const fx = ids.map((id) => loadTraced(id)[0]);
  let i = 0;
  return {
    async routes() { const f = fx[i++]; return { key: `k${i}`, trips: [f.trip] }; },
    async trace(trip) { return fx.find((f) => f.trip === trip).traceLegs; },
  };
}
const plan = (outId, backId = null) => planTrip({
  from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: !!backId,
  valhalla: fakeValhalla([outId, ...(backId ? [backId] : [])]), data: DATA,
  priceOpts: priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none' }, null),
});
/** The page's inputs for the reference car on the trip's date (as the audit probe built them). */
const values = () => ({
  ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR),
});
const fill = (p, rt = false) => fillValues(p, SEL, rt);
const pick = (f) => Object.fromEntries(ROUTE_KEYS.map((k) => [k, f[k]]));

test('sailedM: each sailing segment once, overlapping or touching spans too; no ferries = 0', () => {
  const route = { cumM: [0, 100, 300, 600, 1000, 1500], ferries: [{ fromIdx: 1, toIdx: 3 }, { fromIdx: 2, toIdx: 4 }, { fromIdx: 4, toIdx: 5 }] };
  assert.equal(sailedM(route), 1400); // segments 1..4: 200 + 300 + 400 + 500
  assert.equal(sailedM({ cumM: [0, 5], ferries: [] }), 0);
  assert.equal(sailedM({ cumM: [0, 5] }), 0);
});

// Audit table (TURSUM_PLAN Inputs): route km, sea km, road km, "road only" kr.
const AUDIT = [
  { id: 'bodo-moskenes', sea: 94.34, road: 7.1, roadOnly: 642.89, routeKm: 101.5 },
  { id: 'stavanger-bergen', sea: 30.56, road: 178.7, roadOnly: 913.01, routeKm: 209.3 },
  { id: 'moss-horten', sea: 10.36, road: 2.6, roadOnly: 310.18, routeKm: 13.0 },
  { id: 'trondheim-oslo', sea: 0, road: 493.7, roadOnly: 1501.20, routeKm: 493.7 },
];

for (const a of AUDIT) {
  test(`${a.id}: the fill uses the ${a.road} km driven and the total is the audit's road-only ${a.roadOnly} kr`, async () => {
    const p = await plan(a.id);
    const pr = p.out[0].priced;
    assert.equal(Math.round(pr.distanceKm * 10) / 10, a.routeKm, 'route km unchanged (map, matching, time)');
    assert.ok(Math.abs(pr.sailedKm - a.sea) < 0.005, `sea km ${pr.sailedKm}`);
    assert.ok(Math.abs(pr.drivenKm + pr.sailedKm - pr.distanceKm) < 1e-9);
    const f = fill(p);
    assert.equal(f.distanceKm, a.road);
    assert.deepEqual(f.legs, { outKm: a.road, backKm: null });
    assert.equal(f.sailed.outKm, Math.round(a.sea * 10) / 10);
    const r = compute({ ...values(), ...pick(f) });
    assert.equal(Number(r.marginal.toFixed(2)), a.roadOnly);
    // The route card says the same as the big total, and shows both distances.
    const card = cardModel(p.out[0], { values: values(), roundTrip: false });
    assert.equal(card.total, r.marginal);
    assert.equal(card.km, pr.drivenKm);
    assert.equal(card.sailedKm, pr.sailedKm);
  });
}

test('the stored alternative is still found by its route km (D-059 links unchanged)', async () => {
  const p = await plan('stavanger-bergen');
  const km = p.out[0].priced.distanceKm;
  assert.deepEqual(pickAlt(p.out, { idx: 0, km: Math.round(km * 10) / 10 }), { idx: 0, matched: true });
});

test('a return trip: each leg driven km, rounded after the subtraction; sailing per way for display', async () => {
  // Synthetic pair (two fixtures as out and back) so both legs carry a ferry of a different length.
  const p = await plan('stavanger-bergen', 'bodo-moskenes');
  const f = fill(p, true);
  assert.deepEqual(f.legs, { outKm: 178.7, backKm: 7.1 });
  assert.equal(f.distanceKm, (178.7 + 7.1) / 2);
  assert.deepEqual(f.sailed, { outKm: 30.6, backKm: 94.3 });
  assert.equal(sailedPerWay(f), (30.6 + 94.3) / 2);
  assert.equal(compute({ ...values(), ...pick(f), roundTrip: true }).km, 178.7 + 7.1);
  assert.equal(sailedPerWay(fill(await plan('stavanger-bergen'))), 30.6);
  assert.equal(sailedPerWay(null), 0);
});

test('EV legs use driven km: each leg spends its own battery on the road only (D-131)', async () => {
  const p = await plan('stavanger-bergen', 'bodo-moskenes');
  const f = fill(p, true);
  assert.deepEqual(legKmOf(f.legs), [178.7, 7.1]);
  // 150 km per battery: 60 kWh × (0.9 − 0.15) ÷ 30 kWh/100 km; destination charging refills it.
  const bev = { powertrain: 'bev', kwh100: 30, batteryKwh: 60, chargeStart: 0.9, chargeReserve: 0.15, elHome: 1.5, elFast: 7, destCharge: true };
  const app = { ...values(), ...bev, ...pick(f), roundTrip: true, legKm: legKmOf(f.legs) };
  const r = compute(app);
  assert.ok(Math.abs(r.energy.homeKwh - (150 + 7.1) * 0.3) < 1e-9, `home ${r.energy.homeKwh}`);
  assert.ok(Math.abs(r.energy.fastKwh - 28.7 * 0.3) < 1e-9, `fast ${r.energy.fastKwh}`);
  const card = cardModel(p.out[0], { otherAlt: p.back[0], values: { ...values(), ...bev }, roundTrip: true, selected: true });
  assert.equal(card.total, r.marginal, 'the card charges the same legs');
});
