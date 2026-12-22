// Ferry departures (Tursum T12, D-158). Offline: recorded Entur answers (tests/fixtures/entur/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDepartures, departuresRequest, FRESH_MS, ENTUR_URL } from '../src/route/departures.js';
import { parseDepartures, departureView, FAR_DAYS } from '../src/model/route/departures.js';
import { fromValhalla } from '../src/model/route/normalize.js';
import { priceRoute } from '../src/model/route/index.js';
import { loadRouteData } from '../src/route/data.js';
import { ferryStops, ferryLines, osloWallToDate, dateToOsloWall } from '../src/ui/routeview.js';
import { useStrings, setLocale } from '../src/ui/format.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const fx = (name) => {
  const f = readJson(`tests/fixtures/entur/${name}.json`);
  return { ...f, stop: { ...f.stop, arrival: new Date(f.stop.arrival) } };
};
const DATA = await loadRouteData({ readJson });
const NOW = new Date('2026-12-22T09:00:00Z');
const wall = (d) => dateToOsloWall(d).slice(5);
const view = (name, o = {}) => {
  const f = fx(name);
  return departureView(parseDepartures(f.body, f.stop), { arrival: f.stop.arrival, now: NOW, ...o });
};
const lang = (l) => { useStrings(readJson(`src/i18n/${l}.json`)); setLocale(readJson('data/countries/no.json').locales[l], 'NOK', 1); };

/** Legs as Entur writes them, for the answers a car cannot use. */
const leg = (over = {}) => ({
  mode: 'water', transportSubmode: 'localCarFerry', expectedStartTime: '2026-12-29T12:00:00+01:00', expectedEndTime: '2026-12-29T12:20:00+01:00',
  fromPlace: { quay: { stopPlace: { id: 'A' } } }, toPlace: { quay: { stopPlace: { id: 'B' } } }, ...over,
});
const answer = (patterns, codes = []) => ({ data: { trip: { routingErrors: codes.map((code) => ({ code })), tripPatterns: patterns.map((legs) => ({ legs })) } } });
const AB = { from: 'A', to: 'B' };

test('the next three departures after the arrival at the quay, and the wait', () => {
  const v = view('sandvikvag-halhjem');
  assert.equal(v.state, 'ok');
  assert.deepEqual(v.departures.map((d) => wall(d.time)), ['12-29T13:30', '12-29T13:50', '12-29T14:10']);
  assert.equal(v.waitMin, 0);
  assert.equal(v.missedWaitMin, 20, 'a tight first departure names the next one');
  const later = view('sandvikvag-halhjem', { arrival: new Date('2026-12-29T12:38:20Z') });
  assert.deepEqual([wall(later.departures[0].time), later.waitMin, later.missedWaitMin], ['12-29T13:50', 12, null]);
  const same = view('sandvikvag-halhjem', { arrival: new Date('2026-12-29T12:30:40Z') });
  assert.equal(wall(same.departures[0].time), '12-29T13:30', 'the minute of the departure still counts');
});

test('states: no timetable, unknown quay, nothing in the window, no usable answer', () => {
  assert.equal(view('moss-horten-2027-08').state, 'no-timetable');
  assert.equal(view('unknown-quay').state, 'no-timetable');
  assert.equal(parseDepartures(answer([], ['noTransitConnectionInSearchWindow']), AB).state, 'none');
  assert.equal(view('moss-horten', { arrival: new Date('2026-12-30T12:00:00Z') }).state, 'none', 'all departures before the arrival');
  for (const bad of [null, {}, { errors: [{ message: 'x' }] }, { data: { trip: null } }]) assert.throws(() => parseDepartures(bad, AB), TypeError);
});

test('only one direct car-ferry leg between the two quays counts', () => {
  const foot = leg({ mode: 'foot', transportSubmode: null });
  for (const legs of [
    [leg({ transportSubmode: 'localPassengerFerry' })], [leg({ transportSubmode: 'highSpeedPassengerService' })],
    [foot, leg()], [leg(), leg()], [leg({ toPlace: { quay: { stopPlace: { id: 'C' } } } })], [leg({ fromPlace: { quay: null } })],
  ]) assert.equal(parseDepartures(answer([legs]), AB).state, 'no-timetable');
  assert.equal(parseDepartures(answer([[leg()], [leg()]]), AB).departures.length, 1, 'each time once');
});

test('uncertainty notes: stale, past, far, after another ferry', () => {
  assert.deepEqual(view('moss-horten').notes, []);
  assert.deepEqual(view('moss-horten', { stale: true, afterFerry: true }).notes, ['stale', 'after-ferry']);
  assert.deepEqual(view('moss-horten', { now: new Date('2027-01-02T00:00:00Z') }).notes, ['past']);
  const far = new Date(fx('moss-horten').stop.arrival.getTime() - (FAR_DAYS * 86400e3 + 60e3));
  assert.deepEqual(view('moss-horten', { now: far }).notes, ['far']);
});

test('the request names the client and sends only quay ids and a whole minute', () => {
  const { url, init } = departuresRequest({ from: 'A', to: 'B', arrival: new Date('2026-12-29T10:50:42Z') });
  assert.equal(url, ENTUR_URL);
  assert.equal(init.headers['ET-Client-Name'], 'tursum-calculator');
  assert.deepEqual(JSON.parse(init.body).variables, { from: 'A', to: 'B', at: '2026-12-29T10:50:00.000Z' });
});

