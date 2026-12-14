// RDW → plate-free car records (EV_PLAN V3a): CSV parsing, paging, join, powertrain, record shape.
// Made-up plates and figures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsvLine, rowOf, pageTail, mergeJoin, classify, carRecord, compact, VEHICLE_COLS, FUEL_COLS,
} from '../scripts/lib/rdw.mjs';

const fuelRow = (kenteken, nr, name, extra = {}) => ({
  ...Object.fromEntries(FUEL_COLS.map((c) => [c, ''])),
  kenteken, brandstof_volgnummer: String(nr), brandstof_omschrijving: name, ...extra,
});
const vehicle = (kenteken, extra = {}) => ({
  ...Object.fromEntries(VEHICLE_COLS.map((c) => [c, ''])),
  kenteken, merk: 'TESTMERK', handelsbenaming: 'MODEL X1', datum_eerste_toelating: '20060315', ...extra,
});
const collect = async (it) => { const out = []; for await (const x of it) out.push(x); return out; };

test('CSV: quoted fields, commas and quotes inside, empty fields', () => {
  assert.deepEqual(parseCsvLine('"AA00AA","1.4, TSI","say ""hi""","",""'), ['AA00AA', '1.4, TSI', 'say "hi"', '', '']);
  assert.deepEqual(parseCsvLine('"x"'), ['x']);
  assert.deepEqual(parseCsvLine('a,,b'), ['a', '', 'b']);
  assert.throws(() => parseCsvLine('"open'));
  assert.deepEqual(rowOf(['a', 'b'], ['1']), { a: '1', b: '' });
});

test('paging: a full page drops its last plate, which the next page fetches whole', () => {
  const rows = ['AA', 'AB', 'AB', 'AC', 'AC'].map((k) => ({ kenteken: k }));
  assert.deepEqual(pageTail(rows, 5), { keep: rows.slice(0, 3), next: 'AB' });
  assert.deepEqual(pageTail(rows.slice(0, 4), 5), { keep: rows.slice(0, 4), next: null }, 'short page: last');
  assert.throws(() => pageTail([{ kenteken: 'ZZ' }, { kenteken: 'ZZ' }], 2), /whole page/);
});

test('join: hybrid rows together, cars without fuel rows kept, other vehicles skipped', async () => {
  const vehicles = [vehicle('AA01'), vehicle('AA03'), vehicle('AA05')];
  const fuels = [fuelRow('AA00', 1, 'Diesel'), fuelRow('AA01', 1, 'Benzine'), fuelRow('AA01', 2, 'Elektriciteit'),
    fuelRow('AA02', 1, 'Diesel'), fuelRow('AA05', 1, 'Elektriciteit'), fuelRow('AA09', 1, 'Benzine')];
  const out = await collect(mergeJoin(vehicles, fuels));
  assert.deepEqual(out.map((x) => [x.vehicle.kenteken, x.fuels.length]), [['AA01', 2], ['AA03', 0], ['AA05', 1]]);
  await assert.rejects(collect(mergeJoin([vehicle('B'), vehicle('A')], [])), /not sorted/);
});

test('powertrain from fuel rows and RDW hybrid class', () => {
  const c = (...rows) => classify(rows);
  assert.deepEqual(c(fuelRow('X', 1, 'Diesel')), { powertrain: 'ice', fuel: 'diesel', unclassed: false });
  assert.equal(c(fuelRow('X', 1, 'Elektriciteit')).powertrain, 'bev');
  assert.deepEqual(c(fuelRow('X', 1, 'Benzine', { klasse_hybride_elektrisch_voertuig: 'OVC-HEV' }),
    fuelRow('X', 2, 'Elektriciteit', { klasse_hybride_elektrisch_voertuig: 'OVC-HEV' })),
  { powertrain: 'phev', fuel: 'petrol', unclassed: false });
  assert.equal(c(fuelRow('X', 1, 'Benzine', { klasse_hybride_elektrisch_voertuig: 'NOVC-HEV' })).powertrain, 'hev');
  assert.deepEqual(c(fuelRow('X', 1, 'Benzine'), fuelRow('X', 2, 'Elektriciteit')),
    { powertrain: 'hev', fuel: 'petrol', unclassed: true }, 'old hybrid without a class');
  assert.equal(c(fuelRow('X', 1, 'Benzine', { brandstofverbruik_gewogen_gecombineerd: '1.9' }),
    fuelRow('X', 2, 'Elektriciteit')).powertrain, 'phev', 'no class but a plug-in figure');
  assert.equal(c(fuelRow('X', 1, 'Benzine'), fuelRow('X', 2, 'LPG')).powertrain, 'other');
  assert.equal(c(fuelRow('X', 1, 'Waterstof', { klasse_hybride_elektrisch_voertuig: 'NOVC-FCHV' })).powertrain, 'other');
  assert.equal(c().powertrain, 'none');
});

