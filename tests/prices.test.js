// The automatic fuel prices and NOK/EUR rate (D-160, docs/PRICES_PLAN.md): SSB's and Norges Bank's recorded
// answers (tests/fixtures/prices/, fetched 2026-12-22) are read by name, checked against the limits, and
// written without touching anything else; a bad answer writes nothing. Offline: no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  COUNTRY_FILE, LIMITS, NORGES_BANK_URL, SOURCES, SSB_URL, checkPeriod, checkValue, parseNorgesBank, parseSsb, updateSource,
} from '../scripts/build-prices.mjs';
import { comparePrices } from '../scripts/compare-prices.mjs';
import { guidesUpdated, WORDS_UPDATED } from '../scripts/guides/content.mjs';
import { FROZEN_COUNTRY } from './helpers/frozen-prices.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const SSB = read('tests/fixtures/prices/ssb-09654.json');
const NB = read('tests/fixtures/prices/norges-bank-eur.csv');
const TODAY = '2026-12-22';

const clone = (o) => JSON.parse(JSON.stringify(o));
/** The country file as it was before the first update: October prices, no checked/changed dates. */
function before() {
  const c = clone(FROZEN_COUNTRY);
  for (const s of [c.fuelPrice.diesel.source, c.fuelPrice.petrol95.source, c.exchangeRates.EUR.source]) { delete s.checked; delete s.changed; }
  return c;
}
const fuel = (c, text = SSB, opts = {}) => SOURCES.fuel.apply(c, text, { today: TODAY, ...opts });
const eur = (c, text = NB, opts = {}) => SOURCES.eur.apply(c, text, { today: TODAY, ...opts });
const ssbWith = (fn) => { const d = JSON.parse(SSB); fn(d); return JSON.stringify(d); };
const nbRow = (date, value) => NB.replace(/2026-12-21;10\.6535/, `${date};${value}`);

test('SSB: prices read by product code, whatever the order of products and dimensions', () => {
  const want = { month: '2026-11', published: '2026-12-21', diesel: 26.46, petrol95: 23.4 };
  assert.deepEqual(parseSsb(SSB), want);
  // Diesel first.
  assert.deepEqual(parseSsb(ssbWith((d) => { d.dimension.PetroleumProd.category.index = { '035': 0, '031': 1 }; d.value = [26.46, 23.4]; })), want);
  // Index as a list, two months, time as the first dimension: the newest month counts.
  assert.deepEqual(parseSsb(ssbWith((d) => {
    d.id = ['Tid', 'PetroleumProd', 'ContentsCode']; d.size = [2, 2, 1];
    d.dimension.PetroleumProd.category.index = ['031', '035'];
    d.dimension.Tid.category.index = { '2026M10': 0, '2026M11': 1 };
    d.value = [25.67, 27.26, 23.4, 26.46];
  })), want);
});

test('SSB: a malformed answer is refused with a reason', () => {
  assert.throws(() => parseSsb('<html>Service unavailable</html>'), /not JSON/);
  assert.throws(() => parseSsb('null'), /SSB/);
  assert.throws(() => parseSsb('{}'), /SSB/);
  assert.throws(() => parseSsb(ssbWith((d) => { delete d.dimension.PetroleumProd.category.index['035']; })), /PetroleumProd 035 is missing/);
  assert.throws(() => parseSsb(ssbWith((d) => { d.value = [23.4, null]; })), /no price for product 035/);
  assert.throws(() => parseSsb(ssbWith((d) => { d.value = ['23.4', '26.46']; })), /no price/);
  assert.throws(() => parseSsb(ssbWith((d) => { d.dimension.Tid.category.index = { 2026: 0 }; })), /no month/);
  assert.throws(() => parseSsb(ssbWith((d) => { delete d.updated; })), /no published date/);
});

test('Norges Bank: columns read by name, the newest row; malformed answers refused', () => {
  assert.deepEqual(parseNorgesBank(NB), { date: '2026-12-21', value: 10.6535 });
  const other = 'OBS_VALUE;TIME_PERIOD;UNIT_MULT;QUOTE_CUR;BASE_CUR\r\n10.6535;2026-12-21;0;NOK;EUR\r\n10.7;2026-12-18;0;NOK;EUR\r\n';
  assert.deepEqual(parseNorgesBank(`\uFEFF${other}`), { date: '2026-12-21', value: 10.6535 });
  assert.throws(() => parseNorgesBank(''), /no column/);
  assert.throws(() => parseNorgesBank('<html></html>'), /no column/);
  assert.throws(() => parseNorgesBank(NB.split('\n')[0]), /no rate/);
  assert.throws(() => parseNorgesBank(nbRow('2026-12-21', '10,6535')), /bad rate/);
  assert.throws(() => parseNorgesBank(nbRow('2026-12-21', '')), /bad rate/);
  assert.throws(() => parseNorgesBank(nbRow('2026-13-41', '10.6')), /bad date/);
  assert.throws(() => parseNorgesBank(other.replaceAll(';0;', ';2;')), /not NOK per 1 EUR/);
});

