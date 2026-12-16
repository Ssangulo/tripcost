// Energy by powertrain (EV_PLAN V1): season, BEV charging split (D-107), PHEV share (D-110),
// HEV = petrol/diesel path. Every expected value is worked by hand in the comment beside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonOf, departureCharge, electricKm, tripEnergy, legsOf } from '../src/model/energy.js';
import { compute } from '../src/model/cost.js';
import { addDays, easterSunday } from '../src/model/route/calendar.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

/* ---------------- season (D-105, D-106) ---------------- */

test('season: 1 November to the first Sunday after Easter Monday is winter, both days included', () => {
  assert.equal(seasonOf('2026-10-31'), 'summer');
  assert.equal(seasonOf('2026-11-01'), 'winter');
  assert.equal(seasonOf('2026-12-31'), 'winter');
  assert.equal(seasonOf('2027-01-01'), 'winter');
  // Easter 2026 = 5 April → season ends Sunday 12 April; Easter 2027 = 28 March → 4 April.
  assert.equal(seasonOf('2026-04-12'), 'winter');
  assert.equal(seasonOf('2026-04-13'), 'summer');
  assert.equal(seasonOf('2027-04-04'), 'winter');
  assert.equal(seasonOf('2027-04-05'), 'summer');
  assert.equal(seasonOf('2026-07-15'), 'summer');
});

test('season: every year 2016–2027 switches on the right days (Easter moves the end)', () => {
  for (let y = 2016; y <= 2027; y++) {
    const end = addDays(easterSunday(y), 7);
    assert.equal(seasonOf(end), 'winter', `${y} end`);
    assert.equal(seasonOf(addDays(end, 1)), 'summer', `${y} end + 1`);
    assert.equal(seasonOf(`${y}-10-31`), 'summer', `${y}-10-31`);
    assert.equal(seasonOf(`${y}-11-01`), 'winter', `${y}-11-01`);
  }
});

test('season: winter share over 2016/17–2025/26 is A-28\'s 46.2 %', () => {
  const shares = [];
  for (let y = 2016; y <= 2025; y++) {
    let winter = 0;
    let days = 0;
    for (let d = `${y}-11-01`; d < `${y + 1}-11-01`; d = addDays(d, 1)) {
      days++;
      if (seasonOf(d) === 'winter') winter++;
    }
    shares.push(winter / days);
  }
  const mean = shares.reduce((a, b) => a + b) / shares.length;
  assert.equal((mean * 100).toFixed(1), '46.2');
});

test('season: a Date is read in Norwegian clock time', () => {
  // 23:30 UTC on 31 Oct 2026 is 00:30 on 1 Nov in Oslo (CET, UTC+1).
  assert.equal(seasonOf(new Date('2026-10-31T23:30:00Z')), 'winter');
  assert.equal(seasonOf(new Date('2026-10-31T22:30:00Z')), 'summer');
});

/* ---------------- building blocks ---------------- */

test('departure charge: daily full, rarely empty, sometimes the share (clamped 0–1, missing = 0)', () => {
  assert.equal(departureCharge({ plugIn: 'daily', phevShare: 0.3 }), 1);
  assert.equal(departureCharge({ plugIn: 'rarely', phevShare: 0.3 }), 0);
  assert.equal(departureCharge({ plugIn: 'sometimes', phevShare: 0.3 }), 0.3);
  assert.equal(departureCharge({ phevShare: 1.4 }), 1);
  assert.equal(departureCharge({ plugIn: 'sometimes', phevShare: null }), 0);
});

test('electric km: 60 kWh × 0.8 / 20 kWh/100 km = 240 km; no consumption gives 0', () => {
  close(electricKm({ batteryKwh: 60, kwh100: 20, share: 0.8 }), 240);
  assert.equal(electricKm({ batteryKwh: 60, kwh100: null, share: 0.8 }), 0);
});

/* ---------------- BEV (D-107) ---------------- */

// 60 kWh battery, 90 % → 10 %: 48 kWh home-charged. At 20 kWh/100 km that is 240 km.
const bev = {
  powertrain: 'bev', distanceKm: 100, roundTrip: false, passengers: 1,
  kwh100: 20, batteryKwh: 60, chargeStart: 0.9, chargeReserve: 0.1, elHome: 1.5, elFast: 7, destCharge: false,
  consumptionL100: null, fuelPrice: null,
  tyreSetPrice: 6000, tyreSetLifeKm: 40000, wearPartsPerKm: 0.5, wearLabourHoursPer1000Km: 0.3,
  diy: false, workshopRate: 1300, diyRate: 0, tolls: 0, ferries: 0, parking: 0,
  insurancePerYear: 8000, depreciationPerYear: 1000, otherPerYear: 0, annualKm: 13500,
};

