import { receipt } from '../model/receipt.js';
import { PARAMS, PARAM, defaultNodes, seasonNodes, wearNodes, serviceInputs, powertrainOf } from '../model/defaults.js';
import { t, loadStrings, setLocale, money, moneyPerKm, num } from './format.js';
import { openShare } from './share.js';
import {
  sharePayload, thesisParts, totalText, totalLabel, rateText, missingParts, miniData, isGroup, leadAmount, leadText,
  headingText, peopleText, otherLine, basisName,
} from './receiptview.js';
import { slider, toggle, stepper, choice, segmented } from './controls.js';
import { valuesFromQuery, writeValues, changedKeys, pickFromQuery, writePick, carOfQuery, NO_CAR } from './urlstate.js';
import { createSelector } from './selector.js';
import { findEntry, modelKey, yearsIn, pickerVersions, carFromVersion, blankCar } from '../model/car.js';
import { createRoute } from './route.js';
import { ROUTE_KEYS, readRouteQuery, osloWallToDate, legKmOf, sailedPerWay, waitLine } from './routeview.js';
import { supportOf, canPrice, carFromPlate, decodePc } from '../model/plate.js';
import { makeFileFor } from '../model/depreciation.js';
import { lookupPlate } from './plate.js';
import { asset, PAGE_LANGS, pagePath, siteName } from './paths.js';
import { countPage, countEvent } from './count.js';

const CAR_URL = asset('data/cars/passat_b6_bkc.json'); // the reference car: never named in the UI (D-068)
const CATALOGUE_URL = asset('data/catalogue/index.json'); // built from RDW open data (EV_PLAN V3)
const MAKE_URL = (file) => asset(`data/catalogue/makes/${file}`); // one file per make, loaded when chosen
const GAP_URL = asset('data/catalogue/gap.json'); // a looked-up car's real-world gap (D-101)
// Archetype wear and tyre tables for cars without their own table (EV_PLAN V5, D-122 to D-124).
const ARCH_URLS = ['classes', 'chassis', 'powertrain'].map((f) => asset(`data/archetypes/${f}.json`));
const DEP_URL = asset('data/depreciation.json'); // what a car loses in value per year (D-163)
const BOX_GROUPS = ['fuel', 'energy', 'tyres', 'wear', 'ownership']; // inside "Use my own numbers" (D-066)
// Always visible under the car, though their group is in the box: the prices (D-095, D-129) and the
// plain electric choices (D-130).
const PRICE_KEYS = ['fuelPrice', 'elHome', 'elFast'];
const CHOICE_KEYS = ['season', 'plugIn'];
const MAIN_KEYS = [...PRICE_KEYS, ...CHOICE_KEYS, 'destCharge'];

const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const state = {
  lang: 'en', values: {}, theme: 'auto', currency: 'NOK', own: new Set(),
  // The selector's pick as far as it is chosen (D-128): { id, year, v } (index id, year, version id).
  // `car` below is the picked version's car once a version is chosen; no car (blank) before that.
  pick: null,
  carNote: null, // 'notFound' | 'loadError' for a shared car link that could not be resolved
  plate: null, // the car looked up by plate (src/model/plate.js), or null (D-099)
  plateInput: '', // what the user typed; memory only, never stored or linked (D-091)
  plateNote: null, // 'busy' or a plate.err.* key
  boxOpen: false,
  seasonChosen: false, // the user (or a link's `season` key) chose the season; else it follows the date (D-106)
  // What the trip's total counts (D-139, D-156): 'expenses' (energy and fees) or 'withWear'; null until
  // the user (or a link) chooses, then the default follows the people: a group starts on expenses only,
  // a solo trip on with tyres and wear (D-008). A choice stays. Link key `basis=wear|expenses` (D-157).
  basis: null,
};
// refCar: the reference car, only for links made before D-135. noCar: no car chosen yet, every car
// figure empty (D-135). car: the car the figures are for (noCar, refCar, state.plate or a picked version).
// dep: the depreciation curves with this year's date (D-163).
let refCar, noCar, car, country, nodes, gap, arch, dep;
const ctl = {}; // key -> control API

// Route planner (R3). `route` owns From/To, the plan and the map; the app owns the values.
// routeNodes: 'From route' nodes for distance/tolls/ferries while a route is set (D-054).
// state.own: route fields the user typed over; they keep the typed value until reset.
// preRoute: the values from before the route, restored when it is cleared.
let route;
let routeNodes = {};
let routeFill = null;
let preRoute = null;
// The way out's departure while a route is set: it decides the season of electric driving for the
// whole trip (D-106, D-131). null = today.
let tripDate = null;
const seasonCtx = () => ({ date: tripDate ?? undefined });
/** The car's nodes: the season the user chose, else the trip date's (D-105, D-106). */
const nodesFor = (c) => seasonNodes(c, country, state.seasonChosen ? state.values.season : null, seasonCtx());

/* ---------------- boot ---------------- */

/**
 * The page's language is its path (Tursum T9): `/` Bokmål, `/en/`, `/es/`; scripts/pages.mjs writes it
 * into `<html lang>`. An explicit path wins: neither a link's `lang` key nor the browser's language
 * changes it (an old `?lang=en|es` link at `/` is sent to its page before this runs, in the HTML).
 */
function pickLang() {
  const page = document.documentElement.lang;
  return PAGE_LANGS.includes(page) ? page : 'nb';
}

/**
 * The language the visitor prefers: the one they last picked here, else the browser's. When it is not
 * the page's, the header offers that page in one small link instead of redirecting (renderLangHint).
 */
function preferredLang() {
  try { const s = localStorage.getItem('tripcost.lang'); if (PAGE_LANGS.includes(s)) return s; } catch {}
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

/**
 * The link's car (D-135): a shared looked-up car (D-102), rebuilt from the link with no lookup and
 * no plate; a link from before D-135 without a car keeps the reference car it was made with (and so
 * does a plate link that can no longer be read, as before); otherwise no car yet. A picked car is
 * read by readCarLink. `picker=1` is ignored (D-128).
 */
async function readUrl() {
  const q = new URLSearchParams(location.search);
  const kind = carOfQuery(q);
  const pc = kind === 'plate' ? decodePc(q.get('pc')) : null;
  state.plate = pc && canPrice(supportOf(pc)) ? await plateCar(pc) : null;
  car = state.plate ?? (kind === 'reference' || kind === 'plate' ? refCar : noCar);
}

/** The link's values, once the car is known; the chosen season sets the electricity use (D-105). */
function readValues() {
  const q = new URLSearchParams(location.search);
  // A route link's departure is the season's date before the route is planned, so its `season` key
  // is read against the default it was written against.
  const dep = readRouteQuery(q)?.dep;
  tripDate = dep ? osloWallToDate(dep) : null;
  const season = valuesFromQuery(q, PARAMS, defaultNodes(car, country, seasonCtx()), car).season;
  state.seasonChosen = q.has('season') && season != null;
  nodes = seasonNodes(car, country, state.seasonChosen ? season : null, seasonCtx());
  state.values = valuesFromQuery(q, PARAMS, nodes, car);
  // A link that carries own numbers opens the box, so the reader sees what was changed (D-081).
  state.boxOpen = changedKeys(boxParams(), nodes, state.values).length > 0;
  for (const k of (q.get('own') || '').split(',')) if (ROUTE_KEYS.includes(k)) state.own.add(k);
  state.basis = { wear: 'withWear', expenses: 'expenses' }[q.get('basis')] ?? null;
}

/**
 * Query string of the current state. Values stay in the base currency whatever is displayed.
 * privatePlaces: a shared link names no street address, only its town (T8; routeview.js publicLabel).
 */
function stateQuery({ privatePlaces = false } = {}) {
  const q = new URLSearchParams();
  q.set('lang', state.lang);
  if (state.currency !== country.currency) q.set('cur', state.currency);
  if (state.plate) q.set('pc', state.plate.pc);
  else if (state.pick) writePick(q, state.pick);
  else if (car === noCar) q.set('car', NO_CAR); // a reload stays empty, not the reference car (D-135)
  writeValues(q, PARAMS, nodes, state.values);
  if (basisOf() !== defaultBasis()) q.set('basis', basisOf() === 'withWear' ? 'wear' : 'expenses');
  if (route?.active()) {
    route.writeQuery(q, { privatePlaces });
    if (state.own.size) q.set('own', [...state.own].join(','));
  }
  return q;
}
/** Model inputs: the user's values plus the time-only service of the car's table (D-088). Not a slider or URL key. */
const modelValues = () => ({
  ...state.values,
  powertrain: powertrainOf(car), // the energy path (EV_PLAN V1); 'ice' for the reference car and no car
  // A route's way out and way back, so each leg spends its own battery (D-131); a typed distance drops them.
  legKm: state.own.has('distanceKm') ? null : legKmOf(routeFill?.legs),
  ...serviceInputs(car),
});
// The language's own page (T9): a switch in the menu moves the address to /en/, /es/ or /.
const shareUrl = (opts) => `${location.origin}${pagePath(state.lang)}?${stateQuery(opts)}`;

let urlTimer;
function writeUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(commitUrl, 250);
}
function commitUrl() {
  clearTimeout(urlTimer);
  history.replaceState(null, '', `${pagePath(state.lang)}?${stateQuery()}`);
  renderLangHint(); // its link carries the trip too
}

