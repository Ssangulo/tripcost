// Checks the hand-curated city toll tables in data/tolls/projects/*.json (D-032, D-038), and when the
// ferry prices end: hand-entered ones (data/ferries/manual.json, with their nextPeriods) and the AutoPASS
// crossings (data/ferries/crossings.json; validTo exclusive), TURSUM_PLAN T2.
// No network. Exits non-zero only on structural errors; an expiring table is a warning, not an error.
// An expiry carries a `reason` when the data explains it (the AutoPASS price search answers no later
// date yet); one without a reason needs a person to enter the next prices.
//
//   node scripts/check-tables.mjs                      human-readable summary
//   node scripts/check-tables.mjs --json               {expiringSoon:[{project, validTo, reason?, count?}], noCurrentPeriod:[{project}], errors:[...]}
//   node scripts/check-tables.mjs --today=2026-12-20   pretend today is this date (UTC)
//
// "Expiring soon" means: the chain of contiguous periods that starts with today's period ends (validTo,
// inclusive) within 30 days of today. An already announced next period (e.g. 2027 prices) extends the
// chain, so a table only gets flagged when nobody has entered the prices that follow.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PROJECTS_DIR = fileURLToPath(new URL('../data/tolls/projects/', import.meta.url));
export const PROJECT_IDS = ['oslo', 'bergen', 'trondheim', 'nord-jaeren', 'kristiansand'];
export const FUELS = ['petrol', 'diesel', 'ev', 'hydrogen'];
export const PRICE_KEYS = ['normal', 'rush', 'normalTag', 'rushTag'];
export const RUSH_EXCEPTIONS = ['public-holidays', 'july', 'christmas-eve', 'new-years-eve', 'wednesday-before-easter'];
export const DIRECTION_KINDS = ['both', 'inbound', 'one-way', null];
export const EXPIRY_WARNING_DAYS = 30;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 86400000;

/** 'YYYY-MM-DD' -> ms since epoch (UTC midnight), or NaN when not a real calendar date. */
export function dayMs(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return NaN;
  const ms = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return new Date(ms).toISOString().slice(0, 10) === s ? ms : NaN;
}
export const addDays = (s, n) => new Date(dayMs(s) + n * DAY_MS).toISOString().slice(0, 10);
const isDate = (s) => !Number.isNaN(dayMs(s));
const isUrl = (s) => typeof s === 'string' && /^https:\/\/\S+$/.test(s);
const isStr = (s) => typeof s === 'string' && s.trim().length > 0;
const minutes = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/** Read every table. Returns [{file, id, table}] sorted by file name. */
export function loadTables(dir = PROJECTS_DIR) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => {
      const table = JSON.parse(readFileSync(new URL(file, pathToFileURL(dir.endsWith('/') ? dir : `${dir}/`)), 'utf8'));
      return { file, id: file.replace(/\.json$/, ''), table };
    });
}

