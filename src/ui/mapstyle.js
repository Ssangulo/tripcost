// The map's style, built in code (D-031, D-060). Pure: no DOM, importable from Node for tests.
//
// Base map: OpenFreeMap's `openmaptiles` vector source. The layer set follows OpenFreeMap's
// "positron" style (layers, source-layers and filters read from
// https://tiles.openfreemap.org/styles/positron on 2026-12-04), trimmed to what a road-trip map needs
// and recoloured from the app's --map-* tokens. No sprite: nothing here uses icons.
//
// Our own overlays sit on top of the roads and under the labels:
//   tc-routes-alt     alternatives (grey, clickable: map.js listens on this layer)
//   tc-routes-casing  halo under the selected route
//   tc-routes-sel     selected route (ink)
//   tc-ferries        ferry legs, dashed (selected route in the ferry colour, others grey)
// fed by two GeoJSON sources, `tc-routes` and `tc-ferries` (see overlayData).

/** The one attribution line on the map (D-034). Licences require it; nothing else is shown (D-025). */
export const ATTRIBUTION = 'OpenFreeMap © OpenMapTiles · Data © OpenStreetMap · Statens vegvesen NLOD · Kartverket';

export const TILES = {
  url: 'https://tiles.openfreemap.org/planet',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
};

/** The only glyph stacks OpenFreeMap serves that we use. Markers (DOM) are in Barlow instead. */
export const FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'];

// Mirrors the --map-* tokens in src/ui/tokens.css (key = token name without --map-, camelCase).
// tests/mapstyle.test.js compares them, so change both together.
export const PALETTE = {
  light: {
    bg: '#eceef1',
    water: '#cbd5df',
    park: '#e2e7e1',
    wood: '#dbe1da',
    building: '#e1e3e8',
    boundary: '#b9bbc6',
    roadMinor: '#fafbfc',
    roadMajor: '#ffffff',
    roadMotorway: '#ffffff',
    roadCasing: '#d6d8df',
    label: '#60646c',
    labelHalo: '#eceef1',
    routeAlt: '#878a94',
    routeSel: '#1c2024',
    routeCasing: '#ffffff',
    ferry: '#3e5f80',
  },
  dark: {
    bg: '#18191c',
    water: '#1d2835',
    park: '#1a1e1b',
    wood: '#1b201c',
    building: '#202125',
    boundary: '#4a4f57',
    roadMinor: '#232529',
    roadMajor: '#2b2e33',
    roadMotorway: '#363a41',
    roadCasing: '#111113',
    label: '#8e929b',
    labelHalo: '#18191c',
    routeAlt: '#6f747d',
    routeSel: '#edeef0',
    routeCasing: '#111113',
    ferry: '#8fa9c4',
  },
};

const EMPTY = () => ({ type: 'FeatureCollection', features: [] });

/** A ferry span as [fromIdx, toIdx] or { fromIdx, toIdx } (the Route shape), clamped to the line. */
function span(f, n) {
  const [a, b] = Array.isArray(f) ? f : [f.fromIdx, f.toIdx];
  const from = Math.max(0, Math.min(a, b));
  const to = Math.min(n - 1, Math.max(a, b));
  return to > from ? [from, to] : null;
}

/**
 * GeoJSON for the overlay sources.
 * lines: [{ idx, coords: [[lon,lat],…], ferries: [[fromIdx, toIdx]] (or {fromIdx,toIdx}), selected }]
 * routes: one feature per line, the driven parts only (ferry spans cut out so the dashed ferry leg
 *   is not hidden under a solid line): LineString, or MultiLineString when a ferry splits it.
 * ferries: one LineString per ferry span, coords[fromIdx..toIdx] inclusive.
 * Every feature carries properties { idx, selected }.
 */
export function overlayData(lines = []) {
  const routes = EMPTY();
  const ferries = EMPTY();
  for (const line of lines) {
    const coords = line.coords || [];
    if (coords.length < 2) continue;
    const properties = { idx: line.idx, selected: !!line.selected };
    const spans = (line.ferries || []).map((f) => span(f, coords.length)).filter(Boolean)
      .sort((x, y) => x[0] - y[0]);
    const parts = [];
    let at = 0;
    for (const [from, to] of spans) {
      if (from > at) parts.push(coords.slice(at, from + 1));
      ferries.features.push({ type: 'Feature', properties: { ...properties },
        geometry: { type: 'LineString', coordinates: coords.slice(from, to + 1) } });
      at = Math.max(at, to);
    }
    if (at < coords.length - 1) parts.push(coords.slice(at));
    if (parts.length === 0) continue;
    routes.features.push({ type: 'Feature', properties,
      geometry: parts.length === 1
        ? { type: 'LineString', coordinates: parts[0] }
        : { type: 'MultiLineString', coordinates: parts } });
  }
  // Selected last, so it is drawn on top within a layer.
  routes.features.sort((a, b) => a.properties.selected - b.properties.selected);
  ferries.features.sort((a, b) => a.properties.selected - b.properties.selected);
  return { routes, ferries };
}

