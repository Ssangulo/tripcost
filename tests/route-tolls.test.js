// Toll matching and pricing (src/model/route/tolls.js). Synthetic routes past made-up stations, plus
// one test on the real NVDB stations and the Oslo city table. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cumulativeM } from '../src/model/route/geo.js';
import {
  matchStations, priceTolls, daysCover, MATCH_DIST_M, HEADING_TOL_DEG, REPASS_GAP_M, NVDB_TAG_DISCOUNT,
  AXIS_TOL_DEG, LINK_DIST_CARRIAGEWAY_M, LINK_DIST_ROAD_M, CLUSTER_GAP_M,
} from '../src/model/route/tolls.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));

// --- helpers -------------------------------------------------------------------------------------
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
/** Point at distance d (m) and bearing b (deg) from [lon, lat] on a sphere. */
function dest([lon, lat], b, d) {
  const φ1 = rad(lat);
  const δ = d / R;
  const θ = rad(b);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 = rad(lon) + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return [deg(λ2), deg(φ2)];
}
/** Normalize-style Route from coords, driven at a constant speed (m/s). */
function route(coords, speed = 20) {
  const cumM = cumulativeM(coords);
  return { coords, cumM, cumS: cumM.map((m) => m / speed), ferries: [], lengthM: cumM.at(-1), durationS: cumM.at(-1) / speed, source: 'test' };
}
/** Straight line of `len` m from p at bearing b, with a vertex every 100 m. */
function straight(p, b, len) {
  const out = [];
  for (let d = 0; d <= len; d += 100) out.push(dest(p, b, d));
  return out;
}
const P0 = [10.5, 61.5]; // inland, away from every real station
const east = straight(P0, 90, 2000);
const at1km = dest(P0, 90, 1000);
let nextId = 1000;
/**
 * A made-up station. Like the built data it carries a road axis: by default its road link runs
 * east–west (axis 90°, the test line's) through the station point itself, at carriageway level.
 * o.linkAt / o.level / o.axis override that; o.link === null and o.axis === null give none.
 */
function station(o = {}) {
  const [lon, lat] = o.at || at1km;
  const [llon, llat] = o.linkAt || [lon, lat];
  const link = o.link === null ? null : { lat: llat, lon: llon, level: o.level ?? 'carriageway' };
  const axisHeading = o.axis === undefined ? 90 : o.axis;
  return {
    id: o.id ?? nextId++,
    name: o.name ?? 'Test',
    project: 'Test',
    operatorId: 1,
    type: o.type ?? 'autopass',
    lat,
    lon,
    link,
    road: 'Ev0',
    prices: { small: 20, large: 50, smallEv: null, ...(o.prices || {}) },
    rush: o.rush ?? null,
    hourRule: o.hourRule ?? null,
    direction: { kind: 'both', chargedHeading: null, method: 'test', ...(o.direction || {}), axisHeading },
    url: null,
    validFrom: o.validFrom ?? '2020-01-01',
    validTo: o.validTo ?? null,
  };
}
// 2026-12-02 is a Wednesday; Oslo is UTC+1 in December, UTC+2 in summer.
const DEP = new Date('2026-12-02T10:00:00Z'); // 11:00 Oslo
const osloWinter = (ymd, hhmmss) => {
  const [h, m, s = 0] = hhmmss.split(':').map(Number);
  return new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10), h - 1, m, s));
};
/** A hand-made passing for pricing tests (pricing needs only stationId, record, time). */
const pass = (record, time, alongM = 0) => ({ stationId: record.id, record, name: record.name, alongM, distM: 0, linkDistM: 0, bearing: 0, headingDiff: null, axisDiff: null, time, flags: [], collapsed: [] });
const DIESEL = { fuel: 'diesel', tag: false };

// --- matching ------------------------------------------------------------------------------------
test('tolls: tolerances are the D-041 constants', () => {
  assert.equal(MATCH_DIST_M, 30);
  assert.equal(HEADING_TOL_DEG, 70);
  assert.equal(REPASS_GAP_M, 300);
  assert.equal(NVDB_TAG_DISCOUNT, 0.2);
  // Road-axis rules and the duplicate collapse (see tolls.js for the evidence).
  assert.equal(AXIS_TOL_DEG, 45);
  assert.equal(LINK_DIST_CARRIAGEWAY_M, 4);
  assert.equal(LINK_DIST_ROAD_M, 15);
  assert.equal(CLUSTER_GAP_M, 50);
});