test('BEV short trip: all on the home-charged battery', () => {
  const e = tripEnergy(bev, 100); // 100 km × 0.2 = 20 kWh × 1.5 = 30
  close(e.homeKwh, 20);
  close(e.fastKwh, 0);
  close(e.cost, 30);
  assert.equal(e.fuelL, 0);
  close(compute(bev).trip.fuel, 30);
});

test('BEV long trip: 240 km at home price, the rest fast-charged', () => {
  const r = compute({ ...bev, distanceKm: 500 });
  // home 48 kWh × 1.5 = 72; fast 260 km × 0.2 = 52 kWh × 7 = 364
  close(r.energy.homeKwh, 48);
  close(r.energy.fastKwh, 52);
  close(r.energy.homeCost, 72);
  close(r.energy.fastCost, 364);
  close(r.trip.fuel, 436);
  close(r.perKm.fuel, 436 / 500);
  close(r.fuelOnly, 436);
});

test('BEV round trip: one battery for both legs unless it can charge at the destination', () => {
  const r = compute({ ...bev, distanceKm: 200, roundTrip: true });
  // 400 km: home 240 km = 48 kWh → 72; fast 160 km = 32 kWh → 224
  close(r.trip.fuel, 296);
  const d = compute({ ...bev, distanceKm: 200, roundTrip: true, destCharge: true });
  // each leg 200 km ≤ 240 km: 80 kWh at home price = 120
  close(d.energy.homeKwh, 80);
  close(d.energy.fastKwh, 0);
  close(d.trip.fuel, 120);
  // destination charging cannot stretch a leg beyond the battery: 2 × 300 km
  const l = compute({ ...bev, distanceKm: 300, roundTrip: true, destCharge: true });
  close(l.energy.homeKwh, 96); // 2 × 48
  close(l.energy.fastKwh, 24); // 2 × 60 km × 0.2
});

test('legs (V7, D-131): a route\'s out/back km when they add up, else equal halves', () => {
  assert.deepEqual(legsOf(300, false, [100, 200]), [300]); // one-way: one leg
  assert.deepEqual(legsOf(500, true, [200, 300]), [200, 300]);
  assert.deepEqual(legsOf(500, true, [200, 300.04]), [200, 300.04]); // rounding of the route km
  assert.deepEqual(legsOf(500, true, [100, 100]), [250, 250]); // typed distance: stale legs ignored
  assert.deepEqual(legsOf(500, true, null), [250, 250]);
  assert.deepEqual(legsOf(500, true, [600, -100]), [250, 250]);
});

test('BEV round trip by route: each leg spends its own battery with destination charging', () => {
  // budget 240 km; out 200 km, back 300 km (distanceKm = 250, as fillValues sets it)
  const d = compute({ ...bev, distanceKm: 250, roundTrip: true, destCharge: true, legKm: [200, 300] });
  // home 200 + 240 = 440 km = 88 kWh → 132; fast 60 km = 12 kWh → 84
  close(d.energy.homeKwh, 88);
  close(d.energy.fastKwh, 12);
  close(d.trip.fuel, 216);
  // equal halves would put 2 × 240 km at home: 96 kWh, 4 kWh fast
  const h = compute({ ...bev, distanceKm: 250, roundTrip: true, destCharge: true });
  close(h.energy.homeKwh, 96);
  close(h.energy.fastKwh, 4);
  // without destination charging the legs change nothing: one battery for 500 km
  const one = compute({ ...bev, distanceKm: 250, roundTrip: true, legKm: [200, 300] });
  const oneHalves = compute({ ...bev, distanceKm: 250, roundTrip: true });
  close(one.energy.homeKwh, 48);
  close(one.trip.fuel, oneHalves.trip.fuel);
});

test('BEV winter: higher consumption, shorter range, more fast charging', () => {
  const s = compute({ ...bev, distanceKm: 500 });
  const w = compute({ ...bev, distanceKm: 500, kwh100: 25 });
  // winter: 48 kWh at home → 72; 500 × 0.25 − 48 = 77 kWh fast → 539
  close(w.energy.homeKwh, 48);
  close(w.energy.fastKwh, 77);
  close(w.trip.fuel, 611);
  assert.ok(w.trip.fuel > s.trip.fuel);
});

