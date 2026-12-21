// Failures, loading and private sharing (Tursum T6). Offline: the recorded reference routes.
// - A10: a return trip whose way back failed counts the way back's km but not its tolls and ferries;
//   the receipt (hero, card, share text) calls it a partial sum and names the gap, in en, nb and es.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { RouteError } from '../src/route/http.js';
import { receipt } from '../src/model/receipt.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import { priceOptsFor, fillValues, cardModel, legKmOf, ROUTE_KEYS } from '../src/ui/routeview.js';
import { useStrings, setLocale } from '../src/ui/format.js';
import { shareText, statusLine, totalLabel } from '../src/ui/receiptview.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const STRINGS = Object.fromEntries(['en', 'nb', 'es'].map((l) => [l, readJson(`src/i18n/${l}.json`)]));
const DEP = '2026-12-08T11:00';
const SEL = { out: 0, back: 0 };

function useLang(lang) {
  useStrings(STRINGS[lang]);
  setLocale(COUNTRY.locales[lang], 'NOK', 1);
}

/** Valhalla that answers the way out from a fixture and fails every later route request (the way back). */
function failingBack(id, code = 'offline') {
  const f = loadTraced(id)[0];
  let calls = 0;
  return {
    async routes() {
      if (calls++ > 0) throw new RouteError(code, 'simulated');
      return { key: 'k1', trips: [f.trip] };
    },
    async trace() { return f.traceLegs; },
  };
}

const plan = await planTrip({
  from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: true,
  valhalla: failingBack('stavanger-bergen'), data: DATA,
  priceOpts: priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none' }, null),
});
const base = () => ({ ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR) });

/** The app's inputs and receipt for the plan (app.js modelValues + receiptCtx). */
function appReceipt(p, roundTrip, { typed = {} } = {}) {
  const fill = fillValues(p, SEL, roundTrip);
  const values = { ...base(), roundTrip };
  for (const k of ROUTE_KEYS) values[k] = fill[k];
  Object.assign(values, typed);
  return { fill, rc: receipt({ ...values, legKm: legKmOf(fill.legs) }, { unknown: fill.unknown, overrides: new Set(Object.keys(typed)) }) };
}

test('A10: a failed way back keeps the way out and says so (backError)', () => {
  assert.equal(plan.backError, 'offline');
  assert.equal(plan.back.length, 0);
  assert.ok(plan.out.length > 0);
});

test('A10: the way back\'s km count, its tolls and ferries are missing, and the total is a partial sum', () => {
  const { fill, rc } = appReceipt(plan, true);
  const out = plan.out[0].priced;
  assert.equal(fill.unknown.back, 'failed');
  assert.equal(fill.tolls, Math.round(out.tolls * 100) / 100, 'only the way out\'s tolls are known');
  assert.equal(rc.km, fill.distanceKm * 2, 'the way back\'s km are estimated as the way out\'s');
  assert.equal(rc.missing.back, 'failed');
  assert.equal(rc.complete, false);
  const expect = {
    en: ['Partial sum', "way back's tolls and ferries missing"],
    nb: ['Delsum', 'bom og ferje på hjemturen mangler'],
    es: ['Suma parcial', 'faltan peajes y ferris de la vuelta'],
  };
  for (const [lang, [label, gap]] of Object.entries(expect)) {
    useLang(lang);
    assert.equal(totalLabel(rc), label);
    assert.equal(statusLine(rc), `${label} · ${gap}`, lang);
    assert.ok(shareText(rc).includes(gap), `${lang} share text names the gap`);
  }
});

test('A10: the route card of a failed return carries the same partial total', () => {
  const values = { ...base(), roundTrip: true };
  const m = cardModel(plan.out[0], { values, roundTrip: true, backError: plan.backError, selected: true });
  const { rc } = appReceipt(plan, true);
  assert.equal(m.complete, false);
  assert.equal(m.total, rc.total);
  const loading = cardModel(plan.out[0], { values, roundTrip: true, selected: true });
  assert.equal(loading.complete, false, 'a way back still loading is a gap too');
  assert.equal(loading.total, rc.total);
});

test('A10: a way back still being planned is a gap too, named as such (a share opened mid-load says so)', () => {
  const loading = { ...plan, backError: undefined };
  const { fill, rc } = appReceipt(loading, true);
  assert.equal(fill.unknown.back, 'pending');
  assert.equal(rc.missing.back, 'pending');
  assert.equal(rc.complete, false);
  const expect = { en: 'way back still being planned', nb: 'hjemturen planlegges fortsatt', es: 'la vuelta aún se está planificando' };
  for (const [lang, gap] of Object.entries(expect)) {
    useLang(lang);
    assert.ok(statusLine(rc).endsWith(gap), lang);
    assert.ok(shareText(rc).includes(gap), lang);
  }
});

