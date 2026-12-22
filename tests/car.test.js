// Car catalogue search (the picker's autocomplete) over the W3 index format.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchIndex, yearsOf, findEntry, fold, indexEntries } from '../src/model/car.js';

const index = JSON.parse(readFileSync(new URL('fixtures/catalogue-index.json', import.meta.url), 'utf8'));
const ids = (q, o) => searchIndex(index, q, o).map((e) => e.id);

test('fold: accents, case and punctuation', () => {
  assert.equal(fold('  Škoda  Octavia '), 'skoda octavia');
  assert.equal(fold('Citroën C3'), 'citroen c3');
});

test('every typed word must start a word of make + model', () => {
  assert.deepEqual(ids('cor'), ['toyota-corolla', 'toyota-corolla-touring-sports']);
  assert.deepEqual(ids('toyota tour'), ['toyota-corolla-touring-sports']);
  assert.deepEqual(ids('skoda'), ['skoda-octavia'], 'typed without the accent');
  assert.deepEqual(ids('citroën c'), ['citroen-c3']);
  assert.deepEqual(ids('orolla'), [], 'no infix matches');
  assert.deepEqual(ids(''), []);
});

test('a make typed first ranks its models first; fewer extra words first; limit', () => {
  assert.deepEqual(ids('toyota'), ['toyota-corolla', 'toyota-corolla-touring-sports']);
  assert.equal(ids('c')[0], 'citroen-c3', 'make starts with c and only two words');
  assert.equal(ids('c', { limit: 2 }).length, 2);
});

test('years newest first; lookup by id', () => {
  assert.deepEqual(yearsOf(findEntry(index, 'citroen-c3')).slice(0, 3), [2023, 2022, 2021]);
  assert.equal(yearsOf(findEntry(index, 'citroen-c3')).length, 12);
  assert.equal(findEntry(index, 'nope'), null);
});

// Versions (EV_PLAN V3): labels and version → car with the V2 helpers (gap.js).
import { makes, models, versions, versionLabel, versionLabels, carFromVersion, yearsIn, hasFigures, pickerVersions, modelKey } from '../src/model/car.js';
import { defaultNodes } from '../src/model/defaults.js';

const gap = JSON.parse(readFileSync(new URL('../data/catalogue/gap.json', import.meta.url), 'utf8'));
const ref = JSON.parse(readFileSync(new URL('../data/cars/passat_b6_bkc.json', import.meta.url), 'utf8'));
const COLS = ['v', 'pt', 'fuel', 'kW', 'kWe', 'cc', 'body', 'n', 'L100', 'L100Basis', 'wL100', 'wL100Basis',
  'wh', 'whBasis', 'range', 'rangeBasis', 'kg', 'cm', 'em', 'ym'];
const makeData = {
  make: 'Testmake', columns: COLS,
  models: { estate: { name: 'Estate', years: { 2021: [
    ['ice-diesel-77kW-1900-estate', 'ice', 'diesel', 77, null, 1896, 'estate', 40, 5.9, 'nedc', null, null, null, null, null, null, 1500, 477, 'EURO 4', '2021-04'],
    ['phev-petrol-110kW-1400-estate', 'phev', 'petrol', 110, 80, 1395, 'estate', 12, null, null, 1.6, 'wltp', 170, 'wltp', 50, 'wltp', 1650, 477, 'EURO 6 AP', '2021-06'],
    ['bev-158kW-saloon-491km', 'bev', null, 158, null, null, 'saloon', 90, null, null, null, null, 144, 'wltp', 491, 'wltp', 1819, 469, 'AX', '2021-01'],
    ['hev-petrol-73kW-1800-hatchback', 'hev', 'petrol', 73, 53, 1798, 'hatchback', 5, null, null, null, null, null, null, null, null, 1400, 446, null, '2021-02'],
  ] } } },
};
const v = (id) => versions(makeData, 'estate', 2021).find((x) => x.v === id);
const meta = { make: 'Testmake', model: 'Estate', year: 2021 };

