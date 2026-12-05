// D-031 / D-034 / D-060: the map style built in code (src/ui/mapstyle.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ATTRIBUTION, TILES, FONTS, PALETTE, overlayData, buildStyle } from '../src/ui/mapstyle.js';

const OVERLAYS = ['tc-routes-alt', 'tc-routes-casing', 'tc-routes-sel', 'tc-ferries'];
// OpenMapTiles schema layers this style may read (subset of the schema, openmaptiles.org/schema).
const OMT_LAYERS = new Set(['water', 'waterway', 'landcover', 'landuse', 'park', 'boundary', 'building',
  'transportation', 'transportation_name', 'place', 'water_name', 'aeroway', 'aerodrome_label',
  'mountain_peak', 'poi', 'housenumber']);

const fonts = (v, out = []) => {
  // text-font may be a literal array or an expression containing string literals.
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) fonts(x, out);
  return out;
};

test('attribution line is exact (D-034)', () => {
  assert.equal(ATTRIBUTION, 'OpenFreeMap © OpenMapTiles · Data © OpenStreetMap · Statens vegvesen NLOD · Kartverket');
  const s = buildStyle('light');
  assert.equal(s.sources.openmaptiles.attribution, ATTRIBUTION);
  assert.equal(s.sources.openmaptiles.url, TILES.url);
  assert.equal(s.glyphs, TILES.glyphs);
  assert.equal(s.sprite, undefined, 'no sprite: the style uses no icons');
});

test('light and dark have identical layer ids in the same order', () => {
  const ids = (t) => buildStyle(t).layers.map((l) => l.id);
  assert.deepEqual(ids('light'), ids('dark'));
  assert.equal(new Set(ids('light')).size, ids('light').length, 'layer ids are unique');
  // Only paint differs between themes.
  const strip = (t) => buildStyle(t).layers.map(({ paint, ...rest }) => rest);
  assert.deepEqual(strip('light'), strip('dark'));
});

test('every layer has a known source, source-layer and font', () => {
  for (const theme of ['light', 'dark']) {
    const s = buildStyle(theme);
    for (const l of s.layers) {
      if (l.type === 'background') continue;
      assert.ok(s.sources[l.source], `${l.id}: unknown source ${l.source}`);
      if (s.sources[l.source].type === 'vector') {
        assert.ok(OMT_LAYERS.has(l['source-layer']), `${l.id}: source-layer ${l['source-layer']}`);
      } else {
        assert.equal(l['source-layer'], undefined, `${l.id}: GeoJSON layers have no source-layer`);
      }
      if (l.layout?.['text-font']) {
        for (const f of fonts(l.layout['text-font'])) assert.ok(FONTS.includes(f), `${l.id}: font ${f}`);
      }
      assert.equal(l.layout?.['icon-image'], undefined, `${l.id}: no icons`);
    }
  }
});

test('overlay layers exist, in order, below the first symbol layer', () => {
  const s = buildStyle('dark');
  const ids = s.layers.map((l) => l.id);
  const at = OVERLAYS.map((id) => ids.indexOf(id));
  assert.ok(at.every((i) => i >= 0), `missing overlay: ${OVERLAYS.filter((_, k) => at[k] < 0)}`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'overlay order');
  const firstSymbol = s.layers.findIndex((l) => l.type === 'symbol');
  assert.ok(firstSymbol > 0, 'has labels');
  assert.ok(Math.max(...at) < firstSymbol, 'overlays sit under the labels');
  assert.equal(s.sources['tc-routes'].type, 'geojson');
  assert.equal(s.sources['tc-ferries'].type, 'geojson');
  for (const id of OVERLAYS.slice(0, 3)) assert.equal(s.layers[ids.indexOf(id)].source, 'tc-routes');
  assert.equal(s.layers[ids.indexOf('tc-ferries')].source, 'tc-ferries');
  assert.ok(s.layers[ids.indexOf('tc-ferries')].paint['line-dasharray'], 'ferry legs dashed');
});

test('overlayData: routes with ferry spans cut out, ferries sliced coords[fromIdx..toIdx]', () => {
  const coords = Array.from({ length: 10 }, (_, i) => [10 + i, 60 + i / 10]);
  const { routes, ferries } = overlayData([
    { idx: 0, coords, ferries: [[3, 5]], selected: true },
    { idx: 1, coords: coords.slice(0, 4), ferries: [], selected: false },
    { idx: 2, coords: [[1, 1]], ferries: [], selected: false }, // too short: skipped
  ]);
  assert.equal(routes.features.length, 2);
  assert.equal(ferries.features.length, 1);
  assert.deepEqual(ferries.features[0].geometry, { type: 'LineString', coordinates: coords.slice(3, 6) });
  assert.deepEqual(ferries.features[0].properties, { idx: 0, selected: true });
  const sel = routes.features.find((f) => f.properties.idx === 0);
  assert.deepEqual(sel.properties, { idx: 0, selected: true });
  assert.deepEqual(sel.geometry, { type: 'MultiLineString', coordinates: [coords.slice(0, 4), coords.slice(5)] });
  const alt = routes.features.find((f) => f.properties.idx === 1);
  assert.deepEqual(alt.geometry, { type: 'LineString', coordinates: coords.slice(0, 4) });
  assert.equal(routes.features.at(-1).properties.selected, true, 'selected drawn last');
  // Route-shaped ferries ({fromIdx, toIdx}) and a ferry at the very end of the line.
  const end = overlayData([{ idx: 3, coords, ferries: [{ fromIdx: 7, toIdx: 9 }], selected: false }]);
  assert.deepEqual(end.ferries.features[0].geometry.coordinates, coords.slice(7, 10));
  assert.deepEqual(end.routes.features[0].geometry, { type: 'LineString', coordinates: coords.slice(0, 8) });
  // Empty input gives empty collections.
  assert.deepEqual(overlayData([]), { routes: { type: 'FeatureCollection', features: [] },
    ferries: { type: 'FeatureCollection', features: [] } });
});

test('buildStyle carries the overlay data inline (theme switch keeps the routes)', () => {
  const ov = overlayData([{ idx: 0, coords: [[10, 60], [11, 61]], ferries: [], selected: true }]);
  const s = buildStyle('dark', ov);
  assert.equal(s.sources['tc-routes'].data, ov.routes);
  assert.equal(s.sources['tc-ferries'].data, ov.ferries);
});

test('PALETTE mirrors the --map-* tokens in tokens.css', () => {
  const css = readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8');
  const light = {};
  const dark = {};
  for (const m of css.matchAll(/--map-([\w-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{3,8})\s*,\s*(#[0-9a-fA-F]{3,8})\s*\)/g)) {
    const key = m[1].replace(/-(\w)/g, (_, c) => c.toUpperCase());
    light[key] = m[2].toLowerCase();
    dark[key] = m[3].toLowerCase();
  }
  assert.ok(Object.keys(light).length > 0, 'tokens.css has --map-* tokens');
  const lower = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.toLowerCase()]));
  assert.deepEqual(lower(PALETTE.light), light);
  assert.deepEqual(lower(PALETTE.dark), dark);
});
