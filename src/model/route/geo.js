// Geometry helpers for the route planner. Pure functions, no DOM, no fetch.
// Coordinates are [lon, lat] in WGS84 (GeoJSON order) unless a name says otherwise.

const R = 6371008.8; // mean Earth radius, metres (IUGG)
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Decode an encoded polyline (Google format). Valhalla uses precision 6. Returns [[lon, lat], …]. */
export function decodePolyline(str, precision = 6) {
  const factor = 10 ** precision;
  const out = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b;
    do {
      b = str.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < str.length) {
    lat += next();
    lon += next();
    out.push([lon / factor, lat / factor]);
  }
  return out;
}

/** Encode [[lon, lat], …] as a polyline (inverse of decodePolyline; lossless at the same precision). */
export function encodePolyline(coords, precision = 6) {
  const f = 10 ** precision;
  let out = '';
  let pLat = 0;
  let pLon = 0;
  const enc = (v) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let str = '';
    while (x >= 0x20) {
      str += String.fromCharCode((0x20 | (x & 0x1f)) + 63);
      x >>= 5;
    }
    return str + String.fromCharCode(x + 63);
  };
  for (const [lon, lat] of coords) {
    const la = Math.round(lat * f);
    const lo = Math.round(lon * f);
    out += enc(la - pLat) + enc(lo - pLon);
    pLat = la;
    pLon = lo;
  }
  return out;
}

