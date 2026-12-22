// Source registry (D-078): complete entries, every source.ref resolves, README block fresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { renderReadme, syncedRegistry } from '../scripts/sources.mjs';
import { fingerprints, freshness } from '../scripts/lib/freshness.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const reg = read('data/sources.json').sources;
const ids = new Set(reg.map((s) => s.id));

test('every registry entry is complete and has a unique id', () => {
  assert.equal(ids.size, reg.length, 'duplicate id');
  for (const s of reg) {
    for (const f of ['id', 'title', 'publisher', 'url', 'licence', 'attribution', 'retrieved', 'status', 'usedFor']) {
      assert.ok(s[f], `${s.id}: ${f} missing`);
    }
    assert.match(s.status, /^(used|planned|not used)$/, s.id);
    assert.match(s.retrieved, /^\d{4}-\d{2}-\d{2}$/, s.id);
    assert.ok(Array.isArray(s.files), `${s.id}: files must be a list`);
    new URL(s.url); // throws on a malformed link
    if (s.status === 'used') {
      for (const f of s.files) assert.ok(existsSync(new URL(f, root)), `${s.id}: ${f} does not exist`);
    }
  }
});

test('every source.ref in data/ points to a registry entry', () => {
  const dirs = ['data/cars/', 'data/countries/', 'data/archetypes/', 'data/catalogue/'];
  const files = dirs.flatMap((d) => (existsSync(new URL(d, root))
    ? readdirSync(new URL(d, root)).filter((f) => f.endsWith('.json')).map((f) => d + f) : []));
  let refs = 0;
  const walk = (node, path) => {
    if (!node || typeof node !== 'object') return;
    if (node.source?.ref) { refs++; assert.ok(ids.has(node.source.ref), `${path}: unknown ref ${node.source.ref}`); }
    for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
  };
  for (const f of files) walk(read(f), f);
  assert.ok(refs > 0, 'no refs found at all');
});

test('the README source block is up to date (run: node scripts/sources.mjs)', () => {
  const text = readFileSync(new URL('README.md', root), 'utf8');
  assert.equal(text, renderReadme(text));
});

test('built datasets: checked/changed in the registry match the dataset files (run: node scripts/sources.mjs)', () => {
  const file = read('data/sources.json');
  assert.deepEqual(file, syncedRegistry(file));
  const withDataset = reg.filter((s) => s.dataset);
  assert.deepEqual(withDataset.map((s) => s.id).sort(), ['autopass-ferje', 'norges-bank-exr', 'nvdb-45', 'nvdb-770-64', 'ssb-09654']);
  for (const s of withDataset) {
    assert.match(s.checked, /^\d{4}-\d{2}-\d{2}$/, s.id);
    assert.match(s.changed, /^\d{4}-\d{2}-\d{2}$/, s.id);
    assert.ok(s.changed <= s.checked, `${s.id}: changed ${s.changed} after checked ${s.checked}`);
  }
});

test('freshness: same prices keep the old changed date; new prices, a first build or an undated file take today', () => {
  const d = { crossings: [{ id: 'a', free: false, prices: { AP1: { full: 81 } }, validFrom: '2025-12-21', validTo: '2027-01-01' }] };
  const slid = { crossings: [{ ...d.crossings[0], validFrom: '2025-12-28', validTo: '2028-01-01' }] };
  const moved = { crossings: [{ ...d.crossings[0], prices: { AP1: { full: 85 } } }] };
  const fp = fingerprints.ferryPrices;
  const prev = { checked: '2026-12-21', changed: '2026-12-04' };
  // The API window slides: validity dates move, prices do not → not a change.
  assert.deepEqual(freshness(prev, fp(d), fp(slid), '2026-12-28'), { checked: '2026-12-28', changed: '2026-12-04' });
  assert.deepEqual(freshness(prev, fp(d), fp(moved), '2026-12-28'), { checked: '2026-12-28', changed: '2026-12-28' });
  assert.deepEqual(freshness(null, null, fp(d), '2026-12-28'), { checked: '2026-12-28', changed: '2026-12-28' });
  assert.deepEqual(freshness({ date: '2026-12-21' }, fp(d), fp(d), '2026-12-28'), { checked: '2026-12-28', changed: '2026-12-28' });
  // A known next period counts as a price change.
  const next = { crossings: [{ ...d.crossings[0], nextPeriods: [{ validFrom: '2027-01-01', prices: { AP1: { full: 90 } } }] }] };
  assert.notEqual(fp(d), fp(next));
  // Tolls: a new price period is a change; the build date is not part of the fingerprint.
  const t = { source: { date: '2026-12-04' }, stations: [{ id: 1, validFrom: '2026-01-01', prices: { small: 38 }, rush: null }] };
  assert.equal(fingerprints.tolls(t), fingerprints.tolls({ ...t, source: { date: '2026-12-28' } }));
  assert.notEqual(fingerprints.tolls(t), fingerprints.tolls({ stations: [...t.stations, { id: 1, validFrom: '2027-01-01', prices: { small: 40 } }] }));
});
