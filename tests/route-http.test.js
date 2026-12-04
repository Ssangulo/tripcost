// Router fetch wrapper (src/route/http.js, D-044): serial queue, gaps, timeouts, error mapping, retry.
// Fake clock + fake fetch: no real waiting, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createQueue, RouteError, RETRY_DELAY_MS } from '../src/route/http.js';

// --- fake clock and fetch -------------------------------------------------------------------------
// Time only moves when every pending promise has settled and the test drives the clock with run().

const flush = () => new Promise((r) => setImmediate(r));

function fakeClock() {
  let t = 0;
  let seq = 0;
  const timers = [];
  const now = () => t;
  /** sleep(ms, signal): resolves at now + ms, or at once when signal aborts (timer removed). */
  const sleep = (ms, signal) =>
    new Promise((resolve) => {
      if (signal?.aborted) return resolve();
      const timer = { at: t + Math.max(0, ms), seq: seq++, resolve };
      timers.push(timer);
      signal?.addEventListener(
        'abort',
        () => {
          const i = timers.indexOf(timer);
          if (i >= 0) timers.splice(i, 1);
          resolve();
        },
        { once: true },
      );
    });
  /** Drive the clock until `promise` settles; returns its settled result (allSettled shape). */
  async function run(promise) {
    let settled = false;
    const p = Promise.resolve(promise).then(
      (value) => ((settled = true), { status: 'fulfilled', value }),
      (reason) => ((settled = true), { status: 'rejected', reason }),
    );
    for (let guard = 0; guard < 100000; guard++) {
      await flush();
      if (settled) return p;
      if (timers.length === 0) throw new Error('fake clock: nothing pending but the promise has not settled');
      timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = timers.shift();
      t = Math.max(t, next.at);
      next.resolve();
    }
    throw new Error('fake clock: too many steps');
  }
  /** Advance to time `ms` (firing timers on the way). */
  async function advanceTo(ms) {
    for (;;) {
      await flush();
      timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
      if (!timers.length || timers[0].at > ms) break;
      const next = timers.shift();
      t = Math.max(t, next.at);
      next.resolve();
    }
    t = Math.max(t, ms);
    await flush();
  }
  return { now, sleep, run, advanceTo, flush, pending: () => timers.length };
}

/** JSON Response helper. */
const json = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * fakeFetch(clock, handler): records every call as { url, init, body, at } and answers with
 * handler(call, index) (a Response, a thrown error, or a promise). `hang` = a promise that only
 * settles by rejecting when the request's signal aborts, like a real fetch.
 */
function fakeFetch(clock, handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const call = { url, init, body: init.body ? JSON.parse(init.body) : undefined, at: clock.now() };
    calls.push(call);
    return handler(call, calls.length - 1);
  };
  return { fetchImpl, calls };
}

function hang(signal) {
  return new Promise((_, reject) => {
    const err = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
    if (signal.aborted) return err();
    signal.addEventListener('abort', err, { once: true });
  });
}

// --- tests ---------------------------------------------------------------------------------------
const errorFixture = (name) => JSON.parse(readFileSync(new URL(`fixtures/valhalla-errors/${name}.json`, import.meta.url), 'utf8'));
const URL_ROUTE = 'https://valhalla.test/route';

function setup(handler, opts = {}) {
  const clock = fakeClock();
  const f = fakeFetch(clock, handler);
  const queue = createQueue({ fetchImpl: f.fetchImpl, now: clock.now, sleep: clock.sleep, ...opts });
  return { clock, queue, calls: f.calls };
}

/** Expect a settled result to be a RouteError with this code. */
function rejectedWith(result, code) {
  assert.equal(result.status, 'rejected', `expected rejection with ${code}`);
  assert.ok(result.reason instanceof RouteError, `not a RouteError: ${result.reason}`);
  assert.equal(result.reason.code, code, result.reason.message);
  return result.reason;
}

