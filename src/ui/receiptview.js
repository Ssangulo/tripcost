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

/** The total's name: "Trip cost", or "Partial sum" when an item was left out. */
export const totalLabel = (rc) => t(rc.complete ? 'result.total' : 'result.partial');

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
 * The share text (clipboard and the share sheet): the same total, per person, ferry km and gaps as the
 * receipt. `route` ("Stavanger → Bergen") goes in front only when given: places are left out by default (T6).
 */
export function shareText(rc, { pt = '', route = null } = {}) {
  const km = `${num(rc.km)} km`;
  const total = totalText(rc);
  const x = ratioText(rc);
  let text = x
    ? t(`share.text${pt}`, { km, total, x, fuel: money(rc.parts.fuel) })
    : t('share.text.plain', { km, total });
  if (rc.sailedKm >= 0.05) text += t('share.ferry', { ferry: `${num(rc.sailedKm)} km` });
  if (rc.people > 1) text += t('share.perPerson', { n: rc.people, pp: perPersonText(rc) });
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
 * The PNG card's data (card.js drawTripCard), from the receipt.
 * opts: { pt, roundTrip, lead: [strings before the distance, e.g. route title, car], label(c),
 *         colours: { fuel, tyres, wear, extras }, components, brand, site }
 */
export function cardData(rc, { pt = '', roundTrip = false, lead = [], label, colours, components, brand, site }) {
  const th = thesisParts(rc, pt);
  const meta = [...lead, distanceText(rc, roundTrip)];
  if (rc.people > 1) meta.push(t('card.each', { pp: perPersonText(rc), n: rc.people }));
  return {
    brand,
    site,
    heading: rc.complete ? t('result.heading') : statusLine(rc),
    total: totalText(rc),
    thesis: th ? { strong: `${th.before}${th.x}`.trim(), rest: `${th.mid}${th.fuel}${th.end}`.trim() } : { strong: '', rest: '' },
    parts: components.map((c) => ({
      label: label(c), amount: money(rc.parts[c]), share: rc.totals.withWear > 0 ? rc.parts[c] / rc.totals.withWear : 0,
      color: colours[c], dark: c === 'extras',
    })),
    meta: meta.join(', '),
  };
}

/** The mini bar (phones): { label, amount, rate }. */
export const miniData = (rc) => ({ label: totalLabel(rc), amount: totalText(rc), rate: rateText(rc) });
