// One toll clock across both legs (Tursum T4, D-146): on a return trip the way out's and the way back's
// passings are priced together, so an hour-rule window opened on the way out also covers the way back.
// Replays the audit probe's Drammen–Oslo S return (docs/TURSUM_PLAN.md → Inputs): reference diesel,
// AutoPASS tag, departure 2026-12-08 11:00 Oslo. Out: E18 hovedløp 11:30:20 (bygrensen) and E18 Maritim
// 11:34:01 (Osloringen indre ring); back on arrival: E18 Bygdøylokket 11:50:44 (the same ring).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip, reprice } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { pricePair } from '../src/model/route/index.js';
import { compute } from '../src/model/cost.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import {
  priceOptsFor, fillValues, cardModel, pairFor, pairedAlt, items, mapView, legKmOf, ROUTE_KEYS,
} from '../src/ui/routeview.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const DEP = '2026-12-08T11:00';
const SEL = { out: 0, back: 0 };
const RING = 'table:oslo:osloringen-indre-ring';

/** A fake Valhalla client: the way out's recorded trips, then the way back's. */
function fakeValhalla(outId, backId) {
  const fx = { out: loadTraced(outId), back: loadTraced(backId) };
  let n = 0;
  return {
    async routes() { const d = n++ ? 'back' : 'out'; return { key: d, trips: fx[d].map((f) => f.trip) }; },
    async trace(trip) { return [...fx.out, ...fx.back].find((f) => f.trip === trip).traceLegs; },
  };
}
const optsFor = (o = {}) => priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: true, agreement: 'none', ...o }, null);
const planFor = (outId, backId, priceOpts) => planTrip({
  from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: true,
  valhalla: fakeValhalla(outId, backId), data: DATA, priceOpts,
});
const OSLO = await planFor('oslo-inbound', 'oslo-outbound', optsFor());
const TRD_OSL = await planFor('trondheim-oslo', 'oslo-trondheim', optsFor({ tag: false }));
const values = () => ({
  ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR), roundTrip: true,
});
const ringPassing = (priced) => priced.tollsResult.passings.find((p) => p.hourRuleGroup === RING);
const separate = (plan, i = 0, j = 0) => Math.round((plan.out[i].priced.tolls + plan.back[j].priced.tolls) * 100) / 100;

test('immediate return: the way out\'s ring window covers the way back (67.20 kr, not 100.80)', () => {
  assert.equal(separate(OSLO), 100.80, 'each leg on its own clock (the audit\'s app figure)');
  const f = fillValues(OSLO, SEL, true);
  assert.equal(f.tolls, 67.20);
  const pair = pairFor(OSLO, 0, 0);
  const back = ringPassing(pair.back);
  assert.equal(back.name, 'E18 Bygdøylokket');
  assert.equal(back.leg, 'back');
  assert.equal(back.charged, false);
  assert.equal(back.reason, 'hour-rule');
  assert.equal(ringPassing(pair.out).charged, true, 'the way out pays the ring (charge: first)');
  assert.equal(pair.out.tolls, OSLO.out[0].priced.tolls, 'the way out keeps its own amount');
  assert.equal(pair.back.tolls, 0);
  // A one-way trip, or the legs alone, are unchanged.
  assert.equal(fillValues(OSLO, SEL, false).tolls, OSLO.out[0].priced.tolls);
  assert.equal(OSLO.back[0].priced.tolls, 33.60);
});

test('a return outside the hour pays the ring again (14:00: 100.80 kr)', () => {
  const plan = reprice(OSLO, DATA, optsFor({ ret: '2026-12-08T14:00' }));
  assert.equal(fillValues(plan, SEL, true).tolls, 100.80);
  assert.equal(ringPassing(pairFor(plan, 0, 0).back).charged, true);
});

test('the edges of the hour: 59:59 after the first ring passing is free, 60:00 is charged', () => {
  const opened = ringPassing(OSLO.out[0].priced).time.getTime(); // E18 Maritim, 11:34:01
  const base = optsFor();
  const firstBack = ringPassing(OSLO.back[0].priced);
  const offset = firstBack.time.getTime() - base.departure.getTime() - OSLO.out[0].route.durationS * 1000; // after leaving
  const at = (ms) => {
    const returnDeparture = new Date(opened + ms - offset);
    const plan = reprice(OSLO, DATA, { ...base, returnDeparture, returnOnArrival: false });
    assert.equal(ringPassing(plan.back[0].priced).time.getTime(), opened + ms, 'the back passing lands where intended');
    return fillValues(plan, SEL, true).tolls;
  };
  assert.equal(at(59 * 60e3 + 59e3), 67.20);
  assert.equal(at(60 * 60e3 - 1), 67.20);
  assert.equal(at(60 * 60e3), 100.80, 'the window lasts 60 minutes: at 60:00 a new one opens');
  assert.equal(at(61 * 60e3), 100.80);
});

