// Route planner view model (R3): everything the route UI needs that can be computed without a DOM
// or the network, so it is tested in Node (tests/route-ui.test.js). route.js renders it.
//
// Decisions: D-050/D-053 (tags), D-054 (fill), D-055 (return distance = average of the legs),
// D-056 (per-direction selection, "on arrival" follows the chosen way out), D-057 (ferry agreement
// fallback order), D-058 (Norwegian clock time), D-059 (URL state), D-046 (possible toll warnings).
import { receipt } from '../model/receipt.js';
import { timeAt } from '../model/route/normalize.js';
import { ROUTE_ERROR_CODES } from '../route/http.js';
import { reprice } from '../route/plan.js';
import { GEO_ERROR_CODES, isMatrikkel, SETTLEMENT_TYPES, NATURE_TYPES } from '../route/geocode.js';
import { t, money, clock, weekdayClock, duration } from './format.js';

export { isMatrikkel };

/** The values a route fills (D-054). */
export const ROUTE_KEYS = ['distanceKm', 'tolls', 'ferries'];
/** Ferry agreement select (D-057); 'none' is the default. */
export const AGREEMENTS = ['none', 'private50', 'company40', 'agreement30'];
/** Item tags (D-050). */
export const TAGS = ['estimate', 'unknown', 'ended'];
/** Error codes with their own message: the router's, the geocoder's, plus our own two. */
export const ERROR_CODES = [...new Set([...ROUTE_ERROR_CODES, ...GEO_ERROR_CODES, 'data', 'map-unavailable'])]
  .filter((c) => c !== 'aborted');

const TZ = 'Europe/Oslo';
const round5 = (x) => Math.round(Number(x) * 1e5) / 1e5;
const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// ---------------------------------------------------------------- Oslo clock time (D-058)

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
let wallFmt;
/** Oslo wall-clock parts of an instant. */
function osloParts(ms) {
  wallFmt ??= new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = {};
  for (const x of wallFmt.formatToParts(new Date(ms))) p[x.type] = x.value;
  return p;
}
/** Oslo offset (ms ahead of UTC) at an instant. */
function osloOffset(ms) {
  const p = osloParts(ms);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * 'YYYY-MM-DDTHH:mm' read as Oslo clock time -> Date, whatever the host's zone. A time that does
 * not exist (the spring-forward hour) moves an hour later, like a clock would; a time that exists
 * twice (the autumn hour) is the first of the two. Invalid input -> null.
 */
export function osloWallToDate(s) {
  const m = WALL.exec(String(s ?? ''));
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(guess) || new Date(guess).toISOString().slice(0, 16) !== s) return null; // e.g. month 13, 25:00
  const offsets = [...new Set([osloOffset(guess - 3 * 3600e3), osloOffset(guess + 3 * 3600e3)])];
  const hits = offsets.map((o) => guess - o).filter((ms) => dateToOsloWall(new Date(ms)) === s).sort((a, b) => a - b);
  if (hits.length) return new Date(hits[0]);
  // In the gap: use the offset from before the change (so 02:30 becomes 03:30 summer time).
  return new Date(guess - osloOffset(guess - 3 * 3600e3));
}