test('tolls: a station 20 m off the line matches, 40 m off does not', () => {
  // Surveyed points beside the road; their road link runs along the line.
  const near = station({ at: dest(at1km, 0, 20), linkAt: at1km });
  const far = station({ at: dest(at1km, 0, 40), linkAt: at1km });
  const ps = matchStations(route(east), [near, far], { departure: DEP });
  assert.deepEqual(ps.map((p) => p.stationId), [near.id]);
  const p = ps[0];
  assert.ok(Math.abs(p.alongM - 1000) < 1, `alongM ${p.alongM}`);
  assert.ok(Math.abs(p.distM - 20) < 0.5);
  assert.ok(p.linkDistM < 0.5);
  assert.ok(Math.abs(p.bearing - 90) < 1);
  assert.equal(p.headingDiff, null);
  assert.ok(p.axisDiff < 1);
  assert.deepEqual(p.collapsed, []);
  assert.equal(p.record, near);
  assert.equal(p.name, 'Test');
  assert.equal(p.time.getTime(), DEP.getTime() + 50_000, '1000 m at 20 m/s');
  assert.deepEqual(p.flags, []);
  // The stations.json object form is accepted too.
  assert.equal(matchStations(route(east), { stations: [near] }, { departure: DEP }).length, 1);
  assert.throws(() => matchStations(route(east), [near], {}), /departure/);
});

test('tolls: one-way stations charge only within 70° of the charged heading', () => {
  // 200 m apart, so they are not collapsed as one charging point.
  const mk = (h, m) => station({ at: dest(P0, 90, m), direction: { kind: 'with', chargedHeading: h, method: 'test' } });
  const s90 = mk(90, 400);
  const s150 = mk(150, 600); // 60° off → charged
  const s170 = mk(170, 800); // 80° off → free direction
  const against = station({ at: dest(P0, 90, 1200), direction: { kind: 'against', chargedHeading: 270, method: 'test' } });
  const ids = (r) => matchStations(r, [s90, s150, s170, against], { departure: DEP }).map((p) => p.stationId);
  assert.deepEqual(ids(route(east)).sort(), [s90.id, s150.id].sort());
  assert.deepEqual(ids(route([...east].reverse())), [against.id], 'driving west only the westbound one');
  const p = matchStations(route(east), [s150], { departure: DEP })[0];
  assert.ok(Math.abs(p.headingDiff - 60) < 1);
});

test('tolls: null charged heading and unknown direction are kept and flagged', () => {
  const nullHeading = station({ at: dest(P0, 90, 600), direction: { kind: 'against', chargedHeading: null, method: 'unresolved' } });
  const unknown = station({ at: dest(P0, 90, 1400), direction: { kind: 'unknown', chargedHeading: null, method: 'none' } });
  for (const r of [route(east), route([...east].reverse())]) {
    const ps = matchStations(r, [nullHeading, unknown], { departure: DEP });
    assert.equal(ps.length, 2);
    for (const p of ps) {
      assert.deepEqual(p.flags, ['direction-unknown']);
      assert.equal(p.headingDiff, null);
    }
  }
});

test('tolls: ferry collection points are skipped (their charge is in the ferry price)', () => {
  const ferry = station({ type: 'ferry' });
  const priv = station({ type: 'private' });
  assert.deepEqual(matchStations(route(east), [ferry, priv], { departure: DEP }).map((p) => p.stationId), [priv.id]);
});

test('tolls: out and back counts twice; hits closer than 300 m along the route are one pass', () => {
  const outBack = [...east, ...[...east].reverse().slice(1)]; // 4 km, turning at 2 km
  const mid = station({});
  const nearTurn = station({ at: dest(P0, 90, 1900) }); // hits at 1900 and 2100 m along
  const ps = matchStations(route(outBack), [mid, nearTurn], { departure: DEP });
  const mids = ps.filter((p) => p.stationId === mid.id);
  assert.equal(mids.length, 2);
  assert.ok(Math.abs(mids[0].alongM - 1000) < 1 && Math.abs(mids[1].alongM - 3000) < 1);
  assert.ok(Math.abs(mids[0].bearing - 90) < 1 && Math.abs(mids[1].bearing - 270) < 1);
  assert.equal(ps.filter((p) => p.stationId === nearTurn.id).length, 1);
  assert.deepEqual(ps.map((p) => p.alongM), [...ps.map((p) => p.alongM)].sort((a, b) => a - b), 'route order');
});