test('fuel: the new values and source blocks, and nothing else in the file', () => {
  const old = before();
  const c = fuel(old);
  assert.equal(c.fuelPrice.diesel.value, 26.46);
  assert.equal(c.fuelPrice.petrol95.value, 23.4);
  for (const f of ['diesel', 'petrol95']) {
    const s = c.fuelPrice[f].source;
    assert.equal(s.date, '2026-11');
    assert.equal(s.kind, 'official');
    assert.equal(s.ref, 'ssb-09654');
    assert.match(s.text, /November 2026\. Published 21 Dec 2026\. \[A-08\]/);
    assert.deepEqual([s.checked, s.changed], [TODAY, TODAY]);
  }
  assert.match(c.fuelPrice.diesel.source.text, /diesel/);
  assert.match(c.fuelPrice.petrol95.source.text, /unleaded 95/);
  assert.deepEqual({ ...c, fuelPrice: null }, { ...old, fuelPrice: null });
  assert.deepEqual(old, before(), 'the input is not changed');
});

test('EUR: the new rate and source block, and nothing else in the file', () => {
  const old = before();
  const c = eur(old);
  assert.equal(c.exchangeRates.EUR.value, 10.6535);
  const s = c.exchangeRates.EUR.source;
  assert.equal(s.date, '2026-12-21');
  assert.match(s.text, /21 Dec 2026: 1 EUR = 10\.6535 NOK\. \[A-11\]/);
  assert.deepEqual([s.checked, s.changed], [TODAY, TODAY]);
  assert.deepEqual({ ...c, exchangeRates: null }, { ...old, exchangeRates: null });
});

test('no change: a later check moves only `checked`', () => {
  const first = eur(fuel(before()));
  const again = eur(fuel(first, SSB, { today: '2026-12-28' }), NB, { today: '2026-12-28' });
  const want = clone(first);
  for (const s of [want.fuelPrice.diesel.source, want.fuelPrice.petrol95.source, want.exchangeRates.EUR.source]) s.checked = '2026-12-28';
  assert.deepEqual(again, want);
  assert.deepEqual(eur(fuel(first)), first, 'the same day: nothing at all');
});

test('fuel limits: value, move, age, an older or unfinished month', () => {
  const ssb = (diesel, petrol = 23.4) => ssbWith((d) => { d.value = [petrol, diesel]; });
  assert.throws(() => fuel(before(), ssb(2646)), /diesel: 2646 is outside 8–45/, 'øre instead of kroner');
  assert.throws(() => fuel(before(), ssb(7.99)), /outside/);
  assert.throws(() => fuel(before(), ssb(41)), /diesel: 27\.26 → 41 is a move of 50 %, over the limit.*--accept-move/);
  assert.throws(() => fuel(before(), ssb(26.46, 12)), /petrol95: .* over the limit/, 'one wrong fuel refuses both');
  assert.equal(fuel(before(), ssb(41), { acceptMove: true }).fuelPrice.diesel.value, 41);
  assert.throws(() => fuel(before(), ssb(46), { acceptMove: true }), /outside/, '--accept-move never lifts the allowed range');
  // The largest real month so far, +35 %, passes.
  assert.equal(fuel(before(), ssb(27.26 * 1.35)).fuelPrice.diesel.value, 27.26 * 1.35);
  // November ended on 1 December: 75 days later is still fine, 76 is not.
  assert.doesNotThrow(() => fuel(before(), SSB, { today: '2027-02-14' }));
  assert.throws(() => fuel(before(), SSB, { today: '2027-02-15' }), /76 days old/);
  assert.throws(() => fuel(before(), SSB, { today: '2026-11-30' }), /not over yet/);
  const later = before();
  later.fuelPrice.diesel.source.date = '2026-12';
  assert.throws(() => fuel(later), /2026-11 is older than the stored 2026-12/);
});

