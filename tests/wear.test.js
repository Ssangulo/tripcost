// Component table → wear inputs (D-080) and yearly time-only service (D-075).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summariseItems, weakestKind, itemComplete } from '../src/model/wear.js';
import { wearPerKm, ownershipPerYear, compute } from '../src/model/cost.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const n = (value, kind = 'owner', extra = {}) => ({ value, ...extra, source: { kind, text: 't' } });
const missing = () => ({ value: null, source: { kind: 'missing', text: 'not researched' } });

const oil = { id: 'oil', basis: 'km', intervalKm: n(15000), parts: n(900), labourHours: n(0.5) };
const belt = {
  id: 'belt', basis: 'km', intervalKm: n(120000, 'assumption', { low: 90000, high: 150000 }),
  parts: n(4000, 'published'), labourHours: n(4, 'estimate', { low: 3, high: 5 }),
};
const fluid = { id: 'fluid', basis: 'time', intervalMonths: n(24), parts: n(200), labourHours: n(0.75) };

test('weakest kind follows the order owner < … < missing (D-079)', () => {
  assert.equal(weakestKind(['owner', 'published', 'official']), 'published');
  assert.equal(weakestKind(['typical', 'estimate']), 'typical');
  assert.equal(weakestKind(['owner', 'missing']), 'missing');
});

test('a summed table gives the same wear as the per-item formula, at any labour rate', () => {
  const s = summariseItems([oil, belt, fluid]);
  assert.equal(s.status, 'complete');
  for (const rate of [0, 650, 1300]) {
    const viaInputs = wearPerKm({ wearPartsPerKm: s.km.partsPerKm.value, wearLabourHoursPer1000Km: s.km.labourHoursPer1000Km.value, labourRate: rate });
    const viaItems = wearPerKm({
      wearItems: [oil, belt].map((it) => ({ partsCost: it.parts.value, labourHours: it.labourHours.value, intervalKm: it.intervalKm.value })),
      labourRate: rate,
    });
    close(viaInputs, viaItems);
  }
  close(s.km.partsPerKm.value, 900 / 15000 + 4000 / 120000);
  close(s.km.labourHoursPer1000Km.value, (0.5 / 15000 + 4 / 120000) * 1000);
});

test('summary bounds: cheapest = low price with the longest interval; kind = weakest input', () => {
  const s = summariseItems([oil, belt]);
  const p = s.km.partsPerKm;
  assert.equal(p.source.kind, 'assumption');
  close(p.low, 900 / 15000 + 4000 / 150000);
  close(p.high, 900 / 15000 + 4000 / 90000);
  const h = s.km.labourHoursPer1000Km;
  close(h.low, (0.5 / 15000 + 3 / 150000) * 1000);
  close(h.high, (0.5 / 15000 + 5 / 90000) * 1000);
  assert.equal(s.time, null, 'no time items, no time summary');
});

test('time-only items become a yearly ownership cost, priced at the current labour rate (D-075)', () => {
  const s = summariseItems([oil, fluid]);
  close(s.time.partsPerYear.value, 100);
  close(s.time.hoursPerYear.value, 0.375);
  assert.equal(s.time.partsPerYear.low, undefined, 'exact inputs carry no bounds');
  const base = { insurancePerYear: 8000, depreciationPerYear: 1000, otherPerYear: 1500, workshopRate: 1200, diyRate: 0 };
  close(ownershipPerYear({ ...base, servicePartsPerYear: 100, serviceHoursPerYear: 0.375 }), 10500 + 100 + 450);
  close(ownershipPerYear({ ...base, diy: true, servicePartsPerYear: 100, serviceHoursPerYear: 0.375 }), 10600);
  close(ownershipPerYear(base), 10500); // old callers unchanged
});

test('a partial table is never summed; an empty one says so', () => {
  const half = { ...belt, parts: missing() };
  assert.equal(itemComplete(half), false);
  const s = summariseItems([oil, half]);
  assert.equal(s.status, 'partial');
  assert.deepEqual(s.missing, ['belt']);
  assert.equal(s.km, undefined);
  assert.equal(summariseItems([]).status, 'empty');
  // time items need months, not km
  assert.equal(itemComplete({ ...fluid, intervalMonths: missing() }), false);
});

test('compute() is unchanged by the new optional ownership inputs', () => {
  const p = {
    distanceKm: 100, consumptionL100: 6, fuelPrice: 20, tyreSetPrice: 6000, tyreSetLifeKm: 40000,
    workshopRate: 1000, diyRate: 0, wearPartsPerKm: 0.5, wearLabourHoursPer1000Km: 0.3,
    insurancePerYear: 8000, depreciationPerYear: 1000, otherPerYear: 1000, annualKm: 10000,
  };
  const r = compute(p);
  close(r.ownership, 100 * 1);
  close(compute({ ...p, servicePartsPerYear: 500, serviceHoursPerYear: 0.5 }).ownership, 100 * (10000 + 500 + 500) / 10000);
});
