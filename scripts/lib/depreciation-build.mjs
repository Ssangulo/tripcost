// Used-car guide rows + new-car prices + the catalogue's Dutch list prices → the depreciation curves
// (D-164). Pure: scripts/build-depreciation.mjs does the reading and writing.
//
// Ages: a guide of November Y lists model year Y at one year's mileage (about 15,000 km), Y − 1 at two,
// and so on. Age a = Y − model year. "Step a" is the year that ends at age a: step 0 runs from the new
// price to the value at age 0, step a from age a − 1 in one guide to age a in the next.

import { fold } from '../../src/model/car.js';

export const GROUPS = ['petrol', 'diesel', 'hev', 'phev', 'bev'];
export const PRICE_AGES = 15; //  the Dutch list price is usable from 2010, 15 years before the newest guide
export const MAX_AGE = 20; //     oldest model year in a guide
const MIN_ROWS = 12; //           rows behind one median
const MIN_TYPICAL = 25; //        rows behind a typical value: with fewer, a few dear cars decide it
const MIN_PAIRS = 5; //           guide pairs behind one step: fewer would only show the latest years

export const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const f = Math.floor(i);
  return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (i - f);
};
export const median = (xs) => quantile(xs, 0.5);

/** Weighted median of [value, weight] pairs. */
export function wmedian(pairs) {
  const s = [...pairs].sort((a, b) => a[0] - b[0]);
  const half = s.reduce((t, p) => t + p[1], 0) / 2;
  let c = 0;
  for (const [v, w] of s) { c += w; if (c >= half) return v; }
  return s[s.length - 1][0];
}

/** Weighted pool-adjacent-violators: the closest series that never rises. Null entries stay null. */
export function falling(xs, ws) {
  const blocks = [];
  xs.forEach((x, i) => {
    if (x == null) return;
    blocks.push({ x, w: ws[i], idx: [i] });
    while (blocks.length > 1 && blocks[blocks.length - 2].x < blocks[blocks.length - 1].x) {
      const b = blocks.pop();
      const a = blocks[blocks.length - 1];
      a.x = (a.x * a.w + b.x * b.w) / (a.w + b.w);
      a.w += b.w;
      a.idx.push(...b.idx);
    }
  });
  const out = xs.map(() => null);
  for (const b of blocks) for (const i of b.idx) out[i] = b.x;
  return out;
}

const MAKE = { vw: 'Volkswagen', mercedes: 'Mercedes-Benz', 'mercedes benz': 'Mercedes-Benz', range: 'Land Rover', rover: 'Land Rover', landrover: 'Land Rover', mini: 'MINI', lynk: 'Lynk & Co', ds3: 'DS', ds4: 'DS', ds5: 'DS', ds7: 'DS', smart: 'Smart' };
const compact = (s) => fold(s).replace(/ /g, '').replace(/klasse/g, 'class').replace(/serie(?!s)/g, 'series');

/** Commercial vehicles are out of scope (the calculator prices passenger cars). */
const isVan = (r) => /\bvare\b|\(V\)|cargo|pickup|pick-up/i.test(`${r.title} ${r.name}`);

/** Group from the row's own words and figures, when no catalogue version matches. */
export function guessGroup(r) {
  if (r.cc === 0) return 'bev';
  const co2 = (r.co2.match(/\d+/g) ?? []).map(Number).filter((x) => x > 0);
  const s = `${r.title} ${r.name}`;
  if (co2.length && Math.min(...co2) < 60) return 'phev';
  if (/hybrid|\bHEV\b|\bHSD\b/i.test(s)) return 'hev';
  if (/\bbensin\b/i.test(s)) return 'petrol';
  if (/diesel|TDI|CDI|dCi|HDI|D-?4D|CRDI|TDCI|JTD|multijet|DTI|\bTD[45]?\b|bluetec|\bSD\b|DI-D|\d ?d\b|\bD[3-8]?\b|\bd\b|skyactiv-?d/i.test(s)) return 'diesel';
  return 'petrol';
}

