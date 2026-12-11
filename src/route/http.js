// The only fetch wrapper for the router (phase R2, D-044). Browser and Node; no DOM.
//
//   createQueue({ minGapMs, fetchImpl, now, sleep }) -> { request(url, init, { signal, timeoutMs, retry }) }
//   RouteError(code, message, { status, valhallaCode, cause })
//
// Decisions:
// - ONE serial queue: a request is sent only when the previous one has settled AND at least
//   `minGapMs` have passed since the previous SEND (send-to-send). FOSSGIS asks for at most one request
//   per second from a client; serial sending also means a slow answer never overlaps the next request.
// - A request aborted while still waiting in the queue is removed at once and rejects 'aborted'; it
//   never takes a send slot, so it delays nothing behind it (the gap is measured from the last request
//   actually sent).
// - Timeouts use an AbortController per send, armed with the injected `sleep`, and are combined with
//   the caller's signal. `now` and `sleep` are injected so tests run on a fake clock with no real wait.
//   `sleep(ms, signal)` must resolve after `ms`, or early when `signal` aborts (so a finished request
//   does not leave a timer running).
// - Error codes (RouteError.code): fetch rejection -> 'offline'; our timeout -> 'timeout'; caller
//   abort -> 'aborted'; HTTP 429 -> 'rate-limited'; 5xx -> 'unavailable'; Valhalla `error_code` 442 ->
//   'no-route', 171 -> 'bad-location', 154 -> 'too-far'; OSRM `code` (E4, osrm.js) 'NoRoute' ->
//   'no-route', 'NoSegment' -> 'bad-location'; any other 4xx -> 'bad-response'; a body that is not
//   JSON -> 'bad-response'.
// - Retry: at most ONE, only when the caller asks for it (`retry: true`; valhalla.js does so for /route
//   only, never for /trace_attributes), only after 'offline' or 'unavailable', after RETRY_DELAY_MS.
//   The retry queues again like a new request, so the gap still holds. 429 is never retried.

/** Delay before the single retry (D-044). */
export const RETRY_DELAY_MS = 2000;

/** Every RouteError code, for the UI's localised messages (R3). */
export const ROUTE_ERROR_CODES = ['offline', 'timeout', 'aborted', 'rate-limited', 'unavailable', 'no-route', 'bad-location', 'too-far', 'bad-response'];

/** Valhalla `error_code` -> RouteError code. */
export const VALHALLA_CODES = { 442: 'no-route', 171: 'bad-location', 154: 'too-far' };

/** OSRM `code` -> RouteError code (E4: the long-route sketch, osrm.js). */
export const OSRM_CODES = { NoRoute: 'no-route', NoSegment: 'bad-location' };

/** Errors that may be retried once (D-044). */
const RETRYABLE = new Set(['offline', 'unavailable']);

export class RouteError extends Error {
  constructor(code, message, { status, valhallaCode, cause } = {}) {
    super(message || code, cause === undefined ? undefined : { cause });
    this.name = 'RouteError';
    this.code = code;
    if (status !== undefined) this.status = status;
    if (valhallaCode !== undefined) this.valhallaCode = valhallaCode;
  }
}

/** Default sleep: real timer, cleared early when `signal` aborts. */
export function realSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, Math.max(0, ms));
    signal?.addEventListener('abort', done, { once: true });
  });
}

const aborted = () => new RouteError('aborted', 'Request cancelled');

/** Map a non-2xx answer (status + body text) to a RouteError. */
export function httpError(status, text) {
  if (status === 429) return new RouteError('rate-limited', 'Routing server: too many requests', { status });
  if (status >= 500) return new RouteError('unavailable', `Routing server unavailable (HTTP ${status})`, { status });
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON: falls through to bad-response
  }
  const valhallaCode = body && Number.isFinite(body.error_code) ? body.error_code : undefined;
  const code = VALHALLA_CODES[valhallaCode] || (body && typeof body.code === 'string' && Object.hasOwn(OSRM_CODES, body.code) ? OSRM_CODES[body.code] : null) || 'bad-response';
  const msg = (body && (body.error || body.message)) || `HTTP ${status}`;
  return new RouteError(code, msg, { status, valhallaCode });
}

export function createQueue({ minGapMs = 1100, fetchImpl = globalThis.fetch, now = Date.now, sleep = realSleep } = {}) {
  const waiting = []; // jobs { run, signal, onAbort }
  let lastSend = -Infinity;
  let pumping = false;

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      while (waiting.length > 0) {
        // Re-check after sleeping: a timer may fire a millisecond early, and the gap is a hard floor.
        for (let wait = lastSend + minGapMs - now(); wait > 0; wait = lastSend + minGapMs - now()) await sleep(wait);
        const job = waiting.shift(); // aborted jobs have already removed themselves
        if (!job) continue;
        job.signal?.removeEventListener('abort', job.onAbort);
        lastSend = now();
        await job.run(); // never rejects; settles the caller's promise itself
      }
    } finally {
      pumping = false;
    }
  }

  /** Put one send into the queue; resolves with the parsed JSON or rejects with a RouteError. */
  function enqueue(url, init, signal, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(aborted());
      const job = {
        signal,
        onAbort: () => {
          const i = waiting.indexOf(job);
          if (i >= 0) waiting.splice(i, 1);
          reject(aborted());
        },
        run: () => send(url, init, signal, timeoutMs).then(resolve, reject),
      };
      signal?.addEventListener('abort', job.onAbort, { once: true });
      waiting.push(job);
      pump();
    });
  }

  /** One HTTP exchange with timeout + caller signal combined. */
  async function send(url, init, signal, timeoutMs) {
    if (signal?.aborted) throw aborted();
    const ctl = new AbortController();
    const finished = new AbortController(); // stops the timeout timer once we are done
    let timedOut = false;
    const onCallerAbort = () => ctl.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      Promise.resolve(sleep(timeoutMs, finished.signal)).then(() => {
        if (!finished.signal.aborted) {
          timedOut = true;
          ctl.abort();
        }
      });
    }
    const failure = (err) => {
      if (timedOut) return new RouteError('timeout', `No answer within ${timeoutMs} ms`, { cause: err });
      if (signal?.aborted) return aborted();
      return new RouteError('offline', 'Routing server unreachable', { cause: err });
    };
    try {
      let res;
      let text;
      try {
        res = await fetchImpl(url, { ...init, signal: ctl.signal });
        text = await res.text();
      } catch (err) {
        throw failure(err);
      }
      if (!res.ok) throw httpError(res.status, text);
      try {
        return JSON.parse(text);
      } catch (err) {
        throw new RouteError('bad-response', 'Routing server answer is not JSON', { status: res.status, cause: err });
      }
    } finally {
      finished.abort();
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  /**
   * request(url, init, { signal, timeoutMs, retry }) -> Promise<json>.
   * retry: true allows one retry after 'offline' or 'unavailable' (D-044; /route only).
   */
  async function request(url, init = {}, { signal, timeoutMs, retry = false } = {}) {
    try {
      return await enqueue(url, init, signal, timeoutMs);
    } catch (err) {
      if (!retry || !(err instanceof RouteError) || !RETRYABLE.has(err.code)) throw err;
      if (signal?.aborted) throw aborted();
      await sleep(RETRY_DELAY_MS, signal);
      if (signal?.aborted) throw aborted();
      return enqueue(url, init, signal, timeoutMs);
    }
  }

  return { request };
}
