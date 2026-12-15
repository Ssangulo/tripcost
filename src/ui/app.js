import { compute } from '../model/cost.js';
import { PARAMS, PARAM, defaultNodes, wearNodes, serviceInputs, powertrainOf } from '../model/defaults.js';
import { t, loadStrings, setLocale, money, moneyPerKm, num } from './format.js';
import { openShare } from './share.js';
import { slider, toggle, stepper } from './controls.js';
import { valuesFromQuery, writeValues, changedKeys } from './urlstate.js';
import { createCombo } from './combo.js';
import { searchIndex, findEntry, yearsOf } from '../model/car.js';
import { createRoute } from './route.js';
import { ROUTE_KEYS } from './routeview.js';
import { supportOf, canPrice, carFromPlate, decodePc } from '../model/plate.js';
import { lookupPlate } from './plate.js';

const CAR_URL = 'data/cars/passat_b6_bkc.json'; // the reference car: never named in the UI (D-068)
const CATALOGUE_URL = 'data/catalogue/index.json'; // built in CAR_PLAN W3
const GAP_URL = 'data/catalogue/gap.json'; // a looked-up car's real-world gap (D-101)
// Archetype wear and tyre tables for cars without their own table (EV_PLAN V5, D-122 to D-124).
const ARCH_URLS = ['classes', 'chassis', 'powertrain'].map((f) => `data/archetypes/${f}.json`);
const BOX_GROUPS = ['fuel', 'tyres', 'wear', 'ownership']; // inside "Use my own numbers" (D-066)
const MAIN_KEYS = ['fuelPrice']; // always visible under the car, though their group is in the box (D-095)
const LANGS = ['en', 'nb', 'es'];
const COMPONENTS = ['fuel', 'tyres', 'wear', 'extras']; // fixed order = fixed colour slots

const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const state = {
  lang: 'en', values: {}, theme: 'auto', currency: 'NOK', own: new Set(),
  picker: false, // the car picker is reachable with ?picker=1 until archetype tables exist (D-076)
  car: null, // the user's picked car: { id, make, model, fuels, yearFrom, yearTo, year } (D-068)
  carNote: null, // 'notFound' | 'loadError' for a shared car link that could not be resolved
  plate: null, // the car looked up by plate (src/model/plate.js), or null: the reference car (D-099)
  plateInput: '', // what the user typed; memory only, never stored or linked (D-091)
  plateNote: null, // 'busy' or a plate.err.* key
  boxOpen: false,
};
// refCar: the reference car. car: the car the figures are for (refCar or state.plate).
let refCar, car, country, nodes, gap, arch;
const ctl = {}; // key -> control API

// Route planner (R3). `route` owns From/To, the plan and the map; the app owns the values.
// routeNodes: 'From route' nodes for distance/tolls/ferries while a route is set (D-054).
// state.own: route fields the user typed over; they keep the typed value until reset.
// preRoute: the values from before the route, restored when it is cleared.
let route;
let routeNodes = {};
let routeFill = null;
let preRoute = null;

/* ---------------- boot ---------------- */

function pickLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(q)) return q;
  try { const s = localStorage.getItem('tripcost.lang'); if (LANGS.includes(s)) return s; } catch {}
  const nav = (navigator.language || 'en').toLowerCase();
  if (/^(nb|nn|no)\b/.test(nav)) return 'nb';
  if (nav.startsWith('es')) return 'es';
  return 'en';
}

/** Display currencies: the country's own plus any with a stored exchange rate (D-026). */
const currencies = () => [country.currency, ...Object.keys(country.exchangeRates || {})];

function pickCurrency() {
  const ok = currencies();
  const q = new URLSearchParams(location.search).get('cur');
  if (ok.includes(q)) return q;
  try { const s = localStorage.getItem('tripcost.currency'); if (ok.includes(s)) return s; } catch {}
  return country.currency;
}

function readUrl() {
  const q = new URLSearchParams(location.search);
  // A shared looked-up car (D-102): rebuilt from the link, no lookup and no plate.
  // Electric cars and plug-in hybrids only in the preview (?picker=1) until V6 (EV_PLAN V4).
  state.picker = q.get('picker') === '1';
  const pc = decodePc(q.get('pc'));
  state.plate = pc && canPrice(supportOf(pc), state.picker) ? carFromPlate(pc, refCar, gap, arch) : null;
  car = state.plate ?? refCar;
  nodes = defaultNodes(car, country);
  state.values = valuesFromQuery(q, PARAMS, nodes, car);
  // A link that carries own numbers opens the box, so the reader sees what was changed (D-081).
  state.boxOpen = changedKeys(boxParams(), nodes, state.values).length > 0;
  for (const k of (q.get('own') || '').split(',')) if (ROUTE_KEYS.includes(k)) state.own.add(k);
}

