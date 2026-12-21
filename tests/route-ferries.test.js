// Ferry matching and pricing (src/model/route/ferries.js). No network: real crossings from data/ferries,
// synthetic routes whose ferry legs end where Valhalla puts them (~150 m from the NVDB quays).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchFerries, priceFerries, vehicleClassFor, QUAY_MATCH_M } from '../src/model/route/ferries.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const autopass = read('data/ferries/crossings.json').crossings;
const manual = read('data/ferries/manual.json').crossings;
const crossings = [...autopass, ...manual];
const car = read('data/cars/passat_b6_bkc.json');

// Legs given as (lat, lon) like Valhalla's debug output; Route stores [lon, lat].
const leg = (name, [lat1, lon1], [lat2, lon2]) => ({ name, start: [lon1, lat1], end: [lon2, lat2], fromIdx: 0, toIdx: 1 });
const route = (...legs) => ({ ferries: legs });
const at = (q) => [q.lat, q.lon];
const byId = (id) => crossings.find((c) => c.id === id);
// Move a point ~d metres north (keeps tests independent of exact quay coordinates).
const north = ([lat, lon], d) => [lat + d / 111195, lon];

const DATE = new Date('2026-12-10T12:00:00+01:00');
const base = { date: DATE, vehicleClass: 'AP1', fuel: 'diesel', discount: 'none' };
const price1 = (l, opts = {}) => {
  const res = priceFerries(matchFerries(route(l), crossings), { ...base, ...opts });
  return { res, c: res.crossings[0] };
};

const LAVIK = leg('Lavik–Oppedal', [61.05479, 5.504075], [61.104619, 5.507195]); // Oppedal → Lavik
const MORTAVIKA = leg('Mortavika–Arsvågen', [59.137496, 5.588536], [59.17084, 5.45318]);
const HALHJEM = leg('Sandvikvåg–Halhjem', [59.968477, 5.33367], [60.145585, 5.426423]);
const MOSS = leg('Moss–Horten', north(at(byId('1000:Moss-Horten').from), 120), north(at(byId('1000:Moss-Horten').to), -90));
const SEA = leg('Nowhere', [63.0, 3.0], [63.1, 3.1]);

test('QUAY_MATCH_M is 1.5 km (D-041)', () => assert.equal(QUAY_MATCH_M, 1500));

test('Lavik–Oppedal: Valhalla leg Oppedal→Lavik matches 1045 in reverse, ~150 m from each quay', () => {
  const [m] = matchFerries(route(LAVIK), crossings);
  assert.equal(m.status, 'matched');
  assert.equal(m.crossing.id, '1045:Lavik-Oppedal');
  assert.equal(m.orientation, 'reverse');
  assert.ok(m.distancesM.every((d) => d < 200), m.distancesM.join());
  const { c, res } = price1(LAVIK);
  assert.equal(c.price, 81);
  assert.equal(c.basis, 'autopass');
  assert.deepEqual(c.flags, []);
  assert.equal(res.total, 81);
  assert.equal(res.unknown, 0);
});

test('Mortavika–Arsvågen: toll included, never added again; tollShare exposed', () => {
  const { c, res } = price1(MORTAVIKA);
  assert.equal(c.crossingId, '1013:Arsvågen-Mortavika');
  assert.equal(c.orientation, 'reverse');
  assert.equal(c.tollIncluded, true);
  assert.equal(c.price, 178);
  assert.equal(c.tollShare, 74);
  assert.equal(res.total, 178); // not 178 + 74
  const tag = price1(MORTAVIKA, { discount: 'tag10' }).c;
  assert.equal(tag.price, 167.6);
  assert.equal(tag.tollShare, 74);
});

test('Halhjem–Sandvikvåg matches 1018 (not Halhjem–Våge, which shares the Halhjem quay)', () => {
  const [m] = matchFerries(route(HALHJEM), crossings);
  assert.equal(m.crossing.id, '1018:Halhjem-Sandvikvåg');
  assert.equal(m.orientation, 'reverse');
  assert.deepEqual(m.alternatives, []);
  assert.equal(price1(HALHJEM).c.price, 176);
});