/** Date -> 'YYYY-MM-DDTHH:mm' in Oslo clock time. */
export function dateToOsloWall(d) {
  const p = osloParts(d.getTime());
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Now, rounded UP to the next quarter hour, in Oslo time (Oslo's offsets are whole hours). */
export function defaultDeparture(now = new Date()) {
  const q = 15 * 60e3;
  return dateToOsloWall(new Date(Math.ceil(now.getTime() / q) * q));
}

// ---------------------------------------------------------------- URL state (D-059)

// A link's places are rounded to 3 decimals (Tursum T6, audit A12): about 110 m north–south and
// 55 m east–west in Norway, enough to plan the same route, not enough to point at a house. Routing
// on the page itself keeps the full point; old links with 5 decimals still open as they were.
const round3 = (x) => Math.round(Number(x) * 1e3) / 1e3;

/** { lat, lon, label } -> 'lat,lon,label' with 3 decimals (about 100 m). privateLabel: publicLabel(label). */
export function encodePlace({ lat, lon, label = '' }, { privateLabel = false } = {}) {
  return `${round3(lat)},${round3(lon)},${privateLabel ? publicLabel(label) : label ?? ''}`;
}

const COORD_LABEL = /^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/;
// A street address's first part: a house number at its end ("Kongens gate 1", "Storgata 12-14",
// "Nedre gate 5 B") or its start ("12 Rue de Rivoli").
const HOUSE = /(?:\s\d+(?:\s?[A-Za-z])?(?:-\d+)?$)|(?:^\d+[A-Za-z]?\s)/;

/**
 * A place's label as a shared link may carry it by default (Tursum T8, D-139: no precise home
 * addresses): a street address keeps only its town ("Kongens gate 1, Trondheim" -> "Trondheim",
 * "Rue de Rivoli 12, Paris, France" -> "Paris, France"), a bare address or a coordinate label
 * becomes '' (the link then names the rounded point); a place name stays as it is.
 */
export function publicLabel(label) {
  const s = String(label ?? '').trim();
  if (COORD_LABEL.test(s)) return '';
  const parts = s.split(',').map((x) => x.trim()).filter(Boolean);
  if (parts.length && HOUSE.test(parts[0])) parts.shift();
  return parts.join(', ');
}

/** 'lat,lon,label' -> { lat, lon, label } | null. The label may itself contain commas. */
export function decodePlace(s) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:,(.*))?$/s.exec(String(s ?? ''));
  if (!m) return null;
  const lat = round5(m[1]);
  const lon = round5(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const label = (m[3] ?? '').trim() || `${lat}, ${lon}`;
  return { lat, lon, label };
}

/** { idx, km } -> 'idx:km' (km to 0.1). */
export const encodeAlt = ({ idx, km }) => `${idx}:${round1(km)}`;

/** 'idx:km' -> { idx, km } | null. */
export function decodeAlt(s) {
  const m = /^(\d{1,2}):(\d+(?:\.\d+)?)$/.exec(String(s ?? ''));
  return m ? { idx: Number(m[1]), km: Number(m[2]) } : null;
}

const altKm = (a) => (typeof a === 'number' ? a : a?.km ?? a?.priced?.distanceKm ?? (a?.route ? a.route.lengthM / 1000 : NaN));

/**
 * Find a stored alternative again (A-27): the same index if its km is within max(0.5 km, 1 %),
 * else the closest alternative within that, else route 1 with matched: false.
 * alts: plan alternatives (or km numbers); wanted: { idx, km } | null.
 */
export function pickAlt(alts, wanted) {
  if (!wanted) return { idx: 0, matched: true };
  const tol = Math.max(0.5, 0.01 * wanted.km);
  const diff = (i) => Math.abs(altKm(alts[i]) - wanted.km);
  if (wanted.idx < alts.length && diff(wanted.idx) <= tol) return { idx: wanted.idx, matched: true };
  let best = -1;
  for (let i = 0; i < alts.length; i++) if (diff(i) <= tol && (best < 0 || diff(i) < diff(best))) best = i;
  return best >= 0 ? { idx: best, matched: true } : { idx: 0, matched: false };
}

const ROUTE_PARAMS = ['from', 'to', 'dep', 'ret', 'alt', 'balt', 'tag', 'fdisc'];

/**
 * URLSearchParams -> RouteUrl | null (null when from or to is missing or invalid).
 * RouteUrl = { from, to, dep, ret: 'arrive'|wall, alt, balt, tag: boolean|null, fdisc: string|null, own: string[] }
 */
export function readRouteQuery(q) {
  const from = decodePlace(q.get('from'));
  const to = decodePlace(q.get('to'));
  if (!from || !to) return null;
  const dep = WALL.test(q.get('dep') ?? '') && osloWallToDate(q.get('dep')) ? q.get('dep') : null;
  const r = q.get('ret');
  const ret = r && WALL.test(r) && osloWallToDate(r) ? r : 'arrive';
  const tagRaw = q.get('tag');
  const fdisc = q.get('fdisc');
  return {
    from, to, dep, ret,
    alt: decodeAlt(q.get('alt')),
    balt: decodeAlt(q.get('balt')),
    tag: tagRaw === '1' ? true : tagRaw === '0' ? false : null,
    fdisc: AGREEMENTS.includes(fdisc) ? fdisc : null,
    own: (q.get('own') ?? '').split(',').filter((k) => ROUTE_KEYS.includes(k)),
  };
}

/**
 * Write a RouteUrl into `q` (null removes every route key, `own` included). Fields left null are
 * removed; `own` is only touched when the object has it (the app owns it). privatePlaces: the
 * places' labels as publicLabel gives them (a shared link, T8).
 */
export function writeRouteQuery(q, r, { privatePlaces = false } = {}) {
  if (!r) {
    for (const k of [...ROUTE_PARAMS, 'own']) q.delete(k);
    return q;
  }
  const set = (k, v) => (v == null || v === '' ? q.delete(k) : q.set(k, v));
  set('from', r.from ? encodePlace(r.from, { privateLabel: privatePlaces }) : null);
  set('to', r.to ? encodePlace(r.to, { privateLabel: privatePlaces }) : null);
  set('dep', r.dep ?? null);
  set('ret', r.ret ?? null);
  set('alt', r.alt ? encodeAlt(r.alt) : null);
  set('balt', r.balt ? encodeAlt(r.balt) : null);
  set('tag', r.tag == null ? null : r.tag ? '1' : '0');
  set('fdisc', r.tag && r.fdisc && r.fdisc !== 'none' ? r.fdisc : null);
  if ('own' in r && r.own !== undefined) set('own', r.own?.length ? r.own.join(',') : null);
  return q;
}

// ---------------------------------------------------------------- pricing options

/** Ferry discount fallback order (D-057): no tag -> full price; tag -> [agreement?, tag10, none]. */
export function discountChain({ tag, agreement }) {
  if (!tag) return ['none'];
  return agreement && agreement !== 'none' ? [agreement, 'tag10', 'none'] : ['tag10', 'none'];
}

/**
 * PriceOpts for planTrip/reprice. With ret 'arrive' the way back leaves when the SELECTED way out
 * arrives (D-056); without an out alternative yet, plan.js assumes route 1's arrival itself.
 */
export function priceOptsFor({ car, dep, ret, tag, agreement }, outAlt) {
  const departure = osloWallToDate(dep);
  let returnDeparture;
  if (ret && ret !== 'arrive') returnDeparture = osloWallToDate(ret) ?? undefined;
  else if (outAlt) returnDeparture = new Date(departure.getTime() + outAlt.route.durationS * 1000);
  return {
    departure,
    returnDeparture,
    returnOnArrival: !ret || ret === 'arrive',
    fuel: car.powertrain === 'bev' ? 'ev' : car.powertrain === 'phev' ? 'phev' : car.fuel, // toll/ferry classes (V7 checks)
    tag: !!tag,
    ferryDiscount: discountChain({ tag, agreement }),
    lengthM: car.lengthM?.value ?? car.lengthM,
  };
}

/** A comparable key of price options (to tell whether a snapshot needs repricing). */
export const optsKey = (o) => JSON.stringify([o.departure?.getTime(), o.returnDeparture?.getTime() ?? null, !!o.returnOnArrival, o.fuel, o.tag, o.ferryDiscount, o.lengthM]);

/** Arrival of an alternative leaving at `departure`. */
export const arrivalOf = (alt, departure) => new Date(departure.getTime() + alt.route.durationS * 1000);

// ---------------------------------------------------------------- fill (D-054, D-055)

// ---------------------------------------------------------------- one toll clock (D-146)

/** The pair a way out and a way back were priced in together (plan.js plan.pairs), or null. */
export const pairFor = (plan, outIdx, backIdx) => plan?.pairs?.[`${outIdx}:${backIdx}`] ?? null;

/** An alternative with its tolls as priced in `pair` (one clock across both legs); unchanged without a pair. */
export const pairedAlt = (alt, pair) => (alt && pair ? { ...alt, priced: pair[alt.dir === 'back' ? 'back' : 'out'] } : alt);

/**
 * The selected way out and way back as the receipt counts them: on a return trip both carry the
 * tolls of their pair (an hour-rule window from the way out covers the way back); otherwise the way
 * out alone, priced on its own. { out, back|null }.
 */
export function selectedLegs(plan, sel, roundTrip) {
  const oi = plan.out[sel.out] ? sel.out : 0;
  const out = plan.out[oi];
  if (!roundTrip) return { out, back: null };
  const bi = plan.back?.[sel.back] ? sel.back : 0;
  const back = plan.back?.[bi] ?? null;
  if (!back) return { out, back: null };
  const pair = pairFor(plan, oi, bi);
  return { out: pairedAlt(out, pair), back: pairedAlt(back, pair) };
}

/**
 * The values the selected route sets. Return trip with a way back: distance = (out + back) / 2 so
 * compute().km = out + back exactly (D-055); tolls and ferries = out + back, the tolls priced on one
 * clock across both legs (D-146, selectedLegs). Otherwise the way out alone.
 * Distances are the km DRIVEN (route length − sailing, D-145), rounded after the subtraction;
 * `sailed` holds each leg's km by ferry, for display only.
 * A return trip without its way back (Tursum T6, audit A10): the way out alone, so compute() counts
 * its km twice but its tolls and ferries once; `unknown.back` says why the way back's tolls and
 * ferries are missing ('failed': plan.backError; 'pending': still being planned), and the receipt
 * calls the total a partial sum.
 */
export function fillValues(plan, sel, roundTrip) {
  const { out, back } = selectedLegs(plan, sel, roundTrip);
  const outKm = round1(drivenKmOf(out));
  const outSailed = round1(sailedKmOf(out));
  if (!back) {
    const unknown = unknownOf(out);
    if (roundTrip) unknown.back = plan.backError ? 'failed' : 'pending';
    return {
      distanceKm: outKm, tolls: round2(out.priced.tolls), ferries: round2(out.priced.ferries),
      legs: { outKm, backKm: null }, sailed: { outKm: outSailed, backKm: null }, unknown,
    };
  }
  const backKm = round1(drivenKmOf(back));
  return {
    distanceKm: (outKm + backKm) / 2,
    tolls: round2(out.priced.tolls + back.priced.tolls),
    ferries: round2(out.priced.ferries + back.priced.ferries),
    legs: { outKm, backKm },
    sailed: { outKm: outSailed, backKm: round1(sailedKmOf(back)) },
    unknown: unknownOf(out, back),
  };
}

/**
 * What the legs could not price, for the receipt (T5): { tolls, ferries, abroad, back }. Toll passings and
 * ferry crossings with an unknown price are counted (an hour-rule passing costs 0, so it is known);
 * `abroad` is set when a leg passes tolls outside Norway (D-098); `back` (set by fillValues) when a
 * return trip has no way back: 'failed' or 'pending' (T6).
 */
export function unknownOf(...alts) {
  const u = { tolls: 0, ferries: 0, abroad: false, back: false };
  for (const alt of alts) {
    if (!alt) continue;
    for (const it of items(alt)) {
      if (it.price != null) continue;
      if (it.kind === 'toll') u.tolls++;
      else if (it.kind === 'ferry') u.ferries++;
      else if (it.kind === 'toll-abroad') u.abroad = true;
    }
  }
  return u;
}

/**
 * What the ferry waits do to the selected route's tolls (Tursum T13, D-159), for the receipt: the tolls as
 * counted, less the same legs priced by the router's times alone (a way back on arrival then leaves earlier too).
 * -> { waitMin, tolls } (tolls > 0: the waits cost that much more), or null when nothing changes.
 * opts: the PriceOpts the plan was priced with.
 */
export function waitEffect(plan, sel, roundTrip, data, opts) {
  const { out, back } = selectedLegs(plan, sel, roundTrip);
  const waits = [...(out?.route.waits ?? []), ...(back?.route.waits ?? [])].filter(Boolean);
  if (!waits.length) return null;
  const mini = { out: [out], back: back ? [back] : [] };
  const without = reprice(mini, data, opts, { outIdx: 0 });
  const tolls = round2(fillValues(plan, sel, roundTrip).tolls - fillValues(without, { out: 0, back: 0 }, roundTrip).tolls);
  return tolls ? { waitMin: waits.reduce((s, w) => s + w.waitMin, 0), tolls } : null;
}

/** waitEffect in words, for the receipt; '' without an effect. */
export const waitLine = (w) => (w
  ? t(w.tolls > 0 ? 'rcpt.wait.more' : 'rcpt.wait.less', { wait: duration(w.waitMin * 60), amount: money(Math.abs(w.tolls)) })
  : '');

/** An alternative's km on the road and by ferry (a priced snapshot without the split: all road). */
const drivenKmOf = (alt) => alt.priced.drivenKm ?? alt.priced.distanceKm;
const sailedKmOf = (alt) => alt.priced.sailedKm ?? 0;

/**
 * Km by ferry per way, read like the filled distance: the way out, or the average of both legs
 * with a way back (so × 2 for a return trip gives both legs, as compute() does with the distance). 0 without a fill.
 */
export function sailedPerWay(fill) {
  const s = fill?.sailed;
  if (!s) return 0;
  return s.backKm == null ? s.outKm : (s.outKm + s.backKm) / 2;
}

// ---------------------------------------------------------------- items (D-050, D-046)

/** "Arsvågen ferjekai - Mortavika ferjekai" -> "Arsvågen–Mortavika", in the direction sailed. */
export function ferryName(c) {
  const raw = c.name ?? c.legName ?? '';
  const parts = raw.split(/\s+-\s+/).map((s) => s.replace(/\s*ferje(kai|leie)\b/gi, '').trim()).filter(Boolean);
  if (parts.length !== 2) return raw || null;
  return (c.orientation === 'reverse' ? parts.reverse() : parts).join('–');
}

/**
 * Every toll passing, ferry crossing and "possible toll not identified" warning of one priced
 * alternative, sorted along the route.
 * Item = { kind, name, time, price, counted, tags, note, lonlat, alongM }.
 * - toll: hour-rule passings are kept (price 0, counted false, note 'hour-rule');
 * - ferry: free -> note 'free'; unknown price -> null, counted false, tag 'unknown' (never 0); `waitMin`: the
 *   wait counted in the times after it (T13), null when not known; its time is the arrival at the quay;
 * - toll-abroad: one line when the route passes tolls outside Norway (D-098): price null, counted
 *   false, tag 'unknown'; no map marker (it stands for every foreign toll on the way);
 * - warning: one per gantry with status 'unmatched'; never a price.
 * `departure` (Date) gives ferries and warnings their time; without it their time is null.
 */
export function items(alt, { departure = null } = {}) {
  const pr = alt.priced;
  const route = alt.route;
  const at = (alongM) => (departure ? new Date(departure.getTime() + timeAt(route, alongM) * 1000) : null);
  const list = [];
  for (const p of pr.tollsResult.passings) {
    const tags = [];
    if (p.basis === 'nvdb-estimate') tags.push('estimate');
    if (p.price == null) tags.push('unknown');
    if (p.flags?.includes('price-period-ended')) tags.push('ended');
    const hourRule = p.reason === 'hour-rule';
    list.push({
      kind: 'toll', name: p.name ?? null, time: p.time ?? null,
      price: hourRule ? 0 : p.price ?? null,
      counted: p.charged === true,
      tags: hourRule ? tags.filter((x) => x !== 'estimate') : tags,
      note: hourRule ? 'hour-rule' : null,
      lonlat: p.record ? [p.record.lon, p.record.lat] : null,
      alongM: p.alongM,
    });
  }
  if (pr.tollsAbroad) {
    const { alongM } = pr.tollsAbroad;
    list.push({ kind: 'toll-abroad', name: null, time: at(alongM), price: null, counted: false, tags: ['unknown'], note: null, lonlat: null, alongM });
  }
  pr.ferriesResult.crossings.forEach((c, i) => {
    const leg = route.ferries?.[i];
    const alongM = leg ? route.cumM[leg.fromIdx] : 0;
    const quayS = leg ? route.cumS[leg.fromIdx] : 0;
    const tags = [];
    if (c.price == null) tags.push('unknown');
    if (c.flags?.includes('price-period-ended')) tags.push('ended');
    list.push({
      kind: 'ferry', name: ferryName(c), time: departure ? new Date(departure.getTime() + quayS * 1000) : null,
      waitMin: route.waits?.[i]?.waitMin ?? null,
      price: c.price ?? null, counted: c.price != null, tags,
      note: c.free ? 'free' : null,
      lonlat: c.start ?? leg?.start ?? null,
      alongM,
    });
  });
  for (const g of pr.gantries ?? []) {
    if (g.status !== 'unmatched') continue;
    list.push({ kind: 'warning', name: null, time: at(g.alongM), price: null, counted: false, tags: [], note: null, lonlat: g.lonlat, alongM: g.alongM });
  }
  return list.sort((a, b) => a.alongM - b.alongM);
}

/**
 * The ferries of one priced alternative as departure lookups (Tursum T12), in route order:
 * [{ name, from, to, arrival, afterFerry }]. from/to: the quays' stop ids in the direction sailed, null when the
 * crossing or its ids are unknown; arrival: when the car reaches the quay, with the waits the route's clock
 * holds (T13). afterFerry: an earlier ferry's wait is not known, so it is missing from that arrival (a ferry
 * before it on this route, or on the way out of a return that leaves on arrival: `earlierFerry`).
 */
export function ferryStops(alt, departure, { earlierFerry = false } = {}) {
  return alt.priced.ferriesResult.crossings.map((c, i) => {
    const leg = alt.route.ferries[i];
    return {
      name: ferryName(c),
      from: c.quays?.from ?? null,
      to: c.quays?.to ?? null,
      arrival: new Date(departure.getTime() + alt.route.cumS[leg.fromIdx] * 1000),
      afterFerry: earlierFerry || !waitsOf(alt, i).known,
    };
  });
}

/** The waits of an alternative's first `n` ferries (default: all): { min: their sum, known: none is missing }. */
export function waitsOf(alt, n = alt.route.ferries?.length ?? 0) {
  const w = Array.from({ length: n }, (_, i) => alt.route.waits?.[i] ?? null);
  return { min: w.reduce((s, x) => s + (x?.waitMin ?? 0), 0), known: !w.includes(null) };
}

/**
 * The lines of one crossing in the departures block. view: departureView(), or { state: 'loading'|'error' }.
 * -> { at, times: [text], wait, notes: [text] }: `wait` is also the line for a state without departures.
 */
export function ferryLines(stop, view) {
  const day = (d) => dateToOsloWall(d).slice(0, 10);
  const lines = { at: t('ferry.at', { time: clock(stop.arrival) }), times: [], wait: '', notes: [] };
  if (view.state !== 'ok') {
    // Looked up and still unknown: the travel time and the tolls leave this wait out, and it says so (T13).
    return { ...lines, wait: t(`ferry.${view.state}`), notes: view.state === 'loading' ? [] : [t('ferry.notCounted')] };
  }
  const wait = duration(view.waitMin * 60);
  return {
    ...lines,
    // A departure on another day than the arrival at the quay carries its weekday.
    times: view.departures.map(({ time }) => (day(time) === day(stop.arrival) ? clock(time) : weekdayClock(time))),
    wait: view.missedWaitMin == null ? t('ferry.wait', { wait }) : t('ferry.waitTight', { wait, next: duration(view.missedWaitMin * 60) }),
    notes: view.notes.map((n) => t(`ferry.note.${n}`)),
  };
}

/** Tags of a card's Tolls / Ferries sums: 'unknown' when an item was left out of that sum (D-053). */
export function sumTags(alt) {
  const its = items(alt);
  const unknown = (...kinds) => (its.some((x) => kinds.includes(x.kind) && x.price == null) ? ['unknown'] : []);
  return { tolls: unknown('toll', 'toll-abroad'), ferries: unknown('ferry') };
}

// ---------------------------------------------------------------- cards

/** A fill's legs as the model's `legKm` ([out, back]); null without a way back (energy.js legsOf). */
export const legKmOf = (legs) => (legs && legs.backKm != null ? [legs.outKm, legs.backKm] : null);

/**
 * One route card. total = the receipt (compute()) of the app's values with this alternative and the selected one
 * of the other direction filled in, exactly as the app fills them (so the selected card equals the
 * big total when no route field is typed over).
 * opts: { otherAlt, pair, values, roundTrip, via, selected, context }; pair = pairFor(plan, …) of this
 * alternative and otherAlt: its tolls then count on one clock across both legs (D-146), in the
 * card's Tolls sum as in its total. The total is the receipt's (T5, src/model/receipt.js): `context`
 * carries what the app's receipt also gets ({ energyMissing, basis, noCar }); `complete` is false when the
 * card's legs left a price out, or the energy is missing.
 */
export function cardModel(alt, { otherAlt = null, pair = null, values, roundTrip, via = [], selected = false, context = {}, backError = null }) {
  if (roundTrip && otherAlt && pair) {
    alt = pairedAlt(alt, pair);
    otherAlt = pairedAlt(otherAlt, pair);
  }
  const isOut = alt.dir !== 'back';
  const plan = { out: [isOut ? alt : otherAlt], back: isOut ? (otherAlt ? [otherAlt] : []) : [alt], backError };
  const fill = plan.out[0] ? fillValues(plan, { out: 0, back: 0 }, roundTrip) : null;
  const rc = fill
    ? receipt(
      { ...values, roundTrip, distanceKm: fill.distanceKm, tolls: fill.tolls, ferries: fill.ferries, legKm: legKmOf(fill.legs) },
      { ...context, unknown: fill.unknown },
    )
    : null;
  return {
    idx: alt.tripIdx,
    dir: alt.dir,
    via,
    km: drivenKmOf(alt),
    sailedKm: sailedKmOf(alt),
    durationS: alt.priced.durationS,
    wait: waitsOf(alt),
    tolls: alt.priced.tolls,
    ferries: alt.priced.ferries,
    hasFerries: alt.priced.ferriesResult.crossings.length > 0,
    tags: sumTags(alt),
    // No car yet (D-135, D-136): no total on the card either, as in the result panel; the toll and
    // ferry sums stay (T7).
    total: rc && !context.noCar ? rc.total : null,
    complete: rc ? rc.complete : true,
    refining: alt.gantryCheck === 'pending',
    selected,
  };
}

/**
 * A card's travel time: "4 h 33 min incl. 22 min ferry wait"; "4 h 11 min + ferry wait" while a wait is not
 * known (a route not looked up yet, or no timetable), so two cards are never compared as if both had it.
 */
export function cardTime(m) {
  const time = duration(m.durationS);
  if (!m.wait.known) return t('route.dur.plusWait', { time });
  return m.wait.min > 0 ? t('route.dur.inclWait', { time, wait: duration(m.wait.min * 60) }) : time;
}

/** "E 6" -> "E6"; other names unchanged. */
const cleanRoad = (n) => String(n).replace(/^E\s+(\d+)/, 'E$1').trim();

/**
 * Road names that tell the alternatives apart (from the trip maneuvers). For each alternative, a
 * name scores the km driven on it beyond the most any OTHER alternative drives on it; the best two
 * with at least 5 km (or 10 % of the route) are kept, in route order. A single alternative keeps its
 * two longest roads.
 */
export function viaNames(alts) {
  const per = alts.map((a) => {
    const km = new Map();
    const first = new Map();
    let along = 0;
    for (const leg of a.trip?.legs ?? []) {
      for (const m of leg.maneuvers ?? []) {
        if (m.type !== 28) {
          for (const raw of m.street_names ?? []) {
            const n = cleanRoad(raw);
            km.set(n, (km.get(n) ?? 0) + (m.length || 0));
            if (!first.has(n)) first.set(n, along);
          }
        }
        along += m.length || 0;
      }
    }
    return { km, first, total: along };
  });
  return per.map((p, i) => {
    const min = alts.length > 1 ? Math.min(5, 0.1 * p.total) : 0;
    const scored = [...p.km].map(([n, km]) => {
      let other = 0;
      per.forEach((q, j) => { if (j !== i) other = Math.max(other, q.km.get(n) ?? 0); });
      return { n, s: km - other };
    }).filter((x) => x.s > min && x.s > 0);
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, 2).map((x) => x.n).sort((a, b) => p.first.get(a) - p.first.get(b));
  });
}

