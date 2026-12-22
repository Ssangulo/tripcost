// Records → data/catalogue/index.json, data/catalogue/makes/<make>.json and the coverage report
// docs/data-reports/catalogue.md (EV_PLAN V3b). Deterministic: same records, same bytes.
import { mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import {
  slug, makeName, cleanName, modelWords, familyOf, familyName, bodyOf, yearOf, versionKey, summarise, splitByRange,
} from './catalogue.mjs';

export const LIMITS = {
  yearFrom: 1995, //  first-admission years before this are left out
  minVersion: 3, //   cars per version (one-offs and odd imports stay out)
  minModel: 20, //    cars per model over all years
  minMake: 50, //     cars per make
};
export const POWERTRAINS = ['ice', 'hev', 'phev', 'bev'];
export const VERSION_COLS = ['v', 'pt', 'fuel', 'kW', 'kWe', 'cc', 'body', 'n', 'L100', 'L100Basis', 'wL100', 'wL100Basis',
  'wh', 'whBasis', 'range', 'rangeBasis', 'kg', 'cm', 'em', 'ym', 'eur'];

/** Version id inside a model-year: "ice-diesel-77kW-1900-estate", "bev-158kW-saloon-491km". */
export const versionId = (key, rangeKm) => {
  const [pt, fuel, kW, cc, body] = key.split('|');
  return [pt, fuel, kW && `${kW}kW`, cc, body, rangeKm != null && `${Math.round(rangeKm)}km`].filter(Boolean).join('-');
};

const SLIM = ['pt', 'fuel', 'kW', 'kWe', 'cc', 'b', 'kg', 'cm', 'L100n', 'L100w', 'wLn', 'wLw', 'Whn', 'Whw', 'whPn', 'whPw',
  'rngn', 'rngw', 'rngPn', 'rngPw', 'em', 'ym', 'eur'];
const slim = (r) => { const o = {}; for (const k of SLIM) if (r[k] != null) o[k] = r[k]; return o; };
const inc = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

/**
 * `records()` returns a fresh (async) iterable of join records each call (read twice).
 * → { index, makes: { <file>: data }, report, stats }.
 */
export async function buildCatalogue(records, aliases, { retrieved, limits = LIMITS, log = () => {} } = {}) {
  const dropped = new Map();
  const unclassed = { hev: 0, phev: 0 };
  let total = 0;
  const keep = (r) => {
    if (!POWERTRAINS.includes(r.pt)) return `fuel: ${r.pt}`;
    const y = yearOf(r);
    if (!y || y < limits.yearFrom) return `first registered before ${limits.yearFrom} or no date`;
    if (bodyOf(r.body, aliases) === null) return `body: ${r.body ?? 'none'}`;
    return null;
  };

  // Pass 1: name prefixes per make, for the two-word rule.
  const prefixes = new Map();
  for await (const r of records()) {
    total++;
    const why = keep(r);
    if (why) { inc(dropped, why); continue; }
    if (r.unc) unclassed[r.pt]++;
    const make = makeName(r.mk, aliases);
    const w = modelWords(cleanName(r.mk, make, r.hb, aliases));
    if (w[0]) inc(prefixes, `${make}|${w[0]}`);
    if (w[1]) inc(prefixes, `${make}|${w[0]} ${w[1]}`);
  }
  log(`build pass 1: ${total} records`);

  // Pass 2: group by make → family → year → version.
  const groups = new Map(); // make|FAM|year|key → [slim records]
  for await (const r of records()) {
    if (keep(r)) continue;
    const make = makeName(r.mk, aliases);
    const fam = familyOf(make, cleanName(r.mk, make, r.hb, aliases), aliases, (p) => prefixes.get(`${make}|${p}`) ?? 0);
    if (!fam) { inc(dropped, 'no model name (type codes)'); continue; }
    const s = slim(r);
    s.b = bodyOf(r.body, aliases);
    const k = `${make}\t${fam}\t${yearOf(r)}\t${versionKey(s)}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(s);
  }
  log(`build pass 2: ${groups.size} groups`);

  // Totals per make and model (before the version minimum), then the minimums.
  const makeCars = new Map();
  const modelCars = new Map();
  for (const [k, g] of groups) {
    const [make, fam] = k.split('\t');
    inc(makeCars, make, g.length);
    inc(modelCars, `${make}\t${fam}`, g.length);
  }
  const makesOut = {};
  const rows = [];
  const cover = []; // per kept version: { pt, year, n, has: {…} }
  const parts = [];
  for (const [k, g] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (k.split('\t')[3].startsWith('bev|')) for (const c of splitByRange(g)) parts.push([k, c]);
    else parts.push([k, g]);
  }
  for (const [k, g] of parts) {
    const [make, fam, year, key] = k.split('\t');
    if ((makeCars.get(make) ?? 0) < limits.minMake) { inc(dropped, `make under ${limits.minMake} cars`, g.length); continue; }
    if ((modelCars.get(`${make}\t${fam}`) ?? 0) < limits.minModel) { inc(dropped, `model under ${limits.minModel} cars`, g.length); continue; }
    if (g.length < limits.minVersion) { inc(dropped, `version under ${limits.minVersion} cars`, g.length); continue; }
    const v = summarise(g);
    const file = `${slug(make)}.json`;
    const modelId = slug(familyName(make, fam, aliases));
    const m = (makesOut[file] ??= { make, models: {} });
    const model = (m.models[modelId] ??= { name: familyName(make, fam, aliases), years: {}, pts: new Set(), fuels: new Set(), n: 0 });
    model.pts.add(v.pt);
    model.fuels.add(v.pt === 'bev' ? 'electric' : v.fuel);
    if (v.pt === 'phev') model.fuels.add('electric');
    model.n += v.n;
    const list = (model.years[year] ??= []);
    let vid = versionId(key, v.pt === 'bev' ? v.range?.value : null);
    for (let i = 2; list.some((r) => r[0] === vid); i++) vid = `${versionId(key, v.pt === 'bev' ? v.range?.value : null)}-${i}`;
    list.push([vid, v.pt, v.fuel, v.kW, v.kWe, v.cc, v.body, v.n,
      v.L100?.value ?? null, v.L100?.basis ?? null, v.wL100?.value ?? null, v.wL100?.basis ?? null,
      v.wh?.value ?? null, v.wh?.basis ?? null, v.range?.value ?? null, v.range?.basis ?? null, v.kg, v.cm, v.em, v.ym, v.eur]);
    cover.push({ make, model: model.name, year: +year, v });
  }

  const source = { ref: 'rdw-open-data', retrieved, datasets: ['m9d7-ebf2', '8ys7-d773'] };
  for (const [file, m] of Object.entries(makesOut)) {
    const ids = Object.keys(m.models).sort();
    for (const id of ids) {
      const md = m.models[id];
      const years = Object.keys(md.years).map(Number);
      rows.push([`${slug(m.make)}-${id}`, m.make, md.name, [...md.fuels].sort(), Math.min(...years), Math.max(...years), file,
        POWERTRAINS.filter((p) => md.pts.has(p))]);
    }
    makesOut[file] = {
      make: m.make,
      source,
      columns: VERSION_COLS,
      models: Object.fromEntries(ids.map((id) => [id, { name: m.models[id].name, years: m.models[id].years }])),
    };
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const index = {
    _comment: 'Built by scripts/build-catalogue.mjs from RDW open data (public domain); see docs/data-reports/catalogue.md. Do not edit by hand.',
    source,
    limits,
    columns: ['id', 'make', 'model', 'fuels', 'yearFrom', 'yearTo', 'makeFile', 'powertrains'],
    rows,
  };
  const stats = { total, dropped: Object.fromEntries([...dropped].sort((a, b) => b[1] - a[1])), unclassed, makeCars, modelCars };
  stats.summary = { records: total, makes: Object.keys(makesOut).length, models: rows.length, versions: cover.length,
    cars: cover.reduce((s, c) => s + c.v.n, 0) };
  return { index, makes: makesOut, report: report({ stats, cover, retrieved, limits }), stats };
}

// ---------------------------------------------------------------------------------------------
// Coverage report

const BANDS = [[1995, 2004], [2005, 2014], [2015, 2019], [2020, 2030]];
const pctOf = (a, b) => (b ? `${(100 * a / b).toFixed(1)} %` : '–');
const has = (v) => ({
  ice: v.L100 != null, hev: v.L100 != null,
  phev: v.wL100 != null && v.range != null && v.wh != null,
  bev: v.wh != null && v.range != null,
})[v.pt];

function report({ stats, cover, retrieved, limits }) {
  const L = [];
  const s = stats.summary;
  L.push('# Car catalogue: coverage report', '');
  L.push(`Built by \`scripts/build-catalogue.mjs build\` from RDW open data retrieved ${retrieved} (public domain;`
    + ' `m9d7-ebf2` passenger cars joined with `8ys7-d773` fuel rows). Generated: do not edit.', '');
  L.push(`- Records (passenger cars in the register): ${s.records.toLocaleString('en')}`);
  L.push(`- Kept: ${s.cars.toLocaleString('en')} cars in ${s.versions.toLocaleString('en')} versions of ${s.models.toLocaleString('en')} models from ${s.makes} makes`);
  L.push(`- Limits: first registered ${limits.yearFrom} or later; ≥ ${limits.minVersion} cars per version, ≥ ${limits.minModel} per model, ≥ ${limits.minMake} per make`);
  L.push(`- Hybrids without RDW's hybrid class (older cars), classed by their figures: ${stats.unclassed.hev.toLocaleString('en')} self-charging, ${stats.unclassed.phev.toLocaleString('en')} plug-in`, '');
  L.push('## Left out', '', '| Reason | Cars |', '|---|---:|');
  for (const [k, n] of Object.entries(stats.dropped)) L.push(`| ${k} | ${n.toLocaleString('en')} |`);
  L.push('');
  L.push('## Versions with the figures the model needs', '');
  L.push('Needed: petrol/diesel and hybrid = combined L/100 km; plug-in hybrid = weighted L/100 km, electric range and Wh/km;'
    + ' electric = Wh/km and range. Share of cars (share of versions) per first-registration band.', '');
  L.push(`| Powertrain | ${BANDS.map(([a, b]) => `${a}–${Math.min(b, 2026)}`).join(' | ')} | All |`);
  L.push(`|---|${BANDS.map(() => '---:').join('|')}|---:|`);
  for (const pt of POWERTRAINS) {
    const cells = [...BANDS, [0, 9999]].map(([a, b]) => {
      const vs = cover.filter((c) => c.v.pt === pt && c.year >= a && c.year <= b);
      const cars = vs.reduce((t, c) => t + c.v.n, 0);
      const ok = vs.filter((c) => has(c.v));
      return cars ? `${pctOf(ok.reduce((t, c) => t + c.v.n, 0), cars)} (${pctOf(ok.length, vs.length)}) of ${cars.toLocaleString('en')}` : '–';
    });
    L.push(`| ${pt} | ${cells.join(' | ')} |`);
  }
  L.push('');
  L.push('## Test basis of the figures (cars in versions with a figure)', '', '| Figure | NEDC | WLTP |', '|---|---:|---:|');
  for (const [f, label] of [['L100', 'L/100 km (petrol, diesel, hybrid)'], ['wL100', 'weighted L/100 km (plug-in)'], ['wh', 'Wh/km (electric, plug-in)'], ['range', 'electric range']]) {
    const by = (b) => cover.filter((c) => c.v[f]?.basis === b).reduce((t, c) => t + c.v.n, 0).toLocaleString('en');
    L.push(`| ${label} | ${by('nedc')} | ${by('wltp')} |`);
  }
  L.push('');
  L.push('## Largest makes and their largest models', '');
  const byMake = new Map();
  for (const c of cover) {
    const m = byMake.get(c.make) ?? { n: 0, models: new Map() };
    m.n += c.v.n;
    inc(m.models, c.model, c.v.n);
    byMake.set(c.make, m);
  }
  L.push('| Make | Cars | Models | Largest models (cars) |', '|---|---:|---:|---|');
  for (const [make, m] of [...byMake].sort((a, b) => b[1].n - a[1].n).slice(0, 15)) {
    const top = [...m.models].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n.toLocaleString('en')})`).join(', ');
    L.push(`| ${make} | ${m.n.toLocaleString('en')} | ${m.models.size} | ${top} |`);
  }
  L.push('');
  L.push('## Spot checks (the most registered version of each)', '');
  L.push('| Car | Version | Cars | Figure (basis) | Range | Mass, length |', '|---|---|---:|---|---:|---|');
  for (const [make, model, year, pt, fuel, kW] of SPOT) {
    const vs = cover.filter((c) => c.make === make && c.model === model && c.year === year && (!pt || c.v.pt === pt)
      && (!fuel || c.v.fuel === fuel) && (!kW || c.v.kW === kW))
      .sort((a, b) => b.v.n - a.v.n);
    const c = vs[0];
    const name = `${make} ${model} ${year}${fuel ? ` ${fuel}` : ''}${kW ? ` ${kW} kW` : ''}`;
    if (!c) { L.push(`| ${name} | not found | | | | |`); continue; }
    const v = c.v;
    const fig = v.pt === 'bev' ? v.wh && `${v.wh.value} Wh/km (${v.wh.basis})`
      : v.pt === 'phev' ? [v.wL100 && `${v.wL100.value} L weighted (${v.wL100.basis})`, v.wh && `${v.wh.value} Wh/km`].filter(Boolean).join(', ')
        : v.L100 && `${v.L100.value} L/100 km (${v.L100.basis})`;
    L.push(`| ${name} | ${v.pt} ${v.fuel ?? ''} ${v.kW ?? '?'} kW ${v.cc ?? ''} ${v.body ?? ''} | ${v.n} | ${fig || 'none'} | ${v.range ? `${v.range.value} km` : ''} | ${v.kg ?? '?'} kg, ${v.cm ?? '?'} cm |`);
  }
  L.push('');
  return `${L.join('\n')}\n`;
}

// Cars checked by hand in EV_PLAN V3 "Result" (make, model, year, powertrain, fuel, kW).
const SPOT = [
  ['Volkswagen', 'Passat', 2006, 'ice', 'diesel', 77], ['Volkswagen', 'Golf', 2015, 'ice'], ['Toyota', 'Prius', 2010, 'hev'],
  ['Toyota', 'Yaris', 2020, 'hev'], ['Mitsubishi', 'Outlander', 2015, 'phev'], ['Volkswagen', 'Golf', 2021, 'phev'],
  ['Tesla', 'Model 3', 2023, 'bev'], ['Tesla', 'Model 3', 2024, 'bev'], ['Volkswagen', 'ID.3', 2021, 'bev'], ['Nissan', 'Leaf', 2014, 'bev'],
];

/** Writes the catalogue under `root` (a file URL to the repo); old make files are removed first. */
export function writeCatalogue(cat, root) {
  const dir = new URL('data/catalogue/makes/', root);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [file, data] of Object.entries(cat.makes).sort()) writeFileSync(new URL(file, dir), `${JSON.stringify(data)}\n`);
  writeFileSync(new URL('data/catalogue/index.json', root), `${JSON.stringify(cat.index)}\n`);
  mkdirSync(new URL('docs/data-reports/', root), { recursive: true });
  writeFileSync(new URL('docs/data-reports/catalogue.md', root), cat.report);
  return readdirSync(dir).length;
}