test('record: no plate, figures merged across a PHEV\'s rows, zeros are missing', () => {
  const rec = compact(carRecord(vehicle('AA01', { inrichting: 'stationwagen', cilinderinhoud: '1395', massa_ledig_voertuig: '1580', lengte: '477' }), [
    fuelRow('AA01', 1, 'Benzine', { nettomaximumvermogen: '115.00', brandstof_verbruik_gewogen_gecombineerd_wltp: '1.6',
      klasse_hybride_elektrisch_voertuig: 'OVC-HEV', uitlaatemissieniveau: 'EURO 6 AP', actieradius: '0' }),
    fuelRow('AA01', 2, 'Elektriciteit', { netto_max_vermogen_elektrisch: '85.00', actie_radius_extern_opladen_wltp: '62',
      elektrisch_verbruik_extern_opladen_wltp: '171', klasse_hybride_elektrisch_voertuig: 'OVC-HEV' }),
  ]));
  assert.deepEqual(rec, {
    mk: 'TESTMERK', hb: 'MODEL X1', ym: '2006-03', body: 'stationwagen', cc: 1395, kg: 1580, cm: 477,
    pt: 'phev', fuel: 'petrol', kW: 115, kWe: 85, wLw: 1.6, whPw: 171, rngPw: 62, cls: 'OVC-HEV', em: 'EURO 6 AP',
  });
  assert.ok(!JSON.stringify(rec).includes('AA01'), 'the plate never reaches a record');
  const ice = carRecord(vehicle('AA02'), [fuelRow('AA02', 1, 'Diesel', { brandstofverbruik_gecombineerd: '5.90', nettomaximumvermogen: '77.00' })]);
  assert.equal(ice.L100n, 5.9);
  assert.equal(ice.kW, 77);
  assert.equal(ice.L100w, null);
});

// ---------------------------------------------------------------------------------------------
// V3b: names, versions, build (scripts/lib/catalogue.mjs, catalogue-build.mjs) on made-up records.
import { readFileSync } from 'node:fs';
import { makeName, cleanName, familyOf, familyName, bodyOf, versionKey, figure, summarise, tidy, splitByRange } from '../scripts/lib/catalogue.mjs';
import { buildCatalogue, versionId } from '../scripts/lib/catalogue-build.mjs';

const aliases = JSON.parse(readFileSync(new URL('../data/catalogue/aliases.json', import.meta.url), 'utf8'));
const fam = (rdw, hb, counts = {}) => {
  const make = makeName(rdw, aliases);
  const f = familyOf(make, cleanName(rdw, make, hb, aliases), aliases, (p) => counts[p] ?? 0);
  return f && familyName(make, f, aliases);
};

test('makes: display names, merges', () => {
  assert.equal(makeName('VOLKSWAGEN', aliases), 'Volkswagen');
  assert.equal(makeName('BMW I', aliases), 'BMW');
  assert.equal(makeName('CITROEN', aliases), 'Citroën');
  assert.equal(makeName('ALFA ROMEO', aliases), 'Alfa Romeo');
  assert.equal(makeName('SOMEMAKE', aliases), 'Somemake', 'unknown makes are tidied');
  assert.equal(tidy('LAND CRUISER'), 'Land Cruiser');
  assert.equal(tidy('ID.3 C4'), 'ID.3 C4', 'words with digits stay');
});

