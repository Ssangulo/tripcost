// Toll matching and pricing for the route planner (phase R1). Pure functions, no DOM, no fetch.
//
//   matchStations(route, stations, { departure }) → passings in route order (one per charging point)
//   priceTolls(passings, tables, { fuel, tag, mode }) → { total, passings, flags }
//
// Data: data/tolls/stations.json (NVDB type 45, one record per station id and validity period;
// validFrom inclusive, validTo EXCLUSIVE, as NVDB's sluttdato) and data/tolls/projects/*.json (city
// tables; period validFrom/validTo both INCLUSIVE). Formulas: docs/METHODS.md.
//
// NOT modelled (assumption A-18), each errs towards the higher price:
// - Monthly passing caps (passeringstak, A-13): they need an AutoPASS agreement and depend on the
//   whole month's driving, not on one trip. Tables carry them as information only.
// - Trondheim's special rules (Tverrforbindelsen and Moholt; `hourRule.specialRules` in
//   trondheim.json): they need an agreement and concern very local trips.
// - Takstgruppe 2 (vehicles over 3,500 kg) and every other vehicle class: only takstgruppe 1
//   ("small") prices are used.
// - Discounts other than the AutoPASS tag discount (e.g. local passes, exemptions).
import { segmentsNear, angleDiff, haversineM } from './geo.js';
import { timeAt } from './normalize.js';
import { osloParts, isNorwegianPublicHoliday, isRushException, inWindows } from './calendar.js';

/** A passing = the route comes within this many metres of a station point (D-041). */
export const MATCH_DIST_M = 30;
/** One-way stations charge only when the route heading is within this many degrees of chargedHeading (D-041). */
export const HEADING_TOL_DEG = 70;
/** Hits on the same station more than this far apart along the route are separate passes (D-041). */
export const REPASS_GAP_M = 300;

// Ramps, side roads and parallel roads (decision proposed with this change; evidence from the
// reference routes in tests/fixtures/routes, measured on Vegvesen's and Valhalla's geometry):
// each station carries its NVDB road link (`direction.axisHeading`, `link`, built by
// scripts/build-tolls.mjs). The 30 m radius alone also catches on-ramps and roads beside the route
// (Lysaker, Strandveien, Tempeveien, Stokkaveien: 7–29 m from the main line), and most of them run
// parallel to it, so an axis test alone cannot reject them. What separates them is the distance from
// the route to the station's position ON ITS OWN ROAD LINK:
/**
 * Max distance route ↔ link point when the link is the carriageway itself (link.level 'carriageway').
 * Both lines are carriageway centrelines, so a route on that carriageway passes within half its width
 * (≈ 3.5 m for two 3.5 m lanes); 4 m allows 0.5 m for drawing differences. Evidence: every station
 * Vegvesen lists on such a link was ≤ 0.7 m from the route on both geometries (OSM roads in Norway are
 * largely imported from NVDB); every rejected ramp/side road was ≥ 4.9 m away (Hofstad ramp 4.9–5.3,
 * Dolviken ramp 5.7, Lysakerlokket on-ramp 7.3–7.7, Sjølyst on-ramp 12.4, others 16–30 m).
 */
export const LINK_DIST_CARRIAGEWAY_M = 4;
/**
 * Max distance route ↔ link point when NVDB draws ONE centreline for a whole divided road (link.level
 * 'road', detaljnivå "Vegtrase"): a route on either carriageway lies up to half the road's width away
 * (8 lanes × 3.5 m / 2 = 14 m, + 1 m). Evidence: listed stations on such links were 2–10.7 m away
 * (Fjøsangerveien 10.7, Alnabru 9.6, Furuset 9.3); no ramp or side road sits on a 'road'-level link.
 */
export const LINK_DIST_ROAD_M = 15;
/**
 * Stations without a charged heading (two-way, unknown, unresolved one-way) must have the route run
 * along their road axis: within this many degrees of `direction.axisHeading`, either way. Listed
 * stations were within 14° (Storemyr, a curve); crossing streets inside the radius were 79–85° off
 * (Teisenveien, Smalvollveien, Damsgårdsveien). 45° is the midpoint and the D-037 agreement limit.
 * One-way stations keep the 70° charged-heading test (their charged heading is the same axis).
 */
