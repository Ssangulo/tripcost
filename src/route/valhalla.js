// The only module that calls the router (phase R2, D-030, D-044): FOSSGIS Valhalla /route (with
// alternatives) and /trace_attributes (per-edge timing and toll-gantry nodes, D-045). All requests go
// through one serial queue from http.js (≥ 1.1 s between sends). No DOM.
//
//   createValhalla({ queue, baseUrl, cacheSize }) -> {
//     routes(from, to, { alternates = 2, signal }) -> Promise<{ key, trips }>
//     trace(trip, { signal, key, shapes }) -> Promise<[traceResponse]>   one /trace_attributes call per
//       leg, or per encoded polyline in `shapes` (E4: the pieces of the route inside Norway, trace.js
//       tracePieces); `shapes: []` sends nothing and answers []
//   }
//
// E4 (D-097): a place may carry `heading` (degrees, direction of travel). Valhalla then snaps it only to
// an edge running that way (± HEADING_TOLERANCE_DEG): the cut points of a long route use it on both
// sides of a cut, so the joined route never turns round at a seam. The heading is in the cache key.
//
// Decisions:
// - Request bodies are fixed here (D-044). The browser cannot set a User-Agent, so every body carries
//   `id: 'tripcost'`, which Valhalla echoes back.
// - Coordinates are rounded to 5 decimals (about 1 m) BEFORE the request, and the same rounded values
//   form the cache key: a cached answer is then exactly the answer for its key. Key = from + to +
//   costing + alternates. Departure, fuel and AutoPASS tag are NOT in the key: they change the price,
//   not the route, and are applied by the pricing engine afterwards.
// - Cache: in memory only (nothing persisted), least-recently-used, `cacheSize` routes. Traces have
//   their own LRU of 3 × cacheSize (a route has up to 3 trips). Failures are never cached.
// - Identical concurrent calls share one in-flight request. Each caller can still cancel its own wait;
//   the shared request itself is aborted only when every caller waiting on it has cancelled.
// - Trace cache key: `${routeKey}#${tripIdx}`. routes() remembers, in a WeakMap, which key and trip
//   index each returned trip object has, so trace(trip) finds its cache key by itself (the cached route
//   answer returns the same trip objects, so this keeps working on a cache hit). A trip from elsewhere
//   can pass `key` explicitly; a trip with neither is traced but not cached.
// - Timeouts: 20 s for /route, 15 s for /trace_attributes. Only /route is retried (once, on
//   'offline'/'unavailable'; see http.js).
import { RouteError } from './http.js';

export const ROUTE_TIMEOUT_MS = 20000;
export const TRACE_TIMEOUT_MS = 15000;
export const CLIENT_ID = 'tripcost';
export const HEADING_TOLERANCE_DEG = 45;
/** FOSSGIS refuses a /trace_attributes shape over 16,000 points (error 153); trace.js keeps below this. */
export const MAX_TRACE_POINTS = 15000;
export const TRACE_ATTRIBUTES = [
  'edge.use',
  'edge.toll',
  'edge.begin_shape_index',
  'edge.end_shape_index',
  'node.elapsed_time',
  'node.type',
  'shape',
];

const round5 = (x) => Math.round(Number(x) * 1e5) / 1e5;

/** Rounded {lat, lon} of a {lon, lat} point; throws 'bad-location' if it is not a finite point. */
export function roundPoint(p) {
  const lat = round5(p?.lat);
  const lon = round5(p?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new RouteError('bad-location', 'Not a valid point');
  }
  return { lat, lon };
}

/** Whole-degree heading of a place, or null when it has none (E4). */
const headingOf = (p) => (Number.isFinite(p?.heading) ? ((Math.round(p.heading) % 360) + 360) % 360 : null);

/** A /route location: the rounded point, plus heading and tolerance when the place has a heading. */
function location(p) {
  const h = headingOf(p);
  return h == null ? roundPoint(p) : { ...roundPoint(p), heading: h, heading_tolerance: HEADING_TOLERANCE_DEG };
}

/** Cache key of a route request (rounded points + headings + costing + alternates). */
export function routeKey(from, to, { alternates = 2, costing = 'auto' } = {}) {
  const part = (p) => {
    const r = roundPoint(p);
    const h = headingOf(p);
    return `${r.lat.toFixed(5)},${r.lon.toFixed(5)}${h == null ? '' : `@${h}`}`;
  };
  return `${part(from)};${part(to)}|${costing}|alt${alternates}`;
}

/** /route request body (D-044). */
export function routeBody(from, to, { alternates = 2 } = {}) {
  return { locations: [location(from), location(to)], costing: 'auto', alternates, units: 'kilometers', id: CLIENT_ID };
}

/** /trace_attributes request body for one leg, or one encoded shape (D-045). */
export function traceBody(leg) {
  return {
    encoded_polyline: typeof leg === 'string' ? leg : leg.shape,
    shape_match: 'edge_walk',
    costing: 'auto',
    id: CLIENT_ID,
    filters: { attributes: TRACE_ATTRIBUTES, action: 'include' },
  };
}