/** A JSON file of the page's own data; a missing file is an error, not an HTML page parsed as JSON. */
const getJson = (u) => fetch(u).then((r) => {
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.json();
});

let carData = null;
/**
 * The archetype tables, the real-world gap and the depreciation curves (~0.5 MB): only a picked or looked-up car needs them,
 * so they stay off the first paint (Tursum T6, audit A11) and load on first use: a link with such a
 * car, the selector, a plate lookup. A failed load can be tried again.
 */
const loadCarData = () => (carData ??= Promise.all([GAP_URL, DEP_URL, ...ARCH_URLS].map(getJson))
  .then(([g, curves, classes, chassis, powertrain]) => {
    gap = g;
    arch = { classes, chassis, powertrain };
    dep = { curves, classes, thisYear: new Date().getFullYear() };
  })
  .catch((err) => { carData = null; throw err; }));

/** The intro's text as soon as the strings are in, before the data (T6). */
function paintIntro() {
  document.querySelectorAll('.intro [data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
}

/**
 * First paint (T6, A11): the language's strings, the reference car's structure (the blank car is
 * built from it) and the country's prices, fetched together; the archetype data only when the link
 * carries a picked or looked-up car. Then the inputs render; route data loads on first use (route.js).
 */
async function init() {
  state.lang = pickLang();
  const kind = carOfQuery(new URLSearchParams(location.search));
  [refCar, country] = await Promise.all([
    getJson(CAR_URL), getJson(asset(`data/countries/${'no'}.json`)),
    loadStrings(state.lang).then(paintIntro),
    kind === 'plate' || kind === 'pick' ? loadCarData() : null,
  ]);
  noCar = blankCar(refCar);
  car = noCar;
  state.currency = pickCurrency();
  await readUrl();
  await readCarLink();
  readValues();
  try { state.theme = localStorage.getItem('tripcost.theme') || 'auto'; } catch {}
  route = createRoute({ car, getCar: () => car, getValues: modelValues, getContext: () => ({ energyMissing: energyMissing(), noCar: noResult(), basis: basisOf() }), onFill, onChange: writeUrl, onOneWay });
  const q = new URLSearchParams(location.search);
  wireSettings();
  // Start over (D-161) leaves for the clean page; the trip is in the address first, so Back brings it back.
  $('#start-over').addEventListener('click', commitUrl);
  $('#brand').addEventListener('click', commitUrl); // to the source code on GitHub
  await setLang(state.lang);
  $('#controls').removeAttribute('aria-busy');
  countPage(); // off until T11 (count.js); the path only, never the query
  // A shared route link: clearing it later goes back to the defaults, not to the link's numbers.
  if (route.readQuery(q)) preRoute = Object.fromEntries(ROUTE_KEYS.map((k) => [k, nodes[k].value]));
}

// When even the strings failed, the boot message has nothing to read from: these three lines are
// the only text outside src/i18n (keep them in step with boot.error / route.retry there).
const BOOT_FALLBACK = {
  en: ['The calculator could not load. Check your connection.', 'Try again'],
  nb: ['Kalkulatoren kunne ikke lastes. Sjekk tilkoblingen.', 'Prøv igjen'],
  es: ['No se pudo cargar la calculadora. Comprueba la conexión.', 'Reintentar'],
};

/** A failed first load (T6, A11): one plain message and a retry, never server setup text. */
function bootFailed(err) {
  console.error(err);
  const box = $('#controls');
  const has = (k) => t(k) !== k;
  const [text, again] = has('boot.error') && has('route.retry')
    ? [t('boot.error'), t('route.retry')] : BOOT_FALLBACK[state.lang] ?? BOOT_FALLBACK.en;
  const msg = h('p', 'msg boot-msg');
  msg.dataset.tone = 'error';
  msg.setAttribute('role', 'alert');
  const btn = h('button', 'btn', again);
  btn.type = 'button';
  btn.addEventListener('click', () => {
    // Nothing is built before the inputs render, so the boot can simply run again; a later
    // failure (rare) reloads the page, which keeps the link and so the trip.
    if (route) { location.reload(); return; }
    box.replaceChildren(bootSkeleton());
    box.setAttribute('aria-busy', 'true');
    init().catch(bootFailed);
  });
  msg.append(h('span', null, text), btn);
  box.replaceChildren(msg);
  box.removeAttribute('aria-busy');
}

/** The grey blocks shown while the first data loads (index.html has the same). */
function bootSkeleton() {
  const sk = h('div', 'boot-skel');
  sk.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) sk.append(h('span'));
  return sk;
}

