import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PROJECT_TABLES, ROUTE_DATA_FILES, loadRouteData } from '../src/route/data.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));

test('PROJECT_TABLES lists every city toll table in data/tolls/projects/', () => {
  const onDisk = readdirSync(new URL('data/tolls/projects/', ROOT))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace(/\.json$/, ''))
    .sort();
  assert.deepEqual([...PROJECT_TABLES].sort(), onDisk);
});

test('loadRouteData returns what priceRoute expects', async () => {
  const data = await loadRouteData({ readJson });
  assert.ok(Array.isArray(data.stations) && data.stations.length >= 440);
  assert.equal(data.tables.length, PROJECT_TABLES.length);
  const crossings = readJson('data/ferries/crossings.json').crossings.length + readJson('data/ferries/manual.json').crossings.length;
  assert.equal(data.crossings.length, crossings);
  assert.equal(typeof data.inNorway, 'function');
  assert.equal(data.inNorway([10.75, 59.91]), true); // Oslo
  assert.equal(data.inNorway([11.97, 57.71]), false); // Gothenburg
});

test('loadRouteData reads only the listed files', async () => {
  const seen = [];
  await loadRouteData({ readJson: (p) => (seen.push(p), readJson(p)) });
  const expected = [ROUTE_DATA_FILES.stations, ...ROUTE_DATA_FILES.tables, ...ROUTE_DATA_FILES.crossings, ROUTE_DATA_FILES.border];
  assert.deepEqual(seen.sort(), expected.sort());
});
