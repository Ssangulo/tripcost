// Input controls. Each slider pairs a large inline-editable value with a custom track
// (Baymard: always pair a slider with a typed value). Type any value; the track covers the usual range.

import { t, plain, num, unit, parse, decimalsOf, toDisplay, fromDisplay, converted } from './format.js';
import { noteText } from './notes.js';

const RESET_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.5-3.5"/><path d="M3 2.5V5h2.5"/></svg>';
const MINUS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const PLUS = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

const h = (tag, attrs = {}, html = '') => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    el.setAttribute(k, v === true ? '' : v);
  }
  if (html) el.innerHTML = html;
  return el;
};

const P = 1000; // slider positions

const toT = (p, v) => {
  const x = Math.min(1, Math.max(0, (v - p.min) / (p.max - p.min)));
  return p.scale === 'sqrt' ? Math.sqrt(x) : x;
};
const fromT = (p, x) => {
  const y = p.scale === 'sqrt' ? x * x : x;
  return snap(p, p.min + y * (p.max - p.min));
};
const snap = (p, v) => Number((Math.round(v / p.step) * p.step).toFixed(decimalsOf(p.step)));

let srcSeq = 0;
/** What a data node's figure is and where it comes from (notes.js), hidden until its badge is pressed. */
function sourceText(key, node, show) {
  const p = h('p', { class: 'src-text', id: `src-${++srcSeq}`, hidden: true });
  p.textContent = noteText(key, node, show);
  if (p.textContent && node.source.url) {
    p.append(' ');
    const a = h('a', { href: node.source.url, target: '_blank', rel: 'noopener' });
    a.textContent = new URL(node.source.url).hostname.replace(/^www\./, '');
    p.append(a);
  }
  return p;
}

/**
 * Slider + inline number. `param` from PARAMS; `node` = default data node;
 * `onChange(key, value, { reset })` (reset: true when the reset button restored the node's value).
 * `opts.field`: a plain number field, no track (the always-visible fuel price, D-095);
 * `opts.label`: label text in place of `param.<key>`.
 * Returns { el, set(value), setNode(node), setHint(text|null) }.
 * A node of kind 'example' shows no badge, notch, reset or source; `setNode` can switch a slider
 * between example and sourced (e.g. a 'route' node, D-054), so all of them are built up front.
 */
