// The short explanation behind an input's badge (D-162): what the figure is and where it comes from,
// in the page language (i18n `src.*`). The text stored with the data is the project's internal record
// (assumption ids, decisions, method); it feeds docs/SOURCES.md and is never shown on the page.

import { t, num, monthYear } from './format.js';

const has = (key) => t(key) !== key;

/**
 * The i18n key for an input's data node, or null: the node's own `source.note.key` (figures built
 * at run time), else `src.<input>.<kind>`, else `src.<input>`; an empty figure without its own
 * words gets the general `src.missing`.
 */
export function noteKey(param, node) {
  const { kind, note } = node.source;
  const keys = note ? [`src.${note.key}`]
    : kind === 'missing' ? [`src.${param}.missing`, 'src.missing']
      : [`src.${param}.${kind}`, `src.${param}`];
  return keys.find(has) ?? null;
}

/** "2026-10" → { month: 'October 2026' }, "2026-Q3" → { quarter: '3', year: '2026' }. */
function dateVars(date) {
  const q = /^(\d{4})-Q(\d)$/.exec(date ?? '');
  if (q) return { year: q[1], quarter: q[2] };
  return /^\d{4}-\d{2}/.test(date ?? '') ? { month: monthYear(date) } : {};
}

/**
 * The explanation's text ('' when there is nothing to say). `show(v)` writes a value of this input
 * with its unit, in the display currency; {v}, {low} and {high} come from the node itself, so no
 * figure is repeated in the strings.
 */
export function noteText(param, node, show) {
  const key = noteKey(param, node);
  if (!key) return '';
  const vars = dateVars(node.source.date);
  for (const [k, v] of Object.entries({ v: node.value, low: node.low, high: node.high })) if (v != null) vars[k] = show(v);
  for (const [k, v] of Object.entries(node.source.note?.vars ?? {})) vars[k] = num(v, Number.isInteger(v) ? 0 : String(v).split('.')[1].length);
  const register = `src.register.${node.source.ref}`;
  if (has(register)) vars.register = t(register);
  return t(key, vars);
}
