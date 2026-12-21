// Toll price history kept across rebuilds (TURSUM_PLAN T2).
// build-tolls.mjs fetches the NVDB versions valid today and on next 1 January, so a version that has
// ended drops out of NVDB's answer. Without it, a trip dated before the change (the reference tests and
// the audit probes use 2026-12-08) would find no record and call the station "not in operation".
// The rebuild therefore keeps the previous file's ENDED records: validTo set and not after today
// (validTo is exclusive), and not overlapping any new record of the same station. A record that
// disappears while still open-ended or current is never carried: NVDB removed it, and a removed
// station must not stay priced.

/** [validFrom, validTo) overlap, validTo null = open-ended. */
const overlaps = (a, b) => a.validFrom < (b.validTo ?? '9999-12-31') && b.validFrom < (a.validTo ?? '9999-12-31');

/**
 * Ended records of the previous build that the new one no longer has.
 * @param prevStations  the previous stations.json `stations` (or [])
 * @param records       the new records ({id, validFrom, validTo, ...})
 * @param today         YYYY-MM-DD (the build date)
 * @returns records to add, in the previous file's form
 */
export function endedRecordsToKeep(prevStations, records, today) {
  const byId = new Map();
  for (const r of records) {
    if (!byId.has(r.id)) byId.set(r.id, []);
    byId.get(r.id).push(r);
  }
  const keep = [];
  for (const old of prevStations || []) {
    if (!old.validTo || old.validTo > today) continue; // open-ended or not yet ended: NVDB's answer decides
    const now = byId.get(old.id) || [];
    if (now.some((r) => r.validFrom === old.validFrom)) continue; // still there
    if (now.some((r) => overlaps(r, old))) continue; // NVDB rewrote that time: trust the new versions
    keep.push(old);
  }
  return keep;
}
