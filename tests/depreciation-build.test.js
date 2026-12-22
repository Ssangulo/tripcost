// The used-car guide parser and the curve derivation (D-164). Every page here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePage, parseNewPrices } from '../scripts/lib/bol.mjs';
import { deriveCurves, guessGroup, matchRow, catalogueOf, falling, fillGaps, GROUPS } from '../scripts/lib/depreciation-build.mjs';
import { listPrice } from '../scripts/lib/catalogue.mjs';

const word = (x, y, t) => `<word xMin="${x - 5}" yMin="${y - 3}" xMax="${x + 5}" yMax="${y + 3}">${t}</word>`;
const YEARS = [2025, 2024, 2023, 2022, 2021, 2020];
const colX = (i) => 355 + 28 * i;
const page = (rows, title = ['VW', 'Testo', '12']) => [
  ...title.map((t, i) => word(590 + 30 * i, 8, t)),
  ...YEARS.map((y, i) => word(colX(i), 41, y)),
  ...[['vekt', 188], ['hk', 215], ['co2', 247], ['ccm', 277], ['ut', 303], ['inn', 329]].map(([t, x]) => word(x, 88, t)),
  ...rows.flatMap((r, i) => r.map(([x, t]) => word(x, 100 + 8 * i, t))),
].join('\n');
const spec = (kg, hk, co2, cc, inn) => [[188, kg], [215, hk], [247, co2], [277, cc], [329, inn]];

test('a guide page: prices land in their model-year column, equipment lines are left out', () => {
  const p = parsePage(page([
    [[30, 'Testo'], [70, '1.5'], [90, 'TSI'], ...spec('1.300', '150', '120/118', '1.498', '02.20'), [colX(1) + 3, '300'], [colX(2) - 4, '270']],
    [[90, 'TDI'], ...spec('1.400', '150/140', '110', '1.968', '02.20'), [colX(0), '1.050'], [colX(1), '900']],
    [[20, '+'], [60, 'Skinn'], [colX(1), '9']],
  ]));
  assert.equal(p.title, 'VW Testo');
  assert.equal(p.rows.length, 2);
  assert.deepEqual(p.rows[0].values, { 2024: 300, 2023: 270 });
  assert.deepEqual([p.rows[0].kg, p.rows[0].hk, p.rows[0].cc, p.rows[0].inn], [1300, 150, 1498, '02.20']);
  assert.deepEqual(p.rows[1].values, { 2025: 1050, 2024: 900 });
  assert.equal(p.rows[1].model, 'Testo');
  assert.equal(p.lost, 0);
});

test('the new-price list: fuel group, power whichever way round, vans left out', () => {
  const r = parseNewPrices([
    'Testo 1,5 150hk aut           B    SUV   5    5     4/1498   150/110    F   7A   4382   1320   6,7    155    26       416 000',
    'Testo 1,5D aut                D    SUV   5    5     4/1499   77/105     F   7A   4382   1295   4,7    121    26       328 000',
    'Testo E Long                  E    SUV   5    5     na/na    514/378   Alle   1A   4790   1989   0,0     0    0,0    1 121 010',
    'Testo Cargo                   D    KAS   4    3     4/1996   170/125   Fora   8A   4790   1902   7,7    206   12,6     680 000',
  ].join('\n'));
  assert.deepEqual(r.map((x) => [x.group, x.cc, x.hk, x.kg, x.price]),
    [['petrol', 1498, 150, 1320, 416000], ['diesel', 1499, 105, 1295, 328000], ['bev', 0, 514, 1989, 1121010]]);
});

test('fuel group from the guide row itself', () => {
  const g = (name, co2, cc) => guessGroup({ title: 'Testo', name, co2, cc });
  assert.equal(g('Long Range', '0', 0), 'bev');
  assert.equal(g('1.4 GTE', '/41', 1395), 'phev');
  assert.equal(g('1.8 Hybrid', '92', 1798), 'hev');
  assert.equal(g('2.0 TDI Highline', '119', 1968), 'diesel');
  assert.equal(g('1.4 TSI Highline', '124/118', 1390), 'petrol');
});