/** chosen: the visitor picked it (menu or hint), so it is remembered as their language. */
async function setLang(lang, { chosen = false } = {}) {
  state.lang = lang;
  if (chosen) try { localStorage.setItem('tripcost.lang', lang); } catch {}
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
const makeFiles = new Map();
/** One make's models, years and versions, fetched once when the make is chosen. */
const loadMake = (file) => {
  if (!makeFiles.has(file)) {
    makeFiles.set(file, fetch(MAKE_URL(file)).then((r) => {
      if (!r.ok) throw new Error(`make ${r.status}`);
      return r.json();
    }));
    makeFiles.get(file).catch(() => makeFiles.delete(file)); // a failed load can be tried again
  }
  return makeFiles.get(file);
};

/** A picked version → the car the figures are for (D-113, D-116, D-118; archetype wear, V5). */
const versionCar = (entry, year, version) =>
  carFromVersion(version, { make: entry.make, model: entry.model, year, id: version.v }, refCar, gap, arch, dep);

const PRICE_WAIT = 4000; // ms: a slow catalogue must not hold up a looked-up car
/**
 * A looked-up car, or a shared one (D-102). The register has no price as new, so its make's catalogue
 * file supplies it for the depreciation (D-163); without the file the estimate is the size class's.
 */
async function plateCar(trim) {
  const makeData = await Promise.race([
    loadCatalogue().then((index) => { const f = makeFileFor(trim.make, index); return f ? loadMake(f) : null; }).catch(() => null),
    new Promise((r) => { setTimeout(r, PRICE_WAIT, null); }),
  ]);
  return carFromPlate(trim, refCar, gap, arch, { ...dep, makeData });
}

/**
 * A shared link's `car`/`yr`/`v` (D-128): resolved against the catalogue. A missing model gives no
 * car with a note; a missing year or version leaves that step to choose. A plate link wins.
 */
async function readCarLink() {
  const p = pickFromQuery(new URLSearchParams(location.search));
  if (!p || p.id === NO_CAR || state.plate) return;
  try {
    const [index] = await Promise.all([loadCatalogue(), loadCarData()]);
    const entry = findEntry(index, p.id);
    if (!entry) { state.carNote = 'notFound'; return; }
    const data = await loadMake(entry.makeFile);
    const year = yearsIn(data, modelKey(entry)).includes(p.year) ? p.year : null;
    const list = year ? pickerVersions(data, modelKey(entry), year) : [];
    const version = list.length === 1 ? list[0] : list.find((v) => v.v === p.v) ?? null;
    state.pick = { id: entry.id, year, v: version?.v ?? null };
    selInitial = { entry, year, v: version?.v ?? null };
    if (version) car = versionCar(entry, year, version);
  } catch {
    state.carNote = 'loadError';
  }
}

/** The inputs that live in "Use my own numbers" (the fuel price sits outside it, D-095). */
const boxParams = () => PARAMS.filter((p) => BOX_GROUPS.includes(p.group) && !MAIN_KEYS.includes(p.key));

/* ---------------- header ---------------- */

const THEME_ICONS = {
  auto: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="3.5"/><path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4"/></svg>',
  dark: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z"/></svg>',
};

const SETTINGS_ICON = '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 6h8M15 6h2M3 14h2M9 14h8"/><circle cx="13" cy="6" r="2"/><circle cx="7" cy="14" r="2"/></svg>';
const MENU_LANGS = ['nb', 'en', 'es']; // Bokmål first (D-138); the language's own name on each button

/** A segmented row of toggle buttons in the settings menu. */
function menuSeg(el, items, current, pick) {
  el.innerHTML = '';
  for (const it of items) {
    const b = h('button', null, it.label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(it.value === current));
    if (it.lang) b.lang = it.lang;
    if (it.icon) b.insertAdjacentHTML('afterbegin', it.icon);
    if (it.title) b.title = it.title;
    b.addEventListener('click', () => { if (it.value !== current) pick(it.value); });
    el.append(b);
  }
}

/** Theme into the page (and the map, through the event). */
function paintTheme() {
  if (state.theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
}

function renderHeader() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.title = t('page.title'); // the same title scripts/pages.mjs writes into the page's HTML
  // A pick inside the open menu rebuilds its buttons: focus goes back to the new pressed one.
  const refocus = document.activeElement?.closest?.('.settings-panel .seg')?.id ?? null;

  $('#lang-l').textContent = t('lang.label');
  menuSeg($('#lang'), MENU_LANGS.map((l) => ({ value: l, label: t(`lang.name.${l}`), lang: l })), state.lang, (l) => setLang(l, { chosen: true }));
  renderLangHint();
  $('#cur-l').textContent = t('currency.label');
  menuSeg($('#cur'), currencies().map((c) => {
    const fx = country.exchangeRates?.[c];
    return { value: c, label: c, title: fx ? fxText('currency.rate', c, fx) : undefined };
  }), state.currency, setCurrency);
  $('#theme-l').textContent = t('theme.label');
  const pickTheme = (th) => {
    state.theme = th;
    try { localStorage.setItem('tripcost.theme', th); } catch {}
    paintTheme();
    renderHeader();
    document.dispatchEvent(new CustomEvent('tripcost:theme', { detail: th }));
  };
  menuSeg($('#theme'), ['auto', 'light', 'dark'].map((th) => ({ value: th, label: t(`theme.${th}`), icon: THEME_ICONS[th] })), state.theme, pickTheme);
  paintTheme();

  const over = $('#start-over');
  over.href = pagePath(state.lang); // no query: a first visit, no route and no car (D-135)
  over.title = t('startOver.title');

  // The button says what is set (language and currency), so the menu needs opening only to change it.
  const btn = $('#settings-btn');
  btn.innerHTML = `${SETTINGS_ICON}<span class="sr-only">${t('settings.label')}: </span><span class="settings-now" lang="${state.lang}">${state.lang.toUpperCase()}</span> <span class="settings-now">${state.currency}</span>`;
  btn.title = t('settings.label');
  if (refocus) $(`#${refocus} [aria-pressed="true"]`)?.focus();
}

/**
 * The page in the visitor's own language, as one small link in the header, never a redirect (T9):
 * a real link to that page with the trip's query; a plain click switches in place.
 */
function renderLangHint() {
  const a = $('#lang-hint');
  if (!a) return;
  const want = preferredLang();
  a.hidden = want === state.lang;
  if (a.hidden) return;
  a.textContent = t(`lang.name.${want}`);
  a.lang = want;
  a.hreflang = want;
  const q = stateQuery();
  q.set('lang', want);
  a.href = `${pagePath(want)}?${q}`;
  a.onclick = (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab follows the link
    e.preventDefault();
    setLang(want, { chosen: true });
  };
}

/** Open and close the settings menu: the button, Escape, a click or focus outside (wired once). */
function wireSettings() {
  const btn = $('#settings-btn');
  const panel = $('#settings');
  const wrap = btn.parentElement;
  const set = (open, { focusBtn = false } = {}) => {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (!open && focusBtn) btn.focus();
  };
  btn.addEventListener('click', () => set(panel.hidden));
  wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { e.stopPropagation(); set(false, { focusBtn: true }); } });
  document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !wrap.contains(e.target)) set(false); });
  wrap.addEventListener('focusout', (e) => { if (!panel.hidden && e.relatedTarget && !wrap.contains(e.relatedTarget)) set(false); });
}

/* ---------------- controls ---------------- */

const GROUPS = {
  trip: { id: 'trip', comp: null },
  car: { id: 'car', comp: null },
  extras: { id: 'extras', comp: 'extras' },
  fuel: { id: 'fuel', comp: 'fuel' },
  energy: { id: 'energy', comp: 'fuel' }, // electricity feeds the same slice as fuel (D-130)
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
  if (key === 'roundTrip') {
    route?.setRoundTrip(value);
    if (ctl.destCharge) ctl.destCharge.el.hidden = !value; // it changes only the way back (D-130)
  }
  if (key === 'season') {
    state.seasonChosen = true;
    seasonChanged(value);
  }
  update();
  writeUrl();
}

/** "One way only" after a failed way back (T6, A10): the return switch goes off, as if clicked. */
function onOneWay() {
  ctl.roundTrip?.set(false);
  onChange('roundTrip', false);
}