export const AXIS_TOL_DEG = 45;
/**
 * Passings this close along the route belong to one physical charging point and are collapsed to one
 * (NVDB holds duplicate objects for some gantries: one per carriageway, or an older-price twin, 4–26 m
 * apart). Distinct charge points on one route are far further apart (the closest pair Vegvesen lists on
 * the reference routes is several hundred metres apart); a ramp gantry next to a main-line gantry cannot
 * both be driven through. Kept: a station with a price, then one not rescued by a toll gantry (D-046),
 * then one with a known direction/axis, then the closest to its link point, then to its station point,
 * then the lower id.
 */
export const CLUSTER_GAP_M = 50;
/** The link point is searched for this far along the route either side of the station-point hit. */
const LINK_WINDOW_M = 100;

/**
 * AutoPASS tag discount for NVDB-only stations (D-040, A-17). Source: Statens vegvesen
 * Vegdirektoratet, "Takstretningslinjer for bompengeprosjekt på offentlig veg" (February 2025),
 * section 11 "Rabattordninger": "Brikkerabatt: Det gis 20 prosent rabatt for kjøretøy i
 * takstgruppe 1." All discounts require a valid user agreement and tag ("Alle rabatter betinger
 * gyldig brukeravtale og brikke med en AutoPASS-utsteder"); the zero-emission discount is given
 * after the tag discount, so applying 20 % to an EV price is consistent with the rule.
 * https://www.autopass.no/siteassets/filer-og-vedlegg/04.-takstretningslinjene/takstretninglinjer-for-bompengeprosjekt-pa-offentlig-veg---februar-2025.pdf
 * (checked 2026-12-04; listed at https://www.autopass.no/no/bompengebransjen/takstretningslinjene/).
 */
export const NVDB_TAG_DISCOUNT = 0.2;

/**
 * Zero-emission cars at NVDB-only stations without an EV price (D-132, A-17): with a tag they pay at
 * most 70 % of the price after the tag discount. Source: the same Takstretningslinjer (February 2025),
 * section 11: "Nullutslippskjøretøy: Det gis 30-100 prosent rabatt i takstgruppe 1, hvor rabatten gis
 * etter fratrekk av brikkerabatt"; section 7: "Nullutslippskjøretøy skal ikke betale mer enn 70 prosent
 * av takstklasse bensin for takstgruppe 1". Every discount needs a tag (section 11), so without one the
 * ordinary price stays. Still an upper bound (the project may give more), flagged ev-price-unknown.
 */
export const NVDB_ZERO_EMISSION_MAX_SHARE = 0.7;

export const FUELS = ['petrol', 'diesel', 'ev', 'hydrogen', 'phev'];
const ZERO_EMISSION = new Set(['ev', 'hydrogen']);
const DAY_NAMES = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };

/** Round money to øre (2 decimals). */
export const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

const stationList = (stations) => (Array.isArray(stations) ? stations : stations?.stations || []);
const validOnStation = (r, ymd) => r.validFrom <= ymd && (r.validTo == null || ymd < r.validTo);
const validOnPeriod = (p, ymd) => p.validFrom <= ymd && (p.validTo == null || ymd <= p.validTo);

/**
 * Direction rules of one station hit (D-037, D-043), shared by normal matching and gantry rescue.
 * A one-way station needs the heading of travel within HEADING_TOL_DEG of its charged heading; any
 * other station needs the route along its road axis (AXIS_TOL_DEG, either way) where the axis is known.
 * Returns { ok, reason ('free-direction'|'off-axis'|null), headingDiff|null, axisDiff|null, flags[] }.
 */
export function directionCheck(record, hit) {
  const dir = record.direction || { kind: 'unknown', chargedHeading: null };
  const flags = [];
  let headingDiff = null;
  let axisDiff = null;
  let reason = null;
  if ((dir.kind === 'with' || dir.kind === 'against') && dir.chargedHeading != null) {
    headingDiff = angleDiff(hit.bearing, dir.chargedHeading);
    if (headingDiff > HEADING_TOL_DEG) reason = 'free-direction'; // driving the free direction
  } else {
    if (dir.kind !== 'both') flags.push('direction-unknown');
    if (dir.axisHeading != null) {
      const d = angleDiff(hit.bearing, dir.axisHeading);
      axisDiff = Math.min(d, 180 - d);
      if (axisDiff > AXIS_TOL_DEG) reason = 'off-axis'; // crossing the station's road, not driving along it
    } else flags.push('axis-unknown');
  }
  return { ok: reason === null, reason, headingDiff, axisDiff, flags };
}