test('Stavanger→Bergen: two crossings sum', () => {
  const res = priceFerries(matchFerries(route(MORTAVIKA, HALHJEM), crossings), base);
  assert.equal(res.total, 178 + 176);
  assert.equal(res.crossings.length, 2);
});

test('free crossing: price 0, no flags, even when the period has ended or the class is unknown', () => {
  const free = byId('1008:Andabeløy-Abelnes');
  assert.equal(free.free, true);
  const l = leg('Andabeløy–Abelnes', north(at(free.from), 100), north(at(free.to), 100));
  const [m] = matchFerries(route(l), crossings);
  assert.equal(m.crossing.id, '1008:Andabeløy-Abelnes'); // nearest pair beats 1009 (shares Andabeløy)
  assert.equal(m.orientation, 'forward');
  for (const opts of [{}, { date: new Date('2027-06-01T12:00:00Z') }, { vehicleClass: null }]) {
    const { c, res } = price1(l, opts);
    assert.equal(c.price, 0);
    assert.equal(c.free, true);
    assert.deepEqual(c.flags, []);
    assert.equal(res.unknown, 0);
  }
});

test('Moss–Horten (manual.json): basis manual, agreement30, no 40/50 % discounts', () => {
  const { c } = price1(MOSS);
  assert.equal(c.crossingId, '1000:Moss-Horten');
  assert.equal(c.orientation, 'forward');
  assert.equal(c.basis, 'manual');
  assert.equal(c.price, 304);
  assert.equal(c.tollShare, null); // the source does not say
  assert.equal(price1(MOSS, { discount: 'agreement30' }).c.price, 212.8);
  assert.equal(price1(MOSS, { discount: 'tag10' }).c.price, 273.6);
  for (const discount of ['company40', 'private50']) {
    const x = price1(MOSS, { discount }).c;
    assert.equal(x.price, 304);
    assert.deepEqual(x.flags, ['discount-not-offered']);
  }
  const ev = price1(MOSS, { fuel: 'ev', discount: 'private50' }).c;
  assert.equal(ev.price, 213);
  assert.deepEqual(ev.flags, ['discount-not-offered']);
});

test('a leg in the middle of the sea: unknown, never 0, total unaffected', () => {
  const res = priceFerries(matchFerries(route(LAVIK, SEA), crossings), base);
  assert.equal(res.total, 81);
  assert.equal(res.unknown, 1);
  const u = res.crossings[1];
  assert.equal(u.price, null);
  assert.equal(u.status, 'unknown');
  assert.equal(u.basis, 'unknown');
  assert.equal(u.legName, 'Nowhere');
  assert.deepEqual(u.start, [3.0, 63.0]);
  assert.deepEqual(u.flags, ['no-matching-crossing']);
  const only = priceFerries(matchFerries(route(SEA), crossings), base);
  assert.equal(only.total, 0);
  assert.equal(only.unknown, 1);
});

test('match tolerance: 1.4 km off matches, 1.6 km off does not', () => {
  const lav = byId('1045:Lavik-Oppedal');
  const near = leg('x', north(at(lav.to), -1400), north(at(lav.from), 1400));
  const far = leg('x', north(at(lav.to), -1600), north(at(lav.from), 0));
  assert.equal(matchFerries(route(near), [lav])[0].status, 'matched');
  assert.equal(matchFerries(route(far), [lav])[0].status, 'unmatched');
});

test('crossings with a missing quay coordinate never match', () => {
  const lav = byId('1045:Lavik-Oppedal');
  const broken = { ...lav, id: 'broken', to: { ...lav.to, lat: null, lon: null } };
  assert.equal(matchFerries(route(LAVIK), [broken])[0].status, 'unmatched');
});

