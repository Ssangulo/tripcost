import { compute, range, relativeBounds } from '../model/cost.js';
import { PARAMS, PARAM, defaultNodes } from '../model/defaults.js';
import { t, loadStrings, setLocale, money, num, unit, decimalsOf } from './format.js';
import { slider, toggle, stepper, segmented } from './controls.js';

const CAR_URL = 'data/cars/passat_b6_bkc.json';
const LANGS = ['en', 'nb', 'es'];
const COMPONENTS = ['fuel', 'tyres', 'wear', 'extras']; // fixed order = fixed colour slots

const $ = (s) => document.querySelector(s);
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

const state = { lang: 'en', season: 'summer', values: {}, theme: 'auto' };
let car, country, nodes;
const ctl = {}; // key -> control API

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

function readUrl() {
  const q = new URLSearchParams(location.search);
  if (q.get('season') === 'winter') state.season = 'winter';
  nodes = defaultNodes(car, country, state.season);
  for (const p of PARAMS) {
    state.values[p.key] = nodes[p.key].value;
    if (!q.has(p.key)) continue;
    const raw = q.get(p.key);
    if (p.type === 'bool') state.values[p.key] = raw === '1';
    else if (Number.isFinite(+raw) && +raw >= 0) state.values[p.key] = +raw;
  }
}

let urlTimer;
function writeUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    const q = new URLSearchParams();
    q.set('lang', state.lang);
    if (state.season !== 'summer') q.set('season', state.season);
    for (const p of PARAMS) {
      const v = state.values[p.key];
      if (v === nodes[p.key].value) continue;
      q.set(p.key, p.type === 'bool' ? (v ? '1' : '0') : String(v));
    }
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }, 250);
}

async function init() {
  [car, country] = await Promise.all([CAR_URL, `data/countries/${'no'}.json`].map((u) => fetch(u).then((r) => r.json())));
  state.lang = pickLang();
  readUrl();
  try { state.theme = localStorage.getItem('tripcost.theme') || 'auto'; } catch {}
  await setLang(state.lang);
}

async function setLang(lang) {
  state.lang = lang;
  try { localStorage.setItem('tripcost.lang', lang); } catch {}
  await loadStrings(lang);
  setLocale(country.locales[lang], country.currency);
  document.documentElement.lang = lang === 'nb' ? 'nb' : lang;
  renderAll();
  writeUrl();
}

/* ---------------- header ---------------- */

const THEME_ICONS = {
  auto: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 3a7 7 0 0 1 0 14z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="3.5"/><path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4"/></svg>',
  dark: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z"/></svg>',
};

function renderHeader() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.title = `${t('app.name')}: ${t('app.title')}`;
  $('#car-chip').textContent = car.name;
  $('#car-chip').title = `${t('app.car')}: ${car.name}`;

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
  };
  paintTheme();
}

/* ---------------- controls ---------------- */

const GROUPS = [
  { id: 'trip', comp: null },
  { id: 'fuel', comp: 'fuel' },
  { id: 'tyres', comp: 'tyres' },
  { id: 'wear', comp: 'wear' },
  { id: 'extras', comp: 'extras' },
  { id: 'ownership', comp: 'ownership' },
];

function onChange(key, value) {
  state.values[key] = value;
  if (key === 'diy') paintWearRate();
  update();
  writeUrl();
}

function makeControl(key) {
  const p = PARAM[key];
  const v = state.values[key];
  if (p.type === 'bool') return (ctl[key] = toggle(p, v, onChange));
  if (p.type === 'stepper') return (ctl[key] = stepper(p, v, onChange));
  return (ctl[key] = slider(p, nodes[key], v, onChange));
}

const groupRate = {};