/** Distance from the route to the station's link point within LINK_WINDOW_M of the hit, or null. */
function linkDistance(route, link, hit, tol) {
  const near = segmentsNear(route, [link.lon, link.lat], tol).filter((h) => Math.abs(h.alongM - hit.alongM) <= LINK_WINDOW_M);
  return near.length ? Math.min(...near.map((h) => h.distM)) : null;
}

/**
 * One pass of the route by one station: its outcome and, when it is or could be a passing, the passing.
 * outcome: 'accepted' | 'link' (rejected ONLY by the link check: a gantry may rescue it) |
 * 'free-direction' | 'off-axis' | 'not-in-operation' | 'ferry-collection-point'.
 */
function evaluatePass(route, id, records, hit, departure) {
  const time = new Date(departure.getTime() + Math.round(timeAt(route, hit.alongM) * 1000));
  const { ymd } = osloParts(time);
  const record = records.find((r) => validOnStation(r, ymd));
  const base = { stationId: id, hit, time, record: record || null };
  if (!record) return { ...base, outcome: 'not-in-operation' };
  // Ferry collection point: its charge is inside the ferry price.
  if (record.type === 'ferry') return { ...base, outcome: 'ferry-collection-point' };
  // Road link: the route must pass close to the station's position on its own link.
  let linkDistM = null;
  let linkOk = true;
  const link = record.link;
  if (link && link.lat != null && link.lon != null) {
    linkDistM = linkDistance(route, link, hit, link.level === 'road' ? LINK_DIST_ROAD_M : LINK_DIST_CARRIAGEWAY_M);
    linkOk = linkDistM != null; // otherwise a ramp, side road or parallel road (or OSM strays from NVDB)
  }
  const dc = directionCheck(record, hit);
  if (!dc.ok) return { ...base, outcome: dc.reason, linkOk };
  const flags = [...dc.flags];
  if (!link) flags.push('axis-unknown');
  const passing = {
    stationId: id,
    record,
    name: record.name,
    alongM: hit.alongM,
    distM: hit.distM,
    linkDistM,
    bearing: hit.bearing,
    headingDiff: dc.headingDiff,
    axisDiff: dc.axisDiff,
    time,
    flags: [...new Set(flags)],
    collapsed: [],
  };
  return { ...base, outcome: linkOk ? 'accepted' : 'link', passing };
}

/**
 * Every toll passing along the route, in route order.
 * stations: the stations.json object or its `stations` array. departure: Date of leaving.
 * Geometry is matched once per station id; the record used for each passing is the one valid on
 * that passing's own Oslo date (a trip across 1 January uses each year's record).
 * Each passing: { stationId, record, name, alongM, distM, linkDistM|null, bearing, headingDiff|null,
 * axisDiff|null, time, flags[], collapsed[] } where collapsed lists the duplicate passings merged into
 * this one ({ stationId, name, alongM, distM, linkDistM }).
 */
export function matchStations(route, stations, opts = {}) {
  return matchStationsDetailed(route, stations, opts).passings;
}

/**
 * matchStations plus the toll-gantry check (D-046). route.gantries = [{ idx, alongM, lonlat }] are the
 * OpenStreetMap toll_gantry nodes the route drives through (Valhalla /trace_attributes, trace.js
 * applyTrace); absent, or route.gantryCheck 'unavailable' = not checked, and then the passings are
 * exactly matchStations'. Returns { passings, gantries } where gantries is null when not checked, else
 * one entry per gantry, in route order:
 *   { idx, alongM, lonlat, status, stationId?, reason? } with status
 *   'in-ferry'   inside a ferry leg, or (reason 'ferry-terminal') unexplained and at most
 *                FERRY_TERMINAL_M before one: a ferry check-in reader; skipped;
 *   'explained'  a station point was hit within GANTRY_ALONG_M along the route, whatever its outcome
 *                (reason = that outcome: accepted, free-direction, off-axis, not-in-operation,
 *                ferry-collection-point, link-accepted-elsewhere, rescued); adds nothing;
 *   'ignored'    on IGNORED_GANTRIES (verified stale OSM gantry); reason from the list;
 *   'rescued'    the best station within GANTRY_ALONG_M rejected ONLY by the link check (same
 *                direction rules) becomes a passing flagged 'rescued-by-gantry'; one per gantry;
 *   'unmatched'  nothing above: a possible toll we cannot identify. A warning only, never a price.
 * Rescued passings are added before the 50 m clustering, so they cluster, collapse and price like
 * any other passing.
 */