test('index: makes and models A–Z', () => {
  assert.deepEqual(makes(index).map((m) => m.make), ['Citroën', 'Kia', 'Škoda', 'Toyota', 'Volkswagen']);
  assert.deepEqual(models(index, 'Toyota').map((m) => m.model), ['Corolla', 'Corolla Touring Sports']);
});

test('versions: most registered first; none for an unknown year', () => {
  assert.deepEqual(versions(makeData, 'estate', 2021).map((x) => x.n), [90, 40, 12, 5]);
  assert.deepEqual(versions(makeData, 'estate', 1999), []);
  assert.deepEqual(versions(makeData, 'nope', 2021), []);
});

test('version labels', () => {
  assert.equal(versionLabel(v('ice-diesel-77kW-1900-estate')), '1.9 diesel 77 kW (105 hp), estate');
  assert.equal(versionLabel(v('phev-petrol-110kW-1400-estate')), 'plug-in hybrid 1.4 petrol 110 kW, 50 km electric, estate');
  assert.equal(versionLabel(v('bev-158kW-saloon-491km')), 'electric 158 kW, 491 km, saloon');
  assert.equal(versionLabel(v('hev-petrol-73kW-1800-hatchback')), 'hybrid 1.8 petrol 73 kW (99 hp), hatchback');
});

test('version list labels: the body only where two versions would read the same (D-133)', () => {
  const list = versions(makeData, 'estate', 2021);
  assert.deepEqual(versionLabels(list), ['electric 158 kW, 491 km', '1.9 diesel 77 kW (105 hp)',
    'plug-in hybrid 1.4 petrol 110 kW, 50 km electric', 'hybrid 1.8 petrol 73 kW (99 hp)']);
  const twin = { ...v('ice-diesel-77kW-1900-estate'), v: 'ice-diesel-77kW-1900-hatchback', body: 'hatchback' };
  assert.deepEqual(versionLabels([v('ice-diesel-77kW-1900-estate'), twin]),
    ['1.9 diesel 77 kW (105 hp), estate', '1.9 diesel 77 kW (105 hp), hatchback']);
});

test('fuel car: official + 15 %, length, wear placeholder tagged', () => {
  const c = carFromVersion(v('ice-diesel-77kW-1900-estate'), meta, ref, gap);
  assert.equal(c.powertrain, 'ice');
  assert.equal(c.consumption.value, 6.8); // 5.9 × 1.15
  assert.equal(c.consumption.source.kind, 'assumption');
  assert.equal(c.consumption.source.ref, 'rdw-open-data');
  assert.equal(c.lengthM.value, 4.77);
  assert.equal(c.wear.interim.partsPerKm.source.kind, 'placeholder');
  assert.equal(c.wearPending, true);
  assert.equal(c.consumptionPending, false);
  const nodes = defaultNodes(c, JSON.parse(readFileSync(new URL('../data/countries/no.json', import.meta.url), 'utf8')));
  assert.equal(nodes.consumptionL100.value, 6.8);
  // Ownership (D-137, D-166): the reference car's km per year and insurance are its owner's, so both start empty.
  assert.equal(nodes.annualKm.value, null);
  assert.equal(nodes.annualKm.source.kind, 'missing');
  assert.equal(nodes.insurancePerYear.value, null);
  assert.equal(nodes.insurancePerYear.source.kind, 'missing');
});

test('electric car: kWh/100 km per season and battery from the V2 helpers', () => {
  const c = carFromVersion(v('bev-158kW-saloon-491km'), meta, ref, gap);
  assert.equal(c.powertrain, 'bev');
  assert.equal(c.fuel, null);
  assert.equal(c.consumption, null);
  assert.equal(c.electric.kwh100.summer.value, 15.1); // V2 check: 144 Wh/km
  assert.equal(c.electric.kwh100.winter.value, 19.4);
  assert.equal(c.electric.batteryKwh.value, 70.7); // 491 km × 14.4 kWh/100 km
  assert.equal(c.electricPending, false);
});

