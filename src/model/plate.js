// Plate lookup (D-091, D-099, D-101, D-116): Statens vegvesen's trimmed reply (proxy/trim.js) → a car in
// the reference car's shape, so defaultNodes(), compute() and the route take it unchanged.
// Pure: no DOM, no fetch. The plate itself never reaches this module.

/** Vegvesen fuel codes seen so far (Tesla answers 5); other codes are not supported yet. */
export const FUEL_CODE = { 1: 'petrol', 2: 'diesel', 5: 'electric' };
const CODE_OF = { petrol: '1', diesel: '2' };

const fuelCodes = (trim) => new Set([
  ...(trim?.engine?.fuels ?? []).map((f) => f.fuel?.code),
  ...(trim?.consumption ?? []).map((c) => c.fuel?.code),
].filter(Boolean).map(String));

/**
 * Whether the calculator can price this car (D-070): 'ok', 'ev', 'phev', 'hybrid' (a hybrid whose
 * plug-in category could not be read) or 'fuel' (a fuel other than petrol/diesel).
 */
export function supportOf(trim) {
  const codes = fuelCodes(trim);
  const comb = codes.has('1') || codes.has('2');
  const el = codes.has('5');
  if (!comb) return el ? 'ev' : 'fuel';
  if ([...codes].some((c) => !FUEL_CODE[c])) return 'fuel';
  if (!el && trim.hybrid?.electric !== true) return 'ok';
  // A hybrid: plug-in (OVC, "off-vehicle charging") or not (NOVC). Vegvesen's code list was not
  // available (2026-12-11), so anything not clearly one of them is left unsupported (A-35).
  const c = `${trim.hybrid?.category?.code ?? ''} ${trim.hybrid?.category?.name ?? ''}`.toUpperCase();
  if (/\bNOVC\b|IKKE[ -]?LADBAR|IKKE EKSTERN/.test(c)) return 'ok';
  if (/\bOVC\b|LADBAR|PLUG/.test(c)) return 'phev';
  return 'hybrid';
}

/** The combustion fuel of a supported car. */
export const fuelOf = (trim) => (fuelCodes(trim).has('2') ? 'diesel' : 'petrol');

/** Official L/100 km for that fuel: mixed driving, else WLTP combined, else NEDC; null if none. */
export function officialL100(trim, fuel) {
  for (const g of trim?.consumption ?? []) {
    if (String(g.fuel?.code) !== CODE_OF[fuel]) continue;
    const v = g.lPer100km ?? g.wltpLPer100km ?? g.nedcLPer100km;
    if (typeof v === 'number' && v > 0) return v;
  }
  return null;
}

/** The reference model: VW Passat estate with the BKC engine (A-35). BKC alone is also a Golf/Touran/Octavia. */
export const isReferenceModel = (trim) => String(trim?.make).toUpperCase() === 'VOLKSWAGEN'
  && /PASSAT/i.test(trim?.model ?? '') && trim?.engine?.code === 'BKC' && trim?.body?.code === 'AC';

/** "VOLKSWAGEN" → "Volkswagen", "MERCEDES-BENZ" → "Mercedes-Benz"; short words (BMW, GTI) and ones with digits stay. */
const tidy = (s) => String(s ?? '').trim().split(/\s+/).map((w) => (w.length <= 3 || /\d/.test(w) ? w
  : w.toLowerCase().replace(/(^|-)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(' ');

/** "Volkswagen Passat 1.9": make, model and engine size in litres. Year and fuel are added by the UI. */
export function carLabel(trim) {
  const litres = trim?.engine?.cc ? (trim.engine.cc / 1000).toFixed(1) : '';
  return [tidy(trim?.make), tidy(trim?.model), litres].filter(Boolean).join(' ');
}

const round1 = (x) => Math.round(x * 10) / 10;
const VEGVESEN = 'vegvesen-kjoretoy-api';

/**
 * The car for a supported reply. `ref` is the reference car (tyres, ownership, the wear
 * placeholder or, for the reference model, its whole table), `gap` is data/catalogue/gap.json.
 * Flags: wearPending (wear is the placeholder, tagged), consumptionPending (no official figure).
 */
export function carFromPlate(trim, ref, gap) {
  const fuel = fuelOf(trim);
  const year = trim.firstRegisteredYear ?? null;
  const official = officialL100(trim, fuel);
  const g = gap.realWorldGap;
  const match = isReferenceModel(trim);
  const consumption = official != null
    ? {
      value: round1(official * (1 + g.value)), low: round1(official * (1 + g.low)), high: round1(official * (1 + g.high)),
      unit: 'L/100 km',
      source: {
        kind: g.source.kind, // official × assumption: the weaker kind (D-079)
        text: `[A-34] Official ${official} L/100 km (Statens vegvesen, plate lookup) + ${Math.round(g.value * 100)} % (D-116). Fix: docs/ASSUMPTIONS.md.`,
        ref: VEGVESEN,
      },
    }
    : {
      ...ref.consumption,
      source: { kind: 'placeholder', text: '[A-35] No official consumption in the register for this car: the reference car\'s figure, not this car\'s. Fix: docs/ASSUMPTIONS.md.' },
    };
  const placeholder = (n) => ({
    ...n,
    source: { ...n.source, kind: 'placeholder', text: '[A-35] The reference car\'s wear placeholder, not this car\'s figure: wear tables for other cars come with W5. Fix: docs/ASSUMPTIONS.md.' },
  });
  const wear = match ? ref.wear : {
    interim: { partsPerKm: placeholder(ref.wear.interim.partsPerKm), labourHoursPer1000Km: placeholder(ref.wear.interim.labourHoursPer1000Km) },
    items: [],
  };
  return {
    id: 'plate',
    label: carLabel(trim),
    year,
    country: 'no',
    fuel,
    lengthM: trim.lengthMm ? {
      value: trim.lengthMm / 1000, unit: 'm',
      source: { kind: 'official', text: 'Length from Statens vegvesen\'s register (plate lookup).', ref: VEGVESEN },
    } : null, // unknown length: ferry class AP1, as for a picked car (CAR_PLAN contracts)
    consumption,
    context: {},
    tyres: ref.tyres,
    wear,
    ownership: ref.ownership,
    referenceModel: match,
    wearPending: !match,
    consumptionPending: official == null,
    pc: encodePc(trim),
  };
}

/*
 * URL key `pc` (D-102): every field the figures need, so a shared link rebuilds the car with no
 * lookup. Version 1: 1~make~model~year~fuel~officialL100~lengthMm~cc~kW~engineCode~bodyCode.
 * Never the plate.
 */
const clean = (s) => String(s ?? '').replace(/~/g, '-').trim();

export function encodePc(trim) {
  const fuel = fuelOf(trim);
  const kW = (trim.engine?.fuels ?? []).find((f) => String(f.fuel?.code) === CODE_OF[fuel])?.kW;
  return ['1', clean(trim.make), clean(trim.model), trim.firstRegisteredYear ?? '', fuel,
    officialL100(trim, fuel) ?? '', trim.lengthMm ?? '', trim.engine?.cc ?? '', kW ?? '',
    clean(trim.engine?.code), clean(trim.body?.code)].join('~');
}

/** A `pc` value back into a reply-shaped object for carFromPlate(); null if it is not one. */
export function decodePc(s) {
  const p = String(s ?? '').split('~');
  if (p.length !== 11 || p[0] !== '1' || !CODE_OF[p[4]] || !p[1]) return null;
  const n = (x) => (x === '' || !Number.isFinite(+x) || +x < 0 ? null : +x);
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