export function matchStationsDetailed(route, stations, { departure } = {}) {
  if (!(departure instanceof Date) || Number.isNaN(departure.getTime())) {
    throw new TypeError('matchStations: options.departure must be a valid Date');
  }
  const byId = new Map();
  for (const r of stationList(stations)) {
    if (!byId.has(r.id)) byId.set(r.id, []);
    byId.get(r.id).push(r);
  }
  const out = [];
  const candidates = [];
  for (const [id, records] of byId) {
    const { lon, lat } = records[0];
    if (lon == null || lat == null) continue;
    const hits = segmentsNear(route, [lon, lat], MATCH_DIST_M);
    if (hits.length === 0) continue;
    // Split hits into passes (gap > REPASS_GAP_M along the route), keep the closest hit of each.
    const passes = [];
    let current = null;
    let lastAlong = -Infinity;
    for (const h of hits) {
      if (!current || h.alongM - lastAlong > REPASS_GAP_M) passes.push((current = h));
      else if (h.distM < current.distM) passes[passes.length - 1] = current = h;
      lastAlong = h.alongM;
    }
    for (const hit of passes) {
      const c = evaluatePass(route, id, records, hit, departure);
      candidates.push(c);
      if (c.outcome === 'accepted') out.push(c.passing);
    }
  }
  // No trace, or a trace whose shape could not be trusted (trace.js gantryCheck 'unavailable'): no check.
  const traced = Array.isArray(route.gantries) && route.gantryCheck !== 'unavailable';
  const gantries = traced ? checkGantries(route, route.gantries, candidates, out) : null;
  out.sort((a, b) => a.alongM - b.alongM);
  return { passings: collapseClusters(out), gantries };
}

/**
 * Toll gantries along the route (OpenStreetMap toll_gantry nodes) are matched to station hits within
 * this many metres along the route. Evidence (trace fixtures, 2026-12-04): every gantry next to a
 * matched station lay 0–42 m from it along the route, except E6 Lodalen at 73 m (a second NVDB object of the same
 * gantry); distinct charge points on one route are several hundred metres apart.
 */
export const GANTRY_ALONG_M = 100;
/**
 * A gantry no station explains, this many metres or less along the route BEFORE a ferry leg starts, is
 * the ferry's check-in reader (its charge is inside the ferry price): status 'in-ferry', reason
 * 'ferry-terminal', not a warning. Evidence (2026-12-04): the only two unexplained gantries on the 23
 * traced reference trips are ferry-lane gantries 370 m before the Mortavika leg (OSM node 7355086897,
 * beside the toll_booth "Boknafjordsambandet", operator Fjord1) and 322 m before the Moss leg (OSM node
 * 13255365327, on the queue lanes of "Moss fergekai"). Checked only after the rescue step, so it never
 * hides a station the link check rejected.
 */
export const FERRY_TERMINAL_M = 500;
/** An ignore-list entry matches a gantry within this many metres. */
export const GANTRY_IGNORE_M = 30;
/**
 * OpenStreetMap toll gantries verified to charge nothing (e.g. left over from an ended toll project).
 * Each entry: { lonlat: [lon, lat], reason, source, checked }. A listed gantry is reported as
 * 'ignored' instead of 'unmatched'; it never removes or adds a passing.
 */
export const IGNORED_GANTRIES = [
  {
    // E6 Svinesund bridge (Norway–Sweden). Seen on every traced route to Sweden (fixtures
    // trondheim-madrid, trondheim-hamburg, km 601.9); NVDB has no station here.
    lonlat: [11.250897, 59.097211],
    reason: 'Svinesund bridge: toll collection ended 2021-03-15 14:00',
    source: 'https://www.regjeringen.no/no/aktuelt/bompengeinnkrevingen-pa-svinesund-avsluttes-15.-mars/id2835372/',
    checked: '2026-12-11',
  },
];

