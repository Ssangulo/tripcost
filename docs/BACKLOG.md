# Backlog: pending fixes and future work

Things deliberately left for later, with enough detail to pick them up cold. Decisions behind
them live in `docs/DECISIONS.md`; estimates in `docs/ASSUMPTIONS.md`.

## Long-term goals and undecided ideas (moved from CLAUDE.md, 2026-12-11)

Daniel's original list, kept word for word. Tolls and ferries from the route are done (R0–R3).

**Phase 2 and beyond (end goal, not now):**
- Calculate bom (road tolls) and ferje (ferries) automatically from the route.
- Distinguish tyre types: summer, piggfri (studless winter) and piggdekk (studded).
- Presets per car model.
- Other factors, such as a roof box.

Ideas that came up in conversation and are **not decided**:
- Enter tolls, ferries and parking by hand in Phase 1.
- Split the cost between passengers.
- Show an uncertainty range instead of a single number.

## B-01 Exchange rates: daily automatic update (from A-11)
**Planned 2026-12-22, weekly, together with B-09: `docs/PRICES_PLAN.md` (D-160); it replaces the route below.**
**Now:** EUR rate fixed in `data/countries/no.json` (Norges Bank, 3 Dec 2026).
**Want:** the rate updates itself every business day.
**Recommended route:** a scheduled GitHub Action (cron, weekdays ~17:00 Oslo time, after Norges Bank
publishes at ~16:00). It fetches
`https://data.norges-bank.no/api/data/EXR/B.EUR.NOK.SP?format=csv&lastNObservations=1&locale=en`,
writes the value + date into `exchangeRates.EUR`, runs `node scripts/sources.mjs` and `node --test`,
and commits only if the tests pass. Pages then redeploys by itself. No server or API key is needed,
and the open API needs no token.
**Alternative:** fetch the rate in the browser at page load and fall back to the stored rate.
This is simpler, but adds a third-party request on every visit, and the page is offline-first.
**When Spain launches:** the base currency there is EUR, so the same mechanism must provide NOK per EUR
(or more currencies). Keep the rule that the model always computes in the country's own currency.

## B-02 Link previews that show the shared trip's cost
**Now:** the share dialog makes a per-trip image (download or native share), but a pasted LINK
previews with one generic card (`og.png`), because a static site cannot vary `og:image` per URL.
**Want:** pasting a trip link shows that trip's cost in the preview.
**Route:** a small serverless function (e.g. Cloudflare Worker or Vercel) that renders the card
from the URL's query parameters with the same layout as `src/ui/card.js`, and an HTML shim that
serves the right `og:image`. Needs hosting beyond GitHub Pages: a business decision.

## B-03 Tyre wear by type (from A-02, D-022)
Separate price and life for summer, studless and studded sets. The season switch picks the set.
Daniel, 2026-12-14: the EV Summer/Winter switch (D-105) later extends to every car here, with
winter consumption tied to winter tyres.

## B-04 Installable app (PWA), then Play Store
Add a manifest and service worker so the page installs with an icon and works offline. Then wrap it
for the Play Store as a Trusted Web Activity or with Capacitor.

## B-06 Route planner: tolls and ferries from the route, on a map (D-030 to D-036)
Full plan, research and phases R0–R4: `docs/ROUTE_PLAN.md`. R0 (data), R1 (pricing engine), R2
(routing + geocoding) and R3 (map + route UI, live) done; next: R4 (release docs). Open after R3:
the R1 data questions (Dal–Boksrud has no price, so every Trondheim–Oslo route shows "price
unknown"; Boksrud–Minnesund priced 0). Waiting on Daniel: the two emails (Vegvesen route
API credentials, AutoPASS ferry data permission). Moss–Horten 2027 prices due before 2026-12-31.

## B-05 Wear study (from A-07, D-013)
Folded into B-07 (2026-12-05): the reference-car table is phase W4 of `docs/CAR_PLAN.md`.

## B-07 Car picker and wear study (D-066 to D-081)
Full plan, research and phases W0–W7: `docs/CAR_PLAN.md`. Make/model/year picker with sourced
consumption, wear and tyres; archetype tables for cars without their own table; repairs and
time-only service on the ownership side. W4 (reference-car table) done 2026-12-05. Waiting on Daniel: permission emails to DTU (TERESA) and
Statens vegvesen (V712). Optional: receipt costs in the Passat `service_log.csv`.