/** A road name for display: bare numbers ("3") become "road 3" in the current language. */
export const roadLabel = (n) => (/^\d+$/.test(n) ? t('route.roadNo', { n }) : n);

// ---------------------------------------------------------------- map

/**
 * MapView for map.js: every alternative of one direction as a line (ferry legs as index pairs), the
 * selected one's tolls/ferries/warnings as markers, and the two pins.
 * opts.departure (Date) gives ferry/warning times in marker titles; opts.roundTrip prices the markers
 * as the receipt does (selectedLegs, D-146).
 */
export function mapView(plan, dir, sel, { departure = null, roundTrip = false } = {}) {
  const alts = plan?.[dir] ?? [];
  const si = sel?.[dir] ?? 0;
  const lines = alts.map((a, i) => ({
    idx: i,
    coords: a.route.coords,
    ferries: (a.route.ferries ?? []).map((f) => [f.fromIdx, f.toIdx]),
    selected: i === si,
  }));
  const markers = [];
  const chosen = alts[si] ? (roundTrip ? selectedLegs(plan, sel, true)[dir] ?? alts[si] : alts[si]) : null;
  if (chosen) {
    for (const it of items(chosen, { departure })) {
      if (!it.lonlat) continue;
      const text = it.kind === 'warning' ? '!' : it.price == null ? '?' : money(it.price);
      const title = [
        it.kind === 'warning' ? t('route.item.unidentified') : it.name,
        it.time ? clock(it.time) : null,
        it.price != null && it.kind !== 'warning' ? money(it.price) : null,
        ...it.tags.map((x) => t(`tag.${x}`)),
        it.note ? t(`route.note.${it.note}`) : null,
      ].filter(Boolean).join(' · ');
      markers.push({ kind: it.kind, lonlat: it.lonlat, text, title, price: it.price, uncertain: it.tags.length > 0, muted: !it.counted && it.price === 0 });
    }
  }
  const from = plan?.from ?? null;
  const to = plan?.to ?? null;
  return dir === 'back' ? { lines, markers, from: to, to: from } : { lines, markers, from, to };
}

