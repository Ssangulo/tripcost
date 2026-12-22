// `checked` and `changed` dates of a built dataset (TURSUM_PLAN T2).
//   checked: the last day the source was fetched successfully (the build date).
//   changed: the last build whose content differed from the file it replaced. Content means the
//            prices and their periods (or the geometry), never the build's own dates, so a weekly
//            refresh that finds the same prices keeps the old `changed`.
// The build scripts call `freshness` with the file they are about to replace; scripts/sources.mjs copies
// both dates into data/sources.json (entries with a `dataset` pointer) and docs/SOURCES.md.
import { existsSync, readFileSync } from 'node:fs';

/** Content that counts as a change, per dataset. Pure: same data → same string. */
export const fingerprints = {
  /** data/tolls/stations.json: every station's price records (prices, rush, validity). */
  tolls: (d) => JSON.stringify((d?.stations ?? []).map((s) => [s.id, s.validFrom ?? null, s.validTo ?? null, s.prices ?? null, s.rush ?? null])),
  /**
   * data/ferries/crossings.json prices: each crossing's prices and known next periods. Validity dates are
   * left out on purpose: the API window slides every day and moves validFrom/validTo without any price change.
   */
  ferryPrices: (d) => JSON.stringify((d?.crossings ?? []).map((c) => [c.id, !!c.free, !!c.tollIncluded, c.prices ?? null,
    (c.nextPeriods ?? []).map((n) => [n.validFrom, n.prices ?? null])])),
  /** data/ferries/crossings.json quays + routes.geojson lines. */
  ferryGeometry: (d, geo) => JSON.stringify([(d?.crossings ?? []).map((c) => [c.id, c.from ?? null, c.to ?? null]), geo?.features ?? []]),
  /** data/countries/<id>.json fuelPrice: each fuel's price and its month. */
  fuelPrice: (f) => JSON.stringify(['diesel', 'petrol95'].map((k) => [f?.[k]?.value ?? null, f?.[k]?.source?.date ?? null])),
  /** data/countries/<id>.json exchangeRates.<currency>: the rate and its day. */
  rate: (r) => JSON.stringify([r?.value ?? null, r?.source?.date ?? null]),
};

/**
 * { checked, changed } for a dataset built today.
 * @param prevSource  the replaced file's source block (or null when there is no file yet)
 * @param prevFp      fingerprint of the replaced file (null when there is none)
 * @param nextFp      fingerprint of the new data
 * @param today       YYYY-MM-DD
 */
export function freshness(prevSource, prevFp, nextFp, today) {
  const same = prevFp != null && prevFp === nextFp;
  return { checked: today, changed: same && prevSource?.changed ? prevSource.changed : today };
}

/** Parsed JSON of a file, or null if it is missing or unreadable (a first build). */
export function readJsonOrNull(path) {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  } catch {
    return null;
  }
}