/** Structural check of one table. Returns a list of error strings (empty = valid). */
export function validateTable(t, fileId = t?.id) {
  const errs = [];
  const err = (where, msg) => errs.push(`${fileId}${where ? ` ${where}` : ''}: ${msg}`);
  if (!t || typeof t !== 'object') return [`${fileId}: not an object`];
  if (!Array.isArray(t._comment) || !t._comment.length) err('', '_comment (schema description) missing');
  if (t.id !== fileId) err('', `id "${t.id}" does not match file name "${fileId}"`);
  for (const k of ['name', 'operator']) if (!isStr(t[k])) err('', `${k} missing`);
  if (!Array.isArray(t.nvdbAnlegg?.names) || !t.nvdbAnlegg.names.length) err('', 'nvdbAnlegg.names missing');
  if (!Array.isArray(t.nvdbAnlegg?.operatorIds) || !t.nvdbAnlegg.operatorIds.every(Number.isInteger)) err('', 'nvdbAnlegg.operatorIds missing');
  if (t.source?.kind !== 'official') err('source', 'kind must be "official"');
  if (!isUrl(t.source?.url)) err('source', 'url missing or not https');
  if (!isDate(t.source?.checked)) err('source', 'checked must be a YYYY-MM-DD date');
  const cov = t.stationCoverage;
  if (!cov || !Array.isArray(cov.nvdbNotPlaced) || !Array.isArray(cov.operatorNotInNvdb)) err('', 'stationCoverage {nvdbNotPlaced[], operatorNotInNvdb[]} missing');
  else {
    cov.nvdbNotPlaced.forEach((s, i) => {
      if (!Number.isInteger(s?.nvdbId) || !isStr(s?.name) || !isStr(s?.reason)) err(`stationCoverage.nvdbNotPlaced[${i}]`, 'needs nvdbId, name, reason');
    });
    cov.operatorNotInNvdb.forEach((s, i) => {
      if (!isStr(s?.name) || !isStr(s?.reason)) err(`stationCoverage.operatorNotInNvdb[${i}]`, 'needs name, reason');
    });
  }
  if (!Array.isArray(t.periods) || !t.periods.length) {
    err('', 'periods must be a non-empty array');
    return errs;
  }

  t.periods.forEach((p, i) => {
    const at = `periods[${i}]`;
    if (!isDate(p.validFrom)) err(at, `validFrom "${p.validFrom}" is not a date`);
    if (p.validTo !== null && !isDate(p.validTo)) err(at, `validTo "${p.validTo}" is neither null nor a date`);
    if (isDate(p.validFrom) && isDate(p.validTo) && dayMs(p.validTo) < dayMs(p.validFrom)) err(at, 'validTo is before validFrom');
    if (p.validTo === null && i !== t.periods.length - 1) err(at, 'only the last period may be open-ended (validTo null)');
    if (i > 0) {
      const prev = t.periods[i - 1];
      if (isDate(prev.validTo) && isDate(p.validFrom) && p.validFrom !== addDays(prev.validTo, 1)) {
        err(at, `not contiguous: previous period ends ${prev.validTo}, this one starts ${p.validFrom}`);
      }
    }
    if (!isUrl(p.source?.url)) err(`${at}.source`, 'url missing or not https');
    if (!isStr(p.source?.text)) err(`${at}.source`, 'text missing');
    if (!isDate(p.source?.checked)) err(`${at}.source`, 'checked must be a date');

    const td = p.tagDiscount;
    if (!td || typeof td.rates !== 'object' || typeof td.pricesPublished !== 'boolean' || !isStr(td.text) || !isUrl(td.url)) {
      err(`${at}.tagDiscount`, 'needs rates{}, pricesPublished, text, url');
    } else {
      for (const f of FUELS) {
        const r = td.rates[f];
        if (!(r === null || (typeof r === 'number' && r >= 0 && r < 1))) err(`${at}.tagDiscount.rates.${f}`, 'must be null or in [0, 1)');
      }
    }

    if (p.rush !== null) {
      const r = p.rush;
      if (r?.days !== 'mon-fri') err(`${at}.rush`, 'days must be "mon-fri"');
      if (!Array.isArray(r?.windows) || !r.windows.length) err(`${at}.rush`, 'windows missing');
      else {
        r.windows.forEach((w, j) => {
          if (!Array.isArray(w) || w.length !== 2 || !w.every((x) => TIME_RE.test(x)) || minutes(w[0]) >= minutes(w[1])) {
            err(`${at}.rush.windows[${j}]`, `must be ["HH:MM","HH:MM"] with start < end, got ${JSON.stringify(w)}`);
          }
        });
      }
      if (!Array.isArray(r?.exceptions) || !r.exceptions.every((x) => RUSH_EXCEPTIONS.includes(x))) err(`${at}.rush`, `exceptions must be from ${RUSH_EXCEPTIONS.join(', ')}`);
      if (!isStr(r?.text)) err(`${at}.rush`, 'text missing');
    }

    const hr = p.hourRule;
    const groupIds = new Set();
    if (!hr || !(Number.isInteger(hr.minutes) && hr.minutes > 0)) err(`${at}.hourRule`, 'minutes must be a positive integer');
    if (!['first', 'highest'].includes(hr?.charge)) err(`${at}.hourRule`, 'charge must be "first" or "highest"');
    if (!['operator', 'nvdb'].includes(hr?.chargeSource)) err(`${at}.hourRule`, 'chargeSource must be "operator" or "nvdb"');
    if (!Array.isArray(hr?.groups) || !hr.groups.length) err(`${at}.hourRule`, 'groups missing');
    else {
      for (const gr of hr.groups) {
        if (!isStr(gr?.id) || !isStr(gr?.name)) err(`${at}.hourRule.groups`, 'each group needs id and name');
        else if (groupIds.has(gr.id)) err(`${at}.hourRule.groups`, `duplicate id ${gr.id}`);
        groupIds.add(gr?.id);
      }
    }
    if (!Array.isArray(hr?.specialRules)) err(`${at}.hourRule`, 'specialRules must be an array');

    const mc = p.monthlyCap;
    if (mc !== null) {
      if (typeof mc?.requiresAgreement !== 'boolean' || !Array.isArray(mc?.limits) || !isStr(mc?.text)) err(`${at}.monthlyCap`, 'needs requiresAgreement, limits[], text');
      else {
        mc.limits.forEach((l, j) => {
          if (!(Number.isInteger(l?.passes) && l.passes > 0)) err(`${at}.monthlyCap.limits[${j}]`, 'passes must be a positive integer');
          if (!Array.isArray(l?.groups) || !l.groups.length || !l.groups.every((x) => groupIds.has(x))) err(`${at}.monthlyCap.limits[${j}]`, 'groups must be hourRule group ids');
        });
      }
    }

    if (!Array.isArray(p.zones) || !p.zones.length) {
      err(at, 'zones must be a non-empty array');
      return;
    }
    const zoneIds = new Set();
    const stationIds = new Set();
    p.zones.forEach((z, j) => {
      const zt = `${at}.zones[${j}]${z?.id ? ` (${z.id})` : ''}`;
      if (!isStr(z?.id) || zoneIds.has(z.id)) err(zt, 'id missing or duplicate');
      zoneIds.add(z?.id);
      if (!isStr(z?.name)) err(zt, 'name missing');
      if (!groupIds.has(z?.hourRuleGroup)) err(zt, `hourRuleGroup "${z?.hourRuleGroup}" is not an hourRule group id`);
      if (!Array.isArray(z?.nvdbHourRuleGroups) || !z.nvdbHourRuleGroups.every(Number.isInteger)) err(zt, 'nvdbHourRuleGroups must be integers');
      if (typeof z?.rushApplies !== 'boolean') err(zt, 'rushApplies must be boolean');
      if (p.rush === null && z?.rushApplies) err(zt, 'rushApplies is true but the period has no rush');
      if (!DIRECTION_KINDS.includes(z?.direction?.kind) || !isStr(z?.direction?.text)) err(zt, `direction {kind: ${DIRECTION_KINDS.join('|')}, text} missing`);
      if (!Array.isArray(z?.stations) || !z.stations.length) err(zt, 'stations must be a non-empty array');
      else {
        for (const s of z.stations) {
          if (!Number.isInteger(s?.nvdbId) || !isStr(s?.name)) err(zt, `station needs integer nvdbId and name: ${JSON.stringify(s)}`);
          else if (stationIds.has(s.nvdbId)) err(zt, `station ${s.nvdbId} listed twice in this period`);
          stationIds.add(s?.nvdbId);
          if (!(s?.pageName === null || isStr(s?.pageName))) err(zt, `station ${s?.nvdbId}: pageName must be null or a string`);
        }
      }
      for (const f of FUELS) {
        const pr = z?.prices?.[f];
        if (!pr) {
          err(zt, `prices.${f} missing`);
          continue;
        }
        for (const k of PRICE_KEYS) {
          const v = pr[k];
          if (!(v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0))) err(zt, `prices.${f}.${k} must be null or a number >= 0, got ${JSON.stringify(v)}`);
        }
        if (z.rushApplies === false && (pr.rush !== null || pr.rushTag !== null)) err(zt, `prices.${f}: rush prices must be null when rushApplies is false`);
      }
    });
  });
  return errs;
}