test('tolls: a trip across 1 January uses each passing\'s own record', () => {
  const id = 4242;
  const y2026 = station({ id, prices: { small: 20 }, validFrom: '2026-01-01', validTo: '2027-01-01' });
  const y2027 = station({ id, prices: { small: 25 }, validFrom: '2027-01-01' });
  const outBack = [...east, ...[...east].reverse().slice(1)];
  // 200 m/min: station at 1 km after 5 min, again at 3 km after 15 min. 23:50 Oslo on New Year's Eve.
  const r = route(outBack, 200 / 60);
  const ps = matchStations(r, [y2026, y2027], { departure: new Date('2026-12-31T22:50:00Z') });
  assert.equal(ps.length, 2);
  assert.equal(ps[0].record, y2026);
  assert.equal(ps[1].record, y2027);
  const { total } = priceTolls(ps, [], DIESEL);
  assert.equal(total, 45);
  // A station that only opens on 1 January is not passed before midnight.
  const opens = station({ validFrom: '2027-01-01' });
  assert.equal(matchStations(r, [opens], { departure: new Date('2026-12-31T22:50:00Z') }).length, 1);
});

test('tolls: the route must pass the station\'s own road link (ramps, side and parallel roads are rejected)', () => {
  const carriageway = (off) => station({ at: dest(at1km, 0, 10), linkAt: dest(at1km, 0, off) });
  const road = (off) => station({ at: dest(at1km, 0, 10), linkAt: dest(at1km, 0, off), level: 'road' });
  const ids = (s) => matchStations(route(east), [s], { departure: DEP }).map((p) => p.stationId);
  // 10 m from the station point (inside MATCH_DIST_M) in every case; only the link point moves.
  const c3 = carriageway(3);
  const c6 = carriageway(6); // a parallel carriageway/ramp 6 m away
  assert.deepEqual(ids(c3), [c3.id]);
  assert.deepEqual(ids(c6), []);
  const r12 = road(12); // one centreline for a divided road: the route may be on the far carriageway
  const r18 = road(18);
  assert.deepEqual(ids(r12), [r12.id]);
  assert.deepEqual(ids(r18), []);
  // Still needs the station point within MATCH_DIST_M, whatever the link says.
  const farPoint = station({ at: dest(at1km, 0, 35), linkAt: at1km });
  assert.deepEqual(ids(farPoint), []);
  // No link resolved: radius-only behaviour, flagged.
  const noLink = station({ at: dest(at1km, 0, 25), link: null, axis: null });
  const p = matchStations(route(east), [noLink], { departure: DEP });
  assert.deepEqual(p.map((x) => x.stationId), [noLink.id]);
  assert.deepEqual(p[0].flags, ['axis-unknown']);
  assert.equal(p[0].linkDistM, null);
});

test('tolls: stations without a charged heading charge only along their road axis (±45°)', () => {
  const mk = (axis, m) => station({ at: dest(P0, 90, m), axis });
  const along = mk(90, 300);
  const reversed = mk(270 % 180, 600); // an axis has no direction: 90° either way
  const at40 = mk(130, 900); // 40° off → driving along it
  const at50 = mk(140, 1200); // 50° off → crossing it
  const crossing = mk(0, 1500); // a street crossing the route
  const ids = (r) => matchStations(r, [along, reversed, at40, at50, crossing], { departure: DEP }).map((p) => p.stationId);
  assert.deepEqual(ids(route(east)), [along.id, reversed.id, at40.id]);
  assert.deepEqual(ids(route([...east].reverse())), [at40.id, reversed.id, along.id], 'both ways for a two-way station');
  // A one-way station keeps the 70° charged-heading test; its axis is not tested again.
  const oneWay = station({ axis: 150, direction: { kind: 'with', chargedHeading: 150 } }); // 60° off
  const p = matchStations(route(east), [oneWay], { departure: DEP })[0];
  assert.equal(p.stationId, oneWay.id);
  assert.equal(p.axisDiff, null);
  assert.ok(Math.abs(p.headingDiff - 60) < 1);
});