test('zero-emission prices for EV and hydrogen; PHEV pays the ordinary price', () => {
  assert.equal(price1(LAVIK, { fuel: 'ev' }).c.price, 57);
  assert.equal(price1(LAVIK, { fuel: 'hydrogen' }).c.price, 57);
  assert.equal(price1(LAVIK, { fuel: 'phev' }).c.price, 81);
  assert.equal(price1(LAVIK, { fuel: 'petrol' }).c.price, 81);
  const m = price1(MORTAVIKA, { fuel: 'ev', discount: 'tag10' }).c;
  assert.equal(m.price, 116.7);
  assert.equal(m.tollShare, 51);
  // A crossing without zero-emission prices: ordinary price kept as an upper bound, flagged.
  const lav = byId('1045:Lavik-Oppedal');
  const noZe = { ...lav, prices: { ...lav.prices, AP1: { ...lav.prices.AP1, zeroEmission: null } } };
  const c = priceFerries(matchFerries(route(LAVIK), [noZe]), { ...base, fuel: 'ev' }).crossings[0];
  assert.equal(c.price, 81);
  assert.deepEqual(c.flags, ['zero-emission-price-unknown']);
});

test('every discount on an AutoPASS crossing; agreement30 is not offered there', () => {
  const expect = { none: 81, tag10: 72.9, company40: 48.6, private50: 40.5 };
  for (const [discount, p] of Object.entries(expect)) {
    const { c } = price1(LAVIK, { discount });
    assert.equal(c.price, p, discount);
    assert.deepEqual(c.flags, [], discount);
  }
  const a = price1(LAVIK, { discount: 'agreement30' }).c;
  assert.equal(a.price, 81);
  assert.deepEqual(a.flags, ['discount-not-offered']);
});

test('vehicle classes AP2 and MC', () => {
  assert.equal(price1(LAVIK, { vehicleClass: 'AP2' }).c.price, byId('1045:Lavik-Oppedal').prices.AP2.full);
  assert.equal(price1(LAVIK, { vehicleClass: 'MC' }).c.price, byId('1045:Lavik-Oppedal').prices.MC.full);
  const { c, res } = price1(LAVIK, { vehicleClass: null });
  assert.equal(c.price, null);
  assert.deepEqual(c.flags, ['vehicle-class-unknown']);
  assert.equal(res.unknown, 1);
  assert.equal(res.total, 0);
});

test('price periods use the Oslo calendar date (D-042)', () => {
  // AutoPASS: validTo 2027-01-01 is exclusive → last valid day 2026-12-31.
  assert.deepEqual(price1(LAVIK, { date: new Date('2026-12-31T22:59:00Z') }).c.flags, []); // 23:59 Oslo
  const ended = price1(LAVIK, { date: new Date('2026-12-31T23:30:00Z') }).c; // 00:30 Oslo, 1 Jan
  assert.equal(ended.price, 81); // used, not extrapolated or dropped
  assert.deepEqual(ended.flags, ['price-period-ended']);
  // Moss–Horten: validTo 2026-12-31 with validToInclusive → valid on 31 Dec; from 1 Jan its 2027 list
  // (nextPeriods, also inclusive) applies, and it ends after 31 Dec 2027.
  assert.deepEqual(price1(MOSS, { date: new Date('2026-12-31T20:00:00Z') }).c.flags, []);
  assert.equal(price1(MOSS, { date: new Date('2026-12-31T22:59:00Z') }).c.price, 304); // 23:59 Oslo
  const jan1 = price1(MOSS, { date: new Date('2026-12-31T23:30:00Z') }).c; // 00:30 Oslo, 1 Jan 2027
  assert.equal(jan1.price, 332);
  assert.deepEqual(jan1.flags, []);
  const after = price1(MOSS, { date: new Date('2028-01-01T08:00:00Z') }).c;
  assert.equal(after.price, 332);
  assert.deepEqual(after.flags, ['price-period-ended']);
  // Before validFrom (Hareid–Sulesund: today's price since 2026-09-01; the JSON API dates a price by
  // the day it last changed, TURSUM_PLAN T1).
  const hs = byId('1068:Hareid-Sulesund');
  assert.equal(hs.validFrom, '2026-09-01');
  const hsLeg = leg('Sulesund–Hareid', north(at(hs.to), 50), north(at(hs.from), -50));
  const early = price1(hsLeg, { date: new Date('2026-08-15T12:00:00Z') }).c;
  assert.equal(early.crossingId, '1068:Hareid-Sulesund');
  assert.equal(early.orientation, 'reverse');
  assert.equal(early.price, 110);
  assert.deepEqual(early.flags, ['price-period-not-started']);
  // Flags combine.
  assert.deepEqual(price1(MOSS, { date: new Date('2028-02-01T12:00:00Z'), discount: 'private50' }).c.flags,
    ['discount-not-offered', 'price-period-ended']);
});

