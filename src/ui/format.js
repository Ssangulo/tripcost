// Translation, number formatting and display currency. One place, so the app and any future
// native shell agree. All amounts in the model are in the country's base currency (NOK);
// conversion to the display currency happens only here, at the edge (D-026).

let strings = {};
let locale = 'en-GB';
let currency = 'NOK'; // display currency
let rate = 1; // display units per base unit (e.g. EUR per NOK)

const loaded = new Map(); // lang -> Promise<strings>: each file is fetched once; a failed one can be tried again

export async function loadStrings(lang) {
  if (!loaded.has(lang)) {
    const p = fetch(new URL(`../i18n/${lang}.json`, import.meta.url)).then((res) => {
      if (!res.ok) throw new Error(`strings ${lang}: ${res.status}`);
      return res.json();
    });
    loaded.set(lang, p);
    p.catch(() => loaded.delete(lang));
  }
  strings = await loaded.get(lang);
}

/** Strings already loaded (node tests read the JSON themselves). */
export function useStrings(obj) { strings = obj; }

/** loc: BCP 47 locale; cur: display currency; r: display units per base unit. */
export function setLocale(loc, cur, r = 1) { locale = loc; currency = cur; rate = r; }

export const displayCurrency = () => currency;
export const toDisplay = (v) => v * rate;
export const fromDisplay = (v) => v / rate;
export const converted = () => rate !== 1;

/** A country's name in the page language ("ES" -> "Spain" / "Spania" / "España"); the code if unknown. */
export function regionName(code) {
  try { return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

/** t('key', {var: value}) with {var} placeholders. Falls back to the key itself. */
export function t(key, vars = {}) {
  const s = strings[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

const cache = new Map();
const nf = (opts) => {
  const k = locale + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(locale, opts));
  return cache.get(k);
};
const moneyFmt = (digits) =>
  nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Money (given in the base currency) in the display currency, narrow symbol ("kr", "€"). */
export const money = (vBase, digits = 0) => moneyFmt(digits).format(toDisplay(vBase));

/** Per-km amounts: 2 decimals in NOK (øre), 3 in EUR, as on Spanish fuel pumps. */
export const moneyPerKm = (vBase) => money(vBase, toDisplay(1) < 0.5 ? 3 : 2);

/** A money range written the locale's way: "kr 1,054–1,787" (en) / "1 054–1 787 kr" (nb). */
export function moneyRange(loBase, hiBase) {
  const f = moneyFmt(0);
  const [lo, hi] = [toDisplay(loBase), toDisplay(hiBase)];
  return typeof f.formatRange === 'function' ? f.formatRange(lo, hi) : `${f.format(lo)}–${f.format(hi)}`;
}

export const num = (v, digits = 0) => nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

/** Plain number for an editable field: no grouping, locale decimal sign. */
export const plain = (v, digits = 0) => nf({ minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(v);

export const currencySymbol = () =>
  moneyFmt(0).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;

/** Unit strings in the data use 'money' as a stand-in for the currency symbol. */
export const unit = (u) => (u || '')
  .replace('money', currencySymbol())
  .replace(/\/yr$/, `/${t('unit.year')}`)
  .replace(/\/h$/, `/${t('unit.hour')}`);

/** Accepts both "6,5" and "6.5" (fields never show grouping), strips spaces. */
export function parse(text) {
  const s = String(text).replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return NaN;
  return parseFloat(s);
}

export const decimalsOf = (step) => (String(step).split('.')[1] || '').length;

// ---- times (route planner, R3). Clock times are Norwegian time whatever the browser's zone (D-058).
const TZ = 'Europe/Oslo';
const dtf = (opts) => {
  const k = `dt|${locale}|${JSON.stringify(opts)}`;
  if (!cache.has(k)) cache.set(k, new Intl.DateTimeFormat(locale, { timeZone: TZ, ...opts }));
  return cache.get(k);
};

/** "07:30" (24 h, Oslo time). */
export const clock = (date) => dtf({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);

/** "Tue 07:30" / "tir. 07:30" / "mar 07:30" (Oslo time). */
export const weekdayClock = (date) =>
  `${dtf({ weekday: 'short' }).format(date)} ${clock(date)}`;

/** Travel time from seconds: "6 h 52 min" / "48 min", rounded to the minute (strings dur.hm, dur.m). */
export function duration(s) {
  const m = Math.max(0, Math.round(s / 60));
  return m >= 60 ? t('dur.hm', { h: Math.floor(m / 60), m: m % 60 }) : t('dur.m', { m });
}
