// The receipt in words (Tursum T5): every output that shows the trip's cost (hero, receipt list,
// mini bar, route card, share text, PNG card) formats it here, from one src/model/receipt.js
// result, so they say the same thing. No maths beyond formatting; no DOM.

import { t, money, moneyPerKm, num } from './format.js';

/** "1 toll price missing", "electricity not counted" … for each item the total leaves out. */
export function missingParts(rc) {
  const m = rc.missing;
  const out = [];
  const count = (n, one, many) => { if (n > 0) out.push(t(n === 1 ? one : many, { n: num(n) })); };
  count(m.tolls, 'rcpt.missing.toll', 'rcpt.missing.tolls');
  if (m.abroad) out.push(t('rcpt.missing.abroad'));
  if (m.back) out.push(t(m.back === 'pending' ? 'rcpt.missing.backPending' : 'rcpt.missing.back'));
  count(m.ferries, 'rcpt.missing.ferry', 'rcpt.missing.ferries');
  if (m.energy) out.push(t(`rcpt.missing.${m.energy}`));
  return out;
}

export const missingText = (rc) => missingParts(rc).join(' · ');

/** 2 or more people: the group receipt leads (D-139). */
export const isGroup = (rc) => rc.people > 1;

/** The basis the switch does not show, for the one-line comparison (D-139, D-156). */
export const otherBasis = (rc) => (rc.basis === 'expenses' ? 'withWear' : 'expenses');

/** "Expenses only" / "With tyres and wear". */
export const basisName = (b) => t(`result.basis.${b}`);

/** "4 people, including the driver". */
export const peopleText = (rc) => t('result.people', { n: num(rc.people) });

/** The amount that leads: the trip's total, or with 2+ people each person's share on the basis (D-139). */
export const leadAmount = (rc) => (isGroup(rc) ? rc.perPerson[rc.basis] : rc.total);
export const leadText = (rc) => money(leadAmount(rc));

/** The panel's heading: "This trip costs you" / "Each person pays". */
export const headingText = (rc) => t(isGroup(rc) ? 'result.heading.group' : 'result.heading');

/**
 * The other basis in one line: "With tyres and wear: kr 228 per person (kr 913 in all)." (a group), or
 * "Expenses only: kr 228." (solo, D-157).
 */
export function otherLine(rc) {
  const o = otherBasis(rc);
  return isGroup(rc)
    ? t('result.other', { basis: basisName(o), pp: money(rc.perPerson[o]), total: money(rc.totals[o]) })
    : t('result.other.solo', { basis: basisName(o), total: money(rc.totals[o]) });
}

/** The total's name: "Trip cost" (a group's "To share"), or "Partial sum" when an item was left out. */
export const totalLabel = (rc) => t(!rc.complete ? 'result.partial' : isGroup(rc) ? 'result.toShare' : 'result.total');

/** "Partial sum · 1 toll price missing"; '' for a complete total. */
export const statusLine = (rc) => (rc.complete ? '' : `${t('result.partial')} · ${missingText(rc)}`);

/** The all-in rate with its denominator named: "kr 4.38/km driven"; '' without a distance (A4). */
export const rateText = (rc) => (rc.perKmDriven == null ? '' : t('result.perKmDriven', { rate: moneyPerKm(rc.perKmDriven) }));

/** The headline amount, as every output shows it. */
export const totalText = (rc) => money(rc.total);

/** The amount each person pays, on the receipt's basis. */
export const perPersonText = (rc) => money(rc.perPerson[rc.basis]);

/** "1.7×"; null when the energy is 0 or missing (A5: no "271.6× a 0 kr fuel bill"). */
export const ratioText = (rc) => (rc.energyRatio == null ? null : `${num(rc.energyRatio, 1)}×`);

/** "494 km return", plus " · 61 km by ferry" when the trip sails (D-145). */
export function distanceText(rc, roundTrip) {
  const base = `${num(rc.km)} km ${t(roundTrip ? 'result.return' : 'result.oneWay')}`;
  return rc.sailedKm >= 0.05 ? `${base} · ${t('route.km.ferry', { ferry: `${num(rc.sailedKm)} km` })}` : base;
}

/**
 * The thesis sentence's pieces for the hero and the card: { before, x, mid, fuel, end } around the
 * ratio and the energy amount, or null when there is no ratio. pt: the energy key suffix
 * ('' | '.bev' | '.phev').
 */
export function thesisParts(rc, pt = '') {
  const x = ratioText(rc);
  if (!x) return null;
  const [before, after] = t(`result.thesis${pt}`, { x: '\u0000', fuel: '\u0001' }).split('\u0000');
  const [mid, end] = after.split('\u0001');
  return { before, x, mid, fuel: money(rc.parts.fuel), end };
}

/**
 * The receipt's lines as [label key, amount] on its basis, the fees split out (D-062), zero rows left
 * out: [['comp.fuel', 412], ['param.tolls', 200], …]. pt: the energy key suffix.
 */
export function receiptItems(rc, pt = '') {
  const out = [];
  for (const c of rc.components) {
    if (c === 'extras') {
      for (const k of ['tolls', 'ferries', 'parking']) if (rc.extras[k] > 0) out.push([`param.${k}`, rc.extras[k]]);
    } else if (rc.parts[c] > 0) out.push([c === 'fuel' ? `comp.fuel${pt}` : `comp.${c}`, rc.parts[c]]);
  }
  return out;
}