test('plug-in hybrid: empty-battery figure by the UF, plus the gap', () => {
  const c = carFromVersion(v('phev-petrol-110kW-1400-estate'), meta, ref, gap);
  assert.equal(c.consumption.value, 7.5); // V2 check: 1.6 L weighted over 50 km → 6.5 L empty → 7.5 with the gap
  assert.match(c.consumption.source.text, /A-43/);
  // 170 Wh/km weighted over 50 km: battery only 17.0 ÷ UF(50 km) = 22.5 kWh/100 km (A-44)
  assert.equal(c.electric.kwh100.summer.value, 23.6); // 22.5 × 1.05
  assert.equal(c.electric.batteryKwh.value, 11.3); // 50 km × 22.5
  assert.match(c.electric.batteryKwh.source.text, /A-44/);
});

test('a missing figure stays missing: the placeholder, tagged, never invented', () => {
  const c = carFromVersion(v('hev-petrol-73kW-1800-hatchback'), meta, ref, gap);
  assert.equal(c.consumptionPending, true);
  assert.equal(c.consumption.source.kind, 'placeholder');
  const bev = carFromVersion({ ...v('bev-158kW-saloon-491km'), wh: null }, meta, ref, gap);
  assert.equal(bev.electric.kwh100, null);
  assert.equal(bev.electric.batteryKwh, null);
  assert.equal(bev.electricPending, true);
});

// The selector (EV_PLAN V6, D-128).
test('selector: years that exist, newest first; versions without figures last', () => {
  const gappy = { ...makeData, models: { ...makeData.models, odd: { name: 'Odd', years: { 2019: [], 2017: [], 2021: [] } } } };
  assert.deepEqual(yearsIn(gappy, 'odd'), [2021, 2019, 2017]);
  assert.deepEqual(yearsIn(gappy, 'nope'), []);
  assert.deepEqual(pickerVersions(makeData, 'estate', 2021).map((x) => x.n), [90, 40, 12, 5], 'the HEV (no figure) last');
  const noWh = { ...makeData, models: { estate: { name: 'Estate', years: { 2021: makeData.models.estate.years[2021]
    .map((r) => (r[1] === 'bev' ? r.map((x, i) => (COLS[i] === 'wh' ? null : x)) : r)) } } } };
  assert.deepEqual(pickerVersions(noWh, 'estate', 2021).map((x) => x.pt), ['ice', 'phev', 'bev', 'hev']);
});

test('hasFigures matches carFromVersion\'s pending flags (real catalogue, three makes)', () => {
  for (const f of ['tesla', 'toyota', 'volkswagen']) {
    const d = JSON.parse(readFileSync(new URL(`../data/catalogue/makes/${f}.json`, import.meta.url), 'utf8'));
    for (const [id, m] of Object.entries(d.models)) {
      for (const y of Object.keys(m.years)) {
        for (const x of versions(d, id, y)) {
          const c = carFromVersion(x, { make: d.make, model: m.name, year: +y }, ref, gap);
          assert.equal(hasFigures(x), !(c.consumptionPending || c.electricPending), `${f} ${id} ${y} ${x.v}`);
        }
      }
    }
  }
});

test('modelKey: every index entry names a model of its make file', () => {
  const idx = JSON.parse(readFileSync(new URL('../data/catalogue/index.json', import.meta.url), 'utf8'));
  const files = new Map();
  for (const e of indexEntries(idx)) {
    if (!files.has(e.makeFile)) files.set(e.makeFile, JSON.parse(readFileSync(new URL(`../data/catalogue/makes/${e.makeFile}`, import.meta.url), 'utf8')));
    assert.equal(files.get(e.makeFile).models[modelKey(e)]?.name, e.model, e.id);
  }
  assert.equal(modelKey({ id: 'alfa-romeo-giulia', makeFile: 'alfa-romeo.json' }), 'giulia');
});