/** Query string of the current state. Values stay in the base currency whatever is displayed. */
function stateQuery() {
  const q = new URLSearchParams();
  q.set('lang', state.lang);
  if (state.currency !== country.currency) q.set('cur', state.currency);
  if (state.picker) q.set('picker', '1');
  if (state.car) { q.set('car', state.car.id); q.set('yr', String(state.car.year)); }
  if (state.plate) q.set('pc', state.plate.pc);
  writeValues(q, PARAMS, nodes, state.values);
  if (route?.active()) {
    route.writeQuery(q);
    if (state.own.size) q.set('own', [...state.own].join(','));
  }
  return q;
}
/**
 * Model inputs: the user's values plus the time-only service of the car's table (D-088). Not a
 * slider or URL key. A picked car has no table of its own yet, so it adds nothing (D-077).
 */
const modelValues = () => ({
  ...state.values,
  powertrain: powertrainOf(car), // the energy path (EV_PLAN V1); 'ice' for the reference car
  ...(state.car ? { servicePartsPerYear: 0, serviceHoursPerYear: 0 } : serviceInputs(car)),
});
const shareUrl = () => `${location.origin}${location.pathname}?${stateQuery()}`;

let urlTimer;
function writeUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => history.replaceState(null, '', `${location.pathname}?${stateQuery()}`), 250);
}

async function init() {
  let classes, chassis, powertrain;
  [refCar, country, gap, classes, chassis, powertrain] = await Promise.all([CAR_URL, `data/countries/${'no'}.json`, GAP_URL, ...ARCH_URLS]
    .map((u) => fetch(u).then((r) => r.json())));
  arch = { classes, chassis, powertrain };
  car = refCar;
  state.lang = pickLang();
  state.currency = pickCurrency();
  readUrl();
  await readCarLink();
  try { state.theme = localStorage.getItem('tripcost.theme') || 'auto'; } catch {}
  route = createRoute({ car, getCar: () => car, getValues: modelValues, onFill, onChange: writeUrl });
  const q = new URLSearchParams(location.search);
  await setLang(state.lang);
  // A shared route link: clearing it later goes back to the defaults, not to the link's numbers.
  if (route.readQuery(q)) preRoute = Object.fromEntries(ROUTE_KEYS.map((k) => [k, nodes[k].value]));
}

async function setLang(lang) {
  state.lang = lang;
  try { localStorage.setItem('tripcost.lang', lang); } catch {}
  await loadStrings(lang);
  applyCurrency();
  document.documentElement.lang = lang === 'nb' ? 'nb' : lang;
  route?.relabel();
  renderAll();
  writeUrl();
}

/** "1 EUR = 10.677 NOK (Norges Bank, 3 Dec 2026)" in the current language. */
function fxText(key, cur, fx) {
  const date = new Intl.DateTimeFormat(country.locales[state.lang], { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(fx.source.date));
  return t(key, { cur, rate: num(fx.value, 3), base: country.currency, source: 'Norges Bank', date });
}

function applyCurrency() {
  const fx = country.exchangeRates?.[state.currency];
  // Stored rate is base units per foreign unit (NOK per EUR); display needs the inverse.
  setLocale(country.locales[state.lang], state.currency, fx ? 1 / fx.value : 1);
}

function setCurrency(cur) {
  state.currency = cur;
  try { localStorage.setItem('tripcost.currency', cur); } catch {}
  applyCurrency();
  route?.relabel();
  renderAll();
  writeUrl();
}

/* ---------------- car catalogue (CAR_PLAN W2/W3) ---------------- */

let catalogue;
/** The make/model index, fetched once, on first use (D-049 style). */
const loadCatalogue = () => (catalogue ??= fetch(CATALOGUE_URL).then((r) => {
  if (!r.ok) throw new Error(`catalogue ${r.status}`);
  return r.json();
}));

/** A shared link's `car`/`yr`: resolved against the catalogue, else the reference car with a note. */
async function readCarLink() {
  const q = new URLSearchParams(location.search);
  const id = q.get('car');
  if (!state.picker || !id) return;
  try {
    const e = findEntry(await loadCatalogue(), id);
    if (!e) { state.carNote = 'notFound'; return; }
    const yr = Number(q.get('yr'));
    state.car = { ...e, year: yr >= e.yearFrom && yr <= e.yearTo ? yr : e.yearTo };
  } catch {
    state.carNote = 'loadError';
  }
}

const carSource = { async search(q) { return searchIndex(await loadCatalogue(), q); } };
const carName = (c) => `${c.make} ${c.model}`;

/** The inputs that live in "Use my own numbers" (the fuel price sits outside it, D-095). */
const boxParams = () => PARAMS.filter((p) => BOX_GROUPS.includes(p.group) && !MAIN_KEYS.includes(p.key));

/* ---------------- header ---------------- */

const THEME_ICONS = {
  auto: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="3.5"/><path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4"/></svg>',
  dark: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z"/></svg>',
};

function renderHeader() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.title = `${t('app.name')}: ${t('app.title')}`;

  const lang = $('#lang');
  lang.setAttribute('aria-label', t('lang.label'));
  lang.innerHTML = '';
  for (const l of LANGS) {
    const b = h('button', null, l.toUpperCase());
    b.type = 'button';
    b.setAttribute('aria-pressed', String(l === state.lang));
    b.lang = l;
    b.addEventListener('click', () => { if (l !== state.lang) setLang(l); });
    lang.append(b);
  }

  const cur = $('#cur');
  cur.setAttribute('aria-label', t('currency.label'));
  cur.innerHTML = '';
  for (const c of currencies()) {
    const b = h('button', null, c);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(c === state.currency));
    const fx = country.exchangeRates?.[c];
    if (fx) b.title = fxText('currency.rate', c, fx);
    b.addEventListener('click', () => { if (c !== state.currency) setCurrency(c); });
    cur.append(b);
  }

  const th = $('#theme');
  const paintTheme = () => {
    th.innerHTML = THEME_ICONS[state.theme];
    th.title = `${t('theme.label')}: ${t(`theme.${state.theme}`)}`;
    th.setAttribute('aria-label', th.title);
    if (state.theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = state.theme;
  };
  th.onclick = () => {
    state.theme = { auto: 'light', light: 'dark', dark: 'auto' }[state.theme];
    try { localStorage.setItem('tripcost.theme', state.theme); } catch {}
    paintTheme();
    document.dispatchEvent(new CustomEvent('tripcost:theme', { detail: state.theme }));
  };
  paintTheme();
}

