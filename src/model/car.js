// Car catalogue helpers (CAR_PLAN W2/W3). Pure: no DOM, no fetch.
// Index format (data/catalogue/index.json, built in W3):
//   { source: {ref, retrieved, …}, columns: ['id','make','model','fuels','yearFrom','yearTo','makeFile'], rows: [[…], …] }
import { electricKwh100, batteryKwh, emptyBatteryL100, depletingKwh100, dnFor } from './gap.js';
import { archetypeFields } from './archetype.js';
import { depreciationNode } from './depreciation.js';

/** Lower case, no accents, single spaces: "Škoda  Octavia" → "skoda octavia". */
export const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Index rows as objects. */
export function indexEntries(index) {
  const cols = index.columns;
  return index.rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}

/**
 * Models matching what the user typed: every typed word must start a word of "make model"
 * ("cor" finds Toyota Corolla, "vw gol" does not unless an alias says so).
 * Ranked: the make itself matches the first word, then fewer extra words, then A–Z.
 */
export function searchIndex(index, query, { limit = 8 } = {}) {
  const q = fold(query).split(' ').filter(Boolean);
  if (!q.length) return [];
  const hits = [];
  for (const e of indexEntries(index)) {
    const words = fold(`${e.make} ${e.model}`).split(' ');
    if (!q.every((w) => words.some((x) => x.startsWith(w)))) continue;
    const makeFirst = fold(e.make).startsWith(q[0]) ? 0 : 1;
    hits.push({ e, rank: [makeFirst, words.length - q.length, fold(`${e.make} ${e.model}`)] });
  }
  hits.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2].localeCompare(b.rank[2]));
  return hits.slice(0, limit).map((h) => h.e);
}

/** The years a model was registered, newest first. */
export const yearsOf = (entry) => Array.from({ length: entry.yearTo - entry.yearFrom + 1 }, (_, i) => entry.yearTo - i);

/** The entry with this id, or null. */
export const findEntry = (index, id) => indexEntries(index).find((e) => e.id === id) ?? null;

// ---------------------------------------------------------------------------------------------
// Versions (EV_PLAN V3): data/catalogue/makes/<make>.json, built from RDW open data by
// scripts/build-catalogue.mjs. Shape: { make, source, columns, models: { <id>: { name, years:
// { <year>: [row, …] } } } }; a row's columns are listed in `columns`.

/** Makes in the index, A–Z: [{ make, makeFile }]. */
export function makes(index) {
  const seen = new Map();
  for (const e of indexEntries(index)) if (!seen.has(e.make)) seen.set(e.make, e.makeFile);
  return [...seen].map(([make, makeFile]) => ({ make, makeFile })).sort((a, b) => fold(a.make).localeCompare(fold(b.make)));
}

/** A make's models in the index, A–Z. */
export const models = (index, make) => indexEntries(index).filter((e) => e.make === make)
  .sort((a, b) => fold(a.model).localeCompare(fold(b.model), undefined, { numeric: true }));

/** A model's versions for one year, as objects, most registered first; [] when none. */
export function versions(makeData, modelId, year) {
  const rows = makeData?.models?.[modelId]?.years?.[year] ?? [];
  const cols = makeData.columns;
  return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null])))
    .sort((a, b) => b.n - a.n || String(a.v).localeCompare(String(b.v)));
}

/** An index entry's key in its make file: the id without the make file's stem ("tesla-model-3" → "model-3"). */
export const modelKey = (entry) => entry.id.slice(entry.makeFile.replace(/\.json$/, '').length + 1);

/** The years a model has cars in the catalogue, newest first (some models skip years). */
export const yearsIn = (makeData, modelId) => Object.keys(makeData?.models?.[modelId]?.years ?? {})
  .map(Number).sort((a, b) => b - a);

/**
 * Whether a version carries the official figures its powertrain needs (D-128): consumption for a
 * petrol, diesel or self-charging hybrid; Wh/km and range for an electric car; weighted L/100 km,
 * Wh/km and range for a plug-in hybrid. Same rule as carFromVersion's pending flags.
 */
export function hasFigures(v) {
  if (v.pt === 'bev') return v.wh != null && v.range != null;
  if (v.pt === 'phev') return v.wL100 != null && v.wh != null && v.range != null;
  return v.L100 != null;
}

/** The selector's version list (D-128): most registered first, versions without figures last. */
export function pickerVersions(makeData, modelId, year) {
  const all = versions(makeData, modelId, year);
  return [...all.filter(hasFigures), ...all.filter((v) => !hasFigures(v))];
}

/** English words for labels; the UI passes its own (en/nb/es) in V6. */
export const LABEL_WORDS = {
  petrol: 'petrol', diesel: 'diesel', electric: 'electric', hybrid: 'hybrid', phev: 'plug-in hybrid',
  hp: 'hp', kmElectric: 'km electric',
  body: { estate: 'estate', hatchback: 'hatchback', saloon: 'saloon', mpv: 'MPV', coupe: 'coupé',
    convertible: 'convertible', suv: 'SUV', pickup: 'pick-up', van: 'van', other: '' },
};

