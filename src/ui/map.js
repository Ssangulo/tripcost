// The route map (D-031, D-034, D-060). DOM only; the style itself is built by mapstyle.js.
// MapLibre is imported on first use from vendor/maplibre/ (its worker file sits beside it and is
// found by MapLibre itself, from the module's own URL). No t() calls here: route.js passes every
// string already localised in `labels`.

import { buildStyle, overlayData } from './mapstyle.js';

const LIB = new URL('../../vendor/maplibre/maplibre-gl.mjs', import.meta.url).href;
const CSS = new URL('../../vendor/maplibre/maplibre-gl.css', import.meta.url).href;

// UI view constants, not model values (D-094).
// Pan limit: Europe with margins, Iceland/Canaries to the Urals' foot. [[west, south], [east, north]]
const MAX_BOUNDS = [[-32, 27], [50, 75]];
// First view, before any route: Trondheim, zoomed out so Scandinavia and northern Europe show
// (the 620×340 desktop map spans about 56–69°N, 17°W–37°E).
const START_CENTER = [10.395, 63.43]; // [lon, lat]
const START_ZOOM = 3;
// The phone strip (page ≤ 560 px wide, app.css) is smaller, so it starts further out (≈ 55–70°N).
const START_ZOOM_NARROW = 2.5;
const NARROW_PX = 560;
const HIT_PX = 10; // click/hover tolerance around a grey route line

const FERRY_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 10.5h11l-1.6 3H4.1z"/><path d="M4.5 10.5V7h7v3.5"/><path d="M8 7V3.5"/><path d="M6 5h4"/></svg>';

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const darkQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);
const round5 = (v) => Math.round(v * 1e5) / 1e5;

/** 'light' | 'dark': the theme button's override (html[data-theme]) wins, else the OS setting. */
export function effectiveTheme() {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return darkQuery()?.matches ? 'dark' : 'light';
}

function unavailable(cause) {
  const err = new Error('map-unavailable', cause ? { cause } : undefined);
  err.code = 'map-unavailable';
  return err;
}

