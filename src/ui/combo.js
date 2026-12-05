// Generic ARIA 1.2 combobox (list autocomplete), the same markup and keys as the route planner's
// From/To fields (route.js makeCombo), for any source with `search(q, { signal })`.
// Keys: ↑/↓ move (wrapping), Enter picks (or picks the top result once pending results land),
// Escape closes or restores the chosen label, Tab closes.

import { createAutocomplete } from '../route/geocode.js';

const h = (tag, attrs = {}, text) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  if (text != null) el.textContent = text;
  return el;
};

let liveEl;
/** One shared polite live region announcing result counts. */
function announce(text) {
  if (!liveEl) {
    liveEl = h('span', { class: 'sr-only', 'aria-live': 'polite' });
    document.body.append(liveEl);
  }
  liveEl.textContent = text;
}

/**
 * @param {object} o
 * @param {string} o.id               input id
 * @param {string} o.label            visible label
 * @param {string} [o.placeholder]
 * @param {{search(q:string,{signal:AbortSignal}):Promise<any[]>}} o.source
 * @param {(r:any)=>{label:string,sub?:string}} o.option   how a result reads in the list
 * @param {(r:any)=>void} o.onPick
 * @param {()=>void} [o.onClear]
 * @param {()=>void} [o.onFocus]      e.g. start loading data
 * @param {{noResults:string,error:(err:any)=>string,count:(n:number)=>string,clear:string}} o.texts
 * @param {number} [o.delayMs]
 */
export function createCombo({ id, label, placeholder, source, option, onPick, onClear, onFocus, texts, delayMs = 120 }) {
  const wrap = h('div', { class: 'combo-field' });
  const lab = h('label', { class: 'ctl-label', for: id }, label);
  const combo = h('div', { class: 'combo' });
  const input = h('input', {
    id, class: 'combo-input', type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': `${id}-list`,
    'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder,
  });
  const clear = h('button', { class: 'combo-clear', type: 'button', hidden: true, 'aria-label': texts.clear, title: texts.clear }, '×');
  const list = h('ul', { id: `${id}-list`, class: 'combo-list', role: 'listbox', hidden: true });
  combo.append(input, clear, list);
  wrap.append(lab, combo);

  const c = { results: [], active: -1, pending: false, pickOnResults: false, error: null, chosen: null };

  const ac = createAutocomplete({
    geocoder: source,
    delayMs,
    onResults(results) {
      c.pending = false;
      c.error = null;
      c.results = results;
      c.active = results.length ? 0 : -1;
      if (c.pickOnResults) {
        c.pickOnResults = false;
        if (results.length) { pick(results[0]); return; }
      }
      paint(input.value.trim().length >= 2);
    },
    onError(err) {
      c.pending = false;
      c.pickOnResults = false;
      c.results = [];
      c.error = err;
      paint(true);
    },
  });

  function paint(open) {
    list.innerHTML = '';
    if (c.error) {
      list.append(h('li', { class: 'combo-empty', 'data-tone': 'error' }, texts.error(c.error)));
    } else if (!c.results.length) {
      if (open && !c.pending) { list.append(h('li', { class: 'combo-empty' }, texts.noResults)); announce(texts.count(0)); }
    } else {
      c.results.forEach((r, i) => {
        const o = option(r);
        const li = h('li', { id: `${id}-opt-${i}`, class: 'combo-opt', role: 'option', 'aria-selected': String(i === c.active), 'data-i': i });
        li.append(h('span', { class: 'combo-label' }, o.label));
        if (o.sub) li.append(h('span', { class: 'combo-sub' }, o.sub));
        list.append(li);
      });
      if (open) announce(texts.count(c.results.length));
    }
    const show = open && list.children.length > 0;
    list.hidden = !show;
    input.setAttribute('aria-expanded', String(show));
    if (show && c.active >= 0) {
      input.setAttribute('aria-activedescendant', `${id}-opt-${c.active}`);
      list.children[c.active]?.scrollIntoView?.({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  }

  function pick(r) {
    if (!r) return;
    c.chosen = r;
    input.value = option(r).label;
    clear.hidden = false;
    c.results = [];
    ac.cancel();
    paint(false);
    onPick(r);
  }

  input.addEventListener('focus', () => onFocus?.());
  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    c.error = null;
    c.pending = input.value.trim().length >= 2;
    ac.input(input.value);
    if (!c.pending) { c.results = []; paint(false); }
  });
  input.addEventListener('keydown', (e) => {
    const open = !list.hidden;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!c.results.length) return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      c.active = open ? (c.active + d + c.results.length) % c.results.length : (d > 0 ? 0 : c.results.length - 1);
      paint(true);
    } else if (e.key === 'Enter') {
      if (c.chosen && input.value === option(c.chosen).label) return;
      if (c.pending) { e.preventDefault(); c.pickOnResults = true; } else if (c.results.length) {
        e.preventDefault();
        pick(c.results[open ? Math.max(0, c.active) : 0]);
      }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); paint(false); } else if (c.chosen) input.value = option(c.chosen).label;
    } else if (e.key === 'Tab') paint(false);
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (combo.contains(document.activeElement)) return;
      paint(false);
      c.pickOnResults = false;
      if (!input.value.trim()) { if (c.chosen) doClear(); } else if (c.chosen && input.value !== option(c.chosen).label) input.value = option(c.chosen).label;
    }, 0);
  });
  list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the input
  list.addEventListener('click', (e) => {
    const li = e.target.closest('.combo-opt');
    if (li) pick(c.results[Number(li.dataset.i)]);
  });
  const life = new AbortController(); // the document listener goes away with destroy()
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) paint(false); }, { signal: life.signal });

  function doClear() {
    input.value = '';
    clear.hidden = true;
    ac.cancel();
    c.results = [];
    c.chosen = null;
    paint(false);
    onClear?.();
  }
  clear.addEventListener('click', () => { doClear(); input.focus(); });

  return {
    el: wrap,
    input,
    /** Show a chosen value without searching (e.g. from a shared link). */
    setChosen(r) { c.chosen = r; input.value = r ? option(r).label : ''; clear.hidden = !r; },
    /** Drop the document listener and any pending search (before a re-render replaces it). */
    destroy() { life.abort(); ac.cancel(); },
  };
}
