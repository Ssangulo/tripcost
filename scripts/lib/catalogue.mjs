// Plate-free car records → catalogue versions (EV_PLAN V3b). Pure; tested in
// tests/catalogue-build.test.js. Names: make and model family from data/catalogue/aliases.json.

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const mode = (xs) => {
  const c = new Map();
  for (const x of xs) if (x != null) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0] ?? null;
};

/** Lower-case id: "Mercedes-Benz" → "mercedes-benz", "Model 3" → "model-3". */
export const slug = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Display case: "VOLKSWAGEN" → "Volkswagen", "LAND CRUISER" → "Land Cruiser". Words with a digit
 * ("C4", "ID.3", "3008") and words in `upper` (acronyms such as BMW, CR-V) stay upper case.
 */
export const tidy = (s, upper = []) => String(s ?? '').trim().split(/\s+/).map((w) => (/\d/.test(w) || upper.includes(w) ? w
  : w.toLowerCase().replace(/(^|[-.])(\p{L})/gu, (_, x, y) => x + y.toUpperCase()))).join(' ');

/** The make's display name: aliases.makes[RDW name] (may merge, e.g. "BMW I" → "BMW"), else tidied. */
export const makeName = (mk, aliases) => {
  const k = String(mk ?? '').toUpperCase().trim();
  return aliases.makes?.[k] ?? tidy(k, aliases.upper);
};

// Tokens that name an engine, a trim or a gearbox rather than the model.
const ENGINE = /^(\d[.,]\d{1,2}[A-Z]*|\d{2,3}(KW|PK|HP|CV|PS)|KW|PK|[A-Z-]*(TSI|TDI|TFSI|FSI|CDI|CRDI|HDI|DCI|VTEC|GTD|TDCI|JTD|JTDM|MPI|GDI|D4D|D-4D|VVT-I|BLUEHDI|PURETECH|ECOBOOST|SKYACTIV|AUT|AUT\.|AUTOMAAT|AUTOMATIC|DSG|CVT|4MOTION|QUATTRO|XDRIVE|SDRIVE|AWD|4WD|4X4)|E-?TENSE|HYBRID|PHEV|PLUG-IN|ELECTRIC|ELEKTRISCH|EV)$/;

/**
 * The commercial name in upper case, the make's RDW and display names (and
 * aliases.makePrefixes[make]) taken off the front, cut at ";", "/" or "(". `make` = display name.
 */
