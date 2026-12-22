// The ferry wait moves the timeline (Tursum T13, D-159). Offline: the recorded Stavanger–Bergen route and Entur's
// recorded answers for it, left at 10:24 on Tuesday 29 December 2026. By the router's times Bergen's last
// station is passed at 14:29; with both waits all of them come after 14:30, when the rush price starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromValhalla, timeAt } from '../src/model/route/normalize.js';
import { priceRoute } from '../src/model/route/index.js';
import { withWaits, parseDepartures, departuresFrom } from '../src/model/route/departures.js';
import { reprice } from '../src/route/plan.js';
import { createDepartures } from '../src/route/departures.js';
import { loadRouteData } from '../src/route/data.js';
import {
  priceOptsFor, osloWallToDate, dateToOsloWall, ferryStops, ferryLines, fillValues, items, cardModel, cardTime, waitEffect, waitLine, waitsOf, pairFor,
} from '../src/ui/routeview.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import { useStrings, setLocale } from '../src/ui/format.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const lang = (l) => { useStrings(readJson(`src/i18n/${l}.json`)); setLocale(COUNTRY.locales[l], 'NOK', 1); };
const plain = (s) => s.replace(/\u00a0/g, ' ');
const wall = (d) => dateToOsloWall(d).slice(11);
const min = (n) => n * 60e3;

// ------------------------------------------------------------------ the clock alone

/** 0 –10 min– A ~ferry, 20 min~ B –10 min– C ~ferry, 20 min~ D –10 min– end; 1 km per vertex step. */
const TOY = {
  coords: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]],
  cumM: [0, 1000, 2000, 3000, 4000, 5000],
  cumS: [0, 600, 1800, 2400, 3600, 4200],
  ferries: [{ fromIdx: 1, toIdx: 2 }, { fromIdx: 3, toIdx: 4 }],
  lengthM: 5000, durationS: 4200,
};
const T0 = new Date('2026-12-29T10:00:00Z');
const at = (m) => new Date(T0.getTime() + min(m));

test('each wait and the timetable\'s crossing time move everything after that ferry', () => {
  const asked = [];
  const r = withWaits(TOY, T0, (i, arrival) => {
    asked.push(arrival.getTime());
    return [{ time: at(25), arrive: at(50) }, { time: at(65), arrive: at(80) }][i];
  });
  // Quay at 10; sails 25, lands 50 (the router said 30); quay at 60; sails 65, lands 80; end at 90.
  assert.deepEqual(r.cumS.map((s) => s / 60), [0, 10, 50, 60, 80, 90]);
  assert.equal(r.durationS, 90 * 60);
  assert.deepEqual(asked, [at(10).getTime(), at(60).getTime()], 'the second ferry is met with the first one\'s wait');
  assert.deepEqual(r.waits.map((w) => w.waitMin), [15, 5]);
  assert.deepEqual(TOY.cumS, [0, 600, 1800, 2400, 3600, 4200], 'the router\'s own clock is untouched');
  assert.equal(r.coords, TOY.coords);
});

test('an unknown wait adds nothing; one known after it still counts', () => {
  const none = withWaits(TOY, T0, () => null);
  assert.deepEqual([none.cumS, none.durationS, none.waits], [TOY.cumS, 4200, [null, null]]);
  const second = withWaits(TOY, T0, (i) => (i === 1 ? { time: at(45), arrive: at(65) } : null));
  assert.deepEqual(second.cumS.map((s) => s / 60), [0, 10, 30, 40, 65, 75]);
  assert.deepEqual(waitsOf({ route: second }), { min: 5, known: false });
});

test('arriving within the minute of the departure takes it, with no negative wait', () => {
  const late = { ...TOY, cumS: TOY.cumS.map((s, i) => (i ? s + 40 : 0)) }; // the quay at 10:10:40
  const r = withWaits(late, T0, (i) => (i === 0 ? { time: at(10), arrive: at(30) } : null));
  assert.deepEqual(r.waits[0], { waitS: 0, waitMin: 0 });
  assert.equal(r.cumS[2], late.cumS[1] + 1200);
});

// ------------------------------------------------------------------ Stavanger–Bergen, 10:24