/** The route's values (or null: route cleared). Fields the user typed over are left alone. */
function onFill(fill) {
  if (fill && !routeFill) countEvent('route'); // a route planned (D-141: the event, never the places)
  dateChanged(fill?.departure ?? null);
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
  // The distance is driven km; a route with ferries also says how far it sails (D-145).
  const km = (x) => `${num(x)} km`;
  const sailed = routeFill?.sailed;
  const ferry = routeFill ? sailedPerWay(routeFill) : 0;
  let hint = null;
  if (split) {
    const out = km(legs.outKm);
    const back = km(legs.backKm);
    hint = ferry >= 0.05
      ? t('route.hint.distanceFerry', { out, back, ferryOut: km(sailed.outKm), ferryBack: km(sailed.backKm) })
      : t('route.hint.distance', { out, back });
  } else if (ferry >= 0.05) {
    hint = t('route.km.split', { road: km(routeFill.distanceKm), ferry: km(ferry) });
  }
  // No route: the hint says the distance can be typed (T7); with a route, it is the route's.
  ctl.distanceKm?.setHint?.(hint ?? (routeFill ? '' : null));
  ctl.roundTrip?.setHint?.(routeFill ? t('route.hint.roundTrip') : null);
}

/**
 * The season in force moves the electricity use (D-105): its default follows the season, and so
 * does its value unless the user typed their own. No re-render, so focus stays on the switch.
 */
function seasonChanged(season) {
  const was = nodes.kwh100.value;
  nodes = seasonNodes(car, country, season, seasonCtx());
  if (sameValue(state.values.kwh100, was)) state.values.kwh100 = nodes.kwh100.value;
  ctl.kwh100?.setNode(nodes.kwh100);
  ctl.kwh100?.set(state.values.kwh100);
}

/**
 * The trip date moved (a route's departure; null: no route, today). A season the user did not
 * choose follows it (D-106), and so does the electricity use unless typed. One season per trip,
 * from the way out (D-131). The caller updates the result.
 */
function dateChanged(date) {
  const next = date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
  if ((next?.getTime() ?? null) === (tripDate?.getTime() ?? null)) return;
  tripDate = next;
  const old = nodes;
  nodes = nodesFor(car);
  if (!state.seasonChosen && sameValue(state.values.season, old.season.value)) state.values.season = nodes.season.value;
  if (sameValue(state.values.kwh100, old.kwh100.value)) state.values.kwh100 = nodes.kwh100.value;
  ctl.season?.set(state.values.season);
  ctl.kwh100?.setNode(nodes.kwh100);
  ctl.kwh100?.set(state.values.kwh100);
}

const sameValue = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b);

function makeControl(key, opts) {
  const p = PARAM[key];
  const v = state.values[key];
  if (p.type === 'bool') return (ctl[key] = toggle(p, v, onChange));
  if (p.type === 'choice') return (ctl[key] = choice(p, v, onChange));
  if (p.type === 'stepper') return (ctl[key] = stepper(p, v, onChange));
  return (ctl[key] = slider(p, routeNodes[key] ?? nodes[key], v, onChange, opts));
}

