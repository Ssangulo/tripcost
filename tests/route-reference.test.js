// Reference routes (R1 golden tests): the pricing engine on real routes recorded from FOSSGIS
// Valhalla and Statens vegvesen's route API v2. Fixtures: tests/fixtures/routes/<id>/ (see its
// README). No network: the fixtures are recorded by hand with scripts/record-reference-routes.mjs.
//
// 1. On VEGVESEN's own geometry (isolates the matcher from route differences):
//    - our matched station-id set vs the `nvdb:bomstasjon` ids Vegvesen lists (ferry collection
//      points, "Ferjeinnkrevingspunkt", excluded on both sides). Every difference is listed in
//      meta.json `expected.vegvesen.routes[i]`:
//        knownDifferences      verified, explained differences; they must still be there;
//        suspectedMatcherBugs  our side looks wrong; tolerated, but a TODO test wants them gone;
//        unresolved            not verified either way; tolerated, same TODO test.
//      Any difference NOT listed fails.
//    - duplicate NVDB objects collapsed into one passing (tolls.js CLUSTER_GAP_M) vs meta.json
//      `collapsedDuplicates` [{ kept, dropped[] }]: each one was checked by hand to be one physical
//      charging point, so a new or vanished collapse fails until it is checked and listed.
//    - Vegvesen mode (`priceTolls(…, {mode:'vegvesen'})`) vs Vegvesen's `Total_Toll small`: after
//      removing the listed differences the sums must agree (± 0.5), which checks every common
//      station's price; the exact total (known differences only) is again a TODO while bugs remain.
// 2. On VALHALLA's geometry: ferry legs match the expected crossings; Oslo inbound costs more at
//    07:30 than at 11:00; Oslo outbound pays no Bygrensen station; Stavanger→Bergen in full mode is
//    below Vegvesen's plain sum because of the hour rule; a departure at 2026-12-31 23:30 prices each
//    passing in its own year; snapshot totals (full mode, diesel, no tag, AP1, 2026-12-08 11:00 Oslo).
//
// Snapshots live in meta.json `expected.snapshot` / `expected.crossJanuary.snapshot` and are asserted
// exactly. After an intended change in the engine or the data, regenerate them with
//     UPDATE_SNAPSHOTS=1 node --test tests/route-reference.test.js
// and review the diff of tests/fixtures/routes/*/meta.json before committing. The hand-verified
// station differences are never rewritten by that flag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fromValhalla, fromVegvesenV2 } from '../src/model/route/normalize.js';
import { osloParts } from '../src/model/route/calendar.js';

const ROOT = new URL('../', import.meta.url);
const FIX = new URL('fixtures/routes/', import.meta.url);
const read = (u) => JSON.parse(readFileSync(u, 'utf8'));
const UPDATE = process.env.UPDATE_SNAPSHOTS === '1';

const IDS = [
  'trondheim-oslo', 'oslo-trondheim', 'stavanger-bergen', 'bergen-sogndal', 'oslo-inbound', 'oslo-outbound',
  'bergen-ring-in', 'bergen-ring-out', 'trondheim-cordons', 'kristiansand-stavanger', 'bodo-moskenes',
  'moss-horten', 'no-toll',
];

// The engine modules are written in parallel with these tests: skip cleanly while one is missing.
const MODULES = ['tolls.js', 'ferries.js', 'index.js'];
const missingModule = MODULES.find((f) => !existsSync(new URL(`src/model/route/${f}`, ROOT)));
const engine = missingModule
  ? null
  : {
      ...(await import('../src/model/route/tolls.js')),
      ...(await import('../src/model/route/ferries.js')),
      ...(await import('../src/model/route/index.js')),
    };

const stations = read(new URL('data/tolls/stations.json', ROOT)).stations;
const tables = ['bergen', 'kristiansand', 'nord-jaeren', 'oslo', 'trondheim'].map((t) =>
  read(new URL(`data/tolls/projects/${t}.json`, ROOT)));
const crossings = [
  ...read(new URL('data/ferries/crossings.json', ROOT)).crossings,
  ...read(new URL('data/ferries/manual.json', ROOT)).crossings,
];
const DATA = { stations, tables, crossings };
const SNAP_OPTS = { fuel: 'diesel', tag: false, vehicleClass: 'AP1', ferryDiscount: 'none' };
const SNAP_DEPARTURE = '2026-12-08T11:00:00+01:00'; // a Tuesday, outside rush, not a holiday