/** Great-circle distance in metres between two [lon, lat] points. */
export function haversineM([lon1, lat1], [lon2, lat2]) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial bearing from a to b, degrees clockwise from true north, 0 ≤ b < 360. */
export function bearingDeg([lon1, lat1], [lon2, lat2]) {
  const y = Math.sin(rad(lon2 - lon1)) * Math.cos(rad(lat2));
  const x = Math.cos(rad(lat1)) * Math.sin(rad(lat2)) - Math.sin(rad(lat1)) * Math.cos(rad(lat2)) * Math.cos(rad(lon2 - lon1));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Smallest absolute difference between two bearings, 0–180°. */
export function angleDiff(a, b) {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/**
 * ETRS89 / UTM zone 33N (EPSG:25833) → [lon, lat] WGS84 (ETRS89 and WGS84 differ by < 1 m in
 * Norway, which is far below what the route planner needs). Inverse transverse Mercator, GRS80,
 * Krüger series to the 4th order (sub-millimetre inside the zone, and accurate to centimetres in
 * western Norway at negative eastings, which the national UTM33 grid uses).
 */
export function utm33ToWgs84(easting, northing) {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9996;
  const lon0 = rad(15);
  const n = f / (2 - f);
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const beta = [
    n / 2 - (2 / 3) * n ** 2 + (37 / 96) * n ** 3 - (1 / 360) * n ** 4,
    (1 / 48) * n ** 2 + (1 / 15) * n ** 3 - (437 / 1440) * n ** 4,
    (17 / 480) * n ** 3 - (37 / 840) * n ** 4,
    (4397 / 161280) * n ** 4,
  ];
  const delta = [
    2 * n - (2 / 3) * n ** 2 - 2 * n ** 3 + (116 / 45) * n ** 4,
    (7 / 3) * n ** 2 - (8 / 5) * n ** 3 - (227 / 45) * n ** 4,
    (56 / 15) * n ** 3 - (136 / 35) * n ** 4,
    (4279 / 630) * n ** 4,
  ];
  const xi = northing / (k0 * A);
  const eta = (easting - 500000) / (k0 * A);
  let xiP = xi;
  let etaP = eta;
  for (let j = 1; j <= 4; j++) {
    xiP -= beta[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etaP -= beta[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  let phi = chi;
  for (let j = 1; j <= 4; j++) phi += delta[j - 1] * Math.sin(2 * j * chi);
  const lon = lon0 + Math.atan2(Math.sinh(etaP), Math.cos(xiP));
  return [deg(lon), deg(phi)];
}

/** Cumulative distance in metres at every vertex of a line. */
export function cumulativeM(coords) {
  const out = new Array(coords.length);
  out[0] = 0;
  for (let i = 1; i < coords.length; i++) out[i] = out[i - 1] + haversineM(coords[i - 1], coords[i]);
  return out;
}

const CELL = 0.01; // grid cell in degrees (~1.1 km north-south, ~0.5 km east-west in Norway)
const cellKey = (ix, iy) => `${ix}:${iy}`;

/**
 * Spatial index over the segments of a line, so many points can be matched quickly.
 * Each segment is registered in every grid cell its bounding box touches.
 */
export function segmentIndex(coords) {
  const cells = new Map();
  for (let i = 0; i < coords.length - 1; i++) {
    const [x1, y1] = coords[i];
    const [x2, y2] = coords[i + 1];
    const ix0 = Math.floor(Math.min(x1, x2) / CELL);
    const ix1 = Math.floor(Math.max(x1, x2) / CELL);
    const iy0 = Math.floor(Math.min(y1, y2) / CELL);
    const iy1 = Math.floor(Math.max(y1, y2) / CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iy = iy0; iy <= iy1; iy++) {
        const k = cellKey(ix, iy);
        let list = cells.get(k);
        if (!list) cells.set(k, (list = []));
        list.push(i);
      }
    }
  }
  return cells;
}

/**
 * Distance from point p to segment a–b, in a local equirectangular projection centred on p
 * (exact enough below a few km). Returns {distM, t} with t in [0, 1] along a→b.
 */
export function pointToSegment(p, a, b) {
  const kx = Math.cos(rad(p[1])) * (Math.PI / 180) * R;
  const ky = (Math.PI / 180) * R;
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * ky;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx;
  const y = ay + t * dy;
  return { distM: Math.hypot(x, y), t };
}

/**
 * Every segment of the route that passes within maxDistM of point p, in route order.
 * route = { coords, cumM }. The segment index is built on demand and kept in a WeakMap keyed on
 * route.coords, not on the route object: routes that share a line (applyTrace) share the index, and
 * a route survives a JSON round-trip (cache, worker) without carrying a stale index.
 * Each hit: { idx (segment start vertex), t, distM, alongM, bearing (direction of travel, degrees) }.
 */
const INDEXES = new WeakMap();

export function segmentsNear(route, p, maxDistM) {
  let index = INDEXES.get(route.coords);
  if (!index) INDEXES.set(route.coords, (index = segmentIndex(route.coords)));
  const pad = maxDistM / 55000 + 1e-9; // degrees; generous in longitude at Norwegian latitudes
  const ix0 = Math.floor((p[0] - pad * 2) / CELL);
  const ix1 = Math.floor((p[0] + pad * 2) / CELL);
  const iy0 = Math.floor((p[1] - pad) / CELL);
  const iy1 = Math.floor((p[1] + pad) / CELL);
  const seen = new Set();
  const hits = [];
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iy = iy0; iy <= iy1; iy++) {
      for (const i of index.get(cellKey(ix, iy)) || []) {
        if (seen.has(i)) continue;
        seen.add(i);
        const a = route.coords[i];
        const b = route.coords[i + 1];
        const { distM, t } = pointToSegment(p, a, b);
        if (distM > maxDistM) continue;
        const segLen = route.cumM[i + 1] - route.cumM[i];
        hits.push({ idx: i, t, distM, alongM: route.cumM[i] + t * segLen, bearing: bearingDeg(a, b) });
      }
    }
  }
  return hits.sort((x, y) => x.alongM - y.alongM);
}

/** Even-odd ray test: is p = [lon, lat] inside any of the rings (each a closed [[lon, lat], …])? */
export function pointInRings(p, rings) {
  return rings.some((ring) => pointInRing(p, ring, 0, ring.length - 1));
}

function pointInRing([x, y], ring, from, to) {
  let inside = false;
  for (let i = from, j = to; i <= to; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const BAND = 0.1; // degrees of latitude per band of the Norway test's edge index

/**
 * norwayTest(border) -> inNorway([lon, lat]) -> boolean, from data/countries/no-land-border.json
 * (phase E4, D-097): inside border.box and outside every ring of border.notNorway. Sea near the
 * Norwegian coast counts as Norway. Edges are indexed in 0.1° latitude bands, so a test reads only the
 * few edges of its own band (a long route has 10⁵ vertices).
 */
export function norwayTest(border) {
  const [w, s, e, n] = border.box.value;
  const bands = new Map(); // band index -> [[x1, y1, x2, y2, ringIdx], …] of every ring
  border.notNorway.value.forEach(({ ring }, r) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[i + 1];
      if (y1 === y2) continue; // a horizontal edge never crosses a horizontal ray
      for (let b = Math.floor(Math.min(y1, y2) / BAND); b <= Math.floor(Math.max(y1, y2) / BAND); b++) {
        let list = bands.get(b);
        if (!list) bands.set(b, (list = []));
        list.push([x1, y1, x2, y2, r]);
      }
    }
  });
  // Rings may overlap (the sea box covers Swedish and Finnish coast), so parity is kept per ring.
  return function inNorway([x, y]) {
    if (!(x >= w && x <= e && y >= s && y <= n)) return false;
    const odd = new Set();
    for (const [x1, y1, x2, y2, r] of bands.get(Math.floor(y / BAND)) || []) {
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) {
        if (odd.has(r)) odd.delete(r);
        else odd.add(r);
      }
    }
    return odd.size === 0;
  };
}
