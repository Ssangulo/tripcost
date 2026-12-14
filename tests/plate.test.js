// Plate lookup model (D-091, D-099, D-101, D-116): reply → car, support rule, match rule, `pc` URL key.
// passat-bkc.json is a real proxy reply for the reference car (2026-12-11) with no plate and no VIN.
// Every other reply below is MADE UP in the proxy's shape; it is not data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supportOf, officialL100, isReferenceModel, carLabel, carFromPlate, encodePc, decodePc } from '../src/model/plate.js';
import { defaultNodes, wearNodes } from '../src/model/defaults.js';
import { compute } from '../src/model/cost.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const ref = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const gap = read('data/catalogue/gap.json');
const passat = read('tests/fixtures/plate/passat-bkc.json');

const f = (code, name) => ({ fuel: { code, name } });
const made = (o = {}) => ({
  make: 'TESTMERKE', model: 'TESTMODELL', firstRegisteredYear: 2021, body: { code: 'AB', name: 'Kombi' },
  engine: { cc: 1498, code: 'XYZ', fuels: [{ ...f('1', 'Bensin'), kW: 110 }] },
  lengthMm: 4650,
  consumption: [{ ...f('1', 'Bensin'), lPer100km: null, wltpLPer100km: 6.5, nedcLPer100km: 5.2, method: { code: 'WLTP', name: 'WLTP' } }],
  hybrid: { electric: false, category: null },
  ...o,
});
const tesla = made({ engine: { cc: null, code: null, fuels: [{ ...f('5', 'Elektrisk'), kW: 160 }] }, consumption: [{ ...f('5', 'Elektrisk'), lPer100km: null }] });
const hybrid = (category) => made({
  engine: { cc: 1798, code: 'H', fuels: [{ ...f('1', 'Bensin'), kW: 72 }, { ...f('5', 'Elektrisk'), kW: 53 }] },
  hybrid: { electric: true, category },
});

test('support rule (D-070): petrol/diesel yes; EV, plug-in, unread hybrid and other fuels no', () => {
  assert.equal(supportOf(passat), 'ok');
  assert.equal(supportOf(made()), 'ok');
  assert.equal(supportOf(tesla), 'ev');
  assert.equal(supportOf(hybrid({ code: 'NOVC', name: 'Ikke ladbar hybrid' })), 'ok');
  assert.equal(supportOf(hybrid({ code: 'OVC', name: 'Ladbar hybrid' })), 'phev');
  assert.equal(supportOf(hybrid(null)), 'hybrid');
  assert.equal(supportOf(made({ hybrid: undefined })), 'ok'); // an old proxy reply without the field
  assert.equal(supportOf(made({ engine: { fuels: [f('9', 'Annet')] }, consumption: [] })), 'fuel');
});

test('official figure: mixed driving, else WLTP combined, else NEDC', () => {
  assert.equal(officialL100(passat, 'diesel'), 5.8);
  assert.equal(officialL100(made(), 'petrol'), 6.5);
  assert.equal(officialL100(made({ consumption: [{ ...f('1'), lPer100km: null, wltpLPer100km: null, nedcLPer100km: 5.2 }] }), 'petrol'), 5.2);
  assert.equal(officialL100(made(), 'diesel'), null);
});

test('label: make and model tidied, engine size in litres; no trim name invented', () => {
  assert.equal(carLabel(passat), 'Volkswagen Passat 1.9');
  assert.equal(carLabel(made({ make: 'MERCEDES-BENZ', model: 'E 220 CDI', engine: { cc: 2143 } })), 'Mercedes-Benz E 220 CDI 2.1');
  assert.equal(carLabel(made({ make: 'BMW', model: '320D TOURING', engine: {} })), 'BMW 320D Touring');
});

test('the reference car by plate: official + 15 %, its own wear table, length from the register', () => {
  assert.ok(isReferenceModel(passat));
  const car = carFromPlate(passat, ref, gap);
  assert.equal(car.fuel, 'diesel');
  assert.equal(car.year, 2006);
  assert.deepEqual([car.consumption.value, car.consumption.low, car.consumption.high], [6.7, 6.1, 7.2]);
  assert.equal(car.consumption.source.kind, 'assumption');
  assert.equal(car.lengthM.value, 4.77);
  assert.equal(car.lengthM.source.kind, 'official');
  assert.equal(car.wearPending, false);
  assert.equal(wearNodes(car).status, 'complete');
  assert.deepEqual(wearNodes(car).partsPerKm, wearNodes(ref).partsPerKm);
});

test('match rule needs make, model, engine and body: a BKC Golf or a Passat saloon is not the reference model', () => {
  assert.ok(!isReferenceModel({ ...passat, model: 'GOLF' }));
  assert.ok(!isReferenceModel({ ...passat, body: { code: 'AA' } }));
  assert.ok(!isReferenceModel({ ...passat, engine: { ...passat.engine, code: 'BXE' } }));
});