const hp = (kW) => Math.round(kW * 1.35962);

/**
 * "1.9 diesel 77 kW (105 hp), estate", "hybrid 1.8 petrol 73 kW (99 hp), hatchback",
 * "plug-in hybrid 1.4 petrol 110 kW, 60 km electric, estate", "electric 158 kW, 491 km, saloon".
 */
export function versionLabel(v, w = LABEL_WORDS) {
  const body = v.body ? w.body?.[v.body] : '';
  const litres = v.cc ? (v.cc / 1000).toFixed(1) : '';
  const power = v.kW ? `${v.kW} kW` : '';
  let main;
  if (v.pt === 'bev') {
    main = [w.electric, [power, v.range ? `${v.range} km` : ''].filter(Boolean).join(', ')].filter(Boolean).join(' ');
  } else {
    const engine = [litres, w[v.fuel], power && `${power}${v.pt === 'phev' ? '' : ` (${hp(v.kW)} ${w.hp})`}`].filter(Boolean).join(' ');
    const pre = v.pt === 'hev' ? w.hybrid : v.pt === 'phev' ? w.phev : '';
    main = [pre, engine].filter(Boolean).join(' ');
    if (v.pt === 'phev' && v.range) main += `, ${v.range} ${w.kmElectric}`;
  }
  return [main, body].filter(Boolean).join(', ');
}

/**
 * Labels for a whole version list (D-133): the body word only where two versions would otherwise
 * read the same. RDW's "stationwagen" covers most five-door hatchbacks, so "estate" on every row
 * would mislabel them; a body twin (same engine, two bodies) still shows which is which.
 */
export function versionLabels(list, w = LABEL_WORDS) {
  const bare = list.map((v) => versionLabel(v, { ...w, body: {} }));
  const seen = new Map();
  for (const b of bare) seen.set(b, (seen.get(b) ?? 0) + 1);
  return list.map((v, i) => (seen.get(bare[i]) > 1 ? versionLabel(v, w) : bare[i]));
}

const round1 = (x) => Math.round(x * 10) / 10;
const RDW = 'rdw-open-data';
const basisName = (b) => String(b ?? '').toUpperCase();

/**
 * A picked or looked-up car's ownership figures (D-077, D-137, D-163): its own depreciation estimate
 * (`depreciation`, a node from depreciation.js; empty without one). Insurance (D-166) and km per year
 * start empty: the reference car's are its owner's own, not this car's. The other fixed costs are the
 * reference car's, and nothing shows in the result until the user enters insurance and km per year.
 */
export const pickedOwnership = (ref, depreciation = null) => ({
  ...ref.ownership,
  insurancePerYear: { value: null, source: { kind: 'missing', text: 'Your insurance premium: left empty until you enter it (D-166).' } },
  depreciationPerYear: depreciation ?? { value: null, source: { kind: 'missing', text: 'No depreciation estimate for this car (no year, or the curves did not load): left empty until the user enters it (D-163).' } },
  annualKm: { value: null, source: { kind: 'missing', text: 'Your km per year: left empty until you enter it (D-137).' } },
});

/**
 * A catalogue version → a car in the reference car's shape (like plate.js carFromPlate), so
 * defaultNodes(), compute() and the route take it. `meta` = { make, model, year, id }; `ref` the
 * reference car (tyres, ownership without km per year, the wear placeholder); `gap` = data/catalogue/gap.json.
 * Figures (D-113, D-116, D-118): fuel = official × (1 + gap); BEV/PHEV kWh/100 km from
 * electricKwh100, battery = range × official kWh/100 km (a PHEV's battery-only kWh/100 km backed
 * out of its weighted figure, depletingKwh100); PHEV empty battery from emptyBatteryL100 (UF
 * edition by first-registration date) + gap. A missing figure stays missing (D-115):
 * consumptionPending / electricPending, never invented. Wear and tyres (EV_PLAN V5): the archetype
 * table for its powertrain and kerb mass when `arch` (data/archetypes/*.json) is given and the
 * table is complete; otherwise the reference car's placeholder, tagged (wearPending). Depreciation
 * (D-163) when `dep` = { curves, classes, thisYear } is given.
 */