function load(id) {
  const dir = new URL(`${id}/`, FIX);
  const files = ['meta.json', 'valhalla.json', 'vegvesen-v2.json'];
  const absent = files.filter((f) => !existsSync(new URL(f, dir)));
  if (absent.length) return { skip: `fixture ${id}/${absent.join(', ')} missing; record it with node scripts/record-reference-routes.mjs ${id}` };
  return {
    metaUrl: new URL('meta.json', dir),
    meta: read(new URL('meta.json', dir)),
    valhalla: read(new URL('valhalla.json', dir)),
    vegvesen: read(new URL('vegvesen-v2.json', dir)),
  };
}

const valhallaTrips = (v) => [v.trip, ...(v.alternates || []).map((a) => a.trip)];

/** Vegvesen's toll listings for directions[i]: [{ id, takst }], ferry collection points excluded. */
function vegvesenStations(direction) {
  const out = [];
  for (const m of direction.features) {
    for (const rf of m.attributes.roadFeatures || []) {
      if (rf.attributeType !== 'nvdb:bomstasjon') continue;
      const v = Object.fromEntries(rf.values.map((x) => [x.key, x.value]));
      if (v.Autopass === 'Ferjeinnkrevingspunkt') continue; // 0 kr, its charge is inside the ferry price
      out.push({ id: Number(v.NVDBID), takst: Number(v.TakstLitenBil) || 0 });
    }
  }
  return out;
}

const sumBy = (list, key, val) => {
  const m = new Map();
  for (const x of list) m.set(x[key], (m.get(x[key]) || 0) + val(x));
  return m;
};
const keyOf = (e) => `${e.side}:${e.stationId}`;
const sorted = (a) => [...a].sort();

let metaDirty = new Set();
const fixtures = new Map(IDS.map((id) => [id, load(id)]));

for (const id of IDS) {
  const fx = fixtures.get(id);
  const skip = missingModule ? `src/model/route/${missingModule} not written yet` : fx.skip;

  // ---- 1. Matcher vs Vegvesen on Vegvesen's own geometry ---------------------------------------
  test(`${id}: station sets on Vegvesen geometry`, { skip }, async (t) => {
    const exp = fx.meta.expected?.vegvesen?.routes;
    assert.ok(exp, 'meta.json has no expected.vegvesen.routes');
    const features = fx.vegvesen.routes.features;
    assert.equal(exp.length, features.length, 'one expected entry per Vegvesen route');
    const departure = new Date(fx.meta.expected.departure || SNAP_DEPARTURE);

    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      const dir = fx.vegvesen.directions[i];
      const e = exp[i];
      const route = fromVegvesenV2(f, dir.summary.totalTime * 60);
      const passings = engine.matchStations(route, stations, { departure });
      const vv = vegvesenStations(dir);
      const ours = new Set(passings.map((p) => p.stationId));
      const theirs = new Set(vv.map((x) => x.id));
      const residual = new Set([
        ...[...ours].filter((s) => !theirs.has(s)).map((s) => `ours-only:${s}`),
        ...[...theirs].filter((s) => !ours.has(s)).map((s) => `vegvesen-only:${s}`),
      ]);
      const known = new Set(e.knownDifferences.map(keyOf));
      const open = new Set([...e.suspectedMatcherBugs, ...e.unresolved].map(keyOf));
      const label = `${id} route ${i}`;

      await t.test(`${label}: every difference is listed, every known difference persists`, () => {
        const unlisted = [...residual].filter((k) => !known.has(k) && !open.has(k));
        assert.deepEqual(sorted(unlisted), [], `${label}: differences not in meta.json`);
        const vanished = [...known].filter((k) => !residual.has(k));
        assert.deepEqual(sorted(vanished), [], `${label}: known differences that no longer occur (update meta.json)`);
      });

      // Vegvesen mode: NVDB base price, no rush, no tag, no hour rule, no city tables.
      const priced = engine.priceTolls(passings, tables, { fuel: 'diesel', mode: 'vegvesen' });
      const ourPrice = sumBy(priced.passings, 'stationId', (p) => (p.charged ? p.price : 0));
      const theirPrice = sumBy(vv, 'id', (x) => x.takst);
      const delta = (keys) => {
        let d = 0;
        for (const k of keys) {
          const [side, sid] = k.split(':');
          d += side === 'ours-only' ? ourPrice.get(Number(sid)) || 0 : -(theirPrice.get(Number(sid)) || 0);
        }
        return d;
      };
      const tollSmall = f.attributes['Total_Toll small'];
      assert.equal(tollSmall, e.tollSmall, `${label}: fixture toll_small changed`);

      await t.test(`${label}: Vegvesen-mode sum agrees on the common stations`, () => {
        assert.ok(Math.abs(priced.total - delta(residual) - tollSmall) <= 0.5,
          `${label}: ours ${priced.total} − differences ${delta(residual)} ≠ Vegvesen ${tollSmall}`);
      });

      await t.test(`${label}: collapsed duplicates are the verified ones`, () => {
        const got = passings.filter((p) => p.collapsed.length)
          .map((p) => ({ kept: p.stationId, dropped: p.collapsed.map((c) => c.stationId).sort((a, b) => a - b) }));
        const want = (e.collapsedDuplicates || []).map(({ kept, dropped }) => ({ kept, dropped: [...dropped].sort((a, b) => a - b) }));
        assert.deepEqual(got, want, `${label}: clusters collapsed by the matcher`);
      });

      const pending = [...open].filter((k) => residual.has(k));
      await t.test(`${label}: exact agreement (known differences only)`, {
        todo: pending.length ? `open matcher issues: ${pending.join(', ')}` : false,
      }, () => {
        assert.deepEqual(sorted([...residual].filter((k) => !known.has(k))), []);
        assert.ok(Math.abs(priced.total - delta(known) - tollSmall) <= 0.5,
          `${label}: Vegvesen mode ${priced.total}, expected ${tollSmall} + ${delta(known)}`);
      });
    }
  });

  // ---- 2. Valhalla geometry --------------------------------------------------------------------
  test(`${id}: ferries on Valhalla geometry`, { skip }, () => {
    const exp = fx.meta.expected?.ferries;
    assert.ok(exp, 'meta.json has no expected.ferries');
    const trips = valhallaTrips(fx.valhalla);
    assert.equal(exp.length, trips.length);
    trips.forEach((trip, i) => {
      const got = engine.matchFerries(fromValhalla(trip), crossings).map((m) => m.crossing?.id ?? 'UNMATCHED');
      assert.deepEqual(got, exp[i], `${id} Valhalla route ${i}`);
    });
  });

  test(`${id}: snapshot totals on Valhalla geometry (full mode, diesel, no tag, AP1)`, { skip }, () => {
    const routes = valhallaTrips(fx.valhalla).map((trip) => {
      const r = engine.priceRoute(fromValhalla(trip), DATA, { ...SNAP_OPTS, departure: new Date(SNAP_DEPARTURE) });
      return {
        tolls: r.tolls,
        tollsUnknown: r.tollsResult.flags.unknownPrice,
        ferries: r.ferries,
        ferriesUnknown: r.ferriesResult.unknown,
        stationIds: r.tollsResult.passings.map((p) => p.stationId),
      };
    });
    const snapshot = { departure: SNAP_DEPARTURE, ...SNAP_OPTS, routes };
    if (UPDATE) {
      fx.meta.expected.snapshot = snapshot;
      metaDirty.add(id);
      return;
    }
    assert.ok(fx.meta.expected?.snapshot, `no snapshot in ${id}/meta.json; run with UPDATE_SNAPSHOTS=1`);
    assert.deepEqual(snapshot, fx.meta.expected.snapshot);
  });
}