// ---- base layers ---------------------------------------------------------------------------------

const SRC = 'openmaptiles';
const isLine = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const isPoly = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const isPoint = ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false];
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];
const zoomExp = (base, ...stops) => ['interpolate', ['exponential', base], ['zoom'], ...stops];
const zoomLin = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];

// Road classes: E-roads in Norway are mostly `trunk`, so trunk is drawn with motorways.
const MOTORWAY = ['motorway', 'trunk'];
const MAJOR = ['primary', 'secondary', 'tertiary'];
const MINOR = ['minor', 'service'];

const placeName = ['coalesce', ['get', 'name:latin'], ['get', 'name']];

function baseLayers(p) {
  const road = (id, classes, minzoom, color, width, extra = {}) => ({
    id, type: 'line', source: SRC, 'source-layer': 'transportation', minzoom,
    filter: ['all', isLine, cls(...classes)],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, ...extra },
  });
  // Widths: casing = inner + about 1.5 px either side. Tunnels faded, bridges as plain roads.
  const tunnelFade = ['case', ['==', ['get', 'brunnel'], 'tunnel'], 0.5, 1];
  // [zoom, inner width, casing width] (a zoom curve can only be the top-level expression, so the
  // casing gets its own stops rather than inner + n).
  const W = {
    minor: [[11, 0.6, 0.6], [13, 1.6, 4], [20, 18, 24]],
    major: [[7, 0.6, 0.6], [10, 1.4, 3.4], [20, 22, 28]],
    motor: [[4, 0.8, 0.8], [8, 1.6, 3.4], [20, 28, 34]],
  };
  const inner = (k, base) => zoomExp(base, ...W[k].flatMap(([z, w]) => [z, w]));
  const outer = (k, base) => zoomExp(base, ...W[k].flatMap(([z, , c]) => [z, c]));
  const wMinor = inner('minor', 1.55);
  const wMajor = inner('major', 1.35);
  const wMotor = inner('motor', 1.4);
  const label = (id, filter, minzoom, size, font = 'Noto Sans Regular', extra = {}) => ({
    id, type: 'symbol', source: SRC, 'source-layer': 'place', minzoom,
    filter: ['all', isPoint, filter],
    layout: {
      'text-field': placeName,
      'text-font': [font],
      'text-size': size,
      'text-max-width': 8,
      'symbol-sort-key': ['coalesce', ['get', 'rank'], 99],
      ...extra,
    },
    paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.4, 'text-halo-blur': 0.5 },
  });

  return [
    { id: 'background', type: 'background', paint: { 'background-color': p.bg } },
    { id: 'landcover-wood', type: 'fill', source: SRC, 'source-layer': 'landcover', minzoom: 8,
      filter: ['all', isPoly, ['==', ['get', 'class'], 'wood']],
      paint: { 'fill-color': p.wood, 'fill-opacity': zoomLin(8, 0, 11, 1) } },
    { id: 'park', type: 'fill', source: SRC, 'source-layer': 'park', filter: isPoly,
      paint: { 'fill-color': p.park, 'fill-opacity': zoomLin(5, 0.5, 9, 1) } },
    { id: 'water', type: 'fill', source: SRC, 'source-layer': 'water',
      filter: ['all', isPoly, notTunnel], paint: { 'fill-color': p.water } },
    { id: 'waterway', type: 'line', source: SRC, 'source-layer': 'waterway', minzoom: 9,
      filter: ['all', isLine, notTunnel],
      paint: { 'line-color': p.water, 'line-width': zoomExp(1.3, 9, 0.5, 18, 4) } },
    { id: 'building', type: 'fill', source: SRC, 'source-layer': 'building', minzoom: 14,
      paint: { 'fill-color': p.building, 'fill-opacity': zoomLin(14, 0, 15, 1) } },
    { id: 'boundary-state', type: 'line', source: SRC, 'source-layer': 'boundary', minzoom: 7,
      filter: ['all', ['==', ['typeof', ['get', 'admin_level']], 'number'],
        ['>=', ['get', 'admin_level'], 3], ['<=', ['get', 'admin_level'], 4],
        ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.boundary, 'line-width': zoomLin(7, 0.6, 12, 1.2), 'line-dasharray': [2, 2], 'line-opacity': 0.6 } },
    { id: 'boundary-country', type: 'line', source: SRC, 'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.boundary, 'line-width': zoomLin(3, 0.8, 12, 2.4) } },
    // Ferry routes from the tiles: very faint, so our own ferry legs stand out.
    { id: 'ferry-line', type: 'line', source: SRC, 'source-layer': 'transportation', minzoom: 7,
      filter: ['all', isLine, cls('ferry')],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.boundary, 'line-opacity': 0.35, 'line-width': zoomLin(7, 0.6, 14, 1.4), 'line-dasharray': [3, 3] } },
    road('road-minor-casing', MINOR, 12, p.roadCasing, outer('minor', 1.55), { 'line-opacity': tunnelFade }),
    road('road-major-casing', MAJOR, 8, p.roadCasing, outer('major', 1.35), { 'line-opacity': tunnelFade }),
    road('road-motorway-casing', MOTORWAY, 5, p.roadCasing, outer('motor', 1.4), { 'line-opacity': tunnelFade }),
    road('road-minor', MINOR, 11, p.roadMinor, wMinor, { 'line-opacity': tunnelFade }),
    road('road-major', MAJOR, 7, p.roadMajor, wMajor, { 'line-opacity': tunnelFade }),
    road('road-motorway', MOTORWAY, 4, p.roadMotorway, wMotor, { 'line-opacity': tunnelFade }),
    // Labels (symbol layers): everything from here up stays above the routes.
    { id: 'water-label', type: 'symbol', source: SRC, 'source-layer': 'water_name', minzoom: 8,
      filter: isPoint,
      layout: { 'text-field': placeName, 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'text-max-width': 7 },
      paint: { 'text-color': p.label, 'text-halo-color': p.labelHalo, 'text-halo-width': 1.2, 'text-opacity': 0.8 } },
    label('label-village', ['==', ['get', 'class'], 'village'], 10, zoomExp(1.2, 10, 11, 14, 13)),
    label('label-town', ['==', ['get', 'class'], 'town'], 7, zoomExp(1.2, 7, 11, 12, 14)),
    label('label-city', ['all', ['==', ['get', 'class'], 'city'], ['!=', ['get', 'capital'], 2]], 4,
      zoomExp(1.2, 4, 11, 8, 14, 12, 18)),
    label('label-capital', ['all', ['==', ['get', 'class'], 'city'], ['==', ['get', 'capital'], 2]], 3,
      zoomExp(1.2, 3, 11, 8, 15, 12, 19), 'Noto Sans Bold'),
  ];
}

