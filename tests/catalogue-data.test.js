// The built catalogue (data/catalogue/, EV_PLAN V3): consistent, small enough, and usable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { indexEntries, searchIndex, versions, carFromVersion, versionLabel } from '../src/model/car.js';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const indexText = readFileSync(new URL('data/catalogue/index.json', root));
const index = JSON.parse(indexText);
const gap = read('data/catalogue/gap.json');
const ref = read('data/cars/passat_b6_bkc.json');
const files = new Map(readdirSync(new URL('data/catalogue/makes/', root)).map((f) => [f, read(`data/catalogue/makes/${f}`)]));

test('index: small, sourced, every row resolves to its make file and years', () => {
  assert.ok(gzipSync(indexText).length < 150_000, 'index under 150 kB gzip (EV_PLAN V3)');
  assert.equal(index.source.ref, 'rdw-open-data');
  for (const e of indexEntries(index)) {
    const m = files.get(e.makeFile);
    assert.ok(m, `${e.id}: ${e.makeFile} missing`);
    const id = e.id.slice(e.makeFile.length - '.json'.length + 1); // "<make slug>-<model id>"
    const model = m.models[id];
    assert.ok(model, `${e.id}: model ${id} not in ${e.makeFile}`);
    const years = Object.keys(model.years).map(Number);
    assert.equal(Math.min(...years), e.yearFrom, e.id);
    assert.equal(Math.max(...years), e.yearTo, e.id);
  }
  assert.equal(files.size, new Set(indexEntries(index).map((e) => e.makeFile)).size, 'no orphan make files');
});

test('version ids are unique within each model-year', () => {
  for (const [f, m] of files) {
    for (const [id, model] of Object.entries(m.models)) {
      for (const [y, rows] of Object.entries(model.years)) {
        assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, `${f} ${id} ${y}`);
      }
    }
  }
});

test('search finds real models', () => {
  assert.equal(searchIndex(index, 'tesla model 3')[0]?.id, 'tesla-model-3');
  assert.equal(searchIndex(index, 'passat')[0]?.id, 'volkswagen-passat');
  assert.ok(searchIndex(index, 'skoda octa').some((e) => e.id === 'skoda-octavia'));
});

test('the reference model\'s version (2006 Passat 1.9 diesel 77 kW estate) builds a car', () => {
  const vw = files.get('volkswagen.json');
  const v = versions(vw, 'passat', 2006).find((x) => x.pt === 'ice' && x.fuel === 'diesel' && x.kW === 77 && x.body === 'estate');
  assert.ok(v, 'version found');
  assert.equal(v.L100Basis, 'nedc');
  assert.ok(v.L100 >= 5.5 && v.L100 <= 6.2, `official ${v.L100} L/100 km near the 5.9 on record`);
  const car = carFromVersion(v, { make: 'Volkswagen', model: 'Passat', year: 2006 }, ref, gap);
  assert.equal(car.consumption.value, Math.round(v.L100 * 1.15 * 10) / 10);
  assert.match(versionLabel(v), /^1\.9 diesel 77 kW \(105 hp\), estate$/);
});

test('a facelift keeps its own figures: Model 3 RWD 2023 (491 km, 144 Wh/km) and 2024 (513 km, 132 Wh/km)', () => {
  const t = files.get('tesla.json');
  const by = (y, km) => versions(t, 'model-3', y).find((x) => x.kW === 208 && x.range === km);
  assert.equal(by(2023, 491)?.wh, 144);
  assert.equal(by(2024, 513)?.wh, 132);
});
