// Ferry crossings on a route: match each ferry leg of a normalised Route (normalize.js) to a crossing
// in data/ferries/crossings.json + manual.json, then price it. Pure functions, no DOM, no fetch.
// Formulas: docs/METHODS.md. Decisions: D-033 (unknown is never 0), D-041 (tolerances), D-042 (periods).
import { haversineM } from './geo.js';

/** Both quays of a crossing must lie within this distance of the leg's two ends (D-041). */
export const QUAY_MATCH_M = 1500;

/**
 * Two candidates whose distance sums differ by less than this are treated as the same quay pair
 * (crossings that share quays have identical coordinates in the data, so the sums are equal).
 * Internal tie tolerance, not a matching tolerance.
 */
const SAME_PAIR_M = 1;

const DISCOUNTS = ['none', 'tag10', 'company40', 'private50', 'agreement30'];
const FUELS = ['petrol', 'diesel', 'phev', 'ev', 'hydrogen'];
const ZERO_EMISSION_FUELS = new Set(['ev', 'hydrogen']);
const CLASSES = ['AP1', 'AP2', 'MC'];

/**
 * AutoPASS ferry class from vehicle length (incl. load), in metres.
 * AutoPASS-regulativ for ferjetakster from 1 January 2026, published by Statens vegvesen
 * (https://www.vegvesen.no/fag/trafikk/ferje/): §2.2 nine length groups AP1–AP9 plus MC for
 * motorcycles and mopeds; §3.1 the measured total length counts; §3.3 "mindre eller lik 6,0 meter"
 * = AP1. The 2026 price list (same page, "Ferjetakster (prisliste) fra 1. januar 2026") heads the
 * columns AP1 "<6m", AP2 "6,01-8m". So AP1 ≤ 6.00 m, AP2 6.01–8.00 m; lengths are compared in
 * whole centimetres. Above 8.00 m (AP3+) the data holds no prices → null (price unknown).
 * Trailers (§3.3: a car ≤ 6 m with a trailer pays 2× or 3× AP1) are not modelled here.
 */
export function vehicleClassFor(lengthM, { motorcycle = false } = {}) {
  if (motorcycle) return 'MC';
  if (!(typeof lengthM === 'number' && lengthM > 0)) return null;
  const cm = Math.round(lengthM * 100);
  if (cm <= 600) return 'AP1';
  if (cm <= 800) return 'AP2';
  return null;
}

const quay = (q) => (q && q.lat != null && q.lon != null ? [q.lon, q.lat] : null);
const refPrice = (c) => (c.free ? 0 : c.prices?.AP1?.full ?? Infinity);

/**
 * For each ferry leg of the route, the crossing whose two quays lie nearest its two ends.
 * @param route      normalised Route; only `route.ferries` is read
 * @param crossings  crossings.json `crossings` concatenated with manual.json `crossings`
 * @returns [{ leg, crossing, status: 'matched'|'unmatched', orientation: 'forward'|'reverse'|null,
 *            distancesM: [startM, endM] | null, alternatives: [crossing ids] }]
 *   orientation 'forward' = the leg sails from crossing.from to crossing.to (the order of its name).
 *   Ties (several crossings on the same quay pair): the one whose name order matches the leg
 *   direction wins, then the lowest AP1 full price (a vehicle-independent reference; prices of the
 *   tied crossings in the data are equal anyway), then the id. The others are `alternatives`.
 */
