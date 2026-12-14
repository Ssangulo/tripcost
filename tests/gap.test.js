// Official → real-world figures (EV_PLAN V2, D-118): utility factor, empty-battery PHEV figure,
// seasonal kWh/100 km, battery energy. Data: data/catalogue/gap.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { utilityFactor, dnFor, emptyBatteryL100, electricKwh100, batteryKwh, depletingKwh100 } from '../src/model/gap.js';

const gap = JSON.parse(readFileSync(new URL('../data/catalogue/gap.json', import.meta.url), 'utf8'));
const c = gap.phev.utilityFactor.coefficients.value;
const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('utility factor: the R154 curve (50 km → 75.5 % at dₙ 800, within ICCT\'s 70–85 %); later editions lower', () => {
  assert.equal(c.length, 10);
  close(utilityFactor(50, 800, c), 0.755);
  close(utilityFactor(50, 2200, c), 0.435);
  close(utilityFactor(50, 4260, c), 0.261);
  assert.ok(utilityFactor(100, 800, c) > utilityFactor(50, 800, c));
  assert.equal(utilityFactor(0, 800, c), 0);
  assert.equal(utilityFactor(null, 800, c), 0);
});

test('UF edition: emission stage first, else the date all new cars had to meet it', () => {
  assert.equal(dnFor(gap, { stage: 'EURO 6 AP' }), 800);
  assert.equal(dnFor(gap, { stage: 'Euro 6e-bis' }), 2200);
  assert.equal(dnFor(gap, { stage: 'EURO_6E_BIS_FCM' }), 4260);
  assert.equal(dnFor(gap, { date: '2024-05-01' }), 800);
  assert.equal(dnFor(gap, { date: '2026-03-01' }), 2200);
  assert.equal(dnFor(gap, { date: '2027-12-01' }), 4260);
  assert.equal(dnFor(gap, {}), 800);
});

test('PHEV empty battery: WLTP 1.6 L over 50 km → 6.5 L; NEDC 2.1 L over 50 km → 6.3 L; missing → null', () => {
  close(emptyBatteryL100(1.6, 50, { basis: 'wltp', dn: 800 }, gap), 1.6 / (1 - utilityFactor(50, 800, c)));
  close(emptyBatteryL100(1.6, 50, { dn: 800 }, gap), 6.52, 0.01);
  close(emptyBatteryL100(2.1, 50, { basis: 'nedc' }, gap), 6.3);
  assert.equal(emptyBatteryL100(null, 50, {}, gap), null);
  assert.equal(emptyBatteryL100(1.6, 0, {}, gap), null);
});

test('electric kWh/100 km: summer × 1.05, winter × 1.35, NEDC × 1.15 more; estimate nodes with bounds', () => {
  const w = electricKwh100(14.4, {}, gap); // a WLTP 144 Wh/km car
  assert.deepEqual([w.summer.value, w.winter.value], [15.1, 19.4]);
  assert.deepEqual([w.summer.low, w.summer.high, w.winter.low, w.winter.high], [13, 18, 17.3, 23]);
  assert.equal(w.summer.source.kind, 'estimate');
  assert.match(w.winter.source.text, /\[A-42\]/);
  const n = electricKwh100(15.2, { basis: 'nedc' }, gap);
  assert.equal(n.summer.value, 18.4); // 15.2 × 1.05 × 1.15
  assert.equal(electricKwh100(null, {}, gap), null);
});

test('battery energy from the mains = range × kWh/100 km ÷ 100', () => {
  assert.equal(batteryKwh(513, 14.4), 73.9);
  assert.equal(batteryKwh(null, 14.4), null);
});

test('PHEV battery-only kWh/100 km from the weighted figure (A-44)', () => {
  const g = gap;
  const uf = utilityFactor(57, 800, g.phev.utilityFactor.coefficients.value);
  assert.ok(Math.abs(depletingKwh100(17.1, 57, { dn: 800 }, g) - 17.1 / uf) < 1e-9);
  assert.equal(Math.round(depletingKwh100(17.1, 57, { dn: 800 }, g) * 57) / 100, 12.34, 'about a 330e: 12.3 kWh from the mains');
  assert.equal(Math.round(depletingKwh100(13.1, 52, { basis: 'nedc' }, g) * 10) / 10, 19.4, 'NEDC: × (52 + 25) / 52');
  assert.equal(depletingKwh100(null, 50, {}, g), null);
  assert.equal(depletingKwh100(17, 0, {}, g), null);
});
