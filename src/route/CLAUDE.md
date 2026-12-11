# src/route/ and src/model/route/: routing, geocoding, toll and ferry pricing

One job: from From/To to priced routes. `src/route/` talks to services (Valhalla, Kartverket
geocoder, Photon for places abroad); `src/model/route/` holds the pure pricing engines (no fetch).
Plan and status: `docs/ROUTE_PLAN.md`; routes across Europe: `docs/EUROPE_PLAN.md`.

## Rules
- Routing on the live page: FOSSGIS Valhalla (D-030), at most 1 request per second. The Statens
  vegvesen route API is an offline test reference only.
- Tolls: NVDB stations + our sourced city tables (D-032). Ferries: the AutoPASS price list; no data
  = "price unknown", never 0 (D-033).
- Tests never touch the network. Fixtures in `tests/fixtures/` are re-recorded by hand with
  `scripts/record-*.mjs` (1 request per 1.5 s).
- Check a route's prices by eye:
  `node scripts/route-receipt.mjs <fixture-id> --at=2026-12-11T07:30 [--trace]`.
- Rebuild toll/ferry data: `npm run data`.
- Finished phases' contracts and results: `docs/_archive/route-R0-R3.md` (read only the section needed).

Do NOT load: `tests/fixtures/**` JSON, `data/tolls/` and `data/ferries/` whole, `vendor/`.
