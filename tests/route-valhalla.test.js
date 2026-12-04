// Valhalla client (src/route/valhalla.js, D-044/D-045): request bodies, trips, cache, in-flight sharing,
// traces. A fake queue serves recorded fixtures: no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createValhalla, routeKey, ROUTE_TIMEOUT_MS, TRACE_TIMEOUT_MS } from '../src/route/valhalla.js';
import { createQueue, RouteError } from '../src/route/http.js';

const fixture = (id) => JSON.parse(readFileSync(new URL(`fixtures/routes/${id}/valhalla.json`, import.meta.url), 'utf8'));
const TRD = { lon: 10.395161, lat: 63.430838 };
const OSL = { lon: 10.752245, lat: 59.913868 };

/** A queue that records calls and answers with handler(call, index). */
function fakeQueue(handler) {
  const calls = [];
  return {
    calls,
    request(url, init, opts) {
      const call = { url, init, body: JSON.parse(init.body), opts };
      const index = calls.push(call) - 1;
      return Promise.resolve().then(() => handler(call, index));
    },
  };
}
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};
const routeOnly = (calls) => calls.filter((c) => c.url.endsWith('/route'));

test('routes(): POST /route with the fixed body, id tripcost, rounded points, 20 s timeout, retry on', async () => {
  const q = fakeQueue(() => fixture('oslo-trondheim'));
  const v = createValhalla({ queue: q, baseUrl: 'https://valhalla.test/' });
  await v.routes({ lon: 10.3951614, lat: 63.4308381 }, OSL, { alternates: 1 });
  const [c] = q.calls;
  assert.equal(c.url, 'https://valhalla.test/route');
  assert.equal(c.init.method, 'POST');
  assert.equal(c.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(c.body, {
    locations: [{ lat: 63.43084, lon: 10.39516 }, { lat: 59.91387, lon: 10.75225 }],
    costing: 'auto',
    alternates: 1,
    units: 'kilometers',
    id: 'tripcost',
  });
  assert.equal(c.opts.timeoutMs, ROUTE_TIMEOUT_MS);
  assert.equal(c.opts.retry, true);
  assert.equal(ROUTE_TIMEOUT_MS, 20000);
});

test('routes(): trips = main trip + alternates, from a recorded answer', async () => {
  const fx = fixture('oslo-trondheim');
  const v = createValhalla({ queue: fakeQueue(() => fx) });
  const r = await v.routes(OSL, TRD);
  assert.equal(r.key, routeKey(OSL, TRD, { alternates: 2 }));
  assert.equal(r.trips.length, 3);
  assert.equal(r.trips[0], fx.trip);
  assert.equal(r.trips[2], fx.alternates[1].trip);
  const one = await createValhalla({ queue: fakeQueue(() => fixture('stavanger-bergen')) }).routes(OSL, TRD);
  assert.equal(one.trips.length, 1, 'no alternates -> one trip');
});

test('routes(): malformed answer -> bad-response; bad point -> bad-location without a request', async () => {
  const q = fakeQueue(() => ({ alternates: [] }));
  const v = createValhalla({ queue: q });
  await assert.rejects(v.routes(OSL, TRD), (e) => e instanceof RouteError && e.code === 'bad-response');
  await assert.rejects(v.routes({ lon: NaN, lat: 60 }, TRD), (e) => e.code === 'bad-location');
  await assert.rejects(v.routes({ lon: 10, lat: 95 }, TRD), (e) => e.code === 'bad-location');
  assert.equal(q.calls.length, 1);
});

test('cache: same rounded points -> hit (no request); other alternates -> miss', async () => {
  const q = fakeQueue(() => fixture('oslo-trondheim'));
  const v = createValhalla({ queue: q });
  const a = await v.routes(OSL, TRD);
  const b = await v.routes({ lon: OSL.lon + 2e-6, lat: OSL.lat - 3e-6 }, TRD);
  assert.equal(b, a);
  assert.equal(q.calls.length, 1);
  await v.routes(OSL, TRD, { alternates: 0 });
  assert.equal(q.calls.length, 2);
  await v.routes(TRD, OSL);
  assert.equal(q.calls.length, 3, 'direction is part of the key');
});

test('identical concurrent calls share one in-flight request', async () => {
  const d = deferred();
  const q = fakeQueue(() => d.promise);
  const v = createValhalla({ queue: q });
  const p1 = v.routes(OSL, TRD);
  const p2 = v.routes(OSL, TRD);
  await Promise.resolve();
  d.resolve(fixture('oslo-trondheim'));
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1, r2);
  assert.equal(q.calls.length, 1);
});

test('in-flight: one caller cancelling does not cancel the other; all cancelling aborts the request', async () => {
  const d = deferred();
  const q = fakeQueue(() => d.promise);
  const v = createValhalla({ queue: q });
  const c1 = new AbortController();
  const c2 = new AbortController();
  const p1 = v.routes(OSL, TRD, { signal: c1.signal });
  const p2 = v.routes(OSL, TRD, { signal: c2.signal });
  await new Promise((r) => setImmediate(r));
  c1.abort();
  await assert.rejects(p1, (e) => e.code === 'aborted');
  assert.equal(q.calls[0].opts.signal.aborted, false);
  d.resolve(fixture('oslo-trondheim'));
  assert.equal((await p2).trips.length, 3);

  const d2 = deferred();
  const q2 = fakeQueue(() => d2.promise);
  const v2 = createValhalla({ queue: q2 });
  const c3 = new AbortController();
  const p3 = v2.routes(OSL, TRD, { signal: c3.signal });
  await new Promise((r) => setImmediate(r));
  c3.abort();
  await assert.rejects(p3, (e) => e.code === 'aborted');
  assert.equal(q2.calls[0].opts.signal.aborted, true, 'shared request aborted');
  d2.reject(new RouteError('aborted'));
  // A new call after a fully cancelled flight starts a fresh request.
  const p4 = v2.routes(OSL, TRD).catch((e) => e);
  await new Promise((r) => setImmediate(r));
  assert.equal(q2.calls.length, 2);
  await p4;
});