/* ---------------- controls ---------------- */

const GROUPS = {
  trip: { id: 'trip', comp: null },
  car: { id: 'car', comp: null },
  extras: { id: 'extras', comp: 'extras' },
  fuel: { id: 'fuel', comp: 'fuel' },
  tyres: { id: 'tyres', comp: 'tyres' },
  wear: { id: 'wear', comp: 'wear' },
  ownership: { id: 'ownership', comp: null }, // not part of the trip bar (D-008)
};

function onChange(key, value, { reset = false } = {}) {
  state.values[key] = value;
  if (key === 'diy') paintWearRate();
  if (routeNodes[key]) {
    // Typing over a route value keeps it (D-054); its reset button hands the field back to the route.
    if (reset || Math.abs(value - routeNodes[key].value) < 1e-9) state.own.delete(key);
    else state.own.add(key);
  }
  if (key === 'roundTrip') route?.setRoundTrip(value);
  update();
  writeUrl();
}

/** The route's values (or null: route cleared). Fields the user typed over are left alone. */
function onFill(fill) {
  if (fill) {
    if (!preRoute) preRoute = Object.fromEntries(ROUTE_KEYS.map((k) => [k, state.values[k]]));
    for (const k of ROUTE_KEYS) {
      routeNodes[k] = { value: fill[k], source: { kind: 'route', text: '' } };
      if (!state.own.has(k)) state.values[k] = fill[k];
    }
  } else {
    for (const k of ROUTE_KEYS) if (preRoute && !state.own.has(k)) state.values[k] = preRoute[k];
    routeNodes = {};
    state.own.clear();
    preRoute = null;
  }
  routeFill = fill;
  for (const k of ROUTE_KEYS) {
    ctl[k]?.setNode(routeNodes[k] ?? nodes[k]);
    ctl[k]?.set(state.values[k]);
  }
  paintRouteHints();
  update();
  writeUrl();
}

/** Hints that only hold with a route: both legs of an averaged distance, and what the return switch does (D-055). */
function paintRouteHints() {
  const legs = routeFill?.legs;
  const split = legs && legs.backKm != null && Math.abs(legs.outKm - legs.backKm) >= 0.5;
  ctl.distanceKm?.setHint?.(split
    ? t('route.hint.distance', { out: `${num(legs.outKm)} km`, back: `${num(legs.backKm)} km` }) : null);
  ctl.roundTrip?.setHint?.(routeFill ? t('route.hint.roundTrip') : null);
}

function makeControl(key, opts) {
  const p = PARAM[key];
  const v = state.values[key];
  if (p.type === 'bool') return (ctl[key] = toggle(p, v, onChange));
  if (p.type === 'stepper') return (ctl[key] = stepper(p, v, onChange));
  return (ctl[key] = slider(p, routeNodes[key] ?? nodes[key], v, onChange, opts));
}

const groupRate = {};

let carCombo = null;

