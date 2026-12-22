// Ferry departures from Entur's open journey planner (Tursum T12, D-158). Browser and Node; no DOM.
// Entur gets two quay ids and a time, never the trip's places. What an answer means:
// src/model/route/departures.js.
//
// - One small queue of its own (http.js): one request at a time, 250 ms apart; errors are RouteErrors.
// - Answers are kept per quay pair and minute for FRESH_MS. A refresh that fails keeps the old answer and
//   marks it stale; a first lookup that fails is an error, asked again after FRESH_MS or by retry().
import { createQueue, RouteError } from './http.js';
import { parseDepartures, CAR_FERRY_SUBMODES } from '../model/route/departures.js';

export const ENTUR_URL = 'https://api.entur.io/journey-planner/v3/graphql';
/** Entur asks every client to name itself. */
export const ENTUR_CLIENT = 'tursum-calculator';
/** How far after the arrival at the quay a departure is searched for. */
export const WINDOW_MIN = 24 * 60;
export const FRESH_MS = 5 * 60e3;
const TIMEOUT_MS = 10e3;

const QUERY = `query($from:String!,$to:String!,$at:DateTime!){trip(from:{place:$from},to:{place:$to},dateTime:$at,numTripPatterns:6,searchWindow:${WINDOW_MIN},modes:{transportModes:[{transportMode:water,transportSubModes:[${CAR_FERRY_SUBMODES.join(',')}]}]}){routingErrors{code} tripPatterns{legs{mode transportSubmode expectedStartTime expectedEndTime fromPlace{quay{stopPlace{id}}} toPlace{quay{stopPlace{id}}}}}}}`;

const minuteOf = (date) => new Date(Math.floor(date.getTime() / 60e3) * 60e3);

/** fetch arguments for one lookup: { url, init }. stop: { from, to (NSR stop place ids), arrival: Date }. */
export function departuresRequest({ from, to, arrival }) {
  return {
    url: ENTUR_URL,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'ET-Client-Name': ENTUR_CLIENT },
      body: JSON.stringify({ query: QUERY, variables: { from, to, at: minuteOf(arrival).toISOString() } }),
    },
  };
}

/** createDepartures({ fetchImpl, now, sleep }) -> { get(stop, onChange), peek(stop), retry(stop, onChange) } */
export function createDepartures({ fetchImpl = (...a) => globalThis.fetch(...a), now = Date.now, sleep } = {}) {
  const queue = createQueue({ minGapMs: 250, fetchImpl, now, ...(sleep ? { sleep } : {}) });
  const entries = new Map(); // key -> { answer|null, error|null, stale, checkedAt, loading }
  const keyOf = (s) => `${s.from}|${s.to}|${minuteOf(s.arrival).getTime()}`;

  async function load(stop, e, onChange) {
    e.loading = true;
    try {
      const { url, init } = departuresRequest(stop);
      const body = await queue.request(url, init, { timeoutMs: TIMEOUT_MS, retry: true });
      try {
        e.answer = parseDepartures(body, stop);
      } catch (cause) {
        throw new RouteError('bad-response', cause.message, { cause });
      }
      e.error = null;
      e.stale = false;
    } catch (err) {
      e.error = err.code ?? 'unavailable';
      e.stale = !!e.answer;
    }
    e.checkedAt = now();
    e.loading = false;
    onChange();
  }

  /**
   * What is known now: { answer, error, stale, loading }. Starts a lookup when there is no answer yet or it is
   * older than FRESH_MS; onChange() is called once when that lookup has settled.
   */
  function get(stop, onChange = () => {}) {
    const key = keyOf(stop);
    let e = entries.get(key);
    if (!e) entries.set(key, (e = { answer: null, error: null, stale: false, checkedAt: -Infinity, loading: false }));
    if (!e.loading && now() - e.checkedAt >= FRESH_MS) load(stop, e, onChange);
    return { answer: e.answer, error: e.error, stale: e.stale, loading: e.loading };
  }

  /** The answer already held for this stop, or null. Never starts a lookup. */
  const peek = (stop) => entries.get(keyOf(stop))?.answer ?? null;

  /** Ask again now (the "Try again" button). */
  function retry(stop, onChange) {
    const e = entries.get(keyOf(stop));
    if (e && !e.loading) {
      e.checkedAt = -Infinity;
      if (!e.answer) e.error = null;
    }
    return get(stop, onChange);
  }

  return { get, peek, retry };
}