/** Catalogue versions by make and year, ready for matching. */
export function catalogueOf(makes) {
  const byMake = new Map();
  for (const m of Object.values(makes)) {
    const years = new Map();
    for (const md of Object.values(m.models)) {
      const name = compact(md.name);
      if (name.length < 2) continue;
      for (const [y, rows] of Object.entries(md.years)) {
        const list = years.get(+y) ?? years.set(+y, []).get(+y);
        for (const r of rows) list.push({ name, ...Object.fromEntries(m.columns.map((c, i) => [c, r[i]])) });
      }
    }
    byMake.set(fold(m.make), years);
  }
  return byMake;
}

const groupOfVersion = (v) => (v.pt === 'ice' ? v.fuel : v.pt);

/** Catalogue versions that are the same car as a guide row in one model year: { group, eur, n } or null. */
export function matchRow(row, make, year, cat) {
  const list = cat.get(fold(make ?? ''))?.get(year);
  if (!list) return null;
  const text = compact(`${row.title} ${row.name} ${row.model}`);
  const kW = row.hk / 1.35962;
  const bev = row.cc === 0;
  let c = list.filter((v) => (v.pt === 'bev') === bev && text.includes(v.name) && v.kg && Math.abs(v.kg - row.kg) <= (bev ? 200 : 150)
    && (bev || (v.kW && Math.abs(v.kW - kW) <= 2 && (!v.cc || !row.cc || Math.abs(v.cc - row.cc) <= 15))));
  // A plug-in hybrid's guide row gives the system power, the register the engine's: match on the engine size.
  if (!c.length && !bev && guessGroup(row) === 'phev') c = list.filter((v) => v.pt === 'phev' && text.includes(v.name) && Math.abs(v.cc - row.cc) <= 15 && Math.abs(v.kg - row.kg) <= 150);
  if (!c.length) return null;
  const long = Math.max(...c.map((v) => v.name.length));
  c = c.filter((v) => v.name.length === long);
  const near = Math.min(...c.map((v) => Math.abs(v.kg - row.kg)));
  if (bev) c = c.filter((v) => Math.abs(v.kg - row.kg) <= near + 60);
  const by = {};
  for (const v of c) by[groupOfVersion(v)] = (by[groupOfVersion(v)] ?? 0) + v.n;
  const guess = guessGroup(row);
  const group = by[guess] ? guess : Object.keys(by).sort((a, b) => by[b] - by[a])[0];
  c = c.filter((v) => groupOfVersion(v) === group);
  const priced = c.filter((v) => v.eur);
  return { group, n: c.reduce((s, v) => s + v.n, 0), eur: priced.length ? wmedian(priced.map((v) => [v.eur, v.n])) : null };
}

/** Rows of one guide with their make, vans left out. */
function withMakes(rows, cat) {
  let make = null;
  const out = [];
  for (const r of rows) {
    const w = fold(r.title).split(' ');
    const found = [w.slice(0, 2).join(' '), w[0]].map((k) => MAKE[k] ?? (cat.has(k) ? k : null)).find(Boolean);
    if (found) make = found; // titles without a make continue the make of the page before
    if (!isVan(r)) out.push({ ...r, make });
  }
  return out;
}

const bandOf = (kg, classes) => classes.bands.find((b) => kg >= (b.minKg ?? 0) && (b.maxKg == null || kg < b.maxKg)).id;
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
/** Two significant figures: a typical value, never a guide's own price. */
const sig2 = (x) => { if (x == null) return null; const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };

/**
 * Fills the ages a group has no data for, so the page never meets a gap; `measured` keeps how far the
 * group's own data reach. Loss: hybrids borrow petrol's, an electric car keeps its last step. Values:
 * older ages follow the loss curve, a missing first age is stepped back up it.
 */
