// D-162: what a badge says. Every sourced input of every kind of car has a short explanation in all
// three languages, with its figures filled in, and none of the project's internal record shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PARAMS, defaultNodes } from '../src/model/defaults.js';
import { carFromVersion, blankCar } from '../src/model/car.js';
import { carFromPlate } from '../src/model/plate.js';
import { useStrings, setLocale } from '../src/ui/format.js';
import { noteKey, noteText } from '../src/ui/notes.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const json = (p) => JSON.parse(read(p));
const ref = json('data/cars/passat_b6_bkc.json');
const no = json('data/countries/no.json');
const gap = json('data/catalogue/gap.json');
const arch = Object.fromEntries(['classes', 'chassis', 'powertrain'].map((k) => [k, json(`data/archetypes/${k}.json`)]));
const classes = arch.classes;
const dep = { curves: json('data/depreciation.json'), classes, thisYear: 2026 };
const LANGS = { en: 'en-GB', nb: 'nb-NO', es: 'es-ES' };
const strings = Object.fromEntries(Object.keys(LANGS).map((l) => [l, json(`src/i18n/${l}.json`)]));

// Words of the project's own record: names, assumption and decision ids, files, phases.
const INTERNAL = /daniel|\b[AD]-\d{2,3}\b|\.md\b|docs\/|\bphase\b|component table|archetype|\{\w+\}|undefined|NaN|null/i;

const meta = { make: 'X', model: 'Y', year: 2020, id: 'z' };
const V = {
  petrol: { pt: 'ice', fuel: 'petrol', L100: 5, L100Basis: 'wltp', n: 10, kg: 1000 },
  hev: { pt: 'hev', fuel: 'petrol', L100: 4.1, L100Basis: 'nedc', n: 10, kg: 1300 },
  phev: { pt: 'phev', fuel: 'petrol', wL100: 1.5, wL100Basis: 'wltp', wh: 150, whBasis: 'wltp', range: 60, rangeBasis: 'wltp', n: 9, kg: 1800 },
  bev: { pt: 'bev', wh: 160, whBasis: 'wltp', range: 400, rangeBasis: 'wltp', n: 5, kg: 1900 },
  bevNedc: { pt: 'bev', wh: 130, whBasis: 'nedc', range: 300, rangeBasis: 'nedc', n: 5, kg: 1500 },
  noFuelFigure: { pt: 'ice', fuel: 'diesel', n: 1 },
  noElectricFigure: { pt: 'bev', n: 1 },
};
const cars = {
  reference: ref,
  none: blankCar(ref),
  noTables: carFromVersion(V.petrol, meta, ref, gap),
  priced: carFromVersion({ ...V.petrol, eur: 25000 }, meta, ref, gap, arch, dep),
  unpriced: carFromVersion(V.petrol, meta, ref, gap, arch, dep),
  ...Object.fromEntries(Object.entries(V).map(([k, v]) => [k, carFromVersion(v, meta, ref, gap, arch)])),
  ...Object.fromEntries(['passat-bkc', 'bev-nedc', 'bev-wltp', 'hev', 'phev'].map((f) => [`plate ${f}`, carFromPlate(json(`tests/fixtures/plate/${f}.json`), ref, gap, arch)])),
};

test('every badge opens a filled-in explanation in the page language, without internal notes', () => {
  const used = new Set();
  for (const [lang, locale] of Object.entries(LANGS)) {
    useStrings(strings[lang]);
    setLocale(locale, 'NOK');
    for (const [name, car] of Object.entries(cars)) {
      for (const season of ['summer', 'winter']) {
        const nodes = defaultNodes(car, no, { season });
        for (const p of PARAMS) {
          const n = nodes[p.key];
          if (p.type || n.source.kind === 'example' || !p.powertrains.includes(car.powertrain ?? 'ice')) continue;
          const at = `${lang} ${name} ${season} ${p.key} (${n.source.kind})`;
          const text = noteText(p.key, n, (v) => String(v));
          assert.ok(text.length > 15, `${at}: no explanation`);
          assert.doesNotMatch(text, INTERNAL, `${at}: ${text}`);
          used.add(noteKey(p.key, n));
        }
      }
    }
  }
  const spare = Object.keys(strings.en).filter((k) => k.startsWith('src.') && !k.startsWith('src.register.') && !used.has(k));
  assert.deepEqual(spare, [], 'explanations no input uses');
});

test('the page never shows a data node\'s internal text, and no page string carries internal notes', () => {
  for (const f of readdirSync(new URL('../src/ui/', import.meta.url)).filter((x) => x.endsWith('.js'))) {
    assert.doesNotMatch(read(`src/ui/${f}`), /source\.text|daniel/i, f);
  }
  for (const [lang, s] of Object.entries(strings)) {
    for (const [k, v] of Object.entries(s)) assert.doesNotMatch(v, /daniel|\b[AD]-\d{2,3}\b|\.md\b|docs\//i, `${lang} ${k}`);
  }
});

test('no data file, page or generated source list names a person', () => {
  const files = readdirSync(new URL('../data/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.json') && !/^catalogue\/makes/.test(f)).map((f) => `data/${f}`);
  const pages = ['index.html', 'en/index.html', 'es/index.html', 'docs/SOURCES.md', 'docs/METHODS.md',
    ...['guide', 'en/guide'].flatMap((d) => readdirSync(new URL(`../${d}/`, import.meta.url)).map((g) => `${d}/${g}/index.html`))];
  for (const f of [...files, ...pages]) assert.doesNotMatch(read(f), /daniel/i, f);
  for (const f of pages.filter((x) => x.endsWith('.html'))) assert.doesNotMatch(read(f), /ASSUMPTIONS\.md/, f);
});