const DEP = '2026-12-29T10:24';
const answers = ['mortavika-arsvagen-1102', 'sandvikvag-halhjem-1324'].map((n) => {
  const f = readJson(`tests/fixtures/entur/${n}.json`);
  return { ...f.stop, arrival: new Date(f.stop.arrival).getTime(), answer: parseDepartures(f.body, f.stop) };
});
/** As the page: only an answer asked for this very minute at the quay counts. */
const sailingFor = ({ from, to }, arrival) => {
  const a = answers.find((x) => x.from === from && x.to === to && x.arrival === Math.floor(arrival / 60e3) * 60e3);
  return a ? departuresFrom(a.answer, arrival)[0] ?? null : null;
};
const optsFor = (o = {}) => priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none', ...o }, null);
const altOf = (dir, id, opts, tripIdx = 0) => {
  const route = fromValhalla(loadTraced(id)[tripIdx].trip);
  return { dir, tripIdx, route, gantryCheck: 'ok', priced: priceRoute(route, DATA, opts) };
};
const opts = optsFor();
const PLAN = { out: [altOf('out', 'stavanger-bergen', opts)], back: [] };
const SEL = { out: 0, back: 0 };
const dep = osloWallToDate(DEP);
const bergen = (priced) => priced.tollsResult.passings.filter((p) => p.table === 'bergen').map((p) => [wall(p.time), p.name.split(',')[0], p.price, p.charged]);

test('a wait pushes Bergen\'s stations into the rush hour: 134 kr of tolls, not 102', () => {
  const before = reprice(PLAN, DATA, opts);
  const after = reprice(PLAN, DATA, opts, { sailingFor, outIdx: 0 });
  assert.equal(before.out[0].priced.tolls, 102);
  assert.deepEqual(bergen(before.out[0].priced), [
    ['14:20', 'Rv580 Fritz-C-Riebers veg', 38, true], ['14:24', 'Fjøsangerveien', 38, false], ['14:29', 'Nyebroen', 38, false],
  ]);
  assert.equal(after.out[0].priced.tolls, 134);
  assert.deepEqual(bergen(after.out[0].priced), [
    ['14:33', 'Rv580 Fritz-C-Riebers veg', 38, false], ['14:37', 'Fjøsangerveien', 70, true], ['14:42', 'Nyebroen', 70, false],
  ]);
  assert.deepEqual(after.out[0].route.waits.map((w) => w.waitMin), [13, 6]);
  assert.equal(after.out[0].priced.ferries, before.out[0].priced.ferries, 'the tickets do not change');
  assert.equal(after.out[0].priced.drivenKm, before.out[0].priced.drivenKm);
  // Without the timetable again (it could not be read): the router's own times are back.
  assert.equal(reprice(after, DATA, opts).out[0].priced.tolls, 102);
  // Waits are never added twice.
  const twice = reprice(after, DATA, opts, { sailingFor, outIdx: 0 });
  assert.equal(twice.out[0].route.durationS, after.out[0].route.durationS);
});

test('only the first ferry known: the second is met later, and its note says nothing is missing before it', () => {
  const firstOnly = (q, a) => (q.from === answers[0].from ? sailingFor(q, a) : null);
  const [alt] = reprice(PLAN, DATA, opts, { sailingFor: firstOnly, outIdx: 0 }).out;
  const stops = ferryStops(alt, dep);
  assert.deepEqual(stops.map((s) => [wall(s.arrival), s.afterFerry]), [['11:02', false], ['13:24', false]]);
  assert.equal(waitsOf(alt).known, false);
  assert.equal(ferryStops(reprice(PLAN, DATA, opts).out[0], dep)[1].afterFerry, true, 'an unknown earlier wait is said');
});

test('the receipt explains it, in three languages; the passings list and the card carry the wait', () => {
  const plan = reprice(PLAN, DATA, opts, { sailingFor, outIdx: 0 });
  const effect = waitEffect(plan, SEL, false, DATA, opts);
  assert.deepEqual(effect, { waitMin: 19, tolls: 32 });
  assert.equal(fillValues(plan, SEL, false).tolls, 134);
  assert.equal(waitEffect(reprice(PLAN, DATA, opts), SEL, false, DATA, opts), null, 'no wait known: nothing to explain');
  const early = optsFor({ dep: '2026-12-29T10:20' });
  assert.equal(waitEffect(reprice(PLAN, DATA, early, { sailingFor, outIdx: 0 }), SEL, false, DATA, early), null);

  const ferries = items(plan.out[0], { departure: dep }).filter((x) => x.kind === 'ferry');
  assert.deepEqual(ferries.map((x) => [wall(x.time), x.waitMin]), [['11:02', 13], ['13:24', 6]]);

  const values = { ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR) };
  const known = cardModel(plan.out[0], { values, roundTrip: false });
  const unknown = cardModel(reprice(PLAN, DATA, opts).out[0], { values, roundTrip: false });
  const want = {
    en: ['kr 32 more in tolls because of the ferry times (about 19 min waiting, an estimate).', /incl\. about 19 min ferry wait$/, /^4 h 11 min \+ ferry wait$/],
    nb: ['32 kr mer i bompenger på grunn av ferjetidene (ca. 19 min venting, et anslag).', /inkl\. ca\. 19 min venting på ferje$/, /\+ venting på ferje$/],
    es: ['32 kr más en peajes por los horarios del ferri (unos 19 min de espera, una estimación).', /con unos 19 min de espera del ferri$/, /\+ espera del ferri$/],
  };
  for (const l of ['en', 'nb', 'es']) {
    lang(l);
    assert.equal(plain(waitLine(effect)), want[l][0]);
    assert.match(plain(waitLine({ ...effect, tolls: -32 })), /less|mindre|menos/);
    assert.match(cardTime(known), want[l][1]);
    assert.match(cardTime(unknown), want[l][2]);
  }
  assert.equal(waitLine(null), '');
  // A ferry whose wait is not known says it is left out; not while it is still being looked up.
  const [stop] = ferryStops(plan.out[0], dep);
  for (const state of ['none', 'no-timetable', 'error']) assert.equal(ferryLines(stop, { state }).notes.length, 1);
  assert.deepEqual(ferryLines(stop, { state: 'loading' }).notes, []);
});