export function slider(param, node, value, onChange, opts = {}) {
  const id = `in-${param.key}`;
  // Money inputs are stored in the base currency and shown in the display currency (D-026).
  const isMoney = /money/.test(param.unit || '');
  // Shares (charge levels, 0–1) read as whole per cent.
  const isShare = param.unit === 'share';
  const show = (v) => (isMoney ? toDisplay(v) : isShare ? v * 100 : v);
  const back = (v) => (isMoney ? fromDisplay(v) : isShare ? v / 100 : v);
  const unitText = isShare ? '%' : unit(param.unit);
  const digits = (() => {
    if (isShare) return 0;
    if (!isMoney || !converted()) return decimalsOf(param.step);
    const s = toDisplay(param.step); // one step, in display units
    return s >= 0.5 ? 0 : Math.min(3, Math.ceil(-Math.log10(s)));
  })();
  const el = h('div', { class: opts.field ? 'ctl ctl-field' : 'ctl', 'data-key': param.key });

  const head = h('div', { class: 'ctl-head' });
  const label = h('label', { class: 'ctl-label', for: id });
  label.textContent = opts.label ?? t(`param.${param.key}`);
  // Example defaults (e.g. trip distance) are the user's own input: no badge, notch, reset or source.
  const isSourced = (n) => n.source.kind !== 'example';
  const badge = h('button', { class: 'badge', type: 'button', 'aria-expanded': 'false' });
  const reset = h('button', { class: 'ctl-reset', type: 'button', hidden: true }, RESET_ICON);
  head.append(label, h('span', { class: 'spacer' }), reset, badge);

  const val = h('div', { class: 'ctl-value' });
  const input = h('input', {
    class: 'ctl-num', id, type: 'text', inputmode: digits ? 'decimal' : 'numeric',
    autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: '–', // shown while the value is missing (D-135)
  });
  const u = h('span', { class: 'ctl-unit' });
  u.textContent = unitText;
  val.append(input, u);

  const track = h('div', { class: 'ctl-track' });
  const range = h('input', {
    class: 'ctl-range', type: 'range', min: 0, max: P, step: 1, tabindex: 0,
    'aria-label': label.textContent,
  });
  const tick = h('span', { class: 'ctl-tick' });
  track.append(tick, range);
  el.append(head, val);
  if (!opts.field) el.append(track);
  const hint = hintEl(param.key);
  el.append(hint.el);
  const withUnit = (v) => `${num(show(v), digits)}\u00a0${unitText}`;
  let src = sourceText(param.key, node, withUnit);
  el.append(src);
  badge.setAttribute('aria-controls', src.id);
  badge.addEventListener('click', () => {
    if (!src.textContent) return; // e.g. "From route": nothing to open
    const open = badge.getAttribute('aria-expanded') !== 'true';
    badge.setAttribute('aria-expanded', String(open));
    src.hidden = !open;
  });

  let cur = value;
  let def = node;

  // Size the field to its text. Modern engines do it in CSS (field-sizing); otherwise measure.
  const fit = () => {
    if (CSS.supports?.('field-sizing', 'content')) return;
    input.style.width = `${Math.max(2, input.value.length) * 0.62 + 0.3}em`;
  };
  const paint = (fromInput = false) => {
    // A missing value (no car yet, D-135; no official figure, D-115) shows an empty field, not 0.
    const blank = cur == null;
    const x = blank ? 0 : toT(param, cur);
    el.style.setProperty('--t', x);
    el.classList.toggle('is-blank', blank);
    range.value = Math.round(x * P);
    range.setAttribute('aria-valuetext', blank ? t('kind.missing') : `${num(show(cur), digits)} ${unitText}`);
    // Grouped digits when reading (13,500), plain while typing (13500).
    if (!fromInput) input.value = blank ? '' : document.activeElement === input ? plain(show(cur), digits) : num(show(cur), digits);
    fit();
    const sourced = isSourced(def);
    const changed = cur == null || def.value == null ? cur !== def.value : Math.abs(cur - def.value) > 1e-9;
    badge.hidden = !sourced;
    tick.hidden = !sourced || def.value == null;
    if (!sourced) { src.hidden = true; badge.setAttribute('aria-expanded', 'false'); }
    badge.dataset.kind = changed ? 'custom' : def.source.kind;
    badge.textContent = t(`kind.${badge.dataset.kind}`);
    badge.title = src.textContent ? t('ctl.source') : '';
    reset.hidden = !changed || !sourced;
    reset.title = def.value == null ? t('ctl.clear') : t('ctl.reset', { v: `${num(show(def.value), digits)} ${unitText}` });
    reset.setAttribute('aria-label', reset.title);
  };
  const paintDefault = () => {
    if (def.value == null) return; // no default to mark (the tick is hidden)
    tick.style.left = `${toT(param, def.value) * 100}%`;
    tick.title = t('ctl.default', { v: num(show(def.value), digits) });
  };
  const commit = (v, fromInput = false, info = {}) => {
    cur = v;
    paint(fromInput);
    onChange(param.key, v, info);
  };

  range.addEventListener('input', () => commit(fromT(param, range.value / P)));
  // Keyboard moves by one real step (shift = 10 steps), not by slider positions.
  range.addEventListener('keydown', (e) => {
    const big = e.shiftKey || e.key === 'PageUp' || e.key === 'PageDown' ? 10 : 1;
    const dir = { ArrowUp: 1, ArrowRight: 1, PageUp: 1, ArrowDown: -1, ArrowLeft: -1, PageDown: -1 }[e.key];
    if (dir) {
      e.preventDefault();
      commit(Math.max(param.min, snap(param, (cur ?? param.min) + dir * big * param.step)));
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      commit(e.key === 'Home' ? param.min : param.max);
    }
  });
  input.addEventListener('input', () => {
    const v = parse(input.value);
    fit();
    if (Number.isFinite(v) && v >= 0) commit(back(v), true);
  });
  input.addEventListener('blur', () => paint());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      commit(Math.max(0, snap(param, (cur ?? 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1) * param.step)));
    }
  });
  input.addEventListener('focus', () => { input.value = cur == null ? '' : plain(show(cur), digits); fit(); input.select(); });
  reset.addEventListener('click', () => commit(def.value, false, { reset: true }));

  paintDefault();
  paint();
  return {
    el,
    set(v) { cur = v; paint(); },
    setNode(n) {
      def = n;
      const s = sourceText(param.key, n, withUnit);
      s.id = src.id;
      s.hidden = src.hidden;
      src.replaceWith(s);
      src = s;
      paintDefault();
      paint();
    },
    setHint: hint.set,
  };
}

