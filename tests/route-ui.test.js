// Route planner view model (R3, src/ui/routeview.js): URL state, Oslo clock time, pricing options,
// fill values, items and tags, card totals, via names, map view, error keys, and the i18n keys the
// route UI builds from variables. Offline: plans come from the recorded reference routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip, reprice } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { compute } from '../src/model/cost.js';
import { defaultNodes, PARAMS } from '../src/model/defaults.js';
import { loadTraced } from './helpers/trace-fixture.js';
import {
  ROUTE_KEYS, AGREEMENTS, TAGS, ERROR_CODES, PLACE_KINDS, osloWallToDate, dateToOsloWall, defaultDeparture,
  encodePlace, decodePlace, encodeAlt, decodeAlt, pickAlt, readRouteQuery, writeRouteQuery, discountChain,
  priceOptsFor, fillValues, items, sumTags, cardModel, viaNames, mapView, errorKey, ferryName, placeFromResult,
  placeKind, pairFor, pairedAlt, selectedLegs,
} from '../src/ui/routeview.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const lang = (l) => readJson(`src/i18n/${l}.json`);

/** A fake Valhalla client (same API as src/route/valhalla.js) serving reference fixtures by id. */
function fakeValhalla(outId, backId) {
  const fx = { out: loadTraced(outId), back: backId ? loadTraced(backId) : [] };
  const all = [...fx.out, ...fx.back];
  const calls = [];
  return {
    calls,
    async routes(from) {
      const dir = from.end === 'to' ? 'back' : 'out';
      calls.push(`routes:${dir}`);
      return { key: dir === 'out' ? outId : backId, trips: fx[dir].map((t) => t.trip) };
    },
    async trace(trip) {
      calls.push('trace');
      return all.find((t) => t.trip === trip).traceLegs;
    },
  };
}
const A = { lon: 10.3951, lat: 63.4305, label: 'A', end: 'from' };
const B = { lon: 10.7522, lat: 59.9139, label: 'B', end: 'to' };
const opts = (o = {}) => priceOptsFor({ car: CAR, dep: '2026-12-08T11:00', ret: 'arrive', tag: false, agreement: 'none', ...o }, null);

async function makePlan(outId, backId, priceOpts = opts(), data = DATA) {
  return planTrip({ from: A, to: B, withReturn: !!backId, valhalla: fakeValhalla(outId, backId), data, priceOpts });
}
const TRD_OSL = await makePlan('trondheim-oslo', 'oslo-trondheim');
const STV_BGO = await makePlan('stavanger-bergen');

const appValues = () => {
  const nodes = defaultNodes(CAR, COUNTRY, 'summer');
  return Object.fromEntries(PARAMS.map((p) => [p.key, nodes[p.key].value]));
};

/* ---------------- URL state (D-059) ---------------- */

test('places round-trip through the URL, labels with commas and Norwegian letters included', () => {
  for (const label of ['Kongens gate 1, Trondheim', 'Ålesund', 'Bø i Telemark', 'Vik, Sogn, 6893']) {
    const p = { lat: 62.47225123, lon: 6.15492, label };
    const q = new URLSearchParams();
    writeRouteQuery(q, { from: p, to: { lat: 59.9139, lon: 10.7522, label: 'Oslo' }, dep: '2026-12-08T07:30', ret: 'arrive', alt: { idx: 1, km: 487.49 }, balt: null, tag: true, fdisc: 'private50' });
    const back = readRouteQuery(new URLSearchParams(q.toString()));
    assert.deepEqual(back.from, { lat: 62.472, lon: 6.155, label }, 'links round places to about 100 m (T6)');
    assert.equal(back.to.label, 'Oslo');
    assert.equal(back.dep, '2026-12-08T07:30');
    assert.equal(back.ret, 'arrive');
    assert.deepEqual(back.alt, { idx: 1, km: 487.5 });
    assert.equal(back.balt, null);
    assert.equal(back.tag, true);
    assert.equal(back.fdisc, 'private50');
  }
  assert.equal(encodePlace({ lat: 63.430512, lon: 10.39509, label: 'Trondheim' }), '63.431,10.395,Trondheim');
  assert.deepEqual(decodePlace('63.43051,10.39509,Trondheim'), { lat: 63.43051, lon: 10.39509, label: 'Trondheim' }, 'an old 5-decimal link opens as it was');
  assert.deepEqual(decodePlace('63.4,10.4'), { lat: 63.4, lon: 10.4, label: '63.4, 10.4' });
  assert.equal(decodePlace('91,10,North pole-ish'), null);
  assert.equal(decodePlace('abc'), null);
  assert.equal(encodeAlt({ idx: 2, km: 533.541 }), '2:533.5');
  assert.deepEqual(decodeAlt('2:533.5'), { idx: 2, km: 533.5 });
  assert.equal(decodeAlt('x:1'), null);
});

