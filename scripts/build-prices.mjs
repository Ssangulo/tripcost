// Fetches the newest official fuel prices and the NOK/EUR rate into data/countries/no.json (D-160).
//   fuel   SSB table 09654: monthly average pump price, diesel and petrol 95 (CC BY 4.0, no key)
//   eur    Norges Bank: daily EUR/NOK rate (no key)
// Each source writes only its own values and source blocks; every other key stays as it is. An answer that
// is malformed, too old, older than the stored one or outside LIMITS throws, and nothing is written.
//
//   node scripts/build-prices.mjs fuel eur          one or both; exit 1 if any failed (the other is written)
//   node scripts/build-prices.mjs fuel --accept-move   by hand only: accept a real move over the limit
//   DATA_DATE=YYYY-MM-DD   the day to check against and stamp (default: today, UTC)
// The refresh runs each source as its own step (scripts/refresh.mjs fuel, eur), then sources and pages.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { fingerprints, freshness } from './lib/freshness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const COUNTRY_FILE = 'data/countries/no.json';

export const SSB_URL = 'https://data.ssb.no/api/pxwebapi/v2/tables/09654/data?lang=en&valueCodes[Tid]=top(1)&valueCodes[PetroleumProd]=*&valueCodes[ContentsCode]=*&outputFormat=json-stat2';
export const NORGES_BANK_URL = 'https://data.norges-bank.no/api/data/EXR/B.EUR.NOK.SP?format=csv&lastNObservations=1&locale=en';

/**
 * What an automatic update may write. The moves are set above the largest real ones, so only a wrong
 * answer (another unit, another column) or a true shock is refused; a shock is accepted by hand.
 *   fuel  largest month-on-month move since Dec 2011: +35 % (petrol, Sept 2026). SSB publishes a month
 *         about three weeks after it ends, so the newest month is at most about 55 days past its end.
 *   eur   largest move in five business days since 2008: 9.6 % (March 2020). Published every business
 *         day; holidays such as Easter leave gaps of up to six days.
 */
export const LIMITS = {
  fuel: { min: 8, max: 45, move: 0.5, maxAgeDays: 75 },
  eur: { min: 7, max: 20, move: 0.15, maxAgeDays: 10 },
};