// ---------------------------------------------------------------- errors, places

/** Error (or code) -> i18n key 'route.err.<code>'; unknown codes -> 'route.err.unavailable'; aborted -> null. */
export function errorKey(err) {
  if (err == null) return null;
  const code = typeof err === 'string' ? err : err.code ?? (err.name === 'AbortError' ? 'aborted' : null);
  if (code === 'aborted') return null;
  return `route.err.${ERROR_CODES.includes(code) ? code : 'unavailable'}`;
}

/** Geocoder result kinds shown in the suggestion list (keys 'route.kind.<kind>'). */
export const PLACE_KINDS = ['coords', 'address', 'city', 'town', 'district', 'village', 'municipality', 'airport', 'quay', 'farm', 'nature', 'place'];
const TYPE_KIND = {
  By: 'city', Tettsted: 'town', Tettbebyggelse: 'town', Tettsteddel: 'district', Bydel: 'district',
  'Bygdelag (bygd)': 'village', Bygd: 'village', Grend: 'village', Boligfelt: 'district', Kommune: 'municipality',
  Flyplass: 'airport', Lufthavn: 'airport', Ferjekai: 'quay', Ferjeleie: 'quay', Gard: 'farm', Bruk: 'farm',
  // Photon (abroad, D-096): src/route/photon.js types.
  'osm:city': 'city', 'osm:town': 'city', 'osm:village': 'village', 'osm:hamlet': 'village', 'osm:suburb': 'district',
  'osm:municipality': 'municipality', 'osm:airport': 'airport', 'osm:quay': 'quay',
};