const groupRate = {};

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
  sec.append(head);
  if (g.id !== 'extras') sec.append(h('p', 'group-desc', t(`group.${g.id}.desc`))); // its title says it all (D-167)

  const body = h('div', 'group-body');
  const pt = powertrainOf(car);
  const keys = PARAMS.filter((p) => p.group === g.id && !p.advanced && !MAIN_KEYS.includes(p.key) && p.powertrains.includes(pt)).map((p) => p.key);

  if (g.id === 'car') {
    renderCar(body);
  } else if (g.id === 'wear') {
    const rates = h('div');
    rates.id = 'wear-rates';
    rates.append(makeControl('workshopRate').el, makeControl('diyRate').el);
    body.append(makeControl('diy').el, rates); // the switch picks which rate shows (D-167)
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
    else if (car !== noCar && wearNodes(car).status !== 'complete') body.append(h('p', 'note', t('wear.placeholder')));
  } else {
    const multi = ['extras', 'ownership', 'tyres'].includes(g.id);
    if (multi) body.classList.add('two');
    if (g.id === 'trip' && route) body.append(route.el); // persistent: survives every re-render (D-052)
    for (const k of keys) body.append(makeControl(k).el);
    // Phone-first order (T7, A13/A15): From/To, distance (typed, or filled by the route), return,
    // people and the car come before the map and the route cards.
    if (g.id === 'trip') body.append(carRow());
    if (g.id === 'trip' && route) body.append(route.detailEl);
    const adv = PARAMS.filter((p) => p.group === g.id && p.advanced && p.powertrains.includes(pt));
    if (adv.length) {
      const box = document.createElement('details');
      box.className = 'adv';
      box.append(h('summary', null, t('advanced')), ...adv.map((p) => makeControl(p.key).el));
      body.append(box);
    }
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
  tools.append(reset);
  // A group with no input in the box for this powertrain (fuel for an electric car, electricity
  // for a petrol car) is left out.
  const pt = powertrainOf(car);
  const ids = BOX_GROUPS.filter((id) => PARAMS.some((p) => p.group === id && !MAIN_KEYS.includes(p.key) && p.powertrains.includes(pt)));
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
 * Car group: the plate field, the make/model selector folded under it (D-128), which car the
 * figures are for, the plain electric choices (D-130), the prices (always visible, D-095, D-129),
 * destination charging (with a return trip).
 */
let carSec = null; // the Car group stays attached across re-renders (the selector keeps focus and type-ahead)
let carLang = null;
let plateSlot = null;
let carRest = null;

/** The Car group: built once per language; later renders refill only the plate slot and the rest. */
function carSection() {
  if (carSec && carLang === state.lang) { fillCar(); return carSec; }
  carLang = state.lang;
  carSec = groupSection(GROUPS.car);
  return carSec;
}

function renderCar(body) {
  plateSlot = h('div');
  carRest = h('div', 'car-rest');
  body.append(plateSlot, selectorBox(), carRest);
  fillCar();
}

function fillCar() {
  plateSlot.replaceChildren(plateField());
  carRest.replaceChildren();
  const body = carRest;
  const pt = powertrainOf(car);
  const basis = h('div', 'car-basis');
  basis.id = 'car-basis';
  body.append(basis);
  const has = (k) => PARAM[k].powertrains.includes(pt);
  const choices = CHOICE_KEYS.filter(has);
  if (choices.length) {
    const row = h('div', 'car-choices');
    for (const k of choices) row.append(makeControl(k).el);
    body.append(row);
  }
  const prices = PRICE_KEYS.filter(has);
  if (prices.length) {
    const row = h('div', 'car-prices');
    for (const k of prices) row.append(makeControl(k, { field: true, label: k === 'fuelPrice' ? t(`fuelPrice.${car.fuel}`) : undefined }).el);
    body.append(row);
  }
  if (has('destCharge')) {
    body.append(makeControl('destCharge').el);
    ctl.destCharge.el.hidden = !state.values.roundTrip;
  }
}

/* The selector and its fold-out live across re-renders (like the route block), so a pick keeps
   focus and its loaded lists; they are rebuilt only when the language changes. */
let selBox = null;
let selector = null;
let selLang = null;
let selInitial = null; // a shared link's pick, for the first build

/** Words for version labels in the current language (car.js versionLabel). */
const versionWords = () => ({
  petrol: t('ver.petrol'), diesel: t('ver.diesel'), electric: t('ver.electric'), hybrid: t('ver.hybrid'),
  phev: t('ver.phev'), hp: t('ver.hp'), kmElectric: t('ver.kmElectric'),
  body: Object.fromEntries(['estate', 'hatchback', 'saloon', 'mpv', 'coupe', 'convertible', 'suv', 'pickup', 'van']
    .map((b) => [b, t(`ver.body.${b}`)]).concat([['other', '']])),
});

function selectorBox() {
  if (selBox && selLang === state.lang) return selBox;
  const open = selBox ? selBox.open : !!state.pick;
  selector?.destroy();
  selBox = document.createElement('details');
  selBox.className = 'car-sel';
  selBox.open = open;
  selBox.append(h('summary', null, t('car.sel.open')));
  selector = createSelector({
    texts: {
      make: t('car.make'), makePlaceholder: t('car.make.placeholder'), model: t('car.model'), year: t('car.year'),
      version: t('car.version'), choose: t('car.choose'), noFigure: t('car.ver.noFigure'),
      noResults: t('car.noResults'), loadError: t('car.loadError'), count: (n) => t('car.count', { n }), clear: t('car.clear'),
    },
    words: versionWords(),
    // A version's car needs the archetype data (T6: loaded on first use): it comes with the make.
    loadIndex: () => { loadCarData().catch(() => {}); return loadCatalogue(); },
    loadMake: (file) => Promise.all([loadMake(file), loadCarData()]).then(([d]) => d),
    initial: selInitial,
    onChange: onSelect,
  });
  selBox.append(selector.el);
  selLang = state.lang;
  return selBox;
}

/** The selector moved: a chosen version gives its car; anything less, no car (D-128, D-135). */
function onSelect(sel) {
  state.carNote = null;
  state.plateInput = '';
  state.plateNote = null;
  plateAbort?.abort();
  state.plate = null;
  state.pick = sel?.entry ? { id: sel.entry.id, year: sel.year, v: sel.version?.v ?? null } : null;
  selInitial = sel?.entry ? { entry: sel.entry, year: sel.year, v: sel.version?.v ?? null } : null;
  const next = sel?.version ? versionCar(sel.entry, sel.year, sel.version) : null;
  // Still no car, or an old link's reference car (a step before the version): repaint the line
  // only. A re-render would detach the focused select and reset its type-ahead.
  if (!next && (car === noCar || car === refCar)) { paintCar(); paintPlateMsg(); writeUrl(); return; }
  setCar(next);
}

/** "electric", "petrol hybrid", "plug-in hybrid, diesel", "diesel" … for the car line. */
const kindOf = (c) => (c.powertrain === 'bev' ? t('car.pt.bev')
  : ['hev', 'phev'].includes(c.powertrain) ? t(`car.pt.${c.powertrain}.${c.fuel}`) : t(`fuel.${c.fuel}`));

/**
 * The energy input a missing official figure leaves at a stand-in or at 0 (D-115), while the user
 * has not set it (D-134): { key, kind } or null. kind: 'electric' (a BEV's electricity is not
 * counted), 'other' (the battery is left out), 'fuel' (fuel uses the reference car's figure).
 */
function pendingFigure() {
  if (!(car.consumptionPending || car.electricPending)) return null;
  const unset = (k) => PARAM[k] && changedKeys([PARAM[k]], nodes, state.values).length === 0;
  if (car.electricPending) {
    if (!(nodes.kwh100?.value > 0) && unset('kwh100')) return { key: 'kwh100', kind: powertrainOf(car) === 'bev' ? 'electric' : 'other' };
    if (!(nodes.batteryKwh?.value > 0) && unset('batteryKwh')) return { key: 'batteryKwh', kind: 'other' };
  }
  if (car.consumptionPending && unset('consumptionL100')) return { key: 'consumptionL100', kind: 'fuel' };
  return null;
}

/** "Enter your figure": opens "Use my own numbers" at the input and focuses it (D-134). */
function editFigure(key) {
  const box = $('.ownbox');
  const el = ctl[key]?.el;
  if (!box || !el) return;
  box.open = true;
  state.boxOpen = true;
  const adv = el.closest('details.adv');
  if (adv) adv.open = true;
  el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
  el.querySelector('.ctl-num')?.focus({ preventScroll: true });
}

const fixButton = (key) => {
  const b = h('button', 'link-btn', t('car.fixFigure'));
  b.type = 'button';
  b.addEventListener('click', () => editFigure(key));
  return b;
};

/** The line saying which car the figures are for. */
/** The car in one row of the Trip group (T7): which car the figures are for; a tap goes to the Car group. */
function carRow() {
  const b = h('button', 'car-row');
  b.type = 'button';
  b.id = 'car-row';
  b.addEventListener('click', goToCar);
  paintCarRow(b);
  return b;
}

function paintCarRow(b = $('#car-row')) {
  if (!b) return;
  let name;
  if (car === noCar) name = t('carRow.none');
  else if (car === refCar) {
    const d = car.descriptor;
    name = t('carRow.ref', { car: t('car.ref', { kind: t(`car.kind.${d.fuel}.${d.body}`), year: d.year }) });
  } else name = [car.label, car.year].filter(Boolean).join(', ');
  const none = car === noCar;
  b.dataset.none = String(none);
  b.innerHTML = '';
  b.append(h('span', 'car-row-label', t('carRow.label')), h('span', 'car-row-name', name), h('span', 'car-row-go', t(none ? 'carRow.choose' : 'carRow.change')));
  b.querySelector('.car-row-go').insertAdjacentHTML('beforeend', CHEVRON);
}

const CHEVRON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';

/** To the Car group: its plate field (or the selector when the plate field is not there). */
function goToCar() {
  const target = carSec?.querySelector('.plate input') ?? carSec?.querySelector('summary');
  if (!target) return;
  target.focus({ preventScroll: true });
  carSec.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
}

function paintCar() {
  paintCarRow();
  const basis = $('#car-basis');
  if (!basis) return;
  basis.innerHTML = '';
  const line = h('p', 'car-line');
  if (car === noCar) {
    // No car yet (D-135): say so, and where the figures come from.
    line.append(t('car.none'));
    basis.append(line, h('p', 'ctl-hint', t(state.pick ? 'car.ver.pick' : 'car.none.hint')));
  } else if (car !== refCar) {
    const name = [car.label, car.year, kindOf(car)].filter(Boolean).join(', ');
    line.append(t('car.yours.before'), h('strong', null, name));
    basis.append(line);
    // The source credit Vegvesen asked for (D-100), for a looked-up car only.
    if (state.plate) basis.append(h('p', 'plate-credit', t('plate.credit')));
    if (car.consumptionPending || car.electricPending) {
      const note = h('p', 'note', `${t('plate.noConsumption')} `);
      const fig = pendingFigure();
      if (fig) note.append(fixButton(fig.key));
      basis.append(note);
    }
  } else {
    const d = car.descriptor;
    line.append(t('car.ref.before'), h('strong', null, t('car.ref', { kind: t(`car.kind.${d.fuel}.${d.body}`), year: d.year })));
    basis.append(line, h('p', 'ctl-hint', t(state.pick ? 'car.ver.pick' : 'car.ref.hint')));
  }
  if (state.carNote) basis.append(h('p', 'note', t(`car.${state.carNote}`)));
}

/* ---------------- plate lookup (D-091, D-099) ---------------- */

// The flag (D-091): drawn, not an emoji, so it looks the same everywhere.
const NO_FLAG = '<svg viewBox="0 0 22 16" width="22" height="16" aria-hidden="true"><rect width="22" height="16" fill="#ba0c2f"/><path d="M0 8h22M8 0v16" stroke="#fff" stroke-width="4"/><path d="M0 8h22M8 0v16" stroke="#00205b" stroke-width="2"/></svg>';

/** The plate field: flag, plate, look-up button, × to clear the car, one status line. */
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
  const msg = h('p', 'msg plate-msg');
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
  // The route messages' vocabulary (DESIGN.md): unsupported car = warn (dashed), a failed lookup = error.
  if (k && k !== 'busy') msg.dataset.tone = ['hybrid', 'fuel'].includes(k) ? 'warn' : 'error';
  else delete msg.dataset.tone;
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
  const ready = loadCarData().then(() => true, () => false); // building the car needs it (T6)
  try {
    countEvent('plate'); // a lookup sent (D-141: never the plate)
    res = await lookupPlate(country.plateLookup.url, raw, { signal: ctrl.signal });
  } catch {
    return; // a newer lookup (or ×) took over
  }
  if (ctrl !== plateAbort) return;
  if (res.error) { state.plateNote = res.error; paintPlateMsg(); return; }
  if (!(await ready)) { if (ctrl === plateAbort) { state.plateNote = 'unavailable'; paintPlateMsg(); } return; }
  if (ctrl !== plateAbort) return;
  const support = supportOf(res.trim);
  // A car the page cannot price (an unread hybrid type, other fuels; D-070): say so, and the
  // figures go back to no car (D-135).
  const ok = canPrice(support);
  const next = ok ? await plateCar(res.trim) : null;
  if (ctrl !== plateAbort) return;
  state.plateNote = ok ? null : support;
  setPlate(next);
  $('#plate-in')?.focus({ preventScroll: true });
}