/** One control group: heading (swatch, title, live rate), description, body. */
function groupSection(g) {
  const sec = h('section', 'group');
  sec.dataset.group = g.id;
  sec.setAttribute('aria-labelledby', `g-${g.id}`);
  const head = h('div', 'group-head');
  const title = h('h2', 'group-title');
  title.id = `g-${g.id}`;
  if (g.comp) {
    const sw = h('span', 'swatch');
    sw.style.setProperty('--c', `var(--c-${g.comp})`);
    title.append(sw);
  }
  title.append(t(`group.${g.id}.title`));
  const rate = h('span', 'group-rate');
  groupRate[g.id] = rate;
  head.append(title, h('span', 'spacer'), rate);
  sec.append(head, h('p', 'group-desc', t(`group.${g.id}.desc`)));

  const body = h('div', 'group-body');
  const pt = powertrainOf(car);
  const keys = PARAMS.filter((p) => p.group === g.id && !p.advanced && !MAIN_KEYS.includes(p.key) && p.powertrains.includes(pt)).map((p) => p.key);

  if (g.id === 'car') {
    renderCar(body);
  } else if (g.id === 'wear') {
    const rates = h('div');
    rates.id = 'wear-rates';
    rates.append(makeControl('workshopRate').el, makeControl('diyRate').el);
    body.append(rates);
    body.append(makeControl('wearPartsPerKm').el);
    const line = h('div', 'calc-line');
    line.id = 'wear-line';
    body.append(line);
    const adv = document.createElement('details');
    adv.className = 'adv';
    adv.append(h('summary', null, t('advanced')));
    adv.append(makeControl('wearLabourHoursPer1000Km').el);
    body.append(adv);
    if (car.wearPending) body.append(h('p', 'note', t('wear.platePending')));
    else if (car.archetype) body.append(h('p', 'note', t('wear.typical')));
    else if (wearNodes(car).status !== 'complete') body.append(h('p', 'note', t('wear.placeholder')));
  } else {
    const multi = ['extras', 'ownership', 'tyres'].includes(g.id);
    if (multi) body.classList.add('two');
    if (g.id === 'trip' && route) body.append(route.el); // persistent: survives every re-render (D-052)
    for (const k of keys) body.append(makeControl(k).el);
    if (g.id === 'ownership') {
      const line = h('p', 'calc-line');
      line.id = 'service-line';
      line.hidden = true;
      body.append(line);
    }
  }
  sec.append(body);
  return sec;
}

/** "Use my own numbers": the sliders behind the car's figures (D-066). */
function ownBox() {
  const box = document.createElement('details');
  box.className = 'ownbox';
  box.open = state.boxOpen;
  box.addEventListener('toggle', () => { state.boxOpen = box.open; });
  const sum = h('summary', 'ownbox-sum');
  const title = h('span', 'ownbox-title', t('own.title'));
  const legend = h('span', 'ownbox-legend');
  legend.id = 'own-legend';
  const changed = h('span', 'ownbox-changed');
  changed.id = 'own-changed';
  sum.append(title, legend, changed);
  const tools = h('div', 'ownbox-tools');
  const reset = h('button', 'btn ownbox-reset', t('own.resetAll'));
  reset.type = 'button';
  reset.id = 'own-reset';
  reset.addEventListener('click', resetBox);
  tools.append(h('p', 'ownbox-intro', t('own.intro')), reset);
  // A group with no input for this powertrain (fuel for an electric car) is left out; the energy
  // inputs come with V6.
  const pt = powertrainOf(car);
  const ids = BOX_GROUPS.filter((id) => PARAMS.some((p) => p.group === id && p.powertrains.includes(pt)));
  box.append(sum, tools, ...ids.map((id) => groupSection(GROUPS[id])));
  return box;
}

/** Every input in the box back to its default. */
function resetBox() {
  for (const p of boxParams()) {
    state.values[p.key] = nodes[p.key].value;
    ctl[p.key]?.set(state.values[p.key]);
  }
  paintWearRate();
  update();
  writeUrl();
}

/**
 * Car group: the picker (behind ?picker=1, D-076), which car the figures are for, the fuel price
 * (always visible, D-095; its default is the reference car's fuel), the DIY switch.
 */
function renderCar(body) {
  carCombo?.destroy();
  carCombo = null;
  body.append(plateField());
  if (state.picker) {
    const row = h('div', 'car-pick');
    carCombo = createCombo({
      id: 'car-q',
      label: t('car.search.label'),
      placeholder: t('car.search.placeholder'),
      source: carSource,
      option: (e) => ({ label: carName(e), sub: `${e.fuels.map((f) => t(`fuel.${f}`)).join(' / ')}, ${e.yearFrom}–${e.yearTo}` }),
      onPick: (e) => { if (state.plate) setPlate(null); state.car = { ...e, year: e.yearTo }; carChanged(); $('#car-yr')?.focus(); },
      onClear: () => { state.car = null; carChanged(); },
      onFocus: () => { loadCatalogue().catch(() => {}); },
      texts: {
        noResults: t('car.noResults'), error: () => t('car.loadError'),
        count: (n) => t('car.count', { n }), clear: t('car.clear'),
      },
    });
    if (state.car) carCombo.setChosen(state.car);
    const yf = h('div', 'car-year');
    const yl = h('label', 'ctl-label', t('car.year'));
    yl.htmlFor = 'car-yr';
    const ys = h('select', 'select');
    ys.id = 'car-yr';
    ys.addEventListener('change', () => { state.car.year = Number(ys.value); carChanged(); });
    yf.append(yl, ys);
    row.append(carCombo.el, yf);
    body.append(row);
  }
  const basis = h('div', 'car-basis');
  basis.id = 'car-basis';
  body.append(basis);
  if (PARAM.fuelPrice.powertrains.includes(powertrainOf(car))) {
    body.append(makeControl('fuelPrice', { field: true, label: t(`fuelPrice.${car.fuel}`) }).el);
  }
  body.append(makeControl('diy').el);
}

