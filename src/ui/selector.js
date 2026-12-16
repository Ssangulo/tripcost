// The cascading car selector (EV_PLAN V6, D-109, D-128): Make → Model → Year → Version.
// Make is an autocomplete (combo.js); a "make model" query also offers models, so "toyota cor"
// still jumps to the Corolla. Model, Year and Version are native selects, each enabled once the
// step before is chosen. No numbers here: the version list and labels come from src/model/car.js.
// Focus moves on only after a pick in the Make list: a native select fires `change` on every arrow
// key and typed letter, so moving focus there would break keyboard use (Tab moves on).

import { createCombo } from './combo.js';
import { fold, makes, models, searchIndex, modelKey, yearsIn, pickerVersions, hasFigures, versionLabels } from '../model/car.js';

const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

/**
 * @param {object} o
 * @param {object} o.texts   { make, makePlaceholder, model, year, version, choose, noFigure,
 *                             noResults, loadError, count(n), clear }
 * @param {object} o.words   versionLabel words (en/nb/es)
 * @param {() => Promise<object>} o.loadIndex           data/catalogue/index.json
 * @param {(file: string) => Promise<object>} o.loadMake data/catalogue/makes/<file>
 * @param {{ entry: object, year: number|null, v: string|null }|null} [o.initial]  a shared link's pick
 * @param {(sel: { entry: object|null, year: number|null, version: object|null }|null) => void} o.onChange
 *   null = cleared (back to the reference car); otherwise as far as it is chosen.
 * @returns {{ el: HTMLElement, reset(): void, destroy(): void }}
 */