/** Classifies each gantry; pushes rescued passings onto `accepted` (mutates it). */
function checkGantries(route, gantries, candidates, accepted) {
  const acceptedIds = new Set(accepted.map((p) => p.stationId));
  const rescued = new Set();
  const ferries = route.ferries || [];
  const out = [];
  for (const g of [...gantries].sort((a, b) => a.alongM - b.alongM)) {
    const base = { idx: g.idx, alongM: g.alongM, lonlat: g.lonlat };
    if (ferries.some((f) => g.idx >= f.fromIdx && g.idx <= f.toIdx)) {
      out.push({ ...base, status: 'in-ferry' });
      continue;
    }
    // Station hits near the gantry: nearest along the route first (to the metre), then nearest to the
    // route, then the lower id.
    const gap = (c) => Math.round(Math.abs(c.hit.alongM - g.alongM));
    const near = candidates
      .filter((c) => Math.abs(c.hit.alongM - g.alongM) <= GANTRY_ALONG_M)
      .sort((a, b) => gap(a) - gap(b) || a.hit.distM - b.hit.distM || a.stationId - b.stationId);
    // Reported: a station charged here (accepted or already rescued) if any, else the nearest other.
    const explainedBy = near.find((c) => c.outcome === 'accepted' || rescued.has(c)) ||
      near.find((c) => c.outcome !== 'link' || acceptedIds.has(c.stationId));
    if (explainedBy) {
      const reason = explainedBy.outcome !== 'link' ? explainedBy.outcome
        : rescued.has(explainedBy) ? 'rescued' : 'link-accepted-elsewhere';
      out.push({ ...base, status: 'explained', stationId: explainedBy.stationId, reason });
      continue;
    }
    const ignored = IGNORED_GANTRIES.find((x) => haversineM(x.lonlat, g.lonlat) <= GANTRY_IGNORE_M);
    if (ignored) {
      out.push({ ...base, status: 'ignored', reason: ignored.reason });
      continue;
    }
    if (near.length) {
      // Every candidate left was rejected only by the link check and passes the direction rules.
      const c = near[0];
      rescued.add(c);
      const link = c.record.link;
      accepted.push({
        ...c.passing,
        linkDistM: linkDistance(route, link, c.hit, LINK_WINDOW_M), // measured, for the record
        flags: [...c.passing.flags, 'rescued-by-gantry'],
      });
      out.push({ ...base, status: 'rescued', stationId: c.stationId });
      continue;
    }
    if (ferries.some((f) => g.idx <= f.fromIdx && route.cumM[f.fromIdx] - g.alongM <= FERRY_TERMINAL_M)) {
      out.push({ ...base, status: 'in-ferry', reason: 'ferry-terminal' });
      continue;
    }
    out.push({ ...base, status: 'unmatched', reason: 'no-station-nearby' });
  }
  return out;
}

const UNCERTAIN = new Set(['direction-unknown', 'axis-unknown']);
/** Sort key for choosing the passing kept from a cluster (see CLUSTER_GAP_M); lower is better. */
const rank = (p) => [
  p.record.prices?.small == null ? 1 : 0,
  p.flags.includes('rescued-by-gantry') ? 1 : 0, // a station that passed every check beats a rescued one
  p.flags.some((f) => UNCERTAIN.has(f)) ? 1 : 0,
  p.linkDistM ?? Infinity,
  p.distM,
  p.stationId,
];
function better(a, b) {
  const ra = rank(a);
  const rb = rank(b);
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] < rb[i] ? a : b;
  return a;
}

/** Collapses passings within CLUSTER_GAP_M along the route (from the cluster's first) into one. */
function collapseClusters(passings) {
  const out = [];
  for (let i = 0; i < passings.length; ) {
    let j = i + 1;
    while (j < passings.length && passings[j].alongM - passings[i].alongM <= CLUSTER_GAP_M) j++;
    const cluster = passings.slice(i, j);
    const keep = cluster.reduce(better);
    keep.collapsed = cluster.filter((p) => p !== keep).map((p) => ({
      stationId: p.stationId, name: p.name, alongM: p.alongM, distM: p.distM, linkDistM: p.linkDistM,
    }));
    out.push(keep);
    i = j;
  }
  return out;
}