/** The year list and the line saying which car the figures are for. */
function paintCar() {
  const ys = $('#car-yr');
  if (ys) {
    ys.innerHTML = '';
    ys.disabled = !state.car;
    if (!state.car) ys.append(h('option', null, '–')); // nothing to choose until a model is picked
    for (const y of state.car ? yearsOf(state.car) : []) {
      const o = h('option', null, String(y));
      o.value = String(y);
      o.selected = y === state.car.year;
      ys.append(o);
    }
  }
  const basis = $('#car-basis');
  if (!basis) return;
  basis.innerHTML = '';
  const line = h('p', 'car-line');
  if (state.plate) {
    const pc = state.plate;
    const kind = pc.powertrain === 'bev' ? t('car.pt.bev')
      : ['hev', 'phev'].includes(pc.powertrain) ? t(`car.pt.${pc.powertrain}.${pc.fuel}`) : t(`fuel.${pc.fuel}`);
    const name = [pc.label, pc.year, kind].filter(Boolean).join(', ');
    line.append(t('car.yours.before'), h('strong', null, name));
    basis.append(line, h('p', 'plate-credit', t('plate.credit'))); // the source credit Vegvesen asked for (D-100)
    if (pc.consumptionPending || pc.electricPending) basis.append(h('p', 'note', t('plate.noConsumption')));
  } else if (state.car) {
    line.append(t('car.yours.before'), h('strong', null, `${carName(state.car)}, ${state.car.year}`));
    basis.append(line, h('p', 'note', t('car.pending')));
  } else {
    const d = car.descriptor;
    line.append(t('car.ref.before'), h('strong', null, t('car.ref', { kind: t(`car.kind.${d.fuel}.${d.body}`), year: d.year })));
    basis.append(line, h('p', 'ctl-hint', t(state.picker ? 'car.ref.pick' : 'car.ref.hint')));
  }
  if (state.carNote) basis.append(h('p', 'note', t(`car.${state.carNote}`)));
}

function carChanged() {
  state.carNote = null;
  paintCar();
  update();
  writeUrl();
}

/* ---------------- plate lookup (D-091, D-099) ---------------- */

// The flag Daniel asked for (D-091): drawn, not an emoji, so it looks the same everywhere.
const NO_FLAG = '<svg viewBox="0 0 22 16" width="22" height="16" aria-hidden="true"><rect width="22" height="16" fill="#ba0c2f"/><path d="M0 8h22M8 0v16" stroke="#fff" stroke-width="4"/><path d="M0 8h22M8 0v16" stroke="#00205b" stroke-width="2"/></svg>';

/** The plate field: flag, plate, look-up button, × back to the reference car, one status line. */
function plateField() {
  const wrap = h('div', 'plate');
  const label = h('label', 'ctl-label', t('plate.label'));
  label.htmlFor = 'plate-in';
  const row = h('div', 'plate-row');
  const field = h('div', 'plate-field');
  const flag = h('span', 'plate-flag');
  flag.innerHTML = NO_FLAG;
  const input = h('input', 'plate-input');
  Object.assign(input, { id: 'plate-in', type: 'text', placeholder: t('plate.placeholder'), value: state.plateInput,
    autocomplete: 'off', spellcheck: false, maxLength: 10, enterKeyHint: 'search' });
  input.setAttribute('autocapitalize', 'characters');
  input.setAttribute('aria-describedby', 'plate-msg');
  input.addEventListener('input', () => { state.plateInput = input.value; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doLookup(); } });
  const clear = h('button', 'plate-clear', '×');
  clear.type = 'button';
  clear.setAttribute('aria-label', t('car.clear'));
  clear.title = t('car.clear');
  clear.hidden = !(state.plate || state.plateInput);
  clear.addEventListener('click', () => {
    state.plateInput = '';
    state.plateNote = null;
    plateAbort?.abort();
    if (state.plate) setPlate(null);
    else { input.value = ''; clear.hidden = true; paintPlateMsg(); }
    $('#plate-in')?.focus();
  });
  input.addEventListener('input', () => { clear.hidden = !(state.plate || input.value); });
  field.append(flag, input, clear);
  const go = h('button', 'btn plate-go', t('plate.go'));
  go.type = 'button';
  go.addEventListener('click', doLookup);
  row.append(field, go);
  const msg = h('p', 'plate-msg');
  msg.id = 'plate-msg';
  msg.setAttribute('role', 'status');
  wrap.append(label, row, msg);
  queueMicrotask(paintPlateMsg);
  return wrap;
}

function paintPlateMsg() {
  const msg = $('#plate-msg');
  if (!msg) return;
  const k = state.plateNote;
  msg.textContent = k ? t(k === 'busy' ? 'plate.busy' : `plate.err.${k}`) : '';
  msg.hidden = !k;
  msg.classList.toggle('busy', k === 'busy');
  $('.plate')?.setAttribute('aria-busy', String(k === 'busy'));
}

