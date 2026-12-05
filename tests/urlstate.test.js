// Links: inputs ⇄ query string, incl. pre-D-067 links that carried `season=winter`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARAMS, defaultNodes } from '../src/model/defaults.js';
import { valuesFromQuery, writeValues, changedKeys } from '../src/ui/urlstate.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const car = read('data/cars/passat_b6_bkc.json');
const country = read('data/countries/no.json');
const nodes = defaultNodes(car, country);
const q = (s) => new URLSearchParams(s);

test('no parameters: every input at its default, nothing written back', () => {
  const v = valuesFromQuery(q(''), PARAMS, nodes, car);
  for (const p of PARAMS) assert.equal(v[p.key], nodes[p.key].value, p.key);
  assert.equal(writeValues(q(''), PARAMS, nodes, v).toString(), '');
  assert.deepEqual(changedKeys(PARAMS, nodes, v), []);
});

test('an old season=winter link opens at the car\'s winter consumption and is rewritten without season', () => {
  const v = valuesFromQuery(q('season=winter&distanceKm=320'), PARAMS, nodes, car);
  assert.equal(v.consumptionL100, car.context.consumptionWinter.value);
  assert.equal(v.distanceKm, 320);
  const out = writeValues(q(''), PARAMS, nodes, v);
  assert.equal(out.get('consumptionL100'), String(car.context.consumptionWinter.value));
  assert.equal(out.has('season'), false);
  assert.deepEqual(changedKeys(PARAMS, nodes, v), ['distanceKm', 'consumptionL100']);
});

test('a link that sets consumption itself wins over season=winter; season=summer is ignored', () => {
  assert.equal(valuesFromQuery(q('season=winter&consumptionL100=7.2'), PARAMS, nodes, car).consumptionL100, 7.2);
  assert.equal(valuesFromQuery(q('season=summer'), PARAMS, nodes, car).consumptionL100, nodes.consumptionL100.value);
});

test('bools, bad numbers and empty values', () => {
  const v = valuesFromQuery(q('diy=1&roundTrip=0&tolls=abc&parking=-5&ferries='), PARAMS, nodes, car);
  assert.equal(v.diy, true);
  assert.equal(v.roundTrip, false);
  assert.equal(v.tolls, nodes.tolls.value);
  assert.equal(v.parking, nodes.parking.value);
  assert.equal(v.ferries, nodes.ferries.value);
  assert.equal(writeValues(q(''), PARAMS, nodes, v).get('diy'), '1');
});
