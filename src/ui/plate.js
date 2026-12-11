// Plate lookup client (D-091): one GET to the proxy (proxy/worker.js), the answer mapped to the
// trimmed car or a message key. The plate goes only to the proxy: never into the URL, the share
// card or storage.
import { normalisePlate } from '../../proxy/trim.js';

/** Proxy status → message key (plate.err.*). 403 (origin), 502 and 503 (quota) read as unavailable. */
const ERR = { 400: 'plate', 404: 'notFound', 429: 'rate' };

/**
 * { trim } on a hit, { error: 'plate' | 'notFound' | 'rate' | 'unavailable' } otherwise.
 * An aborted lookup rejects (AbortError), so a newer lookup wins.
 */
export async function lookupPlate(baseUrl, raw, { fetchImpl = globalThis.fetch, signal } = {}) {
  const plate = normalisePlate(raw);
  if (!plate) return { error: 'plate' };
  let r;
  try {
    r = await fetchImpl(`${baseUrl}${encodeURIComponent(plate)}`, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    return { error: 'unavailable' };
  }
  if (!r.ok) return { error: ERR[r.status] ?? 'unavailable' };
  const trim = await r.json().catch(() => null);
  return trim && typeof trim === 'object' && trim.make ? { trim } : { error: 'unavailable' };
}