test('readRouteQuery: no route without both places; bad values fall back; own is kept', () => {
  assert.equal(readRouteQuery(new URLSearchParams('from=63.4,10.4,A')), null);
  const r = readRouteQuery(new URLSearchParams('from=63.4,10.4,A&to=59.9,10.7,B&dep=tomorrow&ret=2026-12-11T15:30&tag=maybe&fdisc=gold&own=tolls,foo,distanceKm'));
  assert.equal(r.dep, null);
  assert.equal(r.ret, '2026-12-11T15:30');
  assert.equal(r.tag, null);
  assert.equal(r.fdisc, null);
  assert.deepEqual(r.own, ['tolls', 'distanceKm']);
});

test('writeRouteQuery: leaves other keys and own alone; null removes every route key', () => {
  const q = new URLSearchParams('lang=nb&tolls=300&own=tolls');
  writeRouteQuery(q, { from: { lat: 1, lon: 2, label: 'a' }, to: { lat: 3, lon: 4, label: 'b' }, dep: '2026-12-08T07:30', ret: null, alt: null, balt: null, tag: false, fdisc: 'private50' });
  assert.equal(q.get('lang'), 'nb');
  assert.equal(q.get('own'), 'tolls');
  assert.equal(q.get('tag'), '0');
  assert.equal(q.has('fdisc'), false, 'an agreement means nothing without the tag');
  assert.equal(q.has('ret'), false);
  writeRouteQuery(q, null);
  for (const k of ['from', 'to', 'dep', 'ret', 'alt', 'balt', 'tag', 'fdisc', 'own']) assert.equal(q.has(k), false, k);
  assert.equal(q.get('tolls'), '300');
});

test('pickAlt: same index within max(0.5 km, 1 %), else the closest within, else route 1 unmatched', () => {
  const alts = [494.3, 487.5, 533.5];
  assert.deepEqual(pickAlt(alts, { idx: 1, km: 487.5 }), { idx: 1, matched: true });
  assert.deepEqual(pickAlt(alts, { idx: 1, km: 491.9 }), { idx: 1, matched: true }, '4.4 km off is within 1 % of 491.9');
  assert.deepEqual(pickAlt(alts, { idx: 0, km: 533.0 }), { idx: 2, matched: true }, 'reordered: found by km');
  assert.deepEqual(pickAlt(alts, { idx: 2, km: 600 }), { idx: 0, matched: false });
  assert.deepEqual(pickAlt([10.2], { idx: 0, km: 10.8 }), { idx: 0, matched: false }, 'short routes: 0.5 km floor');
  assert.deepEqual(pickAlt([10.2], { idx: 0, km: 10.6 }), { idx: 0, matched: true });
  assert.deepEqual(pickAlt(alts, { idx: 7, km: 494.3 }), { idx: 0, matched: true }, 'index gone, km still there');
  assert.deepEqual(pickAlt(alts, null), { idx: 0, matched: true });
  assert.deepEqual(pickAlt(TRD_OSL.out, { idx: 2, km: 533.5 }), { idx: 2, matched: true }, 'works on plan alternatives');
});

/* ---------------- Oslo clock time (D-058) ---------------- */

const Z = (s) => new Date(s).getTime();

