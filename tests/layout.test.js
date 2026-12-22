// Phone-first layout (Tursum T7). Offline: the recorded Stavanger–Bergen route, and the page's own files.
// - D-136: with no car the route cards show no total (as the result panel), but keep the toll and
//   ferry sums; with a car (or own numbers) the card total is the receipt's.
// - The page contract the browser check measured: one settings menu holds language, currency and
//   theme; the whole logo stays on narrow phones; under 960 px the Trip group comes before
//   the result; the passings fold under the cards; a page without WebGL gets a one-line notice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import { priceOptsFor, cardModel } from '../src/ui/routeview.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const readJson = (p) => JSON.parse(read(p));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const DEP = '2026-12-08T11:00';

const f = loadTraced('stavanger-bergen')[0];
const plan = await planTrip({
  from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: false,
  valhalla: { async routes() { return { key: 'k', trips: [f.trip] }; }, async trace() { return f.traceLegs; } },
  data: DATA,
  priceOpts: priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none' }, null),
});
const values = { ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR), roundTrip: false };

test('D-136: no car → the route card has no total, its toll and ferry sums stay', () => {
  const alt = plan.out[0];
  const withCar = cardModel(alt, { values, roundTrip: false, selected: true });
  const none = cardModel(alt, { values, roundTrip: false, selected: true, context: { noCar: true } });
  assert.ok(withCar.total > 0);
  assert.equal(none.total, null);
  assert.equal(none.tolls, withCar.tolls);
  assert.equal(none.ferries, withCar.ferries);
  assert.ok(none.tolls > 0 && none.ferries > 0, 'Stavanger–Bergen has tolls and ferries');
});

const html = read('index.html');
const css = read('src/ui/app.css');
const app = read('src/ui/app.js');

test('A14: language, currency and theme sit in one settings menu', () => {
  const panel = /<div class="settings-panel" id="settings" hidden>([\s\S]*?)<\/div>\s*<\/div>\s*<\/header>/.exec(html);
  assert.ok(panel, 'the settings panel closes the header');
  for (const id of ['lang', 'cur', 'theme']) assert.match(panel[1], new RegExp(`id="${id}"`), `#${id} is in the menu`);
  assert.match(html, /id="settings-btn"[^>]*aria-expanded="false"[^>]*aria-controls="settings"/);
  assert.match(html, /id="brand"[^>]*>\s*<svg class="logo" width="378" height="100"/, 'the whole logo, mark and name, at every width (D-168)');
  assert.match(css, /\.brand \.logo \{[^}]*width: auto; height: 30px;/, 'the logo keeps its own shape');
  assert.doesNotMatch(css, /\.brand[^{]*\{[^}]*display:\s*none/, 'never hidden on narrow phones');
});

test('the name links to the repo, and the trip is in the address before it leaves', () => {
  for (const [file, lang] of [['index.html', 'nb'], ['en/index.html', 'en'], ['es/index.html', 'es']]) {
    const title = JSON.parse(read(`src/i18n/${lang}.json`))['app.repo'];
    assert.ok(read(file).includes(`<a class="brand" id="brand" href="https://github.com/Ssangulo/tripcost" title="${title}">`), file);
  }
  assert.match(app, /\$\('#brand'\)\.addEventListener\('click', commitUrl\)/);
});

test('D-161: start over is a link to the clean page, and the trip is in the address before it leaves', () => {
  for (const [file, lang] of [['index.html', 'nb'], ['en/index.html', 'en'], ['es/index.html', 'es']]) {
    const label = JSON.parse(read(`src/i18n/${lang}.json`))['startOver.label'];
    const a = /<a class="start-over" id="start-over" href="\.\/">[\s\S]*?<\/a>/.exec(read(file));
    assert.ok(a, `${file}: a plain link, no query, so no route and no car (D-135)`);
    assert.ok(a[0].includes(`>${label}</span>`), `${file}: labelled in its language before the app loads`);
  }
  assert.match(app, /\$\('#start-over'\)\.addEventListener\('click', commitUrl\)/);
});

test('A13: under 960 px the Trip group comes before the result, the result before the other groups', () => {
  const phone = css.slice(css.indexOf('@media (max-width: 960px) {\n  /* Phone-first order'));
  const block = phone.slice(0, phone.indexOf('\n}\n'));
  const order = (sel) => Number(new RegExp(`${sel.replace(/[[\]().*>]/g, '\\$&')}\\s*\\{[^}]*order:\\s*(\\d+)`).exec(block)?.[1]);
  assert.equal(order('.intro'), 0);
  assert.equal(order("#controls > [data-group='trip']"), 1);
  assert.equal(order('.result-col'), 2);
  assert.equal(order('#controls > *'), 3);
});

test('A15: the car row and the route detail follow the trip inputs; passings fold; no WebGL is one line', () => {
  assert.match(app, /if \(g\.id === 'trip'\) body\.append\(carRow\(\)\);\s*\n\s*if \(g\.id === 'trip' && route\) body\.append\(route\.detailEl\);/);
  const route = read('src/ui/route.js');
  assert.match(route, /detailEl\.append\(when, opts, mapWrap, dirs, status, cards, ferryBox, passings\)/);
  assert.match(route, /passings\.className = 'rc-passings'/);
  assert.match(css, /\.map-wrap\[data-state='unavailable'\] \{\s*height: auto !important;/);
});