/** The kind of a geocoder result, for 'route.kind.<kind>'. */
export function placeKind(r) {
  if (r.kind === 'coords') return 'coords';
  if (r.kind === 'address') return 'address';
  if (TYPE_KIND[r.type]) return TYPE_KIND[r.type];
  if (NATURE_TYPES.has(r.type)) return 'nature';
  return 'place';
}
export const isSettlementType = (type) => SETTLEMENT_TYPES.includes(type);

/**
 * A chosen geocoder result -> Place. Addresses carry their post town: "Kongens gate 1, Trondheim".
 * Places abroad (Photon, D-096) also carry their country, named by `countryName(code)` in the page
 * language (the ISO code without it): "Seville, Spain", "Rue de Rivoli, Paris, France".
 */
export function placeFromResult(r, countryName = (code) => code) {
  if (r.country && r.country !== 'NO') {
    const parts = [r.label];
    if (r.town && normName(r.town) !== normName(r.label)) parts.push(r.town);
    parts.push(countryName(r.country) || r.country);
    return { lat: round5(r.lat), lon: round5(r.lon), label: parts.join(', ') };
  }
  let label = r.label;
  if (r.kind === 'address' && r.sublabel) {
    const town = r.sublabel.split(' · ')[0].replace(/^\d{4}\s*/, '').trim();
    if (town) label = `${r.label}, ${town}`;
  }
  return { lat: round5(r.lat), lon: round5(r.lon), label };
}
const normName = (s) => String(s).trim().toLowerCase();
