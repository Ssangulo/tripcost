# Reference routes (R1 golden tests)

Real routes for `tests/route-reference.test.js`. Each folder `<id>/` holds:

- `valhalla.json`: the FOSSGIS Valhalla `/route` answer (`costing: auto`, `alternates: 2`), trimmed to
  `trip` and `alternates[].trip`, each with `legs[].shape` (polyline, precision 6), `legs[].maneuvers[]`
  (type, shape indices, time, length, toll, street_names, instruction) and `summary`.
- `vegvesen-v2.json`: Statens vegvesen's open route API v2 answer, trimmed to `routes.features[]`
  (UTM33 `geometry.paths` + `attributes`, which hold `Total_Toll small`) and `directions[]` (summary
  statistics; per maneuver `attributes.text/length/time` and the `nvdb:bomstasjon` / `nvdb:ferge`
  road features). Vegvesen alternatives longer than 1.5 × its first route are dropped (long detours).
- `trace.json` (R2): Valhalla `/trace_attributes` for every trip of `valhalla.json`, one call per leg
  with `shape_match: edge_walk` on the stored leg shape, trimmed to one row per edge
  `[begin_shape_index, end_shape_index, end_node.elapsed_time, use, toll 0|1, end_node.type]` (type
  `''` = a plain street intersection). `shapeSame` says whether the answer's shape was byte-identical
  to the request's; if not, the answer's `shape` is kept. Traces were recorded on 2026-12-04 against
  the stored routes, so the routes themselves were not re-recorded. `tests/helpers/trace-fixture.js`
  expands them back into Valhalla's answer format.
- `meta.json`: the two points, the recording date, the purpose, what the routers returned, and
  `expected`: the verified station-set differences with their reasons, the expected ferry crossings,
  and the snapshot totals.

Recorded on 2026-12-04. 13 folders; the 14th reference case ("cross-January") reuses the
`trondheim-oslo` geometry with a departure at 2026-12-31 23:30 (see its `meta.json`).

## Re-recording

```
node scripts/record-reference-routes.mjs [--force] [id …]   # network; skips existing folders without --force
node scripts/record-reference-routes.mjs --rewrite           # no network: re-trim/re-serialise after a trimming change
UPDATE_SNAPSHOTS=1 node --test tests/route-reference.test.js # refresh the snapshot totals in meta.json
node scripts/record-traces.mjs [--force] [id …]             # network: trace.json per route (+ valhalla-errors/)
```

The recorder makes one request at a time, waits at least 1.5 s between requests to the same host and
stops after 40 requests. It is run by hand, never in CI. Re-recording keeps `meta.json` `expected`,
but new routes can pass other stations: re-check every station difference by hand afterwards (the
test names any difference that is not listed).

## Licences

- `valhalla.json` and `trace.json` are derived from OpenStreetMap data, © OpenStreetMap contributors, available under
  the Open Database Licence (ODbL), https://www.openstreetmap.org/copyright. Routing by the FOSSGIS
  Valhalla service (valhalla1.openstreetmap.de).
- `vegvesen-v2.json`: Inneholder data under norsk lisens for offentlige data (NLOD) tilgjengeliggjort
  av Statens vegvesen. https://data.norge.no/nlod/no/2.0