// ---- 3. Behaviour on specific routes (Valhalla geometry) ---------------------------------------
const fxOf = (id) => {
  const fx = fixtures.get(id);
  return { fx, skip: missingModule ? `src/model/route/${missingModule} not written yet` : fx.skip };
};
const price = (fx, departure, opts = {}, i = 0) =>
  engine.priceRoute(fromValhalla(valhallaTrips(fx.valhalla)[i]), DATA, { ...SNAP_OPTS, ...opts, departure: new Date(departure) });

{
  const { fx, skip } = fxOf('oslo-inbound');
  test('oslo-inbound: a weekday 07:30 departure costs more than 11:00 (diesel, no tag)', { skip }, () => {
    const rush = price(fx, '2026-12-08T07:30:00+01:00');
    const day = price(fx, SNAP_DEPARTURE);
    assert.ok(rush.tolls > day.tolls, `07:30 ${rush.tolls} vs 11:00 ${day.tolls}`);
    assert.ok(rush.tollsResult.passings.some((p) => p.rush && p.charged), 'a charged rush passing');
    const zones = new Set(day.tollsResult.passings.filter((p) => p.charged).map((p) => p.zone));
    assert.ok(zones.has('bygrensen'), 'inbound pays Bygrensen');
  });
}

{
  const { fx, skip } = fxOf('oslo-outbound');
  test('oslo-outbound: no Bygrensen station is passed (Bygrensen charges inbound only)', { skip }, () => {
    for (const dep of [SNAP_DEPARTURE, '2026-12-08T07:30:00+01:00', '2026-12-08T15:30:00+01:00']) {
      const r = price(fx, dep);
      const byg = r.tollsResult.passings.filter((p) => p.zone === 'bygrensen');
      assert.deepEqual(byg.map((p) => p.stationId), [], `departure ${dep}`);
    }
  });
}

