# Long routes (E4 tests)

Fixtures for `tests/route-long.test.js` and `scripts/route-receipt.mjs`, recorded by
`node scripts/record-long-routes.mjs [--force] [id …]` (network; one request per 1.5 s, at most 40)
through the page's own code path (`src/route/plan.js` `fetchRoutes`). One direction each.

- `trondheim-hamburg/`: under the long-route threshold, so one Valhalla `/route` request with
  alternatives (`valhalla.json` = `{ trip, alternates }`, trimmed as in `../routes/`).
- `trondheim-madrid/`: over it. `osrm.json` is the FOSSGIS OSRM answer trimmed to
  `routes[].{distance, duration, legs[].steps[].{geometry, mode, distance, maneuver.type}}`;
  `valhalla.json` = `{ sketches: [{ cuts, pieces: [trip…] }] }`, every piece as Valhalla answered it.
- `trace.json`: `/trace_attributes` of each (joined) trip's runs inside Norway only:
  `trips[].pieces[] = { fromIdx, toIdx, shapeSame, shape?, edges }`, edges compact as in `../routes/`.
- `meta.json`: points, date, purpose, km per trip (and OSRM km, pieces per sketch).

Recorded 2026-12-11. Licences: routes and traces from OpenStreetMap data via FOSSGIS (ODbL 1.0).