test('RouteError carries code, status, valhallaCode and cause', () => {
  const cause = new Error('x');
  const e = new RouteError('no-route', 'No path', { status: 400, valhallaCode: 442, cause });
  assert.ok(e instanceof Error);
  assert.deepEqual([e.name, e.code, e.message, e.status, e.valhallaCode, e.cause], ['RouteError', 'no-route', 'No path', 400, 442, cause]);
});

test('5 queued requests are sent in order, >= 1100 ms apart (send to send)', async () => {
  const { clock, queue, calls } = setup((c) => json({ n: c.body.n }));
  const ps = [0, 1, 2, 3, 4].map((n) => queue.request(URL_ROUTE, { method: 'POST', body: JSON.stringify({ n }) }));
  const r = await clock.run(Promise.all(ps));
  assert.deepEqual(r.value, [0, 1, 2, 3, 4].map((n) => ({ n })));
  assert.deepEqual(calls.map((c) => c.body.n), [0, 1, 2, 3, 4], 'order kept');
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].at - calls[i - 1].at >= 1100, `gap ${i}: ${calls[i].at - calls[i - 1].at}`);
  assert.ok(calls[4].at - calls[0].at >= 4400);
});

test('serial: the next request waits for the previous answer, then for the gap', async () => {
  const { clock, queue, calls } = setup(async (c) => {
    if (c.body.n === 0) await clock.sleep(3000);
    return json({});
  });
  await clock.run(Promise.all([0, 1].map((n) => queue.request(URL_ROUTE, { body: JSON.stringify({ n }) }))));
  assert.deepEqual(calls.map((c) => c.at), [0, 3000]);
});

test('a request aborted while queued is removed and frees its slot', async () => {
  const { clock, queue, calls } = setup((c) => json({ n: c.body.n }));
  const ctl = new AbortController();
  const a = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 0 }) });
  const b = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 1 }) }, { signal: ctl.signal });
  const c = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 2 }) });
  ctl.abort();
  const [ra, rb, rc] = (await clock.run(Promise.allSettled([a, b, c]))).value;
  assert.equal(ra.status, 'fulfilled');
  rejectedWith(rb, 'aborted');
  assert.deepEqual(rc.value, { n: 2 });
  assert.deepEqual(calls.map((x) => [x.body.n, x.at]), [[0, 0], [2, 1100]], 'C takes the next slot, B never sent');
});

test('abort while waiting for the gap: the next request still goes at the gap end', async () => {
  const { clock, queue, calls } = setup((c) => json({ n: c.body.n }));
  const ctl = new AbortController();
  const a = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 0 }) });
  const b = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 1 }) }, { signal: ctl.signal });
  const c = queue.request(URL_ROUTE, { body: JSON.stringify({ n: 2 }) });
  await clock.advanceTo(500);
  ctl.abort();
  const [, rb] = (await clock.run(Promise.allSettled([a, b, c]))).value;
  rejectedWith(rb, 'aborted');
  assert.deepEqual(calls.map((x) => [x.body.n, x.at]), [[0, 0], [2, 1100]]);
});

test('an already-aborted signal rejects without sending', async () => {
  const { clock, queue, calls } = setup(() => json({}));
  const ctl = new AbortController();
  ctl.abort();
  rejectedWith(await clock.run(queue.request(URL_ROUTE, {}, { signal: ctl.signal })), 'aborted');
  assert.equal(calls.length, 0);
});

test('timeout -> timeout; the queue moves on afterwards', async () => {
  const { clock, queue, calls } = setup((c, i) => (i === 0 ? hang(c.init.signal) : json({ ok: 1 })));
  const a = queue.request(URL_ROUTE, {}, { timeoutMs: 20000 });
  const b = queue.request(URL_ROUTE, {}, { timeoutMs: 20000 });
  const [ra, rb] = (await clock.run(Promise.allSettled([a, b]))).value;
  rejectedWith(ra, 'timeout');
  assert.deepEqual(rb.value, { ok: 1 });
  assert.equal(calls[1].at, 20000);
});

