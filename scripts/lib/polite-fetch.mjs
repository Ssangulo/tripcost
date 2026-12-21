// Polite fetch for the hand-run fixture recorders (never used by the page or in CI).
// One request at a time, a minimum gap per host, and a hard cap per run.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const RECORDER_UA = 'tursum-reference-recorder (https://tursum.no; github.com/Ssangulo/tripcost)';

/**
 * createPoliteFetch({ minGapMs, maxRequests, ua }) -> { fetchJson(url, init, { allowError }), count() }
 * fetchJson throws on a non-OK status, unless allowError is set: then it returns
 * { status, body } so error answers can be recorded as fixtures.
 */
export function createPoliteFetch({ minGapMs = 1500, maxRequests = 40, ua = RECORDER_UA } = {}) {
  let requests = 0;
  const lastByHost = new Map();
  let chain = Promise.resolve();

  async function run(url, init, { allowError = false } = {}) {
    if (requests >= maxRequests) throw new Error(`request cap (${maxRequests}) reached; stopping`);
    const host = new URL(url).host;
    const wait = (lastByHost.get(host) || 0) + minGapMs - Date.now();
    if (wait > 0) await sleep(wait);
    requests++;
    try {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': ua, ...(init.headers || {}) } });
      const text = await res.text();
      if (allowError) return { status: res.status, body: JSON.parse(text) };
      if (!res.ok) throw new Error(`${host} HTTP ${res.status}: ${text.slice(0, 300)}`);
      return JSON.parse(text);
    } finally {
      lastByHost.set(host, Date.now());
    }
  }

  // Text with retries: back-off on 429/5xx and network errors (long bulk downloads, e.g. RDW).
  async function runText(url, init, { retries = 6, backoffMs = 5000 } = {}) {
    for (let attempt = 0; ; attempt++) {
      if (requests >= maxRequests) throw new Error(`request cap (${maxRequests}) reached; stopping`);
      const host = new URL(url).host;
      const wait = (lastByHost.get(host) || 0) + minGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      requests++;
      let res, text, netErr;
      try {
        res = await fetch(url, { ...init, headers: { 'User-Agent': ua, ...(init.headers || {}) } });
        text = await res.text();
      } catch (e) {
        netErr = e;
      } finally {
        lastByHost.set(host, Date.now());
      }
      if (!netErr && res.ok) return text;
      const retry = netErr || res.status === 429 || res.status >= 500;
      const why = netErr ? netErr.message : `HTTP ${res.status}: ${text.slice(0, 300)}`;
      if (!retry || attempt >= retries) throw new Error(`${host} ${why}`);
      await sleep(backoffMs * 2 ** attempt);
    }
  }

  const serial = (fn) => {
    const p = chain.then(fn);
    chain = p.catch(() => {});
    return p;
  };

  return {
    // Serialised: a second call waits for the first to finish.
    fetchJson: (url, init = {}, opts) => serial(() => run(url, init, opts)),
    fetchText: (url, init = {}, opts) => serial(() => runText(url, init, opts)),
    count: () => requests,
  };
}