test('BEV with missing prices or levels: zero, never NaN', () => {
  const r = compute({ ...bev, distanceKm: 500, elHome: null, elFast: null, chargeStart: null, chargeReserve: null });
  assert.equal(r.trip.fuel, 0);
  close(r.energy.fastKwh, 100); // no home budget: all 100 kWh counted as fast-charged
  assert.ok(Number.isFinite(r.marginal));
  assert.equal(compute({ ...bev, distanceKm: 0 }).perKm.fuel, 0);
});

/* ---------------- PHEV (D-110) ---------------- */

// 12 kWh usable at 20 kWh/100 km = 60 km electric when full. Empty battery: 7 L/100 km at 25/L.
const phev = {
  ...bev, powertrain: 'phev', batteryKwh: 12, consumptionL100: 7, fuelPrice: 25,
  plugIn: 'sometimes', phevShare: 0.5, chargeStart: null, chargeReserve: null,
};

test('PHEV daily: trip shorter than the range is all electric, longer burns fuel after 60 km', () => {
  const s = compute({ ...phev, plugIn: 'daily', distanceKm: 40 }); // 8 kWh × 1.5 = 12
  close(s.energy.electricKm, 40);
  close(s.energy.fuelL, 0);
  close(s.trip.fuel, 12);
  const l = compute({ ...phev, plugIn: 'daily', distanceKm: 200 });
  // 60 km: 12 kWh → 18; 140 km × 0.07 = 9.8 L → 245
  close(l.energy.electricKm, 60);
  close(l.energy.fuelL, 9.8);
  close(l.energy.fuelCost, 245);
  close(l.trip.fuel, 263);
  assert.equal(l.energy.fastKwh, 0); // a PHEV never fast-charges (A-37)
});

test('PHEV sometimes: half a battery; rarely: all fuel', () => {
  const s = compute({ ...phev, distanceKm: 200 });
  // 30 km: 6 kWh → 9; 170 km × 0.07 = 11.9 L → 297.5
  close(s.energy.electricKm, 30);
  close(s.trip.fuel, 306.5);
  close(compute({ ...phev, distanceKm: 20 }).trip.fuel, 6); // 20 km < 30 km: 4 kWh × 1.5
  const r = compute({ ...phev, plugIn: 'rarely', distanceKm: 200 });
  close(r.energy.electricKm, 0);
  close(r.trip.fuel, 350); // 14 L × 25
});

test('PHEV round trip: same battery, or a fresh one at the destination', () => {
  const r = compute({ ...phev, plugIn: 'daily', distanceKm: 100, roundTrip: true });
  close(r.trip.fuel, 263); // 60 km electric + 140 km fuel, as one 200 km trip
  const d = compute({ ...phev, plugIn: 'daily', distanceKm: 100, roundTrip: true, destCharge: true });
  // 2 × 60 km electric = 24 kWh → 36; 80 km × 0.07 = 5.6 L → 140
  close(d.energy.electricKm, 120);
  close(d.trip.fuel, 176);
});

test('PHEV round trip by route: a short leg cannot lend its unused battery to the long one', () => {
  // daily: 60 km a battery; out 40 km, back 160 km: electric 40 + 60 = 100 km = 20 kWh → 30;
  // fuel 100 km × 0.07 = 7 L → 175
  const d = compute({ ...phev, plugIn: 'daily', distanceKm: 100, roundTrip: true, destCharge: true, legKm: [40, 160] });
  close(d.energy.electricKm, 100);
  close(d.energy.fuelL, 7);
  close(d.trip.fuel, 205);
});

/* ---------------- HEV and petrol/diesel ---------------- */

test('HEV takes the petrol/diesel path: identical result, fuel only', () => {
  const ice = { ...bev, powertrain: undefined, consumptionL100: 5.2, fuelPrice: 25.67, distanceKm: 432 };
  const a = compute(ice);
  const b = compute({ ...ice, powertrain: 'hev' });
  assert.deepEqual(b, a);
  assert.equal(a.trip.fuel, a.perKm.fuel * a.km);
  close(a.energy.fuelL, 432 * 0.052);
  assert.equal(a.energy.homeKwh + a.energy.fastKwh, 0);
});
