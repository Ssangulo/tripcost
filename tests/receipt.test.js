// One receipt for every output (Tursum T5): src/model/receipt.js gives the figures, src/ui/receiptview.js
// the words; the hero, the receipt list, the mini bar, the route card, the share text and the PNG card
// all read them, so a matrix of trips (complete or not, solo or group, zero energy, a typed-over field)
// must give the same amounts in every output, in en, nb and es. Offline: the recorded reference routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planTrip } from '../src/route/plan.js';
import { loadRouteData } from '../src/route/data.js';
import { compute } from '../src/model/cost.js';
import { receipt } from '../src/model/receipt.js';
import { defaultsFrom, serviceInputs, powertrainOf } from '../src/model/defaults.js';
import { priceOptsFor, fillValues, cardModel, legKmOf, sailedPerWay, ROUTE_KEYS, unknownOf } from '../src/ui/routeview.js';
import { useStrings, setLocale, money, moneyPerKm, t } from '../src/ui/format.js';
import {
  shareText, cardData, miniData, statusLine, totalText, perPersonText, rateText, missingText, totalLabel, thesisParts,
} from '../src/ui/receiptview.js';
import { loadTraced } from './helpers/trace-fixture.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = readJson('data/countries/no.json');
const STRINGS = Object.fromEntries(['en', 'nb', 'es'].map((l) => [l, readJson(`src/i18n/${l}.json`)]));
const DEP = '2026-12-08T11:00';
const COMPONENTS = ['fuel', 'tyres', 'wear', 'extras'];
const COLOURS = { fuel: '#1', tyres: '#2', wear: '#3', extras: '#4' };

function useLang(lang) {
  useStrings(STRINGS[lang]);
  setLocale(COUNTRY.locales[lang], 'NOK', 1);
}

function fakeValhalla(ids) {
  const fx = ids.map((id) => loadTraced(id)[0]);
  let i = 0;
  return {
    async routes() { const f = fx[i++]; return { key: `k${i}`, trips: [f.trip] }; },
    async trace(trip) { return fx.find((f) => f.trip === trip).traceLegs; },
  };
}
const planOf = (id) => planTrip({
  from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: false,
  valhalla: fakeValhalla([id]), data: DATA,
  priceOpts: priceOptsFor({ car: CAR, dep: DEP, ret: 'arrive', tag: false, agreement: 'none' }, null),
});
const base = () => ({ ...defaultsFrom(CAR, COUNTRY, { date: DEP.slice(0, 10) }), ...serviceInputs(CAR), powertrain: powertrainOf(CAR) });
const PLANS = { 'stavanger-bergen': await planOf('stavanger-bergen'), 'trondheim-oslo': await planOf('trondheim-oslo') };

/** The app's inputs and receipt context for a route trip (app.js modelValues + receiptCtx, one way). */
function appTrip(id, { people = 1, fuelPrice, typedTolls } = {}) {
  const plan = PLANS[id];
  const fill = fillValues(plan, { out: 0, back: 0 }, false);
  const values = { ...base(), passengers: people, roundTrip: false };
  if (fuelPrice != null) values.fuelPrice = fuelPrice;
  const own = new Set();
  for (const k of ROUTE_KEYS) values[k] = fill[k];
  if (typedTolls != null) { values.tolls = typedTolls; own.add('tolls'); }
  const mv = { ...values, legKm: legKmOf(fill.legs) };
  const ctx = { unknown: fill.unknown, overrides: own, sailedKm: sailedPerWay(fill), energyMissing: false };
  return { plan, fill, values, mv, ctx, rc: receipt(mv, ctx) };
}

// ------------------------------------------------------------------ model

test('receipt: the manual 100 km trip with 200 kr of tolls (A4): 437.84 kr, 4.38 kr per km driven, running rate 2.38', () => {
  const rc = receipt({ ...base(), distanceKm: 100, roundTrip: false, tolls: 200, ferries: 0, parking: 0, passengers: 1 });
  assert.equal(rc.total.toFixed(2), '437.84');
  assert.equal(rc.perKmDriven.toFixed(2), '4.38');
  assert.equal(rc.runningPerKm.toFixed(2), '2.38');
  assert.equal(rc.total, compute({ ...base(), distanceKm: 100, roundTrip: false, tolls: 200, ferries: 0, parking: 0 }).marginal);
  assert.equal(rc.complete, true);
  useLang('en');
  assert.match(rateText(rc), /^kr\s4\.38\/km driven$/);
  useLang('nb');
  assert.match(rateText(rc), /4,38.*\/kjørt km$/);
});