function renderControls() {
  const root = $('#controls');
  root.innerHTML = '';
  GROUPS.forEach((g, i) => {
    const sec = h('section', 'group');
    sec.setAttribute('aria-labelledby', `g-${g.id}`);
    const head = h('div', 'group-head');
    head.append(h('span', 'group-num', String(i + 1).padStart(2, '0')));
    const title = h('h2', 'group-title');
    title.id = `g-${g.id}`;
    if (g.comp) {
      const sw = h('span', 'swatch');
      sw.style.setProperty('--c', `var(--c-${g.comp})`);
      title.append(sw);
    }
    title.append(t(`group.${g.id}.title`));
    head.append(title);
    const rate = h('span', 'group-rate');
    groupRate[g.id] = rate;
    head.append(rate);
    head.append(h('p', 'group-desc', t(`group.${g.id}.desc`)));
    sec.append(head);

    const body = h('div', 'group-body');
    const keys = PARAMS.filter((p) => p.group === g.id && !p.advanced).map((p) => p.key);

    if (g.id === 'fuel') {
      const row = h('div', 'season-row');
      const lbl = h('span', 'ctl-label', t('param.season'));
      row.append(lbl, segmented(
        ['summer', 'winter'].map((s) => ({ value: s, label: t(`season.${s}`) })),
        state.season, setSeason, t('param.season'),
      ).el);
      body.append(row);
    }

    if (g.id === 'wear') {
      body.append(makeControl('diy').el);
      const rates = h('div');
      rates.id = 'wear-rates';
      rates.append(makeControl('workshopRate').el, makeControl('diyRate').el);
      body.append(rates);
      body.append(makeControl('wearPartsPerKm').el);
      const adv = document.createElement('details');
      adv.className = 'adv';
      adv.append(h('summary', null, t('advanced')));
      adv.append(makeControl('wearLabourHoursPer1000Km').el);
      body.append(adv);
      const line = h('div', 'calc-line');
      line.id = 'wear-line';
      body.append(line);
      if (car.wear.items.length === 0) body.append(h('p', 'note', t('wear.placeholder')));
      paintWearRate();
    } else {
      const multi = ['extras', 'ownership', 'tyres'].includes(g.id);
      if (multi) body.classList.add('two');
      for (const k of keys) body.append(makeControl(k).el);
    }
    sec.append(body);
    root.append(sec);
  });
}

function paintWearRate() {
  const diy = state.values.diy;
  ctl.workshopRate.el.hidden = diy;
  ctl.diyRate.el.hidden = !diy;
}

function setSeason(s) {
  state.season = s;
  nodes = defaultNodes(car, country, s);
  state.values.consumptionL100 = nodes.consumptionL100.value;
  ctl.consumptionL100.setNode(nodes.consumptionL100);
  ctl.consumptionL100.set(state.values.consumptionL100);
  update();
  writeUrl();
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
  r.innerHTML = `
    <p class="result-heading"></p>
    <p class="hero num" id="hero"></p>
    <div class="hero-sub" id="hero-sub"></div>
    <div class="range" id="range"></div>
    <div class="per-person" id="per-person"></div>
    <div class="bar" id="bar" role="img"></div>
    <ul class="receipt" id="receipt"></ul>
    <div class="own">
      <span class="own-label"></span>
      <span class="own-amt" id="own-amt"></span>
      <span class="own-note" id="own-note"></span>
    </div>
    <p class="insight" id="insight"></p>`;
  r.querySelector('.result-heading').textContent = t('result.heading');
  r.querySelector('.own-label').textContent = t('result.withOwnership');
  shown = 0;
}

function bounds() {
  const b = {};
  for (const p of PARAMS) {
    const rb = relativeBounds(state.values[p.key], nodes[p.key]);
    if (rb) b[p.key] = rb;
  }
  return b;
}

