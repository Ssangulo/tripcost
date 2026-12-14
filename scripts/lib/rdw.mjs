// RDW open data (Dutch vehicle register, public domain) → plate-free car records (EV_PLAN V3a).
// Pure helpers for scripts/build-catalogue.mjs; tested in tests/catalogue-build.test.js.
// The plate (`kenteken`) is only a join key: carRecord() never returns it.

export const DATASETS = {
  vehicles: 'm9d7-ebf2', // Gekentekende voertuigen
  fuel: '8ys7-d773', //     Gekentekende voertuigen brandstof
};

export const VEHICLE_COLS = ['kenteken', 'merk', 'handelsbenaming', 'datum_eerste_toelating', 'inrichting',
  'cilinderinhoud', 'massa_ledig_voertuig', 'massa_rijklaar', 'lengte', 'catalogusprijs'];

export const FUEL_COLS = ['kenteken', 'brandstof_volgnummer', 'brandstof_omschrijving', 'nettomaximumvermogen',
  'netto_max_vermogen_elektrisch', 'brandstofverbruik_gecombineerd', 'brandstof_verbruik_gecombineerd_wltp',
  'brandstofverbruik_gewogen_gecombineerd', 'brandstof_verbruik_gewogen_gecombineerd_wltp',
  'elektriciteitsverbruik_volledig_elektrisch', 'elektrisch_verbruik_enkel_elektrisch_wltp',
  'elektriciteitsverbruik_gewogen_gecombineerd', 'elektrisch_verbruik_extern_opladen_wltp',
  'actieradius', 'actie_radius_enkel_elektrisch_wltp', 'actieradius_extern_oplaadbaar',
  'actie_radius_extern_opladen_wltp', 'klasse_hybride_elektrisch_voertuig', 'uitlaatemissieniveau',
  'milieuklasse_eg_goedkeuring_licht'];

/** One line of Socrata CSV (every field quoted, "" for a quote) → array of strings. */
export function parseCsvLine(line) {
  const out = [];
  let i = 0;
  while (i <= line.length) {
    if (line[i] === '"') {
      let s = '';
      i++;
      for (;;) {
        const j = line.indexOf('"', i);
        if (j < 0) throw new Error(`unterminated quote: ${line.slice(0, 80)}`);
        s += line.slice(i, j);
        if (line[j + 1] === '"') { s += '"'; i = j + 2; } else { i = j + 1; break; }
      }
      out.push(s);
    } else {
      const j = line.indexOf(',', i);
      out.push(line.slice(i, j < 0 ? line.length : j));
      i = j < 0 ? line.length : j;
    }
    if (line[i] !== ',') break;
    i++;
  }
  return out;
}

/** Lines + a header → objects keyed by column name. */
export const rowOf = (cols, fields) => Object.fromEntries(cols.map((c, i) => [c, fields[i] ?? '']));

/**
 * Keyset paging for the fuel dataset (several rows per plate): when a page is full, its last
 * plate may continue on the next page, so its rows are dropped here and fetched again.
 * → { keep: rows to store, next: the plate to continue after (null when done) }.
 */
export function pageTail(rows, limit) {
  if (rows.length < limit) return { keep: rows, next: null };
  const last = rows[rows.length - 1].kenteken;
  const keep = rows.filter((r) => r.kenteken !== last);
  if (!keep.length) throw new Error(`one plate fills a whole page (${limit} rows)`);
  return { keep, next: keep[keep.length - 1].kenteken };
}

/**
 * Merge join of two plate-sorted streams (byte order, `LC_ALL=C sort`): yields
 * { vehicle, fuels: [fuel rows] } for every vehicle; fuel rows of other vehicles are skipped.
 */
export async function* mergeJoin(vehicles, fuels) {
  const fit = fuels[Symbol.asyncIterator] ? fuels[Symbol.asyncIterator]() : fuels[Symbol.iterator]();
  let f = await fit.next();
  let prev = '';
  for await (const v of vehicles) {
    const k = v.kenteken;
    if (k <= prev) throw new Error('vehicles are not sorted by plate');
    prev = k;
    while (!f.done && f.value.kenteken < k) f = await fit.next();
    const rows = [];
    while (!f.done && f.value.kenteken === k) { rows.push(f.value); f = await fit.next(); }
    yield { vehicle: v, fuels: rows };
  }
}

const num = (s) => {
  const x = Number(String(s ?? '').trim());
  return s !== '' && s != null && Number.isFinite(x) && x > 0 ? x : null;
};
/** The first positive value of a column over the fuel rows (hybrids split figures over rows). */
const pick = (rows, col) => {
  for (const r of rows) { const x = num(r[col]); if (x != null) return x; }
  return null;
};

const FUEL = { Benzine: 'petrol', Diesel: 'diesel', Elektriciteit: 'electric' };

/**
 * Powertrain from the fuel rows (D-070 scope): 'bev' | 'phev' | 'hev' | 'ice' | 'other' | 'none'.
 * `unclassed` marks a petrol/diesel + electricity car without RDW's hybrid class (older cars),
 * classed here as plug-in only when it has a plug-in figure (weighted fuel or external-charge range).
 */