{
  const { fx, skip } = fxOf('stavanger-bergen');
  test('stavanger-bergen: full mode is below Vegvesen\'s plain sum because of the hour rule', { skip }, () => {
    const vegvesenTotal = fx.vegvesen.routes.features[0].attributes['Total_Toll small'];
    const r = price(fx, SNAP_DEPARTURE);
    const free = r.tollsResult.passings.filter((p) => p.reason === 'hour-rule');
    assert.ok(free.length >= 1, 'the Bergen ring hour rule frees at least one passing');
    assert.ok(free.every((p) => p.table === 'bergen'), 'the freed passings are Bergen ring passings');
    assert.ok(r.tolls < vegvesenTotal, `ours ${r.tolls} vs Vegvesen ${vegvesenTotal}`);
    // Without the hour rule our sum would be higher by exactly the freed prices.
    const gross = r.tollsResult.passings.filter((p) => p.price != null).reduce((s, p) => s + p.price, 0);
    assert.ok(Math.abs(gross - r.tolls - free.reduce((s, p) => s + p.price, 0)) < 0.01);
  });
}

{
  const { fx, skip } = fxOf('no-toll');
  test('no-toll: no toll station on any route of either router', { skip }, () => {
    for (const f of fx.vegvesen.routes.features) assert.equal(f.attributes['Total_Toll small'], 0);
    fx.vegvesen.directions.forEach((d) => assert.deepEqual(vegvesenStations(d), []));
    valhallaTrips(fx.valhalla).forEach((_, i) => {
      const r = price(fx, SNAP_DEPARTURE, {}, i);
      assert.deepEqual(r.tollsResult.passings, [], `Valhalla route ${i}`);
      assert.equal(r.tolls, 0);
    });
  });
}

{
  // Cross-January: the trondheim-oslo geometry, leaving 2026-12-31 23:30 Oslo time. Each passing must
  // use the station record and the city-table period valid on its OWN date.
  const { fx, skip } = fxOf('trondheim-oslo');
  const DEP = '2026-12-31T23:30:00+01:00';
  test('trondheim-oslo departing 2026-12-31 23:30: each passing priced in its own year', { skip }, () => {
    const r = price(fx, DEP);
    const days = new Set();
    for (const p of r.tollsResult.passings) {
      const { ymd } = osloParts(p.time);
      days.add(ymd);
      assert.ok(p.record.validFrom <= ymd && (p.record.validTo == null || ymd < p.record.validTo),
        `${p.stationId} record ${p.record.validFrom}..${p.record.validTo} on ${ymd}`);
      if (p.basis === 'table') {
        const table = tables.find((t) => t.id === p.table);
        const period = table.periods.find((q) => q.validFrom <= ymd && (q.validTo == null || ymd <= q.validTo));
        const zone = period.zones.find((z) => z.id === p.zone);
        assert.equal(p.price, zone.prices.diesel[p.rush ? 'rush' : 'normal'], `${p.stationId} on ${ymd}`);
      }
    }
    assert.ok(days.has('2026-12-31') && days.has('2027-01-01'), `passings on ${[...days].join(', ')}`);
    // The Oslo passings fall in 2027 and use the 2027 Fjellinjen period, which differs from 2026's.
    const oslo2027 = r.tollsResult.passings.filter((p) => p.table === 'oslo' && osloParts(p.time).ymd === '2027-01-01');
    assert.ok(oslo2027.length > 0, 'Oslo passings after midnight');
    const p2026 = tables.find((t) => t.id === 'oslo').periods.find((q) => q.validFrom === '2026-01-01');
    assert.ok(oslo2027.every((p) => p.price !== p2026.zones.find((z) => z.id === p.zone).prices.diesel.normal),
      'the 2027 price, not the 2026 one');

    const snapshot = { departure: DEP, ...SNAP_OPTS, tolls: r.tolls, tollsUnknown: r.tollsResult.flags.unknownPrice, stationIds: r.tollsResult.passings.map((p) => p.stationId) };
    if (UPDATE) {
      fx.meta.expected.crossJanuary = { note: 'No own fixture: the trondheim-oslo Valhalla geometry with this departure.', snapshot };
      metaDirty.add('trondheim-oslo');
      return;
    }
    assert.deepEqual(snapshot, fx.meta.expected?.crossJanuary?.snapshot, 'run with UPDATE_SNAPSHOTS=1 after an intended change');
  });
}

if (UPDATE) {
  test('write updated snapshots', async () => {
    const { stable } = await import('../scripts/record-reference-routes.mjs');
    for (const id of metaDirty) {
      const fx = fixtures.get(id);
      writeFileSync(fx.metaUrl, stable(fx.meta));
    }
  });
}