test('receipt: bases, per person and ownership beside; ownership never in the total', () => {
  const p = { ...base(), distanceKm: 200, roundTrip: true, tolls: 50, ferries: 120, parking: 30, passengers: 4 };
  const r = compute(p);
  const rc = receipt(p);
  assert.equal(rc.basis, 'withWear');
  assert.equal(rc.total, r.marginal);
  assert.equal(rc.totals.expenses, r.trip.fuel + 200);
  assert.equal(rc.totals.withOwnership, r.total);
  assert.equal(rc.perPerson.withWear, r.marginal / 4);
  assert.deepEqual(rc.extras, { tolls: 50, ferries: 120, parking: 30 });
  const ex = receipt(p, { basis: 'expenses' });
  assert.equal(ex.total, ex.totals.expenses);
  assert.equal(ex.perPerson.expenses, ex.totals.expenses / 4);
  assert.equal(receipt(p, { basis: 'withOwnership' }).basis, 'withWear', 'ownership is never a basis (D-008)');
});

test('receipt: zero energy gives no ratio (A5); a missing energy figure marks the total partial', () => {
  const zero = receipt({ ...base(), distanceKm: 100, fuelPrice: 0, tolls: 200 });
  assert.equal(zero.energyRatio, null);
  assert.equal(zero.complete, true, 'a price of 0 is the user\'s figure, not a gap');
  const miss = receipt({ ...base(), distanceKm: 100 }, { energyMissing: 'electric' });
  assert.equal(miss.complete, false);
  assert.equal(miss.missing.energy, 'electric');
  assert.equal(miss.energyRatio, null);
  assert.equal(receipt({ ...base(), distanceKm: 100 }, { energyMissing: 'other' }).missing.energy, 'other');
});

test('receipt: a typed-over field drops the route\'s gaps and sea km for that field only', () => {
  const p = { ...base(), distanceKm: 100 };
  const ctx = { unknown: { tolls: 2, ferries: 1, abroad: true }, sailedKm: 30 };
  const rc = receipt(p, ctx);
  assert.deepEqual(rc.missing, { tolls: 2, ferries: 1, abroad: true, back: false, energy: false });
  assert.equal(rc.sailedKm, 30);
  const tolls = receipt(p, { ...ctx, overrides: new Set(['tolls']) });
  assert.deepEqual(tolls.missing, { tolls: 0, ferries: 1, abroad: false, back: false, energy: false });
  const all = receipt(p, { ...ctx, overrides: ['tolls', 'ferries', 'distanceKm'] });
  assert.equal(all.complete, true);
  assert.equal(all.sailedKm, 0);
});

// ------------------------------------------------------------------ route gaps (A3)

test('Trondheim–Oslo: the unpriced Dal–Boksrud toll is counted as a gap, the fill says so, and the receipt is partial', () => {
  const { fill, rc, plan } = appTrip('trondheim-oslo');
  assert.equal(plan.out[0].priced.complete, false);
  assert.deepEqual(fill.unknown, { tolls: 1, ferries: 0, abroad: false, back: false });
  assert.deepEqual(unknownOf(plan.out[0]), fill.unknown);
  assert.equal(rc.complete, false);
  assert.equal(rc.total.toFixed(2), '1501.20');
  useLang('en');
  assert.equal(statusLine(rc), 'Partial sum · 1 toll price missing');
  useLang('nb');
  assert.equal(statusLine(rc), 'Delsum · 1 bompris mangler');
  useLang('es');
  assert.equal(statusLine(rc), 'Suma parcial · falta 1 precio de peaje');
  // Two missing tolls read in the plural.
  useLang('en');
  assert.equal(missingText({ ...rc, missing: { ...rc.missing, tolls: 2 } }), '2 toll prices missing');
});

test('Stavanger–Bergen: every price is known, the fill has no gaps', () => {
  const { fill, rc } = appTrip('stavanger-bergen');
  assert.deepEqual(fill.unknown, { tolls: 0, ferries: 0, abroad: false, back: false });
  assert.equal(rc.complete, true);
  assert.equal(rc.total.toFixed(2), '913.01');
});