export function classify(fuels) {
  if (!fuels.length) return { powertrain: 'none', fuel: null, unclassed: false };
  const names = new Set(fuels.map((r) => r.brandstof_omschrijving));
  const cls = fuels.map((r) => r.klasse_hybride_elektrisch_voertuig).find(Boolean) ?? '';
  if ([...names].some((n) => !FUEL[n]) || /FCHV/.test(cls)) return { powertrain: 'other', fuel: null, unclassed: false };
  const petrol = names.has('Benzine');
  const diesel = names.has('Diesel');
  const el = names.has('Elektriciteit');
  if (petrol && diesel) return { powertrain: 'other', fuel: null, unclassed: false };
  if (!petrol && !diesel) return { powertrain: 'bev', fuel: null, unclassed: false };
  const fuel = diesel ? 'diesel' : 'petrol';
  if (cls === 'OVC-HEV') return { powertrain: 'phev', fuel, unclassed: false };
  if (cls === 'NOVC-HEV') return { powertrain: 'hev', fuel, unclassed: false };
  if (!el) return { powertrain: 'ice', fuel, unclassed: false };
  const plugIn = ['brandstofverbruik_gewogen_gecombineerd', 'brandstof_verbruik_gewogen_gecombineerd_wltp',
    'actieradius_extern_oplaadbaar', 'actie_radius_extern_opladen_wltp'].some((c) => pick(fuels, c) != null);
  return { powertrain: plugIn ? 'phev' : 'hev', fuel, unclassed: true };
}

/** "20060315" → "2006-03"; null when not a date. */
const yearMonth = (s) => (/^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}` : null);

/**
 * One car, without its plate. Short keys (the cache holds ~11 M of them):
 * mk make, hb handelsbenaming, ym first admission (YYYY-MM), body, cc, kg kerb mass, kgR mass in
 * running order, cm length, eur list price; pt powertrain, fuel, unc unclassed hybrid;
 * kW combustion kW, kWe electric kW; L100 combined L/100 km (n NEDC, w WLTP); wL weighted PHEV
 * L/100 km; Wh BEV Wh/km; whP PHEV electric Wh/km; rng BEV range km; rngP PHEV electric range km;
 * cls hybrid class; em emission level; app approval directive string (ends with the Euro 6 code).
 */
export function carRecord(vehicle, fuels) {
  const { powertrain, fuel, unclassed } = classify(fuels);
  const comb = fuels.filter((r) => r.brandstof_omschrijving !== 'Elektriciteit');
  const elec = fuels.filter((r) => r.brandstof_omschrijving === 'Elektriciteit');
  const em = (comb[0] ?? fuels[0])?.uitlaatemissieniveau || null;
  const app = (comb[0] ?? fuels[0])?.milieuklasse_eg_goedkeuring_licht || null;
  return {
    mk: vehicle.merk?.trim() || null,
    hb: vehicle.handelsbenaming?.trim() || null,
    ym: yearMonth(vehicle.datum_eerste_toelating),
    body: vehicle.inrichting?.trim() || null,
    cc: num(vehicle.cilinderinhoud),
    kg: num(vehicle.massa_ledig_voertuig),
    kgR: num(vehicle.massa_rijklaar),
    cm: num(vehicle.lengte),
    eur: num(vehicle.catalogusprijs),
    pt: powertrain,
    fuel,
    unc: unclassed || undefined,
    kW: pick(comb, 'nettomaximumvermogen'),
    kWe: pick(elec, 'netto_max_vermogen_elektrisch') ?? pick(fuels, 'netto_max_vermogen_elektrisch'),
    L100n: pick(comb, 'brandstofverbruik_gecombineerd'),
    L100w: pick(comb, 'brandstof_verbruik_gecombineerd_wltp'),
    wLn: pick(fuels, 'brandstofverbruik_gewogen_gecombineerd'),
    wLw: pick(fuels, 'brandstof_verbruik_gewogen_gecombineerd_wltp'),
    Whn: pick(fuels, 'elektriciteitsverbruik_volledig_elektrisch'),
    Whw: pick(fuels, 'elektrisch_verbruik_enkel_elektrisch_wltp'),
    whPn: pick(fuels, 'elektriciteitsverbruik_gewogen_gecombineerd'),
    whPw: pick(fuels, 'elektrisch_verbruik_extern_opladen_wltp'),
    rngn: pick(fuels, 'actieradius'),
    rngw: pick(fuels, 'actie_radius_enkel_elektrisch_wltp'),
    rngPn: pick(fuels, 'actieradius_extern_oplaadbaar'),
    rngPw: pick(fuels, 'actie_radius_extern_opladen_wltp'),
    cls: fuels.map((r) => r.klasse_hybride_elektrisch_voertuig).find(Boolean) || null,
    em,
    app,
  };
}

/** A record with null/undefined fields dropped, for compact NDJSON. */
export const compact = (rec) => Object.fromEntries(Object.entries(rec).filter(([, v]) => v != null));