/**
 * The share text (clipboard and the share sheet): the same total, per person, ferry km and gaps as the
 * receipt. `route` ("Stavanger → Bergen") goes in front only when given: places are left out by default (T6).
 * With 2+ people it is the group-chat message (D-139): the lines on the basis, the amount to share, each
 * person's part (driver included) and the other basis in one sentence.
 */
export function shareText(rc, { pt = '', route = null } = {}) {
  const km = `${num(rc.km)} km`;
  const total = totalText(rc);
  const x = ratioText(rc);
  let text;
  if (isGroup(rc)) {
    const o = otherBasis(rc);
    text = t('share.group', {
      km,
      items: receiptItems(rc, pt).map(([k, v]) => `${t(k)} ${money(v)}`).join(', '),
      basis: basisName(rc.basis), total, pp: perPersonText(rc), n: num(rc.people),
      other: basisName(o), opp: money(rc.perPerson[o]),
    });
  } else if (rc.basis === 'expenses') {
    // Solo on expenses only (D-157): say so, and give the with-wear total beside it.
    text = t('share.text.expenses', { km, total, other: money(rc.totals.withWear) });
  } else {
    text = x
      ? t(`share.text${pt}`, { km, total, x, fuel: money(rc.parts.fuel) })
      : t('share.text.plain', { km, total });
  }
  if (rc.sailedKm >= 0.05) text += t('share.ferry', { ferry: `${num(rc.sailedKm)} km` });
  if (!rc.complete) text += t('share.partial', { missing: missingText(rc) });
  return route ? t('share.route', { route, text }) : text;
}

/** A route title for the card's meta line, cut to fit. */
const fitTitle = (s) => (s.length > 48 ? `${s.slice(0, 47)}…` : s);

/**
 * What the share dialog sends (Tursum T6, audit A12): { text, card }. Places (the route's From → To)
 * appear only with `withPlaces`; by default the text and the card name the distance, the car the
 * user chose and the figures, never where the trip goes. Plates never appear (D-091): `carName` is
 * the picked or looked-up car's name. opts: { withPlaces, route, carName, pt, ...cardData opts }.
 */
export function sharePayload(rc, { withPlaces = false, route = null, carName = null, pt = '', ...card } = {}) {
  const places = withPlaces && route ? route : null;
  const lead = [places && fitTitle(places), carName].filter(Boolean);
  return { text: shareText(rc, { pt, route: places }), card: cardData(rc, { ...card, pt, lead }) };
}

/**
 * The PNG card's data (card.js drawTripCard), from the receipt. Solo: the total and the thesis. With 2+
 * people (D-139): each person's amount, "Expenses only: kr 785 to share between 4 people, including
 * the driver", the other basis in the meta line. The legend holds the basis's components, as shares
 * of its total.
 * opts: { pt, roundTrip, lead: [strings before the distance, e.g. route title, car], label(c),
 *         colours: { fuel, tyres, wear, extras }, brand, site }
 */
export function cardData(rc, { pt = '', roundTrip = false, lead = [], label, colours, brand, site }) {
  const group = isGroup(rc);
  const th = group ? null : thesisParts(rc, pt);
  const meta = [...lead, distanceText(rc, roundTrip)];
  let thesis = th ? { strong: `${th.before}${th.x}`.trim(), rest: `${th.mid}${th.fuel}${th.end}`.trim() } : { strong: '', rest: '' };
  if (group) {
    const o = otherBasis(rc);
    thesis = { strong: `${basisName(rc.basis)}:`, rest: t('card.group', { total: totalText(rc), n: num(rc.people) }) };
    // Mid-line in the meta, so the basis name starts in lower case ("…, with tyres and wear: kr 228 each").
    const name = basisName(o);
    meta.push(t('card.other', { basis: name.charAt(0).toLocaleLowerCase() + name.slice(1), pp: money(rc.perPerson[o]) }));
  } else if (rc.basis === 'expenses') {
    // Solo on expenses only (D-157): the basis named where the thesis would be, the with-wear total beside it.
    thesis = { strong: `${basisName('expenses')}.`, rest: t('card.other.solo', { basis: basisName('withWear'), total: money(rc.totals.withWear) }) };
  }
  return {
    brand,
    site,
    heading: rc.complete ? headingText(rc) : statusLine(rc),
    total: leadText(rc),
    thesis,
    parts: rc.components.map((c) => ({
      label: label(c), amount: money(rc.parts[c]), share: rc.total > 0 ? rc.parts[c] / rc.total : 0,
      color: colours[c], dark: c === 'extras',
    })),
    meta: meta.join(', '),
  };
}

/**
 * The mini bar (phones): { label, amount, rate }. Solo: the total and its rate per km driven (on
 * expenses only, the basis instead, D-157); with 2+ people each person's amount and the basis
 * ("Per person", kr 196, "Expenses only").
 */
export const miniData = (rc) => (isGroup(rc)
  ? { label: rc.complete ? t('result.fig.perPerson') : t('result.partial'), amount: leadText(rc), rate: basisName(rc.basis) }
  : { label: totalLabel(rc), amount: totalText(rc), rate: rc.basis === 'expenses' ? basisName(rc.basis) : rateText(rc) });