test('a way back on arrival leaves later by the waits, and its tolls move with it', () => {
  // Any recorded route will do as the way back: Drammen's ring road out of Oslo, with table prices by the hour.
  const plan = { out: PLAN.out, back: [altOf('back', 'oslo-outbound', opts)] };
  const before = reprice(plan, DATA, opts, { outIdx: 0 });
  const after = reprice(plan, DATA, opts, { sailingFor, outIdx: 0 });
  const moved = after.out[0].route.durationS - before.out[0].route.durationS;
  assert.ok(moved > min(12) / 1000 && moved < min(14) / 1000, `${moved} s later`);
  const first = (p) => pairFor(p, 0, 0).back.tollsResult.passings[0].time.getTime();
  assert.equal(Math.round((first(after) - first(before)) / 1000), Math.round(moved));
  assert.equal(after.back[0].priced.tollPassings[0].time.getTime(), first(after), 'the pair and the leg agree');
  // At a picked time it leaves when picked, whatever the ferries do.
  const picked = optsFor({ ret: '2026-12-29T18:00' });
  const p1 = reprice(plan, DATA, picked, { outIdx: 0 });
  const p2 = reprice(plan, DATA, picked, { sailingFor, outIdx: 0 });
  assert.equal(first(p1), first(p2));
});

test('a way back with ferries is timed anew for every way out it is paired with', () => {
  // Two ways out of different length; the way back sails the toy timetable below every 30 minutes.
  const plan = { out: [altOf('out', 'kristiansand-stavanger', opts, 0), altOf('out', 'kristiansand-stavanger', opts, 1)], back: [altOf('back', 'stavanger-bergen', opts)] };
  const everyHalfHour = (q, arrival) => {
    const time = new Date(Math.ceil(arrival / min(30)) * min(30));
    return { time, arrive: new Date(time.getTime() + min(25)) };
  };
  const p = reprice(plan, DATA, opts, { sailingFor: everyHalfHour, outIdx: 0 });
  const chosen = reprice(plan, DATA, opts, { sailingFor: everyHalfHour, outIdx: 1 });
  const times = (x) => pairFor(x, 1, 0).back.tollsResult.passings.map((q) => q.time.getTime());
  assert.deepEqual(times(p), times(chosen), 'choosing route 2 keeps the figures its card showed');
  assert.equal(pairFor(p, 1, 0).back.tolls, pairFor(chosen, 1, 0).back.tolls);
});

test('a ferry is priced on the day it sails', () => {
  const route = { ...fromValhalla(loadTraced('moss-horten')[0].trip) };
  const departure = osloWallToDate('2026-12-31T23:50');
  const o = { ...opts, departure };
  const price = (r) => priceRoute(r, DATA, o).ferries;
  const late = withWaits(route, departure, (i, arrival) => ({ time: new Date(arrival.getTime() + min(20)), arrive: new Date(arrival.getTime() + min(50)) }));
  assert.equal(dateToOsloWall(new Date(departure.getTime() + timeAt(route, route.cumM[route.ferries[0].fromIdx]) * 1000)).slice(0, 10), '2026-12-31');
  assert.deepEqual([price(route), price(late)], [304, 332], 'at the quay in 2026, sailing in 2027: Moss–Horten\'s 2027 price');
});

test('peek gives the answer already held and never asks', () => {
  let calls = 0;
  const d = createDepartures({ fetchImpl: async () => { calls++; throw new Error('no'); } });
  assert.equal(d.peek({ from: 'A', to: 'B', arrival: T0 }), null);
  assert.equal(calls, 0);
});
