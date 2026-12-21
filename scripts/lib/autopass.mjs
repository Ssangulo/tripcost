// AutoPASS for ferje prices from the price search's JSON API (TURSUM_PLAN T1). Used by
// scripts/build-ferries.mjs; pure functions are exported for tests (tests/autopass-parse.test.js).
//
// The page https://www.autopassferje.no/priser/ holds the search setup in a
// <script type="application/json" data-react-props-for=…> block: the API path, the query parameter
// names, the counties (with their route ids) and the date range that has prices. The API answers
// one date, one vehicle class and one fuel kind (zero emission or not) per request, for any number
// of counties, and carries no validity dates. Validity periods are therefore found by comparing
// answers for several dates (sampling and bisection). The idea follows Rutepris
// (github.com/Mathias-EH/rutepris, scripts/lib/ferjer.js at 669e0c6, MIT licence); the code here is
// our own.
//
// Answer shape (2026-12-21): [{ id, name, county, operator, crossings: [{ name, zone,
//   vehicleClasses: [{ code, label, prices: { full, autoPassTag, agreementPrivate,
//   agreementBusiness: { total, toll } } }] }] }]. `total` is what the customer pays; `toll` is the
//   toll share already inside it. The page's own texts name the discounts: AutoPASS-avtale 10 %,
//   AutoPASS-ferjeavtale privat 50 %, bedrift 40 %.

export const PRICE_PAGE_URL = 'https://www.autopassferje.no/priser/'; // autopassferje.no 301-redirects to www
export const CLASSES = ['AP1', 'AP2', 'MC'];

/** Our variant names → the API's price keys. */
export const VARIANTS = { full: 'full', tag10: 'autoPassTag', company40: 'agreementBusiness', private50: 'agreementPrivate' };

const round2 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

/**
 * Read the price search setup from the price page HTML.
 * @returns { api, params: {counties, routeIds, date, vehicleClass, zeroEmission}, counties: [{id, name,
 *   routeIds}], minDate, maxDate }
 */