test('Moss–Horten 2027 (nextPeriods): every class, discount and the zero-emission column', () => {
  const d = { date: new Date('2027-03-01T12:00:00Z') };
  assert.equal(price1(MOSS, d).c.price, 332);
  assert.equal(price1(MOSS, { ...d, discount: 'tag10' }).c.price, 298.8);
  assert.equal(price1(MOSS, { ...d, discount: 'agreement30' }).c.price, 232.4);
  assert.equal(price1(MOSS, { ...d, fuel: 'ev' }).c.price, 232);
  assert.equal(price1(MOSS, { ...d, vehicleClass: 'AP2' }).c.price, 738);
  assert.equal(price1(MOSS, { ...d, vehicleClass: 'MC', fuel: 'hydrogen' }).c.price, 63);
  assert.deepEqual(price1(MOSS, d).c.flags, []);
});

test('nextPeriods (AutoPASS shape, exclusive validTo): the period that has started wins; null prices are unknown', () => {
  const p = (full) => ({ AP1: { full, tag10: full * 0.9, company40: null, private50: null, tollShare: null } });
  const lavik = byId('1045:Lavik-Oppedal');
  const c = { ...lavik, validFrom: '2026-01-01', validTo: '2027-01-01', prices: p(81),
    nextPeriods: [{ validFrom: '2027-01-01', validTo: '2027-07-01', prices: p(90) }, { validFrom: '2027-07-01', validTo: '2028-01-01', prices: null }] };
  const one = (date) => priceFerries(matchFerries(route(LAVIK), [c]), { ...base, date: new Date(date) }).crossings[0];
  assert.equal(one('2026-12-31T12:00:00Z').price, 81);
  assert.deepEqual(one('2027-01-01T12:00:00Z').flags, []);
  assert.equal(one('2027-01-01T12:00:00Z').price, 90);
  const later = one('2027-08-01T12:00:00Z');
  assert.equal(later.price, null); // a known change with unknown prices: never the old price, never 0
  assert.deepEqual(later.flags, ['price-missing']);
  assert.equal(one('2025-06-01T12:00:00Z').flags.includes('price-period-not-started'), true);
});

test('shared quay pair: the crossing named in the leg direction wins, the other is an alternative', () => {
  const a = byId('1097:Storseløy-Sørfjorden');
  const b = byId('1098:Sørfjorden-Storseløy');
  const there = leg('x', north(at(a.from), 80), north(at(a.to), 80)); // Storseløy → Sørfjorden
  const back = leg('x', north(at(a.to), 80), north(at(a.from), 80));
  const [m1, m2] = matchFerries(route(there, back), crossings);
  assert.equal(m1.crossing.id, a.id);
  assert.equal(m1.orientation, 'forward');
  assert.deepEqual(m1.alternatives, [b.id]);
  assert.equal(m2.crossing.id, b.id);
  assert.equal(m2.orientation, 'forward');
  assert.deepEqual(m2.alternatives, [a.id]);
});