function checkOsloTime() {
  // Normal winter and summer times.
  assert.equal(osloWallToDate('2026-12-08T07:30').getTime(), Z('2026-12-08T06:30Z'));
  assert.equal(osloWallToDate('2026-07-01T07:30').getTime(), Z('2026-07-01T05:30Z'));
  // Spring forward, 2026-03-29: 02:00 -> 03:00.
  assert.equal(osloWallToDate('2026-03-29T01:30').getTime(), Z('2026-03-29T00:30Z'));
  assert.equal(osloWallToDate('2026-03-29T03:00').getTime(), Z('2026-03-29T01:00Z'));
  assert.equal(osloWallToDate('2026-03-29T02:30').getTime(), Z('2026-03-29T01:30Z'), 'a missing time moves an hour on');
  assert.equal(dateToOsloWall(new Date('2026-03-29T00:59Z')), '2026-03-29T01:59');
  assert.equal(dateToOsloWall(new Date('2026-03-29T01:00Z')), '2026-03-29T03:00');
  // Fall back, 2026-10-25: 03:00 -> 02:00; 02:30 happens twice, the first one is used.
  assert.equal(osloWallToDate('2026-10-25T02:30').getTime(), Z('2026-10-25T00:30Z'));
  assert.equal(osloWallToDate('2026-10-25T03:00').getTime(), Z('2026-10-25T02:00Z'));
  assert.equal(dateToOsloWall(new Date('2026-10-25T00:30Z')), '2026-10-25T02:30');
  assert.equal(dateToOsloWall(new Date('2026-10-25T01:30Z')), '2026-10-25T02:30');
  // Every quarter hour of both switch days round-trips (except the missing hour).
  for (const day of ['2026-03-28T22:00Z', '2026-10-24T22:00Z']) {
    for (let k = 0; k < 4 * 26; k++) {
      const ms = Z(day) + k * 900e3;
      const wall = dateToOsloWall(new Date(ms));
      const back = osloWallToDate(wall).getTime();
      assert.ok(back === ms || (wall.startsWith('2026-10-25T02') && back === ms - 3600e3), `${wall}`);
    }
  }
  assert.equal(osloWallToDate('2026-13-01T00:00'), null);
  assert.equal(osloWallToDate('nope'), null);
}

