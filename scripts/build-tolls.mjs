// Builds data/tolls/stations.json (every Norwegian toll station) and docs/data-reports/tolls.md
// from NVDB object type 45 "Bomstasjon" (Statens vegvesen, NLOD). Run: node scripts/build-tolls.mjs
//
// What it does:
//  1. Fetches type 45 as valid today and as valid on the next 1 January (announced next-year
//     versions; NVDB prices change on 1 Jan). Identical versions are merged; a station whose values
//     change gets one record per period (validFrom/validTo), so (id, validFrom) is the key.
//  2. Derives the CHARGED direction of travel for one-way stations (decision D-037, proposed):
//     heading of the station's road link at its position, in the link's digitisation direction,
//     flipped when the metering runs against the link (retning = MOT on the most detailed level of
//     the vegsystemreferanse: sideanlegg, else kryssystem for ramps, else strekning) and flipped again
//     when the station charges "Mot metrering". Where NVDB contradicts itself and the station name
//     states a compass direction, the name wins. Evidence for the convention (lane numbers, Oslo
//     city-boundary inbound, compass words in names, right-hand traffic, rutepris) is in the report.
//  3. Gives EVERY station a road axis (used by the route matcher against ramps and parallel roads):
//     `direction.axisHeading` = heading of the station's road link at its position, folded to 0–180°
//     (an axis, no direction), and `link` = that position on the link { lat, lon, level }, where level
//     'road' means NVDB models the whole (divided) road as one centreline (detaljnivå "Vegtrase") and
//     'carriageway' means the link is the carriageway itself. Same link and method as step 2.
//  4. Cross-checks headings and base prices against rutepris (MIT, github.com/Mathias-EH/rutepris),
//     fetched at build time only and never committed. If that fetch fails the build still succeeds.
//
// Output is deterministic for the same NVDB state: records sorted by (id, validFrom), coordinates
// rounded to 6 dp, headings to 1 dp, and the only dates written are source.date and source.checked (the
// build date) and source.changed (the last build whose prices differed, scripts/lib/freshness.mjs).
// Env: TOLLS_DATE=YYYY-MM-DD overrides "today" (to rebuild as of a given day).

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fingerprints, freshness, readJsonOrNull } from './lib/freshness.mjs';
import { endedRecordsToKeep } from './lib/history.mjs';
import {
  vegobjekter, egenskap, parseWkt, round, toJson, NLOD_ATTRIBUTION, veglenkesekvens, mapLimit,
} from './lib/nvdb.mjs';

const root = new URL('../', import.meta.url);
const TODAY = process.env.TOLLS_DATE || new Date().toISOString().slice(0, 10);
const NEXT_JAN1 = `${Number(TODAY.slice(0, 4)) + 1}-01-01`;
// Refuse to write a truncated dataset. On 2026-12-04 NVDB had 460 stations valid today, of which 435
// AutoPASS and 425 AutoPASS with a small-car price (the rest are unnamed, unpriced placeholders).
const MIN_STATIONS = 440;
const MIN_PRICED_AUTOPASS = 420;
const RUTEPRIS_URL = 'https://raw.githubusercontent.com/Mathias-EH/rutepris/main/data/bomstasjoner.json';
const SOURCE_URL = 'https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter/45';
const OSLO_CENTRE = [10.7528, 59.9111]; // Oslo S, [lon, lat]