export function matchFerries(route, crossings) {
  const usable = [];
  for (const c of crossings || []) {
    const from = quay(c.from);
    const to = quay(c.to);
    if (from && to) usable.push({ c, from, to });
  }
  return (route.ferries || []).map((leg) => {
    const cands = [];
    for (const { c, from, to } of usable) {
      const fwd = [haversineM(leg.start, from), haversineM(leg.end, to)];
      const rev = [haversineM(leg.start, to), haversineM(leg.end, from)];
      for (const [orientation, d] of [['forward', fwd], ['reverse', rev]]) {
        if (d[0] <= QUAY_MATCH_M && d[1] <= QUAY_MATCH_M) cands.push({ c, orientation, d, sum: d[0] + d[1] });
      }
    }
    if (!cands.length) return { leg, crossing: null, status: 'unmatched', orientation: null, distancesM: null, alternatives: [] };
    const best = Math.min(...cands.map((x) => x.sum));
    const tied = cands
      .filter((x) => x.sum - best < SAME_PAIR_M)
      .sort((a, b) =>
        (a.orientation === 'forward' ? 0 : 1) - (b.orientation === 'forward' ? 0 : 1) ||
        refPrice(a.c) - refPrice(b.c) ||
        a.sum - b.sum ||
        String(a.c.id).localeCompare(String(b.c.id)));
    const win = tied[0];
    const alternatives = [...new Set(tied.slice(1).map((x) => x.c.id).filter((id) => id !== win.c.id))];
    return { leg, crossing: win.c, status: 'matched', orientation: win.orientation, distancesM: win.d, alternatives };
  });
}

