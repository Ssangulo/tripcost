// Every estimate in data/ (cars, countries, archetypes) must point to an entry in docs/ASSUMPTIONS.md, and every cited id must exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { carFiles } from '../scripts/sources.mjs';

const root = new URL('../', import.meta.url);
const register = readFileSync(new URL('docs/ASSUMPTIONS.md', root), 'utf8');
const known = new Set([...register.matchAll(/^### (A-\d{2})\b/gm)].map((m) => m[1]));

function* nodes(obj, path) {
  if (obj && typeof obj === 'object' && 'value' in obj) { yield [path, obj]; return; }
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) yield* nodes(v, `${path}.${k}`);
}

const jsonIn = (dir) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith('.json')).map((f) => `${dir}${f}`);
for (const file of [...carFiles(), ...jsonIn('data/countries/'), ...jsonIn('data/archetypes/')]) {
  const data = JSON.parse(readFileSync(new URL(file, root), 'utf8'));
  test(`${file}: assumption ids resolve`, () => {
    for (const [path, n] of nodes(data, file)) {
      const ids = [...n.source.text.matchAll(/\[(A-\d{2})\]/g)].map((m) => m[1]);
      for (const id of ids) assert.ok(known.has(id), `${path} cites ${id}, missing from docs/ASSUMPTIONS.md`);
      if (['assumption', 'placeholder'].includes(n.source.kind)) assert.ok(ids.length, `${path}: estimate without an [A-xx] id`);
    }
  });
}