test('Oslo wall time across both DST switches, whatever the host zone', () => {
  const saved = process.env.TZ;
  try {
    for (const tz of [saved, 'UTC', 'America/New_York', 'Asia/Kolkata', 'Europe/Oslo', 'Pacific/Auckland']) {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
      checkOsloTime();
    }
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});

test('defaultDeparture: rounded up to the next quarter hour, Oslo time', () => {
  assert.equal(defaultDeparture(new Date('2026-12-08T06:30:00Z')), '2026-12-08T07:30', 'on the quarter: kept');
  assert.equal(defaultDeparture(new Date('2026-12-08T06:30:01Z')), '2026-12-08T07:45');
  assert.equal(defaultDeparture(new Date('2026-12-08T22:50:00Z')), '2026-12-09T00:00', '23:50 -> next day 00:00');
  assert.equal(defaultDeparture(new Date('2026-12-31T22:59:00Z')), '2027-01-01T00:00');
  assert.equal(defaultDeparture(new Date('2026-03-29T00:55:00Z')), '2026-03-29T03:00', 'across spring forward');
});

/* ---------------- pricing options (D-051, D-056, D-057) ---------------- */

test('discountChain: no tag = full price; tag = agreement, then tag price, then full', () => {
  assert.deepEqual(discountChain({ tag: false, agreement: 'private50' }), ['none']);
  assert.deepEqual(discountChain({ tag: true, agreement: 'none' }), ['tag10', 'none']);
  assert.deepEqual(discountChain({ tag: true, agreement: 'agreement30' }), ['agreement30', 'tag10', 'none']);
  assert.deepEqual(discountChain({ tag: true }), ['tag10', 'none']);
});

test('priceOptsFor: "on arrival" follows the SELECTED way out; a picked time is used as is', () => {
  const base = { car: CAR, dep: '2026-12-08T11:00', tag: true, agreement: 'company40' };
  const dep = Z('2026-12-08T10:00Z');
  const o1 = priceOptsFor({ ...base, ret: 'arrive' }, TRD_OSL.out[1]);
  assert.equal(o1.departure.getTime(), dep);
  assert.equal(o1.returnDeparture.getTime(), dep + TRD_OSL.out[1].route.durationS * 1000);
  const o2 = priceOptsFor({ ...base, ret: 'arrive' }, TRD_OSL.out[2]);
  assert.notEqual(o2.returnDeparture.getTime(), o1.returnDeparture.getTime());
  assert.equal(priceOptsFor({ ...base, ret: 'arrive' }, null).returnDeparture, undefined, 'no way out yet: plan.js assumes');
  const o3 = priceOptsFor({ ...base, ret: '2026-12-11T15:30' }, TRD_OSL.out[1]);
  assert.equal(o3.returnDeparture.getTime(), Z('2026-12-11T14:30Z'));
  assert.equal(o1.fuel, 'diesel');
  assert.equal(o1.tag, true);
  assert.deepEqual(o1.ferryDiscount, ['company40', 'tag10', 'none']);
  assert.equal(o1.lengthM, CAR.lengthM.value);
});

/* ---------------- fill (D-054, D-055) ---------------- */

test('fillValues: return trip = average distance (compute km = out + back exactly), sums of both legs', () => {
  for (const sel of [{ out: 0, back: 0 }, { out: 1, back: 2 }, { out: 2, back: 1 }]) {
    const f = fillValues(TRD_OSL, sel, true);
    const out = TRD_OSL.out[sel.out].priced;
    const back = TRD_OSL.back[sel.back].priced;
    const pair = pairFor(TRD_OSL, sel.out, sel.back);
    assert.equal(compute({ ...appValues(), ...f, roundTrip: true }).km, f.legs.outKm + f.legs.backKm);
    assert.ok(Math.abs(f.legs.outKm - out.distanceKm) <= 0.05);
    assert.ok(Math.abs(f.legs.backKm - back.distanceKm) <= 0.05);
    // Tolls on one clock across both legs (D-146): the pair's, never more than the legs alone.
    assert.equal(f.tolls, Math.round((pair.out.tolls + pair.back.tolls) * 100) / 100);
    assert.ok(f.tolls <= out.tolls + back.tolls);
    assert.equal(f.ferries, Math.round((out.ferries + back.ferries) * 100) / 100);
  }
  const one = fillValues(TRD_OSL, { out: 1, back: 2 }, false);
  assert.equal(one.distanceKm, one.legs.outKm);
  assert.equal(one.legs.backKm, null);
  assert.equal(one.tolls, TRD_OSL.out[1].priced.tolls);
  assert.deepEqual(Object.keys(one).filter((k) => ROUTE_KEYS.includes(k)).sort(), [...ROUTE_KEYS].sort());
  const noBack = fillValues(STV_BGO, { out: 0, back: 0 }, true);
  assert.equal(noBack.legs.backKm, null, 'no way back (yet): the way out alone');
});

/* ---------------- items and tags (D-050, D-053, D-046) ---------------- */

test('items: Stavanger–Bergen tolls and ferries along the route, with estimate tags and hour-rule items', () => {
  const alt = STV_BGO.out[0];
  const dep = opts().departure;
  const list = items(alt, { departure: dep });
  const tolls = list.filter((x) => x.kind === 'toll');
  const ferries = list.filter((x) => x.kind === 'ferry');
  assert.equal(tolls.length, alt.priced.tollsResult.passings.length);
  assert.equal(ferries.length, 2);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].alongM >= list[i - 1].alongM, 'sorted along the route');
  assert.deepEqual(ferries.map((f) => f.name), ['Mortavika–Arsvågen', 'Sandvikvåg–Halhjem'], 'named in the direction sailed');
  for (const f of ferries) {
    assert.ok(f.price > 0 && f.counted && f.time instanceof Date && f.time > dep);
    assert.equal(f.lonlat.length, 2);
  }
  const est = tolls.find((x) => x.name === 'E39 Endalausmarka MS');
  assert.deepEqual(est.tags, ['estimate']);
  const hr = tolls.filter((x) => x.note === 'hour-rule');
  assert.ok(hr.length >= 1);
  for (const x of hr) assert.deepEqual([x.price, x.counted], [0, false]);
  // Counted items add up to the priced sums.
  const sum = (k) => list.filter((x) => x.kind === k && x.counted).reduce((s, x) => s + x.price, 0);
  assert.equal(Math.round(sum('toll') * 100) / 100, alt.priced.tolls);
  assert.equal(Math.round(sum('ferry') * 100) / 100, alt.priced.ferries);
  assert.deepEqual(sumTags(alt), { tolls: [], ferries: [] });
  // Toll markers sit on the station.
  const p = alt.priced.tollsResult.passings[0];
  assert.deepEqual(tolls.find((x) => x.name === p.name).lonlat, [p.record.lon, p.record.lat]);
});

test('items: a ferry after its price list ended is tagged "ended" and still priced (D-042)', async () => {
  const late = reprice(STV_BGO, DATA, opts({ dep: '2027-03-02T11:00' }));
  const ferries = items(late.out[0]).filter((x) => x.kind === 'ferry');
  assert.ok(ferries.every((f) => f.tags.includes('ended') && f.price > 0 && f.counted));
});