test('model families: make prefix, engine tokens, per-make rules, type codes', () => {
  assert.equal(fam('TOYOTA', 'TOYOTA YARIS HYBRID'), 'Yaris');
  assert.equal(fam('TOYOTA', 'TOYOTA RAV 4'), 'RAV4');
  assert.equal(fam('VOLKSWAGEN', 'PASSAT; 1.9 TDI'), 'Passat');
  assert.equal(fam('VOLKSWAGEN', 'GOLF 1.4 TSI'), 'Golf');
  assert.equal(fam('VOLKSWAGEN', 'ID.3 PRO'), 'ID.3');
  assert.equal(fam('VOLKSWAGEN', 'E-UP!'), 'up!');
  assert.equal(fam('BMW', '3ER REIHE'), '3 Series');
  assert.equal(fam('BMW', '320D'), '3 Series');
  assert.equal(fam('BMW', 'X1 SDRIVE 18I'), 'X1');
  assert.equal(fam('BMW I', 'I3'), 'i3');
  assert.equal(fam('MERCEDES-BENZ', 'C 180 KOMPRESSOR'), 'C-Class');
  assert.equal(fam('MERCEDES-BENZ', 'GLC 300 E 4MATIC'), 'GLC');
  assert.equal(fam('MERCEDES-BENZ', 'CLA 180'), 'CLA');
  assert.equal(fam('MERCEDES-BENZ', 'ML 350 CDI'), 'M-Class (ML)');
  assert.equal(fam('TESLA', 'MODEL 3'), 'Model 3');
  assert.equal(fam('PEUGEOT', 'PEUGEOT 107'), '107');
  assert.equal(fam('PEUGEOT', 'E-208'), '208');
  assert.equal(fam('VOLKSWAGEN', '113021'), null, 'type code');
  assert.equal(fam('PEUGEOT', '3*NFU*'), null);
});

test('two-word models only when common in their own right, never with a trim word', () => {
  const counts = { COROLLA: 22000, 'COROLLA VERSO': 12000, GOLF: 80000, 'GOLF COMFORTLINE': 900, 'GOLF ODD': 100, ASTRA: 50000, 'ASTRA SPORTS': 9000 };
  assert.equal(fam('TOYOTA', 'TOYOTA COROLLA VERSO', counts), 'Corolla Verso');
  assert.equal(fam('VOLKSWAGEN', 'GOLF COMFORTLINE', counts), 'Golf', 'trim word');
  assert.equal(fam('VOLKSWAGEN', 'GOLF ODD', counts), 'Golf', 'too rare');
  assert.equal(fam('OPEL', 'ASTRA SPORTS TOURER', counts), 'Astra');
});

test('bodies: mapped, unknown kept blank, campers left out', () => {
  assert.equal(bodyOf('stationwagen', aliases), 'estate');
  assert.equal(bodyOf('Sedan', aliases), 'saloon');
  assert.equal(bodyOf('Niet geregistreerd', aliases), '');
  assert.equal(bodyOf('kampeerwagen', aliases), null);
  assert.equal(bodyOf('lijkwagen', aliases), null);
});

test('versions: key, basis by majority, medians', () => {
  const r = { pt: 'ice', fuel: 'diesel', kW: 77, cc: 1896, b: 'estate' };
  assert.equal(versionKey(r), 'ice|diesel|77|1900|estate');
  assert.equal(versionId(versionKey(r)), 'ice-diesel-77kW-1900-estate');
  assert.equal(versionKey({ pt: 'bev', kWe: 158, kW: 5, b: 'saloon', rngw: 491 }), 'bev||158||saloon');
  assert.equal(versionId('bev||158||saloon', 491), 'bev-158kW-saloon-491km');
  assert.deepEqual(figure([{ L100n: 5.9 }, { L100n: 6.1 }, { L100n: 6.0 }], 'L100n', 'L100w'), { value: 6, basis: 'nedc', n: 3 });
  assert.deepEqual(figure([{ L100n: 5.9, L100w: 6.6 }, { L100w: 6.8 }, { L100n: 6.0 }], 'L100n', 'L100w'), { value: 6.7, basis: 'wltp', n: 2 });
  assert.equal(figure([{}, {}], 'L100n', 'L100w'), null);
  const s = summarise([{ pt: 'phev', fuel: 'petrol', kW: 110, kWe: 80, cc: 1395, b: 'estate', wLw: 1.6, rngPw: 60, whPw: 170, kg: 1600, cm: 477, ym: '2021-03' },
    { pt: 'phev', fuel: 'petrol', kW: 110, kWe: 80, cc: 1395, b: 'estate', wLw: 1.8, rngPw: 58, whPw: 180, kg: 1620, cm: 477, ym: '2021-03' }]);
  assert.deepEqual([s.wL100, s.range, s.wh, s.kg, s.ym], [{ value: 1.7, basis: 'wltp', n: 2 }, { value: 59, basis: 'wltp', n: 2 },
    { value: 175, basis: 'wltp', n: 2 }, 1610, '2021-03']);
});

