// The figures of the three guide pages (Tursum T10, D-140), computed from the recorded reference routes
// (tests/fixtures/routes/, the same answers the model tests replay) and the model, exactly as the
// calculator computes them: planTrip → fillValues → receipt. No number on a guide page is typed by hand.
// Every figure is for one fixed departure (GUIDE_DEP), so the pages are dated and reproducible; move it
// together with DEP in tests/receipt.test.js when the data no longer cover that day.
// Used by scripts/pages.mjs; checked by tests/guides.test.js.
import { readFileSync } from 'node:fs';

import { planTrip } from '../../src/route/plan.js';
import { loadRouteData } from '../../src/route/data.js';
import { receipt } from '../../src/model/receipt.js';
import { tripEnergy } from '../../src/model/energy.js';
import { defaultsFrom, defaultNodes, serviceInputs, powertrainOf } from '../../src/model/defaults.js';
import { carFromVersion, findEntry, modelKey, pickerVersions } from '../../src/model/car.js';
import { priceOptsFor, fillValues, items, ferryName, legKmOf, sailedPerWay, ROUTE_KEYS, writeRouteQuery } from '../../src/ui/routeview.js';
import { writePick } from '../../src/ui/urlstate.js';
import { loadTraced } from '../../tests/helpers/trace-fixture.js';

const root = new URL('../../', import.meta.url);
const readJson = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

/** The guides' departure: a Tuesday before Christmas, 11:00 Oslo time, the model tests' own trip. */
export const GUIDE_DEP = '2026-12-08T11:00';
/** The electric car of the EV guide: the first version the selector lists for it (most registered, D-128). */
export const EV_PICK = { id: 'tesla-model-y', year: 2024 };
/** Public places only (city centres), as a shared link names them (T8): the guides' calculator links. */
export const PLACES = {
  stavanger: { lat: 58.96998, lon: 5.73311, label: 'Stavanger' },
  bergen: { lat: 60.39299, lon: 5.32415, label: 'Bergen' },
  oslo: { lat: 59.91116, lon: 10.75003, label: 'Oslo' },
  trondheim: { lat: 63.43049, lon: 10.39506, label: 'Trondheim' },
};

const fakeValhalla = (id) => {
  const f = loadTraced(id)[0];
  return { async routes() { return { key: id, trips: [f.trip] }; }, async trace() { return f.traceLegs; } };
};

async function planOf(id, car, data, { tag = false } = {}) {
  return planTrip({
    from: { lon: 0, lat: 0, label: 'A' }, to: { lon: 1, lat: 1, label: 'B' }, withReturn: false,
    valhalla: fakeValhalla(id), data,
    priceOpts: priceOptsFor({ car, dep: GUIDE_DEP, ret: 'arrive', tag, agreement: 'none' }, null),
  });
}

/** The app's receipt for a one-way route trip (app.js modelValues + receiptCtx), as tests/receipt.test.js builds it. */
function tripReceipt(plan, values, { people = 1, basis } = {}) {
  const fill = fillValues(plan, { out: 0, back: 0 }, false);
  const v = { ...values, passengers: people, roundTrip: false };
  for (const k of ROUTE_KEYS) v[k] = fill[k];
  const mv = { ...v, legKm: legKmOf(fill.legs) };
  return { fill, rc: receipt(mv, { unknown: fill.unknown, overrides: new Set(), sailedKm: sailedPerWay(fill), energyMissing: false, basis }) };
}

/** Oslo clock "HH:MM" of an ISO time. */
const osloClock = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

/** A calculator link (query only): the page's language key, a car when one is named, the two places. */
function calcQuery(lang, { pick = null, from, to }) {
  const q = new URLSearchParams();
  q.set('lang', lang); // with no car key, the reference car (carOfQuery, as the app writes it)
  if (pick) writePick(q, pick);
  writeRouteQuery(q, { from, to, tag: null }, { privatePlaces: true });
  return q;
}