test('a finished request leaves no timeout timer running', async () => {
  const { clock, queue } = setup(() => json({}));
  await clock.run(queue.request(URL_ROUTE, {}, { timeoutMs: 20000 }));
  await clock.flush();
  assert.equal(clock.pending(), 0);
  assert.equal(clock.now(), 0);
});

test('caller abort while in flight -> aborted', async () => {
  const { clock, queue } = setup((c) => hang(c.init.signal));
  const ctl = new AbortController();
  const p = queue.request(URL_ROUTE, {}, { signal: ctl.signal, timeoutMs: 20000 });
  await clock.flush();
  ctl.abort();
  rejectedWith(await clock.run(p), 'aborted');
});

test('error mapping: network failure, 429, 503, other 4xx, non-JSON body', async () => {
  const cases = [
    [() => { throw new TypeError('fetch failed'); }, 'offline'],
    [() => json({ error: 'slow down' }, 429), 'rate-limited'],
    [() => json('<html>Service Unavailable</html>', 503), 'unavailable'],
    [() => json('<html>Bad Gateway</html>', 502), 'unavailable'],
    [() => json({ error_code: 999, error: 'Something else' }, 400), 'bad-response'],
    [() => json('Not found', 404), 'bad-response'],
    [() => json('{"trip": ', 200), 'bad-response'],
  ];
  for (const [handler, code] of cases) {
    const { clock, queue } = setup(handler);
    const err = rejectedWith(await clock.run(queue.request(URL_ROUTE, {})), code);
    if (code === 'rate-limited') assert.equal(err.status, 429);
  }
});

test('error mapping: the three recorded Valhalla errors (442, 171, 154)', async () => {
  for (const [name, code, vcode] of [['no-route', 'no-route', 442], ['no-edges', 'bad-location', 171], ['too-far', 'too-far', 154]]) {
    const fx = errorFixture(name);
    const { clock, queue } = setup(() => json(fx.body, fx.status));
    const err = rejectedWith(await clock.run(queue.request(URL_ROUTE, {}, { retry: true })), code);
    assert.equal(err.status, 400);
    assert.equal(err.valhallaCode, vcode);
    assert.equal(err.message, fx.body.error);
  }
});

test('retry: one retry for /route on 503, after 2 s, then success', async () => {
  const { clock, queue, calls } = setup((c, i) => (i === 0 ? json('down', 503) : json({ ok: 1 })));
  const r = await clock.run(queue.request(URL_ROUTE, {}, { retry: true }));
  assert.deepEqual(r.value, { ok: 1 });
  assert.equal(calls.length, 2);
  assert.ok(calls[1].at - calls[0].at >= RETRY_DELAY_MS);
  assert.equal(RETRY_DELAY_MS, 2000);
});

test('retry: on offline too, but only once', async () => {
  const { clock, queue, calls } = setup(() => { throw new TypeError('fetch failed'); });
  rejectedWith(await clock.run(queue.request(URL_ROUTE, {}, { retry: true })), 'offline');
  assert.equal(calls.length, 2);
});

test('retry: never on 429, never on a Valhalla error, never without retry (traces)', async () => {
  for (const [handler, opts, code] of [
    [() => json({}, 429), { retry: true }, 'rate-limited'],
    [() => json(errorFixture('no-route').body, 400), { retry: true }, 'no-route'],
    [() => json('down', 503), {}, 'unavailable'],
    [() => { throw new TypeError('x'); }, { retry: false }, 'offline'],
  ]) {
    const { clock, queue, calls } = setup(handler);
    rejectedWith(await clock.run(queue.request(URL_ROUTE, {}, opts)), code);
    assert.equal(calls.length, 1, code);
  }
});

test('retry: abort during the retry wait -> aborted, no second send', async () => {
  const { clock, queue, calls } = setup(() => json('down', 503));
  const ctl = new AbortController();
  const p = queue.request(URL_ROUTE, {}, { retry: true, signal: ctl.signal });
  await clock.advanceTo(1000);
  ctl.abort();
  rejectedWith(await clock.run(p), 'aborted');
  assert.equal(calls.length, 1);
});