let plateAbort = null;
async function doLookup() {
  const raw = $('#plate-in')?.value ?? state.plateInput;
  state.plateInput = raw;
  plateAbort?.abort();
  const ctrl = (plateAbort = new AbortController());
  state.plateNote = 'busy';
  paintPlateMsg();
  let res;
  try {
    res = await lookupPlate(country.plateLookup.url, raw, { signal: ctrl.signal });
  } catch {
    return; // a newer lookup (or ×) took over
  }
  if (ctrl !== plateAbort) return;
  if (res.error) { state.plateNote = res.error; paintPlateMsg(); return; }
  const support = supportOf(res.trim);
  // A car the page cannot price yet (D-070; electric and plug-in outside the preview, EV_PLAN V4):
  // say so, and the figures go back to the reference car.
  const ok = canPrice(support, state.picker);
  state.plateNote = ok ? null : support;
  setPlate(ok ? carFromPlate(res.trim, refCar, gap, arch) : null);
  $('#plate-in')?.focus({ preventScroll: true });
}

/**
 * Switch the car the figures are for. Every input still at its old default moves to the new car's
 * default; inputs the user changed keep their value (as with a route, D-054).
 */
function setPlate(next) {
  if (next) state.car = null; // a looked-up car replaces a picked one
  state.plate = next;
  const old = nodes;
  car = next ?? refCar;
  nodes = defaultNodes(car, country);
  for (const p of PARAMS) {
    if (routeNodes[p.key]) continue;
    const was = old[p.key].value;
    const v = state.values[p.key];
    const same = typeof v === 'number' && typeof was === 'number' ? Math.abs(v - was) < 1e-9 : v === was;
    if (same) state.values[p.key] = nodes[p.key].value;
  }
  renderControls();
  update();
  route?.carChanged?.(); // fuel and length (ferry class) follow the car (CAR_PLAN contracts)
  writeUrl();
}

function renderControls() {
  const root = $('#controls');
  root.innerHTML = '';
  root.append(groupSection(GROUPS.trip), groupSection(GROUPS.car), groupSection(GROUPS.extras), ownBox());
  paintCar();
  paintWearRate();
  paintRouteHints();
}

function paintWearRate() {
  const diy = state.values.diy;
  ctl.workshopRate.el.hidden = diy;
  ctl.diyRate.el.hidden = !diy;
}

/* ---------------- result ---------------- */