/** MapLibre 6 needs WebGL 2 (no WebGL 1 fallback), so test exactly that before loading 1.1 MB. */
function hasWebGL2() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function injectCss() {
  if (document.querySelector('link[data-maplibre-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS;
  link.dataset.maplibreCss = '';
  document.head.append(link);
}

function localeFor(labels) {
  const out = {};
  if (labels.map) out['Map.Title'] = labels.map;
  if (labels.zoomIn) out['NavigationControl.ZoomIn'] = labels.zoomIn;
  if (labels.zoomOut) out['NavigationControl.ZoomOut'] = labels.zoomOut;
  if (labels.gestureWindows) out['CooperativeGesturesHandler.WindowsHelpText'] = labels.gestureWindows;
  if (labels.gestureMac) out['CooperativeGesturesHandler.MacHelpText'] = labels.gestureMac;
  if (labels.gestureMobile) out['CooperativeGesturesHandler.MobileHelpText'] = labels.gestureMobile;
  return out;
}

/**
 * createMap(container, { labels, onSelect(idx), onDrag(end, { lon, lat }) }) -> Promise<MapApi>
 * Rejects with err.code === 'map-unavailable' when WebGL 2 is missing or MapLibre cannot start.
 * Resolves as soon as the map exists; show() may be called at once (applied when the style loads).
 */
export async function createMap(container, { labels = {}, onSelect, onDrag, formatPrice } = {}) {
  if (!hasWebGL2()) throw unavailable();
  injectCss();
  let ml;
  try {
    ml = await import(LIB);
  } catch (e) {
    throw unavailable(e);
  }

  let theme = effectiveTheme();
  let lines = []; // current MapView.lines (selection kept here so select() can redraw)
  let overlays = overlayData([]);
  let loaded = false;
  let destroyed = false;
  let lastView = null;
  let currentLabels = { ...labels };
  let markers = [];
  const pins = { from: null, to: null };

  let map;
  try {
    map = new ml.Map({
      container,
      style: buildStyle(theme, overlays),
      center: START_CENTER,
      zoom: container.clientWidth > 0 && container.clientWidth < NARROW_PX ? START_ZOOM_NARROW : START_ZOOM,
      maxBounds: MAX_BOUNDS,
      locale: localeFor(currentLabels),
      cooperativeGestures: true,
      attributionControl: { compact: false },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
      renderWorldCopies: false,
      fadeDuration: reducedMotion() ? 0 : 300,
    });
  } catch (e) {
    throw unavailable(e);
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false, visualizePitch: false }), 'top-right');

  // Tile/glyph failures (offline) are not fatal: the routes, markers and cards still work. Log once.
  let warned = false;
  map.on('error', (e) => {
    if (!warned) { warned = true; console.warn('map:', e?.error?.message || e); }
  });

  const pushOverlays = () => {
    if (!loaded) return;
    map.getSource('tc-routes')?.setData(overlays.routes);
    map.getSource('tc-ferries')?.setData(overlays.ferries);
  };
  map.once('load', () => {
    if (destroyed) return;
    loaded = true;
    pushOverlays();
  });

  // ---- route selection: click a grey line; pointer cursor over it ----------------------------
  const altAt = (point) => {
    if (!loaded || !map.getLayer('tc-routes-alt')) return null;
    const box = [[point.x - HIT_PX, point.y - HIT_PX], [point.x + HIT_PX, point.y + HIT_PX]];
    const hit = map.queryRenderedFeatures(box, { layers: ['tc-routes-alt'] })[0];
    return hit ? Number(hit.properties.idx) : null;
  };
  map.on('click', (e) => {
    const idx = altAt(e.point);
    if (idx != null && onSelect) onSelect(idx);
  });
  map.on('mousemove', (e) => {
    map.getCanvas().style.cursor = altAt(e.point) != null ? 'pointer' : '';
  });
  map.on('mouseout', () => { map.getCanvas().style.cursor = ''; });

  // ---- theme ---------------------------------------------------------------------------------
  const restyle = () => {
    const next = effectiveTheme();
    if (destroyed || next === theme) return;
    theme = next;
    map.setStyle(buildStyle(theme, overlays), { diff: true });
  };
  const mq = darkQuery();
  mq?.addEventListener?.('change', restyle);
  document.addEventListener('tripcost:theme', restyle);

  // ---- labels ----------------------------------------------------------------------------------
  const pinTitle = (end, place) => {
    const base = end === 'from' ? currentLabels.pinFrom : currentLabels.pinTo;
    return [base, place?.label].filter(Boolean).join(': ');
  };
  function setLabels(next = {}) {
    currentLabels = { ...currentLabels, ...next };
    // MapLibre reads its UI strings when it builds each control, so update the live DOM as well.
    Object.assign(map._locale || {}, localeFor(currentLabels));
    const root = map.getContainer();
    const set = (sel, text) => {
      if (!text) return;
      for (const el of root.querySelectorAll(sel)) { el.title = text; el.setAttribute('aria-label', text); }
    };
    set('.maplibregl-ctrl-zoom-in', currentLabels.zoomIn);
    set('.maplibregl-ctrl-zoom-out', currentLabels.zoomOut);
    if (currentLabels.map) map.getCanvas().setAttribute('aria-label', currentLabels.map);
    const mac = map.cooperativeGestures?._bypassKey === 'metaKey';
    const desk = mac ? currentLabels.gestureMac : currentLabels.gestureWindows;
    const d = root.querySelector('.maplibregl-desktop-message');
    if (d && desk) d.textContent = desk;
    const m = root.querySelector('.maplibregl-mobile-message');
    if (m && currentLabels.gestureMobile) m.textContent = currentLabels.gestureMobile;
    for (const end of ['from', 'to']) {
      const el = pins[end]?.getElement();
      if (el) {
        const tl = pinTitle(end, lastView?.[end]);
        el.title = tl;
        el.setAttribute('aria-label', tl);
      }
    }
  }

  // ---- markers -------------------------------------------------------------------------------
  function markerEl(mk) {
    const el = document.createElement('div');
    el.className = `mk mk-${mk.kind === 'warning' ? 'warn' : mk.kind}`;
    if (mk.uncertain) el.dataset.uncertain = '';
    if (mk.muted) el.dataset.muted = '';
    if (mk.title) el.title = mk.title;
    // The selected card lists the same items, so the markers are not announced twice.
    el.setAttribute('aria-hidden', 'true');
    if (mk.kind === 'ferry') el.insertAdjacentHTML('beforeend', FERRY_ICON);
    const text = mk.kind === 'warning' ? '?' : mk.text; // warning: "?" + title (design contract)
    if (text) {
      const span = document.createElement('span');
      span.className = 'mk-text';
      span.textContent = text;
      el.append(span);
    }
    if (mk.count > 1) {
      const c = document.createElement('span');
      c.className = 'mk-count';
      c.textContent = `×${mk.count}`;
      el.append(c);
    }
    return el;
  }

  function setPin(end, place) {
    if (!place) {
      pins[end]?.remove();
      pins[end] = null;
      return;
    }
    const lnglat = [place.lon, place.lat];
    if (!pins[end]) {
      const el = document.createElement('div');
      el.className = 'mk mk-pin';
      el.dataset.end = end;
      const marker = new ml.Marker({ element: el, anchor: 'center', draggable: !!onDrag });
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat();
        onDrag?.(end, { lon: round5(lng), lat: round5(lat) });
      });
      pins[end] = marker.setLngLat(lnglat).addTo(map);
    } else {
      pins[end].setLngLat(lnglat);
    }
    const el = pins[end].getElement();
    const tl = pinTitle(end, place);
    el.title = tl;
    el.setAttribute('aria-label', tl);
  }

  function fit(view) {
    const pts = [];
    for (const l of view.lines || []) for (const c of l.coords || []) pts.push(c);
    for (const p of [view.from, view.to]) if (p) pts.push([p.lon, p.lat]);
    if (pts.length === 0) return;
    let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of pts) {
      if (lon < w) w = lon; if (lon > e) e = lon;
      if (lat < s) s = lat; if (lat > n) n = lat;
    }
    const { clientWidth: cw, clientHeight: ch } = map.getContainer();
    // Room for the centred price pills and the zoom buttons on the right; never more than a
    // quarter of a small map.
    const pad = (v, size) => Math.max(8, Math.min(v, Math.floor(size / 4)));
    const padding = { top: pad(36, ch), bottom: pad(48, ch), left: pad(36, cw), right: pad(52, cw) };
    const opts = { padding, maxZoom: 12, animate: !reducedMotion(), duration: 600 };
    if (w === e && s === n) map.jumpTo({ center: [w, s], zoom: 11 });
    else map.fitBounds([[w, s], [e, n]], opts);
  }

  // ---- clustering: markers closer than CLUSTER_PX on screen merge into one (summed price + count),
  // so a city's tolls don't pile up and hide the pins. Redone after every move/zoom.
  const CLUSTER_PX = 46;
  let rawMarkers = [];
  function cluster() {
    const groups = [];
    for (const mk of rawMarkers) {
      const pt = map.project(mk.lonlat);
      const g = groups.find((x) => x.kind === mk.kind && Math.hypot(x.pt.x - pt.x, x.pt.y - pt.y) < CLUSTER_PX);
      if (g) g.items.push(mk);
      else groups.push({ kind: mk.kind, pt, items: [mk] });
    }
    return groups.map(({ kind, items }) => {
      if (items.length === 1) return items[0];
      const known = items.filter((m) => typeof m.price === 'number');
      const sum = known.reduce((a, m) => a + m.price, 0);
      const lon = items.reduce((a, m) => a + m.lonlat[0], 0) / items.length;
      const lat = items.reduce((a, m) => a + m.lonlat[1], 0) / items.length;
      return {
        kind, lonlat: [lon, lat], count: items.length,
        text: kind === 'warning' ? '?' : formatPrice && known.length ? formatPrice(sum) : null,
        title: items.map((m) => m.title).filter(Boolean).join('\n'),
        uncertain: items.some((m) => m.uncertain), muted: items.every((m) => m.muted),
      };
    });
  }

  // Placement: pins are fixed obstacles; each marker takes the first offset whose box is free.
  const OFFSETS = [[0, 0], [0, 26], [0, -26], [0, 52], [0, -52]];
  const ATTRIB_PX = 30; // the attribution line along the bottom edge
  const overlaps = (a, b) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
  function placeMarkers() {
    if (destroyed) return;
    for (const m of markers) m.remove();
    const H = map.getContainer().clientHeight;
    const taken = ['from', 'to'].filter((e) => pins[e]).map((e) => ({ ...map.project(pins[e].getLngLat()), w: 22, h: 22 }));
    markers = cluster().map((mk) => {
      const el = markerEl(mk);
      const pt = map.project(mk.lonlat);
      // Rough pill size before layout: 7 px per character + padding (enough to avoid overlaps).
      const chars = (mk.kind === 'warning' ? 1 : (mk.text || '').length) + (mk.count > 1 ? 3 : 0);
      const box = { w: mk.kind === 'warning' ? 24 : 26 + 7 * chars, h: 24 };
      const side = box.w / 2 + 16;
      const cands = [...OFFSETS, [side, 0], [-side, 0], [side, 26], [-side, 26], [side, -26], [-side, -26]];
      const inside = ([dx, dy]) => pt.y + dy + box.h / 2 < H - ATTRIB_PX && pt.y + dy - box.h / 2 > 0;
      const free = ([dx, dy]) => !taken.some((t) => overlaps({ x: pt.x + dx, y: pt.y + dy, ...box }, t));
      const offset = cands.find((o) => inside(o) && free(o)) ?? cands.find(free) ?? [0, 0];
      taken.push({ x: pt.x + offset[0], y: pt.y + offset[1], ...box });
      return new ml.Marker({ element: el, offset }) // default centre anchor (design contract)
        .setLngLat(mk.lonlat)
        .addTo(map);
    });
  }
  map.on('moveend', placeMarkers);

  /** show(MapView, { fit = true }): replaces lines, markers and pins. */
  function show(view, { fit: doFit = true } = {}) {
    if (destroyed) return;
    view = view || { lines: [], markers: [], from: null, to: null };
    lastView = view;
    lines = (view.lines || []).map((l) => ({ ...l }));
    overlays = overlayData(lines);
    pushOverlays();

    rawMarkers = view.markers || [];
    setPin('from', view.from);
    setPin('to', view.to);
    placeMarkers();
    if (doFit) fit(view);
  }

  /** Redraws the selection at once (the caller usually follows with show() for the markers). */
  function select(idx) {
    if (destroyed) return;
    lines = lines.map((l) => ({ ...l, selected: l.idx === idx }));
    overlays = overlayData(lines);
    pushOverlays();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    mq?.removeEventListener?.('change', restyle);
    document.removeEventListener('tripcost:theme', restyle);
    for (const m of markers) m.remove();
    pins.from?.remove();
    pins.to?.remove();
    markers = [];
    map.remove();
  }

  // MapLibre already watches the container with its own ResizeObserver (trackResize); resize() is
  // for callers that change the layout in one go (full-screen toggle) and want it now.
  const resize = () => { if (!destroyed) map.resize(); };

  /** The view's centre [lon, lat]: the bias point for searches abroad (Photon, D-096). */
  const center = () => { const c = map.getCenter(); return [c.lng, c.lat]; };

  setLabels(currentLabels);
  return { show, select, setLabels, resize, destroy, center };
}
