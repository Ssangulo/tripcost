// Plate lookup (D-091, D-099, D-101, D-116): Statens vegvesen's trimmed reply (proxy/trim.js) → a car in
// the reference car's shape, so defaultNodes(), compute() and the route take it unchanged.
// Pure: no DOM, no fetch. The plate itself never reaches this module.

import { electricKwh100, batteryKwh, emptyBatteryL100, depletingKwh100, dnFor } from './gap.js';
import { archetypeFields } from './archetype.js';
import { pickedOwnership } from './car.js';
import { depreciationNode, listPriceOf } from './depreciation.js';

/** Vegvesen fuel codes seen so far (Tesla answers 5); other codes are not supported yet. */
export const FUEL_CODE = { 1: 'petrol', 2: 'diesel', 5: 'electric' };
const CODE_OF = { petrol: '1', diesel: '2' };

const fuelCodes = (trim) => new Set([
  ...(trim?.engine?.fuels ?? []).map((f) => f.fuel?.code),
  ...(trim?.consumption ?? []).map((c) => c.fuel?.code),
].filter(Boolean).map(String));

/**
 * What the reply is (D-070, D-103): the powertrain 'ice', 'hev', 'phev' or 'bev'; or why it cannot
 * be priced: 'hybrid' (a hybrid whose plug-in category could not be read) or 'fuel' (a fuel other
 * than petrol, diesel and electricity). `hybridKategori` codes seen on real lookups (2026-12-15,
 * A-35): IKKE_LADBAR (self-charging), LADBAR (plug-in), INGEN (electric and fuel-only cars).
 */
export function supportOf(trim) {
  const codes = fuelCodes(trim);
  const comb = codes.has('1') || codes.has('2');
  const el = codes.has('5');
  if (!comb) return el ? 'bev' : 'fuel';
  if ([...codes].some((c) => !FUEL_CODE[c])) return 'fuel';
  const c = `${trim.hybrid?.category?.code ?? ''} ${trim.hybrid?.category?.name ?? ''}`.toUpperCase();
  const novc = /\bNOVC\b|IKKE[ _-]?LADBAR|IKKE EKSTERN/.test(c);
  if (!el && trim.hybrid?.electric !== true) return novc ? 'hev' : 'ice';
  // A hybrid: plug-in (OVC, "off-vehicle charging") or not (NOVC); anything else stays unsupported.
  if (novc) return 'hev';
  if (/\bOVC\b|LADBAR|PLUG/.test(c)) return 'phev';
  return 'hybrid';
}

/**
 * Whether the page prices this car: petrol, diesel, self-charging hybrids, plug-in hybrids and
 * electric cars (the electric ones on the public page since EV_PLAN V6, D-128; D-121 before).
 * Hybrids of an unread type and other fuels are not supported.
 */
export const canPrice = (support) => ['ice', 'hev', 'phev', 'bev'].includes(support);

/** The combustion fuel of a supported car; null for an electric car. */
export const fuelOf = (trim) => {
  const codes = fuelCodes(trim);
  if (codes.has('2')) return 'diesel';
  return codes.has('1') ? 'petrol' : null;
};

/** Official L/100 km for that fuel: mixed driving, else WLTP combined, else NEDC; null if none. */
export function officialL100(trim, fuel) {
  for (const g of trim?.consumption ?? []) {
    if (String(g.fuel?.code) !== CODE_OF[fuel]) continue;
    const v = g.lPer100km ?? g.wltpLPer100km ?? g.nedcLPer100km;
    if (typeof v === 'number' && v > 0) return v;
  }
  return null;
}

/*
 * Electric and plug-in figures, each with its test basis ('wltp' | 'nedc'). Order: the WLTP block,
 * then the plain fields (WLTP if the reply's method says so; otherwise NEDC: a 2016 electric
 * Mercedes with method ANNEN reads its NEDC 166 Wh/km and 200 km there), then the NEDC figures of
 * the WLTP block. The electric group (code 5) is read first, then the fuel groups.
 */