// ---------- geometry (spherical earth; plenty for headings over tens of metres) ----------
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
function distance([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/** Initial bearing from a to b, degrees clockwise from true north, 0 ≤ b < 360. */
function bearing([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
/** Signed smallest difference b − a in degrees, in (−180, 180]. */
const angleDiff = (a, b) => {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
};
const norm360 = (x) => ((x % 360) + 360) % 360;
/** Point at distance s (metres) along a polyline; clamps to its ends. */
function along(line, cum, s) {
  if (s <= 0) return line[0];
  for (let i = 1; i < line.length; i++) {
    if (cum[i] >= s) {
      const seg = cum[i] - cum[i - 1];
      const t = seg > 0 ? (s - cum[i - 1]) / seg : 0;
      return [line[i - 1][0] + t * (line[i][0] - line[i - 1][0]), line[i - 1][1] + t * (line[i][1] - line[i - 1][1])];
    }
  }
  return line[line.length - 1];
}

// ---------- NVDB → slim records ----------
const TYPE = { 'AutoPASS bomstasjon': 'autopass', Ferjeinnkrevingspunkt: 'ferry', 'Bomstasjon for lokal/privat veg': 'private' };
const KIND = { 'Begge retninger': 'both', 'Med metrering': 'with', 'Mot metrering': 'against' };
const HOUR_RULE = { 'Første passering gjelder': 'first', 'Dyreste passering gjelder': 'highest', 'Ikke timesregel': null };
const ROAD_PREFIX = { E: 'E', R: 'Rv', F: 'Fv', K: 'Kv', P: 'Pv', S: 'Sv' };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function slim(o) {
  const e = (n) => egenskap(o, n);
  const vsr = o.lokasjon?.vegsystemreferanser?.[0];
  const sted = o.lokasjon?.stedfestinger?.[0];
  const [lon, lat] = parseWkt(o.geometri?.wkt).coords;
  const vs = vsr?.vegsystem;
  const road = vs?.vegkategori && vs.nummer != null ? `${ROAD_PREFIX[vs.vegkategori] ?? vs.vegkategori}${vs.nummer}` : null;

  const windows = [['Rushtid morgen, fra', 'Rushtid morgen, til'], ['Rushtid ettermiddag, fra', 'Rushtid ettermiddag, til']]
    .map(([f, t]) => [str(e(f)), str(e(t))])
    .filter(([f, t]) => f && t);
  const rushPrices = { small: num(e('Rushtidstakst liten bil')), large: num(e('Rushtidstakst stor bil')), smallEv: num(e('Rushtidstakst liten elbil')) };
  const hasRush = Object.values(rushPrices).some((v) => v != null);
  const rule = e('Timesregel');
  const hourRule = rule && HOUR_RULE[rule] ? { rule: HOUR_RULE[rule], minutes: num(e('Timesregel, varighet')), group: num(e('Timesregel, passeringsgruppe')) } : null;

  return {
    id: o.id,
    name: str(e('Navn bomstasjon')),
    project: str(e('Navn bompengeanlegg')),
    operatorId: num(e('Operatør_Id')),
    type: TYPE[e('Bomstasjonstype')] ?? null,
    lat: round(lat, 6),
    lon: round(lon, 6),
    link: null,
    road,
    prices: { small: num(e('Takst liten bil')), large: num(e('Takst stor bil')), smallEv: num(e('Takst liten elbil')) },
    rush: hasRush ? { ...rushPrices, windows } : null,
    hourRule,
    direction: { kind: KIND[e('Innkrevningsretning')] ?? 'unknown', chargedHeading: null, axisHeading: null, method: null },
    url: str(e('Lenke til bomstasjon')),
    validFrom: o.metadata?.startdato ?? null,
    validTo: o.metadata?.sluttdato ?? null,
    // Build-time only (stripped before writing): what the heading derivation needs.
    _loc: {
      seq: sted?.veglenkesekvensid ?? null,
      pos: sted?.relativPosisjon ?? null,
      lanes: sted?.kjørefelt ?? [],
      // MED: the link runs with the road's metering. A ramp (kryssdel) or side facility (sideanlegg)
      // is metered on its own, independently of the main road (strekning), so it takes precedence.
      metering: vsr?.sideanlegg?.retning ?? vsr?.kryssystem?.retning ?? vsr?.strekning?.retning ?? null,
      kortform: vsr?.kortform ?? null,
      tidsdiff: e('Tidsdifferensiert takst') ?? null,
      rawRule: rule ?? null,
    },
  };
}

// ---------- charged heading (D-037) ----------
const isCurrent = (vl, date) => (!vl.startdato || vl.startdato <= date) && (!vl.sluttdato || vl.sluttdato > date);

/**
 * Heading of the link at relative position `pos` in the sequence's digitisation direction, measured
 * over ±10 m around the point. Returns { heading, offset } (offset = metres between the interpolated
 * point and the station's own point, a sanity check) or { error }.
 */
function linkHeading(seq, pos, station, date) {
  const cands = (seq.veglenker || [])
    .filter((vl) => isCurrent(vl, date) && vl.startposisjon <= pos && pos <= vl.sluttposisjon && vl.geometri?.wkt)
    .sort((a, b) => (a.type === 'HOVED' ? 0 : 1) - (b.type === 'HOVED' ? 0 : 1) || a.veglenkenummer - b.veglenkenummer);
  if (!cands.length) return { error: 'no current road link at the station position' };
  const vl = cands[0];
  const g = parseWkt(vl.geometri.wkt);
  const line = g.type === 'LINESTRING' ? g.coords : g.coords.flat();
  if (line.length < 2) return { error: 'road link geometry has fewer than 2 points' };
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + distance(line[i - 1], line[i]));
  const len = cum[cum.length - 1];
  if (!(len > 0)) return { error: 'road link has zero length' };
  const span = vl.sluttposisjon - vl.startposisjon;
  const s = span > 0 ? ((pos - vl.startposisjon) / span) * len : 0;
  const p = along(line, cum, s);
  const a = along(line, cum, Math.max(0, Math.min(s - 10, len - 20)));
  const b = along(line, cum, Math.min(len, Math.max(s + 10, 20)));
  // detaljnivå "Vegtrase": one centreline for a divided road (both carriageways); "Vegtrase og
  // kjørebane" / "Kjørebane" / "Kjørefelt": the link is the carriageway (or lane) itself.
  const level = vl.detaljnivå === 'Vegtrase' ? 'road' : 'carriageway';
  return { heading: bearing(a, b), point: p, offset: distance(p, [station.lon, station.lat]), level };
}

/** Folds a heading to an axis, 0 ≤ axis < 180, rounded to 0.1°. */
const toAxis = (h) => {
  const a = round(((h % 180) + 180) % 180, 1);
  return a >= 180 ? 0 : a;
};
// Link points further than this from the station's own point are not trusted (same limit as D-037).
const MAX_LINK_OFFSET_M = 50;

// Compass words in station names, e.g. "E16 Arnavegen, mot nord-vest" or "Kroppan bru (Nordgående)".
const COMPASS = { nord: 0, nordøst: 45, øst: 90, sørøst: 135, sør: 180, sørvest: 225, vest: 270, nordvest: 315 };
function headingFromName(name) {
  // \b does not treat æøå as letters, so use Unicode letter lookarounds instead.
  const m = /(?<!\p{L})mot\s+(nord-?øst|sør-?øst|sør-?vest|nord-?vest|nord|sør|øst|vest)(?!\p{L})|(?<!\p{L})(nord|sør|øst|vest)gående(?!\p{L})/iu.exec(name || '');
  if (!m) return null;
  return COMPASS[(m[1] || m[2]).toLowerCase().replace('-', '')] ?? null;
}

async function resolveHeadings(records) {
  // Every station with a road-network position gets its link (axis for all, charged heading for one-way).
  const seqIds = [...new Set(records.map((r) => r._loc.seq).filter((x) => x != null))].sort((a, b) => a - b);
  const seqs = new Map();
  await mapLimit(seqIds, 4, async (id) => {
    try {
      seqs.set(id, await veglenkesekvens(id));
    } catch (err) {
      seqs.set(id, { error: String(err.message || err) });
    }
  });
  for (const r of records) {
    const L = r._loc;
    const oneWay = r.direction.kind === 'with' || r.direction.kind === 'against';
    let h = null;
    let why = null;
    if (L.seq == null || L.pos == null) why = 'no road-network position (stedfesting) on the NVDB object';
    else {
      const seq = seqs.get(L.seq);
      if (!seq || seq.error) why = `road link sequence ${L.seq} not fetched: ${seq?.error ?? 'unknown'}`;
      else {
        // Use the link valid on the station version's own start date if that is in the future.
        const date = r.validFrom && r.validFrom > TODAY ? r.validFrom : TODAY;
        h = linkHeading(seq, L.pos, r, date);
        if (h.error) { why = h.error; h = null; }
        else if (h.offset > MAX_LINK_OFFSET_M) { why = `interpolated link point is ${Math.round(h.offset)} m from the station point`; h = null; }
      }
    }
    if (h) {
      r.direction.axisHeading = toAxis(h.heading);
      r.link = { lat: round(h.point[1], 6), lon: round(h.point[0], 6), level: h.level };
      r._linkHeading = h.heading;
      r._linkPoint = h.point;
      r._offset = h.offset;
    } else r._axisUnresolved = why;

    if (r.direction.kind === 'both') { r.direction.method = 'not-needed'; continue; }
    if (r.direction.kind === 'unknown') { r.direction.method = 'no-nvdb-direction'; continue; }
    if (!oneWay) continue;
    const fail = (reason) => {
      r.direction.method = 'unresolved';
      r._unresolved = reason;
    };
    if (!h) { fail(why); continue; }
    if (L.metering !== 'MED' && L.metering !== 'MOT') { fail('no metering direction (strekning.retning)'); continue; }
    const flips = (L.metering === 'MOT' ? 1 : 0) + (r.direction.kind === 'against' ? 1 : 0);
    let along = flips % 2 === 0; // charged in the link's digitisation direction?
    r.direction.method = 'nvdb-link-geometry';
    // NVDB is occasionally self-contradictory (Innkrevningsretning vs the lanes the station sits on).
    // Where the station's own name states a compass direction, a property-based heading more than
    // 90° from it is overruled by the name (the link heading or its reverse, whichever is closer).
    const fromName = headingFromName(r.name);
    if (fromName != null && Math.abs(angleDiff(along ? h.heading : h.heading + 180, fromName)) > 90) {
      along = !along;
      r.direction.method = 'nvdb-link-geometry+name';
      r._nameOverride = true;
    }
    r.direction.chargedHeading = round(norm360(h.heading + (along ? 0 : 180)), 1);
    if (r.direction.chargedHeading === 360) r.direction.chargedHeading = 0;
    r._chargedAlongLink = along; // for the lane-number check
  }
  return seqIds.length;
}

// ---------- versions ----------
const comparable = (r) => JSON.stringify({ ...r, validFrom: null, validTo: null, _loc: { ...r._loc, tidsdiff: null } });

function mergeVersions(today, next) {
  const byId = new Map();
  for (const o of today) byId.set(o.id, [o]);
  for (const o of next) {
    const list = byId.get(o.id) || [];
    if (!list.some((x) => x.validFrom === o.validFrom)) list.push(o);
    byId.set(o.id, list);
  }
  const out = [];
  for (const list of byId.values()) {
    list.sort((a, b) => String(a.validFrom).localeCompare(String(b.validFrom)));
    const merged = [];
    for (const r of list) {
      const prev = merged[merged.length - 1];
      if (prev && comparable(prev) === comparable(r) && (prev.validTo === null || prev.validTo >= r.validFrom)) {
        prev.validTo = r.validTo; // same content, contiguous: one period
      } else merged.push(r);
    }
    out.push(...merged);
  }
  return out.sort((a, b) => a.id - b.id || String(a.validFrom).localeCompare(String(b.validFrom)));
}

// ---------- rutepris cross-check ----------
async function fetchRutepris() {
  try {
    const res = await fetch(RUTEPRIS_URL);
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const body = await res.json();
    if (!Array.isArray(body.stasjoner)) return { error: 'unexpected format (no stasjoner array)' };
    return { stations: body.stasjoner, generated: body.generert ?? null };
  } catch (err) {
    return { error: String(err.message || err) };
  }
}

function crossCheck(current, rp) {
  if (rp.error) return { skipped: rp.error };
  const byId = new Map(rp.stations.map((s) => [s.id, s]));
  const ours = new Set(current.map((r) => r.id));
  const used = new Set();
  const pairs = [];
  for (const r of current) {
    let theirs = byId.get(r.id);
    let how = 'id';
    if (!theirs) {
      let best = null;
      for (const s of rp.stations) {
        if (used.has(s.id) || ours.has(s.id)) continue;
        const d = distance([r.lon, r.lat], [s.lon, s.lat]);
        if (d <= 30 && (!best || d < best.d)) best = { s, d };
      }
      theirs = best?.s;
      how = best ? `nearest (${Math.round(best.d)} m)` : null;
    }
    if (!theirs) continue;
    used.add(theirs.id);
    pairs.push({ r, s: theirs, how });
  }
  const heading = pairs.filter(({ r, s }) => r.direction.chargedHeading != null && typeof s.belastesKurs === 'number')
    .map(({ r, s, how }) => ({ r, s, how, diff: Math.abs(angleDiff(r.direction.chargedHeading, s.belastesKurs)) }));
  const kindDisagree = pairs.filter(({ r, s }) => r.direction.kind !== 'unknown' && ((r.direction.kind === 'both') !== (s.retning === 'begge')));
  const price = pairs.filter(({ r, s }) => r.prices.small != null && typeof s.takster?.bensin?.full === 'number')
    .map(({ r, s, how }) => ({ r, s, how, theirs: s.takster.bensin.full, ours: r.prices.small }));
  return { generated: rp.generated, total: rp.stations.length, matched: pairs.length, byId: pairs.filter((p) => p.how === 'id').length, heading, kindDisagree, price };
}

// ---------- validation of the direction convention ----------
function laneCheck(records) {
  const rows = [];
  for (const r of records) {
    if (r._chargedAlongLink === undefined) continue;
    const lanes = r._loc.lanes.map((l) => parseInt(l, 10)).filter(Number.isFinite);
    if (!lanes.length) continue;
    const odd = lanes.every((n) => n % 2 === 1);
    const even = lanes.every((n) => n % 2 === 0);
    if (!odd && !even) { rows.push({ r, verdict: 'mixed' }); continue; }
    // NVDB lane numbers: odd = lanes running in the link sequence's direction, even = against it.
    rows.push({ r, verdict: odd === r._chargedAlongLink ? 'agree' : 'disagree' });
  }
  return rows;
}

/**
 * Oslo's city-boundary cordon (Bygrensen) charges traffic towards Oslo only; the inner rings charge
 * both ways (as pairs of one-way records on divided roads), so only stations more than 7 km from
 * Oslo S are tested.
 */
function osloCheck(records) {
  return records
    .filter((r) => r.project === 'Fjellinjen AS' && r.direction.chargedHeading != null && distance([r.lon, r.lat], OSLO_CENTRE) > 7000)
    .map((r) => {
      const toCentre = bearing([r.lon, r.lat], OSLO_CENTRE);
      const diff = Math.abs(angleDiff(r.direction.chargedHeading, toCentre));
      return { r, toCentre, diff, km: distance([r.lon, r.lat], OSLO_CENTRE) / 1000 };
    })
    .sort((a, b) => a.r.id - b.r.id);
}

/**
 * Opposite one-way stations on separate carriageways (different link sequences): with right-hand
 * traffic the opposite carriageway lies to the driver's LEFT. Uses the interpolated points on the
 * links (carriageway centrelines), not the stations' own points, which may be surveyed anywhere.
 */
function rightHandCheck(records) {
  const res = records.filter((r) => r.direction.chargedHeading != null && r._linkPoint);
  const rows = [];
  for (let i = 0; i < res.length; i++) {
    for (let j = i + 1; j < res.length; j++) {
      const a = res[i];
      const b = res[j];
      if (a._loc.seq === b._loc.seq) continue;
      const d = distance(a._linkPoint, b._linkPoint);
      if (d > 150 || d < 1) continue;
      if (Math.abs(angleDiff(a.direction.chargedHeading, b.direction.chargedHeading)) < 135) continue;
      const rel = angleDiff(a.direction.chargedHeading, bearing(a._linkPoint, b._linkPoint));
      const lateral = d * Math.sin(rad(rel)); // > 0: b is to the right of a
      if (Math.abs(lateral) < 5 || Math.abs(lateral) > 60) continue; // not two carriageways of one road
      rows.push({ a, b, d, lateral, ok: lateral < 0 });
    }
  }
  return rows;
}

// ---------- report ----------
const md = (s) => String(s ?? '—').replace(/\|/g, '\\|');
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : 'n/a');
const fmtW = (w) => (w.length ? w.map(([f, t]) => `${f}–${t}`).join(', ') : '(none)');

function report({ records, current, counts, cc, lanes, oslo, rh, fetched, rp, fresh }) {
  const rpById = new Map((rp.stations || []).map((s) => [s.id, s]));
  const L = [];
  const p = (...x) => L.push(...x);
  const types = (t) => current.filter((r) => r.type === t).length;
  p('# Toll stations: data report', '',
    'Generated by `node scripts/build-tolls.mjs` from NVDB object type 45 "Bomstasjon" (Statens vegvesen, NLOD).',
    `Do not edit by hand. Build date: ${TODAY}; versions fetched as valid on ${TODAY} and on ${NEXT_JAN1}.`, '',
    `Checked (last successful fetch): ${fresh.checked}. Changed (last build that found different prices or periods): ${fresh.changed}.`, '');

  p('## Counts', '', '| | Stations valid on build date |', '|---|---|',
    `| AutoPASS stations | ${types('autopass')} |`, `| Ferry charging points | ${types('ferry')} |`,
    `| Local/private roads | ${types('private')} |`, `| No type in NVDB | ${current.filter((r) => !r.type).length} |`,
    `| **Total** | **${current.length}** |`, '',
    `Records in \`stations.json\`: ${counts.records} (one per station and price period; ${counts.nextYearChanged} stations have a separate ${NEXT_JAN1} period; ${counts.history} ended versions kept from earlier builds, scripts/lib/history.mjs).`, '');

  const missing = (pred) => current.filter(pred).sort((a, b) => a.id - b.id);
  const listRows = (rows, extra = () => '') => rows.map((r) => `| ${r.id} | ${md(r.name)} | ${r.type ?? '—'} | ${md(r.project)}${extra(r)} |`);
  p('## Missing values', '', 'Missing values are stored as `null`, never filled in.', '');
  for (const [title, pred] of [
    ['No name (`Navn bomstasjon`)', (r) => !r.name],
    ['No small-car price (`Takst liten bil`)', (r) => r.prices.small == null],
    ['No large-car price (`Takst stor bil`)', (r) => r.prices.large == null],
    ['No toll project (`Navn bompengeanlegg`)', (r) => !r.project],
    ['No charging direction (`Innkrevningsretning`)', (r) => r.direction.kind === 'unknown'],
  ]) {
    const rows = missing(pred);
    p(`### ${title}: ${rows.length}`, '');
    if (rows.length) p('| NVDB id | Name | Type | Project |', '|---|---|---|---|', ...listRows(rows), '');
  }
  const ev = current.filter((r) => r.prices.smallEv != null);
  p(`Stations with a separate EV price in NVDB (\`Takst liten elbil\`): ${ev.length}. EV discounts are otherwise set per project and are not in NVDB.`, '');

  p('## Rush hour', '');
  const variants = new Map();
  for (const r of current.filter((x) => x.rush)) {
    const k = fmtW(r.rush.windows);
    variants.set(k, (variants.get(k) || 0) + 1);
  }
  p(`${current.filter((r) => r.rush).length} stations have rush prices. Window variants:`, '', '| Windows | Stations |', '|---|---|',
    ...[...variants].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => `| ${k} | ${v} |`), '');
  const odd = current.filter((r) => (r._loc.tidsdiff === 'Ja') !== Boolean(r.rush)).sort((a, b) => a.id - b.id);
  p(`Stations where \`Tidsdifferensiert takst\` disagrees with the presence of rush prices: ${odd.length}.`, '');
  if (odd.length) p('', '| NVDB id | Name | Tidsdifferensiert takst | Rush prices |', '|---|---|---|---|',
    ...odd.map((r) => `| ${r.id} | ${md(r.name)} | ${r._loc.tidsdiff ?? '—'} | ${r.rush ? 'yes' : 'no'} |`));
  const noWin = current.filter((r) => r.rush && !r.rush.windows.length);
  p('', `Stations with rush prices but no rush windows: ${noWin.length}${noWin.length ? ` (${noWin.map((r) => r.id).join(', ')})` : ''}.`, '');

  p('## Hour rule (timesregel)', '');
  const rules = new Map();
  for (const r of current) {
    const k = r._loc.rawRule ?? '(missing)';
    rules.set(k, (rules.get(k) || 0) + 1);
  }
  p('| NVDB value | Stations |', '|---|---|', ...[...rules].sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`), '');
  const groups = new Map();
  for (const r of current.filter((x) => x.hourRule)) {
    const k = r.hourRule.group ?? '(no group)';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  p(`Passing groups: ${groups.size}. Stations in the same group share one hour-rule window.`, '',
    '| Group | Stations | Minutes | Projects |', '|---|---|---|---|',
    ...[...groups].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true }))
      .map(([k, rs]) => `| ${k} | ${rs.length} | ${[...new Set(rs.map((r) => r.hourRule.minutes ?? '—'))].join(', ')} | ${md([...new Set(rs.map((r) => r.project ?? '—'))].join('; '))} |`), '');
  const noMin = current.filter((r) => r.hourRule && r.hourRule.minutes == null);
  p(`Hour rule without a duration: ${noMin.length}${noMin.length ? ` (${noMin.map((r) => r.id).join(', ')})` : ''}.`, '');

  // Direction
  const oneWay = records.filter((r) => r.direction.kind === 'with' || r.direction.kind === 'against');
  const resolved = oneWay.filter((r) => r.direction.chargedHeading != null);
  const unresolved = oneWay.filter((r) => r.direction.chargedHeading == null);
  const offsets = resolved.map((r) => r._offset).filter(Number.isFinite).sort((a, b) => a - b);
  p('## Charged direction (D-037)', '',
    'For each one-way station the charged direction of travel is derived from the road network:',
    '',
    '1. Fetch the station\'s road link sequence (`/vegnett/api/v4/veglenkesekvenser/{id}`), take the',
    '   link valid on the build date that contains `stedfesting.relativPosisjon`, and measure its',
    '   bearing over ±10 m around that point, in the link\'s digitisation direction.',
    '2. Flip 180° if the road is metered against the link: `retning` = `MOT` on the most detailed level of',
    '   the station\'s `vegsystemreferanse` (a side facility, else a ramp/`kryssystem`, else the `strekning`).',
    '   Ramps are metered on their own; using the main road\'s direction there reversed 8 stations.',
    '3. Flip 180° if the station charges `Mot metrering`.',
    '4. Tie-break: if the station\'s name states a compass direction ("mot nord", "Sørgående") and the',
    '   result is more than 90° from it, take the reverse direction (NVDB contradicts itself there).',
    '',
    `One-way records: ${oneWay.length} (with metering ${oneWay.filter((r) => r.direction.kind === 'with').length}, against ${oneWay.filter((r) => r.direction.kind === 'against').length}). `
    + `Resolved: ${resolved.length} (${pct(resolved.length, oneWay.length)}). Unresolved: ${unresolved.length}.`,
    '',
    `Distance between the interpolated link point and the station's own point: median ${offsets.length ? offsets[Math.floor(offsets.length / 2)].toFixed(1) : '—'} m, max ${offsets.length ? offsets[offsets.length - 1].toFixed(1) : '—'} m (stations over 50 m are left unresolved).`,
    '');
  p('### Unresolved one-way stations', '', 'These keep `chargedHeading: null`; the pricing engine treats them as charged in both directions (A-15).', '');
  if (unresolved.length) p('| NVDB id | Name | Valid from | Reason |', '|---|---|---|---|', ...unresolved.map((r) => `| ${r.id} | ${md(r.name)} | ${r.validFrom} | ${md(r._unresolved ?? 'ended version kept from an earlier build')} |`), '');
  else p('None.', '');

  p('### Evidence for the convention', '');
  const la = lanes.filter((x) => x.verdict === 'agree').length;
  const ld = lanes.filter((x) => x.verdict === 'disagree');
  p(`**Lane numbers.** NVDB numbers lanes odd in the link sequence's direction and even against it. A station placed on odd lanes only should therefore be charged along the link, on even lanes against it. `
    + `Of ${lanes.length} resolved one-way records with lane numbers, ${la} agree (${pct(la, lanes.length)}), ${ld.length} disagree, ${lanes.filter((x) => x.verdict === 'mixed').length} sit on mixed lanes. `
    + 'Without step 2 the stations on links metered `MOT` would disagree.', '');
  const verdict = (h, ref) => (ref == null ? '—' : Math.abs(angleDiff(h, ref)) <= 45 ? 'agrees' : 'disagrees');
  if (ld.length) p('These keep the heading from `Innkrevningsretning`, the property meant for it. The last two columns say whether a compass word in the name and rutepris agree with that heading (rutepris arbitrates such conflicts by pointing one-way ring stations inwards).', '',
    '| NVDB id | Name | Innkrevningsretning | Metering vs link | Lanes | Charged heading | Name | rutepris |', '|---|---|---|---|---|---|---|---|',
    ...ld.map(({ r }) => `| ${r.id} | ${md(r.name)} | ${r.direction.kind} | ${r._loc.metering} | ${r._loc.lanes.join(', ')} | ${r.direction.chargedHeading}° | ${verdict(r.direction.chargedHeading, headingFromName(r.name))} | ${verdict(r.direction.chargedHeading, rpById.get(r.id)?.belastesKurs ?? null)} |`), '');
  const toward = oslo.filter((x) => x.diff < 80).length;
  const away = oslo.filter((x) => x.diff > 100).length;
  p(`**Oslo city boundary (Bygrensen).** Fjellinjen's city-boundary stations charge traffic towards Oslo only. Of ${oslo.length} one-way Fjellinjen records more than 7 km from Oslo S, `
    + `${toward} have a charged heading pointing towards Oslo S (within 80° of the bearing to it), ${oslo.length - toward - away} run across it (80–100°, typically ramps) and ${away} point away. `
    + `Reversing the convention would turn the ${toward} into ${toward} pointing away.`, '',
    '| NVDB id | Name | km from Oslo S | Charged heading | Bearing to Oslo S | Difference |', '|---|---|---|---|---|---|',
    ...oslo.map(({ r, toCentre, diff, km }) => `| ${r.id} | ${md(r.name)} | ${km.toFixed(1)} | ${r.direction.chargedHeading}° | ${toCentre.toFixed(1)}° | ${diff.toFixed(0)}° |`), '');
  const named = records.filter((r) => r.direction.chargedHeading != null && headingFromName(r.name) != null);
  const namedOk = named.filter((r) => Math.abs(angleDiff(r.direction.chargedHeading, headingFromName(r.name))) <= 60);
  const over = records.filter((r) => r._nameOverride);
  p(`**Compass words in names.** ${named.length} one-way records name their direction ("mot nord", "Sørgående", …). Before the name tie-break, the NVDB properties gave a heading within 90° of the name for all but ${over.length}; `
    + `after it, ${namedOk.length} of ${named.length} are within 60°. Records whose NVDB direction was overruled by their name:`, '');
  if (over.length) p('| NVDB id | Name | Innkrevningsretning | Lanes | Charged heading |', '|---|---|---|---|---|',
    ...over.map((r) => `| ${r.id} | ${md(r.name)} | ${r.direction.kind} | ${r._loc.lanes.join(', ') || '—'} | ${r.direction.chargedHeading}° |`), '');
  else p('None.', '');
  const rok = rh.filter((x) => x.ok).length;
  p(`**Right-hand traffic.** Pairs of one-way stations on different link sequences, within 150 m, charging opposite ways, 5–60 m apart sideways (two carriageways of one road): in Norway the opposite carriageway lies to the driver's left. Pairs found: ${rh.length}; consistent: ${rok} (${pct(rok, rh.length)}).`, '');
  if (rh.length) p('| Station A | Station B | Distance | B seen from A |', '|---|---|---|---|',
    ...rh.map(({ a, b, d, lateral }) => `| ${a.id} ${md(a.name)} | ${b.id} ${md(b.name)} | ${d.toFixed(0)} m | ${lateral < 0 ? 'left (consistent)' : '**right**'} |`), '');

  // Road axis (route matching)
  const ax = records.filter((r) => r.direction.axisHeading != null);
  const axNo = records.filter((r) => r.direction.axisHeading == null);
  const axOff = ax.map((r) => r._offset).filter(Number.isFinite).sort((a, b) => a - b);
  const q = (f) => (axOff.length ? axOff[Math.min(axOff.length - 1, Math.floor(f * axOff.length))].toFixed(1) : '—');
  const lvl = (l) => ax.filter((r) => r.link.level === l).length;
  const kinds = ['both', 'with', 'against', 'unknown'];
  const oneWayAx = ax.filter((r) => r.direction.chargedHeading != null);
  const axisMismatch = oneWayAx.filter((r) => {
    const d = Math.abs(((r.direction.chargedHeading - r.direction.axisHeading) % 180 + 180) % 180);
    return Math.min(d, 180 - d) > 0.11;
  });
  p('## Road axis and road-link point (route matching)', '',
    'Every station, one-way or not, gets the road link it sits on (step 1 above, same link and date). Stored as:',
    '',
    '- `direction.axisHeading`: the link\'s heading at the station, folded to an axis, 0 ≤ axis < 180° (no direction: 30° and 210° are the same axis).',
    '  For a resolved one-way station it equals `chargedHeading` modulo 180°.',
    '- `link`: the station\'s position on that link (`lat`, `lon`) and its `level`: `road` when NVDB draws one centreline for the whole road',
    '  (detaljnivå "Vegtrase", typically a divided road with both carriageways on one link), `carriageway` when the link is the carriageway',
    '  itself ("Vegtrase og kjørebane", "Kjørebane", "Kjørefelt").',
    '',
    'The route matcher uses both to reject ramps, side roads and parallel roads that pass inside the 30 m radius: the route must run along the',
    'station\'s axis and pass close to its link point (thresholds and evidence in `src/model/route/tolls.js`). A station without an axis keeps the',
    'radius-only behaviour and its passings are flagged `axis-unknown`.',
    '',
    `Records with an axis: ${ax.length} of ${records.length} (${pct(ax.length, records.length)}); level \`road\` ${lvl('road')}, \`carriageway\` ${lvl('carriageway')}. `
    + `By charging direction: ${kinds.map((k) => `${k} ${ax.filter((r) => r.direction.kind === k).length}/${records.filter((r) => r.direction.kind === k).length}`).join(', ')}.`,
    '',
    `Distance between the link point and the station's own point: median ${q(0.5)} m, 90th percentile ${q(0.9)} m, max ${axOff.length ? axOff[axOff.length - 1].toFixed(1) : '—'} m `
    + `(link points over ${MAX_LINK_OFFSET_M} m from the station are not trusted: no axis). One-way records whose charged heading and axis disagree (consistency check): ${axisMismatch.length}.`,
    '');
  p('### Stations without a road axis', '');
  if (axNo.length) p('| NVDB id | Name | Valid from | Direction | Reason |', '|---|---|---|---|---|',
    ...axNo.map((r) => `| ${r.id} | ${md(r.name)} | ${r.validFrom} | ${r.direction.kind} | ${md(r._axisUnresolved ?? 'ended version kept from an earlier build')} |`), '');
  else p('None.', '');

  // rutepris
  p('## Cross-check against rutepris', '');
  if (cc.skipped) p(`Skipped: the rutepris data could not be fetched (${md(cc.skipped)}).`, '');
  else {
    const ok45 = cc.heading.filter((x) => x.diff <= 45);
    p(`rutepris (MIT, [github.com/Mathias-EH/rutepris](https://github.com/Mathias-EH/rutepris)), \`data/bomstasjoner.json\` generated ${md(cc.generated)}, fetched at build time and not stored. `
      + `It lists ${cc.total} stations; ${cc.matched} matched ours (${cc.byId} by NVDB id, the rest by nearest within 30 m).`, '',
      `**Charged heading:** ${cc.heading.length} stations have a heading on both sides; ${ok45.length} agree within 45° (**${pct(ok45.length, cc.heading.length)}**; target ≥ 95 %).`, '');
    const bad = cc.heading.filter((x) => x.diff > 45).sort((a, b) => a.r.id - b.r.id);
    if (bad.length) p('| NVDB id | Name | Ours | rutepris | Difference |', '|---|---|---|---|---|',
      ...bad.map(({ r, s, diff }) => `| ${r.id} | ${md(r.name)} | ${r.direction.chargedHeading}° (${r.direction.kind}) | ${s.belastesKurs}° | ${diff.toFixed(0)}° |`), '');
    p(`**One-way vs two-way:** ${cc.kindDisagree.length} matched stations disagree on whether the station is one-way.`, '');
    if (cc.kindDisagree.length) p('| NVDB id | Name | Ours | rutepris |', '|---|---|---|---|',
      ...cc.kindDisagree.sort((a, b) => a.r.id - b.r.id).map(({ r, s }) => `| ${r.id} | ${md(r.name)} | ${r.direction.kind} | ${s.retning} |`), '');
    const pd = cc.price.filter((x) => Math.abs(x.ours - x.theirs) > 0.005).sort((a, b) => a.r.id - b.r.id);
    p(`**Base price, small petrol car without tag:** ${cc.price.length} compared; ${cc.price.length - pd.length} equal, ${pd.length} differ. `
      + 'rutepris compares the petrol price, often from the operator\'s own page; NVDB has one small-car price, which in fuel-differentiated cities '
      + '(e.g. Oslo 42 vs 38, Bergen 38 vs 32) matches the operator\'s diesel price. A difference is a lead to check, not an error in either; the city tables (D-032) carry the fuel split.', '');
    if (pd.length) p('| NVDB id | Name | Project | NVDB (ours) | rutepris |', '|---|---|---|---|---|',
      ...pd.map(({ r, ours, theirs }) => `| ${r.id} | ${md(r.name)} | ${md(r.project)} | ${ours} | ${theirs} |`), '');
  }

  // Next year
  p(`## Changes on ${NEXT_JAN1}`, '');
  const byId = new Map();
  for (const r of records) {
    if (!byId.has(r.id)) byId.set(r.id, []);
    byId.get(r.id).push(r);
  }
  const changes = [];
  for (const [id, list] of byId) {
    const now = list.find((r) => r.validFrom <= TODAY && (!r.validTo || r.validTo > TODAY));
    const nxt = list.find((r) => r.validFrom <= NEXT_JAN1 && (!r.validTo || r.validTo > NEXT_JAN1));
    if (now === nxt) continue;
    const ps = (r) => (r ? `${r.prices.small ?? '—'} / ${r.prices.large ?? '—'}${r.rush ? ` (rush ${r.rush.small ?? '—'} / ${r.rush.large ?? '—'})` : ''}` : 'not valid');
    changes.push(`| ${id} | ${md((now || nxt).name)} | ${md((now || nxt).project)} | ${ps(now)} | ${ps(nxt)} |`);
  }
  p(`NVDB already holds a different version valid on ${NEXT_JAN1} for ${changes.length} stations (prices small / large car).`, '');
  if (changes.length) p('| NVDB id | Name | Project | Now | From ' + NEXT_JAN1 + ' |', '|---|---|---|---|---|', ...changes, '');
  p(`Fetch: ${fetched.today} objects valid on ${TODAY}, ${fetched.next} valid on ${NEXT_JAN1}, ${fetched.seqs} road link sequences.`, '');
  return `${L.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

// ---------- main ----------
async function main() {
  console.log(`NVDB type 45, valid on ${TODAY} and on ${NEXT_JAN1} …`);
  const [rawToday, rawNext] = await Promise.all([vegobjekter(45), vegobjekter(45, { tidspunkt: NEXT_JAN1 })]);
  const today = rawToday.map(slim);
  const next = rawNext.map(slim);
  const autopass = today.filter((r) => r.type === 'autopass').length;
  const pricedAutopass = today.filter((r) => r.type === 'autopass' && r.prices.small != null).length;
  if (today.length < MIN_STATIONS || pricedAutopass < MIN_PRICED_AUTOPASS) {
    throw new Error(`refusing to write: NVDB returned ${today.length} stations (min ${MIN_STATIONS}), ${pricedAutopass} priced AutoPASS stations (min ${MIN_PRICED_AUTOPASS})`);
  }
  const records = mergeVersions(today, next);
  console.log(`${today.length} stations today, ${records.length} records after merging versions; resolving headings …`);
  const seqCount = await resolveHeadings(records);
  const current = records.filter((r) => r.validFrom <= TODAY && (!r.validTo || r.validTo > TODAY));

  const rp = await fetchRutepris();
  const cc = crossCheck(current, rp);
  const lanes = laneCheck(records);
  const oslo = osloCheck(current);
  const rh = rightHandCheck(current);

  const oneWay = records.filter((r) => r.direction.kind === 'with' || r.direction.kind === 'against');
  const idsWithNext = new Set(records.filter((r) => r.validFrom > TODAY).map((r) => r.id));
  const counts = {
    stations: new Set(records.map((r) => r.id)).size,
    records: records.length,
    validOnBuildDate: current.length,
    autopass,
    autopassPriced: pricedAutopass,
    ferry: current.filter((r) => r.type === 'ferry').length,
    private: current.filter((r) => r.type === 'private').length,
    oneWay: oneWay.length,
    headingResolved: oneWay.filter((r) => r.direction.chargedHeading != null).length,
    headingUnresolved: oneWay.filter((r) => r.direction.chargedHeading == null).length,
    axisResolved: records.filter((r) => r.direction.axisHeading != null).length,
    axisUnresolved: records.filter((r) => r.direction.axisHeading == null).length,
    withRush: current.filter((r) => r.rush).length,
    withHourRule: current.filter((r) => r.hourRule).length,
    nextYearChanged: idsWithNext.size,
  };
  // Keep the previous build's ended versions (scripts/lib/history.mjs): NVDB answers only what is valid
  // today and next 1 January, and a trip dated before a price change still needs the old price.
  const prev = readJsonOrNull(fileURLToPath(new URL('data/tolls/stations.json', root)));
  const history = endedRecordsToKeep(prev?.stations, records, TODAY);
  const all = [...records, ...history].sort((a, b) => a.id - b.id || String(a.validFrom).localeCompare(String(b.validFrom)));
  // Counts over every record written, kept ended versions included.
  const allOneWay = all.filter((r) => r.direction.kind === 'with' || r.direction.kind === 'against');
  Object.assign(counts, {
    records: all.length,
    oneWay: allOneWay.length,
    headingResolved: allOneWay.filter((r) => r.direction.chargedHeading != null).length,
    headingUnresolved: allOneWay.filter((r) => r.direction.chargedHeading == null).length,
    axisResolved: all.filter((r) => r.direction.axisHeading != null).length,
    axisUnresolved: all.filter((r) => r.direction.axisHeading == null).length,
    history: history.length,
  });
  const fresh = freshness(prev?.source, prev ? fingerprints.tolls(prev) : null, fingerprints.tolls({ stations: all }), TODAY);
  const out = {
    source: {
      kind: 'official',
      text: `NVDB object type 45 "Bomstasjon" (Statens vegvesen), versions valid on ${TODAY} and on ${NEXT_JAN1}; charged direction derived from the NVDB road network (D-037)`,
      url: SOURCE_URL,
      date: TODAY,
      checked: fresh.checked,
      changed: fresh.changed,
      licence: 'NLOD',
      attribution: NLOD_ATTRIBUTION,
    },
    counts,
    stations: all.map(({ _loc, _unresolved, _axisUnresolved, _linkHeading, _linkPoint, _offset, _chargedAlongLink, _nameOverride, ...r }) => r),
  };
  mkdirSync(new URL('data/tolls/', root), { recursive: true });
  mkdirSync(new URL('docs/data-reports/', root), { recursive: true });
  writeFileSync(new URL('data/tolls/stations.json', root), toJson(out));
  const seqs = seqCount;
  writeFileSync(new URL('docs/data-reports/tolls.md', root),
    report({ records: all, current, counts, cc, lanes, oslo, rh, rp, fresh, fetched: { today: rawToday.length, next: rawNext.length, seqs } }));
  const agree = cc.skipped ? 'skipped' : pct(cc.heading.filter((x) => x.diff <= 45).length, cc.heading.length);
  console.log(`wrote data/tolls/stations.json (${all.length} records, ${history.length} ended versions kept) and docs/data-reports/tolls.md; headings ${counts.headingResolved}/${counts.oneWay}; axes ${counts.axisResolved}/${all.length}; rutepris agreement ${agree}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