/** Small LRU map: get() refreshes an entry, set() evicts the least recently used beyond `max`. */
export function createLru(max) {
  const map = new Map();
  return {
    get(k) {
      if (!map.has(k)) return undefined;
      const v = map.get(k);
      map.delete(k);
      map.set(k, v);
      return v;
    },
    has: (k) => map.has(k),
    set(k, v) {
      map.delete(k);
      map.set(k, v);
      while (map.size > max) map.delete(map.keys().next().value);
    },
    get size() {
      return map.size;
    },
  };
}

/**
 * Run start(signal) once per key while it is in flight; every caller gets the shared result but can
 * cancel its own wait. The shared request is aborted when all its waiting callers have cancelled.
 */
function createInflight() {
  const flights = new Map(); // key -> { promise, ctl, waiters }
  return function share(key, start, signal) {
    if (signal?.aborted) return Promise.reject(new RouteError('aborted', 'Request cancelled'));
    let f = flights.get(key);
    if (!f) {
      const ctl = new AbortController();
      f = { ctl, waiters: 0, promise: null };
      f.promise = start(ctl.signal).finally(() => {
        if (flights.get(key) === f) flights.delete(key);
      });
      f.promise.catch(() => {}); // a fully cancelled flight must not raise an unhandled rejection
      flights.set(key, f);
    }
    const flight = f;
    flight.waiters++;
    return new Promise((resolve, reject) => {
      let done = false;
      const onAbort = () => {
        if (done) return;
        done = true;
        reject(new RouteError('aborted', 'Request cancelled'));
        if (--flight.waiters === 0) {
          if (flights.get(key) === flight) flights.delete(key);
          flight.ctl.abort();
        }
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      flight.promise.then(
        (v) => {
          if (done) return;
          done = true;
          signal?.removeEventListener('abort', onAbort);
          resolve(v);
        },
        (e) => {
          if (done) return;
          done = true;
          signal?.removeEventListener('abort', onAbort);
          reject(e);
        },
      );
    });
  };
}

/** trips of a /route answer: the main trip, then the alternates. Throws 'bad-response' if malformed. */
export function tripsOf(res) {
  const ok = (t) => t && Array.isArray(t.legs) && t.legs.length > 0 && t.summary;
  if (!res || !ok(res.trip)) throw new RouteError('bad-response', 'Routing answer has no trip');
  const trips = [res.trip, ...(res.alternates || []).map((a) => a && a.trip)];
  if (!trips.every(ok)) throw new RouteError('bad-response', 'Routing answer has a malformed alternate');
  return trips;
}

export function createValhalla({ queue, baseUrl = 'https://valhalla1.openstreetmap.de', cacheSize = 20 } = {}) {
  if (!queue || typeof queue.request !== 'function') throw new TypeError('createValhalla: options.queue is required');
  const base = baseUrl.replace(/\/+$/, '');
  const routeCache = createLru(cacheSize);
  const traceCache = createLru(cacheSize * 3);
  const share = createInflight();
  const tripKeys = new WeakMap(); // trip object -> `${routeKey}#${tripIdx}`

  const post = (path, body, signal, timeoutMs, retry) =>
    queue.request(
      `${base}${path}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      { signal, timeoutMs, retry },
    );

  async function routes(from, to, { alternates = 2, signal } = {}) {
    const key = routeKey(from, to, { alternates });
    const hit = routeCache.get(key);
    if (hit) return hit;
    return share(
      key,
      async (sig) => {
        const res = await post('/route', routeBody(from, to, { alternates }), sig, ROUTE_TIMEOUT_MS, true);
        const out = { key, trips: tripsOf(res) };
        out.trips.forEach((t, i) => tripKeys.set(t, `${key}#${i}`));
        routeCache.set(key, out);
        return out;
      },
      signal,
    );
  }

  async function trace(trip, { signal, key, shapes } = {}) {
    if (!trip || !Array.isArray(trip.legs)) throw new TypeError('trace: trip with legs required');
    const bodies = (shapes ?? trip.legs.map((l) => l.shape)).map(traceBody);
    if (bodies.length === 0) return [];
    const cacheKey = key ?? tripKeys.get(trip);
    if (cacheKey != null) {
      const hit = traceCache.get(cacheKey);
      if (hit) return hit;
    }
    const start = async (sig) => {
      // All legs are queued at once; the queue sends them in order, one at a time. When one leg fails,
      // the legs still waiting are withdrawn (their answers would be useless without it).
      const ctl = new AbortController();
      const stop = () => ctl.abort();
      if (sig?.aborted) stop();
      sig?.addEventListener('abort', stop, { once: true });
      try {
        const legs = await Promise.all(
          bodies.map((body) =>
            post('/trace_attributes', body, ctl.signal, TRACE_TIMEOUT_MS, false).catch((err) => {
              stop();
              throw err;
            }),
          ),
        );
        if (cacheKey != null) traceCache.set(cacheKey, legs);
        return legs;
      } finally {
        sig?.removeEventListener('abort', stop);
      }
    };
    return cacheKey != null ? share(`trace:${cacheKey}`, start, signal) : start(signal);
  }

  return { routes, trace };
}