/**
 * Hint line under a control: the `param.<key>.hint` string if it exists; `set(text)` replaces it,
 * `set(null)` restores it. Hidden when empty.
 */
function hintEl(key) {
  const el = h('p', { class: 'ctl-hint' });
  const hintKey = `param.${key}.hint`;
  const fallback = () => (t(hintKey) !== hintKey ? t(hintKey) : '');
  const set = (text) => {
    el.textContent = text ?? fallback();
    el.hidden = !el.textContent;
  };
  set(null);
  return { el, set };
}

/** On/off switch with a label and optional hint. Returns { el, set(value), setHint(text|null) }. */
export function toggle(param, value, onChange) {
  const id = `in-${param.key}`;
  const el = h('div', { class: 'switch-row' });
  const txt = h('div', { class: 'txt' });
  const label = h('label', { class: 'ctl-label', for: id });
  label.textContent = t(`param.${param.key}`);
  txt.append(label);
  const hint = hintEl(param.key);
  txt.append(hint.el);
  const btn = h('button', { class: 'switch', id, type: 'button', role: 'switch', 'aria-checked': String(!!value) });
  btn.addEventListener('click', () => {
    const v = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(v));
    onChange(param.key, v);
  });
  el.append(txt, btn);
  return { el, set(v) { btn.setAttribute('aria-checked', String(!!v)); }, setHint: hint.set };
}

/** − n + stepper for small integers. */
export function stepper(param, value, onChange) {
  const el = h('div', { class: 'stepper' });
  const txt = h('div', { class: 'txt' });
  const label = h('span', { class: 'ctl-label', id: `lbl-${param.key}` });
  label.textContent = t(`param.${param.key}`);
  // The hint says who counts ("Including the driver", D-139) and is read with the buttons.
  const hint = hintEl(param.key);
  hint.el.id = `hint-${param.key}`;
  txt.append(label, hint.el);
  const box = h('div', { class: 'step-box', role: 'group', 'aria-labelledby': `lbl-${param.key}`, ...(hint.el.hidden ? {} : { 'aria-describedby': hint.el.id }) });
  const dec = h('button', { type: 'button', 'aria-label': t('ctl.decrease') }, MINUS);
  const out = h('output', { 'aria-live': 'polite' });
  const inc = h('button', { type: 'button', 'aria-label': t('ctl.increase') }, PLUS);
  box.append(dec, out, inc);
  el.append(txt, box);
  let cur = value;
  const paint = () => {
    out.textContent = num(cur);
    dec.disabled = cur <= param.min;
    inc.disabled = cur >= param.max;
  };
  const go = (d) => { cur = Math.min(param.max, Math.max(param.min, cur + d)); paint(); onChange(param.key, cur); };
  dec.addEventListener('click', () => go(-1));
  inc.addEventListener('click', () => go(1));
  paint();
  return { el, set(v) { cur = v; paint(); } };
}

/** Segmented single-choice control. options = [{value, label}]. */
export function segmented(options, value, onChange, ariaLabel) {
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': ariaLabel });
  const btns = options.map((o) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.value === value) });
    b.textContent = o.label;
    b.addEventListener('click', () => {
      btns.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      onChange(o.value);
    });
    el.append(b);
    return b;
  });
  const set = (v) => btns.forEach((b, i) => b.setAttribute('aria-checked', String(options[i].value === v)));
  // Arrow keys move the selection (radio group pattern).
  el.addEventListener('keydown', (e) => {
    const i = btns.findIndex((b) => b === document.activeElement);
    if (i < 0) return;
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const n = btns[(i + d + btns.length) % btns.length];
    n.focus();
    n.click();
  });
  return { el, set };
}

/**
 * A labelled single choice for a 'choice' param (season, plug-in habit; EV_PLAN V6): the label,
 * the segmented control (option labels `param.<key>.<option>`), the hint.
 * Returns { el, set(value), setHint(text|null) }.
 */
export function choice(param, value, onChange) {
  const el = h('div', { class: 'choice', 'data-key': param.key });
  const label = h('span', { class: 'ctl-label', id: `lbl-${param.key}` });
  label.textContent = t(`param.${param.key}`);
  const seg = segmented(param.options.map((o) => ({ value: o, label: t(`param.${param.key}.${o}`) })), value,
    (v) => onChange(param.key, v), null);
  seg.el.setAttribute('aria-labelledby', label.id);
  const hint = hintEl(param.key);
  el.append(label, seg.el, hint.el);
  return { el, set: seg.set, setHint: hint.set };
}