/** A lookup on a fake clock; `answers` are bodies or Errors, one per request. */
function lookup(answers) {
  const c = { t: 0, calls: 0 };
  c.dep = createDepartures({
    now: () => c.t,
    sleep: async (ms, signal) => { if (signal) return new Promise(() => {}); c.t += ms; },
    fetchImpl: async () => {
      const a = answers[Math.min(c.calls++, answers.length - 1)];
      if (a instanceof Error) throw a;
      return { ok: true, status: 200, text: async () => JSON.stringify(a) };
    },
  });
  c.settle = (stop, fn = 'get') => new Promise((res) => { const e = c.dep[fn](stop, () => res(c.dep.get(stop))); assert.ok(e.loading); });
  return c;
}

test('lookup: kept while fresh, a failed refresh keeps the old answer as stale, retry asks again', async () => {
  const f = fx('moss-horten');
  const c = lookup([f.body, new Error('down'), new Error('down'), f.body]);
  let e = await c.settle(f.stop);
  assert.equal(e.answer.departures.length, 6);
  c.dep.get({ ...f.stop, arrival: new Date(f.stop.arrival.getTime() + 30e3) });
  assert.equal(c.calls, 1, 'same minute, still fresh: no new request');
  c.t += FRESH_MS;
  e = await c.settle(f.stop);
  assert.deepEqual([e.stale, e.error, e.answer.departures.length, c.calls], [true, 'offline', 6, 3]);
  e = await c.settle(f.stop, 'retry');
  assert.deepEqual([e.stale, e.error], [false, null]);
});

test('lookup: a first failure and an unreadable answer are errors, never "no departures"', async () => {
  const f = fx('moss-horten');
  assert.deepEqual(await lookup([new Error('down')]).settle(f.stop), { answer: null, error: 'offline', stale: false, loading: false });
  assert.equal((await lookup([{ errors: [{ message: 'bad query' }] }]).settle(f.stop)).error, 'bad-response');
});

const altOf = (id, departure, reverse = false) => {
  const route = fromValhalla(loadTraced(id)[0].trip);
  if (reverse) for (const f of route.ferries) [f.start, f.end] = [f.end, f.start];
  return { route, priced: priceRoute(route, DATA, { departure, fuel: 'diesel', tag: false, ferryDiscount: 'none', lengthM: 4.8 }) };
};

test('Stavanger–Bergen: both ferries, the quays in the direction sailed, the second after the first', () => {
  const departure = osloWallToDate('2026-12-29T11:00');
  const stops = ferryStops(altOf('stavanger-bergen', departure), departure);
  assert.deepEqual(stops.map((s) => [s.name, s.from, s.to, s.afterFerry]), [
    ['Mortavika–Arsvågen', 'NSR:StopPlace:58652', 'NSR:StopPlace:57913', false],
    ['Sandvikvåg–Halhjem', 'NSR:StopPlace:30297', 'NSR:StopPlace:29088', true],
  ]);
  assert.ok(departure < stops[0].arrival && stops[0].arrival < stops[1].arrival);
  assert.equal(ferryStops(altOf('stavanger-bergen', departure), departure, { earlierFerry: true })[0].afterFerry, true);
  assert.deepEqual([fx('mortavika-arsvagen').stop.from, fx('sandvikvag-halhjem').stop.from], stops.map((s) => s.from), 'fixtures match the route');
  assert.equal(ferryStops(altOf('stavanger-bergen', departure, true), departure)[0].from, 'NSR:StopPlace:57913', 'sailed the other way');
});

test('a ferry outside the price list still has a row, without quays to look up', () => {
  const departure = osloWallToDate('2026-12-29T11:00');
  const { route } = altOf('moss-horten', departure);
  const priced = priceRoute(route, { ...DATA, crossings: [] }, { departure, fuel: 'diesel', tag: false, lengthM: 4.8 });
  const [stop] = ferryStops({ route, priced }, departure);
  assert.deepEqual([stop.from, stop.to], [null, null]);
});

test('the lines, in three languages; another day carries its weekday', () => {
  const f = fx('bodo-moskenes');
  const stop = { name: 'Bodø–Moskenes', ...f.stop };
  const wait = { en: 'Wait about 6 h 45 min.', nb: 'Ventetid ca. 6 t 45 min.', es: 'Espera de unos 6 h 45 min.' };
  for (const l of ['en', 'nb', 'es']) {
    lang(l);
    const x = ferryLines(stop, view('bodo-moskenes'));
    assert.match(x.at, /19:00$/);
    assert.equal(x.wait, wait[l]);
    assert.ok(x.times.every((s) => /^\p{L}+\.? \d\d:\d\d$/u.test(s)), x.times.join());
    for (const state of ['loading', 'error', 'none', 'no-timetable']) assert.doesNotMatch(ferryLines(stop, { state }).wait, /^ferry\./);
    const notes = ferryLines(stop, { ...view('bodo-moskenes'), notes: ['stale', 'past', 'far', 'after-ferry'] }).notes;
    assert.ok(notes.every((n) => !n.startsWith('ferry.')));
  }
});