test('failures are not cached', async () => {
  const q = fakeQueue((c, i) => {
    if (i === 0) throw new RouteError('unavailable', 'down');
    return fixture('oslo-trondheim');
  });
  const v = createValhalla({ queue: q });
  await assert.rejects(v.routes(OSL, TRD), (e) => e.code === 'unavailable');
  assert.equal((await v.routes(OSL, TRD)).trips.length, 3);
  assert.equal(q.calls.length, 2);
});

test('LRU eviction: the least recently used route goes first', async () => {
  const q = fakeQueue(() => fixture('stavanger-bergen'));
  const v = createValhalla({ queue: q, cacheSize: 2 });
  const P = (i) => ({ lon: 10 + i, lat: 60 });
  await v.routes(P(1), TRD); // A
  await v.routes(P(2), TRD); // B
  await v.routes(P(1), TRD); // A again: hit, now most recent
  assert.equal(q.calls.length, 2);
  await v.routes(P(3), TRD); // C evicts B
  await v.routes(P(1), TRD); // A still cached
  assert.equal(q.calls.length, 3);
  await v.routes(P(2), TRD); // B was evicted
  assert.equal(q.calls.length, 4);
});

/** A 2-leg trip (shapes are opaque strings to the client). */
const TWO_LEG = { legs: [{ shape: 'leg0shape' }, { shape: 'leg1shape' }], summary: { time: 1 } };

test('trace(): one /trace_attributes call per leg, in order, with the fixed body; 15 s, no retry', async () => {
  const q = fakeQueue((c) => ({ shape: c.body.encoded_polyline, edges: [] }));
  const v = createValhalla({ queue: q, baseUrl: 'https://valhalla.test' });
  const legs = await v.trace(TWO_LEG);
  assert.deepEqual(legs.map((l) => l.shape), ['leg0shape', 'leg1shape']);
  assert.equal(q.calls.length, 2);
  for (const [i, c] of q.calls.entries()) {
    assert.equal(c.url, 'https://valhalla.test/trace_attributes');
    assert.deepEqual(c.body, {
      encoded_polyline: `leg${i}shape`,
      shape_match: 'edge_walk',
      costing: 'auto',
      id: 'tripcost',
      filters: {
        attributes: ['edge.use', 'edge.toll', 'edge.begin_shape_index', 'edge.end_shape_index', 'node.elapsed_time', 'node.type', 'shape'],
        action: 'include',
      },
    });
    assert.equal(c.opts.timeoutMs, TRACE_TIMEOUT_MS);
    assert.equal(c.opts.retry, false);
  }
  assert.equal(TRACE_TIMEOUT_MS, 15000);
  // Not from routes() and no key: traced again, not cached.
  await v.trace(TWO_LEG);
  assert.equal(q.calls.length, 4);
});

test('trace(): cached per trip of a routes() answer (key routeKey#tripIdx), also via explicit key', async () => {
  const fx = fixture('oslo-trondheim');
  const q = fakeQueue((c) => (c.url.endsWith('/route') ? fx : { shape: c.body.encoded_polyline, edges: [] }));
  const v = createValhalla({ queue: q });
  const r = await v.routes(OSL, TRD);
  await v.trace(r.trips[1]);
  await v.trace(r.trips[1]);
  assert.equal(q.calls.length, 2, '1 route + 1 trace (1 leg)');
  const again = await v.routes(OSL, TRD); // cache hit returns the same trip objects
  await v.trace(again.trips[1]);
  assert.equal(q.calls.length, 2);
  await v.trace(r.trips[0]);
  assert.equal(q.calls.length, 3, 'another trip is another trace');
  // A copy of the trip (e.g. after a JSON round-trip) finds the cache through the explicit key.
  await v.trace(JSON.parse(JSON.stringify(r.trips[1])), { key: `${r.key}#1` });
  assert.equal(q.calls.length, 3);
  assert.equal(routeOnly(q.calls).length, 1);
});

test('trace(): a failing leg rejects, withdraws the remaining legs, and is not cached', async () => {
  const q = fakeQueue((c, i) => {
    if (i === 0) throw new RouteError('timeout', 'slow');
    return { shape: c.body.encoded_polyline, edges: [] };
  });
  const v = createValhalla({ queue: q });
  await assert.rejects(v.trace(TWO_LEG, { key: 'k#0' }), (e) => e.code === 'timeout');
  assert.equal(q.calls[1].opts.signal.aborted, true, 'second leg withdrawn');
  await v.trace(TWO_LEG, { key: 'k#0' });
  await v.trace(TWO_LEG, { key: 'k#0' });
  assert.equal(q.calls.length, 4, 'retried by the caller, then cached');
});

test('works on the real queue: /route errors map through http.js', async () => {
  const body = JSON.parse(readFileSync(new URL('fixtures/valhalla-errors/no-route.json', import.meta.url), 'utf8')).body;
  const queue = createQueue({ minGapMs: 0, fetchImpl: async () => new Response(JSON.stringify(body), { status: 400 }) });
  const v = createValhalla({ queue });
  await assert.rejects(v.routes(OSL, TRD), (e) => e instanceof RouteError && e.code === 'no-route' && e.valhallaCode === 442);
});
