// AutoPASS for ferje price search reader (scripts/lib/autopass.mjs, TURSUM_PLAN T1). Offline: the
// fixtures in tests/fixtures/autopass/ were recorded with scripts/record-autopass.mjs on 2026-12-21.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PRICE_PAGE_URL, CLASSES, parseSearchSetup, priceUrl, flattenAnswer, priceBlock, mergeDay, crossingKey,
  changeDays, sampleDays, runStart, runEnd, addDays,
} from '../scripts/lib/autopass.mjs';

const fx = (name) => readFileSync(new URL(`fixtures/autopass/${name}`, import.meta.url), 'utf8');
const answer = (vc, ze) => JSON.parse(fx(`2026-12-21-${vc}-${ze}.json`)).body;
const allAnswers = () => Object.fromEntries(CLASSES.flatMap((c) => [false, true].map((ze) => [`${c}:${ze}`, answer(c, ze)])));

test('parseSearchSetup reads the API path, parameter names, counties and date window', () => {
  const s = parseSearchSetup(fx('page.html'));
  assert.equal(s.api, 'https://www.autopassferje.no/api/autopassferje/ferry-prices');
  assert.deepEqual(s.params, { counties: 'c', routeIds: 'r', date: 'd', vehicleClass: 'vc', zeroEmission: 'ze' });
  assert.equal(s.minDate, '2025-12-21');
  assert.equal(s.maxDate, '2026-12-31');
  assert.ok(s.counties.length >= 9);
  const vestland = s.counties.find((c) => c.id === 'vestland');
  assert.ok(vestland.routeIds.includes(1031));
  assert.equal(new URL(s.api).origin, new URL(PRICE_PAGE_URL).origin);
});

test('parseSearchSetup fails loudly when the setup block is gone (no silent empty data)', () => {
  assert.throws(() => parseSearchSetup('<html><script>var priceObject = [];</script></html>'), /setup .* not found/);
  const noRange = fx('page.html').replace(/"dateRange":\{[^}]*\}/, '"dateRange":null');
  assert.throws(() => parseSearchSetup(noRange), /bad dateRange/);
});

test('priceUrl: every county by default, or only the given routes', () => {
  const s = parseSearchSetup(fx('page.html'));
  const u = new URL(priceUrl(s, { date: '2026-12-21', vc: 'AP2', ze: true }));
  assert.deepEqual(u.searchParams.getAll('c'), s.counties.map((c) => c.id));
  assert.equal(u.searchParams.get('d'), '2026-12-21');
  assert.equal(u.searchParams.get('vc'), 'AP2');
  assert.equal(u.searchParams.get('ze'), 'true');
  const r = new URL(priceUrl(s, { date: '2026-12-21', vc: 'MC', ze: false, routeIds: [1013, 1031] }));
  assert.deepEqual(r.searchParams.getAll('r'), ['1013', '1031']);
  assert.deepEqual(r.searchParams.getAll('c'), []);
});

test('mergeDay maps the answers into the crossing schema the model reads', () => {
  const day = mergeDay(allAnswers());
  const sm = day.get(crossingKey(1031, 'Skånevik ferjekai - Matre ferjekai'));
  assert.equal(sm.routeName, 'Skånevik - Matre - Utåker');
  assert.equal(sm.county, 'Vestland');
  assert.equal(sm.zone, '9');
  assert.deepEqual(Object.keys(sm.prices), CLASSES);
  const p = sm.prices.AP1;
  assert.deepEqual(Object.keys(p), ['full', 'tag10', 'company40', 'private50', 'zeroEmission', 'tollShare']);
  assert.deepEqual([p.full, p.tag10, p.company40, p.private50], [98, 88.2, 58.8, 49]);
  assert.deepEqual(p.zeroEmission, { full: 69, tag10: 62.1, company40: 41.4, private50: 34.5 });
  assert.deepEqual(Object.keys(p.tollShare), ['full', 'tag10', 'company40', 'private50', 'zeroEmission']);
  // Mortavika–Arsvågen: the toll share is inside the price, and lower for zero emission with a tag.
  const mort = day.get(crossingKey(1013, 'Arsvågen ferjekai - Mortavika ferjekai')).prices.AP1;
  assert.equal(mort.full, 178);
  assert.equal(mort.tollShare.full, 74);
  assert.equal(mort.tag10, 167.6);
  assert.equal(mort.zeroEmission.tag10, 116.7);
  assert.equal(mort.tollShare.zeroEmission.tag10, 51);
});

