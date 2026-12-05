// Car catalogue search (the picker's autocomplete) over the W3 index format.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchIndex, yearsOf, findEntry, fold } from '../src/model/car.js';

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