// ---- overlays ------------------------------------------------------------------------------------

const SEL = ['==', ['get', 'selected'], true];
const ALT = ['!=', ['get', 'selected'], true];
const wRoute = zoomLin(4, 3, 10, 4.5, 16, 7);
const wRouteCasing = zoomLin(4, 6, 10, 7.5, 16, 10);

function overlayLayers(p) {
  return [
    { id: 'tc-routes-alt', type: 'line', source: 'tc-routes', filter: ALT,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.routeAlt, 'line-width': wRoute } },
    { id: 'tc-routes-casing', type: 'line', source: 'tc-routes', filter: SEL,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.routeCasing, 'line-width': wRouteCasing } },
    { id: 'tc-routes-sel', type: 'line', source: 'tc-routes', filter: SEL,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.routeSel, 'line-width': wRoute } },
    { id: 'tc-ferries', type: 'line', source: 'tc-ferries',
      layout: { 'line-cap': 'butt', 'line-join': 'round', 'line-sort-key': ['case', SEL, 1, 0] },
      paint: {
        'line-color': ['case', SEL, p.ferry, p.routeAlt],
        'line-width': zoomLin(4, 2, 10, 3, 16, 4.5),
        'line-dasharray': [1.5, 1.5],
      } },
  ];
}

/**
 * The full MapLibre style for 'light' or 'dark' (anything else = light), with the overlay data
 * inline so a theme switch (`setStyle(…, { diff: true })`) keeps the routes. Same layer ids and
 * order in both themes; only paint colours differ.
 */
export function buildStyle(theme, overlays = overlayData([])) {
  const p = PALETTE[theme === 'dark' ? 'dark' : 'light'];
  const base = baseLayers(p);
  const firstSymbol = base.findIndex((l) => l.type === 'symbol');
  const layers = [...base.slice(0, firstSymbol), ...overlayLayers(p), ...base.slice(firstSymbol)];
  return {
    version: 8,
    name: `tripcost-${theme === 'dark' ? 'dark' : 'light'}`,
    glyphs: TILES.glyphs,
    sources: {
      [SRC]: { type: 'vector', url: TILES.url, attribution: ATTRIBUTION },
      'tc-routes': { type: 'geojson', data: overlays.routes },
      'tc-ferries': { type: 'geojson', data: overlays.ferries },
    },
    layers,
  };
}