test('tolls: duplicate objects at one charging point are collapsed to one passing', () => {
  // Two objects 20 m apart along the line (one per carriageway / an older twin): one passing.
  const a = station({ at: dest(at1km, 0, 3), linkAt: dest(at1km, 0, 3) });
  const b = station({ at: dest(dest(at1km, 90, 20), 0, 1), linkAt: dest(dest(at1km, 90, 20), 0, 1) });
  const ps = matchStations(route(east), [a, b], { departure: DEP });
  assert.equal(ps.length, 1);
  assert.equal(ps[0].stationId, b.id, 'the one closest to its link point');
  assert.deepEqual(ps[0].collapsed.map((c) => c.stationId), [a.id]);
  assert.ok(Math.abs(ps[0].collapsed[0].alongM - 1000) < 1);
  assert.equal(priceTolls(ps, [], DIESEL).total, 20, 'charged once');
  // A priced object wins over a closer one without a price; a known direction over an unknown one.
  const noPrice = station({ at: at1km, prices: { small: null } });
  const priced = station({ at: dest(dest(at1km, 90, 15), 0, 2), linkAt: dest(dest(at1km, 90, 15), 0, 2) });
  assert.deepEqual(matchStations(route(east), [noPrice, priced], { departure: DEP }).map((p) => p.stationId), [priced.id]);
  const unknownDir = station({ at: at1km, direction: { kind: 'unknown' } });
  const both = station({ at: dest(dest(at1km, 90, 15), 0, 2), linkAt: dest(dest(at1km, 90, 15), 0, 2) });
  assert.deepEqual(matchStations(route(east), [unknownDir, both], { departure: DEP }).map((p) => p.stationId), [both.id]);
  // Further apart than CLUSTER_GAP_M along the route: two charging points.
  const c = station({ at: dest(at1km, 90, 60) });
  assert.equal(matchStations(route(east), [a, c], { departure: DEP }).length, 2);
  // Out and back past the pair: one passing each way.
  const outBack = [...east, ...[...east].reverse().slice(1)];
  const both2 = matchStations(route(outBack), [a, b], { departure: DEP });
  assert.equal(both2.length, 2);
  assert.ok(both2.every((p) => p.collapsed.length === 1));
});

// --- pricing: NVDB -------------------------------------------------------------------------------
const nvdbRush = { small: 40, large: 90, smallEv: null, windows: [['06:30', '08:59'], ['15:00', '16:59']] };

test('tolls: NVDB rush, end inclusive to the minute', () => {
  const s = station({ rush: nvdbRush });
  const price = (t) => priceTolls([pass(s, t)], [], DIESEL).passings[0];
  assert.equal(price(osloWinter('2026-12-02', '06:29:59')).price, 20);
  assert.equal(price(osloWinter('2026-12-02', '06:30:00')).price, 40);
  const end = price(osloWinter('2026-12-02', '08:59:30'));
  assert.equal(end.price, 40);
  assert.equal(end.rush, true);
  assert.equal(end.basis, 'nvdb-estimate');
  const after = price(osloWinter('2026-12-02', '09:00:00'));
  assert.equal(after.price, 20);
  assert.equal(after.rush, false);
});

test('tolls: no rush at weekends or on public holidays', () => {
  const s = station({ rush: nvdbRush });
  const price = (t) => priceTolls([pass(s, t)], [], DIESEL).passings[0].price;
  assert.equal(price(osloWinter('2026-12-05', '07:30')), 20, 'Saturday');
  assert.equal(price(osloWinter('2026-12-06', '07:30')), 20, 'Sunday');
  assert.equal(price(new Date('2026-05-14T05:30:00Z')), 20, 'Ascension Day 07:30 CEST');
  assert.equal(price(new Date('2026-05-13T05:30:00Z')), 40, 'the Wednesday before is a rush day');
});

test('tolls: AutoPASS tag takes 20 % off NVDB prices, rounded to 2 dp', () => {
  const s = station({ prices: { small: 21.33 }, rush: { ...nvdbRush, small: 33 } });
  const tagged = (t) => priceTolls([pass(s, t)], [], { fuel: 'petrol', tag: true }).passings[0].price;
  assert.equal(tagged(osloWinter('2026-12-02', '11:00')), 17.06);
  assert.equal(tagged(osloWinter('2026-12-02', '07:00')), 26.4);
});

