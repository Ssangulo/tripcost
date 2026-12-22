// The Norwegian trade's used-car price guide ("BOL", November editions, PDFs on skatteetaten.no) →
// rows for scripts/build-depreciation.mjs (D-164). Input: `pdftotext -bbox` output, because the word
// coordinates give the model-year column exactly (`-layout` text shifts them). Nothing parsed here is
// ever written to the repo: only the derived statistics are.

const WORD = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)<\/word>/g;
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };
const unescape = (s) => s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, (e) => ENT[e]);

/** Words of one page as { x (centre), x0, y, t }, sorted top-down then left-right. */
export function wordsOf(page) {
  return [...page.matchAll(WORD)].map((m) => ({ x: (+m[1] + +m[3]) / 2, x0: +m[1], y: (+m[2] + +m[4]) / 2, t: unescape(m[5]) }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Words grouped into lines: a word within `tol` of the line's first word belongs to it. */
export function linesOf(words, tol = 2.6) {
  const lines = [];
  for (const w of words) {
    const l = lines[lines.length - 1];
    if (l && w.y - l.y <= tol) l.words.push(w); else lines.push({ y: w.y, words: [w] });
  }
  for (const l of lines) l.words.sort((a, b) => a.x - b.x);
  return lines;
}

const firstInt = (s) => { const m = /\d+/.exec(s ?? ''); return m ? Number(m[0]) : null; };

/** One page → { title, rows, lost }; `lost` counts price-like numbers that sit in no year column. */
export function parsePage(page) {
  const lines = linesOf(wordsOf(page));
  const text = (l) => l.words.map((w) => w.t).join(' ');
  const top = lines.filter((l) => l.y < 30).flatMap((l) => l.words).filter((w) => w.x > 450 && w.x < 690);
  const title = top.map((w) => w.t).join(' ').replace(/\s+\d+$/, '').trim();
  const yearLine = lines.find((l) => l.words.filter((w) => /^20\d\d$/.test(w.t) && w.x > 330).length >= 6);
  const headLine = lines.find((l) => ['vekt', 'hk', 'ccm'].every((k) => l.words.some((w) => w.t === k)));
  if (!yearLine || !headLine) return { title, rows: [], lost: 0 };
  const cols = yearLine.words.filter((w) => /^20\d\d$/.test(w.t) && w.x > 330).map((w) => ({ year: +w.t, x: w.x }));
  const half = Math.abs(cols[1].x - cols[0].x) / 2;
  const at = Object.fromEntries(['vekt', 'hk', 'co2', 'ccm', 'ut', 'inn'].map((k) => [k, headLine.words.find((w) => w.t === k)?.x]));
  const colOf = (x) => cols.find((c) => Math.abs(c.x - x) < half);
  // The mileage each column assumes: "16 000" printed as two words.
  const km = {};
  for (const w of headLine.words.concat(lines.filter((l) => l !== headLine && Math.abs(l.y - headLine.y) < 4).flatMap((l) => l.words))) {
    const c = w.x > 330 && /^\d+$/.test(w.t) && colOf(w.x);
    if (c) km[c.year] = (km[c.year] ?? '') + w.t;
  }
  const rows = [];
  let lost = 0;
  let model = '';
  for (const l of lines) {
    if (l.y <= headLine.y + 3) continue;
    if (/^[-+–]/.test(l.words[0].t)) continue; // equipment lines
    const near = (k, d) => l.words.filter((w) => at[k] != null && Math.abs(w.x - at[k]) <= d).map((w) => w.t);
    const kgText = near('vekt', 12).find((t) => /^\d\.\d{3}$/.test(t));
    const hk = firstInt(near('hk', 12)[0]);
    if (!kgText || !hk) continue;
    const prices = l.words.filter((w) => w.x > at.inn + 11);
    const values = {};
    for (const w of prices) {
      if (!/^\d{1,4}$|^\d\.\d{3}$/.test(w.t)) continue;
      const c = colOf(w.x);
      if (c) values[c.year] = (values[c.year] ?? '') + w.t.replace('.', ''); else lost += 1;
    }
    if (!Object.keys(values).length) continue;
    const names = l.words.filter((w) => w.x < at.vekt - 35);
    // The model name is printed once, at the left margin, on the first row of its block.
    const head = names.filter((w) => w.x0 < 45);
    if (head.length && head[0].x0 < 30) model = head.map((w) => w.t).join(' ');
    const name = names.map((w) => w.t).join(' ').trim();
    rows.push({
      title, model, name, kg: Number(kgText.replace('.', '')), hk,
      co2: near('co2', 18).join(''), cc: Number((near('ccm', 12).find((t) => /^[\d.]+$/.test(t)) ?? '').replace('.', '') || NaN),
      inn: near('inn', 11).find((t) => /^\d{1,2}\.\d{2}$/.test(t)) ?? null,
      values: Object.fromEntries(Object.entries(values).map(([y, v]) => [y, Number(v)])),
      km: Object.fromEntries(Object.entries(km).map(([y, v]) => [y, Number(v)])),
    });
  }
  return { title, rows, lost };
}

/** A whole guide → { rows, lost, pages }. */
export function parseGuide(html) {
  const pages = html.split('<page ').slice(1).map(parsePage);
  return { rows: pages.flatMap((p) => p.rows), lost: pages.reduce((s, p) => s + p.lost, 0), pages: pages.length };
}

/** OFV fuel codes → our groups; other fuels (gas, hydrogen) are left out. */
const OFV_GROUP = { B: 'petrol', D: 'diesel', BE: 'hev', EB: 'hev', DE: 'hev', ED: 'hev', BEL: 'phev', EBL: 'phev', DEL: 'phev', EDL: 'phev', E: 'bev' };

/** OFV new-car price list (`pdftotext -layout`; power is kW/hk to 2018 and hk/kW after) → [{ name, group, hk, kg, cc, price }], passenger cars. */
export function parseNewPrices(text) {
  const out = [];
  const LINE = /^\s*(\S.*?)\s{2,}([BDE]{1,2}L?)\s+(?!KAS)[A-ZÆØÅ0-9]{2,3}\s+\d\s+\d\s+(?:\d+\/(\d+)|na\/na)\s+(\d+)\/(\d+)\s+\S+\s+(?:\d{1,2}[AM]\s+)?(\d{4})\s+(\d{4})\s.*?((?:\d )?\d{2,3} \d{3})\s*$/;
  for (const l of text.split('\n')) {
    const m = LINE.exec(l);
    if (!m || !OFV_GROUP[m[2]]) continue;
    out.push({ name: m[1], group: OFV_GROUP[m[2]], cc: m[3] ? +m[3] : 0, hk: Math.max(+m[4], +m[5]), kg: +m[7], price: +m[8].replace(/ /g, '') });
  }
  return out;
}