test('another car: wear is the placeholder, tagged pending, never 0; tyres are the reference figures', () => {
  const car = carFromPlate(made(), ref, gap);
  assert.equal(car.fuel, 'petrol');
  assert.equal(car.consumption.value, 7.5); // 6.5 × 1.15 = 7.475
  assert.equal(car.wearPending, true);
  const w = wearNodes(car);
  assert.equal(w.status, 'empty');
  assert.ok(w.partsPerKm.value > 0 && w.labourHoursPer1000Km.value > 0);
  assert.equal(w.partsPerKm.source.kind, 'placeholder');
  assert.match(w.partsPerKm.source.text, /\[A-35\]/);
  assert.equal(car.tyres, ref.tyres);
  const nodes = defaultNodes(car, country);
  assert.equal(nodes.fuelPrice, country.fuelPrice.petrol95);
  assert.equal(nodes.consumptionL100.value, 7.5);
  const r = compute(Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, n.value])));
  assert.ok(r.trip.wear > 0 && r.trip.fuel > 0);
});

test('no official consumption: the reference figure as a placeholder, flagged', () => {
  const car = carFromPlate(made({ consumption: [] }), ref, gap);
  assert.equal(car.consumptionPending, true);
  assert.equal(car.consumption.value, ref.consumption.value);
  assert.equal(car.consumption.source.kind, 'placeholder');
});

test('unknown length: no length node, so the ferry class falls back to AP1', () => {
  assert.equal(carFromPlate(made({ lengthMm: null }), ref, gap).lengthM, null);
});

test('pc key: round trip gives the same car without a lookup, and never holds a plate', () => {
  const pc = encodePc(passat);
  assert.equal(pc, '1~VOLKSWAGEN~PASSAT~2006~diesel~5.8~4770~1896~77~BKC~AC');
  const back = carFromPlate(decodePc(pc), ref, gap);
  const orig = carFromPlate(passat, ref, gap);
  for (const k of ['label', 'year', 'fuel', 'referenceModel', 'wearPending', 'pc']) assert.deepEqual(back[k], orig[k], k);
  assert.deepEqual(back.consumption, orig.consumption);
  assert.deepEqual(back.lengthM, orig.lengthM);
  const wltp = carFromPlate(decodePc(encodePc(made())), ref, gap);
  assert.equal(wltp.consumption.value, 7.5);
  assert.equal(supportOf(decodePc(encodePc(hybrid({ code: 'NOVC' })))), 'ok');
  for (const bad of ['', '2~A~B~2006~diesel~5~1~1~1~X~Y', '1~A~B~2006~electric~5~1~1~1~X~Y', '1~~B~2006~diesel~5~1~1~1~X~Y', '1~A']) {
    assert.equal(decodePc(bad), null, bad);
  }
});

test('UI client: proxy answers map to the car or a message key', async () => {
  const { lookupPlate } = await import('../src/ui/plate.js');
  const url = 'https://proxy.example/no/';
  let asked;
  const answer = (status, body) => async (u) => { asked = u; return Response.json(body, { status }); };
  const hit = await lookupPlate(url, 'ab 12 345', { fetchImpl: answer(200, passat) });
  assert.equal(asked, 'https://proxy.example/no/AB12345');
  assert.equal(hit.trim.model, 'PASSAT');
  assert.deepEqual(await lookupPlate(url, 'A', { fetchImpl: answer(200, passat) }), { error: 'plate' });
  for (const [status, key] of [[400, 'plate'], [404, 'notFound'], [429, 'rate'], [403, 'unavailable'], [502, 'unavailable'], [503, 'unavailable']]) {
    assert.deepEqual(await lookupPlate(url, 'AB12345', { fetchImpl: answer(status, { error: 'x' }) }), { error: key }, String(status));
  }
  assert.deepEqual(await lookupPlate(url, 'AB12345', { fetchImpl: async () => { throw new TypeError('offline'); } }), { error: 'unavailable' });
  assert.deepEqual(await lookupPlate(url, 'AB12345', { fetchImpl: answer(200, { nonsense: 1 }) }), { error: 'unavailable' });
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
  await assert.rejects(lookupPlate(url, 'AB12345', { fetchImpl: async () => { throw abort; } }), { name: 'AbortError' });
});

test('the typed plate is never stored or linked (D-091): app.js keeps it in memory only', () => {
  const app = readFileSync(new URL('src/ui/app.js', root), 'utf8');
  for (const line of app.split('\n').filter((l) => /localStorage|q\.set\(/.test(l))) {
    assert.doesNotMatch(line, /plateInput|plate-in/, line.trim());
  }
  assert.match(app, /q\.set\('pc', state\.plate\.pc\)/);
});
