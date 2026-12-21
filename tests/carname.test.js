// D-068: the interface never names the reference car. Only the user's own pick may appear, and
// that comes from the catalogue at run time, never from a string in the page or the i18n files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const NAME = /passat|\bbkc\b|volkswagen|\bvw\b/i;

test('no i18n string names the reference car', () => {
  for (const f of readdirSync(new URL('src/i18n/', root)).filter((x) => x.endsWith('.json'))) {
    const strings = JSON.parse(readFileSync(new URL(`src/i18n/${f}`, root), 'utf8'));
    for (const [k, v] of Object.entries(strings)) assert.doesNotMatch(v, NAME, `${f} ${k}`);
  }
});

test('the pages and the UI modules never name the reference car', () => {
  const guides = ['guide', 'en/guide'].flatMap((d) => readdirSync(new URL(`${d}/`, root)).map((g) => `${d}/${g}/index.html`));
  assert.ok(guides.length >= 6, 'the guide pages (T10)');
  for (const page of ['index.html', 'en/index.html', 'es/index.html', 'scripts/page.template.html', 'scripts/guide.template.html', 'scripts/guides/content.mjs', ...guides]) {
    assert.doesNotMatch(readFileSync(new URL(page, root), 'utf8'), NAME, page);
  }
  for (const f of readdirSync(new URL('src/ui/', root)).filter((x) => x.endsWith('.js'))) {
    const code = readFileSync(new URL(`src/ui/${f}`, root), 'utf8')
      .replace(/data\/cars\/[a-z0-9_]+\.json/g, ''); // the preset's file path is not shown to users
    assert.doesNotMatch(code, NAME, `src/ui/${f}`);
  }
});

test('the UI never reads car.name (the reference car\'s name lives only in data/ and docs/)', () => {
  for (const f of readdirSync(new URL('src/ui/', root)).filter((x) => x.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(new URL(`src/ui/${f}`, root), 'utf8'), /\bcar\.name\b/, `src/ui/${f}`);
  }
});
