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
  leadText, headingText, basisName, otherLine, peopleText,
} from '../src/ui/receiptview.js';
import { loadTraced } from './helpers/trace-fixture.js';
import { FROZEN_COUNTRY } from './helpers/frozen-prices.js';

const ROOT = new URL('../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const DATA = await loadRouteData({ readJson });
const CAR = readJson('data/cars/passat_b6_bkc.json');
const COUNTRY = FROZEN_COUNTRY; // pinned kroner: October 2026 prices
const STRINGS = Object.fromEntries(['en', 'nb', 'es'].map((l) => [l, readJson(`src/i18n/${l}.json`)]));
const DEP = '2026-12-08T11:00';
const COMPONENTS = ['fuel', 'tyres', 'wear', 'extras'];
const COLOURS = { fuel: '#1', tyres: '#2', wear: '#3', extras: '#4' };
// Who counts, in every group output (D-139).
const DRIVER = { en: 'including the driver', nb: 'sjåføren medregnet', es: 'conductor incluido' };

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
function appTrip(id, { people = 1, fuelPrice, typedTolls, basis } = {}) {
  const plan = PLANS[id];
  const fill = fillValues(plan, { out: 0, back: 0 }, false);
  const values = { ...base(), passengers: people, roundTrip: false };
  if (fuelPrice != null) values.fuelPrice = fuelPrice;
  const own = new Set();
  for (const k of ROUTE_KEYS) values[k] = fill[k];
  if (typedTolls != null) { values.tolls = typedTolls; own.add('tolls'); }
  const mv = { ...values, legKm: legKmOf(fill.legs) };
  const ctx = { unknown: fill.unknown, overrides: own, sailedKm: sailedPerWay(fill), energyMissing: false, basis };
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

// The switch gives two bases, solo (D-156) and for a group (D-139); the app starts a group on expenses
// only and a solo trip on with tyres and wear.
const CASES = [];
for (const id of ['stavanger-bergen', 'trondheim-oslo']) {
  for (const [people, basis] of [[1, 'withWear'], [1, 'expenses'], [3, 'expenses'], [3, 'withWear']]) {
    for (const fuelPrice of [undefined, 0]) {
      for (const typedTolls of [undefined, 250]) CASES.push({ id, people, basis, fuelPrice, typedTolls });
    }
  }
}

for (const lang of ['en', 'nb', 'es']) {
  test(`matrix (${lang}): ${CASES.length} trips give the same figures in every output`, () => {
    useLang(lang);
    for (const c of CASES) {
      const name = `${c.id} people=${c.people} basis=${c.basis} fuel=${c.fuelPrice ?? 'default'} tolls=${c.typedTolls ?? 'route'}`;
      const { plan, fill, values, rc } = appTrip(c.id, c);
      const group = c.people > 1;
      assert.equal(rc.basis, c.basis, `${name}: the receipt follows the switch, solo too (D-156)`);
      const total = money(rc.total);
      const pp = money(rc.perPerson[rc.basis]);
      // The hero (tween ends at money(lead)), the mini bar and the card lead with one amount: the total, or
      // with 2+ people each person's part on the basis (D-139). The receipt's total row holds the total.
      const lead = group ? pp : total;
      assert.equal(leadText(rc), lead, name);
      assert.equal(totalText(rc), total, name);
      assert.equal(miniData(rc).amount, lead, name);
      assert.equal(miniData(rc).label, group ? (rc.complete ? t('result.fig.perPerson') : t('result.partial')) : totalLabel(rc), name);
      assert.equal(miniData(rc).rate, group || c.basis === 'expenses' ? basisName(c.basis) : rateText(rc), name);
      assert.ok(rateText(rc).includes(moneyPerKm(rc.total / rc.km)), `${name}: rate = total ÷ km driven`);
      // Route card (no field typed over): the same total and the same completeness.
      if (c.typedTolls == null) {
        const card = cardModel(plan.out[0], { values, roundTrip: false, selected: true, context: { basis: c.basis } });
        assert.equal(card.total, rc.total, name);
        assert.equal(card.complete, rc.complete, name);
      }
      // Share text and PNG card.
      const text = shareText(rc, { pt: '' });
      const cd = cardData(rc, { label: (k) => k, colours: COLOURS, brand: 'B', site: 'S', lead: [] });
      assert.equal(cd.total, lead, name);
      assert.ok(text.includes(total), `${name}: share text has the total: ${text}`);
      // The legend holds the basis's components (a group's expenses: energy and fees), as shares of its total.
      const shown = c.basis === 'expenses' ? ['fuel', 'extras'] : COMPONENTS;
      assert.deepEqual(cd.parts.map((x) => x.label), shown, name);
      for (const x of cd.parts) assert.equal(x.amount, money(rc.parts[x.label]), `${name}: card legend ${x.label}`);
      const shares = cd.parts.reduce((a, x) => a + x.share, 0);
      assert.ok(rc.total === 0 || Math.abs(shares - 1) < 1e-9, `${name}: legend shares sum to 1 (${shares})`);
      if (group) {
        // The group-chat message: what is shared, each person's part, who counts, the other basis (D-139).
        const o = c.basis === 'expenses' ? 'withWear' : 'expenses';
        const opp = money(rc.perPerson[o]);
        for (const want of [pp, basisName(c.basis), basisName(o), opp, DRIVER[lang]]) {
          assert.ok(text.includes(want), `${name}: share text has "${want}": ${text}`);
        }
        assert.ok(peopleText(rc).includes(DRIVER[lang]), name);
        assert.ok(cd.meta.includes(opp), `${name}: card has the other basis: ${cd.meta}`);
        assert.ok(cd.thesis.rest.includes(total), `${name}: card names the amount to share`);
        assert.ok(otherLine(rc).includes(opp), name);
        // The share text lists the receipt's own lines on the basis: tyres and wear only with wear.
        assert.equal(text.includes(t('comp.wear')), c.basis === 'withWear' && rc.parts.wear > 0, `${name}: ${text}`);
      } else {
        // Solo (D-157): the other basis in one line; on expenses only no pump ratio, and the share text
        // and the card give the with-wear total beside it.
        const other = money(rc.totals[c.basis === 'expenses' ? 'withWear' : 'expenses']);
        assert.ok(otherLine(rc).includes(other), `${name}: ${otherLine(rc)}`);
        if (c.basis === 'expenses') {
          assert.equal(rc.energyRatio, null, `${name}: no pump ratio on expenses only`);
          assert.ok(text.includes(other), `${name}: share text has the with-wear total: ${text}`);
          assert.ok(cd.thesis.rest.includes(other), `${name}: card has the with-wear total`);
        }
      }
      // Gaps: the Trondheim–Oslo route's unpriced toll, unless the tolls are typed over.
      const partial = c.id === 'trondheim-oslo' && c.typedTolls == null;
      assert.equal(rc.complete, !partial, name);
      if (partial) {
        assert.ok(text.includes(missingText(rc)), `${name}: share text names the gap`);
        assert.equal(cd.heading, statusLine(rc), name);
        assert.equal(miniData(rc).label, t('result.partial'), name);
      } else {
        assert.equal(cd.heading, headingText(rc), name);
        assert.equal(cd.heading, t(group ? 'result.heading.group' : 'result.heading'), name);
        assert.ok(!text.includes(t('result.partial')), name);
      }
      // Zero energy: no "× a 0 kr fuel bill" anywhere (A5).
      if (group) {
        // A group's point is each person's part: no ratio sentence in the text or on the card.
        assert.ok(!text.includes('×'), `${name}: ${text}`);
        assert.equal(cd.thesis.strong, `${basisName(c.basis)}:`, name);
      } else if (c.basis === 'expenses') {
        // Solo on expenses only (D-157): the pump ratio is about the full cost, so none; the card names the basis.
        assert.equal(thesisParts(rc), null, name);
        assert.ok(!text.includes('×'), `${name}: ${text}`);
        assert.equal(cd.thesis.strong, `${basisName('expenses')}.`, name);
      } else if (c.fuelPrice === 0) {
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

// ------------------------------------------------------------------ the group receipt (T8, D-139)

test('the sketch\'s Stavanger–Bergen for 4 (one way, no tag): 196 kr each in expenses, 228 kr with tyres and wear', () => {
  useLang('nb');
  const ex = appTrip('stavanger-bergen', { people: 4, basis: 'expenses' }).rc;
  const ww = appTrip('stavanger-bergen', { people: 4, basis: 'withWear' }).rc;
  const solo = appTrip('stavanger-bergen', { people: 1, basis: 'expenses' }).rc;
  const soloWear = appTrip('stavanger-bergen', { people: 1 }).rc;
  assert.equal(soloWear.basis, 'withWear', 'without a choice the receipt counts tyres and wear (D-008)');
  assert.equal(solo.basis, 'expenses', 'a solo trip follows the switch (D-156)');
  assert.equal(Math.round(ex.total), 785);
  assert.equal(Math.round(ex.perPerson.expenses), 196);
  assert.equal(Math.round(ww.total), 913);
  assert.equal(Math.round(ww.perPerson.withWear), 228);
  assert.equal(ex.totals.expenses, ex.parts.fuel + ex.parts.extras, 'expenses = energy + tolls + ferries + parking');
  const kr = (n) => money(n); // the page's own format ("196 kr" in nb, D-155)
  assert.equal(leadText(ex), kr(196));
  assert.equal(headingText(ex), 'Hver person betaler');
  assert.equal(peopleText(ex), '4 personer, sjåføren medregnet');
  assert.equal(totalLabel(ex), 'Til deling');
  assert.equal(otherLine(ex), `Med dekk og slitasje: ${kr(228)} per person (${kr(913)} i alt).`);
  assert.equal(otherLine(ww), `Kun utlegg: ${kr(196)} per person (${kr(785)} i alt).`);
  const text = shareText(ex, { pt: '' });
  const [fuel, tolls, ferries] = [ex.parts.fuel, ex.extras.tolls, ex.extras.ferries].map(kr);
  assert.equal(text, `Turen på 179 km: Drivstoff ${fuel}, Bompenger ${tolls}, Ferje ${ferries}. Kun utlegg: ${kr(785)}, `
    + `${kr(196)} hver på 4 personer, sjåføren medregnet. Med dekk og slitasje: ${kr(228)} hver. Pluss 31 km med ferje.`);
  assert.equal(Math.round(ex.parts.fuel) + ex.extras.tolls + ex.extras.ferries, 785, 'the lines add up to the amount to share');
  // Driving alone (D-156, D-157): the same two amounts, not split.
  assert.equal(leadText(solo), kr(785));
  assert.equal(headingText(solo), 'Denne turen koster deg');
  assert.equal(otherLine(solo), `Med dekk og slitasje: ${kr(913)}.`);
  assert.equal(otherLine(soloWear), `Kun utlegg: ${kr(785)}.`);
  assert.equal(shareText(solo, { pt: '' }), `Denne turen på 179 km koster ${kr(785)} i utlegg; med dekk og slitasje ${kr(913)}. Pluss 31 km med ferje.`);
});