test('A10: one way only, or both fees typed over, leaves no gap', () => {
  const one = appReceipt(plan, false);
  assert.equal(one.fill.unknown.back, false);
  assert.equal(one.rc.complete, true);
  assert.equal(one.rc.km, one.fill.distanceKm);
  const typed = appReceipt(plan, true, { typed: { tolls: 400, ferries: 600 } });
  assert.equal(typed.rc.missing.back, false);
  assert.equal(typed.rc.complete, true);
  const tollsOnly = appReceipt(plan, true, { typed: { tolls: 400 } });
  assert.equal(tollsOnly.rc.missing.back, 'failed', 'the way back\'s ferries are still missing');
});

// - A11: the first paint waits for the strings, the reference car and the country only; a failed
//   load is a translated message with a retry, never server setup text.
test('A11: the boot fallback (used when even the strings failed) says what boot.error and route.retry say', () => {
  const app = readFileSync(new URL('src/ui/app.js', ROOT), 'utf8');
  assert.ok(!/http\.server|Serve the folder/.test(app), 'no server setup text in the page');
  const block = /const BOOT_FALLBACK = \{([\s\S]*?)\n\};/.exec(app)?.[1];
  assert.ok(block, 'BOOT_FALLBACK found');
  for (const lang of ['en', 'nb', 'es']) {
    const m = new RegExp(`${lang}: \\['([^']*)', '([^']*)'\\]`).exec(block);
    assert.ok(m, lang);
    assert.equal(m[1], STRINGS[lang]['boot.error']);
    assert.equal(m[2], STRINGS[lang]['route.retry']);
  }
});

test('A11: archetype data is not part of the first load; the HTML holds a skeleton, not an empty box', () => {
  const app = readFileSync(new URL('src/ui/app.js', ROOT), 'utf8');
  const init = /async function init\(\) \{([\s\S]*?)\n\}/.exec(app)[1];
  assert.ok(!/ARCH_URLS|GAP_URL/.test(init), 'init fetches no archetype or gap file itself');
  assert.match(init, /kind === 'plate' \|\| kind === 'pick' \? loadCarData\(\) : null/);
  const html = readFileSync(new URL('index.html', ROOT), 'utf8');
  assert.match(html, /<div id="controls" aria-busy="true"><div class="boot-skel"/);
});

// - A12: the share text and the card leave the places out unless the user asks; the link rounds them
//   (route-ui.test.js); plates never appear.
test('A12: the share text and card name no places by default, and do when asked, in en, nb and es', async () => {
  const { sharePayload } = await import('../src/ui/receiptview.js');
  const { rc } = appReceipt(plan, false);
  const route = 'Stavanger → Bergen';
  const opts = { route, carName: 'Toyota Corolla 2019', label: (c) => c, colours: {}, components: ['fuel', 'tyres', 'wear', 'extras'], brand: 'Tripcost', site: 'x' };
  for (const lang of ['en', 'nb', 'es']) {
    useLang(lang);
    const off = sharePayload(rc, opts);
    const blob = JSON.stringify(off);
    assert.ok(!/Stavanger|Bergen/.test(blob), `${lang}: no place in the default text or card`);
    assert.match(off.card.meta, /Toyota Corolla 2019/, 'the car the user chose stays');
    assert.equal(off.text, shareText(rc), 'the default text is the receipt\'s share text');
    const on = sharePayload(rc, { ...opts, withPlaces: true });
    assert.ok(on.text.startsWith(`${route}: `), `${lang}: places in front when asked`);
    assert.match(on.card.meta, /Stavanger → Bergen/);
    assert.equal(on.card.total, off.card.total, 'the same figures either way');
    assert.equal(sharePayload(rc, { ...opts, route: null, withPlaces: true }).text, off.text, 'no route, nothing to name');
  }
});

test('A12: the share dialog is built from sharePayload, starts with places off, and never reads the plate', () => {
  const app = readFileSync(new URL('src/ui/app.js', ROOT), 'utf8');
  const body = /\nfunction share\(\) \{([\s\S]*?)\n\}/.exec(app)[1];
  assert.match(body, /build: \(withPlaces\) => \(\{\s*\.\.\.sharePayload\(/);
  // The link follows the places box (T8): unticked, street addresses are cut to their town.
  assert.match(body, /url: shareUrl\(\{ privatePlaces: !withPlaces \}\)/);
  assert.ok(!/plate/i.test(body.replace(/never the plate, D-091/, '')), 'share() never touches the plate');
  const dlg = readFileSync(new URL('src/ui/share.js', ROOT), 'utf8');
  assert.match(dlg, /placesBox\.checked = false;/);
  assert.match(dlg, /await paint\(opts, false\);/);
});
