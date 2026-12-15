// Plate lookup model (D-091, D-099, D-101, D-116): reply → car, support rule, match rule, `pc` URL key.
// passat-bkc.json is a real proxy reply for the reference car (2026-12-11) with no plate and no VIN;
// bev-nedc, bev-wltp, hev and phev.json are real proxy replies of 2026-12-15 (EV_PLAN V4), the same.
// Every other reply below is MADE UP in the proxy's shape; it is not data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { supportOf, canPrice, officialL100, officialWhPerKm, electricRange, weightedL100, isReferenceModel, carLabel, carFromPlate, encodePc, decodePc } from '../src/model/plate.js';
import { defaultNodes, wearNodes } from '../src/model/defaults.js';
import { compute } from '../src/model/cost.js';

const root = new URL('../', import.meta.url);
const round1 = (x) => Math.round(x * 10) / 10;
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const ref = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const gap = read('data/catalogue/gap.json');
const passat = read('tests/fixtures/plate/passat-bkc.json');
const bevNedc = read('tests/fixtures/plate/bev-nedc.json'); // Mercedes-Benz B 250 e, 2016
const bevWltp = read('tests/fixtures/plate/bev-wltp.json'); // Toyota C-HR (electric), 2026
const hev = read('tests/fixtures/plate/hev.json'); // Toyota Yaris hybrid, 2022
const phev = read('tests/fixtures/plate/phev.json'); // Toyota RAV4 plug-in hybrid, 2023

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

test('support rule (D-070, D-103): the powertrain, or why a car cannot be priced', () => {
  assert.equal(supportOf(passat), 'ice');
  assert.equal(supportOf(made()), 'ice');
  assert.equal(supportOf(tesla), 'bev');
  assert.equal(supportOf(hybrid({ code: 'NOVC', name: 'Ikke ladbar hybrid' })), 'hev');
  assert.equal(supportOf(hybrid({ code: 'OVC', name: 'Ladbar hybrid' })), 'phev');
  assert.equal(supportOf(hybrid(null)), 'hybrid');
  assert.equal(supportOf(hybrid({ code: 'INGEN', name: 'Ingen' })), 'hybrid');
  assert.equal(supportOf(made({ hybrid: undefined })), 'ice'); // an old proxy reply without the field
  assert.equal(supportOf(made({ engine: { fuels: [f('9', 'Annet')] }, consumption: [] })), 'fuel');
  // Real replies: the codes Vegvesen uses (A-35), seen 2026-12-15.
  assert.deepEqual([bevNedc, bevWltp, hev, phev].map((t) => t.hybrid.category.code), ['INGEN', 'INGEN', 'IKKE_LADBAR', 'LADBAR']);
  assert.deepEqual([bevNedc, bevWltp, hev, phev].map(supportOf), ['bev', 'bev', 'hev', 'phev']);
});

