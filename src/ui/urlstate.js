// Inputs ⇄ query string. Pure (URLSearchParams only), so links can be tested in node.
// Values are stored in the base currency; only inputs that differ from their default are written.

/**
 * Model inputs from a query string. Starts from the defaults (`nodes`), then applies every
 * parameter the link carries. Old links (before D-067) may say `season=winter`: they open at the
 * car's own winter consumption unless the link also sets consumption itself.
 */
export function valuesFromQuery(q, params, nodes, car) {
  const values = {};
  for (const p of params) {
    values[p.key] = nodes[p.key].value;
    if (!q.has(p.key)) continue;
    const raw = q.get(p.key);
    if (p.type === 'bool') values[p.key] = raw === '1';
    else if (p.type === 'choice') {
      const opt = p.options.find((o) => (p.codes?.[o] ?? o) === raw);
      if (opt) values[p.key] = opt; // an unknown code keeps the default (old `season=winter` included)
    } else if (raw !== '' && Number.isFinite(+raw) && +raw >= 0) values[p.key] = +raw;
  }
  const winter = car?.context?.consumptionWinter?.value;
  if (q.get('season') === 'winter' && !q.has('consumptionL100') && winter != null) values.consumptionL100 = winter;
  return values;
}

/**
 * Writes every input that differs from its default into `q` (a URLSearchParams). A choice is
 * written as its short code (`season=s`/`w`); an input without a value is never written.
 */
export function writeValues(q, params, nodes, values) {
  for (const p of params) {
    const v = values[p.key];
    if (v === nodes[p.key].value || v == null) continue;
    if (p.type === 'choice') q.set(p.key, p.codes?.[v] ?? v);
    else q.set(p.key, p.type === 'bool' ? (v ? '1' : '0') : String(Number(v.toFixed(6))));
  }
  return q;
}

/** Keys whose value differs from the default: what "Use my own numbers" counts as changed. */
export const changedKeys = (params, nodes, values) =>
  params.filter((p) => {
    const v = values[p.key];
    const d = nodes[p.key].value;
    return typeof v === 'number' && typeof d === 'number' ? Math.abs(v - d) > 1e-9 : v !== d;
  }).map((p) => p.key);

/**
 * A picked car in a link (D-081, D-128): `car` = catalogue model id, `yr` = year, `v` = version id.
 * Old links carry only `car` + `yr` (and `picker=1`, now ignored): the version is still to choose.
 * → { id, year, v } or null.
 */
export function pickFromQuery(q) {
  const id = q.get('car');
  if (!id) return null;
  const year = Number(q.get('yr'));
  return { id, year: Number.isInteger(year) && year > 0 ? year : null, v: q.get('v') || null };
}

/** Writes a picked car (as far as it is chosen) into `q`. */
export function writePick(q, pick) {
  if (!pick?.id) return q;
  q.set('car', pick.id);
  if (pick.year) q.set('yr', String(pick.year));
  if (pick.year && pick.v) q.set('v', pick.v);
  return q;
}

/** `car=none`: no car chosen yet (D-135); written so a reload stays empty instead of opening the reference car. */
export const NO_CAR = 'none';

/**
 * Which car a link opens with (D-135): 'plate' (a `pc` key), 'pick' (a `car` key naming a model),
 * 'reference' (a link from before D-135: it carries `lang`, which every shared link has always
 * written, and no car, so it was made with the reference car), else 'none' (a first visit or
 * `car=none`).
 */
export function carOfQuery(q) {
  if (q.get('pc')) return 'plate';
  const id = q.get('car');
  if (id && id !== NO_CAR) return 'pick';
  if (!id && q.has('lang')) return 'reference';
  return 'none';
}