test('build: groups, minimums, index and make files, no plate anywhere', async () => {
  const car = (o) => ({ mk: 'TOYOTA', hb: 'TOYOTA YARIS', ym: '2015-05', body: 'hatchback', cc: 1329, kg: 1000, cm: 395,
    pt: 'ice', fuel: 'petrol', kW: 73, L100n: 5.0, ...o });
  const recs = [
    ...Array.from({ length: 25 }, () => car({})),
    ...Array.from({ length: 2 }, () => car({ kW: 99 })), // under the version minimum
    ...Array.from({ length: 30 }, () => car({ hb: 'YARIS HYBRID', pt: 'hev', kW: 55, L100n: 3.5 })),
    car({ pt: 'other' }), car({ ym: '1990-01' }), car({ body: 'kampeerwagen' }),
    ...Array.from({ length: 5 }, () => car({ hb: 'TOYOTA RARE' })), // model under 20 cars
  ];
  const cat = await buildCatalogue(() => recs, aliases, { retrieved: '2026-12-14' });
  assert.deepEqual(cat.index.rows, [['toyota-yaris', 'Toyota', 'Yaris', ['petrol'], 2015, 2015, 'toyota.json', ['ice', 'hev']]]);
  const vs = cat.makes['toyota.json'].models.yaris.years['2015'];
  assert.equal(vs.length, 2);
  const cols = cat.makes['toyota.json'].columns;
  const hev = Object.fromEntries(cols.map((c, i) => [c, vs.find((r) => r[1] === 'hev')[i]]));
  assert.deepEqual([hev.v, hev.n, hev.L100, hev.L100Basis, hev.body], ['hev-petrol-55kW-1300-hatchback', 30, 3.5, 'nedc', 'hatchback']);
  assert.equal(cat.stats.dropped['version under 3 cars'], 2);
  assert.equal(cat.stats.dropped['model under 20 cars'], 5);
  assert.equal(cat.stats.dropped['fuel: other'], 1);
  assert.equal(cat.stats.dropped['body: kampeerwagen'], 1);
  assert.match(cat.report, /# Car catalogue: coverage report/);
});

test('a plug-in hybrid without the external-charge range takes the register\'s other range field', () => {
  const s = summarise([{ pt: 'phev', fuel: 'petrol', kW: 110, wLn: 1.7, rngn: 48 }, { pt: 'phev', fuel: 'petrol', kW: 110, wLn: 1.7, rngn: 50 }]);
  assert.deepEqual(s.range, { value: 49, basis: 'nedc', n: 2 });
  assert.equal(versionKey({ pt: 'phev', fuel: 'petrol', kW: 110, cc: 1395, b: 'hatchback', rngn: 48 }), 'phev|petrol|110|1400|hatchback',
    'a range never splits a version: cars without one stay with their twins');
});

test('electric versions split by battery (range clusters); cars without a range join the largest', () => {
  const car = (rngw) => ({ pt: 'bev', kWe: 150, rngw });
  const parts = splitByRange([car(424), car(420), car(549), car(426), car(undefined), car(551)]);
  assert.deepEqual(parts.map((c) => c.map((r) => r.rngw ?? null)), [[420, 424, 426, null], [549, 551]]);
  assert.deepEqual(splitByRange([car(undefined), car(undefined)]).map((c) => c.length), [2]);
});

test('a facelift with a new range is its own version (2023 Model 3: 491 → 513 km)', () => {
  const car = (rngw) => ({ pt: 'bev', kWe: 208, rngw });
  assert.equal(splitByRange([car(491), car(491), car(513), car(513), car(495)]).length, 2);
});
