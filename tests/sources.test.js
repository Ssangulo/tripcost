import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../scripts/sources.mjs';

test('docs/SOURCES.md is up to date with data/ (run: node scripts/sources.mjs)', () => {
  const file = readFileSync(new URL('../docs/SOURCES.md', import.meta.url), 'utf8');
  assert.equal(file, render());
});