/** Calendar date (YYYY-MM-DD) of an instant in Europe/Oslo. */
function osloYmd(date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Last day a crossing's prices are valid (inclusive), or null if open-ended.
 * Rule: a record with `validToInclusive: true` (manual.json, e.g. Moss–Horten "til 31. desember
 * 2026") ends ON validTo. Otherwise validTo is EXCLUSIVE: it is the first day the period no longer
 * applies. That fits the AutoPASS list, whose `gyldig_til_dato` is 2027-01-01 for a calendar-year
 * list and whose periods start on the 1st of a month (the next period starts on the end date).
 * If a future AutoPASS row ever means an inclusive end, this rule flags one day early — it errs
 * towards a flag, never towards using a price silently.
 */
function lastValidDay(c) {
  if (!c.validTo) return null;
  return c.validToInclusive === true ? c.validTo : addDays(c.validTo, -1);
}

/**
 * The price period a crossing uses on `day`: the record itself or one of its `nextPeriods`
 * ([{validFrom, validTo, validToInclusive?, prices}], in date order; AutoPASS changes after the build
 * date, or a hand-entered next price list). The last period that has started wins; before the first
 * one starts, the first is used (flagged not started); after the last one ends, the last (flagged
 * ended). A next period with `prices: null` is a known change whose prices are unknown → price-missing.
 */
function periodOn(c, day) {
  let p = c;
  for (const n of c.nextPeriods || []) if (n.validFrom && n.validFrom <= day) p = n;
  if (p === c) return c;
  return { prices: p.prices, validFrom: p.validFrom, validTo: p.validTo ?? null, validToInclusive: p.validToInclusive ?? c.validToInclusive };
}

function basisOf(c) {
  // AutoPASS records carry no per-record `source`; hand-entered manual.json records do.
  return c.source ? 'manual' : 'autopass';
}

/**
 * Price matched ferry legs.
 * @param matches  output of matchFerries
 * @param opts     { date: Date, vehicleClass: 'AP1'|'AP2'|'MC'|null, fuel, discount }
 *   discount: one discount, or a fallback order such as ['private50', 'tag10', 'none']: the first
 *   one the crossing offers is used, then the full price (D-057). A
 *   prepaid agreement needs an AutoPASS tag, so 'tag10' is the natural second choice.
 *   date: the day of travel (its Oslo calendar date is checked against each price period).
 *   vehicleClass null (e.g. a vehicle over 8 m) → every paid crossing is unknown.
 * @returns { total, unknown, crossings: [...] }. Unknown prices are null, excluded from `total` and
 *   counted in `unknown` — never 0 (D-033). A toll share already included in a price is exposed as
 *   `tollShare` for information only and is never added again.
 *   Flags: 'discount-not-offered' (the full price is used), 'zero-emission-price-unknown' (the
 *   ordinary price is used, an upper bound), 'price-period-ended' / 'price-period-not-started'
 *   (the price is still used, D-042), 'vehicle-class-unknown', 'price-missing', 'no-matching-crossing'.
 */
export function priceFerries(matches, opts = {}) {
  const { date, vehicleClass = null, fuel = 'petrol', discount = 'none' } = opts;
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new TypeError('priceFerries: opts.date must be a valid Date');
  const chain = Array.isArray(discount) ? discount : [discount];
  if (!chain.length) throw new RangeError('priceFerries: empty discount list');
  for (const d of chain) if (!DISCOUNTS.includes(d)) throw new RangeError(`priceFerries: unknown discount '${d}'`);
  if (!FUELS.includes(fuel)) throw new RangeError(`priceFerries: unknown fuel '${fuel}'`);
  if (vehicleClass != null && !CLASSES.includes(vehicleClass)) throw new RangeError(`priceFerries: unknown vehicleClass '${vehicleClass}'`);
  const day = osloYmd(date);
  const zeroEmission = ZERO_EMISSION_FUELS.has(fuel);
  const keys = chain.map((d) => (d === 'none' ? 'full' : d));

  const out = (matches || []).map((m) => priceOne(m, { day, vehicleClass, zeroEmission, keys }));
  const known = out.filter((x) => x.price != null);
  const total = Math.round(known.reduce((s, x) => s + x.price, 0) * 100) / 100;
  return { total, unknown: out.length - known.length, crossings: out };
}

function priceOne(m, { day, vehicleClass, zeroEmission, keys }) {
  const leg = m.leg || {};
  if (!m.crossing) {
    return {
      legName: leg.name ?? null, crossingId: null, name: null, routeName: null, status: 'unknown',
      price: null, basis: 'unknown', free: null, tollIncluded: null, tollShare: null, orientation: null, quays: null,
      distancesM: null, alternatives: [], start: leg.start ?? null, end: leg.end ?? null, flags: ['no-matching-crossing'],
    };
  }
  const c = m.crossing;
  const ends = m.orientation === 'reverse' ? [c.to, c.from] : [c.from, c.to];
  const base = {
    legName: leg.name ?? null, crossingId: c.id, name: c.name, routeName: c.routeName ?? null,
    basis: basisOf(c), free: !!c.free, tollIncluded: !!c.tollIncluded, orientation: m.orientation,
    // The quays' national stop ids in the direction sailed, for the departures (T12); null when unknown.
    quays: ends.every((q) => q?.nsr) ? { from: ends[0].nsr, to: ends[1].nsr } : null,
    distancesM: m.distancesM, alternatives: m.alternatives || [], start: leg.start ?? null, end: leg.end ?? null,
  };
  if (c.free) return { ...base, status: 'priced', price: 0, tollShare: 0, flags: [] };

  const flags = [];
  const unknown = (flag) => ({ ...base, status: 'unknown', basis: 'unknown', price: null, tollShare: null, flags: [...flags, flag] });
  const period = periodOn(c, day);
  const cls = vehicleClass ? period.prices?.[vehicleClass] : null;
  if (!vehicleClass) return unknown('vehicle-class-unknown');
  if (!cls) return unknown('price-missing');

  let table = cls;
  let shares = cls.tollShare ?? null;
  if (zeroEmission) {
    if (cls.zeroEmission) {
      table = cls.zeroEmission;
      shares = shares ? shares.zeroEmission ?? null : null;
    } else {
      flags.push('zero-emission-price-unknown');
    }
  }
  // First offered discount in the caller's order, then the full price. The flag says the first
  // choice was not available (so a '50 %' user sees why the price is higher).
  let used = keys.find((k) => table[k] != null) ?? 'full';
  if (used !== keys[0] && keys[0] !== 'full') flags.push('discount-not-offered');
  const price = table[used];
  if (price == null) return unknown('price-missing');

  if (period.validFrom && day < period.validFrom) flags.push('price-period-not-started');
  const last = lastValidDay(period);
  if (last && day > last) flags.push('price-period-ended');

  const tollShare = shares && typeof shares[used] === 'number' ? shares[used] : null;
  return { ...base, status: 'priced', price, tollShare, flags };
}