/** A looked-up car (or null: no car, D-135). It replaces a picked one. */
function setPlate(next) {
  state.plate = next;
  if (next) {
    state.pick = null;
    selInitial = null;
    selector?.reset();
  }
  setCar(next);
}

/**
 * Switch the car the figures are for. Every input still at its old default moves to the new car's
 * default; inputs the user changed keep their value (as with a route, D-054). A season the user
 * chose stays; otherwise it follows the date (D-106).
 */
function setCar(next) {
  const old = nodes;
  car = next ?? noCar;
  nodes = nodesFor(car);
  const pt = powertrainOf(car);
  for (const p of PARAMS) {
    if (routeNodes[p.key]) continue;
    // An input this powertrain does not use goes back to its empty node, so no link carries it.
    if (sameValue(state.values[p.key], old[p.key].value) || !p.powertrains.includes(pt)) state.values[p.key] = nodes[p.key].value;
  }
  if (state.values.season == null) state.seasonChosen = false; // no electric driving: nothing chosen
  renderControls();
  update();
  route?.carChanged?.(); // fuel and length (ferry class) follow the car (CAR_PLAN contracts)
  writeUrl();
}

function renderControls() {
  const root = $('#controls');
  const focused = document.activeElement; // a persistent field (route) keeps focus
  // The Car group is never detached (a moved element loses focus and a select its type-ahead):
  // the other groups are rebuilt around it.
  const carEl = carSection();
  for (const el of [...root.children]) if (el !== carEl) el.remove();
  if (carEl.parentNode !== root) root.append(carEl);
  carEl.before(groupSection(GROUPS.trip));
  carEl.after(groupSection(GROUPS.extras), ownBox());
  if (focused && focused !== document.body && focused.isConnected && document.activeElement !== focused) {
    focused.focus({ preventScroll: true });
  }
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
      <p class="result-heading" id="result-heading"></p>
      <button type="button" class="share-btn" id="share-btn"></button>
    </div>
    <div class="basis" id="basis"></div>
    <p class="hero" id="hero"></p>
    <p class="hero-sub" id="hero-sub" hidden></p>
    <p class="partial" id="partial" hidden></p>
    <p class="thesis" id="thesis"></p>
    <p class="pending" id="pending" hidden></p>
    <div class="result-empty" id="result-empty" hidden>
      <p class="result-empty-text"></p>
      <button type="button" class="link-btn" id="result-empty-own"></button>
    </div>
    <div class="bar" id="bar" role="group"></div>
    <ul class="receipt" id="receipt"></ul>
    <p class="other" id="other" hidden></p>
    <dl class="figures" id="figures"></dl>
    <div class="own" id="own">
      <span class="own-label"></span>
      <span class="own-amt" id="own-amt"></span>
      <span class="own-note" id="own-note"></span>
    </div>
    <details class="own-fold" id="own-fold" hidden><summary></summary></details>
    <p class="fx" id="fx"></p>`;
  r.querySelector('.own-label').textContent = t('result.withOwnership');
  r.querySelector('#own-fold > summary').textContent = t('comp.ownership');
  // The group switch (D-139): what the group shares; expenses only by default.
  // The switch (D-139), on every trip since D-156: a group's starts on expenses only, a solo trip's on with wear.
  basisCtl = segmented(['expenses', 'withWear'].map((b) => ({ value: b, label: basisName(b) })), state.basis, (b) => {
    state.basis = b;
    update();
    writeUrl();
  }, t('result.basis.label'));
  basisCtl.el.classList.add('basis-seg');
  r.querySelector('#basis').append(basisCtl.el);
  const sb = r.querySelector('#share-btn');
  sb.innerHTML = `${SHARE_ICON}<span>${t('share.button')}</span>`;
  sb.addEventListener('click', share);
  // No car yet (D-135): what to do instead of a total.
  r.querySelector('.result-empty-text').textContent = t('result.empty');
  const own = r.querySelector('#result-empty-own');
  own.textContent = t('result.empty.own');
  own.addEventListener('click', () => editFigure('consumptionL100'));
  const fx = country.exchangeRates?.[state.currency];
  r.querySelector('#fx').hidden = !fx;
  if (fx) r.querySelector('#fx').textContent = fxText('result.fx', state.currency, fx);
  shown = 0;
}

const SHARE_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 10V2.5M5 5l3-3 3 3"/><path d="M3 8.5v4a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-4"/></svg>';

let last = null; // latest computed result, for sharing
let basisCtl = null; // the group switch in the panel (D-139)

/**
 * Build the share text + card from the latest receipt and open the share dialog (T5: the receipt's
 * figures). Places only when the user ticks "Name the places" (T6, A12; receiptview.js sharePayload).
 */
function share() {
  if (!last) return;
  const rc = last;
  const route0 = route?.title() ?? null;
  // The user's own car, picked or looked up (never the plate, D-091; never the reference car, D-068).
  const carName = car !== refCar && car !== noCar ? [car.label, car.year].filter(Boolean).join(' ') : null;
  const panelColour = { fuel: '#338ced', tyres: '#e76624', wear: '#00a888', extras: '#d28e05' };
  countEvent(isGroup(rc) ? 'share-group' : 'share');
  openShare({
    title: `${t('app.name')}: ${leadText(rc)}`,
    filename: `tursum-${Math.round(rc.km)}km.png`,
    hasPlaces: !!route0,
    // A group's message goes to a group chat first (D-139): "Copy to group chat" leads.
    group: isGroup(rc),
    // The link follows the places box too: unticked, a street address is cut to its town (T8).
    build: (withPlaces) => ({
      ...sharePayload(rc, {
        withPlaces, route: route0, carName, pt: ptSuffix(), roundTrip: !!state.values.roundTrip,
        label: compLabel, colours: panelColour,
        brand: t('app.name'), site: siteName(),
      }),
      url: shareUrl({ privatePlaces: !withPlaces }),
    }),
    labels: {
      heading: t('share.title'), native: t('share.native'), copy: t(isGroup(rc) ? 'share.copyGroup' : 'share.copy'), download: t('share.download'),
      close: t('share.close'), copied: t('share.copied'), copyFailed: t('share.copyFailed'), failed: t('share.failed'),
      places: t('share.places'), message: t('share.message'),
    },
  });
}

/** Key suffix for texts that name the energy: '' (fuel: the pump), '.bev' (charging), '.phev' (both). */
const ptSuffix = () => ({ bev: '.bev', phev: '.phev' })[powertrainOf(car)] ?? '';
/** A component's name; the energy slot says what it holds (D-130). */
const compLabel = (c) => t(c === 'fuel' ? `comp.fuel${ptSuffix()}` : `comp.${c}`);

/** No car yet and no fuel consumption entered (D-135): the panel asks for a car instead of a total. */
const noResult = () => car === noCar && state.values.consumptionL100 == null;

/** A missing official figure that leaves energy out of the total (D-134): 'electric' | 'other' | false. */
const energyMissing = () => {
  const fig = pendingFigure();
  return fig && fig.kind !== 'fuel' ? fig.kind : false;
};

/**
 * What the receipt needs beyond the model inputs (T5): the route's unpriced items and sea km, the
 * route fields typed over, and a missing energy figure.
 */
/** The side the switch starts on: expenses only for a group (D-139), with tyres and wear solo (D-008, D-156). */
const defaultBasis = () => (state.values.passengers > 1 ? 'expenses' : 'withWear');
/** What the trip's total counts: the user's choice, else the default for the people. */
const basisOf = () => state.basis ?? defaultBasis();

const receiptCtx = () => ({
  unknown: routeFill?.unknown,
  overrides: state.own,
  sailedKm: routeFill ? sailedPerWay(routeFill) * (state.values.roundTrip ? 2 : 1) : 0,
  energyMissing: energyMissing(),
  basis: basisOf(),
});

function update() {
  const v = state.values;
  const mv = modelValues();
  const rc = receipt(mv, receiptCtx());
  const r = rc.model;
  const empty = noResult();
  last = empty ? null : rc;
  const pk = (x) => moneyPerKm(x);
  const group = isGroup(rc); // 2+ people: each person's amount leads (D-139)
  $('#result').classList.toggle('is-empty', empty);
  $('#result').classList.toggle('is-group', group);
  $('#result-empty').hidden = !empty;
  $('#result-heading').textContent = empty ? t('result.heading') : headingText(rc);
  basisCtl?.set(rc.basis);
  basisCtl?.el.setAttribute('aria-label', t(group ? 'result.basis.label' : 'result.basis.label.solo'));

  // Group headers: live per-km rate of each component
  const setRate = (id, html) => { if (groupRate[id]) groupRate[id].innerHTML = html; };
  // Fuel and electricity each show their own share of the energy slot (a plug-in has both).
  const elec = ['bev', 'phev'].includes(powertrainOf(car));
  const perKm = (x) => (r.km > 0 ? x / r.km : 0);
  setRate('fuel', `<b class="num">${pk(elec ? perKm(r.energy.fuelCost) : r.perKm.fuel)}</b>/km`);
  setRate('energy', `<b class="num">${pk(perKm(r.energy.homeCost + r.energy.fastCost))}</b>/km`);
  setRate('tyres', `<b class="num">${pk(r.perKm.tyres)}</b>/km`);
  setRate('wear', `<b class="num">${pk(r.perKm.wear)}</b>/km`);
  setRate('extras', `<b class="num">${money(r.trip.extras)}</b>`);
  setRate('ownership', `<b class="num">${pk(r.perKm.ownership)}</b>/km`);
  const wl = $('#wear-line');
  if (wl) wl.innerHTML = `= ${t('wear.rateLine', { rate: `<b class="num">${pk(r.perKm.wear)}</b>`, labour: money(r.labourRate) })}`;

  // Hero + thesis: what the pump shows vs what the trip costs; a group's hero is each person's part,
  // with who counts under it ("4 people, including the driver", D-139).
  if (empty) { cancelAnimationFrame(raf); clearTimeout(tween.done); shown = 0; $('#hero').textContent = ''; }
  else tween($('#hero'), leadAmount(rc));
  const sub = $('#hero-sub');
  sub.hidden = !group;
  sub.textContent = group ? peopleText(rc) : '';
  // An incomplete total says so where it is shown (T5). A missing energy figure has its own line
  // below, with the way to fix it (D-134), so this line names only the other gaps.
  const partial = $('#partial');
  const gaps = missingParts({ ...rc, missing: { ...rc.missing, energy: false } });
  partial.hidden = empty || gaps.length === 0;
  partial.textContent = partial.hidden ? '' : [t('result.partial'), ...gaps].join(' · ');
  const th = $('#thesis');
  // No ratio when the energy is 0 or missing (A5), nor for a group: its point is each person's part.
  const parts = empty || group ? null : thesisParts(rc, ptSuffix());
  th.hidden = !parts;
  th.innerHTML = '';
  if (parts) th.append(parts.before, h('strong', 'num', parts.x), parts.mid, h('span', 'pump num', parts.fuel), parts.end);

  // A missing official figure, said where the total is (D-134): what it does to the sum, and the
  // way to fix it.
  const pend = $('#pending');
  const missingFig = pendingFigure();
  pend.hidden = !missingFig;
  pend.replaceChildren();
  if (missingFig) pend.append(h('span', null, `${t(`result.pending.${missingFig.kind}`)} `), fixButton(missingFig.key));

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
  // Driven km; a route's sailing beside it (D-145), unless the user typed their own distance.
  const sailed = rc.sailedKm;
  const dir = t(v.roundTrip ? 'result.return' : 'result.oneWay');
  item(t('result.fig.distance'), `${num(r.km)} km`,
    sailed >= 0.05 ? `${dir} · ${t('route.km.ferry', { ferry: `${num(sailed)} km` })}` : dir);

  renderBar(rc);
  renderReceipt(rc);
  // The other basis in one line (D-139): "With tyres and wear: kr 228 per person (kr 913 in all).";
  // solo "Expenses only: kr 228." (D-157).
  const other = $('#other');
  other.hidden = false;
  other.textContent = otherLine(rc);

  // Ownership: beside, never mixed in (D-008). A picked car's depreciation is estimated (D-163); the
  // figure waits until the user enters insurance (D-166) and km per year (D-135, D-137), both empty at first.
  const loss = v.depreciationPerYear;
  const ownKnown = car === refCar || (v.annualKm > 0 && loss != null && v.insurancePerYear != null);
  $('#own-amt').hidden = !ownKnown;
  $('#own-amt').textContent = ownKnown ? money(rc.totals.withOwnership) : '';
  $('#own-note').textContent = ownKnown
    ? t('result.withOwnership.note', { own: money(rc.totals.ownership), km: `${num(v.annualKm)} km` })
    : loss > 0 ? t('result.withOwnership.loses', { loss: money(Math.round(loss / 1000) * 1000 || loss) })
      : t('result.withOwnership.missing');
  // A group's ownership folds away (D-139): it is the owner's cost, never part of what is shared.
  const fold = $('#own-fold');
  const ownEl = $('#own');
  if (group && ownEl.parentElement !== fold) fold.append(ownEl);
  if (!group && ownEl.parentElement === fold) fold.before(ownEl);
  fold.hidden = !group;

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
      item.append(sw, h('span', 'sr-only', `${compLabel(c)} `), val);
      legend.append(item);
    }
  }
  const n = changedKeys(boxParams(), nodes, v).length;
  const ch = $('#own-changed');
  if (ch) { ch.hidden = n === 0; ch.textContent = t('own.changed', { n }); }
  const rb = $('#own-reset');
  if (rb) rb.disabled = n === 0;

  // Mini bar (mobile): a button that jumps to the receipt (A16).
  const mini = $('#mini');
  mini.innerHTML = '';
  mini.dataset.empty = String(empty); // nothing to show yet: the bar stays down
  const md = miniData(rc);
  const col = h('span', 'mini-col');
  col.append(h('span', 'sr-only', `${t('mini.jump')}: `), h('span', 'mini-sub', empty ? t('result.total') : md.label), h('span', 'mini-amt', empty ? '–' : md.amount));
  mini.append(col);
  const end = h('span', 'mini-end');
  if (!empty && md.rate) end.append(h('span', 'mini-sub num', md.rate));
  end.insertAdjacentHTML('beforeend', JUMP_ICON);
  mini.append(end);
  syncMini();

  route?.valuesChanged();
}

/** The bar and the receipt list hold the basis's components (D-139: a group's expenses leave tyres and wear out). */
function renderBar(rc) {
  const r = { trip: rc.parts };
  const bar = $('#bar');
  const total = rc.total || 1;
  bar.innerHTML = '';
  bar.setAttribute('aria-label', `${t('result.breakdown')}: ${rc.components.map((c) => `${compLabel(c)} ${money(r.trip[c])}`).join(', ')}`);
  const tip = h('div', 'tip');
  tip.hidden = true;
  const width = bar.clientWidth || 380;
  for (const c of rc.components) {
    const val = r.trip[c];
    if (val <= 0) continue;
    const share = val / total;
    const seg = h('div', 'seg-part');
    seg.dataset.comp = c;
    seg.style.setProperty('--c', `var(--p-${c})`);
    seg.style.flex = `${share} 1 0`;
    seg.tabIndex = 0;
    seg.setAttribute('role', 'img'); // a labelled graphic: aria-label needs a role (axe, V9)
    seg.setAttribute('aria-label', `${compLabel(c)}: ${money(val)}, ${num(share * 100)} %`);
    if (share * width > 40) seg.textContent = `${num(share * 100)}%`;
    const show = () => {
      tip.innerHTML = `<b>${compLabel(c)}</b>&ensp;${money(val)}&ensp;${num(share * 100)}%`;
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

function energyRows(r) {
  const e = r.energy;
  const pt = powertrainOf(car);
  if (!['bev', 'phev'].includes(pt)) return [];
  const rows = pt === 'phev'
    ? [['rcpt.fuel', `${num(e.fuelL, 1)} L`, e.fuelCost], ['rcpt.home', `${num(e.homeKwh, 1)} kWh`, e.homeCost]]
    : [['rcpt.home', `${num(e.homeKwh, 1)} kWh`, e.homeCost], ['rcpt.fast', `${num(e.fastKwh, 1)} kWh`, e.fastCost]];
  return rows.map(([key, qty, amt]) => {
    const li = h('li', amt > 0 ? 'sub' : 'sub zero');
    li.append(h('span'), h('span', 'name', t(key)), h('span', 'lead'), h('span', 'pk', qty), h('span', 'amt', money(amt)));
    return li;
  });
}

function renderReceipt(rc) {
  const r = rc.model;
  const ul = $('#receipt');
  ul.innerHTML = '';
  const placeholder = car !== noCar && wearNodes(car).status !== 'complete';
  // No car yet (D-135): a figure the user has not entered counts as 0 and says so.
  const unentered = (keys) => car === noCar && keys.some((k) => state.values[k] == null);
  const notEntered = { tyres: unentered(['tyreSetPrice', 'tyreSetLifeKm']), wear: unentered(['wearPartsPerKm', 'wearLabourHoursPer1000Km']) };
  // A looked-up car's stand-in figures (D-099): "estimate pending", never shown as its own.
  const pending = { wear: !!car.wearPending, fuel: !!(car.consumptionPending || car.electricPending) };
  // An archetype's figures (D-071): typical for a car of this powertrain and weight, not this car's own.
  const typical = { wear: !!car.archetype && !car.wearPending, tyres: !!car.archetype?.tyresFromBand };
  for (const c of rc.components) {
    const li = h('li', r.trip[c] > 0 ? null : 'zero');
    const sw = h('span', 'swatch');
    sw.style.setProperty('--c', `var(--p-${c})`);
    const name = h('span', 'name', compLabel(c));
    if (pending[c]) name.append(h('span', 'tag', t('tag.pending')));
    else if (typical[c]) name.append(h('span', 'tag', t('tag.typical')));
    else if (c === 'wear' && placeholder) name.append(h('span', 'tag', t('kind.placeholder')));
    else if (notEntered[c]) name.append(h('span', 'tag', t('tag.missing')));
    const pk = h('span', 'pk', c === 'extras' ? '' : `${moneyPerKm(r.perKm[c])}/km`);
    li.append(sw, name, h('span', 'lead'), pk, h('span', 'amt', money(r.trip[c])));
    ul.append(li);
    // What the energy is made of for an electric car or a plug-in (D-130): litres or kWh in the
    // per-km column; rows at zero fade (no fast charging needed, an empty plug-in battery).
    if (c === 'fuel') for (const row of energyRows(r)) ul.append(row);
    // What the extras are made of (D-062); zero rows left out.
    if (c === 'extras' && r.trip.extras > 0) {
      for (const k of ['tolls', 'ferries', 'parking']) {
        const v = rc.extras[k];
        if (v <= 0) continue;
        const sub = h('li', 'sub');
        sub.append(h('span'), h('span', 'name', t(`param.${k}`)), h('span', 'lead'), h('span', 'pk'), h('span', 'amt', money(v)));
        ul.append(sub);
        // The ferry waits moved the tolls (T13, D-159): how much, and that the wait is an estimate.
        const why = k === 'tolls' && !state.own.has('tolls') ? waitLine(routeFill?.wait) : '';
        if (why) ul.append(h('li', 'why', why));
      }
    }
  }
  // The total's per-km column is the all-in rate over the km driven, named so (A4); "Partial sum" when
  // an item was left out (T5).
  const tot = h('li', rc.complete ? 'total' : 'total is-partial');
  tot.append(h('span'), h('span', 'name', totalLabel(rc)), h('span', 'lead'), h('span', 'pk', rateText(rc)), h('span', 'amt', totalText(rc)));
  ul.append(tot);
}

/* ---------------- mobile mini bar ---------------- */

const JUMP_ICON = '<svg class="mini-jump" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';

let io;
let panelSeen = true; // the panel is in view: the mini bar stays down
/** The bar is a button only while it shows: off screen it is inert, so focus never lands on it. */
function syncMini() {
  const mini = $('#mini');
  const show = !panelSeen && mini.dataset.empty !== 'true';
  mini.classList.toggle('show', !panelSeen);
  mini.inert = !show;
  // The arrow points where the panel is: down while it is still below, up once it is above.
  mini.classList.toggle('panel-above', $('#result').getBoundingClientRect().top < 0);
}
function watchHero() {
  io?.disconnect();
  // On a phone the panel sits after the Trip group (T7): the bar shows the total whenever the panel
  // is out of view, above or below.
  io = new IntersectionObserver(([e]) => { panelSeen = e.isIntersecting; syncMini(); }, { threshold: 0 });
  io.observe($('#result'));
  $('#mini').onclick = jumpToReceipt;
}
/** A tap on the mini bar brings the receipt into view and moves focus to it (A16). */
function jumpToReceipt() {
  const r = $('#result');
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  r.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  r.focus({ preventScroll: true });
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

init().catch(bootFailed);