test('the page prices fuel cars and self-charging hybrids; electric and plug-in only in the preview', () => {
  for (const s of ['ice', 'hev']) assert.ok(canPrice(s) && canPrice(s, true), s);
  for (const s of ['bev', 'phev']) assert.ok(!canPrice(s) && canPrice(s, true), s);
  for (const s of ['hybrid', 'fuel']) assert.ok(!canPrice(s, true), s);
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
  assert.equal(carLabel(phev), 'Toyota RAV4 2.5'); // the make repeated in the model is dropped
  assert.equal(carLabel(bevNedc), 'Mercedes-Benz B 250 e');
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

const same = (a, b) => {
  for (const k of ['label', 'year', 'powertrain', 'fuel', 'referenceModel', 'wearPending', 'consumptionPending', 'electricPending', 'pc']) assert.deepEqual(a[k], b[k], k);
  for (const k of ['consumption', 'electric', 'lengthM']) assert.deepEqual(a[k], b[k], k);
};

test('pc key v3: round trip gives the same car without a lookup, for every powertrain, and never holds a plate', () => {
  const pc = encodePc(passat);
  assert.equal(pc, '3~VOLKSWAGEN~PASSAT~2006~ice~diesel~5.8~4770~1896~77~BKC~AC~~~~~~~~1477');
  for (const t of [passat, made(), bevNedc, bevWltp, hev, phev]) {
    const orig = carFromPlate(t, ref, gap);
    same(carFromPlate(decodePc(orig.pc), ref, gap), orig);
  }
  assert.equal(carFromPlate(decodePc(encodePc(made())), ref, gap).consumption.value, 7.5);
  assert.match(encodePc(phev), /^3~TOYOTA~TOYOTA RAV4~2023~phev~petrol~~4600~2487~136~A25A~AC~166~w~75~w~1~w~Euro 6L~1928$/);
  for (const bad of ['', '2~A~B~2006~diesel~5~1~1~1~X~Y', '1~A~B~2006~electric~5~1~1~1~X~Y', '1~~B~2006~diesel~5~1~1~1~X~Y', '1~A',
    '2~A~B~2020~bev~diesel~~~~~~~150~w~400~w~~~', '2~A~B~2020~ufo~~~~~~~~~~~~~~', '2~A~B~2020~phev~~~~~~~~~~~~~~',
    '3~A~B~2020~bev~~~~~~~~150~w~400~w~~~', '2~A~B~2020~bev~~~~~~~~150~w~400~w~~~~1500']) {
    assert.equal(decodePc(bad), null, bad);
  }
});

test('pc key v1 (links written before V4) still opens the same petrol/diesel car', () => {
  const v1 = '1~VOLKSWAGEN~PASSAT~2006~diesel~5.8~4770~1896~77~BKC~AC';
  const back = carFromPlate(decodePc(v1), ref, gap);
  const orig = carFromPlate(passat, ref, gap);
  for (const k of ['label', 'year', 'fuel', 'powertrain', 'referenceModel', 'wearPending']) assert.deepEqual(back[k], orig[k], k);
  assert.deepEqual(back.consumption, orig.consumption);
  assert.equal(back.pc, `${orig.pc.replace(/~1477$/, '~')}`); // v1 has no kerb mass: rewritten as v3 without it
  assert.equal(supportOf(decodePc('1~A~B~2010~petrol~6~4000~1400~70~X~AB')), 'ice');
});

test('pc key v2 (links written in V4) still opens the same car; no kerb mass in it', () => {
  for (const t of [bevWltp, hev, phev]) {
    const v3 = encodePc(t);
    const v2 = `2${v3.slice(1, v3.lastIndexOf('~'))}`;
    const back = decodePc(v2);
    assert.equal(back.kerbMassKg, null);
    const a = carFromPlate(back, ref, gap);
    const b = carFromPlate(t, ref, gap);
    for (const k of ['label', 'year', 'fuel', 'powertrain', 'consumption', 'electric']) assert.deepEqual(a[k], b[k], k);
  }
});

test('electric car, WLTP (real reply): kWh/100 km by season, battery = range × official', () => {
  assert.deepEqual(officialWhPerKm(bevWltp), { value: 157, basis: 'wltp' });
  assert.deepEqual(electricRange(bevWltp), { value: 501, basis: 'wltp' });
  const car = carFromPlate(bevWltp, ref, gap);
  assert.equal(car.powertrain, 'bev');
  assert.equal(car.fuel, null);
  assert.equal(car.consumption, null);
  assert.deepEqual([car.electric.kwh100.summer.value, car.electric.kwh100.winter.value], [16.5, 21.2]); // 15.7 × 1.05, × 1.35
  assert.equal(car.electric.batteryKwh.value, 78.7); // 501 × 15.7 / 100
  assert.equal(car.electric.kwh100.summer.source.kind, 'estimate');
  assert.equal(car.electric.batteryKwh.source.kind, 'official');
  assert.equal(car.electricPending, false);
  assert.equal(car.wearPending, true);
  assert.equal(car.label, 'Toyota C-HR');
});

test('electric car, 2016 with method ANNEN (real reply): the plain figures are NEDC', () => {
  assert.deepEqual(officialWhPerKm(bevNedc), { value: 166, basis: 'nedc' });
  assert.deepEqual(electricRange(bevNedc, 'nedc'), { value: 200, basis: 'nedc' });
  const car = carFromPlate(bevNedc, ref, gap);
  assert.deepEqual([car.electric.kwh100.summer.value, car.electric.kwh100.winter.value], [20, 25.8]); // × 1.15 for NEDC
  assert.equal(car.electric.batteryKwh.value, 33.2);
  assert.match(car.electric.kwh100.summer.source.text, /NEDC/);
});

test('plug-in hybrid (real reply): weighted Wh/km and L/100 km backed out (A-43, A-44)', () => {
  assert.deepEqual(weightedL100(phev), { value: 1, basis: 'wltp' });
  assert.equal(officialL100(phev, 'petrol'), null); // no charge-sustaining figure in the register
  const car = carFromPlate(phev, ref, gap);
  assert.equal(car.powertrain, 'phev');
  assert.equal(car.fuel, 'petrol');
  // UF(75 km, dₙ 800) = 0.852: 1.0 ÷ (1 − UF) = 6.78 L, + 15 % = 7.8; 16.6 ÷ UF = 19.5 kWh/100 km.
  assert.equal(car.consumption.value, 7.8);
  assert.match(car.consumption.source.text, /\[A-43\]/);
  assert.deepEqual([car.electric.kwh100.summer.value, car.electric.kwh100.winter.value], [20.5, 26.3]);
  assert.equal(car.electric.batteryKwh.value, 14.6);
  assert.match(car.electric.batteryKwh.source.text, /\[A-44\]/);
  const nodes = defaultNodes(car, country);
  const r = compute({ ...Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, n.value])), powertrain: 'phev' });
  assert.ok(r.trip.fuel > 0);
});

test('plug-in hybrid, NEDC: the plain mixed figure is the weighted one (R101)', () => {
  const old = hybrid({ code: 'LADBAR', name: 'Ladbar hybrid' });
  old.consumption = [{ ...f('1'), lPer100km: 1.9, method: { code: 'ANNEN' } }, { ...f('5'), whPerKm: 134, rangeKm: 52, method: { code: 'ANNEN' } }];
  assert.deepEqual(weightedL100(old), { value: 1.9, basis: 'nedc' });
  const car = carFromPlate(old, ref, gap);
  assert.equal(car.consumption.value, round1(1.9 * (52 + 25) / 25 * 1.15));
  const wltp = hybrid({ code: 'LADBAR' });
  wltp.consumption = [{ ...f('1'), lPer100km: 1.9, method: { code: 'WLTP' } }];
  assert.equal(weightedL100(wltp), null); // a WLTP plain figure is not taken as the weighted one
  assert.equal(carFromPlate(wltp, ref, gap).consumptionPending, true);
});

test('self-charging hybrid (real reply): a fuel car with powertrain hev, official + 15 %', () => {
  const car = carFromPlate(hev, ref, gap);
  assert.equal(car.powertrain, 'hev');
  assert.equal(car.fuel, 'petrol');
  assert.equal(car.consumption.value, 4.6); // 4.0 × 1.15
  assert.equal(car.electric, null);
});

test('electric car without figures: flagged, never invented', () => {
  const car = carFromPlate(tesla, ref, gap);
  assert.equal(car.electricPending, true);
  assert.equal(car.electric.kwh100, null);
  assert.equal(car.electric.batteryKwh, null);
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