test('items: an unknown ferry price is null, never 0, left out of the sum, and tags the card sum', () => {
  const data = { ...DATA, crossings: DATA.crossings.map((c) => (/Arsvågen/.test(c.name ?? '') ? { ...c, free: false, prices: {} } : c)) };
  const alt = reprice(STV_BGO, data, opts()).out[0];
  const ferries = items(alt).filter((x) => x.kind === 'ferry');
  const unknown = ferries.find((f) => f.name.includes('Arsvågen'));
  assert.equal(unknown.price, null);
  assert.equal(unknown.counted, false);
  assert.deepEqual(unknown.tags, ['unknown']);
  assert.equal(alt.priced.ferries, ferries.find((f) => f !== unknown).price, 'the sum holds only the known crossing');
  assert.deepEqual(sumTags(alt), { tolls: [], ferries: ['unknown'] });
  const m = cardModel(alt, { values: appValues(), roundTrip: false });
  assert.deepEqual(m.tags.ferries, ['unknown']);
});

test('items: an unmatched toll gantry becomes a warning item, never a price (D-046)', () => {
  const alt = TRD_OSL.out[0];
  // A gantry in the middle of nowhere, far from any station or ferry.
  const idx = Math.floor(alt.route.coords.length / 2);
  const route = { ...alt.route, gantries: [...(alt.route.gantries ?? []), { idx, alongM: alt.route.cumM[idx], lonlat: alt.route.coords[idx] }] };
  const priced = { ...alt, route, priced: null };
  const plan = reprice({ ...TRD_OSL, out: [priced], back: [] }, DATA, opts());
  const list = items(plan.out[0], { departure: opts().departure });
  const warn = list.filter((x) => x.kind === 'warning');
  assert.equal(warn.length, 1);
  assert.deepEqual(warn[0].lonlat, alt.route.coords[idx]);
  assert.equal(warn[0].price, null);
  assert.equal(warn[0].counted, false);
  assert.ok(warn[0].time instanceof Date);
  assert.equal(plan.out[0].priced.tolls, reprice(TRD_OSL, DATA, opts()).out[0].priced.tolls, 'price unchanged');
  const view = mapView(plan, 'out', { out: 0, back: 0 });
  assert.ok(view.markers.some((m) => m.kind === 'warning' && m.text === '!'));
});

/* ---------------- cards (D-056) ---------------- */

test('cardModel: the selected card total equals compute() of the values the app fills', () => {
  const sel = { out: 1, back: 2 };
  const values = { ...appValues(), roundTrip: true, tolls: 999, distanceKm: 1 }; // stale values get overwritten
  const fill = fillValues(TRD_OSL, sel, true);
  const app = { ...values };
  for (const k of ROUTE_KEYS) app[k] = fill[k];
  const big = compute(app).marginal;
  const pair = pairFor(TRD_OSL, 1, 2);
  const out = cardModel(TRD_OSL.out[1], { otherAlt: TRD_OSL.back[2], pair, values, roundTrip: true, selected: true });
  const back = cardModel(TRD_OSL.back[2], { otherAlt: TRD_OSL.out[1], pair, values, roundTrip: true, selected: true });
  assert.equal(out.total, big);
  assert.equal(back.total, big);
  assert.equal(Math.round((out.tolls + back.tolls) * 100) / 100, fill.tolls, "the cards' Tolls sums add up to the receipt's");
  assert.equal(out.dir, 'out');
  assert.equal(out.km, TRD_OSL.out[1].priced.distanceKm);
  assert.equal(out.refining, false);
  // One way: the card alone.
  const oneFill = fillValues(TRD_OSL, sel, false);
  const oneApp = { ...appValues(), roundTrip: false, ...Object.fromEntries(ROUTE_KEYS.map((k) => [k, oneFill[k]])) };
  assert.equal(cardModel(TRD_OSL.out[1], { values: oneApp, roundTrip: false }).total, compute(oneApp).marginal);
  // A different alternative costs a different amount.
  assert.notEqual(cardModel(TRD_OSL.out[2], { otherAlt: TRD_OSL.back[2], values, roundTrip: true }).total, big);
});