const COLS = ['v', 'pt', 'fuel', 'kW', 'cc', 'n', 'kg', 'eur'];
const makes = { 'volkswagen.json': { make: 'Volkswagen', columns: COLS, models: {
  testo: { name: 'Testo', years: Object.fromEntries(YEARS.concat(2019).map((y) => [y, [['a', 'ice', 'petrol', 110, 1498, 90, 1290, 30000], ['b', 'ice', 'diesel', 110, 1968, 40, 1390, null]]])) } } } };

test('a guide row finds its catalogue version by model, power, engine and mass', () => {
  const cat = catalogueOf(makes);
  const row = { title: 'VW Testo', model: 'Testo', name: 'Testo 1.5 TSI', kg: 1300, hk: 150, co2: '120', cc: 1498 };
  assert.deepEqual(matchRow(row, 'Volkswagen', 2023, cat), { group: 'petrol', n: 90, eur: 30000 });
  assert.equal(matchRow({ ...row, hk: 200 }, 'Volkswagen', 2023, cat), null);
  assert.equal(matchRow(row, 'Volkswagen', 2010, cat), null);
});

test('curves from invented guides: the loss and the value level come back', () => {
  // 14 variants (told apart by mass), 10 % a year, worth 9 NOK per euro when a year old.
  const guide = (y) => ({ lost: 0, pages: 1, rows: Array.from({ length: 14 }, (_, i) => ({
    title: 'VW Testo', model: 'Testo', name: 'Testo 1.5 TSI', kg: 1250 + i, hk: 150, co2: '120', cc: 1498, inn: '01.19',
    values: Object.fromEntries([0, 1, 2, 3].map((a) => [y - a, 270 * 0.9 ** a])) })) });
  const guides = Object.fromEntries([2019, 2020, 2021, 2022, 2023, 2024, 2025].map((y) => [y, guide(y)]));
  const { data } = deriveCurves({ guides, news: {}, makes, classes: { bands: [{ id: 'S', maxKg: 1150 }, { id: 'M', minKg: 1150 }] } });
  assert.ok(Math.abs(data.groups.petrol.keep[2] - 0.9) < 0.002);
  assert.equal(data.groups.petrol.nokPerEur[0], 9);
  assert.equal(data.groups.petrol.nokPerEur[1], 8.1);
});

test('falling() never rises and keeps gaps; listPrice needs half the cars', () => {
  assert.deepEqual(falling([5, 3, 4, null, 1], [1, 1, 1, 1, 1]), [5, 3.5, 3.5, null, 1]);
  assert.equal(listPrice([{ eur: 20010 }, { eur: 20100 }, {}]), 20050);
  assert.equal(listPrice([{ eur: 80000 }, {}, {}]), null);
  assert.equal(typeof fillGaps, 'function');
});

const data = JSON.parse(readFileSync(new URL('../data/depreciation.json', import.meta.url), 'utf8'));

test('data/depreciation.json: complete, plausible, never rising with age', () => {
  for (const g of GROUPS) {
    const x = data.groups[g];
    assert.equal(x.nokPerEur.length, 16);
    for (const f of ['keep', 'keepLow', 'keepHigh']) assert.equal(x[f].length, 21, `${g}.${f}`);
    x.keep.forEach((k, a) => assert.ok(k > 0.75 && k < 0.97 && x.keepLow[a] <= k && x.keepHigh[a] >= k, `${g} age ${a}: ${k}`));
    for (const [name, xs] of [['nokPerEur', x.nokPerEur], ...Object.entries(data.typical[g])]) {
      xs.forEach((v, a) => assert.ok(v > 0 && (a === 0 || v <= xs[a - 1]), `${g} ${name} age ${a}`));
    }
  }
});

test('only statistics are published: no car, make or variant from the guide (D-164)', () => {
  const names = JSON.parse(readFileSync(new URL('../data/catalogue/index.json', import.meta.url), 'utf8')).rows.map((r) => r[1].toLowerCase());
  const text = JSON.stringify({ groups: data.groups, typical: data.typical }).toLowerCase();
  for (const m of new Set(names)) if (m.length > 3) assert.ok(!text.includes(m), m);
  assert.deepEqual(Object.keys(data.typical.petrol), ['S', 'M', 'L', 'XL']);
});