test('tolls: EV/hydrogen use smallEv where present, else the small price flagged ev-price-unknown', () => {
  const withEv = station({ prices: { small: 20, smallEv: 10 }, rush: { ...nvdbRush, smallEv: 15 } });
  const noEv = station({ prices: { small: 20, smallEv: null } });
  const t = osloWinter('2026-12-02', '11:00');
  const ev = priceTolls([pass(withEv, t), pass(noEv, t)], [], { fuel: 'ev', tag: false });
  assert.equal(ev.passings[0].price, 10);
  assert.deepEqual(ev.passings[0].flags, []);
  assert.equal(ev.passings[1].price, 20);
  assert.deepEqual(ev.passings[1].flags, ['ev-price-unknown']);
  assert.equal(ev.flags.evPriceUnknown, 1);
  assert.equal(priceTolls([pass(withEv, osloWinter('2026-12-02', '07:00'))], [], { fuel: 'ev', tag: true }).passings[0].price, 12);
  assert.equal(priceTolls([pass(withEv, t)], [], { fuel: 'hydrogen', tag: false }).passings[0].price, 10);
  // No EV price, with a tag: at most 70 % after the 20 % tag discount (D-132): 20 × 0.8 × 0.7 = 11.2.
  const evTag = priceTolls([pass(noEv, t)], [], { fuel: 'ev', tag: true }).passings[0];
  assert.equal(evTag.price, 11.2);
  assert.deepEqual(evTag.flags, ['ev-price-unknown']);
  assert.equal(priceTolls([pass(noEv, t)], [], { fuel: 'hydrogen', tag: true }).passings[0].price, 11.2);
  assert.equal(priceTolls([pass(noEv, t)], [], { fuel: 'phev', tag: true }).passings[0].price, 16, 'a plug-in pays petrol');
  assert.equal(priceTolls([pass(withEv, t)], [], { fuel: 'phev', tag: false }).passings[0].price, 20);
  assert.throws(() => priceTolls([], [], { fuel: 'lpg' }), /unknown fuel/);
});

test('tolls: an unknown price is never counted as 0', () => {
  const none = station({ prices: { small: null, large: null } });
  const known = station({ prices: { small: 20 } });
  const t = osloWinter('2026-12-02', '11:00');
  const r = priceTolls([pass(none, t), pass(known, t)], [], DIESEL);
  const u = r.passings.find((p) => p.stationId === none.id);
  assert.equal(u.price, null);
  assert.equal(u.basis, 'unknown');
  assert.equal(u.charged, null);
  assert.deepEqual(u.flags, ['no-price']);
  assert.equal(r.total, 20);
  assert.equal(r.flags.unknownPrice, 1);
  assert.equal(r.flags.noPrice, 1);
  assert.equal(r.flags.estimate, 1);
  // Even alone, the result says the total is incomplete rather than a clean 0.
  assert.equal(priceTolls([pass(none, t)], [], DIESEL).flags.unknownPrice, 1);
});

// --- pricing: hour rule --------------------------------------------------------------------------
const t0 = osloWinter('2026-12-02', '11:00');
const plus = (min) => new Date(t0.getTime() + min * 60000);

test('tolls: hour rule "first": later passings in the window are free; a new window opens after it', () => {
  const hr = { rule: 'first', minutes: 60, group: 7 };
  const a = station({ prices: { small: 20 }, hourRule: hr });
  const b = station({ prices: { small: 30 }, hourRule: hr });
  const c = station({ prices: { small: 25 }, hourRule: hr });
  const other = station({ prices: { small: 11 }, hourRule: { ...hr, group: 8 } });
  const r = priceTolls([pass(a, t0), pass(b, plus(30)), pass(other, plus(40)), pass(c, plus(60))], [], DIESEL);
  assert.deepEqual(r.passings.map((p) => [p.price, p.charged, p.reason]), [
    [20, true, null],
    [30, false, 'hour-rule'],
    [11, true, null], // another group is not affected
    [25, true, null], // 60 min after the first: the window has closed
  ]);
  assert.equal(r.total, 56);
  assert.equal(r.passings[0].hourRuleGroup, 'nvdb:7');
  assert.equal(r.flags.hourRuleFree, 1);
});

test('tolls: hour rule "highest": exactly one passing carries the window maximum', () => {
  const hr = { rule: 'highest', minutes: 60, group: 9 };
  const a = station({ prices: { small: 20 }, hourRule: hr });
  const b = station({ prices: { small: 30 }, hourRule: hr });
  const c = station({ prices: { small: 30 }, hourRule: hr });
  const r = priceTolls([pass(a, t0), pass(b, plus(20)), pass(c, plus(50))], [], DIESEL);
  assert.deepEqual(r.passings.map((p) => [p.price, p.charged, p.reason]), [
    [20, false, 'hour-rule'],
    [30, true, null],
    [30, false, 'hour-rule'],
  ]);
  assert.equal(r.total, 30);
});

