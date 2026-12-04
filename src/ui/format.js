// Translation and number formatting. One place, so the app and any future native shell agree.

let strings = {};
let locale = 'en-GB';
let currency = 'NOK';

export async function loadStrings(lang) {
  const res = await fetch(`src/i18n/${lang}.json`);
  strings = await res.json();
}

export function setLocale(loc, cur) { locale = loc; currency = cur; }

/** t('key', {var: value}) with {var} placeholders. Falls back to the key itself. */
export function t(key, vars = {}) {
  const s = strings[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

export const hasKey = (key) => key in strings;

const cache = new Map();
const nf = (opts) => {
  const k = locale + JSON.stringify(opts);
  if (!cache.has(k)) cache.set(k, new Intl.NumberFormat(locale, opts));
  return cache.get(k);
};

/** Money with a fixed number of decimals, narrow symbol ("kr"). */
export const money = (v, digits = 0) =>
  nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

/** A money range written the locale's way: "kr 1,054–1,787" (en) / "1 054–1 787 kr" (nb). */
export function moneyRange(lo, hi) {
  const f = nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 });
  return typeof f.formatRange === 'function' ? f.formatRange(lo, hi) : `${f.format(lo)}–${f.format(hi)}`;
}

export const num = (v, digits = 0) => nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

/** Plain number for an editable field: no grouping, locale decimal sign. */
export const plain = (v, digits = 0) => nf({ minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(v);

export const currencySymbol = () =>
  nf({ style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;

/** Unit strings in the data use 'money' as a stand-in for the currency symbol. */
export const unit = (u) => (u || '')
  .replace('money', currencySymbol())
  .replace(/\/yr$/, `/${t('unit.year')}`)
  .replace(/\/h$/, `/${t('unit.hour')}`);

/** Accepts both "6,5" and "6.5" (fields never show grouping), strips spaces. */
export function parse(text) {
  const s = String(text).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return NaN;
  return parseFloat(s);
}

export const decimalsOf = (step) => (String(step).split('.')[1] || '').length;
