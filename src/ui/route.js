// Route planner block (R3): From/To with autocomplete, departure, way back, AutoPASS tick box and
// ferry agreement, the map, Out | Back tabs and the route cards. One persistent element (`el`) that
// app.js re-inserts at the top of Trip after every re-render (D-052); relabel() repaints its text
// after a language or currency change without touching inputs, map or plan state.
//
// Pure logic lives in routeview.js (tested in Node). Network: createGeocoder (Kartverket),
// createValhalla on one polite queue, loadRouteDataOnce (D-049). The map module and the route data
// are fetched on the first focus of From/To, never for a visitor who does not touch them (D-052).
//
// Decisions: D-047 (progressive plan), D-050/D-053 (tags), D-051/D-057 (AutoPASS + agreement),
// D-054 (fill), D-056 (per-direction selection), D-058 (Oslo time), D-059 (URL), D-063 (stale guard).
import { t, money, num, clock, weekdayClock, duration, regionName } from './format.js';
import { segmented } from './controls.js';
import { createGeocoder, createAutocomplete } from '../route/geocode.js';
import { photonLang } from '../route/photon.js';
import { createValhalla } from '../route/valhalla.js';
import { createOsrm } from '../route/osrm.js';
import { createQueue } from '../route/http.js';
import { loadRouteDataOnce } from '../route/data.js';
import { createDepartures } from '../route/departures.js';
import { departureView, departuresFrom } from '../model/route/departures.js';
import { asset } from './paths.js';
import { planTrip, reprice } from '../route/plan.js';
import {
  AGREEMENTS, ROUTE_KEYS, defaultDeparture, osloWallToDate, pickAlt,
  readRouteQuery, writeRouteQuery, priceOptsFor, optsKey, arrivalOf, fillValues, items, ferryStops, ferryLines, waitsOf, waitEffect, cardTime, cardModel, pairFor, pairedAlt,
  viaNames, roadLabel, mapView, errorKey, placeKind, placeFromResult,
} from './routeview.js';

export { ROUTE_KEYS };

const STORE = { tag: 'tripcost.autopass', agreement: 'tripcost.ferryAgreement' };
const SWAP_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3v14M4 6l3-3 3 3M13 17V3M10 14l3 3 3-3"/></svg>';
const EXPAND_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg>';

const h = (tag, attrs = {}, text) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (text != null) el.textContent = text;
  return el;
};

const load = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'Europe/Oslo'; } };

const SETTLEMENT_KINDS = new Set(['city', 'town', 'district', 'village', 'municipality']);
/** data-kind of a suggestion: settlement | address | place | nature | coords (markup contract). */
function optKind(r) {
  if (r.kind !== 'place') return r.kind;
  const k = placeKind(r);
  return SETTLEMENT_KINDS.has(k) ? 'settlement' : k === 'nature' ? 'nature' : 'place';
}

/** Labels handed to map.js (it never calls t() itself). */
const mapLabels = () => ({
  map: t('map.label'),
  label: t('map.label'),
  pinFrom: t('map.pinFrom'),
  pinTo: t('map.pinTo'),
  expand: t('map.expand'),
  close: t('map.close'),
  zoomIn: t('map.zoomIn'),
  zoomOut: t('map.zoomOut'),
  gestureWindows: t('map.gesture.windows'),
  gestureMac: t('map.gesture.mac'),
  gestureMobile: t('map.gesture.mobile'),
});

/**
 * createRoute({ car, getCar, getValues, getContext, onFill, onChange, onOneWay }) -> { el, relabel, readQuery, writeQuery,
 *   setRoundTrip, valuesChanged, carChanged, active, title }
 * getCar(): the car the figures are for (a looked-up car, D-099); defaults to `car`.
 * onFill(fill | null): fill = fillValues() of the current selection plus `departure` (Date, the
 *   way out's); null = route cleared.
 * onChange(): route state changed (the app rewrites the URL).
 * onOneWay(): the user chose "One way only" after a failed way back (T6); the app turns the return off.
 */