/** "mon-fri", "mon-sun", "sat,sun", "mon-fri,sun" → does it cover weekday (1 = Mon … 7 = Sun)? */
export function daysCover(spec, weekday) {
  for (const part of String(spec).toLowerCase().split(',')) {
    const [a, b = a] = part.trim().split('-');
    const from = DAY_NAMES[a];
    const to = DAY_NAMES[b];
    if (!from || !to) throw new Error(`daysCover: unknown day spec "${spec}"`);
    if (from <= to ? weekday >= from && weekday <= to : weekday >= from || weekday <= to) return true;
  }
  return false;
}

/** stationId → [{ table, period, zone }] over every table/period/zone. */
function indexTables(tables) {
  const list = Array.isArray(tables) ? tables : tables ? Object.values(tables) : [];
  const idx = new Map();
  for (const table of list) {
    for (const period of table.periods || []) {
      for (const zone of period.zones || []) {
        for (const s of zone.stations || []) {
          if (!idx.has(s.nvdbId)) idx.set(s.nvdbId, []);
          idx.get(s.nvdbId).push({ table, period, zone });
        }
      }
    }
  }
  return idx;
}

/** NVDB estimate for one passing. Returns { price|null, rush, flags[] }. */
function nvdbPrice(record, parts, fuel, tag) {
  const flags = [];
  const base = record.prices?.small;
  if (base == null) return { price: null, rush: false, flags };
  const r = record.rush;
  const rush =
    r != null &&
    r.small != null &&
    parts.weekday <= 5 &&
    !isNorwegianPublicHoliday(parts.ymd) &&
    inWindows(parts.minutes, r.windows, { endInclusive: true });
  let price = rush ? r.small : base;
  if (ZERO_EMISSION.has(fuel)) {
    const ev = rush ? r.smallEv : record.prices.smallEv;
    if (ev != null) price = ev;
    else {
      flags.push('ev-price-unknown'); // an upper bound: the guideline's least discount (D-132)
      if (tag) price *= NVDB_ZERO_EMISSION_MAX_SHARE;
    }
  }
  if (tag) price *= 1 - NVDB_TAG_DISCOUNT;
  return { price: round2(price), rush, flags };
}

/** Passings at the same instant: the way out's first (a joint pricing of both legs, see index.js pricePair). */
const LEG_ORDER = { out: 0, back: 1 };

/**
 * Price matched passings.
 * tables: array (or id-keyed object) of city tables from data/tolls/projects/.
 * opts: { fuel: 'petrol'|'diesel'|'ev'|'hydrogen'|'phev' (phev pays petrol), tag: boolean,
 *         mode: 'full' (default) | 'vegvesen' }.
 * 'vegvesen' reproduces Statens vegvesen's route planner: NVDB prices.small only, no rush, no tag,
 * no hour rule, no city tables (for the reference tests).
 * Each passing gains { price (list price for this vehicle, null if unknown), charged (true/false;
 * null when the price is unknown), basis 'table'|'nvdb-estimate'|'unknown', rush, reason
 * ('hour-rule'|null), flags[], table|null, zone|null, hourRuleGroup|null }.
 * total = sum of charged prices; unknown prices are never counted as 0, only counted in flags.
 * Passings may come from both legs of a return trip (field `leg`, 'out'|'back'): one clock, so an
 * hour-rule window opened on the way out also covers the way back (index.js pricePair, D-146).
 */