## B-08 Routes across Europe (D-094 to D-098; E1–E5 done 2026-12-11)
Plan, findings and results: `docs/_archive/europe-E1-E5.md` (checked live by Daniel, archived
2026-12-11). Base map at Trondheim by default, places across Europe (Photon), long trips split (OSRM
sketch + Valhalla pieces), tolls abroad as one "price unknown" line. Tolls and ferries stay priced in
Norway only; one Norwegian fuel price covers the whole trip (A-25).
**Later:**
- Foreign tolls and vignettes per country, each with sourced price tables (fixes A-25).
- Fuel price per country, applied to each country's km of the route (fixes A-25).
- A "via stop" input (Valhalla counts via points toward its 1,500 km limit, so a long trip with
  stops goes through the same splitting).
- Self-hosted routing if the FOSSGIS limits bite (1 request/s, 1,500 km, 16,000 trace points).
**Small fixes found in E4:**
- A map pin abroad first asks Kartverket's reverse lookup, which answers 400 before Photon names
  the place (one wasted request): ask Kartverket only for points inside Norway (`norwayTest`).
- Routes that leave Norway keep maneuver timing; apply the partial trace's edge times (A-19).

## B-09 Fuel price: automatic update (Daniel's wish, 2026-12-11; future task)
**Planned 2026-12-22, together with B-01: `docs/PRICES_PLAN.md` (D-160).**
**Now:** fixed values in `data/countries/no.json` (SSB table 09654, monthly national average,
updated by hand). Phase E2 of `docs/_archive/europe-E1-E5.md` makes the price a visible, editable field.
**Want:** the default updates itself, daily if possible.
**Known so far:** SSB 09654 is published monthly (next: 21 Dec 2026) and has an open JSON-stat
API, so a **monthly** scheduled GitHub Action is feasible: fetch the latest month, write value + date
into `fuelPrice`, run `node scripts/sources.mjs` and `node --test`, commit only if green. It can share
the job with B-01 (exchange rates). **Daily** prices: no open, official, licensed source found yet
(station-level apps are closed); needs research before deciding. Keep the source-kind rules (D-079).

## B-10 Electric cars, hybrids and the make/model selector (D-103 to D-134; V0–V9 done 2026-12-16)
Plan, research and results: `docs/_archive/ev-V0-V9.md` (finished, archived 2026-12-16; read only
the section needed). Every powertrain (petrol, diesel, HEV, PHEV, BEV) by Norwegian plate or by
Make → Model → Year → Version from RDW open data; archetype wear and tyres per size class and
powertrain; electricity at home and at fast chargers; route integration; design pass. Absorbed
CAR_PLAN W3 and W5. Proxy with the EV fields deployed 2026-12-15.
- Later (from V5): AdBlue for SCR diesels (about 22–33 NOK per 1,000 km) needs a year rule, since only
  diesels from about 2015 use it; the plate reply's gearbox type (`girkassetype`, already in
  `proxy/trim.js`) could leave the clutch out for automatics (D-126 counts it for all).
- Later (from V5, re-checked in V9): petrol S (Polo VI 1.0 TSI manual) most likely has a single-mass
  flywheel (OE 04C 105 269 E/J), not counted; no readable page states it for the 95 hk car. Petrol L
  counts a DMF at the M band's price (no Norwegian price for LuK 415 0702 10). The XC60 D4 fuel-filter
  interval (30,000 km) still rests on one publisher.
- Later (from V7): a way back across 1 November or the end of Easter week keeps the way out's season
  (A-51); EV tolls at NVDB-only stations are an upper bound (a project may give more than 30 %); fast
  charging abroad is priced at Norwegian prices (D-104) and foreign ferries stay "price unknown"; a
  chosen season equal to the date's default is not written to the link.
- Later (from V8): the selected route's item list can be long (Trondheim–Oslo: 14 rows) and pushes
  the Car group down on desktop; collapsing it needs the list outside the radio card.
- Idea: depreciation defaults from RDW list prices (`catalogusprijs`); summer/winter for petrol and
  diesel with tyre types (B-03).

## B-11 Tursum launch (D-138 to D-141; phases T1–T14, started 2026-12-21)
Plan: `docs/TURSUM_PLAN.md` (Status/Next at the top; read Context, Decisions, Inputs and one phase).
Renames the product Tursum at https://tursum.no/ (Bokmål first), fixes the product audit's pricing
errors (sailing km billed as driving, toll hour rule across legs, missing tolls vanishing from
totals), repairs the data refresh (AutoPASS ferry prices; every crossing ended 2027-01-01), then
the phone-first layout, the group receipt, language pages, guide pages, the domain cutover and
ferry departures. Inputs (audit, brief, sketch, probes): `/home/daniel/scratch/tursum-inputs/`, not committed.
- Later, only if T14 justifies it: L1 compare two cars on one trip; L2 fastest/cheapest routes.
- Known, not launch-blocking: 5 TODO station-match tests (audit A24).