export function cleanName(rdwMake, make, hb, aliases) {
  let s = String(hb ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
  const pre = [...new Set([String(rdwMake).toUpperCase(), make.toUpperCase(), ...(aliases.makePrefixes?.[make] ?? [])])]
    .sort((x, y) => y.length - x.length);
  for (const m of pre) if (s.startsWith(`${m} `)) { s = s.slice(m.length + 1); break; }
  return s.split(/[;/(]/)[0].trim();
}

/** The model words of a clean name: up to the first engine/trim token, at most two. */
export const modelWords = (clean) => {
  const out = [];
  for (const w of clean.split(' ')) {
    if (!w || ENGINE.test(w)) break;
    out.push(w);
    if (out.length === 2) break;
  }
  return out;
};

/**
 * Model family (upper case) of a clean name, or null (type codes such as "113021", "3*NFU*").
 * 1. aliases.models[make]: [[regex, family], …], first match wins; "$1" takes a group.
 * 2. else the first word, or the first two words when the two-word name is a model in its own
 *    right: `counts(prefix)` (cars of this make whose clean name starts with it) ≥ minTwo and
 *    ≥ shareTwo of the first word's, and the second word is no trim word.
 */
export function familyOf(make, clean, aliases, counts, { minTwo = 300, shareTwo = 0.05 } = {}) {
  for (const [re, fam] of aliases.models?.[make] ?? []) {
    const m = clean.match(new RegExp(re));
    if (m) return fam.replace(/\$(\d)/g, (_, i) => m[i] ?? '');
  }
  const w = modelWords(clean);
  if (!w.length || /\*/.test(w[0]) || /^\d{5,}$/.test(w[0])) return null;
  if (w.length === 2 && !(aliases.trimWords ?? []).includes(w[1])) {
    const two = counts(`${w[0]} ${w[1]}`);
    if (two >= minTwo && two >= shareTwo * counts(w[0])) return `${w[0]} ${w[1]}`;
  }
  return w[0];
}

/** Display name of a family: aliases.display[make][FAMILY], else tidied. */
export const familyName = (make, fam, aliases) => aliases.display?.[make]?.[fam] ?? tidy(fam, aliases.upper);

/** RDW body (`inrichting`) → our body key; null = not a car we list (campers, hearses …). */
export const bodyOf = (b, aliases) => {
  const k = String(b ?? '').toLowerCase().trim();
  return Object.hasOwn(aliases.bodies, k) ? aliases.bodies[k] : null;
};

/** First-admission year from 'YYYY-MM'. */
export const yearOf = (rec) => (rec.ym ? +rec.ym.slice(0, 4) : null);

/** The version key: powertrain, fuel, kW, engine size to 100 cc, body (D-119). Electric cars are
 * split further by range (splitByRange); a range is never part of the key, so a car whose record
 * lacks one is not set apart from its twins. */
export function versionKey(rec) {
  const kW = rec.pt === 'bev' ? rec.kWe : rec.kW;
  const cc = rec.pt === 'bev' ? null : (rec.cc ? Math.round(rec.cc / 100) * 100 : null);
  return [rec.pt, rec.fuel ?? '', kW != null ? Math.round(kW) : '', cc ?? '', rec.b ?? ''].join('|');
}

/** A record's electric range (km): BEV all-electric; PHEV external-charge, else the other fields. */
export const rangeOf = (r) => (r.pt === 'bev' ? (r.rngw ?? r.rngn) : r.pt === 'phev' ? (r.rngPw ?? r.rngPn ?? r.rngw ?? r.rngn) : null) ?? null;

/**
 * An electric car's version split by battery: ranges sorted, a new cluster where the next range is
 * more than `gapKm` above the last (10 km: a facelift such as the 2023 Model 3, 491 → 513 km, is
 * its own version); cars without a range join the largest cluster. → [[cars], …].
 */
export function splitByRange(recs, gapKm = 10) {
  const withR = recs.filter((r) => rangeOf(r) != null).sort((x, y) => rangeOf(x) - rangeOf(y));
  if (!withR.length) return [recs];
  const clusters = [[withR[0]]];
  for (const r of withR.slice(1)) {
    const c = clusters[clusters.length - 1];
    if (rangeOf(r) - rangeOf(c[c.length - 1]) > gapKm) clusters.push([r]); else c.push(r);
  }
  const big = clusters.reduce((m, c) => (c.length > m.length ? c : m));
  big.push(...recs.filter((r) => rangeOf(r) == null));
  return clusters;
}

/**
 * The figure with its test basis: WLTP when at least half the cars with a figure have a WLTP one,
 * else NEDC; median over those cars. → { value, basis, n } or null.
 */
export function figure(recs, nedcKey, wltpKey, d = 1) {
  const w = recs.map((r) => r[wltpKey]).filter((x) => x != null);
  const n = recs.map((r) => r[nedcKey]).filter((x) => x != null);
  if (!w.length && !n.length) return null;
  const any = recs.filter((r) => r[wltpKey] != null || r[nedcKey] != null).length;
  const useW = w.length * 2 >= any;
  const xs = useW ? w : n;
  return { value: round(median(xs), d), basis: useW ? 'wltp' : 'nedc', n: xs.length };
}

/**
 * Dutch list price as new (EUR, median to the nearest 50), only when at least half of the cars carry
 * one: before 2010 the register has it for a minority, mostly dear cars, which would mislead (A-57).
 */
export function listPrice(recs) {
  const xs = recs.map((r) => r.eur).filter((x) => x != null);
  return xs.length && xs.length * 2 >= recs.length ? Math.round(median(xs) / 50) * 50 : null;
}

/** One version's figures from its cars. */
export function summarise(recs) {
  const r0 = recs[0];
  const pt = r0.pt;
  const out = {
    pt,
    fuel: r0.fuel ?? null,
    kW: round(median(recs.map((r) => (pt === 'bev' ? r.kWe : r.kW)).filter((x) => x != null)), 0),
    kWe: pt === 'bev' ? null : round(median(recs.map((r) => r.kWe).filter((x) => x != null)), 0),
    cc: pt === 'bev' ? null : round(median(recs.map((r) => r.cc).filter((x) => x != null)), 0),
    body: mode(recs.map((r) => r.b)),
    n: recs.length,
    L100: pt === 'bev' ? null : figure(recs, 'L100n', 'L100w'),
    wL100: pt === 'phev' ? figure(recs, 'wLn', 'wLw') : null,
    wh: pt === 'bev' ? figure(recs, 'Whn', 'Whw', 0) : pt === 'phev' ? figure(recs, 'whPn', 'whPw', 0) : null,
    // A PHEV's range: the external-charge (equivalent all-electric) range, else the register's other
    // range fields, which some makers fill instead (BMW X1 25e, Golf GTE 2015).
    range: pt === 'bev' ? figure(recs, 'rngn', 'rngw', 0)
      : pt === 'phev' ? figure(recs, 'rngPn', 'rngPw', 0) ?? figure(recs, 'rngn', 'rngw', 0) : null,
    kg: round(median(recs.map((r) => r.kg).filter((x) => x != null)), 0),
    cm: round(median(recs.map((r) => r.cm).filter((x) => x != null)), 0),
    em: mode(recs.map((r) => r.em)),
    ym: mode(recs.map((r) => r.ym)),
    eur: listPrice(recs),
  };
  return out;
}