export function priceTolls(passings, tables, opts = {}) {
  const { tag = false, mode = 'full' } = opts;
  if (!FUELS.includes(opts.fuel)) throw new Error(`priceTolls: unknown fuel "${opts.fuel}"`);
  if (mode !== 'full' && mode !== 'vegvesen') throw new Error(`priceTolls: unknown mode "${mode}"`);
  const fuel = opts.fuel === 'phev' ? 'petrol' : opts.fuel;
  const index = mode === 'full' ? indexTables(tables) : new Map();

  const priced = [...passings]
    .sort((a, b) => a.time - b.time || (LEG_ORDER[a.leg] ?? 0) - (LEG_ORDER[b.leg] ?? 0) || a.alongM - b.alongM)
    .map((p) => {
      const flags = [...(p.flags || [])];
      const out = { ...p, price: null, charged: null, basis: 'unknown', rush: false, reason: null, flags, table: null, zone: null, hourRuleGroup: null };
      let hr = null; // { key, minutes, charge }

      if (mode === 'vegvesen') {
        const small = p.record.prices?.small;
        if (small != null) Object.assign(out, { price: small, basis: 'nvdb-estimate' });
      } else {
        const parts = osloParts(p.time);
        const hit = (index.get(p.stationId) || []).find((e) => validOnPeriod(e.period, parts.ymd));
        let nvdb = true;
        if (hit) {
          const { table, period, zone } = hit;
          const rr = period.rush;
          const rush =
            !!zone.rushApplies &&
            rr != null &&
            daysCover(rr.days, parts.weekday) &&
            inWindows(parts.minutes, rr.windows, { endInclusive: false }) &&
            !isRushException(parts.ymd, rr.exceptions);
          const v = zone.prices?.[fuel]?.[(rush ? 'rush' : 'normal') + (tag ? 'Tag' : '')];
          if (v != null) {
            Object.assign(out, { price: v, basis: 'table', rush });
            nvdb = false;
          } else flags.push('fuel-price-missing-in-table');
          Object.assign(out, { table: table.id, zone: zone.id });
          // The station sits in the operator's hour-rule area even when the NVDB price is used.
          if (period.hourRule && zone.hourRuleGroup != null) {
            hr = { key: `table:${table.id}:${zone.hourRuleGroup}`, minutes: period.hourRule.minutes, charge: period.hourRule.charge };
          }
        }
        if (nvdb) {
          const est = nvdbPrice(p.record, parts, fuel, tag);
          flags.push(...est.flags);
          if (est.price != null) Object.assign(out, { price: est.price, basis: 'nvdb-estimate', rush: est.rush });
        }
        if (!hit && p.record.hourRule) {
          const h = p.record.hourRule;
          hr = { key: `nvdb:${h.group}`, minutes: h.minutes, charge: h.rule };
        }
      }

      if (out.price == null) {
        out.basis = 'unknown';
        out.rush = false;
        flags.push('no-price');
      } else {
        out.charged = true;
        if (hr && hr.minutes == null) flags.push('hour-rule-duration-unknown');
        else if (hr) out.hourRuleGroup = hr.key;
      }
      return { out, hr: out.price != null && hr && hr.minutes != null ? hr : null };
    });

  // Hour rule: a window opens at the first priced passing of a group and lasts `minutes`.
  const open = new Map(); // key → current window { end, charge, members[] }
  const windows = [];
  for (const { out, hr } of priced) {
    if (!hr) continue;
    const t = out.time.getTime();
    let w = open.get(hr.key);
    if (!w || t >= w.end) {
      w = { end: t + hr.minutes * 60000, charge: hr.charge, members: [] };
      open.set(hr.key, w);
      windows.push(w);
    }
    w.members.push(out);
  }
  for (const w of windows) {
    if (w.charge !== 'first' && w.charge !== 'highest') {
      throw new Error(`priceTolls: unknown hour-rule charge "${w.charge}"`);
    }
    let keep = w.members[0];
    if (w.charge === 'highest') {
      for (const m of w.members) if (m.price > keep.price) keep = m;
    }
    for (const m of w.members) {
      if (m !== keep) Object.assign(m, { charged: false, reason: 'hour-rule' });
    }
  }

  const result = priced.map(({ out }) => out);
  return { ...tollSummary(result), passings: result };
}

/**
 * { total, flags } of priced passings (priceTolls' output, or one leg of a joint pricing): total =
 * sum of charged prices; flags count bases, hour-rule passings and each passing flag.
 */
export function tollSummary(passings) {
  const flags = { unknownPrice: 0, estimate: 0, table: 0, hourRuleFree: 0 };
  let total = 0;
  for (const p of passings) {
    if (p.charged) total += p.price;
    if (p.basis === 'unknown') flags.unknownPrice++;
    if (p.basis === 'nvdb-estimate') flags.estimate++;
    if (p.basis === 'table') flags.table++;
    if (p.reason === 'hour-rule') flags.hourRuleFree++;
    for (const f of new Set(p.flags)) {
      const k = f.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      flags[k] = (flags[k] || 0) + 1;
    }
  }
  return { total: round2(total), flags };
}
