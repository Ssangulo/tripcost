// Builds data/countries/no-land-border.json: the land of Norway's neighbours (Sweden, Finland,
// Russia) inside a box around mainland Norway, plus two sea polygons: one box over the Baltic Sea
// and the Gulf of Bothnia, and Swedish waters of the Skagerrak and Kattegat. src/model/route/geo.js `inNorway(p)` = inside the box and outside all of these (phase E4,
// D-097). Sea near the Norwegian coast therefore counts as Norway, so coastal roads and fjord ferries
// stay Norwegian whatever the coastline's resolution.
//
// Run by hand (no CI):  node scripts/build-no-border.mjs [path/to/ne_10m_admin_0_countries.geojson]
// Without a path it downloads the file (one request, ~13 MB) from the Natural Earth repository.
// Source: Natural Earth 1:10m Cultural Vectors, Admin 0 – Countries (public domain).
//
// Steps: clip each neighbour polygon to the box (Sutherland–Hodgman), simplify (Douglas–Peucker,
// SIMPLIFY_DEG), drop rings smaller than MIN_RING_KM2 and rings wholly inside the Baltic box, round
// to 4 decimals (~10 m). Checks: every Norwegian mainland vertex lies inside the box and outside the sea
// polygons; how many land just inside a neighbour after simplification is reported.
import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { norwayTest } from '../src/model/route/geo.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'countries', 'no-land-border.json');
const NE_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson';

/** [west, south, east, north] around mainland Norway (Svalbard and Jan Mayen are outside). */
export const BOX = [3, 57.9, 31.5, 71.5];
/** The Baltic Sea, the Gulf of Bothnia and the Gulf of Finland side of the box: no Norway there. */
export const BALTIC = [16, 57.9, 31.5, 66];
/**
 * Swedish waters of the Skagerrak and Kattegat, south of Hvaler and the Iddefjord: without it a
 * Swedish bridge over the sea (the Uddevalla bridge, Tjörn) would count as Norway. Its east side runs
 * over Swedish land, which the Sweden ring already covers. Checked: no Norwegian vertex inside.
 */
export const SWEDISH_WEST_COAST = [[10.9, 57.9], [10.9, 58.96], [11.12, 58.985], [11.3, 58.9], [12.0, 58.4], [12.0, 57.9], [10.9, 57.9]];
const NEIGHBOURS = ['SWE', 'FIN', 'RUS'];
const SIMPLIFY_DEG = 0.002;
const MIN_RING_KM2 = 0.5;

const round4 = (x) => Math.round(x * 1e4) / 1e4;

/** Sutherland–Hodgman clip of one ring to an axis-aligned box. */
function clipRing(ring, [w, s, e, n]) {
  const edges = [
    [(p) => p[0] >= w, (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= e, (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= s, (a, b) => [a[0] + ((b[0] - a[0]) * (s - a[1])) / (b[1] - a[1]), s]],
    [(p) => p[1] <= n, (a, b) => [a[0] + ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]), n]],
  ];
  let pts = ring.slice(0, -1);
  for (const [inside, cut] of edges) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
    pts = out;
    if (pts.length === 0) break;
  }
  return pts.length >= 3 ? [...pts, pts[0]] : null;
}