test('EUR limits: value, move, age, an older rate', () => {
  assert.throws(() => eur(before(), nbRow('2026-12-21', '1065.35')), /outside 7–20/);
  assert.throws(() => eur(before(), nbRow('2026-12-21', '12.5')), /EUR: 10\.677 → 12\.5 is a move of 17 %/);
  assert.equal(eur(before(), nbRow('2026-12-21', '12.5'), { acceptMove: true }).exchangeRates.EUR.value, 12.5);
  assert.doesNotThrow(() => eur(before(), NB, { today: '2026-12-31' }));
  assert.throws(() => eur(before(), NB, { today: '2027-01-01' }), /11 days old/);
  assert.throws(() => eur(before(), nbRow('2026-12-23', '10.6')), /not over yet/);
  assert.throws(() => eur(before(), nbRow('2026-12-02', '10.6'), { today: '2026-12-04' }), /older than the stored 2026-12-03/);
});

test('checks: the edges are allowed; a first build has no stored value to compare with', () => {
  for (const [n, l] of Object.entries(LIMITS)) {
    for (const v of [l.min, l.max]) assert.doesNotThrow(() => checkValue(n, v, undefined, l));
  }
  assert.doesNotThrow(() => checkPeriod('x', { period: '2026-12-22', end: '2026-12-22', stored: undefined, today: TODAY, maxAgeDays: 0 }));
  assert.throws(() => checkValue('x', NaN, 10, LIMITS.eur), /outside/);
});

test('the two sources are independent: one down, the file keeps its values and the other is still written', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'prices-test-'));
  try {
    mkdirSync(join(dir, 'data/countries'), { recursive: true });
    const file = join(dir, COUNTRY_FILE);
    const answers = (over) => async (url) => {
      const a = { [SSB_URL]: SSB, [NORGES_BANK_URL]: NB, ...over }[url];
      if (a instanceof Error) throw a;
      return a;
    };
    const stored = before();
    const old = `${JSON.stringify(stored, null, 2)}\n`;
    writeFileSync(file, old);

    const ssbDown = answers({ [SSB_URL]: new Error('data.ssb.no HTTP 503') });
    await assert.rejects(updateSource('fuel', { root: dir, today: TODAY, fetchText: ssbDown }), /503/);
    assert.equal(readFileSync(file, 'utf8'), old, 'nothing written');
    assert.equal(await updateSource('eur', { root: dir, today: TODAY, fetchText: ssbDown }), 'EUR 10.6535 (2026-12-21)');
    let now = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(now.exchangeRates.EUR.value, 10.6535);
    assert.deepEqual(now.fuelPrice, stored.fuelPrice);

    const nbBroken = answers({ [NORGES_BANK_URL]: '<html></html>' });
    const kept = readFileSync(file, 'utf8');
    await assert.rejects(updateSource('eur', { root: dir, today: TODAY, fetchText: nbBroken }), /Norges Bank/);
    assert.equal(readFileSync(file, 'utf8'), kept);
    assert.equal(await updateSource('fuel', { root: dir, today: TODAY, fetchText: nbBroken }), 'diesel 26.46, petrol 23.40 (2026-11)');
    now = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(now.exchangeRates.EUR.value, 10.6535);
    assert.equal(now.fuelPrice.diesel.value, 26.46);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a refresh is worth a commit when a price or its period moved, not when only `checked` did', () => {
  const old = before();
  const same = structuredClone(old);
  for (const n of [same.fuelPrice.diesel, same.fuelPrice.petrol95, same.exchangeRates.EUR]) n.source.checked = '2099-01-01';
  assert.deepEqual(comparePrices(old, same), { changed: false, summary: 'diesel 27.26, petrol 25.67, EUR 10.677' });
  assert.deepEqual(comparePrices(old, eur(fuel(old, SSB), NB)), { changed: true, summary: 'diesel 26.46, petrol 23.40, EUR 10.6535' });
  assert.equal(comparePrices(old, eur(old, NB)).changed, true, 'the rate alone');
  const newMonth = structuredClone(old);
  newMonth.fuelPrice.diesel.source.date = '2026-11';
  assert.equal(comparePrices(old, newMonth).changed, true, 'a new month at the same price');
});

test('the guides are dated by their words or the fuel price, whichever changed last', () => {
  const c = before();
  assert.equal(guidesUpdated(c), WORDS_UPDATED);
  c.fuelPrice.diesel.source.changed = '2020-01-01';
  assert.equal(guidesUpdated(c), WORDS_UPDATED);
  c.fuelPrice.diesel.source.changed = '2099-01-01';
  assert.equal(guidesUpdated(c), '2099-01-01');
});
