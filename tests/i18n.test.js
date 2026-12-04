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