export function parseSearchSetup(html, pageUrl = PRICE_PAGE_URL) {
  for (const m of String(html).matchAll(/<script[^>]*data-react-props-for=[^>]*>([\s\S]*?)<\/script>/g)) {
    let d;
    try {
      d = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const o = d?.options;
    if (!d.apiUrl || !d.queryParams || !Array.isArray(o?.counties) || !o.counties.length) continue;
    const minDate = String(o.dateRange?.minDate ?? '').slice(0, 10);
    const maxDate = String(o.dateRange?.maxDate ?? '').slice(0, 10);
    if (!isDay(minDate) || !isDay(maxDate) || maxDate < minDate) throw new Error(`price search: bad dateRange ${JSON.stringify(o.dateRange)}`);
    for (const k of ['counties', 'date', 'vehicleClass', 'zeroEmission']) {
      if (!d.queryParams[k]) throw new Error(`price search: query parameter "${k}" missing`);
    }
    return {
      api: new URL(d.apiUrl, pageUrl).href,
      params: d.queryParams,
      counties: o.counties.map((c) => ({ id: c.id, name: c.name, routeIds: (c.routes || []).map((r) => r.id) })),
      minDate,
      maxDate,
    };
  }
  throw new Error('price search setup (data-react-props-for with apiUrl, counties, dateRange) not found in the price page');
}

/** The API address for every county (or only the given route ids) on one date, one class, one fuel kind. */
export function priceUrl(setup, { date, vc, ze, routeIds = null }) {
  const p = setup.params;
  if (routeIds && !p.routeIds) throw new Error('price search: no route id parameter');
  const q = new URLSearchParams(routeIds ? routeIds.map((r) => [p.routeIds, String(r)]) : setup.counties.map((c) => [p.counties, c.id]));
  q.set(p.date, date);
  q.set(p.vehicleClass, vc);
  q.set(p.zeroEmission, String(Boolean(ze)));
  return `${setup.api}?${q}`;
}

/** Key of a crossing across answers: route id + crossing name. */
export const crossingKey = (routeId, name) => `${routeId}|${clean(name)}`;

/**
 * Flatten one API answer (one class, one fuel kind) to Map key → { route, crossing, prices } where
 * prices is the class's { full, autoPassTag, … } object or null if the class is not listed.
 * A route listed under several counties appears once; conflicting copies throw.
 */
export function flattenAnswer(answer, vc) {
  if (!Array.isArray(answer)) throw new Error('price answer is not an array');
  const out = new Map();
  for (const s of answer) {
    if (typeof s?.id !== 'number' || !Array.isArray(s.crossings)) throw new Error(`price answer: bad route ${JSON.stringify(s)?.slice(0, 200)}`);
    const route = { id: s.id, name: clean(s.name), county: s.county == null ? null : clean(s.county), operator: s.operator == null ? null : clean(s.operator) };
    for (const x of s.crossings) {
      const k = crossingKey(s.id, x.name);
      const cls = (x.vehicleClasses || []).find((v) => v.code === vc);
      const rec = { route, crossing: { name: clean(x.name), zone: x.zone == null ? null : clean(x.zone) }, prices: cls?.prices ?? null };
      const prev = out.get(k);
      if (prev && JSON.stringify(prev.prices) !== JSON.stringify(rec.prices)) throw new Error(`price answer: ${k} listed twice with different prices`);
      out.set(k, rec);
    }
  }
  return out;
}

/** { full, tag10, company40, private50 } from an API prices object, field 'total' or 'toll'. */
function pick(prices, field) {
  return Object.fromEntries(Object.entries(VARIANTS).map(([ours, theirs]) => [ours, round2(prices?.[theirs]?.[field])]));
}

/**
 * One class's price block in our crossing schema, from the ordinary and the zero-emission answer.
 * Missing zero-emission prices leave `zeroEmission` out (the model then flags
 * 'zero-emission-price-unknown' and uses the ordinary price), never 0.
 */
export function priceBlock(ordinary, zero) {
  if (!ordinary) return null;
  const block = { ...pick(ordinary, 'total') };
  if (zero) block.zeroEmission = pick(zero, 'total');
  block.tollShare = { ...pick(ordinary, 'toll') };
  if (zero) block.tollShare.zeroEmission = pick(zero, 'toll');
  return block;
}

/**
 * Merge the six answers of one date (3 classes × ordinary/zero emission) into
 * Map key → { routeId, routeName, county, operator, zone, name, prices: {AP1, AP2, MC} }.
 * @param answers  { 'AP1:false': answer, 'AP1:true': answer, … } (raw API arrays)
 */
export function mergeDay(answers) {
  const flat = {};
  for (const cls of CLASSES) for (const ze of [false, true]) {
    const a = answers[`${cls}:${ze}`];
    if (a) flat[`${cls}:${ze}`] = flattenAnswer(a, cls);
  }
  const keys = new Set(Object.values(flat).flatMap((m) => [...m.keys()]));
  const out = new Map();
  for (const k of [...keys].sort()) {
    const any = Object.values(flat).map((m) => m.get(k)).find(Boolean);
    const prices = {};
    for (const cls of CLASSES) prices[cls] = priceBlock(flat[`${cls}:false`]?.get(k)?.prices ?? null, flat[`${cls}:true`]?.get(k)?.prices ?? null);
    out.set(k, {
      routeId: any.route.id, routeName: any.route.name, county: any.route.county, operator: any.route.operator,
      zone: any.crossing.zone, name: any.crossing.name, prices,
    });
  }
  return out;
}

/**
 * Days in (a, b] on which a day signature changes, found by bisection: if the signatures of a and
 * b are equal nothing is searched (a price that changes and changes back in between is missed).
 * @param sig  async (day) => string
 */
export async function changeDays(sig, a, b) {
  if (a >= b) return [];
  if ((await sig(a)) === (await sig(b))) return [];
  const n = daysBetween(a, b);
  if (n === 1) return [b];
  const mid = addDays(a, Math.floor(n / 2));
  return [...(await changeDays(sig, a, mid)), ...(await changeDays(sig, mid, b))];
}

/** First days of the months after `from` and before `to`, plus `from` and `to` themselves. */
export function sampleDays(from, to) {
  const out = [from];
  let [y, m] = from.split('-').map(Number);
  for (;;) {
    if (++m > 12) { m = 1; y++; }
    const d = `${y}-${String(m).padStart(2, '0')}-01`;
    if (d >= to) break;
    out.push(d);
  }
  if (to > from) out.push(to);
  return out;
}

/**
 * Start of the run of equal values that contains `day`, walking back over the known days.
 * @param days   sorted days that include every day the overall signature changes, and `day`
 * @param value  (day) => comparable string for one crossing (undefined if not listed)
 */
export function runStart(days, value, day) {
  const i = days.indexOf(day);
  if (i < 0) throw new Error(`runStart: ${day} not among the known days`);
  const v = value(day);
  let j = i;
  while (j > 0 && value(days[j - 1]) === v) j--;
  return days[j];
}

/** First known day after `day` whose value differs (the exclusive end of the run), or null. */
export function runEnd(days, value, day) {
  const i = days.indexOf(day);
  if (i < 0) throw new Error(`runEnd: ${day} not among the known days`);
  const v = value(day);
  for (let j = i + 1; j < days.length; j++) if (value(days[j]) !== v) return days[j];
  return null;
}
