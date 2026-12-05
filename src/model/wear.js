// Component table → wear inputs (D-013, D-080) and yearly time-only service (D-075).
// Pure functions: no DOM, no fetch. Formulas: docs/METHODS.md ("Wear from a component table").
//
// An item: { id, what, basis: 'km' | 'time', intervalKm, intervalMonths, parts, labourHours }
// where every number is a data node {value, low?, high?, source}. A value not researched yet is
// { value: null, source: { kind: 'missing', … } }.

/** Source kinds from firmest to weakest (D-079). A computed value takes its weakest input's kind. */
export const KIND_ORDER = ['owner', 'official', 'published', 'estimate', 'typical', 'assumption', 'placeholder', 'missing'];

/** Kinds that must carry low/high bounds (D-018, D-079). */
export const BOUNDED_KINDS = ['estimate', 'typical', 'assumption', 'placeholder'];

export const weakestKind = (kinds) =>
  kinds.reduce((w, k) => (KIND_ORDER.indexOf(k) > KIND_ORDER.indexOf(w) ? k : w), KIND_ORDER[0]);

const known = (n) => n != null && n.value != null && n.source?.kind !== 'missing';
const lo = (n) => n.low ?? n.value;
const hi = (n) => n.high ?? n.value;

/** The fields an item needs before it can be counted, by basis. */
const needed = (it) => (it.basis === 'time'
  ? ['parts', 'labourHours', 'intervalMonths']
  : ['parts', 'labourHours', 'intervalKm']);

/** True when every field the item's basis needs has a value. */
export const itemComplete = (it) => needed(it).every((f) => known(it[f]));

/** Build a summary node: value with bounds when they differ, and the weakest kind of its inputs. */
function node(value, low, high, unit, inputs, text) {
  const kind = weakestKind(inputs.map((n) => n.source.kind));
  const out = { value, unit, source: { kind, text } };
  if (BOUNDED_KINDS.includes(kind) || Math.abs(low - value) > 1e-12 || Math.abs(high - value) > 1e-12) {
    out.low = low;
    out.high = high;
  }
  return out;
}

/**
 * Sum a component table.
 * - km items: parts per km = Σ parts ÷ interval km; labour h per 1,000 km = Σ hours ÷ interval km × 1,000
 *   (exactly the two inputs the model already has, because wear is linear in the labour rate).
 * - time items: parts per year = Σ parts ÷ (months ÷ 12); labour h per year likewise.
 * Bounds: the cheapest case pairs low prices and hours with the longest interval, and vice versa.
 * status: 'empty' (no items), 'partial' (some value still missing: nothing is summed), 'complete'.
 */
export function summariseItems(items = []) {
  if (!items.length) return { status: 'empty' };
  if (!items.every(itemComplete)) {
    const missing = items.filter((it) => !itemComplete(it)).map((it) => it.id);
    return { status: 'partial', missing };
  }
  const km = items.filter((it) => it.basis !== 'time');
  const time = items.filter((it) => it.basis === 'time');
  const ids = (list) => list.map((it) => it.id).join(', ');

  const perKm = (field, scale) => {
    const inputs = km.flatMap((it) => [it[field], it.intervalKm]);
    const sum = (pick, iv) => km.reduce((s, it) => s + (pick(it[field]) / iv(it.intervalKm)) * scale, 0);
    return [sum((n) => n.value, (n) => n.value), sum(lo, hi), sum(hi, lo), inputs];
  };
  const perYear = (field) => {
    const inputs = time.flatMap((it) => [it[field], it.intervalMonths]);
    const sum = (pick, iv) => time.reduce((s, it) => s + pick(it[field]) / (iv(it.intervalMonths) / 12), 0);
    return [sum((n) => n.value, (n) => n.value), sum(lo, hi), sum(hi, lo), inputs];
  };

  const [pv, pl, ph, pin] = perKm('parts', 1);
  const [hv, hl, hh, hin] = perKm('labourHours', 1000);
  const [tpv, tpl, tph, tpin] = perYear('parts');
  const [thv, thl, thh, thin] = perYear('labourHours');
  const kmText = `Sum over the component table's km items (D-080): ${ids(km)}.`;
  const timeText = `Sum over the component table's time-only items (D-075): ${ids(time)}.`;
  return {
    status: 'complete',
    km: {
      partsPerKm: node(pv, pl, ph, 'NOK/km', pin, kmText),
      labourHoursPer1000Km: node(hv, hl, hh, 'h/1000 km', hin, kmText),
    },
    time: time.length ? {
      partsPerYear: node(tpv, tpl, tph, 'NOK/yr', tpin, timeText),
      hoursPerYear: node(thv, thl, thh, 'h/yr', thin, timeText),
    } : null,
  };
}