test('tolls: hour rule with unknown duration is not applied, and flagged', () => {
  const hr = { rule: 'first', minutes: null, group: 10 };
  const a = station({ hourRule: hr });
  const b = station({ hourRule: hr });
  const r = priceTolls([pass(a, t0), pass(b, plus(5))], [], DIESEL);
  assert.equal(r.total, 40);
  for (const p of r.passings) assert.deepEqual(p.flags, ['hour-rule-duration-unknown']);
  assert.equal(r.flags.hourRuleDurationUnknown, 2);
});

test('tolls: a passing with no price does not open an hour-rule window', () => {
  const hr = { rule: 'first', minutes: 60, group: 11 };
  const none = station({ prices: { small: null }, hourRule: hr });
  const a = station({ hourRule: hr });
  const r = priceTolls([pass(none, t0), pass(a, plus(5))], [], DIESEL);
  assert.equal(r.passings[1].charged, true);
  assert.equal(r.total, 20);
});

// --- pricing: city tables and Vegvesen mode ------------------------------------------------------
const cityStation = station({ prices: { small: 99 }, rush: nvdbRush, hourRule: { rule: 'first', minutes: 60, group: 1 } });
const cityStation2 = station({ prices: { small: 99 } });
const fourPrices = (n, r) => ({ normal: n, rush: r, normalTag: n * 0.8, rushTag: r * 0.8 });
const city = {
  id: 'testcity',
  periods: [
    {
      validFrom: '2026-01-01',
      validTo: '2026-12-31',
      rush: { days: 'mon-fri', windows: [['06:30', '09:00']], exceptions: ['public-holidays', 'july'] },
      hourRule: { minutes: 60, charge: 'first', groups: [{ id: 'g' }] },
      zones: [
        {
          id: 'z',
          hourRuleGroup: 'g',
          rushApplies: true,
          stations: [{ nvdbId: cityStation.id }, { nvdbId: cityStation2.id }],
          prices: {
            petrol: fourPrices(30, 40),
            diesel: fourPrices(35, 45),
            ev: fourPrices(10, 15),
            hydrogen: { normal: null, rush: null, normalTag: null, rushTag: null },
          },
        },
      ],
    },
  ],
};

test('tolls: a city table overrides NVDB (rush end exclusive, tag, fuel, July)', () => {
  const p = (t, opts = DIESEL) => priceTolls([pass(cityStation, t)], [city], opts).passings[0];
  const off = p(osloWinter('2026-12-02', '11:00'));
  assert.deepEqual([off.price, off.basis, off.rush, off.table, off.zone], [35, 'table', false, 'testcity', 'z']);
  assert.equal(p(osloWinter('2026-12-02', '08:59:59')).price, 45);
  assert.equal(p(osloWinter('2026-12-02', '09:00:00')).price, 35, 'table end is exclusive');
  assert.equal(p(osloWinter('2026-12-02', '07:00'), { fuel: 'diesel', tag: true }).price, 36);
  assert.equal(p(osloWinter('2026-12-02', '07:00'), { fuel: 'phev', tag: false }).price, 40);
  assert.equal(p(osloWinter('2026-12-02', '07:00'), { fuel: 'ev', tag: false }).price, 15);
  assert.equal(p(new Date('2026-07-01T05:30:00Z')).price, 35, 'no rush in July');
  assert.equal(p(osloWinter('2026-12-05', '07:00')).price, 35, 'no rush on Saturday');
  // rushApplies false → never rush.
  const flat = structuredClone(city);
  flat.periods[0].zones[0].rushApplies = false;
  assert.equal(priceTolls([pass(cityStation, osloWinter('2026-12-02', '07:00'))], [flat], DIESEL).passings[0].price, 35);
  // Outside the table's period the NVDB record is used.
  const later = p(new Date('2027-01-04T10:00:00Z'));
  assert.deepEqual([later.price, later.basis], [99, 'nvdb-estimate']);
  // An id-keyed object of tables works as well as an array.
  assert.equal(priceTolls([pass(cityStation, osloWinter('2026-12-02', '11:00'))], { testcity: city }, DIESEL).total, 35);
});