test('cardModel: a BEV round trip charges each leg on its own battery (V7, D-131)', () => {
  // Out 486.9 km, back 531.8 km; a 500 km battery budget: 125 kWh × (0.9 − 0.1) ÷ 20 kWh/100 km.
  const sel = { out: 1, back: 2 };
  const bev = { powertrain: 'bev', kwh100: 20, batteryKwh: 125, chargeStart: 0.9, chargeReserve: 0.1, elHome: 1.5, elFast: 7, destCharge: true };
  const values = { ...appValues(), ...bev, roundTrip: true };
  const fill = fillValues(TRD_OSL, sel, true);
  assert.deepEqual(fill.legs, { outKm: 486.9, backKm: 531.8 });
  const app = { ...values, ...Object.fromEntries(ROUTE_KEYS.map((k) => [k, fill[k]])), legKm: [486.9, 531.8] };
  const big = compute(app);
  // home: 486.9 + 500 km; fast: 31.8 km (halves would give 2 × 500 home, 18.7 km fast)
  assert.ok(Math.abs(big.energy.homeKwh - 986.9 * 0.2) < 1e-6);
  assert.ok(Math.abs(big.energy.fastKwh - 31.8 * 0.2) < 1e-6);
  const halves = compute({ ...app, legKm: null });
  assert.ok(Math.abs(big.marginal - halves.marginal - 13.1 * 0.2 * (7 - 1.5)) < 1e-6);
  const out = cardModel(TRD_OSL.out[1], { otherAlt: TRD_OSL.back[2], pair: pairFor(TRD_OSL, 1, 2), values, roundTrip: true, selected: true });
  assert.equal(out.total, big.marginal, 'the selected card equals the big total');
});

test('route tolls by powertrain: BEV at the electric price, PHEV at the petrol price (V7)', () => {
  const withCar = (car, tag) => reprice(TRD_OSL, DATA, opts({ car, tag }));
  const sum = (p) => p.out[0].priced.tolls + p.back[0].priced.tolls;
  const car = (o) => ({ ...CAR, ...o });
  const diesel = sum(withCar(CAR, true));
  const petrol = sum(withCar(car({ fuel: 'petrol' }), true));
  const phev = sum(withCar(car({ powertrain: 'phev', fuel: 'petrol' }), true));
  const phevDiesel = sum(withCar(car({ powertrain: 'phev', fuel: 'diesel' }), true));
  const bev = sum(withCar(car({ powertrain: 'bev', fuel: null }), true));
  const hev = sum(withCar(car({ powertrain: 'hev', fuel: 'petrol' }), true));
  assert.equal(phev, petrol, 'a plug-in pays "Bensin/ladbar hybrid"');
  assert.equal(phevDiesel, petrol, 'whatever its fuel');
  assert.equal(hev, petrol, 'a self-charging hybrid pays its fuel');
  assert.ok(petrol < diesel, 'Oslo charges diesel more');
  assert.ok(bev < petrol, 'zero-emission prices');
  assert.equal(opts({ car: car({ powertrain: 'bev', fuel: null }) }).fuel, 'ev');
  assert.equal(opts({ car: car({ powertrain: 'phev', fuel: 'diesel' }) }).fuel, 'phev');
});

test('cardModel: refining while the gantry check is pending', async () => {
  const first = [];
  await planTrip({ from: A, to: B, withReturn: false, valhalla: fakeValhalla('trondheim-oslo'), data: DATA, priceOpts: opts(), onUpdate: (p) => first.push(p) });
  assert.equal(cardModel(first[0].out[0], { values: appValues(), roundTrip: false }).refining, true);
  assert.equal(cardModel(first.at(-1).out[0], { values: appValues(), roundTrip: false }).refining, false);
});

test('viaNames: the three Trondheim–Oslo alternatives get different via lists', () => {
  const via = viaNames(TRD_OSL.out);
  assert.equal(via.length, 3);
  for (const v of via) assert.ok(v.length >= 1 && v.length <= 2, JSON.stringify(via));
  assert.equal(new Set(via.map((v) => v.join('|'))).size, 3, JSON.stringify(via));
  assert.ok(via.flat().every((n) => !/^E \d/.test(n)), 'E-roads written "E6"');
  const single = viaNames([TRD_OSL.out[0]]);
  assert.equal(single[0].length, 2, 'one route: its two longest roads');
  assert.ok(single[0].includes('E6'));
});