export function createSelector(o) {
  const s = { make: null, entry: null, year: null, version: null, data: null, list: [] };
  let seq = 0; // the latest make-file load wins

  const el = h('div', 'car-sel-body');
  const field = (id, label) => {
    const wrap = h('div', 'sel-field');
    const lab = h('label', 'ctl-label', label);
    lab.htmlFor = id;
    const sel = h('select', 'select');
    sel.id = id;
    wrap.append(lab, sel);
    return { wrap, sel };
  };
  const model = field('sel-model', o.texts.model);
  const year = field('sel-year', o.texts.year);
  year.wrap.classList.add('sel-year');
  const ver = field('sel-ver', o.texts.version);

  const source = {
    async search(q) {
      const index = await o.loadIndex();
      const f = fold(q);
      const hit = (m) => fold(m.make).startsWith(f) || fold(m.make).split(' ').some((w) => w.startsWith(f));
      const mk = makes(index).filter(hit).slice(0, 8).map((m) => ({ kind: 'make', ...m }));
      const many = f.split(' ').length > 1;
      const mods = many || !mk.length
        ? searchIndex(index, q, { limit: 6 }).map((e) => ({ kind: 'model', make: e.make, makeFile: e.makeFile, entry: e }))
        : [];
      return [...mk, ...mods];
    },
  };
  const combo = createCombo({
    id: 'sel-make',
    label: o.texts.make,
    placeholder: o.texts.makePlaceholder,
    source,
    option: (r) => (r.kind === 'model'
      ? { label: `${r.make} ${r.entry.model}`, sub: `${r.entry.yearFrom}–${r.entry.yearTo}` }
      : { label: r.make }),
    onPick: (r) => {
      combo.setChosen({ kind: 'make', make: r.make, makeFile: r.makeFile });
      setMake(r, r.kind === 'model' ? r.entry : null, true);
    },
    onClear: () => { clearAll(); o.onChange(null); },
    onFocus: () => { o.loadIndex().catch(() => {}); },
    texts: { noResults: o.texts.noResults, error: () => o.texts.loadError, count: o.texts.count, clear: o.texts.clear },
  });
  combo.el.classList.add('sel-make');
  const row = h('div', 'sel-row');
  row.append(model.wrap, year.wrap);
  el.append(combo.el, row, ver.wrap);

  const fill = (sel, items, chosen) => {
    sel.innerHTML = '';
    const first = h('option', null, o.texts.choose);
    first.value = '';
    sel.append(first);
    for (const it of items) {
      const opt = h('option', null, it.label);
      opt.value = it.value;
      opt.selected = it.value === chosen;
      sel.append(opt);
    }
    sel.disabled = !items.length;
    if (chosen == null) sel.value = '';
  };

  /** Refill the selects from `from` on; the one the user is in is left alone (its type-ahead lives on). */
  function paint(from = 'model') {
    const steps = ['model', 'year', 'ver'];
    const at = (x) => steps.indexOf(x) >= steps.indexOf(from);
    if (at('model')) fill(model.sel, s.make ? (s.models ?? []).map((e) => ({ value: e.id, label: e.model })) : [], s.entry?.id ?? null);
    const years = s.entry && s.data ? yearsIn(s.data, modelKey(s.entry)) : [];
    if (at('year')) fill(year.sel, years.map((y) => ({ value: String(y), label: String(y) })), s.year ? String(s.year) : null);
    if (at('ver')) {
      const labels = versionLabels(s.list, o.words);
      fill(ver.sel, s.list.map((v, i) => ({
        value: v.v,
        label: hasFigures(v) ? labels[i] : `${labels[i]} (${o.texts.noFigure})`,
      })), s.version?.v ?? null);
    }
  }

  const report = () => o.onChange({ entry: s.entry, year: s.year, version: s.version });

  function listVersions() {
    s.list = s.entry && s.year && s.data ? pickerVersions(s.data, modelKey(s.entry), s.year) : [];
    // A year with one version picks it (D-128).
    s.version = s.list.length === 1 ? s.list[0] : (s.list.find((v) => v.v === s.version?.v) ?? null);
  }

  /** A make (and maybe its model) chosen: load its file, then fill the next step. */
  async function setMake(m, entry, focus, initial = null) {
    const my = ++seq;
    s.make = m.make;
    s.entry = entry;
    s.year = null;
    s.version = null;
    s.list = [];
    s.data = null;
    try {
      const index = await o.loadIndex();
      s.models = models(index, m.make);
      s.data = await o.loadMake(m.makeFile);
    } catch {
      if (my !== seq) return;
      s.models = [];
    }
    if (my !== seq) return;
    if (initial) {
      const years = entry ? yearsIn(s.data, modelKey(entry)) : [];
      s.year = years.includes(initial.year) ? initial.year : null;
      s.version = initial.v ? { v: initial.v } : null;
      listVersions();
    }
    paint();
    if (!initial) report();
    if (focus) (entry ? year.sel : model.sel).focus(); // after a deliberate pick in the Make list
  }

  model.sel.addEventListener('change', () => {
    s.entry = s.models.find((e) => e.id === model.sel.value) ?? null;
    s.year = null;
    s.version = null;
    s.list = [];
    paint('year');
    report();
  });
  year.sel.addEventListener('change', () => {
    s.year = Number(year.sel.value) || null;
    s.version = null;
    listVersions();
    paint('ver');
    report();
  });
  ver.sel.addEventListener('change', () => {
    s.version = s.list.find((v) => v.v === ver.sel.value) ?? null;
    report();
  });

  function clearAll() {
    ++seq;
    Object.assign(s, { make: null, entry: null, year: null, version: null, data: null, list: [], models: [] });
    paint();
  }

  paint();
  if (o.initial?.entry) {
    const e = o.initial.entry;
    combo.setChosen({ kind: 'make', make: e.make, makeFile: e.makeFile });
    setMake({ make: e.make, makeFile: e.makeFile }, e, false, o.initial);
  }

  return {
    el,
    /** Empty every step without reporting (a plate lookup took over). */
    reset() { combo.setChosen(null); clearAll(); },
    destroy() { ++seq; combo.destroy(); },
  };
}