export function fillGaps(groups, typical) {
  // GROUPS starts with petrol, so its own gaps are closed before another group borrows from it.
  for (const g of GROUPS) {
    const x = groups[g];
    x.measuredKeep = x.keep.findLastIndex((k) => k != null);
    for (const f of ['keep', 'keepLow', 'keepHigh']) {
      if (g !== 'petrol' && g !== 'bev') x[f] = x[f].map((k, a) => k ?? groups.petrol[f][a]);
      for (let a = 1; a < x[f].length; a++) x[f][a] ??= x[f][a - 1];
      for (let a = x[f].length - 2; a >= 0; a--) x[f][a] ??= x[f][a + 1];
    }
  }
  const fill = (xs, keep, digits) => {
    const first = xs.findIndex((v) => v != null);
    if (first < 0) return xs;
    for (let a = first - 1; a >= 0; a--) xs[a] = xs[a + 1] / keep[a + 1];
    for (let a = first + 1; a < xs.length; a++) xs[a] = Math.min(xs[a] ?? xs[a - 1] * keep[a], xs[a - 1]);
    // A younger car worth far more than its loss explains is another kind of car (a few dear ones).
    for (let a = xs.length - 1; a > 0; a--) xs[a - 1] = Math.min(xs[a - 1], (1.25 * xs[a]) / keep[a]);
    return xs.map(digits);
  };
  for (const g of GROUPS) {
    groups[g].measuredPrice = groups[g].nokPerEur.filter((k) => k != null).length;
    groups[g].nokPerEur = fill(groups[g].nokPerEur, groups[g].keep, r2);
    const bands = Object.keys(typical[g]);
    for (const b of bands) typical[g][b] = fill(typical[g][b], groups[g].keep, sig2);
    // A band with no car of its own: the nearest band that has one.
    for (const [i, b] of bands.entries()) {
      if (typical[g][b][0] != null) continue;
      const near = bands.map((c, j) => [Math.abs(i - j), c]).filter(([, c]) => typical[g][c][0] != null).sort((p, q) => p[0] - q[0])[0];
      if (near) typical[g][b] = [...typical[g][near[1]]];
    }
  }
}

