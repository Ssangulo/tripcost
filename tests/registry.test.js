// Source registry (D-078): complete entries, every source.ref resolves, README block fresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { renderReadme } from '../scripts/sources.mjs';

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