const pos = (x) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : null);
function pick(trim, [wltpKey, plainKey, nedcKey], codes) {
  const groups = (trim?.consumption ?? []).filter((g) => !codes || codes.includes(String(g.fuel?.code)));
  groups.sort((a, b) => (String(b.fuel?.code) === '5') - (String(a.fuel?.code) === '5'));
  for (const g of groups) if (pos(g[wltpKey])) return { value: g[wltpKey], basis: 'wltp' };
  for (const g of groups) {
    if (pos(g[plainKey])) return { value: g[plainKey], basis: String(g.method?.code).toUpperCase() === 'WLTP' ? 'wltp' : 'nedc' };
  }
  for (const g of groups) if (pos(g[nedcKey])) return { value: g[nedcKey], basis: 'nedc' };
  return null;
}

/** Official Wh/km from the mains, { value, basis } or null. A plug-in hybrid's is weighted (A-44). */
export const officialWhPerKm = (trim) => pick(trim, ['wltpWhPerKm', 'whPerKm', 'nedcWhPerKm']);

/** Official electric range in km, { value, basis } or null; the same basis as `prefer` when it exists. */
export function electricRange(trim, prefer) {
  if (prefer === 'nedc') {
    const n = pick(trim, ['nedcRangeKm', 'rangeKm', 'nedcRangeKm']);
    if (n && n.basis === 'nedc') return n;
  }
  return pick(trim, ['wltpRangeKm', 'rangeKm', 'nedcRangeKm']);
}

/**
 * A plug-in hybrid's official weighted L/100 km, { value, basis } or null: the weighted fields, else
 * (NEDC only) the plain mixed-driving figure, which R101 defines as the weighted one.
 */
export function weightedL100(trim) {
  const fuel = fuelOf(trim);
  const codes = fuel ? [CODE_OF[fuel]] : [];
  const w = pick(trim, ['wltpWeightedLPer100km', 'weightedLPer100km', 'nedcWeightedLPer100km'], codes);
  if (w) return w;
  const plain = pick(trim, ['_none', 'lPer100km', 'nedcLPer100km'], codes);
  return plain?.basis === 'nedc' ? plain : null;
}

/** The emission stage for the PHEV utility-factor edition: "Euro 6L - EF 715/2007…" → "Euro 6L". */
const stageOf = (trim) => String(trim?.euroClass?.name ?? '').split(' - ')[0].trim() || null;

/** The reference model: VW Passat estate with the BKC engine (A-35). BKC alone is also a Golf/Touran/Octavia. */
export const isReferenceModel = (trim) => String(trim?.make).toUpperCase() === 'VOLKSWAGEN'
  && /PASSAT/i.test(trim?.model ?? '') && trim?.engine?.code === 'BKC' && trim?.body?.code === 'AC';