export function deriveCurves({ guides, news, makes, classes }) {
  const cat = catalogueOf(makes);
  const years = Object.keys(guides).map(Number).sort((a, b) => a - b);
  const newest = years[years.length - 1];
  const G = Object.fromEntries(years.map((y) => [y, withMakes(guides[y].rows, cat)]));

  // One entry per row and model year.
  const cells = {};
  let agree = 0;
  let checked = 0;
  for (const y of years) {
    cells[y] = new Map();
    const dup = new Set();
    for (const r of G[y]) {
      for (const [my, v] of Object.entries(r.values)) {
        if (v < 10) continue; // thousands of kroner: rounding swamps the change below 10
        const m = matchRow(r, r.make, +my, cat);
        const guess = guessGroup(r);
        if (m) { checked++; if (m.group === guess) agree++; }
        const words = fold(r.name).split(' ');
        const key = [r.make, r.hk, r.kg, r.cc, r.inn, words[words.length - 1], my].join('|');
        if (cells[y].has(key)) dup.add(key);
        cells[y].set(key, { r, my: +my, age: y - my, v: v * 1000, group: m?.group ?? guess, eur: m?.eur ?? null, n: m?.n ?? 0 });
      }
    }
    for (const k of dup) cells[y].delete(k); // two variants the key cannot tell apart
  }

  // Loss per step, from the same car in two guides a year apart.
  const steps = Object.fromEntries(GROUPS.map((g) => [g, Array.from({ length: MAX_AGE + 1 }, () => [])]));
  for (let i = 1; i < years.length; i++) {
    const [a, b] = [cells[years[i - 1]], cells[years[i]]];
    const acc = {};
    for (const [k, c] of b) {
      const p = a.get(k);
      if (!p || c.age < 1 || c.age > MAX_AGE) continue;
      ((acc[c.group] ??= {})[c.age] ??= []).push(c.v / p.v);
    }
    for (const g of GROUPS) for (const [age, xs] of Object.entries(acc[g] ?? {})) if (xs.length >= MIN_ROWS) steps[g][age].push({ year: years[i], keep: median(xs), n: xs.length });
  }

  // Step 0: the new price in the November list against the guide of the same November.
  for (const y of Object.keys(news).map(Number)) {
    const idx = new Map();
    for (const n of news[y]) { const k = `${n.cc}|${n.hk}`; (idx.get(k) ?? idx.set(k, []).get(k)).push({ ...n, words: fold(n.name).split(' ') }); }
    const acc = {};
    for (const c of cells[y]?.values() ?? []) {
      if (c.age !== 0) continue;
      const text = fold(`${c.r.title} ${c.r.name}`).split(' ');
      const hit = (idx.get(`${c.r.cc || 0}|${c.r.hk}`) ?? []).filter((n) => n.group === c.group && Math.abs(n.kg - c.r.kg) <= 80 && text.includes(n.words[0]));
      if (hit.length) (acc[c.group] ??= []).push(c.v / median(hit.map((n) => n.price)));
    }
    for (const g of GROUPS) if ((acc[g]?.length ?? 0) >= MIN_ROWS) steps[g][0].push({ year: y, keep: median(acc[g]), n: acc[g].length });
  }

  // Norwegian value per euro of Dutch list price, by age, in the newest guide.
  const now = [...cells[newest].values()].filter((c) => c.age >= 0);
  const groups = {};
  const stats = { years, agree: agree / checked, cells: years.map((y) => ({ year: y, rows: guides[y].rows.length, lost: guides[y].lost, cells: cells[y].size })), groups: {} };
  for (const g of GROUPS) {
    const mine = now.filter((c) => c.group === g && c.eur && c.age <= PRICE_AGES);
    const at = Array.from({ length: PRICE_AGES + 1 }, (_, a) => mine.filter((c) => c.age === a));
    const raw = at.map((xs) => (xs.length >= MIN_ROWS ? wmedian(xs.map((c) => [c.v / c.eur, Math.sqrt(c.n)])) : null));
    const factor = falling(raw, at.map((xs) => xs.length));
    const errs = mine.filter((c) => factor[c.age]).map((c) => Math.abs(Math.log(c.v / (c.eur * factor[c.age]))));
    const kept = steps[g].map((s) => (s.length >= MIN_PAIRS ? { keep: s.reduce((t, x) => t + x.keep, 0) / s.length, low: quantile(s.map((x) => x.keep), 0.1), high: quantile(s.map((x) => x.keep), 0.9) } : null));
    groups[g] = {
      nokPerEur: factor.map(r2),
      keep: kept.map((k) => r3(k?.keep)), keepLow: kept.map((k) => r3(k?.low)), keepHigh: kept.map((k) => r3(k?.high)),
      valueError: errs.length >= MIN_ROWS ? r3(quantile(errs, 2 / 3)) : null,
    };
    stats.groups[g] = { n: at.map((xs) => xs.length), errMedian: errs.length ? Math.exp(median(errs)) - 1 : null, err80: errs.length ? Math.exp(quantile(errs, 0.8)) - 1 : null, steps: steps[g].map((s) => ({ pairs: s.length, rows: s.reduce((t, x) => t + x.n, 0) })) };
  }

  // Typical value by kerb-mass band, for cars with no usable list price: weighted by registrations.
  const typical = {};
  const typErr = {};
  for (const g of GROUPS) {
    typical[g] = {};
    const errs = [];
    for (const b of classes.bands.map((x) => x.id)) {
      const mine = now.filter((c) => c.group === g && c.n && bandOf(c.r.kg, classes) === b && c.age <= MAX_AGE);
      const at = Array.from({ length: MAX_AGE + 1 }, (_, a) => mine.filter((c) => c.age === a));
      const f = falling(at.map((xs) => (xs.length >= MIN_TYPICAL ? wmedian(xs.map((c) => [c.v, c.n])) : null)), at.map((xs) => xs.length));
      typical[g][b] = f.map(sig2);
      for (const c of mine) if (f[c.age]) errs.push(Math.abs(Math.log(c.v / f[c.age])));
    }
    typErr[g] = errs.length >= MIN_ROWS ? r3(quantile(errs, 2 / 3)) : null;
    stats.groups[g].typMedian = errs.length ? Math.exp(median(errs)) - 1 : null;
  }
  fillGaps(groups, typical);
  const source = (kind, text) => ({ kind, text, ref: 'bol-used-car-guide', date: `${newest}-11` });
  return {
    data: {
      _comment: 'Built by scripts/build-depreciation.mjs (D-164): our own statistics over many cars, never a price from the guide. Index = age in years (guide year minus model year). Do not edit by hand.',
      guideYear: newest,
      source: {
        value: source('estimate', `[A-57] nokPerEur: Norwegian used value per euro of Dutch list price (rdw-open-data), median over the cars of the November ${newest} guide matched to the catalogue. typical: value by kerb-mass band, for cars with no list price.`),
        keep: source('estimate', `[A-58] keep: share of the value left after one more year, the same car in two guides a year apart, average of the pairs ${years[0]}–${newest} (low/high: 10th and 90th percentile of the pairs). keep[0]: from the new price (ofv-new-car-prices) to the first November guide.`),
      },
      groups, typical, typicalError: typErr,
    },
    stats,
  };
}