const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const DAY = 864e5;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longMonth = (ym) => `${MONTHS[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const shortDate = (ymd) => `${+ymd.slice(8)} ${MONTHS[+ymd.slice(5, 7) - 1].slice(0, 3)} ${ymd.slice(0, 4)}`;
/** First day after a month: '2026-11' -> '2026-12-01'. */
const monthEnd = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 1)).toISOString().slice(0, 10);

// ---------------------------------------------------------------- parsing (pure)

/** Per source, all tries together, so a server that hangs cannot hold the job. */
const TIMEOUT_MS = 120_000;

/** SSB's product codes, read by code and never by position. */
const SSB_CODES = { petrol95: '031', diesel: '035' };

/** json-stat2 text of table 09654 -> { month: 'YYYY-MM', published: 'YYYY-MM-DD', diesel, petrol95 }. */
export function parseSsb(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('SSB: the answer is not JSON');
  }
  const cat = (dim) => {
    const index = d?.dimension?.[dim]?.category?.index;
    must(index && typeof index === 'object', `SSB: no categories for ${dim}`);
    return Array.isArray(index) ? Object.fromEntries(index.map((c, i) => [c, i])) : index;
  };
  must(Array.isArray(d?.id) && Array.isArray(d.size) && d.id.length === d.size.length, 'SSB: not a json-stat2 dataset');
  const times = Object.keys(cat('Tid')).filter((c) => /^\d{4}M(0[1-9]|1[0-2])$/.test(c)).sort();
  must(times.length, 'SSB: no month in the answer');
  const time = times.at(-1);
  const valueOf = (product) => {
    const pick = { PetroleumProd: product, ContentsCode: 'Priser', Tid: time };
    let at = 0;
    d.id.forEach((dim, i) => {
      const pos = cat(dim)[pick[dim]];
      must(Number.isInteger(pos), `SSB: ${dim} ${pick[dim] ?? ''} is missing`);
      at = at * d.size[i] + pos;
    });
    const v = d.value?.[at];
    must(typeof v === 'number' && Number.isFinite(v), `SSB: no price for product ${product} in ${time}`);
    return v;
  };
  const published = String(d.updated ?? '').slice(0, 10);
  must(isDate(published), 'SSB: no published date');
  return { month: time.replace('M', '-'), published, diesel: valueOf(SSB_CODES.diesel), petrol95: valueOf(SSB_CODES.petrol95) };
}

/** Norges Bank's ;-separated CSV -> { date: 'YYYY-MM-DD', value }, the newest row; columns read by name. */
export function parseNorgesBank(text) {
  const [head, ...rows] = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(';').map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
  const need = ['BASE_CUR', 'QUOTE_CUR', 'UNIT_MULT', 'TIME_PERIOD', 'OBS_VALUE'];
  for (const c of need) must(head?.includes(c), `Norges Bank: no column ${c}`);
  must(rows.length, 'Norges Bank: no rate in the answer');
  const list = rows.map((r) => {
    const o = Object.fromEntries(need.map((c) => [c, r[head.indexOf(c)]]));
    must(o.BASE_CUR === 'EUR' && o.QUOTE_CUR === 'NOK' && o.UNIT_MULT === '0', 'Norges Bank: not NOK per 1 EUR');
    must(isDate(o.TIME_PERIOD), `Norges Bank: bad date ${o.TIME_PERIOD}`);
    must(/^\d+(\.\d+)?$/.test(o.OBS_VALUE ?? ''), `Norges Bank: bad rate ${o.OBS_VALUE}`);
    return { date: o.TIME_PERIOD, value: Number(o.OBS_VALUE) };
  });
  return list.sort((a, b) => a.date.localeCompare(b.date)).at(-1);
}

// ---------------------------------------------------------------- checks (pure)

/** Throws unless `value` is allowed and has not moved too far from `stored` (undefined on a first build). */
export function checkValue(name, value, stored, limits, { acceptMove = false } = {}) {
  must(value >= limits.min && value <= limits.max, `${name}: ${value} is outside ${limits.min}–${limits.max}`);
  if (!(stored > 0) || acceptMove) return;
  const move = Math.abs(value - stored) / stored;
  must(move <= limits.move, `${name}: ${stored} → ${value} is a move of ${Math.round(move * 100)} %, over the limit of ${limits.move * 100} %; if it is real, run with --accept-move`);
}

/** Throws unless a period is over, recent enough and not older than the stored one. `end`: the day it ended. */
export function checkPeriod(name, { period, end, stored, today, maxAgeDays }) {
  const age = daysBetween(end, today);
  must(age >= 0, `${name}: ${period} is not over yet on ${today}`);
  must(age <= maxAgeDays, `${name}: the newest figure (${period}) is ${age} days old, over the limit of ${maxAgeDays}`);
  must(!stored || period >= stored, `${name}: ${period} is older than the stored ${stored}`);
}

// ---------------------------------------------------------------- the two sources

/** Each source: its address, and a pure `apply(country, text, opts)` returning a new country object. */
export const SOURCES = {
  fuel: {
    url: SSB_URL,
    apply(country, text, { today, acceptMove }) {
      const got = parseSsb(text);
      const old = country.fuelPrice;
      checkPeriod('fuel', { period: got.month, end: monthEnd(got.month), stored: old.diesel.source.date, today, maxAgeDays: LIMITS.fuel.maxAgeDays });
      for (const f of ['diesel', 'petrol95']) checkValue(f, got[f], old[f].value, LIMITS.fuel, { acceptMove });
      const what = { diesel: "taxable diesel ('avgiftspliktig diesel')", petrol95: 'unleaded 95' };
      const fuelPrice = { ...old };
      for (const f of ['diesel', 'petrol95']) {
        fuelPrice[f] = {
          ...old[f],
          value: got[f],
          source: {
            ...old[f].source,
            text: `SSB table 09654: average pump price incl. taxes, ${what[f]}, ${longMonth(got.month)}. Published ${shortDate(got.published)}. [A-08] National monthly average; local and day-to-day prices differ.`,
            date: got.month,
          },
        };
      }
      // One table, one pair of dates: both fuels changed when either did.
      const dates = freshness(old.diesel.source, fingerprints.fuelPrice(old), fingerprints.fuelPrice(fuelPrice), today);
      for (const f of ['diesel', 'petrol95']) Object.assign(fuelPrice[f].source, dates);
      return { ...country, fuelPrice };
    },
    summary: (c) => `diesel ${c.fuelPrice.diesel.value.toFixed(2)}, petrol ${c.fuelPrice.petrol95.value.toFixed(2)} (${c.fuelPrice.diesel.source.date})`,
  },
  eur: {
    url: NORGES_BANK_URL,
    apply(country, text, { today, acceptMove }) {
      const got = parseNorgesBank(text);
      const old = country.exchangeRates.EUR;
      checkPeriod('EUR', { period: got.date, end: got.date, stored: old.source.date, today, maxAgeDays: LIMITS.eur.maxAgeDays });
      checkValue('EUR', got.value, old.value, LIMITS.eur, { acceptMove });
      const next = {
        ...old,
        value: got.value,
        source: {
          ...old.source,
          text: `Norges Bank daily exchange rate (spot, ECB concertation 14:15 CET), ${shortDate(got.date)}: 1 EUR = ${got.value} NOK. [A-11]`,
          url: NORGES_BANK_URL,
          date: got.date,
        },
      };
      Object.assign(next.source, freshness(old.source, fingerprints.rate(old), fingerprints.rate(next), today));
      return { ...country, exchangeRates: { ...country.exchangeRates, EUR: next } };
    },
    summary: (c) => `EUR ${c.exchangeRates.EUR.value} (${c.exchangeRates.EUR.source.date})`,
  },
};

/** Fetches one source and writes it into the country file under `root`; throws, writing nothing, if anything is off. */
export async function updateSource(name, { root = ROOT, today, fetchText, acceptMove = false }) {
  const s = SOURCES[name];
  const text = await fetchText(s.url);
  const file = join(root, COUNTRY_FILE);
  const next = s.apply(JSON.parse(readFileSync(file, 'utf8')), text, { today, acceptMove });
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return s.summary(next);
}

async function main(argv) {
  const names = argv.filter((a) => !a.startsWith('--'));
  const flags = argv.filter((a) => a.startsWith('--'));
  if (!names.length || names.some((n) => !SOURCES[n]) || flags.some((f) => f !== '--accept-move')) {
    console.error(`usage: node scripts/build-prices.mjs ${Object.keys(SOURCES).join('|')} [--accept-move]`);
    return 2;
  }
  const today = process.env.DATA_DATE || new Date().toISOString().slice(0, 10);
  must(isDate(today), `DATA_DATE: ${today} is not a date`);
  const http = createPoliteFetch({ minGapMs: 1000, maxRequests: 10, ua: 'price-refresh/1.0' });
  let failed = 0;
  for (const name of names) {
    try {
      console.log(`${name}: ${await updateSource(name, { today, acceptMove: flags.includes('--accept-move'), fetchText: (url) => http.fetchText(url, { signal: AbortSignal.timeout(TIMEOUT_MS) }, { retries: 3 }) })}`);
    } catch (e) {
      failed++;
      console.error(`${name}: not updated, the stored value stays. ${e.message}`);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