test('mapView: lines of one direction, markers of the selected route, pins swap on the way back', () => {
  const v = mapView(STV_BGO, 'out', { out: 0, back: 0 }, { departure: opts().departure });
  assert.equal(v.lines.length, STV_BGO.out.length);
  assert.equal(v.lines.filter((l) => l.selected).length, 1);
  assert.equal(v.lines[0].ferries.length, 2);
  const its = items(STV_BGO.out[0]);
  assert.equal(v.markers.length, its.length);
  const muted = v.markers.filter((m) => m.muted);
  assert.ok(muted.length >= 1, 'hour-rule passings are muted');
  assert.ok(v.markers.some((m) => m.kind === 'toll' && m.uncertain), 'estimate is uncertain');
  assert.equal(v.from, A);
  const b = mapView(TRD_OSL, 'back', { out: 0, back: 1 });
  assert.equal(b.lines.length, 3);
  assert.equal(b.lines[1].selected, true);
  assert.equal(b.from, B);
  assert.equal(b.to, A);
});

/* ---------------- errors, places, i18n ---------------- */

test('errorKey: every router and geocoder code has a key; aborted shows nothing', () => {
  assert.equal(errorKey({ code: 'no-route' }), 'route.err.no-route');
  assert.equal(errorKey({ code: 'rate-limited' }), 'route.err.rate-limited');
  assert.equal(errorKey('data'), 'route.err.data');
  assert.equal(errorKey({ code: 'map-unavailable' }), 'route.err.map-unavailable');
  assert.equal(errorKey({ code: 'something-new' }), 'route.err.unavailable');
  assert.equal(errorKey(new Error('plain')), 'route.err.unavailable');
  assert.equal(errorKey({ code: 'aborted' }), null);
  assert.equal(errorKey({ name: 'AbortError' }), null);
  assert.equal(errorKey(null), null);
});

test('places: addresses carry their town; result kinds are known', () => {
  assert.deepEqual(placeFromResult({ kind: 'address', label: 'Kongens gate 1', sublabel: '7011 Trondheim', lat: 63.4305, lon: 10.3951 }),
    { lat: 63.4305, lon: 10.3951, label: 'Kongens gate 1, Trondheim' });
  assert.equal(placeFromResult({ kind: 'place', label: 'Ålesund', sublabel: 'Ålesund', lat: 62.47, lon: 6.15 }).label, 'Ålesund');
  assert.equal(placeKind({ kind: 'place', type: 'By' }), 'city');
  assert.equal(placeKind({ kind: 'place', type: 'Fjord' }), 'nature');
  assert.equal(placeKind({ kind: 'place', type: 'Kirke' }), 'place');
  assert.equal(ferryName({ name: 'Arsvågen ferjekai - Mortavika ferjekai', orientation: 'reverse' }), 'Mortavika–Arsvågen');
});

test('i18n: every key the route UI builds from a variable exists in en, nb and es', () => {
  const keys = [
    ...ERROR_CODES.map((c) => `route.err.${c}`),
    ...TAGS.map((x) => `tag.${x}`),
    ...AGREEMENTS.map((a) => `route.agree.${a}`),
    ...PLACE_KINDS.map((k) => `route.kind.${k}`),
    'route.note.hour-rule', 'route.note.free', 'route.from', 'route.to',
    'map.label', 'map.pinFrom', 'map.pinTo', 'map.expand', 'map.close', 'map.zoomIn', 'map.zoomOut',
    'map.gesture.windows', 'map.gesture.mac', 'map.gesture.mobile',
    'route.hint.roundTrip', 'route.hint.distance', 'card.route', 'kind.route', 'route.err.map-unavailable',
  ];
  for (const l of ['en', 'nb', 'es']) {
    const s = lang(l);
    for (const k of keys) assert.ok(typeof s[k] === 'string' && s[k].length > 0, `${l}: missing ${k}`);
  }
  assert.match(lang('en')['route.hint.distance'], /\{out\}.*\{back\}/);
  for (const c of ['offline', 'timeout', 'rate-limited', 'unavailable', 'no-route', 'bad-location', 'too-far', 'bad-response']) {
    assert.ok(ERROR_CODES.includes(c), c);
  }
  assert.ok(!ERROR_CODES.includes('aborted'));
  // No car name and no method/source text in route strings (D-029, D-025).
  for (const l of ['en', 'nb', 'es']) {
    for (const [k, v] of Object.entries(lang(l))) {
      if (/^(route|map|tag)\./.test(k)) assert.doesNotMatch(v, /passat|vegvesen|nvdb|valhalla|kartverket/i, `${l}.${k}`);
    }
  }
});