/** The period in force on `today`, or null. */
export function currentPeriod(t, today) {
  const d = dayMs(today);
  return t.periods.find((p) => dayMs(p.validFrom) <= d && (p.validTo === null || d <= dayMs(p.validTo))) ?? null;
}

/** Last day of the run of contiguous periods starting at today's period (null = open-ended). */
export function coveredUntil(t, today) {
  let p = currentPeriod(t, today);
  if (!p) return undefined;
  let i = t.periods.indexOf(p);
  while (p.validTo !== null && t.periods[i + 1]?.validFrom === addDays(p.validTo, 1)) p = t.periods[++i];
  return p.validTo;
}

/** {expiringSoon:[{project, validTo}], noCurrentPeriod:[{project}]} for the given day. */
export function summarize(tables, today, warnDays = EXPIRY_WARNING_DAYS) {
  const expiringSoon = [];
  const noCurrentPeriod = [];
  for (const { id, table } of tables) {
    const until = coveredUntil(table, today);
    if (until === undefined) noCurrentPeriod.push({ project: id });
    else if (until !== null && dayMs(until) - dayMs(today) <= warnDays * DAY_MS) expiringSoon.push({ project: id, validTo: until });
  }
  return { expiringSoon, noCurrentPeriod };
}

/** Last day (inclusive) a ferry record's prices are known, following its nextPeriods. */
export function ferryLastDay(c) {
  const last = c.nextPeriods?.length ? c.nextPeriods.at(-1) : c;
  if (!last.validTo) return null;
  const inclusive = (last.validToInclusive ?? c.validToInclusive) === true;
  return inclusive ? last.validTo : addDays(last.validTo, -1);
}

