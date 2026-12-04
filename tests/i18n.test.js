// D-009: every language file carries exactly the same keys and the same {placeholders}.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PARAMS } from '../src/model/defaults.js';

const load = (l) => JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'));
const langs = { en: load('en'), nb: load('nb'), es: load('es') };
const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('all languages have the same keys and placeholders as English', () => {
  const ref = langs.en;
  for (const [l, s] of Object.entries(langs)) {
    assert.deepEqual(Object.keys(s).sort(), Object.keys(ref).sort(), `${l}: key set differs`);
    for (const k of Object.keys(ref)) assert.equal(vars(s[k]), vars(ref[k]), `${l}.${k}: placeholders differ`);
  }
});

test('every parameter has a label', () => {
  for (const p of PARAMS) assert.ok(langs.en[`param.${p.key}`], `missing param.${p.key}`);
});

test('every literal key the UI asks for exists', async () => {
  const { readdirSync } = await import('node:fs');
  const dir = new URL('../src/ui/', import.meta.url);
  const code = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const used = new Set([...code.matchAll(/\bt\('([a-z][\w.]*)'/g)].map((m) => m[1]));
  used.delete('key'); // doc-comment example in format.js
  for (const k of used) assert.ok(k in langs.en, `UI uses missing key ${k}`);
});