let shown = 0; // currently displayed hero value, for the count animation
let raf;
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function tween(el, to) {
  cancelAnimationFrame(raf);
  const from = shown;
  if (reduceMotion.matches || Math.abs(to - from) < 0.5) { shown = to; el.textContent = money(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 260);
    const e = 1 - (1 - k) ** 3;
    shown = from + (to - from) * e;
    el.textContent = money(shown);
    if (k < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  // Guarantee the exact final value even if frames are throttled (background tab, headless).
  clearTimeout(tween.done);
  tween.done = setTimeout(() => { cancelAnimationFrame(raf); shown = to; el.textContent = money(to); }, 320);
}

function renderResultShell() {
  const r = $('#result');
  r.setAttribute('aria-label', t('result.heading'));
  r.innerHTML = `
    <div class="result-top">
      <p class="result-heading"></p>
      <button type="button" class="share-btn" id="share-btn"></button>
    </div>
    <p class="hero" id="hero"></p>
    <p class="thesis" id="thesis"></p>
    <div class="bar" id="bar" role="img"></div>
    <ul class="receipt" id="receipt"></ul>
    <dl class="figures" id="figures"></dl>
    <div class="own">
      <span class="own-label"></span>
      <span class="own-amt" id="own-amt"></span>
      <span class="own-note" id="own-note"></span>
    </div>
    <p class="fx" id="fx"></p>`;
  r.querySelector('.result-heading').textContent = t('result.heading');
  r.querySelector('.own-label').textContent = t('result.withOwnership');
  const sb = r.querySelector('#share-btn');
  sb.innerHTML = `${SHARE_ICON}<span>${t('share.button')}</span>`;
  sb.addEventListener('click', share);
  const fx = country.exchangeRates?.[state.currency];
  r.querySelector('#fx').hidden = !fx;
  if (fx) r.querySelector('#fx').textContent = fxText('result.fx', state.currency, fx);
  shown = 0;
}

const SHARE_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 10V2.5M5 5l3-3 3 3"/><path d="M3 8.5v4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-4"/></svg>';

let last = null; // latest computed result, for sharing

/** Build the share text + card from the latest result and open the share dialog. */
function share() {
  if (!last) return;
  const r = last;
  const km = `${num(r.km)} km`;
  const x = `${num(r.marginal / (r.fuelOnly || 1), 1)}×`;
  let text = t('share.text', { km, total: money(r.marginal), x, fuel: money(r.fuelOnly) });
  if (r.people > 1) text += t('share.perPerson', { n: r.people, pp: money(r.perPerson.marginal) });
  const dir = t(state.values.roundTrip ? 'result.return' : 'result.oneWay');
  const meta = [`${km} ${dir}`];
  if (state.car) meta.unshift(`${carName(state.car)} ${state.car.year}`); // the user's own pick (D-068)
  if (state.plate) meta.unshift([state.plate.label, state.plate.year].filter(Boolean).join(' ')); // their looked-up car, never the plate
  const via = route?.title();
  if (via) meta.unshift(via.length > 48 ? `${via.slice(0, 47)}…` : via);
  if (r.people > 1) meta.push(t('card.each', { pp: money(r.perPerson.marginal), n: r.people }));
  const panelColour = { fuel: '#338ced', tyres: '#e76624', wear: '#00a888', extras: '#d28e05' };
  const thesis = t('result.thesis', { x: '\u0000', fuel: money(r.fuelOnly) }).split('\u0000');
  openShare({
    title: `${t('app.name')}: ${money(r.marginal)}`,
    text,
    url: shareUrl(),
    filename: `tripcost-${Math.round(r.km)}km.png`,
    card: {
      brand: t('app.name'),
      site: location.host + location.pathname.replace(/\/$/, ''),
      heading: t('result.heading'),
      total: money(r.marginal),
      thesis: { strong: `${thesis[0]}${x}`.trim(), rest: thesis[1].trim() },
      parts: COMPONENTS.map((c) => ({
        label: t(`comp.${c}`), amount: money(r.trip[c]), share: r.marginal ? r.trip[c] / r.marginal : 0,
        color: panelColour[c], dark: c === 'extras',
      })),
      meta: meta.join(', '),
    },
    labels: {
      heading: t('share.title'), native: t('share.native'), copy: t('share.copy'), download: t('share.download'),
      close: t('share.close'), copied: t('share.copied'), copyFailed: t('share.copyFailed'), failed: t('share.failed'),
    },
  });
}

function update() {
  const v = state.values;
  const mv = modelValues();
  const r = compute(mv);
  last = r;
  const pk = (x) => moneyPerKm(x);

  // Group headers: live per-km rate of each component
  const setRate = (id, html) => { if (groupRate[id]) groupRate[id].innerHTML = html; };
  setRate('fuel', `<b class="num">${pk(r.perKm.fuel)}</b>/km`);
  setRate('tyres', `<b class="num">${pk(r.perKm.tyres)}</b>/km`);
  setRate('wear', `<b class="num">${pk(r.perKm.wear)}</b>/km`);
  setRate('extras', `<b class="num">${money(r.trip.extras)}</b>`);
  setRate('ownership', `<b class="num">${pk(r.perKm.ownership)}</b>/km`);
  const wl = $('#wear-line');
  if (wl) wl.innerHTML = `= ${t('wear.rateLine', { rate: `<b class="num">${pk(r.perKm.wear)}</b>`, labour: money(r.labourRate) })}`;

  // Hero + thesis: what the pump shows vs what the trip costs
  tween($('#hero'), r.marginal);
  const th = $('#thesis');
  th.hidden = !(r.fuelOnly > 0);
  if (r.fuelOnly > 0) {
    th.innerHTML = '';
    const [before, after] = t('result.thesis', { x: '\u0000', fuel: '\u0001' }).split('\u0000');
    const [mid, end] = after.split('\u0001');
    th.append(before, h('strong', 'num', `${num(r.marginal / r.fuelOnly, 1)}×`), mid, h('span', 'pump num', money(r.fuelOnly)), end);
  }

  // Key figures as labelled values
  const fig = $('#figures');
  fig.innerHTML = '';
  const item = (label, value, note) => {
    const d = h('div');
    const dd = h('dd', null, value);
    if (note) dd.append(h('small', null, note));
    d.append(h('dt', null, label), dd);
    fig.append(d);
  };
  item(t('result.fig.distance'), `${num(r.km)} km`, t(v.roundTrip ? 'result.return' : 'result.oneWay'));
  if (r.people > 1) item(t('result.fig.perPerson'), money(r.perPerson.marginal), t('result.fig.people', { n: r.people }));

  renderBar(r);
  renderReceipt(r);

  // Ownership: beside, never mixed in (D-008). A picked car has no sourced insurance or
  // depreciation, so the figure waits until the user enters both (D-077).
  const ownKnown = !(state.car || state.plate) || changedKeys([PARAM.insurancePerYear, PARAM.depreciationPerYear], nodes, v).length === 2;
  $('#own-amt').hidden = !ownKnown;
  $('#own-amt').textContent = ownKnown ? money(r.total) : '';
  $('#own-note').textContent = ownKnown
    ? t('result.withOwnership.note', { own: money(r.ownership), km: `${num(v.annualKm)} km` })
    : t('result.withOwnership.missing');

  // Time-only service (D-088): one read-only line in the ownership group, at the current rate.
  const sl = $('#service-line');
  if (sl) {
    const perYear = mv.servicePartsPerYear + mv.serviceHoursPerYear * r.labourRate;
    sl.hidden = !(perYear > 0);
    sl.innerHTML = perYear > 0 ? t('own.serviceLine', { amount: `<b class="num">${money(perYear)}</b>` }) : '';
  }

  // "Use my own numbers": the closed box still shows what it holds, as the bar's own legend.
  const legend = $('#own-legend');
  if (legend) {
    legend.innerHTML = '';
    for (const c of ['fuel', 'tyres', 'wear']) {
      const item = h('span', 'lg');
      const sw = h('span', 'swatch');
      sw.style.setProperty('--c', `var(--c-${c})`);
      const val = h('span', 'lg-v');
      val.append(h('b', 'num', pk(r.perKm[c])), '/km');
      item.append(sw, h('span', 'sr-only', `${t(`comp.${c}`)} `), val);
      legend.append(item);
    }
  }
  const n = changedKeys(boxParams(), nodes, v).length;
  const ch = $('#own-changed');
  if (ch) { ch.hidden = n === 0; ch.textContent = t('own.changed', { n }); }
  const rb = $('#own-reset');
  if (rb) rb.disabled = n === 0;

  // Mini bar (mobile)
  const mini = $('#mini');
  mini.innerHTML = `<div><div class="mini-sub">${t('result.total')}</div><div class="mini-amt">${money(r.marginal)}</div></div><div class="mini-sub num">${pk(r.perKm.marginal)}/km</div>`;

  route?.valuesChanged();
}

function renderBar(r) {
  const bar = $('#bar');
  const total = r.marginal || 1;
  bar.innerHTML = '';
  bar.setAttribute('aria-label', `${t('result.breakdown')}: ${COMPONENTS.map((c) => `${t(`comp.${c}`)} ${money(r.trip[c])}`).join(', ')}`);
  const tip = h('div', 'tip');
  tip.hidden = true;
  const width = bar.clientWidth || 380;
  for (const c of COMPONENTS) {
    const val = r.trip[c];
    if (val <= 0) continue;
    const share = val / total;
    const seg = h('div', 'seg-part');
    seg.dataset.comp = c;
    seg.style.setProperty('--c', `var(--p-${c})`);
    seg.style.flex = `${share} 1 0`;
    seg.tabIndex = 0;
    seg.setAttribute('aria-label', `${t(`comp.${c}`)}: ${money(val)}, ${num(share * 100)} %`);
    if (share * width > 40) seg.textContent = `${num(share * 100)}%`;
    const show = () => {
      tip.innerHTML = `<b>${t(`comp.${c}`)}</b>&ensp;${money(val)}&ensp;${num(share * 100)}%`;
      tip.hidden = false;
      tip.style.left = `${seg.offsetLeft + seg.offsetWidth / 2}px`;
      bar.querySelectorAll('.seg-part').forEach((s) => s.classList.toggle('dim', s !== seg));
    };
    const hide = () => { tip.hidden = true; bar.querySelectorAll('.seg-part').forEach((s) => s.classList.remove('dim')); };
    seg.addEventListener('pointerenter', show);
    seg.addEventListener('pointerleave', hide);
    seg.addEventListener('focus', show);
    seg.addEventListener('blur', hide);
    bar.append(seg);
  }
  bar.append(tip);
}

function renderReceipt(r) {
  const ul = $('#receipt');
  ul.innerHTML = '';
  const placeholder = wearNodes(car).status !== 'complete';
  // A looked-up car's stand-in figures (D-099): "estimate pending", never shown as its own.
  const pending = { wear: !!car.wearPending, fuel: !!car.consumptionPending };
  // An archetype's figures (D-071): typical for a car of this powertrain and weight, not this car's own.
  const typical = { wear: !!car.archetype && !car.wearPending, tyres: !!car.archetype?.tyresFromBand };
  for (const c of COMPONENTS) {
    const li = h('li', r.trip[c] > 0 ? null : 'zero');
    const sw = h('span', 'swatch');
    sw.style.setProperty('--c', `var(--p-${c})`);
    const name = h('span', 'name', t(`comp.${c}`));
    if (pending[c]) name.append(h('span', 'tag', t('tag.pending')));
    else if (typical[c]) name.append(h('span', 'tag', t('tag.typical')));
    else if (c === 'wear' && placeholder) name.append(h('span', 'tag', t('kind.placeholder')));
    const pk = h('span', 'pk', c === 'extras' ? '' : `${moneyPerKm(r.perKm[c])}/km`);
    li.append(sw, name, h('span', 'lead'), pk, h('span', 'amt', money(r.trip[c])));
    ul.append(li);
    // What the extras are made of (D-062); zero rows left out.
    if (c === 'extras' && r.trip.extras > 0) {
      for (const k of ['tolls', 'ferries', 'parking']) {
        const v = state.values[k] || 0;
        if (v <= 0) continue;
        const sub = h('li', 'sub');
        sub.append(h('span'), h('span', 'name', t(`param.${k}`)), h('span', 'lead'), h('span', 'pk'), h('span', 'amt', money(v)));
        ul.append(sub);
      }
    }
  }
  const tot = h('li', 'total');
  tot.append(h('span'), h('span', 'name', t('result.total')), h('span', 'lead'), h('span', 'pk', `${moneyPerKm(r.perKm.marginal)}/km`), h('span', 'amt', money(r.marginal)));
  ul.append(tot);
}

/* ---------------- mobile mini bar ---------------- */

let io;
function watchHero() {
  io?.disconnect();
  const mini = $('#mini');
  io = new IntersectionObserver(([e]) => mini.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 });
  io.observe($('#result'));
}

function renderAll() {
  renderHeader();
  renderControls();
  renderResultShell();
  update();
  watchHero();
}

let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(update, 120); });

init().catch((err) => {
  console.error(err);
  document.querySelector('#controls').textContent = `Could not load data: ${err.message}. Serve the folder over http (python3 -m http.server).`;
});