test('route cards and the receipt agree: each card is paired with the selected other leg', () => {
  const v = values();
  for (const sel of [{ out: 0, back: 0 }, { out: 1, back: 2 }, { out: 2, back: 1 }]) {
    const f = fillValues(TRD_OSL, sel, true);
    const app = { ...v, ...Object.fromEntries(ROUTE_KEYS.map((k) => [k, f[k]])), legKm: legKmOf(f.legs) };
    const big = compute(app).marginal;
    const pair = pairFor(TRD_OSL, sel.out, sel.back);
    const out = cardModel(TRD_OSL.out[sel.out], { otherAlt: TRD_OSL.back[sel.back], pair, values: v, roundTrip: true, selected: true });
    const back = cardModel(TRD_OSL.back[sel.back], { otherAlt: TRD_OSL.out[sel.out], pair, values: v, roundTrip: true, selected: true });
    assert.equal(out.total, big);
    assert.equal(back.total, big);
    assert.equal(Math.round((out.tolls + back.tolls) * 100) / 100, f.tolls);
    // The selected card's list says which passing the other leg's window made free.
    const list = [...items(pairedAlt(TRD_OSL.out[sel.out], pair)), ...items(pairedAlt(TRD_OSL.back[sel.back], pair))].filter((x) => x.kind === 'toll');
    assert.equal(Math.round(list.filter((x) => x.counted).reduce((s, x) => s + x.price, 0) * 100) / 100, f.tolls);
  }
  // Trondheim–Oslo–Trondheim, immediate return: the way back's E6 Lodalen falls in the window the way
  // out opened at E6 Alnabru (both Osloringen indre ring), so the trip saves one ring price.
  const pair = pairFor(TRD_OSL, 1, 2);
  assert.ok(pair.back.tolls < TRD_OSL.back[2].priced.tolls);
  const lodalen = pair.back.tollsResult.passings.find((p) => p.name === 'E6 Lodalen');
  assert.equal(lodalen.reason, 'hour-rule');
  // The map shows the receipt's prices (a muted 0 kr marker), the legs alone do not.
  const marker = (view) => view.markers.find((m) => m.title.startsWith('E6 Lodalen'));
  assert.equal(marker(mapView(TRD_OSL, 'back', { out: 1, back: 2 }, { roundTrip: true })).muted, true);
  assert.equal(marker(mapView(TRD_OSL, 'back', { out: 1, back: 2 })).muted, false);
});

test('"on arrival": a card\'s way back follows that card\'s way out, so choosing it keeps its total', () => {
  // The plan was priced with the way back leaving when route 1 arrives; route 2's card moves the way
  // back to route 2's arrival. After choosing route 2 the app reprices with that arrival (D-056).
  const chosen = reprice(TRD_OSL, DATA, priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none' }, TRD_OSL.out[1]));
  for (let j = 0; j < TRD_OSL.back.length; j++) {
    const before = pairFor(TRD_OSL, 1, j);
    const after = pairFor(chosen, 1, j);
    assert.equal(before.out.tolls, after.out.tolls);
    assert.equal(before.back.tolls, after.back.tolls);
    assert.deepEqual(before.back.tollsResult.passings.map((p) => p.time.getTime()), after.back.tollsResult.passings.map((p) => p.time.getTime()));
  }
});

test('pricePair: legs without passings, and no way back → no pairs', async () => {
  const none = { tolls: 0, tollPassings: [], tollsResult: { total: 0, passings: [] } };
  const pr = pricePair(OSLO.out[0].priced, none, DATA.tables, { fuel: 'diesel', tag: true });
  assert.equal(pr.out.tolls, OSLO.out[0].priced.tolls);
  assert.equal(pr.back.tolls, 0);
  const oneWay = await planTrip({
    from: { lon: 0, lat: 0 }, to: { lon: 1, lat: 1 }, withReturn: false,
    valhalla: fakeValhalla('oslo-inbound', 'oslo-outbound'), data: DATA, priceOpts: optsFor(),
  });
  assert.equal(oneWay.pairs, null);
  // An old snapshot without pairs still fills, each leg on its own.
  assert.equal(fillValues({ ...OSLO, pairs: undefined }, SEL, true).tolls, 100.80);
});