export function createRoute({ car, getCar = () => car, getValues, getContext = () => ({}), onFill = () => {}, onChange = () => {}, onOneWay = () => {} }) {
  const geocoder = createGeocoder({
    // Places abroad (D-096): the allow-list is loaded with the first search; Photon names in the page language.
    region: () => fetch(asset('data/countries/europe.json')).then((r) => r.json()),
    lang: () => photonLang(document.documentElement.lang),
    bias: () => mapApi?.center?.() ?? null,
  });
  // One polite queue for both FOSSGIS servers (D-030): Valhalla, and OSRM's sketch of long trips (D-097).
  const queue = createQueue();
  const valhalla = createValhalla({ queue });
  const osrm = createOsrm({ queue });
  const departures = createDepartures(); // Entur's timetable, on its own small queue (T12)

  let storedAgreement = load(STORE.agreement);
  const s = {
    from: null, to: null,
    dep: defaultDeparture(),
    retMode: 'arrive', retTime: null,
    tag: load(STORE.tag) === '1',
    agreement: AGREEMENTS.includes(storedAgreement) ? storedAgreement : 'none',
    roundTrip: !!getValues().roundTrip,
    plan: null, planKey: null, planId: 0, ctl: null, loading: false,
    error: null, // code of a failed plan (or 'data')
    sel: { out: 0, back: 0 }, dir: 'out',
    wanted: null, altChanged: false,
    filled: false,
    via: { out: [], back: [] },
    passOpen: false,
    waitRev: 0, // moves when a timetable answer settles, so the plan is priced again (T13)
  };
  let data = null;
  let mapApi = null;
  let mapState = 'idle';
  let mapPromise = null;
  let warmed = false;
  let fitNext = true;

  /* ---------------- DOM skeleton (markup contract) ---------------- */
  const el = h('div', { class: 'route' });
  const placesEl = h('div', { class: 'route-places' });
  const live = h('span', { class: 'sr-only', 'aria-live': 'polite' });
  const combos = { from: makeCombo('from'), to: makeCombo('to') };
  const swapBtn = h('button', { class: 'route-swap icon-btn', type: 'button' });
  swapBtn.innerHTML = SWAP_ICON;
  placesEl.append(combos.from.el, swapBtn, combos.to.el, live);

  const msg = h('p', { class: 'route-msg', hidden: true });
  const msgText = h('span', { class: 'route-msg-text' });
  const retryBtn = h('button', { class: 'btn route-retry', type: 'button' });
  // A failed way back (T6, A10): price the way out alone, explicitly, instead of a partial return.
  const oneWayBtn = h('button', { class: 'btn route-oneway', type: 'button', hidden: true });
  msg.append(msgText, ' ', retryBtn, ' ', oneWayBtn);

  const when = h('div', { class: 'route-when', hidden: true });
  const depField = h('div', { class: 'route-field' });
  const depLabel = h('label', { class: 'ctl-label', for: 'rt-dep' });
  const depInput = h('input', { id: 'rt-dep', class: 'route-time', type: 'datetime-local', step: '900' });
  const tzNote = h('span', { class: 'route-tz', hidden: browserZone() === 'Europe/Oslo' });
  depField.append(depLabel, depInput, tzNote);
  const retBox = h('div', { class: 'route-ret', hidden: true });
  const retLabel = h('span', { class: 'ctl-label' });
  let retSeg = h('div');
  const retInput = h('input', { id: 'rt-ret', class: 'route-time', type: 'datetime-local', step: '900', hidden: true });
  const retHint = h('p', { class: 'ctl-hint' });
  retBox.append(retLabel, retSeg, retInput, retHint);
  when.append(depField, retBox);

  const opts = h('div', { class: 'route-opts', hidden: true });
  const tagLabel = h('label', { class: 'check' });
  const tagBox = h('input', { type: 'checkbox', id: 'rt-tag' });
  const tagText = h('span', { class: 'check-text' });
  tagLabel.append(tagBox, h('span', { class: 'check-box', 'aria-hidden': 'true' }), tagText);
  const agreeField = h('div', { class: 'route-field route-agree', hidden: true });
  const agreeLabel = h('label', { class: 'ctl-label', for: 'rt-agree' });
  const agreeSel = h('select', { id: 'rt-agree', class: 'select' });
  agreeField.append(agreeLabel, agreeSel);
  opts.append(tagLabel, agreeField);

  const mapWrap = h('div', { class: 'map-wrap', 'data-state': 'idle' });
  const mapEl = h('div', { class: 'map', role: 'region' });
  const mapPh = h('p', { class: 'map-placeholder' });
  const expandBtn = h('button', { class: 'map-expand icon-btn', type: 'button', 'aria-expanded': 'false' });
  mapWrap.append(mapEl, mapPh, expandBtn);

  const dirs = h('div', { class: 'route-dirs seg', role: 'tablist', hidden: true });
  const tabs = { out: h('button', { type: 'button', role: 'tab', id: 'rt-tab-out' }), back: h('button', { type: 'button', role: 'tab', id: 'rt-tab-back' }) };
  dirs.append(tabs.out, tabs.back);
  const status = h('p', { class: 'route-status', 'aria-live': 'polite' });
  const cards = h('div', { class: 'route-cards', role: 'radiogroup', hidden: true });

  // The selected route's next ferry departures (T12): times and the wait, never a price.
  const ferryBox = h('section', { class: 'route-ferries', tabindex: '-1', hidden: true });

  // The selected route's passings, folded under the cards (T7, A15): outside the radio cards, so a
  // card stays one control with nothing interactive inside it (V8).
  const passings = document.createElement('details');
  passings.className = 'rc-passings';
  passings.hidden = true;
  const passSum = h('summary', { class: 'rc-passings-sum' });
  passings.append(passSum);
  passings.addEventListener('toggle', () => { s.passOpen = passings.open; });

  // Two parts (T7): the places lead the Trip group; the times, map and cards come after the
  // trip's own inputs (distance, people, car), so those are on a phone's first screen.
  el.append(placesEl, msg);
  const detailEl = h('div', { class: 'route route-detail' });
  detailEl.append(when, opts, mapWrap, dirs, status, cards, ferryBox, passings);

  /* ---------------- combobox (ARIA 1.2) ---------------- */
  function makeCombo(end) {
    const id = `rt-${end}`;
    const wrap = h('div', { class: 'place', 'data-end': end });
    const label = h('label', { class: 'ctl-label', for: id });
    const combo = h('div', { class: 'combo' });
    const input = h('input', {
      id, class: 'combo-input', type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': `${id}-list`,
      'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go',
    });
    const clear = h('button', { class: 'combo-clear', type: 'button', hidden: true }, '×');
    const list = h('ul', { id: `${id}-list`, class: 'combo-list', role: 'listbox', hidden: true });
    combo.append(input, clear, list);
    wrap.append(label, combo);
    const c = { el: wrap, label, input, clear, list, results: [], active: -1, pending: false, pickOnResults: false, error: null, query: '' };

    const ac = createAutocomplete({
      geocoder,
      onResults(results, q) {
        c.pending = false;
        c.error = null;
        c.results = results;
        c.query = q;
        c.active = results.length ? 0 : -1;
        if (c.pickOnResults) {
          c.pickOnResults = false;
          if (results.length) return pick(end, results[0]);
        }
        paintList(c, input.value.trim().length >= 2);
      },
      onError(err) {
        c.pending = false;
        c.pickOnResults = false;
        c.results = [];
        c.error = err;
        paintList(c, true);
      },
    });
    c.ac = ac;

    input.addEventListener('focus', warm);
    input.addEventListener('input', () => {
      clear.hidden = !input.value;
      c.error = null;
      c.pending = input.value.trim().length >= 2;
      ac.input(input.value);
      if (!c.pending) { c.results = []; paintList(c, false); }
    });
    input.addEventListener('keydown', (e) => {
      const open = !list.hidden;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!c.results.length) return;
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        c.active = open ? (c.active + d + c.results.length) % c.results.length : (d > 0 ? 0 : c.results.length - 1);
        paintList(c, true);
      } else if (e.key === 'Enter') {
        if (s[end] && input.value === s[end].label) return; // already chosen
        if (c.pending) {
          e.preventDefault();
          c.pickOnResults = true; // results are on their way: take the top one
        } else if (c.results.length) {
          e.preventDefault();
          pick(end, c.results[open ? Math.max(0, c.active) : 0]);
        }
      } else if (e.key === 'Escape') {
        if (open) { e.preventDefault(); paintList(c, false); } else if (s[end]) { input.value = s[end].label; }
      } else if (e.key === 'Tab') {
        paintList(c, false);
      }
    });
    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (combo.contains(document.activeElement)) return;
        paintList(c, false);
        c.pickOnResults = false;
        if (!input.value.trim()) { if (s[end]) clearEnd(end); } else if (s[end] && input.value !== s[end].label) input.value = s[end].label;
      }, 0);
    });
    list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
    list.addEventListener('click', (e) => {
      const li = e.target.closest('.combo-opt');
      if (li) pick(end, c.results[Number(li.dataset.i)]);
    });
    clear.addEventListener('click', () => {
      input.value = '';
      clear.hidden = true;
      ac.cancel();
      c.results = [];
      paintList(c, false);
      clearEnd(end);
      input.focus();
    });
    return c;
  }

  function paintList(c, open) {
    const { list, input } = c;
    list.innerHTML = '';
    let count = null;
    if (c.error) {
      const li = h('li', { class: 'combo-empty', 'data-tone': 'error' }, t(errorKey(c.error) ?? 'route.err.unavailable'));
      list.append(li);
    } else if (!c.results.length) {
      if (open && !c.pending) { list.append(h('li', { class: 'combo-empty' }, t('route.noResults'))); count = 0; }
    } else {
      count = c.results.length;
      c.results.forEach((r, i) => {
        const li = h('li', {
          id: `${input.id}-o${i}`, class: 'combo-opt', role: 'option', 'aria-selected': String(i === c.active),
          'data-kind': optKind(r), 'data-i': i,
        });
        const abroad = r.country && r.country !== 'NO' ? regionName(r.country) : '';
        const sub = [t(`route.kind.${placeKind(r)}`), r.sublabel, abroad].filter(Boolean).join(' · ');
        li.append(h('span', { class: 'combo-label' }, r.label), h('span', { class: 'combo-sub' }, sub));
        list.append(li);
      });
    }
    const show = open && list.children.length > 0;
    list.hidden = !show;
    input.setAttribute('aria-expanded', String(show));
    if (show && c.active >= 0 && c.results.length) {
      input.setAttribute('aria-activedescendant', `${input.id}-o${c.active}`);
      list.children[c.active]?.scrollIntoView?.({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
    if (open && count != null) live.textContent = count === 0 ? t('route.noResults') : count === 1 ? t('route.result1') : t('route.results', { n: count });
  }

  document.addEventListener('pointerdown', (e) => {
    for (const c of Object.values(combos)) if (!c.el.contains(e.target)) paintList(c, false);
  });

  /* ---------------- places ---------------- */
  function pick(end, r) {
    if (!r) return;
    const c = combos[end];
    s[end] = placeFromResult(r, regionName);
    c.input.value = s[end].label;
    c.clear.hidden = false;
    c.results = [];
    c.ac.cancel();
    paintList(c, false);
    placesChanged();
    const other = end === 'from' ? 'to' : 'from';
    if (!s[other]) combos[other].input.focus();
  }

  function clearEnd(end) {
    s[end] = null;
    combos[end].input.value = '';
    combos[end].clear.hidden = true;
    placesChanged();
  }

  function placesChanged() {
    s.sel = { out: 0, back: 0 };
    s.dir = 'out';
    s.wanted = null;
    s.altChanged = false;
    fitNext = true;
    if (s.from || s.to) ensureMap();
    if (s.from && s.to) plan();
    else {
      cancelPlan();
      s.plan = null;
      s.error = null;
      unfill();
      render();
      showMap();
      onChange();
    }
  }

  function swap() {
    [s.from, s.to] = [s.to, s.from];
    for (const end of ['from', 'to']) {
      combos[end].input.value = s[end]?.label ?? '';
      combos[end].clear.hidden = !s[end];
    }
    placesChanged();
  }
  swapBtn.addEventListener('click', swap);

  /** First focus of From/To: start fetching the route data and the map module (D-052). */
  function warm() {
    if (warmed) return;
    warmed = true;
    loadRouteDataOnce().then((d) => { data = d; }, () => { warmed = false; });
    importMap().catch(() => {});
  }
  let mapModule = null;
  const importMap = () => (mapModule ??= import('./map.js').catch((err) => { mapModule = null; throw err; }));

  /* ---------------- map ---------------- */
  function ensureMap() {
    if (mapPromise) return mapPromise;
    setMapState('loading');
    mapPromise = importMap()
      .then((m) => m.createMap(mapEl, {
        labels: mapLabels(),
        onSelect: (idx) => select(s.dir, idx),
        onDrag: (end, p) => dragged(s.dir === 'back' ? (end === 'from' ? 'to' : 'from') : end, p),
        formatPrice: (v) => money(v),
      }))
      .then((api) => {
        mapApi = api;
        setMapState('ready');
        showMap();
        return api;
      })
      .catch((err) => {
        if (err?.code !== 'map-unavailable') console.warn('map:', err);
        setMapState('unavailable');
        return null;
      });
    return mapPromise;
  }

  /** The base map shows by default (D-094): create it once its strip first scrolls into view.
   *  This loads MapLibre and tiles only; the route data stays lazy (D-049). */
  function mapWhenSeen() {
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        ensureMap();
      });
      io.observe(mapWrap);
    } else if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(() => ensureMap(), { timeout: 3000 });
    } else {
      setTimeout(() => ensureMap(), 0);
    }
  }
  mapWhenSeen();

  function setMapState(st) {
    mapState = st;
    mapWrap.dataset.state = st;
    paintMapText();
  }

  function paintMapText() {
    mapEl.setAttribute('aria-label', t('map.label'));
    mapPh.hidden = mapState === 'ready';
    mapPh.textContent = mapState === 'unavailable' ? t('route.err.map-unavailable')
      : mapState === 'loading' ? t('route.map.loading') : t('route.map.idle');
    const full = mapWrap.classList.contains('full');
    expandBtn.innerHTML = full ? CLOSE_ICON : EXPAND_ICON;
    expandBtn.setAttribute('aria-label', t(full ? 'map.close' : 'map.expand'));
    expandBtn.title = expandBtn.getAttribute('aria-label');
    expandBtn.setAttribute('aria-expanded', String(full));
    expandBtn.hidden = mapState !== 'ready';
  }

  function setFull(on) {
    mapWrap.classList.toggle('full', on);
    paintMapText();
    mapApi?.resize();
    if (on) expandBtn.focus();
  }
  expandBtn.addEventListener('click', () => setFull(!mapWrap.classList.contains('full')));
  mapWrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mapWrap.classList.contains('full')) setFull(false); });

  function showMap() {
    if (!mapApi) return;
    const view = s.plan
      ? mapView(s.plan, s.dir, s.sel, { departure: depOf(s.dir), roundTrip: s.roundTrip })
      : { lines: [], markers: [], from: s.from, to: s.to };
    try { mapApi.show(view, { fit: fitNext }); } catch (err) { console.warn(err); }
    if (s.plan && s.plan[s.dir].length) fitNext = false;
  }

  async function dragged(end, { lon, lat }) {
    const r5 = (x) => Math.round(x * 1e5) / 1e5;
    const p = { lat: r5(lat), lon: r5(lon), label: `${r5(lat)}, ${r5(lon)}` };
    s[end] = p;
    combos[end].input.value = p.label;
    combos[end].clear.hidden = false;
    placesChanged();
    try {
      const r = await geocoder.reverse(lon, lat);
      if (r && s[end] === p) {
        p.label = placeFromResult(r, regionName).label; // the name only: routing keeps the dragged point (A-23)
        combos[end].input.value = p.label;
        onChange();
      }
    } catch { /* keep the coordinates as the label */ }
  }

  /* ---------------- planning ---------------- */
  const values = () => ({ ...getValues(), roundTrip: s.roundTrip });
  const ret = () => (s.retMode === 'time' && s.retTime ? s.retTime : 'arrive');
  const currentOpts = (plan = s.plan) =>
    priceOptsFor({ car: getCar(), dep: s.dep, ret: ret(), tag: s.tag, agreement: s.agreement }, plan?.out[s.sel.out] ?? plan?.out[0]);
  /** Departure of a direction (for ferry/warning times and the way-back hint). */
  function depOf(dir) {
    const o = currentOpts();
    return dir === 'back' ? o.returnDeparture ?? null : o.departure;
  }

  function cancelPlan() {
    s.planId++;
    s.progress = null;
    s.ctl?.abort();
    s.ctl = null;
    s.loading = false;
  }

  /** Plan (or re-plan) the trip. keep: keep showing the current plan until the new one reports. */
  async function plan({ keep = false } = {}) {
    cancelPlan();
    const id = s.planId;
    const ctl = new AbortController();
    s.ctl = ctl;
    s.loading = true;
    s.error = null;
    if (!keep) s.plan = null;
    render();
    try {
      data ??= await loadRouteDataOnce();
    } catch {
      if (id !== s.planId) return;
      s.loading = false;
      s.error = 'data';
      unfill();
      render();
      return;
    }
    if (id !== s.planId) return;
    const startOpts = currentOpts(null);
    try {
      await planTrip({
        from: s.from, to: s.to, withReturn: s.roundTrip, valhalla, osrm, data, priceOpts: startOpts,
        signal: ctl.signal, alternates: 2,
        onUpdate: (snap) => { if (id === s.planId) { s.progress = null; accept(snap); } },
        onProgress: (p) => { if (id === s.planId) { s.progress = p; paintStatus(); } },
      });
      if (id !== s.planId) return;
      s.loading = false;
      render();
    } catch (err) {
      if (id !== s.planId || errorKey(err) == null) return;
      s.loading = false;
      s.error = err.code || 'unavailable';
      s.plan = null;
      unfill();
      render();
      showMap();
      onChange();
    }
  }

  /** A snapshot from the current plan: match a shared link's alternatives, reprice if needed, show. */
  function accept(snap) {
    if (s.wanted?.out && snap.out.length) {
      const m = pickAlt(snap.out, s.wanted.out);
      s.sel.out = m.idx;
      if (!m.matched) s.altChanged = true;
      s.wanted.out = null;
    }
    if (s.wanted?.back && snap.back.length) {
      const m = pickAlt(snap.back, s.wanted.back);
      s.sel.back = m.idx;
      if (!m.matched) s.altChanged = true;
      s.wanted.back = null;
    }
    if (s.sel.out >= snap.out.length) s.sel.out = 0;
    if (s.sel.back >= Math.max(1, snap.back.length)) s.sel.back = 0;
    setPlan(snap);
  }

  /** Price a plan for the current options (no network, D-063) and show it. */
  function setPlan(snap) {
    const o = currentOpts(snap);
    // On arrival the way back follows the selected way out with its waits, which reprice works out (T13).
    const key = `${optsKey(o.returnOnArrival ? { ...o, returnDeparture: null } : o)}|${o.returnOnArrival ? s.sel.out : ''}|${s.waitRev}`;
    s.plan = snap.__key === key ? snap : Object.assign(reprice(snap, data, o, { sailingFor, outIdx: s.sel.out }), { __key: key });
    s.via = { out: viaNames(s.plan.out), back: viaNames(s.plan.back) };
    if (s.dir === 'back' && !s.plan.back.length && !s.loading) s.dir = 'out';
    render();
    showMap();
    fill();
  }

  /** The ferry a car reaching the quay at `arrival` takes, if its timetable was looked up (no request here). */
  function sailingFor({ from, to }, arrival) {
    return departuresFrom(departures.peek({ from, to, arrival }), arrival)[0] ?? null;
  }

  /** A timetable answer settled: its wait moves everything after that ferry (T13, D-159). */
  function waitsChanged() {
    s.waitRev++;
    if (s.plan && data) setPlan(s.plan);
  }

  /** Options changed (tag, agreement, times, selection of the way out): reprice what we have. */
  function repriceNow() {
    if (s.plan && data) setPlan(s.plan);
    else render();
    onChange();
  }

  function fill() {
    if (!s.plan || !s.plan.out.length) return;
    s.filled = true;
    // The way out's departure sets the season of electric driving for the whole trip (D-106, D-131).
    onFill({
      ...fillValues(s.plan, s.sel, s.roundTrip), departure: osloWallToDate(s.dep),
      wait: waitEffect(s.plan, s.sel, s.roundTrip, data, currentOpts()),
    });
    onChange();
  }
  function unfill() {
    if (!s.filled) return;
    s.filled = false;
    onFill(null);
  }

  function select(dir, idx) {
    const alts = s.plan?.[dir];
    if (!alts || idx < 0 || idx >= alts.length || (s.sel[dir] === idx && s.dir === dir)) return;
    s.dir = dir;
    s.sel[dir] = idx;
    // "On arrival" follows the selected way out (D-056): the way back is repriced.
    if (dir === 'out' && s.roundTrip && ret() === 'arrive') setPlan(s.plan);
    else { render(); showMap(); fill(); }
    mapApi?.select?.(idx);
  }

  /* ---------------- inputs ---------------- */
  depInput.addEventListener('change', () => {
    if (osloWallToDate(depInput.value)) { s.dep = depInput.value; repriceNow(); } else depInput.value = s.dep;
  });
  retInput.addEventListener('change', () => {
    if (osloWallToDate(retInput.value)) { s.retTime = retInput.value; repriceNow(); } else retInput.value = s.retTime ?? '';
  });
  function setRetMode(mode) {
    s.retMode = mode;
    if (mode === 'time' && !s.retTime) {
      const out = s.plan?.out[s.sel.out];
      const dep = osloWallToDate(s.dep);
      s.retTime = defaultDeparture(out ? arrivalOf(out, dep) : dep);
    }
    repriceNow();
  }
  tagBox.addEventListener('change', () => {
    s.tag = tagBox.checked;
    save(STORE.tag, s.tag ? '1' : '0');
    repriceNow();
  });
  agreeSel.addEventListener('change', () => {
    s.agreement = AGREEMENTS.includes(agreeSel.value) ? agreeSel.value : 'none';
    save(STORE.agreement, s.agreement);
    repriceNow();
  });
  retryBtn.addEventListener('click', () => {
    if (s.from && s.to) plan({ keep: !s.error && !!s.plan });
  });
  oneWayBtn.addEventListener('click', () => onOneWay());

  for (const dir of ['out', 'back']) {
    tabs[dir].addEventListener('click', () => switchDir(dir));
  }
  dirs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = s.dir === 'out' ? 'back' : 'out';
    if (!tabs[next].disabled) { switchDir(next); tabs[next].focus(); }
  });
  function switchDir(dir) {
    if (s.dir === dir) return;
    s.dir = dir;
    fitNext = true;
    render();
    showMap();
  }

  cards.addEventListener('click', (e) => {
    const card = e.target.closest('.route-card');
    if (card) { select(s.dir, Number(card.dataset.i)); cards.querySelector('[aria-checked="true"]')?.focus(); }
  });
  cards.addEventListener('keydown', (e) => {
    const card = e.target.closest('.route-card');
    if (!card) return;
    const n = s.plan?.[s.dir]?.length ?? 0;
    const i = Number(card.dataset.i);
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      select(s.dir, (i + d + n) % n);
      cards.querySelector('[aria-checked="true"]')?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select(s.dir, i);
    }
  });

  /* ---------------- render ---------------- */
  /** Static text: labels, placeholders, options. */
  function paintStatic() {
    for (const end of ['from', 'to']) {
      const c = combos[end];
      c.label.textContent = t(`route.${end}`);
      c.input.placeholder = t('route.placeholder');
      c.clear.setAttribute('aria-label', t('route.clear'));
      c.clear.title = t('route.clear');
      if (!c.list.hidden) paintList(c, true);
    }
    swapBtn.setAttribute('aria-label', t('route.swap'));
    swapBtn.title = t('route.swap');
    retryBtn.textContent = t('route.retry');
    oneWayBtn.textContent = t('route.oneWay');
    depLabel.textContent = t('route.dep');
    tzNote.textContent = t('route.tz');
    retLabel.textContent = t('route.ret.label');
    const seg = segmented(
      [{ value: 'arrive', label: t('route.ret.arrive') }, { value: 'time', label: t('route.ret.time') }],
      s.retMode, setRetMode, t('route.ret.label'),
    ).el;
    retSeg.replaceWith(seg);
    retSeg = seg;
    retInput.setAttribute('aria-label', t('route.ret.time'));
    tagText.textContent = t('route.tag');
    agreeLabel.textContent = t('route.agree.label');
    agreeSel.innerHTML = '';
    for (const a of AGREEMENTS) agreeSel.append(h('option', { value: a }, t(`route.agree.${a}`)));
    dirs.setAttribute('aria-label', t('route.dirs'));
    tabs.out.textContent = t('route.dir.out');
    tabs.back.textContent = t('route.dir.back');
    cards.setAttribute('aria-label', t('route.cards'));
    paintMapText();
    mapApi?.setLabels?.(mapLabels());
  }

  function paintSeg() {
    retSeg.querySelectorAll('[role=radio]').forEach((b, i) => b.setAttribute('aria-checked', String((i === 0) === (s.retMode === 'arrive'))));
  }

  function setMsg(tone, text, retry, oneWay = false) {
    msg.hidden = !text;
    if (!text) return;
    msg.dataset.tone = tone;
    msgText.textContent = text;
    retryBtn.hidden = !retry;
    oneWayBtn.hidden = !oneWay;
  }

  function render() {
    const both = !!(s.from && s.to);
    // Messages: error, then way back failed, then a shared route that changed.
    const ek = errorKey(s.error);
    if (ek) setMsg('error', t(ek), true);
    else if (s.plan?.backError && s.roundTrip && !s.loading) {
      // The receipt meanwhile counts the way back's km but not its fees, and says so (T6): retry keeps
      // the trip (the way out comes from the router cache), or price one way only.
      setMsg('warn', t('route.backError', { reason: t(errorKey(s.plan.backError) ?? 'route.err.unavailable') }), true, true);
    } else if (s.altChanged) setMsg('info', t('route.altChanged'), false);
    else setMsg(null, null);

    when.hidden = !both;
    opts.hidden = !both;
    if (document.activeElement !== depInput) depInput.value = s.dep;
    retBox.hidden = !s.roundTrip;
    paintSeg();
    retInput.hidden = s.retMode !== 'time';
    if (document.activeElement !== retInput) retInput.value = s.retTime ?? '';
    paintRetHint();
    tagBox.checked = s.tag;
    agreeField.hidden = !s.tag;
    agreeSel.value = s.agreement;

    const hasBack = s.roundTrip && !!s.plan?.back.length;
    dirs.hidden = !hasBack;
    for (const dir of ['out', 'back']) {
      tabs[dir].setAttribute('aria-selected', String(s.dir === dir));
      tabs[dir].tabIndex = s.dir === dir ? 0 : -1;
    }

    const alts = s.plan?.[s.dir] ?? [];
    paintStatus();
    cards.hidden = !alts.length;
    paintCards();
    paintFerries();
  }

  /**
   * Ask for the selected way out's and way back's departures (both: the way back's times and tolls count
   * whichever tab shows). In the order they are met, one at a time, because each wait moves the next ferry's
   * time; and only once the route's times are final (the trace has answered).
   * -> { out, back }: [{ stop, got }] per ferry; got: null = no quay to ask for, else what departures.get gives.
   */
  function askFerries() {
    const found = { out: [], back: [] };
    let open = false; // an earlier time is still unknown: nothing after it can be asked yet
    for (const dir of s.roundTrip ? ['out', 'back'] : ['out']) {
      const alt = s.plan?.[dir]?.[s.sel[dir]];
      const departure = alt ? depOf(dir) : null;
      if (!departure) continue;
      const onArrival = dir === 'back' && ret() === 'arrive';
      if (!onArrival) open = false; // it leaves at its own time, whatever the way out does
      if (alt.gantryCheck === 'pending') open = true;
      for (const stop of ferryStops(alt, departure, { earlierFerry: onArrival && !waitsOf(s.plan.out[s.sel.out]).known })) {
        const got = !stop.from ? null : open ? { loading: true } : departures.get(stop, waitsChanged);
        if (got?.loading && !got.answer) open = true;
        found[dir].push({ stop, got });
      }
    }
    return found;
  }

  /** The departures block: the ferries of the selected route in the direction shown. */
  function paintFerries() {
    const rows = askFerries()[s.dir];
    ferryBox.hidden = !rows.length;
    ferryBox.innerHTML = '';
    if (!rows.length) return;
    ferryBox.setAttribute('aria-label', t('ferry.title'));
    ferryBox.append(h('p', { class: 'rf-title' }, t('ferry.title')));
    for (const { stop, got } of rows) {
      const view = !got ? { state: 'no-timetable' }
        : got.answer ? departureView(got.answer, { arrival: stop.arrival, now: new Date(), afterFerry: stop.afterFerry, stale: got.stale })
        : { state: got.loading ? 'loading' : 'error' };
      const text = ferryLines(stop, view);
      const row = h('div', { class: 'rf-row', 'data-state': view.state });
      const head = h('p', { class: 'rf-head' });
      head.append(h('span', { class: 'rf-name' }, stop.name ?? t('param.ferries')), ' ', h('span', { class: 'rf-at' }, text.at));
      row.append(head);
      if (text.times.length) {
        const ul = h('ul', { class: 'rf-times', 'aria-label': t('ferry.next') });
        for (const x of text.times) ul.append(h('li', {}, x));
        row.append(ul);
      }
      const line = h('p', { class: 'rf-wait' }, text.wait);
      if (view.state === 'error') {
        const again = h('button', { class: 'btn', type: 'button' }, t('route.retry'));
        again.addEventListener('click', () => { departures.retry(stop, waitsChanged); paintFerries(); ferryBox.focus(); });
        line.append(' ', again);
      }
      row.append(line);
      for (const n of text.notes) row.append(h('p', { class: 'rf-note' }, n));
      ferryBox.append(row);
    }
    if (ferryBox.querySelector('[data-state="ok"]')) {
      ferryBox.append(h('p', { class: 'rf-note' }, t('ferry.counted')));
      ferryBox.append(h('p', { class: 'rf-credit' }, t('ferry.credit'))); // whose times these are (D-158)
    }
  }
  // A page left open and looked at again: old answers are asked for once more.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !ferryBox.hidden) paintFerries(); });

  /** The status line: a long trip's progress (D-097), finding, refining, or nothing. */
  function paintStatus() {
    const alts = s.plan?.[s.dir] ?? [];
    const sel = alts[s.sel[s.dir]];
    const p = s.loading ? s.progress : null;
    status.textContent = p ? t('route.status.long', { done: p.done, total: p.total })
      : s.loading && !alts.length ? t('route.status.finding')
      : sel && sel.gantryCheck === 'pending' ? t('route.status.refining') : '';
  }

  function paintRetHint() {
    retHint.hidden = true;
    retHint.removeAttribute('data-tone');
    if (!s.roundTrip) return;
    const out = s.plan?.out[s.sel.out];
    const dep = osloWallToDate(s.dep);
    if (!out || !dep) return;
    const arrival = arrivalOf(out, dep);
    if (s.retMode === 'arrive') {
      retHint.textContent = t('route.ret.hint', { when: weekdayClock(arrival) });
      retHint.hidden = false;
    } else if (s.retTime && osloWallToDate(s.retTime) < arrival) {
      retHint.textContent = t('route.ret.early', { when: weekdayClock(arrival) });
      retHint.dataset.tone = 'info';
      retHint.hidden = false;
    }
  }

  function tagSpans(tags) {
    return tags.map((x) => h('span', { class: 'tag', 'data-tag': x }, t(`tag.${x}`)));
  }

  /** The selected route's passings as a receipt, in the fold-out under the cards. */
  function passingsOf(alt, departure, i) {
    const list = items(alt, { departure });
    if (!list.length) return;
    const ol = h('ol', { class: 'rc-items' });
    for (const it of list) {
      const li = h('li', { class: 'rc-item', 'data-kind': it.kind, 'data-counted': String(it.counted) });
      // DOM order = reading order (time, name, tags, note, price); CSS places the price.
      li.append(
        h('span', { class: 'rc-time' }, it.time ? clock(it.time) : ''),
        h('span', { class: 'rc-iname' }, it.kind === 'warning' ? t('route.item.unidentified') : it.kind === 'toll-abroad' ? t('route.item.abroad') : it.name ?? ''),
        ...tagSpans(it.tags),
      );
      if (it.note) li.append(h('span', { class: 'rc-note' }, t(`route.note.${it.note}`)));
      if (it.waitMin > 0) li.append(h('span', { class: 'rc-note' }, t('route.note.wait', { wait: duration(it.waitMin * 60) })));
      li.append(h('span', { class: 'lead' }), h('span', { class: 'rc-iprice' }, it.price != null && it.kind !== 'warning' ? money(it.price) : ''));
      ol.append(li);
    }
    passSum.textContent = t('route.passings', { n: list.length, route: t('route.card.name', { n: i + 1 }) });
    passings.append(ol);
    passings.open = s.passOpen;
    passings.hidden = false;
  }

  function paintCards() {
    const focused = cards.contains(document.activeElement) ? document.activeElement.dataset?.i : null;
    cards.innerHTML = '';
    passings.hidden = true;
    passings.querySelector('ol')?.remove();
    const alts = s.plan?.[s.dir] ?? [];
    if (!alts.length) return;
    const otherDir = s.dir === 'out' ? 'back' : 'out';
    const other = s.roundTrip ? s.plan[otherDir]?.[s.sel[otherDir]] ?? null : null;
    const v = values();
    const context = getContext(); // what the app's receipt also knows (T5): a missing energy figure
    const departure = depOf(s.dir);
    alts.forEach((alt, i) => {
      const selected = i === s.sel[s.dir];
      // One toll clock across both legs (D-146): this card with the selected other leg.
      const pair = s.roundTrip && other ? pairFor(s.plan, s.dir === 'out' ? i : s.sel.out, s.dir === 'out' ? s.sel.back : i) : null;
      const m = cardModel(alt, { otherAlt: s.dir === 'out' ? other : (s.plan.out[s.sel.out] ?? null), pair, values: v, roundTrip: s.roundTrip, via: s.via[s.dir][i] ?? [], selected, context, backError: s.plan.backError });
      const card = h('div', { class: 'route-card', role: 'radio', 'aria-checked': String(selected), tabindex: selected ? '0' : '-1', 'data-i': i, 'data-refining': m.refining });
      const head = h('div', { class: 'rc-head' });
      head.append(h('span', { class: 'rc-name' }, t('route.card.name', { n: i + 1 })));
      if (m.via.length) head.append(h('span', { class: 'rc-via' }, t('route.card.via', { roads: m.via.map(roadLabel).join(', ') })));
      // A card's total left an item out: it says so, as the receipt does (T5).
      if (m.total != null && !m.complete) head.append(h('span', { class: 'tag rc-partial', 'data-tag': 'partial' }, t('result.partial')));
      if (m.total != null) head.append(h('span', { class: 'rc-total', title: t('route.card.total') }, money(m.total)));
      const meta = h('div', { class: 'rc-meta' });
      const kmText = m.sailedKm >= 0.05 // sailing is not driving (D-145): the road km, then the sea km
        ? t('route.km.split', { road: `${num(m.km)} km`, ferry: `${num(m.sailedKm)} km` }) : `${num(m.km)} km`;
      meta.append(h('span', { class: 'rc-km' }, kmText), h('span', { class: 'rc-dur' }, cardTime(m)));
      const sums = h('dl', { class: 'rc-sums' });
      const sum = (label, amount, tags) => {
        const d = h('div');
        const dd = h('dd', {}, money(amount));
        for (const sp of tagSpans(tags)) dd.append(' ', sp);
        d.append(h('dt', {}, label), dd);
        sums.append(d);
      };
      sum(t('param.tolls'), m.tolls, m.tags.tolls);
      if (m.hasFerries) sum(t('param.ferries'), m.ferries, m.tags.ferries);
      card.append(head, meta, sums);
      if (selected) passingsOf(pairedAlt(alt, pair), departure, i);
      cards.append(card);
    });
    if (focused != null) cards.querySelector(`[data-i="${focused}"]`)?.focus();
  }

  paintStatic();
  render();

  /* ---------------- API ---------------- */
  return {
    el,
    detailEl,
    relabel() {
      paintStatic();
      render();
      showMap();
    },
    /** A shared link: plan it once (D-059). Returns the RouteUrl, or null when the URL holds no route. */
    readQuery(q) {
      const r = readRouteQuery(q);
      if (!r) return null;
      s.from = r.from;
      s.to = r.to;
      for (const end of ['from', 'to']) { combos[end].input.value = s[end].label; combos[end].clear.hidden = false; }
      if (r.dep) s.dep = r.dep;
      if (r.ret !== 'arrive') { s.retMode = 'time'; s.retTime = r.ret; }
      if (r.tag != null) s.tag = r.tag; // this view only: storage is written by the user's own clicks
      if (r.fdisc) s.agreement = r.fdisc;
      else if (r.tag != null) s.agreement = 'none';
      s.roundTrip = !!getValues().roundTrip;
      s.sel = { out: 0, back: 0 };
      s.wanted = { out: r.alt, back: r.balt };
      warmed = true;
      loadRouteDataOnce().then((d) => { data = d; }, () => {});
      ensureMap();
      plan();
      return r;
    },
    /** Route keys into the app's query (`own` is the app's). opts.privatePlaces: a shared link (T8). */
    writeQuery(q, opts = {}) {
      if (!(s.from && s.to)) return writeRouteQuery(q, { from: null, to: null });
      const alt = (dir) => {
        const a = s.plan?.[dir]?.[s.sel[dir]];
        if (a) return { idx: s.sel[dir], km: a.priced.distanceKm };
        return s.wanted?.[dir] ?? null; // still loading a shared link: keep what it asked for
      };
      return writeRouteQuery(q, {
        from: s.from, to: s.to, dep: s.dep,
        ret: s.roundTrip ? ret() : null,
        alt: alt('out'),
        balt: s.roundTrip ? alt('back') : null,
        tag: s.tag,
        fdisc: s.agreement,
      }, opts);
    },
    setRoundTrip(on) {
      on = !!on;
      if (on === s.roundTrip) return;
      s.roundTrip = on;
      if (!on && s.dir === 'back') { s.dir = 'out'; fitNext = true; showMap(); }
      if (on && s.from && s.to && !s.plan?.back.length) {
        plan({ keep: true }); // the way out comes from the router cache
        return;
      }
      if (s.plan && data) setPlan(s.plan);
      else render();
    },
    valuesChanged() {
      paintCards();
    },
    /** The car changed (fuel, length): reprice the plan we have, no network (D-063). */
    carChanged() {
      repriceNow();
    },
    active: () => !!(s.from && s.to),
    title: () => (s.from && s.to ? t('card.route', { from: s.from.label, to: s.to.label }) : null),
  };
}