/** "VOLKSWAGEN" → "Volkswagen", "MERCEDES-BENZ" → "Mercedes-Benz"; short words (BMW, GTI) and ones with digits stay. */
const tidy = (s) => String(s ?? '').trim().split(/\s+/).map((w) => (w.split('-').every((x) => x.length <= 3) || /\d/.test(w) ? w
  : w.toLowerCase().replace(/(^|-)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(' ');

/** "Volkswagen Passat 1.9", "Toyota C-HR": make, model and engine size in litres. Year and fuel are added by the UI. */
export function carLabel(trim) {
  const litres = trim?.engine?.cc ? (trim.engine.cc / 1000).toFixed(1) : '';
  // Newer replies repeat the make in the model ("TOYOTA C-HR"): drop it.
  const make = String(trim?.make ?? '').trim();
  let model = String(trim?.model ?? '').trim();
  if (make && model.toUpperCase().startsWith(`${make.toUpperCase()} `)) model = model.slice(make.length + 1);
  return [tidy(make), tidy(model), litres].filter(Boolean).join(' ');
}

const round1 = (x) => Math.round(x * 10) / 10;
const VEGVESEN = 'vegvesen-kjoretoy-api';
const BASIS = (b) => String(b ?? '').toUpperCase();

/**
 * The car for a supported reply (built the way car.js carFromVersion builds a catalogue version).
 * `ref` is the reference car (tyres, ownership, the wear placeholder or, for the reference model,
 * its whole table), `gap` is data/catalogue/gap.json, `arch` the archetype tables
 * (data/archetypes/*.json, EV_PLAN V5): wear and tyres for the car's powertrain and kerb mass.
 * Flags: wearPending (wear is the placeholder, tagged), consumptionPending (no official fuel
 * figure), electricPending (no official kWh or range). `dep` = { curves, classes, thisYear, makeData }:
 * depreciation (D-163); the register has no price, so the make's catalogue file (`makeData`, or null)
 * supplies the list price of the same car.
 */
export function carFromPlate(trim, ref, gap, arch = null, dep = null) {
  const support = supportOf(trim);
  const pt = ['ice', 'hev', 'phev', 'bev'].includes(support) ? support : 'ice';
  const fuel = pt === 'bev' ? null : (fuelOf(trim) ?? 'petrol');
  const year = trim.firstRegisteredYear ?? null;
  const g = gap.realWorldGap;
  const match = isReferenceModel(trim);
  const gapNode = (official, what, note) => ({
    value: round1(official * (1 + g.value)), low: round1(official * (1 + g.low)), high: round1(official * (1 + g.high)),
    unit: 'L/100 km',
    source: {
      kind: g.source.kind, // official × assumption: the weaker kind (D-079)
      text: `[A-34] ${what} + ${Math.round(g.value * 100)} % (D-116). Fix: docs/ASSUMPTIONS.md.`,
      ref: VEGVESEN,
      note: { ...note, vars: { ...note.vars, pct: Math.round(g.value * 100) } },
    },
  });
  const dn = dnFor(gap, { stage: stageOf(trim), date: year ? `${year}-07-01` : null });
  const range = electricRange(trim, officialWhPerKm(trim)?.basis);

  let consumption = null;
  if (pt === 'phev') {
    const w = weightedL100(trim);
    const empty = w && range ? emptyBatteryL100(w.value, range.value, { basis: w.basis, dn }, gap) : null;
    if (empty != null) {
      consumption = gapNode(empty, `[A-43] Empty-battery ${round1(empty)} L/100 km from the official weighted ${w.value} L/100 km `
        + `(${BASIS(w.basis)}, Statens vegvesen, plate lookup) and ${range.value} km electric range`, { key: 'consumption.phev', vars: { weighted: w.value, range: range.value } });
    }
  } else if (pt !== 'bev') {
    const official = officialL100(trim, fuel);
    if (official != null) consumption = gapNode(official, `Official ${official} L/100 km (Statens vegvesen, plate lookup)`, { key: 'consumption.official', vars: { official } });
  }
  const consumptionPending = pt !== 'bev' && consumption == null;
  if (consumptionPending) {
    consumption = {
      ...ref.consumption,
      source: { kind: 'placeholder', note: { key: 'consumption.unknown' }, text: '[A-35] No official consumption in the register for this car: the reference car\'s figure, not this car\'s. Fix: docs/ASSUMPTIONS.md.' },
    };
  }

  let electric = null;
  if (pt === 'bev' || pt === 'phev') {
    // Wh/km → kWh/100 km; a plug-in hybrid's register figure is weighted: back out the battery-only one (A-44).
    const wh = officialWhPerKm(trim);
    const raw = wh ? wh.value / 10 : null;
    const cd = pt === 'phev' ? depletingKwh100(raw, range?.value, { basis: wh?.basis ?? 'wltp', dn }, gap) : raw;
    const official = cd != null ? round1(cd) : null;
    const kwh100 = official != null ? electricKwh100(official, { basis: wh.basis }, gap) : null;
    if (kwh100) for (const n of Object.values(kwh100)) n.source.ref = VEGVESEN;
    const bat = batteryKwh(range?.value, official);
    electric = {
      kwh100,
      batteryKwh: bat != null ? {
        value: bat, unit: 'kWh',
        source: {
          kind: 'official',
          text: `Official ${range.value} km electric range (${BASIS(range.basis)}) × ${official} kWh/100 km (${BASIS(wh.basis)}, from the mains`
            + `${pt === 'phev' ? `, battery only from the weighted ${raw} [A-44]` : ''}; Statens vegvesen, plate lookup) (D-115, D-118).`,
          ref: VEGVESEN,
          note: { key: 'batteryKwh', vars: { range: range.value, official } },
        },
      } : null,
    };
  }
  const electricPending = electric != null && (electric.kwh100 == null || electric.batteryKwh == null);

  // The reference model keeps the reference car's table and tyres (D-102, D-123); others their archetype.
  const worn = match ? { wear: ref.wear, tyres: ref.tyres, wearPending: false, archetype: null }
    : archetypeFields({ powertrain: pt, fuel, kg: trim.kerbMassKg }, arch, ref);
  const spec = {
    powertrain: pt, fuel, year, kg: trim.kerbMassKg ?? null, model: trim.model, cc: trim.engine?.cc ?? null,
    kW: (trim.engine?.fuels ?? []).find((f) => String(f.fuel?.code) === (fuel ? CODE_OF[fuel] : '5'))?.kW ?? null,
  };
  spec.eur = listPriceOf(spec, dep?.makeData);
  return {
    id: 'plate',
    label: carLabel(trim),
    year,
    country: 'no',
    powertrain: pt,
    fuel,
    lengthM: trim.lengthMm ? {
      value: trim.lengthMm / 1000, unit: 'm',
      source: { kind: 'official', text: 'Length from Statens vegvesen\'s register (plate lookup).', ref: VEGVESEN },
    } : null, // unknown length: ferry class AP1, as for a picked car (CAR_PLAN contracts)
    consumption: pt === 'bev' ? null : consumption,
    electric,
    context: {},
    tyres: worn.tyres,
    wear: worn.wear,
    ownership: pickedOwnership(ref, depreciationNode(spec, dep)),
    referenceModel: match,
    wearPending: worn.wearPending,
    archetype: worn.archetype,
    consumptionPending,
    electricPending,
    pc: encodePc(trim),
  };
}

/*
 * URL key `pc` (D-102, D-120): every field the figures need, so a shared link rebuilds the car with
 * no lookup. Never the plate.
 * Version 1 (petrol/diesel, still read): 1~make~model~year~fuel~officialL100~lengthMm~cc~kW~engineCode~bodyCode.
 * Version 2 (every powertrain, EV_PLAN V4; still read):
 *   2~make~model~year~powertrain~fuel~officialL100~lengthMm~cc~kW~engineCode~bodyCode~
 *   whPerKm~whBasis~rangeKm~rangeBasis~weightedL100~weightedBasis~stage   (basis: w = WLTP, n = NEDC)
 * Version 3 (written since EV_PLAN V5): version 2's fields + ~kerbMassKg (the archetype band, D-124).
 * Versions 1 and 2 carry no mass: their car gets its group's fallback band (A-47).
 */
const clean = (s) => String(s ?? '').replace(/~/g, '-').trim();
const B = { wltp: 'w', nedc: 'n' };
const UNB = { w: 'wltp', n: 'nedc' };
const PT = ['ice', 'hev', 'phev', 'bev'];
const CATEGORY = { hev: { code: 'IKKE_LADBAR' }, phev: { code: 'LADBAR' } };

export function encodePc(trim) {
  const support = supportOf(trim);
  const pt = PT.includes(support) ? support : 'ice';
  const fuel = pt === 'bev' ? '' : (fuelOf(trim) ?? 'petrol');
  const kWOf = (code) => (trim.engine?.fuels ?? []).find((f) => String(f.fuel?.code) === code)?.kW;
  const kW = fuel ? kWOf(CODE_OF[fuel]) : kWOf('5');
  const wh = pt === 'bev' || pt === 'phev' ? officialWhPerKm(trim) : null;
  const range = wh ? electricRange(trim, wh.basis) : null;
  const w = pt === 'phev' ? weightedL100(trim) : null;
  return ['3', clean(trim.make), clean(trim.model), trim.firstRegisteredYear ?? '', pt, fuel,
    fuel && pt !== 'phev' ? (officialL100(trim, fuel) ?? '') : '', trim.lengthMm ?? '', trim.engine?.cc ?? '', kW ?? '',
    clean(trim.engine?.code), clean(trim.body?.code),
    wh?.value ?? '', B[wh?.basis] ?? '', range?.value ?? '', B[range?.basis] ?? '', w?.value ?? '', B[w?.basis] ?? '',
    pt === 'phev' ? clean(stageOf(trim)) : '', trim.kerbMassKg ?? ''].join('~');
}

/** A `pc` value (version 1, 2 or 3) back into a reply-shaped object for carFromPlate(); null if it is not one. */
export function decodePc(s) {
  const p = String(s ?? '').split('~');
  const n = (x) => (x === '' || !Number.isFinite(+x) || +x < 0 ? null : +x);
  if (p.length === 11 && p[0] === '1' && CODE_OF[p[4]] && p[1]) {
    const code = CODE_OF[p[4]];
    return {
      make: p[1],
      model: p[2] || null,
      firstRegisteredYear: n(p[3]),
      engine: { cc: n(p[7]), code: p[9] || null, fuels: [{ fuel: { code }, kW: n(p[8]) }] },
      body: { code: p[10] || null },
      lengthMm: n(p[6]),
      consumption: [{ fuel: { code }, lPer100km: n(p[5]) }],
      hybrid: { electric: false, category: null },
    };
  }
  const v2 = p.length === 19 && p[0] === '2';
  const v3 = p.length === 20 && p[0] === '3';
  if (!(v2 || v3) || !p[1] || !PT.includes(p[4])) return null;
  const pt = p[4];
  const fuel = p[5];
  if (pt === 'bev' ? fuel !== '' : !CODE_OF[fuel]) return null;
  const code = CODE_OF[fuel];
  // Each figure goes back into the field of its basis, so the readers above find it unchanged.
  const put = (o, val, basis, [wltpKey, nedcKey]) => {
    if (n(val) == null) return;
    if (basis === 'w') o[wltpKey] = n(val);
    else if (basis === 'n') o[nedcKey] = n(val);
  };
  const consumption = [];
  if (code) {
    const g = { fuel: { code }, lPer100km: n(p[6]) };
    put(g, p[16], p[17], ['wltpWeightedLPer100km', 'nedcWeightedLPer100km']);
    consumption.push(g);
  }
  if (pt === 'bev' || pt === 'phev') {
    const e = { fuel: { code: '5' } };
    put(e, p[12], p[13], ['wltpWhPerKm', 'nedcWhPerKm']);
    put(e, p[14], p[15], ['wltpRangeKm', 'nedcRangeKm']);
    consumption.push(e);
  }
  const fuels = [];
  if (code) fuels.push({ fuel: { code }, kW: n(p[9]) });
  if (pt !== 'ice') fuels.push({ fuel: { code: '5' }, kW: code ? null : n(p[9]) });
  return {
    make: p[1],
    model: p[2] || null,
    firstRegisteredYear: n(p[3]),
    engine: { cc: n(p[8]), code: p[10] || null, fuels },
    body: { code: p[11] || null },
    lengthMm: n(p[7]),
    consumption,
    hybrid: { electric: null, category: CATEGORY[pt] ?? null },
    euroClass: p[18] ? { name: p[18] } : null,
    kerbMassKg: v3 ? n(p[19]) : null,
  };
}
