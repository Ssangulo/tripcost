import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip, reprice } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });

const TRONDHEIM = { lon: 10.3951, lat: 63.4305, label: 'Trondheim' };
const OSLO = { lon: 10.7522, lat: 59.9139, label: 'Oslo' };
const OPTS = {
  departure: new Date('2026-12-08T11:00:00+01:00'), // Tuesday, outside rush
  returnDeparture: new Date('2026-12-11T15:30:00+01:00'), // Friday, in the Oslo evening rush
  fuel: 'diesel', tag: false, ferryDiscount: 'none', vehicleClass: 'AP1',
};

/** A fake Valhalla client (same API as src/route/valhalla.js) serving the reference fixtures. */
function fakeValhalla({ failTrace = () => false, failBack = false, onCall = () => {} } = {}) {
  const fixtures = { out: loadTraced('trondheim-oslo'), back: loadTraced('oslo-trondheim') };
  const calls = [];
  const which = (from) => (from.lat > 62 ? 'out' : 'back');
  const traceFor = new Map();
  for (const dir of ['out', 'back']) for (const t of fixtures[dir]) traceFor.set(t.trip, { dir, ...t });
  return {
    calls,
    async routes(from, to, { signal } = {}) {
      const dir = which(from);
      calls.push(`routes:${dir}`);
      onCall(calls.at(-1));
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
      if (dir === 'back' && failBack) throw Object.assign(new Error('down'), { code: 'unavailable' });
      return { key: dir, trips: fixtures[dir].map((t) => t.trip) };
    },
    async trace(trip, { signal } = {}) {
      const t = traceFor.get(trip);
      calls.push(`trace:${t.dir}${t.tripIdx}`);
      onCall(calls.at(-1));
      if (signal?.aborted) throw Object.assign(new Error('aborted'), { code: 'aborted' });
      if (failTrace(t.dir, t.tripIdx)) throw Object.assign(new Error('timeout'), { code: 'timeout' });
      return t.traceLegs;
    },
  };
}

test('planTrip: way out, way back, then traces in priority order', async () => {
  const valhalla = fakeValhalla();
  const updates = [];
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla, data: DATA, priceOpts: OPTS, onUpdate: (p) => updates.push(p) });
  assert.deepEqual(valhalla.calls, ['routes:out', 'routes:back', 'trace:out0', 'trace:back0', 'trace:out1', 'trace:back1', 'trace:out2', 'trace:back2']);
  assert.equal(plan.out.length, 3);
  assert.equal(plan.back.length, 3);
  assert.ok(plan.done);
  // First update: priced way out, maneuver timing, traces pending.
  assert.equal(updates[0].out.length, 3);
  assert.equal(updates[0].back.length, 0);
  assert.ok(updates[0].out.every((a) => a.priced && a.timing === 'maneuver' && a.gantryCheck === 'pending'));
  assert.equal(updates.length, 2 + 6 + 1);
  // Snapshots are independent: an early update was not changed by later steps.
  assert.equal(updates[0].out[0].timing, 'maneuver');
  for (const alt of [...plan.out, ...plan.back]) {
    assert.equal(alt.timing, 'edge');
    assert.equal(alt.gantryCheck, 'ok');
    assert.ok(alt.priced.tolls > 0);
    assert.ok(Array.isArray(alt.priced.gantries));
  }
  assert.equal(plan.returnDepartureAssumed, false);
});

test('planTrip: the way back is priced at its own departure (Friday rush), the way out is not', async () => {
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla: fakeValhalla(), data: DATA, priceOpts: OPTS });
  const rushOut = plan.out[0].priced.tollsResult.passings.filter((p) => p.rush).length;
  const rushBack = plan.back[0].priced.tollsResult.passings.filter((p) => p.rush).length;
  assert.equal(rushOut, 0);
  assert.ok(rushBack > 0, 'leaving Oslo at 15:30 on a Friday passes rush-priced stations');
});

test('planTrip: without a return departure, the way back leaves on arrival and says so', async () => {
  const { returnDeparture, ...opts } = OPTS;
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla: fakeValhalla(), data: DATA, priceOpts: opts });
  assert.equal(plan.returnDepartureAssumed, true);
  const firstBack = plan.back[0].priced.tollsResult.passings[0];
  assert.ok(firstBack.time.getTime() >= opts.departure.getTime() + plan.out[0].route.durationS * 1000);
});

test('planTrip: a failed trace keeps that route, with maneuver timing', async () => {
  const valhalla = fakeValhalla({ failTrace: (dir, i) => dir === 'out' && i === 1 });
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla, data: DATA, priceOpts: OPTS });
  assert.equal(plan.out[1].gantryCheck, 'unavailable');
  assert.equal(plan.out[1].timing, 'maneuver');
  assert.ok(plan.out[1].priced.tolls > 0);
  assert.equal(plan.out[0].gantryCheck, 'ok');
  assert.equal(valhalla.calls.length, 8, 'the other traces still ran');
});

test('planTrip: a failed way back keeps the way out', async () => {
  const valhalla = fakeValhalla({ failBack: true });
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla, data: DATA, priceOpts: OPTS });
  assert.equal(plan.backError, 'unavailable');
  assert.equal(plan.back.length, 0);
  assert.deepEqual(valhalla.calls, ['routes:out', 'routes:back', 'trace:out0', 'trace:out1', 'trace:out2']);
});

test('planTrip: withReturn false makes no way-back request', async () => {
  const valhalla = fakeValhalla();
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, withReturn: false, valhalla, data: DATA, priceOpts: OPTS });
  assert.equal(plan.back.length, 0);
  assert.ok(!valhalla.calls.includes('routes:back'));
});

test('planTrip: aborting stops all further requests', async () => {
  const ctrl = new AbortController();
  const valhalla = fakeValhalla({ onCall: (c) => { if (c === 'trace:out0') ctrl.abort(); } });
  await assert.rejects(
    planTrip({ from: TRONDHEIM, to: OSLO, valhalla, data: DATA, priceOpts: OPTS, signal: ctrl.signal }),
    (err) => err.code === 'aborted',
  );
  assert.deepEqual(valhalla.calls, ['routes:out', 'routes:back', 'trace:out0']);
});

test('reprice: new price options without any request', async () => {
  const valhalla = fakeValhalla();
  const plan = await planTrip({ from: TRONDHEIM, to: OSLO, valhalla, data: DATA, priceOpts: OPTS });
  const n = valhalla.calls.length;
  const rush = reprice(plan, DATA, { ...OPTS, departure: new Date('2026-12-11T07:30:00+01:00') });
  assert.equal(valhalla.calls.length, n);
  assert.notStrictEqual(rush, plan);
  assert.equal(rush.out[0].timing, 'edge', 'the traced timing is kept');
  assert.ok(rush.out[0].priced.tolls > plan.out[0].priced.tolls, 'a Friday 07:30 departure costs more than Tuesday 11:00');
  assert.equal(plan.out[0].priced.tolls, (await planTrip({ from: TRONDHEIM, to: OSLO, valhalla: fakeValhalla(), data: DATA, priceOpts: OPTS })).out[0].priced.tolls, 'the original plan is unchanged');
});
