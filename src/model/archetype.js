// Archetype wear and tyre tables (EV_PLAN V5, D-071, D-122, D-123, D-124). Pure: no DOM, no fetch.
//
// A car without its own component table (a picked catalogue version or a looked-up plate) gets the
// table of its archetype: its group (petrol, diesel, hev, phev, bev) × its kerb-mass band (S, M, L,
// XL, shared by every powertrain, D-122). The table is the band's chassis items
// (data/archetypes/chassis.json) plus the group's engine items for that band
// (data/archetypes/powertrain.json); brake intervals of hybrids and electric cars are stretched by
// the regeneration factor in data/archetypes/classes.json (D-124): `regen[group]` for pads and drum
// shoes, `regenDiscs[group]` (when given) for the items in `discItems`. Tyres come from the band
// (D-123); a group's own `tyreLifeKm` replaces the band's life (electric cars, D-125).
// `tables` = { classes, chassis, powertrain } as loaded from those three files.

import { summariseItems, weakestKind, BOUNDED_KINDS } from './wear.js';

export const GROUPS = ['petrol', 'diesel', 'hev', 'phev', 'bev'];

/** The archetype group of a car: hybrids and electric cars by powertrain, the rest by fuel. */
export function groupOf(powertrain, fuel) {
  if (powertrain === 'bev' || powertrain === 'phev' || powertrain === 'hev') return powertrain;
  return fuel === 'diesel' ? 'diesel' : 'petrol';
}

/** The band whose [minKg, maxKg) holds this kerb mass; null for no usable mass. */
export function bandOf(kg, classes) {
  if (!(typeof kg === 'number' && Number.isFinite(kg) && kg > 0)) return null;
  const b = classes.bands.find((x) => kg >= (x.minKg ?? 0) && (x.maxKg == null || kg < x.maxKg));
  return b?.id ?? null;
}

const clone = (x) => JSON.parse(JSON.stringify(x));
const lo = (n) => n.low ?? n.value;
const hi = (n) => n.high ?? n.value;

/** A group's engine items for a band, following `sameAs` links (at most a few hops). */
export function engineBand(powertrain, group, band) {
  const g = powertrain.groups?.[group];
  let b = band;
  for (let i = 0; i < 4 && g?.bands?.[b]?.sameAs; i += 1) b = g.bands[b].sameAs;
  const entry = g?.bands?.[b];
  return entry && !entry.sameAs ? { band: b, ...entry } : null;
}

/** intervalKm × the regeneration factor: value with value, low with low, high with high; weakest kind. */
function stretch(iv, f, group) {
  if (f.value === 1 && f.low === undefined && f.high === undefined) return iv;
  const kind = weakestKind([iv.source.kind, f.source.kind]);
  const out = {
    value: Math.round(iv.value * f.value),
    unit: iv.unit,
    source: {
      kind,
      text: `${iv.source.text} × ${f.value} for a ${group} car's regenerative braking [A-50].`,
    },
  };
  const l = Math.round(lo(iv) * lo(f));
  const h = Math.round(hi(iv) * hi(f));
  if (BOUNDED_KINDS.includes(kind) || l !== out.value || h !== out.value) { out.low = l; out.high = h; }
  return out;
}

/**
 * The archetype of a car: { id, group, band, massKg, massKnown, items, notCounted, tyres, status }.
 * No usable mass → the group's fallback band (its median band, A-47). `status` is the component
 * table's status (summariseItems): only 'complete' may reach the result (D-080).
 */
export function archetypeFor({ powertrain, fuel, kg }, tables) {
  const { classes, chassis, powertrain: pt } = tables;
  const group = groupOf(powertrain, fuel);
  const measured = bandOf(kg, classes);
  const band = measured ?? classes.fallbackBand[group];
  const ch = chassis.bands[band];
  const eng = engineBand(pt, group, band);
  const items = [...clone(ch?.items ?? []), ...clone(eng?.items ?? [])];
  const pads = classes.regen?.[group];
  if (pads) {
    for (const it of items) {
      if (!classes.brakeItems.includes(it.id) || !(it.intervalKm?.value > 0)) continue;
      const f = (classes.discItems?.includes(it.id) && classes.regenDiscs?.[group]) || pads;
      if (f.value == null) it.intervalKm = { value: null, source: { kind: 'missing', text: 'Regeneration factor not researched yet [A-50].' } };
      else it.intervalKm = stretch(it.intervalKm, f, group);
    }
  }
  const ids = items.map((it) => it.id);
  if (new Set(ids).size !== ids.length) throw new Error(`archetype ${group}-${band}: an item id appears twice`);
  return {
    id: `${group}-${band}`,
    group,
    band,
    massKg: measured ? kg : null,
    massKnown: measured != null,
    chassisCar: ch?.car ?? null,
    engineCar: eng?.car ?? null,
    items,
    notCounted: [...(chassis.notCounted ?? []), ...(pt.groups?.[group]?.notCounted ?? [])],
    tyres: ch?.tyres ? { ...ch.tyres, setLifeKm: pt.groups?.[group]?.tyreLifeKm ?? ch.tyres.setLifeKm } : null,
    status: summariseItems(items).status,
  };
}

const known = (n) => n?.value != null && n.source?.kind !== 'missing';

/** The reference car's wear placeholder, tagged as not this car's figure (A-35). */
export function placeholderWear(ref) {
  const tag = (n) => ({
    ...n,
    source: { ...n.source, kind: 'placeholder', text: '[A-35] The reference car\'s wear placeholder, not this car\'s figure: no complete archetype table for this car yet. Fix: docs/ASSUMPTIONS.md.' },
  });
  return { interim: { partsPerKm: tag(ref.wear.interim.partsPerKm), labourHoursPer1000Km: tag(ref.wear.interim.labourHoursPer1000Km) }, items: [] };
}

/**
 * The wear and tyre fields of a car without its own table, for carFromVersion / carFromPlate:
 * { wear, tyres, wearPending, archetype }. No tables, or an incomplete table: the tagged
 * placeholder (D-080) and the reference tyres. Band tyres are used whenever both their figures exist.
 */
export function archetypeFields(car, tables, ref) {
  if (!tables) return { wear: placeholderWear(ref), tyres: ref.tyres, wearPending: true, archetype: null };
  const a = archetypeFor(car, tables);
  const tyres = known(a.tyres?.setPrice) && known(a.tyres?.setLifeKm)
    ? { setPrice: a.tyres.setPrice, setLifeKm: a.tyres.setLifeKm } : ref.tyres;
  const archetype = {
    id: a.id, group: a.group, band: a.band, massKg: a.massKg, massKnown: a.massKnown, status: a.status,
    tyresFromBand: tyres !== ref.tyres,
  };
  if (a.status !== 'complete') return { wear: placeholderWear(ref), tyres, wearPending: true, archetype };
  return {
    wear: { interim: placeholderWear(ref).interim, items: a.items, notCounted: a.notCounted },
    tyres,
    wearPending: false,
    archetype,
  };
}