export function reportOf(data, stats) {
  const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)} %`);
  const L = ['# Depreciation curves: build report', '',
    `Written by \`node scripts/build-depreciation.mjs build\`; do not edit. Guides ${stats.years[0]}–${stats.years.at(-1)}. Method: METHODS.md; limits: A-57, A-58.`, '',
    '## What was read', '', '| Guide | Rows | Price cells used | Numbers in no column |', '|---|---:|---:|---:|',
    ...stats.cells.map((c) => `| ${c.year} | ${c.rows} | ${c.cells} | ${c.lost} |`), '',
    `Fuel group read from the guide's own words agrees with the matched register version for ${pct(stats.agree)} of the matched cells.`, '',
    '## Value lost per year of age (average over the guide pairs; 10th–90th percentile of the pairs)', '',
    `| Age | ${GROUPS.join(' | ')} |`, `|---:|${GROUPS.map(() => '---').join('|')}|`,
    ...Array.from({ length: MAX_AGE + 1 }, (_, a) => `| ${a} | ${GROUPS.map((g) => { const x = data.groups[g]; const s = stats.groups[g].steps[a]; return a > x.measuredKeep ? '–' : `${pct(1 - x.keep[a])} (${pct(1 - x.keepHigh[a])} to ${pct(1 - x.keepLow[a])}; ${s.pairs} pairs, ${s.rows} rows)`; }).join(' | ')} |`), '',
    'Age 0 = from the new price to the first November guide. Each figure is measured up to age '
      + `${GROUPS.map((g) => `${data.groups[g].measuredKeep} (${g})`).join(', ')}; above that, hybrids borrow petrol's and electric cars keep their last one.`, '',
    '## Norwegian value in kroner per euro of Dutch list price', '',
    `| Age | ${GROUPS.join(' | ')} |`, `|---:|${GROUPS.map(() => '---').join('|')}|`,
    ...Array.from({ length: PRICE_AGES + 1 }, (_, a) => `| ${a} | ${GROUPS.map((g) => `${data.groups[g].nokPerEur[a] ?? '–'} (${stats.groups[g].n[a]})`).join(' | ')} |`), '',
    'In brackets: cars matched. Ages with fewer than 12 follow the loss curve.', '',
    '## How far a single car is from the estimate', '',
    '| Group | List price: median error | List price: 80 % within | Typical value by mass band: median error |', '|---|---:|---:|---:|',
    ...GROUPS.map((g) => { const s = stats.groups[g]; return `| ${g} | ${pct(s.errMedian)} | ${pct(s.err80)} | ${pct(s.typMedian)} |`; }), ''];
  return L.join('\n');
}