/** The prices the published guides use. */
const LIVE_COUNTRY = readJson('data/countries/no.json');
const cached = new Map(); // country object -> promise of its figures
/**
 * Every guide figure: { dep, stavangerBergen, group, ev }. Computed once per process and country.
 * @param country  the country file to price with; tests pass one with frozen prices (tests/helpers/frozen-prices.js)
 */
export function guideFigures(country = LIVE_COUNTRY) {
  if (!cached.has(country)) cached.set(country, computeFigures(country));
  return cached.get(country);
}

async function computeFigures(country) {
  const data = await loadRouteData({ readJson });
  const ref = readJson('data/cars/passat_b6_bkc.json');
  const refValues = { ...defaultsFrom(ref, country, { date: GUIDE_DEP.slice(0, 10) }), ...serviceInputs(ref), powertrain: powertrainOf(ref) };
  const refNodes = defaultNodes(ref, country, { date: GUIDE_DEP.slice(0, 10) });

  // ---- Stavanger–Bergen, one way, the reference car, with and without an AutoPASS tag.
  const sb = {};
  for (const tag of [false, true]) {
    const plan = await planOf('stavanger-bergen', ref, data, { tag });
    const alt = plan.out[0];
    const { fill, rc } = tripReceipt(plan, refValues);
    const its = items(alt);
    sb[tag ? 'tag' : 'noTag'] = {
      fill, rc,
      ferries: its.filter((x) => x.kind === 'ferry').map((x) => ({ name: x.name, price: x.price })),
      tolls: its.filter((x) => x.kind === 'toll').map((x) => {
        const p = alt.priced.tollsResult.passings.find((q) => q.alongM === x.alongM);
        return { name: x.name, price: x.price, hourRule: x.note === 'hour-rule', estimate: x.tags.includes('estimate'), rush: !!p.rush, clock: p.time ? osloClock(p.time) : null };
      }),
      crossings: alt.priced.ferriesResult.crossings,
      passings: alt.priced.tollsResult.passings,
      routeKm: alt.priced.distanceKm,
    };
  }
  const nt = sb.noTag;
  if (!nt.rc.complete || !sb.tag.rc.complete) throw new Error('guides: Stavanger–Bergen has an unpriced item on GUIDE_DEP');
  // The ferry price lists and the city toll table in force on that day (their periods, from data/).
  const crossingRecord = (id) => data.crossings.find((c) => c.id === id);
  const ferryPeriods = nt.crossings.map((c) => {
    const rec = crossingRecord(c.crossingId);
    return { name: ferryName(c), validFrom: rec.validFrom, validTo: rec.validTo, operator: rec.operator, tollShare: c.tollShare };
  });
  const tableIds = [...new Set(nt.passings.map((p) => p.table).filter(Boolean))];
  const tables = tableIds.map((id) => {
    const tb = data.tables.find((t) => t.id === id);
    const day = GUIDE_DEP.slice(0, 10);
    const period = tb.periods.find((p) => p.validFrom <= day && (!p.validTo || day <= p.validTo));
    return { id, name: tb.name, operator: tb.operator, validFrom: period.validFrom, validTo: period.validTo, url: tb.source.url, rush: period.rush?.windows ?? [], hourRule: period.hourRule ?? null };
  });
  // What the old bug (A1) did: the sea km counted as driving. The same inputs with the route's full length.
  const asDriven = receipt({ ...refValues, distanceKm: Math.round(nt.routeKm * 10) / 10, tolls: nt.fill.tolls, ferries: nt.fill.ferries, passengers: 1, roundTrip: false }, {}).total;
  const stavangerBergen = {
    drivenKm: nt.fill.distanceKm, sailedKm: nt.fill.sailed.outKm, routeKm: nt.routeKm,
    noTag: { rc: nt.rc, ferries: nt.ferries, tolls: nt.tolls },
    tag: { rc: sb.tag.rc, ferries: sb.tag.ferries, tolls: sb.tag.tolls },
    ferryPeriods, tables, asDriven,
    fuelPrice: { value: refValues.fuelPrice, date: refNodes.fuelPrice.source.date },
    consumption: refValues.consumptionL100,
    link: (lang) => calcQuery(lang, { from: PLACES.stavanger, to: PLACES.bergen }),
  };

  // ---- The same trip for four (and for three: the driver left out), no tag (T8's tested case).
  const plan = await planOf('stavanger-bergen', ref, data);
  const groupOf = (people, basis) => tripReceipt(plan, refValues, { people, basis }).rc;
  const group = {
    people: 4,
    expenses: groupOf(4, 'expenses'),
    withWear: groupOf(4, 'withWear'),
    withoutDriver: groupOf(3, 'expenses'),
    link: (lang) => { const q = calcQuery(lang, { from: PLACES.stavanger, to: PLACES.bergen }); q.set('passengers', '4'); return q; },
  };

  // ---- An electric car, Oslo–Trondheim one way, summer and winter, home and fast charging.
  const idx = readJson('data/catalogue/index.json');
  const entry = findEntry(idx, EV_PICK.id);
  const make = readJson(`data/catalogue/makes/${entry.makeFile}`);
  const version = pickerVersions(make, modelKey(entry), EV_PICK.year)[0];
  const gap = readJson('data/catalogue/gap.json');
  const arch = Object.fromEntries(['classes', 'chassis', 'powertrain'].map((f) => [f, readJson(`data/archetypes/${f}.json`)]));
  const ev = carFromVersion(version, { make: entry.make, model: entry.model, year: EV_PICK.year, id: version.v }, ref, gap, arch);
  const otPlan = await planOf('oslo-trondheim', ev, data);
  const otFill = fillValues(otPlan, { out: 0, back: 0 }, false);
  const km = otFill.distanceKm;
  const seasons = {};
  for (const season of ['summer', 'winter']) {
    const nodes = defaultNodes(ev, country, { season, date: GUIDE_DEP.slice(0, 10) });
    const v = Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, n.value]));
    const p = { ...v, powertrain: powertrainOf(ev), roundTrip: false, distanceKm: km };
    const e = tripEnergy(p, km);
    seasons[season] = {
      kwh100: v.kwh100, kwh: e.homeKwh + e.fastKwh,
      homeKm: e.homeKwh / (v.kwh100 / 100), fastKm: e.fastKwh / (v.kwh100 / 100),
      homeKwh: e.homeKwh, fastKwh: e.fastKwh, homeCost: e.homeCost, fastCost: e.fastCost, cost: e.cost,
      allHome: (e.homeKwh + e.fastKwh) * v.elHome, allFast: (e.homeKwh + e.fastKwh) * v.elFast,
      // The assumptions that move it: the fast-charging price at its sourced low and high, the
      // home price at its high (before the government's support), and leaving at 80 % instead of full.
      fastLow: e.fastKwh * nodes.elFast.low, fastHigh: e.fastKwh * nodes.elFast.high,
      homeHigh: e.homeKwh * nodes.elHome.high,
      start80: tripEnergy({ ...p, chargeStart: nodes.chargeStart.low }, km).cost,
      nodes,
    };
  }
  const w = seasons.winter.nodes;
  const diesel = receipt({ ...refValues, distanceKm: km, tolls: 0, ferries: 0, parking: 0, passengers: 1, roundTrip: false }, {}).parts.fuel;
  const evFig = {
    car: { make: entry.make, model: entry.model, year: EV_PICK.year, label: ev.label, officialKwh100: version.wh / 10, rangeKm: version.range, batteryKwh: w.batteryKwh.value },
    km, seasons, diesel,
    elHome: { value: w.elHome.value, low: w.elHome.low, high: w.elHome.high, date: w.elHome.source.date },
    elFast: { value: w.elFast.value, low: w.elFast.low, high: w.elFast.high, date: w.elFast.source.date },
    chargeStart: w.chargeStart.value, chargeStartLow: w.chargeStart.low, chargeReserve: w.chargeReserve.value,
    link: (lang) => calcQuery(lang, { pick: { id: EV_PICK.id, year: EV_PICK.year, v: version.v }, from: PLACES.oslo, to: PLACES.trondheim }),
  };
  return { dep: GUIDE_DEP, stavangerBergen, group, ev: evFig };
}