export function carFromVersion(v, meta, ref, gap, arch = null, dep = null) {
  const g = gap.realWorldGap;
  const pct = Math.round(g.value * 100);
  const nCars = `median of ${v.n} registered cars`;
  const gapNode = (official, what, note) => ({
    value: round1(official * (1 + g.value)), low: round1(official * (1 + g.low)), high: round1(official * (1 + g.high)),
    unit: 'L/100 km',
    source: { kind: g.source.kind, text: `[A-34] ${what} + ${pct} % (D-116). Fix: docs/ASSUMPTIONS.md.`, ref: RDW, note: { ...note, vars: { ...note.vars, pct } } },
  });
  const dn = dnFor(gap, { date: v.ym ? `${v.ym}-15` : `${meta.year}-07-01` });
  let consumption = null;
  if (v.pt === 'phev' && v.wL100 != null && v.range != null) {
    const empty = emptyBatteryL100(v.wL100, v.range, { basis: v.wL100Basis, dn }, gap);
    if (empty != null) {
      consumption = gapNode(empty, `[A-43] Empty-battery ${round1(empty)} L/100 km from the official weighted ${v.wL100} L/100 km `
        + `(${basisName(v.wL100Basis)}, RDW, ${nCars}) and ${v.range} km electric range`, { key: 'consumption.phev', vars: { weighted: v.wL100, range: v.range } });
    }
  } else if (v.pt !== 'bev' && v.L100 != null) {
    consumption = gapNode(v.L100, `Official ${v.L100} L/100 km (${basisName(v.L100Basis)}, RDW, ${nCars})`, { key: 'consumption.official', vars: { official: v.L100 } });
  }
  const consumptionPending = v.pt !== 'bev' && consumption == null;
  if (consumptionPending) {
    consumption = { ...ref.consumption, source: { kind: 'placeholder', note: { key: 'consumption.unknown' }, text: '[A-35] No official consumption in the register for this car: the reference car\'s figure, not this car\'s. Fix: docs/ASSUMPTIONS.md.' } };
  }

  let electric = null;
  if (v.pt === 'bev' || v.pt === 'phev') {
    // Wh/km → kWh/100 km; a PHEV's figure is weighted: back out the battery-only one (A-44).
    const raw = v.wh != null ? v.wh / 10 : null;
    const cd = v.pt === 'phev' ? depletingKwh100(raw, v.range, { basis: v.whBasis ?? 'wltp', dn }, gap) : raw;
    const official = cd != null ? round1(cd) : null;
    const kwh100 = official != null ? electricKwh100(official, { basis: v.whBasis ?? 'wltp' }, gap) : null;
    const bat = batteryKwh(v.range, official);
    electric = {
      kwh100,
      batteryKwh: bat != null ? {
        value: bat, unit: 'kWh',
        source: { kind: 'official', text: `Official ${v.range} km electric range × ${official} kWh/100 km (${basisName(v.rangeBasis)}, from the mains${v.pt === 'phev' ? `, battery only from the weighted ${raw} [A-44]` : ''}; RDW, ${nCars}) (D-115, D-118).`, ref: RDW, note: { key: 'batteryKwh', vars: { range: v.range, official } } },
      } : null,
    };
  }
  const electricPending = electric != null && (electric.kwh100 == null || electric.batteryKwh == null);

  const powertrain = v.pt === 'ice' ? 'ice' : v.pt;
  const fuel = v.pt === 'bev' ? null : v.fuel;
  const worn = archetypeFields({ powertrain, fuel, kg: v.kg }, arch, ref);
  return {
    id: 'version',
    label: `${meta.make} ${meta.model}`,
    year: meta.year,
    country: 'no',
    powertrain,
    fuel,
    consumption: v.pt === 'bev' ? null : consumption,
    electric,
    lengthM: v.cm ? {
      value: v.cm / 100, unit: 'm',
      source: { kind: 'official', text: `Length, ${nCars} (RDW).`, ref: RDW },
    } : null,
    context: {},
    tyres: worn.tyres,
    wear: worn.wear,
    ownership: pickedOwnership(ref, depreciationNode({ powertrain, fuel, kg: v.kg, year: meta.year, eur: v.eur ?? null }, dep)),
    referenceModel: false,
    wearPending: worn.wearPending,
    archetype: worn.archetype,
    consumptionPending,
    electricPending,
    v: meta.id ?? null,
  };
}

const notEntered = (what) => ({ value: null, source: { kind: 'missing', text: `No car chosen yet: ${what} is left empty until the user picks a car or enters it (D-135).` } });

/**
 * No car chosen yet (D-135): the first visit. Every figure that describes a car or its owner is
 * empty (null, kind `missing`) until the user picks a car, looks up a plate or enters their own
 * numbers; nothing is borrowed from the reference car. Fuel for the fuel-price field: petrol
 * (D-136, proposed). No length, so ferries stay "price unknown" (D-033) until a car is chosen or
 * the price is typed.
 */
export function blankCar(ref) {
  return {
    id: 'none',
    blank: true,
    label: null,
    year: null,
    country: ref.country,
    powertrain: 'ice',
    fuel: 'petrol',
    consumption: notEntered('fuel consumption'),
    electric: null,
    lengthM: null,
    context: {},
    tyres: { setPrice: notEntered('the tyre set price'), setLifeKm: notEntered('the km a tyre set lasts') },
    wear: { items: [], interim: { partsPerKm: notEntered('wear parts per km'), labourHoursPer1000Km: notEntered('wear labour hours') } },
    ownership: {
      insurancePerYear: notEntered('insurance'),
      depreciationPerYear: notEntered('depreciation'),
      otherPerYear: notEntered('other yearly costs'),
      annualKm: pickedOwnership(ref).annualKm,
    },
    referenceModel: false,
  };
}