// ------------------------------------------------------------------ the matrix

const CASES = [];
for (const id of ['stavanger-bergen', 'trondheim-oslo']) {
  for (const people of [1, 3]) {
    for (const fuelPrice of [undefined, 0]) {
      for (const typedTolls of [undefined, 250]) CASES.push({ id, people, fuelPrice, typedTolls });
    }
  }
}

for (const lang of ['en', 'nb', 'es']) {
  test(`matrix (${lang}): ${CASES.length} trips give the same figures in every output`, () => {
    useLang(lang);
    for (const c of CASES) {
      const name = `${c.id} people=${c.people} fuel=${c.fuelPrice ?? 'default'} tolls=${c.typedTolls ?? 'route'}`;
      const { plan, fill, values, rc } = appTrip(c.id, c);
      const total = money(rc.total);
      const pp = money(rc.perPerson.withWear);
      // Hero (tween ends at money(total)), receipt total row, mini bar, share title: one amount.
      assert.equal(totalText(rc), total, name);
      assert.equal(miniData(rc).amount, total, name);
      assert.equal(miniData(rc).label, totalLabel(rc), name);
      assert.equal(miniData(rc).rate, rateText(rc), name);
      assert.ok(rateText(rc).includes(moneyPerKm(rc.total / rc.km)), `${name}: rate = total ÷ km driven`);
      // Route card (no field typed over): the same total and the same completeness.
      if (c.typedTolls == null) {
        const card = cardModel(plan.out[0], { values, roundTrip: false, selected: true });
        assert.equal(card.total, rc.total, name);
        assert.equal(card.complete, rc.complete, name);
      }
      // Share text and PNG card.
      const text = shareText(rc, { pt: '' });
      const cd = cardData(rc, { label: (k) => k, colours: COLOURS, components: COMPONENTS, brand: 'B', site: 'S', lead: [] });
      assert.equal(cd.total, total, name);
      assert.ok(text.includes(total), `${name}: share text has the total: ${text}`);
      const legend = Object.fromEntries(cd.parts.map((x) => [x.label, x.amount]));
      for (const k of COMPONENTS) assert.equal(legend[k], money(rc.parts[k]), `${name}: card legend ${k}`);
      if (c.people > 1) {
        assert.ok(text.includes(pp), `${name}: share text has the per-person amount`);
        assert.ok(cd.meta.includes(pp), `${name}: card has the per-person amount`);
      } else {
        assert.ok(!cd.meta.includes(t('card.each', { pp, n: 1 })), name);
      }
      // Gaps: the Trondheim–Oslo route's unpriced toll, unless the tolls are typed over.
      const partial = c.id === 'trondheim-oslo' && c.typedTolls == null;
      assert.equal(rc.complete, !partial, name);
      if (partial) {
        assert.ok(text.includes(missingText(rc)), `${name}: share text names the gap`);
        assert.equal(cd.heading, statusLine(rc), name);
        assert.equal(miniData(rc).label, t('result.partial'), name);
      } else {
        assert.equal(cd.heading, t('result.heading'), name);
        assert.ok(!text.includes(t('result.partial')), name);
      }
      // Zero energy: no "× a 0 kr fuel bill" anywhere (A5).
      if (c.fuelPrice === 0) {
        assert.equal(thesisParts(rc), null, name);
        assert.ok(!text.includes('×'), `${name}: ${text}`);
        assert.deepEqual(cd.thesis, { strong: '', rest: '' }, name);
      } else {
        assert.ok(text.includes(`${(rc.total / rc.parts.fuel).toFixed(1).replace('.', lang === 'en' ? '.' : ',')}×`), `${name}: ${text}`);
        assert.ok(cd.thesis.strong.endsWith('×'), name);
      }
      // Sea km: named beside the driven km on the share text and the card (D-145).
      const ferry = t('route.km.ferry', { ferry: '' }).trim();
      assert.equal(cd.meta.includes(ferry), c.id === 'stavanger-bergen', `${name}: ${cd.meta}`);
      assert.equal(rc.sailedKm, fill.sailed.outKm, name);
      // A22: "Official" is an input's kind, never the result's.
      for (const s of [text, cd.heading, cd.meta, miniData(rc).label]) assert.ok(!s.includes(t('kind.official')), name);
    }
  });
}