test('shared quay pair, same direction: lowest price wins, then id', () => {
  const askvoll = byId('1140:Askvoll-Fure');
  const l = leg('x', north(at(askvoll.from), 80), north(at(askvoll.to), 80));
  const [m] = matchFerries(route(l), crossings);
  assert.equal(m.crossing.id, '1140:Askvoll-Fure'); // 1140 and 1141 both cost 88 → id order
  assert.deepEqual(m.alternatives, ['1141:Askvoll-Fure']);
  const cheap = { ...askvoll, id: 'z-cheap', prices: { ...askvoll.prices, AP1: { ...askvoll.prices.AP1, full: 10 } } };
  const [m2] = matchFerries(route(l), [askvoll, cheap]);
  assert.equal(m2.crossing.id, 'z-cheap');
  assert.deepEqual(m2.alternatives, ['1140:Askvoll-Fure']);
});

test('priceFerries rejects bad options instead of guessing', () => {
  const ms = matchFerries(route(LAVIK), crossings);
  assert.throws(() => priceFerries(ms, { ...base, date: undefined }), TypeError);
  assert.throws(() => priceFerries(ms, { ...base, discount: 'student' }), RangeError);
  assert.throws(() => priceFerries(ms, { ...base, fuel: 'lpg' }), RangeError);
  assert.throws(() => priceFerries(ms, { ...base, vehicleClass: 'AP3' }), RangeError);
});

test('vehicleClassFor: AutoPASS 2026 length limits', () => {
  assert.equal(vehicleClassFor(6.0), 'AP1');
  assert.equal(vehicleClassFor(6.004), 'AP1'); // rounds to 6.00
  assert.equal(vehicleClassFor(6.01), 'AP2');
  assert.equal(vehicleClassFor(8.0), 'AP2');
  assert.equal(vehicleClassFor(8.01), null);
  assert.equal(vehicleClassFor(4.2, { motorcycle: true }), 'MC');
  assert.equal(vehicleClassFor(undefined), null);
  assert.equal(vehicleClassFor(0), null);
  assert.equal(vehicleClassFor(car.lengthM.value), 'AP1');
  assert.equal(vehicleClassFor(car.lengthM.high), 'AP1');
});

test('the car preset carries a sourced length', () => {
  assert.equal(car.lengthM.unit, 'm');
  assert.ok(car.lengthM.source?.kind && car.lengthM.source.text && car.lengthM.source.url);
});

test('discount fallback order: first offered discount wins, flagged when the first choice is missing', () => {
  // Moss–Horten has no 40/50 % agreements: a private50 + tag user pays the tag price, not full.
  const moss = price1(MOSS, { discount: ['private50', 'tag10', 'none'] }).c;
  assert.equal(moss.price, 273.6);
  assert.deepEqual(moss.flags, ['discount-not-offered']);
  // The Moss–Horten agreement is offered there and is used without a flag.
  assert.deepEqual(price1(MOSS, { discount: ['agreement30', 'tag10', 'none'] }).c.flags, []);
  // Lavik–Oppedal offers private50: no fallback needed.
  const lav = price1(LAVIK, { discount: ['private50', 'tag10', 'none'] }).c;
  assert.equal(lav.price, 40.5);
  assert.deepEqual(lav.flags, []);
  // agreement30 is not offered on Lavik: the tag price, flagged.
  const a = price1(LAVIK, { discount: ['agreement30', 'tag10', 'none'] }).c;
  assert.equal(a.price, 72.9);
  assert.deepEqual(a.flags, ['discount-not-offered']);
  // A one-element list behaves like the plain string.
  assert.deepEqual(price1(LAVIK, { discount: ['agreement30'] }).c, price1(LAVIK, { discount: 'agreement30' }).c);
  // ['none'] = full price, no flag.
  assert.deepEqual(price1(LAVIK, { discount: ['none'] }).c.flags, []);
  assert.throws(() => price1(LAVIK, { discount: [] }), RangeError);
  assert.throws(() => price1(LAVIK, { discount: ['tag10', 'student'] }), RangeError);
});
