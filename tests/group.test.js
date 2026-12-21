// The group receipt (Tursum T8, D-139, audit A16): a shared link names no street address by default,
// the panel's group switch and the mini bar's jump are wired, and the people count says who counts.
// The figures themselves are in tests/receipt.test.js (the matrix and the sketch's Stavanger–Bergen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicLabel, encodePlace, decodePlace, writeRouteQuery, readRouteQuery } from '../src/ui/routeview.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

test('publicLabel: a street address keeps its town; a place name stays; coordinates and bare addresses go', () => {
  const cases = {
    'Kongens gate 1, Trondheim': 'Trondheim',
    'Storgata 12-14, Oslo': 'Oslo',
    'Nedre gate 5 B, Bergen': 'Bergen',
    'Rue de Rivoli 12, Paris, France': 'Paris, France',
    '12 Rue de Rivoli, Paris, France': 'Paris, France',
    'Kongens gate 1': '',
    '58.96989, 5.73312': '',
    'Stavanger sentrum': 'Stavanger sentrum',
    'Bergen': 'Bergen',
    'Oslo S': 'Oslo S',
    'E6': 'E6',
    'Hotel Norge, Bergen': 'Hotel Norge, Bergen',
  };
  for (const [label, want] of Object.entries(cases)) assert.equal(publicLabel(label), want, label);
});

test('a private link: the town or the rounded point, never the street; the place still opens', () => {
  const home = { lat: 63.43049, lon: 10.39506, label: 'Kongens gate 1, Trondheim' };
  assert.equal(encodePlace(home), '63.43,10.395,Kongens gate 1, Trondheim', 'the page\'s own URL keeps the label');
  assert.equal(encodePlace(home, { privateLabel: true }), '63.43,10.395,Trondheim');
  const bare = encodePlace({ ...home, label: 'Kongens gate 1' }, { privateLabel: true });
  assert.equal(bare, '63.43,10.395,');
  assert.deepEqual(decodePlace(bare), { lat: 63.43, lon: 10.395, label: '63.43, 10.395' });
  const q = new URLSearchParams();
  writeRouteQuery(q, { from: home, to: { lat: 60.39, lon: 5.32, label: 'Bergen' }, tag: false }, { privatePlaces: true });
  assert.equal(q.get('from'), '63.43,10.395,Trondheim');
  assert.equal(q.get('to'), '60.39,5.32,Bergen');
  assert.equal(readRouteQuery(q).from.label, 'Trondheim');
});

test('the app: the group switch, the basis link key, the share link and the mini bar\'s jump', () => {
  const app = read('src/ui/app.js');
  assert.match(app, /const defaultBasis = \(\) => \(state\.values\.passengers > 1 \? 'expenses' : 'withWear'\);/,
    'a group starts on expenses only (D-139), a solo trip on with tyres and wear (D-008, D-156)');
  assert.match(app, /state\.basis = \{ wear: 'withWear', expenses: 'expenses' \}\[q\.get\('basis'\)\] \?\? null;/, 'old basis=wear links still open');
  assert.match(app, /if \(basisOf\(\) !== defaultBasis\(\)\) q\.set\('basis', basisOf\(\) === 'withWear' \? 'wear' : 'expenses'\);/,
    'a link carries the basis only when it is not the default (D-157)');
  assert.match(app, /route\.writeQuery\(q, \{ privatePlaces \}\)/);
  assert.match(app, /\$\('#mini'\)\.onclick = jumpToReceipt;/);
  assert.match(app, /fold\.hidden = !group;/, 'a group\'s ownership folds away');
  const html = read('index.html');
  assert.match(html, /<button type="button" class="mini" id="mini" inert><\/button>/, 'the mini bar is a button, inert until shown');
  assert.match(html, /<section class="result" id="result" aria-live="polite" tabindex="-1">/, 'the jump can move focus to the panel');
  const dlg = read('src/ui/share.js');
  assert.match(dlg, /const copyFirst = !!opts\.group \|\| !navigator\.share;/, 'a group copies to the chat first');
  assert.match(dlg, /const \{ text, card, url \} = opts\.build\(withPlaces\);/, 'the link follows the places box');
});

test('who counts: the people stepper\'s hint and the group words in en, nb and es', () => {
  const want = {
    en: ['Including the driver', 'Expenses only', 'With tyres and wear', 'Copy to group chat'],
    nb: ['Sjåføren medregnet', 'Kun utlegg', 'Med dekk og slitasje', 'Kopier til gruppechatten'],
    es: ['Conductor incluido', 'Solo gastos', 'Con neumáticos y desgaste', 'Copiar al chat del grupo'],
  };
  for (const [lang, [hint, ex, ww, copy]] of Object.entries(want)) {
    const s = JSON.parse(read(`src/i18n/${lang}.json`));
    assert.equal(s['param.passengers.hint'], hint, lang);
    assert.equal(s['result.basis.expenses'], ex, lang);
    assert.equal(s['result.basis.withWear'], ww, lang);
    assert.equal(s['share.copyGroup'], copy, lang);
  }
  assert.match(read('src/ui/controls.js'), /'aria-describedby': hint\.el\.id/, 'the hint is read with the stepper');
});