/**
 * Ferry prices that end within `warnDays` of `today`: one item per hand-entered crossing, and one per
 * last day for the AutoPASS crossings (paid ones only: a free crossing has no price to go stale).
 * @param autopass  crossings.json (or null)   @param manual  manual.json (or null)
 */
export function ferryExpiry(autopass, manual, today, warnDays = EXPIRY_WARNING_DAYS) {
  const soon = (day) => day !== null && dayMs(day) - dayMs(today) <= warnDays * DAY_MS;
  const out = [];
  for (const c of manual?.crossings ?? []) {
    const last = ferryLastDay(c);
    if (soon(last)) out.push({ project: `ferry ${c.routeName}`, validTo: last });
  }
  const byDay = new Map();
  for (const c of autopass?.crossings ?? []) {
    if (c.free) continue;
    const last = ferryLastDay(c);
    if (soon(last)) byDay.set(last, (byDay.get(last) ?? 0) + 1);
  }
  const windowEnd = autopass?.source?.prices?.window?.to ?? null;
  for (const [day, n] of [...byDay].sort()) {
    const item = { project: `ferry AutoPASS (${n} paid crossings)`, validTo: day, count: n };
    // Explained only while the window has not passed: a window end in the past means the refresh is stale.
    if (day === windowEnd && dayMs(windowEnd) >= dayMs(today)) {
      item.reason = `AutoPASS's price search answers dates only up to ${windowEnd}, so no later price is known yet; ` +
        'the weekly refresh records the next prices once it offers later dates (D-142). Until then a later trip keeps this price, tagged "price list ended" (D-042).';
    }
    out.push(item);
  }
  return out;
}

function main(argv) {
  const json = argv.includes('--json');
  const todayArg = argv.find((a) => a.startsWith('--today='))?.slice(8);
  const today = todayArg ?? new Date().toISOString().slice(0, 10);
  if (!isDate(today)) {
    console.error(`--today must be YYYY-MM-DD, got "${todayArg}"`);
    return 2;
  }
  let tables;
  const errors = [];
  try {
    tables = loadTables();
  } catch (e) {
    console.error(`cannot read ${PROJECTS_DIR}: ${e.message}`);
    return 1;
  }
  for (const id of PROJECT_IDS) if (!tables.some((x) => x.id === id)) errors.push(`${id}: data/tolls/projects/${id}.json missing`);
  for (const { id, table } of tables) errors.push(...validateTable(table, id));
  const valid = tables.filter(({ table }) => Array.isArray(table?.periods));
  let summary = { expiringSoon: [], noCurrentPeriod: [] };
  try {
    summary = summarize(valid, today);
  } catch (e) {
    errors.push(`summary failed: ${e.message}`);
  }
  // Ferry prices expire too: hand-entered (manual.json) and AutoPASS (crossings.json).
  const readFerries = (file) => {
    try {
      return JSON.parse(readFileSync(new URL(`../data/ferries/${file}`, import.meta.url), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') errors.push(`data/ferries/${file}: ${e.message}`);
      return null;
    }
  };
  summary.expiringSoon.push(...ferryExpiry(readFerries('crossings.json'), readFerries('manual.json'), today));

  if (json) {
    process.stdout.write(`${JSON.stringify({ today, ...summary, errors }, null, 2)}\n`);
  } else {
    console.log(`City toll tables (${tables.length} files), today = ${today}`);
    for (const { id, table } of tables) {
      const p = Array.isArray(table?.periods) ? currentPeriod(table, today) : null;
      const until = Array.isArray(table?.periods) ? coveredUntil(table, today) : undefined;
      const n = p ? p.zones.reduce((s, z) => s + z.stations.length, 0) : 0;
      const state = until === undefined ? 'NO CURRENT PERIOD' : `current since ${p.validFrom}, prices known until ${until ?? 'further notice'}`;
      console.log(`  ${id.padEnd(13)} ${state}; ${p ? `${p.zones.length} zone(s), ${n} NVDB station ids` : ''}`);
    }
    for (const x of summary.expiringSoon) {
      if (x.reason) console.log(`EXPLAINED ${x.project}: prices end ${x.validTo} (within ${EXPIRY_WARNING_DAYS} days). ${x.reason}`);
      else console.log(`WARNING ${x.project}: prices end ${x.validTo} (within ${EXPIRY_WARNING_DAYS} days) and no next period is entered`);
    }
    for (const x of summary.noCurrentPeriod) console.log(`WARNING ${x.project}: no period covers ${today}`);
  }
  if (errors.length) {
    console.error(`${errors.length} structural error(s):`);
    for (const e of errors) console.error(`  ${e}`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
