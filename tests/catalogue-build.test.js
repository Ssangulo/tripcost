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