test('discounts in the answers: tag −10 %, company −40 %, private −50 % on the ferry part', () => {
  const FACTOR = { tag10: 0.9, company40: 0.6, private50: 0.5 };
  for (const r of mergeDay(allAnswers()).values()) {
    for (const cls of CLASSES) {
      const p = r.prices[cls];
      for (const [blk, toll] of [[p, p.tollShare], [p.zeroEmission, p.tollShare.zeroEmission]]) {
        for (const [k, f] of Object.entries(FACTOR)) {
          assert.ok(Math.abs(blk[k] - (f * (blk.full - toll.full) + toll[k])) <= 0.05, `${r.name} ${cls} ${k}`);
        }
      }
    }
  }
});

test('free stays 0, a missing answer or class stays unknown (null), never 0 (D-033)', () => {
  const day = mergeDay(allAnswers());
  const free = day.get(crossingKey(1137, 'Eidssund ferjekai - Fogn ferjekai'));
  for (const cls of CLASSES) assert.equal(free.prices[cls].full, 0);
  // no zero-emission answer: the block has no zeroEmission (the model then flags it), not zeros
  const noZe = mergeDay({ 'AP1:false': answer('AP1', false) });
  const sm = noZe.get(crossingKey(1031, 'Skånevik ferjekai - Matre ferjekai'));
  assert.equal(sm.prices.AP1.zeroEmission, undefined);
  assert.equal(sm.prices.AP1.tollShare.zeroEmission, undefined);
  assert.equal(sm.prices.AP2, null);
  assert.equal(sm.prices.MC, null);
  assert.equal(priceBlock(null, null), null);
  // a null total stays null
  const b = priceBlock({ full: { total: 50, toll: 0 }, autoPassTag: { total: null, toll: 0 } }, null);
  assert.equal(b.full, 50);
  assert.equal(b.tag10, null);
  assert.equal(b.company40, null);
});

test('flattenAnswer: a route listed under two counties counts once; conflicting copies throw', () => {
  const a = answer('AP1', false);
  assert.equal(flattenAnswer([...a, ...a], 'AP1').size, flattenAnswer(a, 'AP1').size);
  const changed = structuredClone(a);
  changed[0].crossings[0].vehicleClasses[0].prices.full.total += 1;
  assert.throws(() => flattenAnswer([...a, ...changed], 'AP1'), /listed twice/);
  assert.throws(() => flattenAnswer({ crossings: [] }, 'AP1'), /not an array/);
});

test('sampleDays and changeDays find every change day between samples', async () => {
  assert.deepEqual(sampleDays('2025-12-21', '2026-03-10'), ['2025-12-21', '2026-01-01', '2026-02-01', '2026-03-01', '2026-03-10']);
  assert.deepEqual(sampleDays('2026-12-21', '2026-12-21'), ['2026-12-21']);
  assert.deepEqual(sampleDays('2026-12-21', '2026-12-31'), ['2026-12-21', '2026-12-31']);
  // prices change on 2026-01-01 and 2026-05-21; sig counts calls so the bisection stays small
  const calls = [];
  const sig = async (d) => { calls.push(d); return d < '2026-01-01' ? 'a' : d < '2026-05-21' ? 'b' : 'c'; };
  const days = sampleDays('2025-12-21', '2026-12-21');
  const found = [];
  for (let i = 1; i < days.length; i++) found.push(...(await changeDays(sig, days[i - 1], days[i])));
  assert.deepEqual(found, ['2026-01-01', '2026-05-21']);
  assert.ok(new Set(calls).size < 30, `${new Set(calls).size} days fetched`);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('runStart / runEnd give one crossing its validFrom and exclusive validTo', () => {
  const days = ['2025-12-21', '2026-01-01', '2026-02-01', '2026-05-21', '2026-06-01', '2026-12-21', '2026-12-31'];
  const v = { '2025-12-21': 'x', '2026-01-01': 'y', '2026-02-01': 'y', '2026-05-21': 'y', '2026-06-01': 'z', '2026-12-21': 'z', '2026-12-31': 'z' };
  assert.equal(runStart(days, (d) => v[d], '2026-12-21'), '2026-06-01');
  assert.equal(runEnd(days, (d) => v[d], '2026-12-21'), null); // → the day after the window
  assert.equal(runStart(days, () => 'same', '2026-12-21'), '2025-12-21'); // the window's first day
  assert.equal(runEnd(days, (d) => v[d], '2026-01-01'), '2026-06-01');
  assert.throws(() => runStart(days, () => 1, '2026-07-01'), /not among/);
});