test('tolls: a fuel the table does not price falls back to NVDB, flagged, keeping the table hour rule', () => {
  const r = priceTolls([pass(cityStation, osloWinter('2026-12-02', '07:00')), pass(cityStation2, osloWinter('2026-12-02', '07:10'))], [city], { fuel: 'hydrogen', tag: false });
  const [a, b] = r.passings;
  assert.equal(a.basis, 'nvdb-estimate');
  assert.equal(a.price, 40, 'NVDB rush price (no smallEv: kept as upper bound)');
  assert.deepEqual(a.flags, ['fuel-price-missing-in-table', 'ev-price-unknown']);
  assert.equal(a.hourRuleGroup, 'table:testcity:g');
  assert.equal(b.charged, false);
  assert.equal(b.reason, 'hour-rule');
  assert.equal(r.total, 40);
  assert.equal(r.flags.fuelPriceMissingInTable, 2);
});

test('tolls: table hour rule groups by zone; NVDB group of the station is ignored', () => {
  const r = priceTolls([pass(cityStation, t0), pass(cityStation2, plus(10))], [city], DIESEL);
  assert.deepEqual(r.passings.map((p) => [p.charged, p.hourRuleGroup]), [
    [true, 'table:testcity:g'],
    [false, 'table:testcity:g'],
  ]);
  assert.equal(r.total, 35);
});

test('tolls: vegvesen mode = NVDB small price, no rush, tag, hour rule or city table', () => {
  const t = osloWinter('2026-12-02', '07:30');
  const r = priceTolls([pass(cityStation, t), pass(cityStation2, new Date(t.getTime() + 60000))], [city], { fuel: 'ev', tag: true, mode: 'vegvesen' });
  assert.deepEqual(r.passings.map((p) => [p.price, p.charged, p.rush, p.basis]), [
    [99, true, false, 'nvdb-estimate'],
    [99, true, false, 'nvdb-estimate'],
  ]);
  assert.equal(r.total, 198);
});

test('tolls: daysCover parses day ranges and lists', () => {
  assert.ok(daysCover('mon-fri', 5));
  assert.ok(!daysCover('mon-fri', 6));
  assert.ok(daysCover('sat,sun', 7));
  assert.ok(daysCover('fri-mon', 7));
  assert.throws(() => daysCover('weekdays', 1), /unknown day spec/);
});

// --- real data -----------------------------------------------------------------------------------
test('tolls (real data): Oslo Bygrensen, Bærumsveien, charged inbound only, at the Oslo table price', () => {
  const stations = read('data/tolls/stations.json');
  const oslo = read('data/tolls/projects/oslo.json');
  const ID = 209148811; // Bærumsveien, Bygrensen
  const s = stations.stations.find((x) => x.id === ID);
  assert.ok(s && s.direction.chargedHeading != null);
  assert.ok(oslo.periods[0].zones.find((z) => z.id === 'bygrensen').stations.some((x) => x.nvdbId === ID));
  const h = s.direction.chargedHeading;
  // A straight road through the station's position on its own road link (the gantry's carriageway).
  const at = [s.link.lon, s.link.lat];
  const inbound = [dest(at, h + 180, 500), at, dest(at, h, 500)];
  const outbound = [...inbound].reverse();

  const offPeak = new Date('2026-12-02T10:00:00Z'); // Wednesday 11:00 Oslo
  const rush = new Date('2026-12-02T06:30:00Z'); // Wednesday 07:30 Oslo (the passing is 25 s later)

  const pin = matchStations(route(inbound), stations, { departure: offPeak });
  assert.deepEqual(pin.map((p) => p.stationId), [ID]);
  assert.equal(matchStations(route(outbound), stations, { departure: offPeak }).length, 0, 'outbound is free');

  const priced = priceTolls(pin, [oslo], DIESEL);
  assert.equal(priced.total, 42);
  assert.equal(priced.passings[0].basis, 'table');
  assert.equal(priced.passings[0].hourRuleGroup, 'table:oslo:bygrensen');

  const pinRush = matchStations(route(inbound), stations, { departure: rush });
  assert.equal(priceTolls(pinRush, [oslo], DIESEL).total, 50);
  assert.equal(priceTolls(pinRush, [oslo], { fuel: 'diesel', tag: true }).total, 40);
});