/** Douglas–Peucker on an open polyline (planar degrees; fine at this tolerance). */
function simplifyLine(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = pts[a];
    const [x2, y2] = pts[b];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const d = len > 0 ? Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1) / len : Math.hypot(x - x1, y - y1);
      if (d > best) [best, bi] = [d, i];
    }
    if (best > tol) {
      keep[bi] = 1;
      stack.push([a, bi], [bi, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Simplify a closed ring: split at the vertex farthest from the first so both halves keep shape. */
function simplifyRing(ring, tol) {
  const open = ring.slice(0, -1);
  let far = 0;
  let fd = -1;
  for (let i = 1; i < open.length; i++) {
    const d = Math.hypot(open[i][0] - open[0][0], open[i][1] - open[0][1]);
    if (d > fd) [fd, far] = [d, i];
  }
  const a = simplifyLine(open.slice(0, far + 1), tol);
  const b = simplifyLine([...open.slice(far), open[0]], tol);
  const out = [...a, ...b.slice(1)];
  return out.length >= 4 ? out : null;
}

/** Ring area in km² (equirectangular at the ring's mean latitude). */
function areaKm2(ring) {
  const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * kx * ring[i + 1][1] * 110.57 - ring[i + 1][0] * kx * ring[i][1] * 110.57;
  return Math.abs(a) / 2;
}

const insideBox = ([x, y], [w, s, e, n]) => x >= w && x <= e && y >= s && y <= n;

async function main() {
  const path = process.argv[2];
  const text = path ? await readFile(path, 'utf8') : await (await fetch(NE_URL)).text();
  const ne = JSON.parse(text);
  const byCode = (c) => ne.features.find((f) => f.properties.ADM0_A3 === c);
  const polygons = [];
  for (const code of NEIGHBOURS) {
    const f = byCode(code);
    if (!f) throw new Error(`${code} missing from the Natural Earth file`);
    const multi = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of multi) {
      // Outer rings only: lakes inside a neighbour are still that neighbour.
      const clipped = clipRing(poly[0], BOX);
      if (!clipped) continue;
      if (clipped.every((p) => insideBox(p, BALTIC))) continue;
      const simple = simplifyRing(clipped, SIMPLIFY_DEG);
      if (!simple || areaKm2(simple) < MIN_RING_KM2) continue;
      polygons.push({ country: code, ring: simple.map(([x, y]) => [round4(x), round4(y)]) });
    }
  }
  const baltic = [[BALTIC[0], BALTIC[1]], [BALTIC[2], BALTIC[1]], [BALTIC[2], BALTIC[3]], [BALTIC[0], BALTIC[3]], [BALTIC[0], BALTIC[1]]];
  const notNorway = { value: [...polygons.map((p) => ({ country: p.country, ring: p.ring })), { country: 'sea', ring: baltic }, { country: 'sea', ring: SWEDISH_WEST_COAST }] };
  const seaOnly = norwayTest({ box: { value: BOX }, notNorway: { value: notNorway.value.filter((r) => r.country === 'sea') } });
  const inNorway = norwayTest({ box: { value: BOX }, notNorway });

  // Checks on Norway's own mainland outline (50–72°N, east of 0°: not Svalbard, Jan Mayen or Bouvet).
  const nor = byCode('NOR');
  let bad = 0;
  let inSea = 0;
  let outside = 0;
  let n = 0;
  for (const poly of nor.geometry.coordinates) {
    for (const [x, y] of poly[0]) {
      if (y > 72 || y < 50 || x < 0) continue;
      n++;
      if (!insideBox([x, y], BOX)) outside++;
      else if (!seaOnly([x, y])) inSea++;
      // Border vertices are shared, so a few land just inside a neighbour after simplification:
      // reported, not fatal. tests/route-geo.test.js checks named places on both sides.
      else if (!inNorway([x, y])) bad++;
    }
  }
  console.log(`Norway mainland vertices: ${n}, outside the box: ${outside}, inside a neighbour ring: ${bad}`);
  if (outside > 0) throw new Error('the box cuts mainland Norway');
  if (inSea > 0) throw new Error(`${inSea} Norwegian vertices inside a sea polygon`);

  const out = {
    _comment: 'Where Norway is not, inside a box around mainland Norway: the land of Sweden, Finland and Russia (Natural Earth 1:10m, clipped to the box, simplified), one box over the Baltic Sea and the Gulf of Bothnia, and Swedish waters south of Hvaler. inNorway(p) in src/model/route/geo.js = inside `box` and outside every ring of `notNorway` (D-097). Sea near the Norwegian coast counts as Norway. Built by scripts/build-no-border.mjs; do not edit by hand.',
    id: 'no-land-border',
    box: {
      value: BOX,
      unit: 'degrees [west, south, east, north], WGS84',
      source: { kind: 'assumption', text: 'A box around mainland Norway (Lindesnes 58.0°N to Nordkinn 71.1°N, Utsira to Grense Jakobselv 30.8°E); Svalbard and Jan Mayen are outside it. Checked by the build script against Natural Earth\'s outline of Norway. [A-25]', date: '2026-12-11' },
    },
    notNorway: {
      value: notNorway.value,
      unit: 'outer rings of [lon, lat], WGS84, 4 decimals',
      source: { kind: 'published', ref: 'natural-earth', text: `Natural Earth 1:10m Admin 0 – Countries (${NEIGHBOURS.join(', ')}), clipped to the box, simplified to ${SIMPLIFY_DEG}°, rings under ${MIN_RING_KM2} km² dropped; plus two sea polygons where no part of Norway lies (checked against Natural Earth): the box ${JSON.stringify(BALTIC)} over the Baltic Sea and the Gulf of Bothnia, and Swedish waters of the Skagerrak and Kattegat south of Hvaler.`, date: '2026-12-11' },
    },
  };
  const json = JSON.stringify(out, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1,$2]');
  await writeFile(OUT, json + '\n');
  console.log(`wrote ${OUT}: ${polygons.length} rings + 2 sea polygons, ${polygons.reduce((s, p) => s + p.ring.length, 0)} vertices, ${(json.length / 1024).toFixed(0)} kB`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
