# src/route/ and src/model/route/: routing, geocoding, toll and ferry pricing

One job: from From/To to priced routes. `src/route/` talks to services (Valhalla, Kartverket
geocoder, Photon for places abroad); `src/model/route/` holds the pure pricing engines (no fetch).
Plan and status: `docs/ROUTE_PLAN.md`; routes across Europe: `docs/_archive/europe-E1-E5.md`.

## Rules
- Routing on the live page: FOSSGIS Valhalla (D-030), at most 1 request per second. Trips over
  1,400 km: a FOSSGIS OSRM sketch (`osrm.js`) cut into Valhalla pieces, on the same queue (D-097).
  Traces only inside Norway (`trace.js` `tracePieces`, `data/countries/no-land-border.json`). The
  Statens vegvesen route API is an offline test reference only.
- Places: Kartverket in Norway, Photon abroad (D-096), inside `data/countries/europe.json`.
  Photon is fair use: asked from 3 characters, given up after 4 s, left alone 60 s after a 429;
  its failure never blocks Norwegian search. OSRM (D-097) only places the cuts of a long trip:
  every km, minute and toll flag comes from Valhalla.
- Tolls: NVDB stations + our sourced city tables (D-032); tolls outside Norway are one
  "price unknown" line (D-098). Stale OSM gantries go on `tolls.js` `IGNORED_GANTRIES` with a
  source. Ferries: the AutoPASS price list; no data = "price unknown", never 0 (D-033).
- Ferry departures (D-158, T12): `departures.js` asks Entur live (two quay ids and a time, client name
  `tursum-calculator`); `src/model/route/departures.js` reads the answer (one direct car-ferry leg only). The
  wait moves every later time, tolls included (T13, D-159): `withWaits`, applied by `plan.js` `reprice` only
  (`alt.base` = the router's clock, `alt.route` = the moved one). A failed lookup is never "no departures". Fixtures: `scripts/record-entur.mjs`.
- Tests never touch the network. Fixtures in `tests/fixtures/` are re-recorded by hand with
  `scripts/record-*.mjs` (1 request per 1.5 s).
- Check a route's prices by eye:
  `node scripts/route-receipt.mjs <fixture-id> --at=2026-12-11T07:30 [--trace]` (long routes too:
  `trondheim-madrid`, `trondheim-hamburg`; re-record them with `scripts/record-long-routes.mjs`).
- Rebuild toll/ferry data: `npm run data`.
- Finished phases' contracts and results: `docs/_archive/route-R0-R3.md` (read only the section needed).

Do NOT load: `tests/fixtures/**` JSON, `data/tolls/` and `data/ferries/` whole, `vendor/`.