function update() {
  const v = state.values;
  const r = compute(v);
  const rg = range(v, bounds());
  const pk = (x) => money(x, 2);

  // Group headers: live per-km rate of each component
  const setRate = (id, html) => { if (groupRate[id]) groupRate[id].innerHTML = html; };
  setRate('fuel', `<b class="num">${pk(r.perKm.fuel)}</b>/km`);
  setRate('tyres', `<b class="num">${pk(r.perKm.tyres)}</b>/km`);
  setRate('wear', `<b class="num">${pk(r.perKm.wear)}</b>/km`);
  setRate('extras', `<b class="num">${money(r.trip.extras)}</b>`);
  setRate('ownership', `<b class="num">${pk(r.perKm.ownership)}</b>/km`);
  setRate('trip', `<b class="num">${num(r.km)}</b> km`);
  const wl = $('#wear-line');
  if (wl) wl.innerHTML = `= ${t('wear.rateLine', { rate: `<b class="num">${pk(r.perKm.wear)}</b>`, labour: money(r.labourRate) })}`;

  // Hero
  tween($('#hero'), r.marginal);
  const sub = $('#hero-sub');
  sub.innerHTML = '';
  sub.append(h('span', 'num', t('result.perKm', { v: pk(r.perKm.marginal) })));
  sub.append(h('span', 'num', t(v.roundTrip ? 'result.return' : 'result.oneWay', { km: `${num(r.km)} km` })));

  const rgEl = $('#range');
  const spread = rg.high.marginal - rg.low.marginal > 0.5;
  rgEl.hidden = !spread;
  if (spread) {
    rgEl.innerHTML = '';
    const bar = h('span', 'range-bar');
    const txt = h('span', 'num', t('result.range', { lo: money(rg.low.marginal), hi: money(rg.high.marginal) }));
    rgEl.title = t('result.range.why');
    rgEl.append(bar, txt);
  }

  const pp = $('#per-person');
  pp.hidden = r.people < 2;
  pp.textContent = r.people > 1 ? t('result.perPerson', { v: money(r.perPerson.marginal), n: r.people }) : '';

  renderBar(r);
  renderReceipt(r);

  // Ownership: beside, never mixed in (D-008)
  $('#own-amt').textContent = money(r.total);
  $('#own-note').textContent = t('result.withOwnership.note', { own: money(r.ownership), km: `${num(v.annualKm)} km` });

  // Insight: the point of the whole tool
  const ins = $('#insight');
  ins.hidden = !(r.fuelOnly > 0);
  if (r.fuelOnly > 0) ins.textContent = t('result.fuelOnly', { fuel: money(r.fuelOnly), x: num(r.marginal / r.fuelOnly, 1) });

  // Mini bar (mobile)
  const mini = $('#mini');
  mini.innerHTML = `<div><div class="mini-sub">${t('result.total')}</div><div class="mini-amt">${money(r.marginal)}</div></div><div class="mini-sub num">${pk(r.perKm.marginal)}/km</div>`;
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
    seg.style.setProperty('--c', `var(--c-${c})`);
    seg.style.flex = `${share} 1 0`;
    seg.tabIndex = 0;
    seg.setAttribute('aria-label', `${t(`comp.${c}`)}: ${money(val)}, ${num(share * 100)} %`);
    if (share * width > 40) seg.textContent = `${num(share * 100)}%`;
    const show = () => {
      tip.innerHTML = `<b>${t(`comp.${c}`)}</b> · ${money(val)} · ${num(share * 100)}%`;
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
  const placeholder = car.wear.items.length === 0;
  for (const c of COMPONENTS) {
    const li = h('li');
    const sw = h('span', 'swatch');
    sw.style.setProperty('--c', `var(--c-${c})`);
    const name = h('span', 'name', t(`comp.${c}`));
    if (c === 'wear' && placeholder) {
      const b = h('span', 'badge', t('kind.placeholder'));
      b.dataset.kind = 'placeholder';
      name.append(b);
    }
    const pk = h('span', 'pk', c === 'extras' ? '' : `${money(r.perKm[c], 2)}/km`);
    li.append(sw, name, h('span', 'lead'), pk, h('span', 'amt', money(r.trip[c])));
    ul.append(li);
  }
  const tot = h('li', 'total');
  tot.append(h('span'), h('span', 'name', t('result.total')), h('span', 'lead'), h('span', 'pk', `${money(r.perKm.marginal, 2)}/km`), h('span', 'amt', money(r.marginal)));
  ul.append(tot);
}

/* ---------------- method & sources ---------------- */

function renderMethod() {
  const m = $('#method');
  m.innerHTML = '';
  m.append(h('h2', null, t('method.title')));
  m.append(h('p', null, t('method.lede')));
  const ul = h('ul', 'formulas');
  for (const k of ['trip', 'fuel', 'tyres', 'wear', 'ownership', 'range']) ul.append(h('li', null, t(`method.${k}`)));
  m.append(ul);
  m.append(h('h3', null, t('method.sources')));
  const table = h('table', 'src-table');
  table.innerHTML = `<thead><tr><th>${t('method.col.input')}</th><th>${t('method.col.value')}</th><th></th><th>${t('method.col.basis')}</th></tr></thead>`;
  const tb = h('tbody');
  for (const p of PARAMS) {
    const n = nodes[p.key];
    if (p.type === 'bool' || n.source.kind === 'example') continue;
    const tr = h('tr');
    const d = decimalsOf(p.step);
    tr.append(h('td', null, t(`param.${p.key}`)));
    const bnd = n.low !== undefined ? ` (${num(n.low, d)}–${num(n.high, d)})` : '';
    tr.append(h('td', 'v', `${num(n.value, d)} ${unit(p.unit)}${bnd}`));
    const k = h('td');
    const b = h('span', 'badge', t(`kind.${n.source.kind}`));
    b.dataset.kind = n.source.kind;
    k.append(b);
    tr.append(k);
    const txt = h('td', 't', n.source.text);
    if (n.source.url) {
      txt.append(' ');
      const a = h('a', null, new URL(n.source.url).hostname);
      a.href = n.source.url; a.target = '_blank'; a.rel = 'noopener';
      txt.append(a);
    }
    tr.append(txt);
    tb.append(tr);
  }
  table.append(tb);
  m.append(table);

  const f = $('#footer');
  f.innerHTML = '';
  f.append(h('span', null, t('footer.text')));
  for (const [k, href] of [['footer.methods', 'docs/METHODS.md'], ['footer.decisions', 'docs/DECISIONS.md']]) {
    const a = h('a', null, t(k));
    a.href = href;
    f.append(a);
  }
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
  renderMethod();
  watchHero();
}

let resizeTimer;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(update, 120); });

init().catch((err) => {
  console.error(err);
  document.querySelector('#controls').textContent = `Could not load data: ${err.message}. Serve the folder over http (python3 -m http.server).`;
});
