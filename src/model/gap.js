// Official figures → the figures the model uses (EV_PLAN V2; D-113, D-116, D-118). Pure; the
// numbers live in data/catalogue/gap.json. Used by the plate lookup (V4) and the catalogue (V3).

const round1 = (x) => Math.round(x * 10) / 10;
const ok = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;

/**
 * WLTP utility factor: the share of driving the regulation assumes is done on the battery, for an
 * electric range of `km` (UN R154 Annex B8 Appendix 5): UF = 1 − exp(−Σ cᵢ (d/dₙ)ⁱ).
 * d/dₙ is capped at 1, where the curve is fitted; 0 without a range.
 */
export function utilityFactor(km, dn, coefficients) {
  if (!ok(km) || !ok(dn)) return 0;
  const x = Math.min(km / dn, 1);
  const sum = coefficients.reduce((s, c, i) => s + c * x ** (i + 1), 0);
  return 1 - Math.exp(-sum);
}

/**
 * dₙ (km) for a car's UF edition: by its emission stage ('Euro 6e-bis-FCM', 'Euro 6e-bis', other
 * Euro 6), else by first registration date (the date every new car had to meet the stage).
 */
export function dnFor(gap, { stage, date } = {}) {
  const ed = gap.phev.utilityFactor.editions.value;
  const by = (id) => ed.find((e) => e.id === id).dn;
  const s = String(stage ?? '').toLowerCase().replace(/[\s_-]/g, '');
  if (s.includes('6ebisfcm')) return by('euro6e-bis-fcm');
  if (s.includes('6ebis')) return by('euro6e-bis');
  if (s.includes('6')) return by('euro6d');
  const d = String(date ?? '');
  if (!d) return by('euro6d');
  const all = (id) => ed.find((e) => e.id === id).allNew;
  if (d >= all('euro6e-bis-fcm')) return by('euro6e-bis-fcm');
  if (d >= all('euro6e-bis')) return by('euro6e-bis');
  return by('euro6d');
}

/**
 * A plug-in hybrid's official empty-battery (charge-sustaining) L/100 km from its weighted figure
 * (A-43), before the real-world gap. WLTP: weighted ÷ (1 − UF(range)); NEDC (R101):
 * weighted × (range + 25) ÷ 25. Fuel used while the battery is charged is taken as 0.
 * null when a figure is missing.
 */
export function emptyBatteryL100(weightedL100, rangeKm, { basis = 'wltp', dn = 800 } = {}, gap) {
  if (!ok(weightedL100) || !ok(rangeKm)) return null;
  if (basis === 'nedc') {
    const dav = gap.phev.utilityFactor.nedcDav.value;
    return weightedL100 * (rangeKm + dav) / dav;
  }
  const uf = utilityFactor(rangeKm, dn, gap.phev.utilityFactor.coefficients.value);
  return uf < 1 ? weightedL100 / (1 - uf) : null;
}

/**
 * Real-world kWh/100 km for each season from the official figure (from the mains), as car nodes
 * (A-42): official × season factor (× nedcExtra for an NEDC figure); kind estimate, with bounds.
 */
export function electricKwh100(officialKwh100, { basis = 'wltp' } = {}, gap) {
  if (!ok(officialKwh100)) return null;
  const e = gap.electric;
  const x = basis === 'nedc' ? e.nedcExtra : { value: 1, low: 1, high: 1 };
  const node = (season) => {
    const f = e[season];
    return {
      value: round1(officialKwh100 * f.value * x.value),
      low: round1(officialKwh100 * f.low * x.low),
      high: round1(officialKwh100 * f.high * x.high),
      unit: 'kWh/100 km',
      source: {
        kind: 'estimate',
        text: `[A-42] Official ${officialKwh100} kWh/100 km (${basis.toUpperCase()}, from the mains) × ${f.value} for ${season}`
          + `${basis === 'nedc' ? ` × ${x.value} for an NEDC figure` : ''} (D-118). Fix: docs/ASSUMPTIONS.md.`,
        note: { key: `kwh100.${season}${basis === 'nedc' ? '.nedc' : ''}`, vars: { official: officialKwh100, factor: f.value, nedc: x.value } },
      },
    };
  };
  return { summer: node('summer'), winter: node('winter') };
}

/** Energy from the mains for one full usable charge (D-115, D-118): range × kWh/100 km ÷ 100. */
export function batteryKwh(rangeKm, officialKwh100) {
  return ok(rangeKm) && ok(officialKwh100) ? round1(rangeKm * officialKwh100 / 100) : null;
}

/**
 * A plug-in hybrid's official charge-depleting kWh/100 km (battery only, from the mains) from its
 * weighted figure (A-44), before the season factors. WLTP (R154): the weighted figure is
 * Σ UFᵢ × EC_CD,ᵢ ≈ UF(range) × EC_CD, so EC_CD = weighted ÷ UF; NEDC (R101): weighted =
 * EC_CD × De ÷ (De + 25), so EC_CD = weighted × (range + 25) ÷ range. null when a figure is missing.
 */
export function depletingKwh100(weightedKwh100, rangeKm, { basis = 'wltp', dn = 800 } = {}, gap) {
  if (!ok(weightedKwh100) || !ok(rangeKm)) return null;
  if (basis === 'nedc') {
    const dav = gap.phev.utilityFactor.nedcDav.value;
    return weightedKwh100 * (rangeKm + dav) / rangeKm;
  }
  const uf = utilityFactor(rangeKm, dn, gap.phev.utilityFactor.coefficients.value);
  return uf > 0 ? weightedKwh100 / uf : null;
}
