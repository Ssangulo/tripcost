# Route planner with automatic tolls & ferries: plan

Planned 2026-12-04. Decisions: D-030 to D-036 in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-06.
Each phase below is its own Plan Mode session with agents (D-006). Update this file as phases finish.

## Context
Phase 1 is live (static ES modules on GitHub Pages). Today tolls and ferries are amounts typed by
hand (`src/model/defaults.js` keys `tolls`, `ferries`; summed as `extras` in `src/model/cost.js`).
The goal is a route planner inside the calculator: enter origin and destination, get 2–3 alternative
routes on a map, each with its tolls (markers on the map) and ferries priced, and the **true trip
cost per route**. D-017 already reserves this: "Phase 2 fills tolls and ferries from the route into
the same fields".

## What the research found (verified live, 2026-12-04)
- **Toll stations:** NVDB API v4 object type 45 "Bomstasjon"
  (`https://nvdbapiles.atlas.vegvesen.no/vegobjekter/api/v4/vegobjekter/45?inkluder=egenskaper,geometri,metadata&srid=4326`).
  - Access: 460 stations; the browser can call it directly (CORS works); the `X-Client` header is
    required, or the server answers HTTP 400.
  - Licence: NLOD. Attribution: "Inneholder data under norsk lisens for offentlige data (NLOD)
    tilgjengeliggjort av Statens vegvesen".
  - Fields: base price for small/large car, rush price + 4 time windows, charging direction (Begge
    retninger / Med / Mot metrering), hour rule (duration + passing group), AutoPASS ids.
  - Gaps: Oslo prices are a year out of date (Bygdøylokket shows 40/46, but Fjellinjen 2026 charges
    38/47 petrol and 42/50 diesel). No diesel/petrol/EV split, no Euro class, no AutoPASS-tag
    discount, no monthly cap.
- **Ferries:** https://autopassferje.no/priser embeds `var priceObject = [...]`:
  - 125 routes and 795 crossings.
  - Price per vehicle class (AP1 = up to 6 m, …, MC) as full / zero-emission / 10 / 40 / 50 %
    discount, with and without the toll that some crossings include.
  - Valid-from/to dates.
  - No CORS and no licence stated.
  - It joins NVDB type 770 "Ferjesamband" (route lines, NLOD) on
    `FDB_Ferjesambands_Id = sambandsID`.
  - Free ferries = zone 0 (77 routes free in 2026).
  - Not covered: county ferries outside AutoPASS (Oslo, Akershus, Østfold, Vestfold-Telemark) and
    passenger fares on county ferries.
  - Rules: AutoPASS-regulativ for ferje from 01.01.2026 (PDF), https://www.vegvesen.no/fag/trafikk/ferje/.
- **Routing:**
  - FOSSGIS Valhalla (`valhalla1.openstreetmap.de`): no key, CORS, `alternates:2`, toll/ferry flags
    per step, at most 1 request per second, no uptime guarantee.
  - Statens vegvesen route planner v3: credentials by email to ruteplan@vegvesen.no, 2,500 calls a
    day, NLOD. It returns toll/ferry totals, but ignores rush hour and fuel type.
  - Discarded:
    - OpenRouteService: moved to api.heigit.org, its key must not sit in the page, and alternatives
      stop at 100 km.
    - GraphHopper's free plan: non-commercial only.
    - The OSRM demo server: no toll flags, and not meant for production.
- **Geocoding:** Kartverket address search (`ws.geonorge.no/adresser/v1/sok`) and place names
  (`api.kartverket.no/stedsnavn/v1/navn`): no key, CORS, CC BY 4.0. Nominatim forbids autocomplete.
- **Map:** MapLibre GL copied into `vendor/`, on OpenFreeMap vector tiles: no key, CORS, commercial
  use allowed. Attribution: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap".
- **Prior art:** https://github.com/Mathias-EH/rutepris (MIT, Node) claims to handle rush hour, the
  hour rule, one-way stations, the tag discount and EV prices. Audit it before writing our own rules.

## Choices (confirmed 2026-12-04)
1. Routing: Valhalla runs the live page; the Vegvesen API is used only offline, as a reference in the tests. [D-030]
2. Base map: a custom vector style that matches the app (light/dark, app colours). [D-031]
3. Toll accuracy: NVDB base rules + our own sourced tables for the big city rings (Oslo, Bergen,
   Trondheim, Nord-Jæren, Kristiansand). Prices from NVDB alone are labelled "estimate". [D-032]
4. Ferry data: copied in by a scheduled job with source + date, while permission is requested. [D-033]

5. Map attribution: one small attribution line on the map only, the single exception to D-025
   (map data licences require it). [D-034]
6. Return trip with a route: the way back is fetched as its own route and priced, because one-way
   stations and rush hours make it cost a different amount (amends D-017 in route mode). [D-035]

## Architecture
```
data/tolls/stations.json        generated from NVDB 45 (dataset-level source, date, licence)
data/tolls/projects/*.json      hand-curated city tables, every price with a source URL + date
data/ferries/routes.json        priceObject joined with NVDB 770 geometry (source, date)
scripts/build-tolls.mjs         fetch NVDB → stations.json (srid=4326)
scripts/build-ferries.mjs       scrape priceObject + NVDB 770 → routes.json
.github/workflows/refresh-data.yml  weekly: build → node scripts/sources.mjs → node --test → commit if green
src/model/route/geo.js          polyline decode, point-to-segment distance, bearing (pure)
src/model/route/tolls.js        matchStations(geometry, stations) + priceTolls(passages, opts) (pure)
src/model/route/ferries.js      matchFerries(ferryLegs, routes) + priceFerries(…, opts) (pure)
src/route/valhalla.js           only module that calls the router (1 req/s queue, cache)
src/route/geocode.js            Kartverket addresses + place names, debounced autocomplete
src/ui/map.js, src/ui/mapstyle.js   MapLibre, style built from tokens.css values (light/dark)
src/ui/route.js                 origin/destination inputs, route cards, selection
vendor/maplibre/                maplibre-gl 6.x + licence
```
**Toll engine**
- **Matching:** stations within ~25 m of the route line count, and only when the direction of
  travel agrees with the charging direction (`Innkrevningsretning`, with or against how the road is
  digitised).
- **Time:** time at each station = departure + the summed step durations up to it. That time decides
  whether rush prices apply.
- **Hour rule:** passings in the same passing group within its duration are charged once, at the
  highest price.
- **Price inputs:** price group from the vehicle class, fuel type from the car preset (`car.fuel`),
  AutoPASS tag on/off. Where a city table exists, it overrides NVDB.
- **Output:** each passing carries `{station, time, price, basis: 'table' | 'nvdb-estimate'}`.

**Ferry engine**
- **Matching:** each Valhalla ferry leg is matched to a ferry route by its endpoints near the NVDB
  770 line ends.
- **Pricing:**
  - Vehicle class: AP1 from the car's length.
  - Fuel: zero-emission prices for EVs.
  - Discount: none / tag 10 % / ferry account 50 %.
  - Toll-inclusive ferry prices are not counted twice.
- **Missing data:** a route without price data shows "price unknown", never 0.

**Integration**
- `compute()` stays unchanged. Each route card runs `compute({...values, distanceKm, tolls, ferries})`,
  so every alternative shows its full trip cost, not just its tolls.
- Picking a route fills distance, tolls and ferries, marked "from route". Editing one by hand
  overrides it.
- The URL stores origin/destination coordinates, the chosen route, the departure time and the options.

**New inputs:** departure date/time, AutoPASS tag (yes/no), ferry discount. Vehicle class and fuel
come from the car preset, so the car name stays hidden (D-029). All text in en/nb/es (D-009).

**Map**
- Routes are drawn in quiet greys; the selected route is ink-coloured.
- Toll markers use the extras colour and show the price at the time you pass.
- Ferry legs are dashed.
- A small attribution line sits on the map (D-034).
- Layout: the map sits beside or under the controls on desktop and collapses on mobile.
- DESIGN.md gets a route section; the design work uses the `frontend-design` plugin.

## Phases (each its own Plan Mode session, agents in parallel)
**R0 Data foundations**
- Agent A, toll data: `build-tolls.mjs`, `stations.json`, tests (schema, ≥440 priced stations,
  sources present).
- Agent B, ferry data: `build-ferries.mjs`, `routes.json`, a join coverage report, the list of free
  routes.
- Agent C, rules and city tables: audit rutepris (its rules, its data source, reuse with MIT credit).
  Curate the city tables from the operators' price pages (Fjellinjen, Ferde, Vegamot, Nord-Jæren,
  Kristiansand), each with its source and valid-from date.
- Daniel sends two emails: Vegvesen route planner v3 credentials, and AutoPASS ferry data permission.
- Refresh workflow + ASSUMPTIONS entries: NVDB staleness, monthly caps ignored for a single trip,
  county ferries missing.

**R1 Pricing engine (pure + tested)**
- Agent A: `tolls.js`.
- Agent B: `ferries.js` + `geo.js`.
- Agent C: ~15 reference routes recorded from the Vegvesen API as fixtures; the credentials stay
  outside the repo.
  - Routes: Trondheim–Oslo E6, Trondheim–Bergen with ferries, the Oslo ring at rush hour,
    Stavanger–Bergen E39, Bodø–Moskenes, and stations that charge one way only.
  - Tests compare our totals with Vegvesen's within a stated tolerance and explain every difference
    (for example, Vegvesen ignores rush hour and fuel type).

**R2 Routing + geocoding**
- One agent: `valhalla.js` (alternatives, throttle, cache, an error state when the server is down)
  and `geocode.js`.
- Tests run against recorded responses, with no network.

**R3 Map + route UI**
- Design agent (frontend-design): map style, route cards, mobile layout, DESIGN.md update.
- Implementation agent: `map.js`, `route.js`, i18n keys, URL state.
- Integration into `app.js`.

**R4 Release**
- Docs: METHODS.md (toll and ferry formulas), regenerated SOURCES.md, ASSUMPTIONS, BACKLOG, README.
- Decision log entries; push → Pages.

**Later (not now)**
- Self-hosted Valhalla or a proxy, if the free server proves unreliable.
- Monthly caps across trips.
- County ferries outside AutoPASS, and passenger fares.
- Trailer length classes.
- Tolls in other countries (Spain).

## Verification
- `node --test`: toll/ferry maths, the reference routes, data schema and sources, i18n keys in sync,
  decision log.
- Manual: `python3 -m http.server 8765`.
  - Trondheim → Oslo shows 2–3 routes.
  - The toll markers match vegvesen.no/trafikk's route planner for the same trip.
  - A departure at 07:30 vs 11:00 changes the Oslo and Bergen ring prices.
  - The return trip prices the reverse route.
  - Bergen–Stavanger shows its ferries with AutoPASS prices.
- Network tab: at most 1 router request per second; the page still works with manual values when
  routing is down.
- Checked in en/nb/es, light/dark and a mobile width.

---

# Phase R0: done 2026-12-04

**Result** (details: `docs/data-reports/`, `docs/SOURCES.md` → "Route-planner datasets"):
- **Tolls:** `data/tolls/stations.json` has 460 stations, stored as 486 records because 26 stations
  already have a separate 2027 price period.
  - 425 AutoPASS stations have a price.
  - 213 of 214 one-way stations have a charged heading (D-037). Method as in A-15: ramps use their
    own metering, and a compass word in the name wins when it disagrees by more than 90°.
  - Checks: 207 of 207 agree with rutepris within 45°, 137 of 144 with lane numbers, 50 of 50 with
    compass names.
  - Not resolved: Rv. 22 Årum vest.
- **City tables:** `data/tolls/projects/` holds Oslo and Bergen (2026 + 2027), Trondheim (from
  2025-09-01), Nord-Jæren and Kristiansand. 177 station ids in all; every price was read on the
  official page.
- **Ferries:** `data/ferries/crossings.json` has 795 crossings on 125 routes, and 1,546 of 1,590
  quay ends are located. `data/ferries/manual.json` holds Moss–Horten (2026 table, ends 2026-12-31).
  The expiry check covers it.
- **Tests:** 50 pass. Two runs of `npm run data` give byte-identical files.
- **Refresh:** `.github/workflows/refresh-data.yml` runs weekly. `scripts/compare-data.mjs` applies
  the D-039 limits and ignores a change of build date alone.

**Plan deviations (agreed in review):**
- The minimum is ≥ 440 stations, ≥ 420 priced AutoPASS stations; NVDB has only 435 AutoPASS
  stations.
- Station records are keyed by id + validFrom.
- 14 stations have an hour rule with no duration in NVDB (`minutes: null`).

**Open:**
- Moss–Horten 2027 prices are needed before 2026-12-31.
- Run the workflow once by hand (`workflow_dispatch`) to confirm the push, the PR and the Pages rebuild.
- The 2 emails (D-033 permission, Vegvesen credentials for the R1 reference routes).

## Phase R0 plan (as approved)


## Context
The route planner (`docs/ROUTE_PLAN.md`, D-030…D-036) needs three datasets in the repo before any
pricing code or map can be built:
1. Every toll station, with position, base prices, rush windows, hour rule and charged direction.
2. Sourced price tables for the five big city rings (D-032).
3. Every AutoPASS ferry crossing with prices and quay coordinates (D-033).

R0 builds these with reproducible scripts, a scheduled refresh job and tests. It writes no UI and no
pricing engine; those are R1–R3.

Probes run in this session (2026-12-04) fixed the exact source formats.

**NVDB type 45**
- One page holds all 460 objects (1.5 MB). Loop until `returnert === 0`: the `neste` link is always
  present, even on the last page.
- WKT is **lat lon**, in two formats: `POINT Z (…)` and `POINT(…)`.
- Prices, rush times, `Timesregel` (+ varighet, passeringsgruppe) and `Innkrevningsretning` (Med /
  Mot metrering / Begge) are egenskaper.
- `Bomstasjonstype`: 435 AutoPASS, 7 ferry charging points, 18 private roads.
- The list endpoint returns the version valid today. Passing `tidspunkt=2027-01-01` returns next
  year's versions.
- **Direction can't be read from the object alone.** One-way stations need the bearing of their road
  link, from `stedfesting.veglenkesekvensid` + `relativPosisjon` + `strekning.retning`.

**NVDB 770/64**
- 770 "Ferjesamband": 140 routes as sailing lines, joined to ferry-price routes on
  `FDB_Ferjesambands_Id`. It holds no fares.
- 64 "Ferjekai": 379 quays as points or polygons, with `NSR_Stopplace_ID`. Quays link to their route
  through `inkluder=relasjoner`.

**autopassferje.no/priser**
- `var priceObject = […]` is valid JSON (WordPress `wp_localize_script`); robots.txt allows the page.
- 125 routes, 795 crossings, 7,944 price rows.
- Price fields: `full_pris` / `easygo` (−10 %) / `stl_firma_avtale` (−40 %) / `stl_privat_avtale`
  (−50 %), each with `_nullutslipp` (zero-emission), `_bompenger` (toll share already included) and
  `_bompenger_nullutslipp` variants.
- Every row is valid until 2027-01-01; no 2027 prices are published yet.
- Free crossings: 492 in zone "0". Varaldsøy–Årsnes is zone 0 but costs 48 kr.
- Moss–Horten (Bastø) is not in the list.

**City price pages** (verified 2026 prices; Oslo and Bergen have announced 2027 prices):
- Fjellinjen (Oslo; prices in div markup, no table).
- Ferde: Bergen, Nord-Jæren, Kristiansand.
- Vegamot (Trondheim; 4 HTML tables).

**rutepris** (MIT, 4 commits on 2026-11-12, about 106 tests):
- Same approach (NVDB + company pages).
- Each station has a charged heading `belastesKurs`, matched within 30 m and 70°.
- It has no 2027 prices.
- **Use it as an independent cross-check, not as a source.**

## Decisions this plan makes (to log as `proposed`)
- **D-037 Charged direction from road geometry.** At build time, for each one-way station, fetch its
  road link from the NVDB road network and compute the heading of the link at `relativPosisjon`.
  - If metering runs against the link (`strekning.retning = MOT`), flip it.
  - If the station is "Mot metrering", flip it.
  - Store the result as `chargedHeading` (degrees).
  - Validate it two ways:
    - against rutepris `belastesKurs` (target ≥ 95 % within 45°, every disagreement listed);
    - against 5 hand-checked stations (e.g. Oslo Bygrensen, inbound).
  - A station that can't be resolved gets `chargedHeading: null` and is treated as two-way, recorded
    in the coverage report and as an assumption.
- **D-038 City tables are hand-curated, not scraped.**
  - One JSON file per project with validity periods, so 2027 prices can sit alongside 2026.
  - Each price carries its source URL and the date checked.
  - Scraping div markup breaks silently; a wrong price that looks official is worse than a stale one
    flagged as stale.
  - The refresh job opens a GitHub issue when a table's current period ends within 30 days, and
    monthly as a reminder to re-check the pages (mid-year changes happen: Bergen EV prices from
    25 Mar 2026, Nord-Jæren from 4 Aug 2026).
- **D-039 Refresh job commits only small, green changes.**
  - Weekly: rebuild both datasets → `node scripts/sources.mjs` → `node --test`.
  - Commit to `main` only if tests pass and the change is "small": ≤ 5 % of stations or crossings
    added or removed, and no price moves by more than 50 %.
  - Otherwise it opens a PR for Daniel instead.
  - Stated plainly: auto-commits mean prices update without Daniel seeing them, so the limits above
    are the safeguard.
- **Moss–Horten:** one hand-entered crossing from Bastø's price page, sourced like the city tables.

## Files
```
scripts/lib/nvdb.mjs            fetch with X-Client, paging until returnert===0, WKT lat-lon parser, egenskap lookup
scripts/build-tolls.mjs         NVDB 45 (+ tidspunkt=next 1 Jan) + road-link headings → data/tolls/stations.json
scripts/build-ferries.mjs       priceObject + NVDB 770 + 64 → data/ferries/crossings.json
scripts/check-tables.mjs        expiry / reminder check for data/tolls/projects/*.json (used by the workflow)
data/tolls/stations.json        slim records: id, name, project, operatorId, lat, lon, road, type,
                                small/large price, rush {small, large, windows[]}, hourRule {rule, minutes, group},
                                direction {kind: both|with|against, chargedHeading}, validFrom/To; top-level source+licence
data/tolls/projects/{oslo,bergen,trondheim,nord-jaeren,kristiansand}.json
                                periods[] {validFrom, validTo, rush {days, windows, julyFree?},
                                prices by fuel {petrol, diesel, ev, hydrogen} × {withoutTag, withTag} × {normal, rush},
                                hourRule, monthlyCap (informational), stations: [NVDB ids or name rule], source {url, checked}}
data/ferries/crossings.json     per crossing: routeId, routeName, county, operator, zone, from/to {name, lat, lon, quayId},
                                tollIncluded, prices AP1/AP2/MC × {full, tag10, company40, private50} × {normal, zeroEmission}
                                (+ toll share), validFrom/To; top-level source + "licence: not stated, permission requested"
data/ferries/manual.json        Moss–Horten (Bastø), hand-entered with source
data/ferries/routes.geojson     simplified NVDB 770 sailing lines for the map (NLOD), ~50 m tolerance
docs/data-reports/tolls.md      generated: counts, missing prices, unresolved directions, rutepris comparison
docs/data-reports/ferries.md    generated: matched/unmatched quays, free crossings, zone anomalies
tests/data-tolls.test.js        schema, ≥ 440 AutoPASS stations, all in Norway bbox, prices ≥ 0, rush windows parse,
                                one-way ⇒ heading or listed in the report, city tables: periods contiguous, every station id exists
tests/data-ferries.test.js      schema, ≥ 780 crossings, zone 0 ⇒ price 0 except listed exceptions, tag10 ≈ 0.9 × full
                                (ferry part), quay coordinates present or listed as unmatched
.github/workflows/refresh-data.yml   weekly cron + manual trigger; D-039 limits; Node 20; issues via gh
```
**Shared files changed:**
- `scripts/sources.mjs`: a new "Datasets" section lists each dataset's source, licence, date and
  counts, and the city-table periods.
- `docs/ASSUMPTIONS.md`:
  - A-12: NVDB prices outside the city tables may be stale.
  - A-13: monthly caps are not applied (a single trip).
  - A-14: ferries outside AutoPASS are missing, except Moss–Horten.
  - A-15: charged direction is derived from geometry; unresolved stations count as two-way.
  - A-16: ferry data licence not stated.
- `docs/DECISIONS.md`: D-037 to D-039.
- `docs/ROUTE_PLAN.md`: R0 marked done.
- `README.md`: data licences/attribution (NLOD text, autopassferje source).

**Reuse:**
- The `source {kind, text, url, date}` node shape from `data/countries/no.json`.
- The test style of `tests/sources.test.js` and `tests/assumptions.test.js`.
- No dependencies: Node's built-in `fetch`. `package.json` gains scripts `data:tolls`,
  `data:ferries`, `data`.

## Ferry quay matching
- Crossing names are "A - B". Match each name to the 64 quays that belong to the route (via 770
  relations), using normalised names (case, æøå, "ferjekai"/"kai" suffixes).
- If that fails, fall back to Entur NSR stop places by name, using `ET-Client-Name`.
- Florabassenget has 172 crossings in zone 34; match those through their quays the same way.
- Unmatched crossings stay in the data with `from/to.lat = null`, are listed in the report, and later
  price as "unknown" (never 0).

## Agents (run in parallel, disjoint files)
- **Agent A, tolls:**
  - `scripts/lib/nvdb.mjs`, `build-tolls.mjs`, `stations.json`, the headings (D-037), the rutepris
    cross-check, `tests/data-tolls.test.js` (station part), `docs/data-reports/tolls.md`.
  - The rutepris comparison reads its `data/bomstasjoner.json` via raw.githubusercontent at report
    time only; nothing of it is committed.
- **Agent B, ferries:** `build-ferries.mjs` (imports `scripts/lib/nvdb.mjs` once A has it; A writes
  that file first), `crossings.json`, `manual.json`, `routes.geojson`, `tests/data-ferries.test.js`,
  `docs/data-reports/ferries.md`.
- **Agent C, city tables:**
  - The five `projects/*.json` from the official pages: 2026, plus 2027 where announced; takstgruppe
    1 (small car) only.
  - Station membership by NVDB ids, taken from `Navn bompengeanlegg` / `Operatør_Id` and, for
    Trondheim's inner vs outer cordons, by station name.
  - `scripts/check-tables.mjs`; the city-table part of the tolls test.
- **Me, integration:** `sources.mjs` Datasets section, ASSUMPTIONS, DECISIONS, the workflow,
  package.json scripts, README, ROUTE_PLAN status. Then run everything, review the agents' diffs,
  spot-check prices by hand, and commit.

**Waiting on Daniel (not blocking R0):** the two emails (Vegvesen route planner credentials,
AutoPASS ferry data permission).

## Verification
- `npm run data` from a clean checkout regenerates byte-identical files. The scripts are
  deterministic: sorted keys, rounded prices, no timestamps except the source date.
- `node --test` passes: existing 20 tests + the new data tests.
- **Manual spot checks:**
  - **Toll prices:** Sandviken (Bergen) 38/70 kr base/rush in NVDB.
  - **City tables:** Bergen diesel 38 (70) without a tag; Oslo diesel 42 (50) in 2026 and 44 (52)
    in 2027.
  - **Ferries:**
    - Mortavika–Arsvågen AP1 is 178 kr with 74 kr toll included, and 167.6 kr with a tag.
    - Svelvik–Verket AP1 is 51 kr.
    - Lavik–Oppedal (1045) has quay coordinates.
  - **Headings:** Oslo Bygrensen inbound; the agreement rate with rutepris is in the report.
- **Workflow:** run once with `workflow_dispatch` on a branch to confirm it builds, tests and
  commits/opens a PR, and that GitHub Pages redeploys after an Actions push.
- The data reports read cleanly and list every gap.

---

# Phase R1: done 2026-12-04

**Result:** the pricing engine lives in `src/model/route/`:
- `geo.js`, `normalize.js`: the route line and timing.
- `calendar.js`: Oslo time, public holidays, rush exceptions.
- `tolls.js`, `ferries.js`: matching and pricing.
- `index.js`: `priceRoute`.

**Reference routes:** 13 routes recorded from Valhalla and Statens vegvesen, in
`tests/fixtures/routes/`. They are re-recorded with `scripts/record-reference-routes.mjs`.
- **Agreement:** on Vegvesen's own geometry our station sets now agree exactly on 19 of 24 routes,
  and with Vegvesen's base-price totals once the listed, verified differences are set aside.
  Vegvesen itself charges some one-way stations in the wrong direction.
- **Bugs the routes found, fixed (D-043):** ramps and parallel roads were being charged, and
  gantries with two NVDB objects were charged twice.
- **Tests:** 233 pass, 5 TODO (the open data questions below).
- **Receipt:** `node scripts/route-receipt.mjs <id> --at=…` prints a route's tolls and ferries.
- **Examples** (diesel, no tag): Stavanger→Bergen Tue 11:00 costs 134 kr in tolls + 354 kr in
  ferries. Trondheim→Oslo costs 327 kr at 11:00 and 376 kr at 07:30 on a Friday.

**Open (data questions, the engine shows them as "price unknown", never 0):**
- **E6 Dal–Boksrud (305830577):** no small-car price in NVDB, while Vegvesen shows 0 kr. Check on
  vegfinans.no; it affects every Trondheim–Oslo trip.
- **10 unnamed, unpriced NVDB AutoPASS objects (Rv5, Rv13, …):** find out whether they collect yet.
- **One-way direction disputes (TODO tests):** Småstrandgaten (Bergen), Vesterveien
  (Kristiansand), Maritim (Oslo).
- **NVDB "Rv13" twins:** identical placeholder objects.
- **For R2:** use Valhalla's toll-gantry nodes (`/trace_attributes`) as a second signal for tolls
  the link check might miss (D-043 risk). Passing per-edge time from it would also tighten A-19.

## Phase R1 plan (as approved)


### Context
R0 delivered the data:
- `data/tolls/stations.json`: 486 records, with charged headings.
- City tables in `data/tolls/projects/`.
- `data/ferries/crossings.json` + `manual.json`.
- The weekly refresh job. Its first manual run succeeded, changed nothing, and opened issue #1
  because the Moss–Horten prices expire on 2026-12-31.

R1 is the pricing engine. It takes one route (a line plus timing and ferry legs) and returns every
toll passing and every ferry crossing, each with a price, the time of passing and the basis of that
price. It must be pure:
- no DOM and no fetch;
- runs in the browser and in `node --test` (D-011);
- `compute()` in `src/model/cost.js` stays untouched (D-036).

No UI work (that is R3), and no network routing (R2), except a manual script that records test
fixtures.

**Verified this session (2026-12-04):**
- **Valhalla `/route` geometry:** `{trip, alternates[{trip}]}`. Each leg's `shape` is a polyline
  with precision 6.
- **Valhalla maneuvers:** each has `begin_shape_index`, `end_shape_index`, `time` (s), `length`
  (km), `toll` (present only when true) and `street_names`.
  - **Ferries are not marked by travel type.** A ferry leg is a maneuver of `type: 28` ("Take the …
    Ferry"), followed by `type: 29`. Its shape ends lie within about 150 m of the NVDB quays
    (Lavik–Oppedal).
  - **Ferry time includes about 300 s of built-in penalty.** That doesn't affect prices.
- **Valhalla alternates:** Trondheim→Oslo returned 2, Stavanger→Bergen none, Bergen→Sogndal 1.
- **Valhalla `/trace_attributes`** (`edge_walk`) gives per-edge `use: ferry`, cumulative time, and
  OSM `toll_gantry` nodes. It is kept for R2, as an optional second signal.
- **Statens vegvesen route API v2** (open, unofficial; v3 credentials still pending):
  - It returns 3 alternatives.
  - Geometry comes as UTM33 paths.
  - It lists the toll stations passed, in order, with `NVDBID`, `TakstLitenBil`, `PasseringsGruppe`
    and `TimesRegel`, plus totals `toll_small`.
  - It ignores rush hour, fuel type and departure time, and **does not apply the hour rule** (its
    Stavanger→Bergen 208 kr is a plain sum).
  - Ferries are named, with no price.

### Design

### Normalised route (provider-independent, D-002)
```js
Route = {
  coords: [[lon, lat], …],          // full line, WGS84
  cumM:   [0, …],                   // cumulative metres per vertex
  cumS:   [0, …],                   // cumulative seconds per vertex (time spread by length within a maneuver)
  ferries: [{ fromIdx, toIdx, name, start:[lon,lat], end:[lon,lat] }],
  lengthM, durationS, source: 'valhalla' | 'vegvesen-v2'
}
```
- `fromValhalla(trip)` and `fromVegvesenV2(feature, directions)` build it. Both are pure.
- The second needs a UTM33 → WGS84 conversion; its geometry is used in the tests only.

### Files
| file | contents |
|---|---|
| `src/model/route/geo.js` | `decodePolyline(str, precision=6)`, `haversineM`, `bearingDeg`, `angleDiff`, `utm33ToWgs84`, `nearestOnLine(route, pt, fromIdx?)` → {idx, t, distM, alongM}; a grid/bbox prefilter so 486 stations × 10k vertices stays fast |
| `src/model/route/normalize.js` | `fromValhalla`, `fromVegvesenV2`, `timeAt(route, alongM)` |
| `src/model/route/calendar.js` | `osloParts(date)` (Europe/Oslo weekday/hour/minute/date via `Intl`, DST-safe), `isNorwegianPublicHoliday(ymd)` (fixed days + Easter: Maundy Thursday, Good Friday, Easter Monday, Ascension, Whit Monday), `isWednesdayBeforeEaster`, `isRush(windows, exceptions, date)` |
| `src/model/route/tolls.js` | `matchStations(route, stations, {date})` → passings; `priceTolls(passings, tables, opts)` → `{total, passings[], flags[]}` |
| `src/model/route/ferries.js` | `matchFerries(route, crossings)`; `priceFerries(matches, opts)` → `{total, crossings[], unknown}` |
| `src/model/route/index.js` | `priceRoute(route, data, opts)` = tolls + ferries + `{distanceKm, tolls, ferries}`, ready to feed `compute()` |
| `data/cars/passat_b6_bkc.json` | adds `lengthM` with a source (from Daniel's `~/Passat/car.json` if it holds it, otherwise the official spec sheet) → ferry class AP1 |

### Toll matching (`matchStations`)
- **Records:** only the station period valid on the date of passing is used. The `stations.json` key
  is id + validFrom; a trip that crosses 1 January uses the right year for each passing.
- **Distance:** a passing = the route comes within **30 m** of the station point. If the same
  station is passed more than once (out and back, loops), each pass counts, provided the passes are
  more than 300 m apart along the route.
- **Direction:** one-way stations count only when the route's heading at that point is within 70°
  of `chargedHeading`, as in rutepris.
  - `chargedHeading: null` (1 station) counts as two-way and is flagged (A-15).
  - Stations of `type: 'ferry'` (ferry collection points) are skipped: their charge is already in
    the ferry price (`tollIncluded`), so they must not be counted twice.
- **Output:** each passing carries `alongM`, `distM`, `headingDiff`, and `time` = departure +
  `cumS` at that point.

### Toll pricing (`priceTolls`)
Options: `{ departure: Date, fuel: 'petrol'|'diesel'|'ev'|'hydrogen'|'phev', tag: boolean }`. PHEV
pays the petrol price; takstgruppe 1 only.

1. **City table first (basis `table`).**
   - Find the project table whose period covers the passing date and has a zone containing the
     station id.
   - Price = `zone.prices[fuel][rush ? 'rush' : 'normal' (+ 'Tag' when tagged)]`.
   - Rush uses the table's `rush` (days, end-exclusive windows, exceptions) and only applies when
     `zone.rushApplies`.
   - A `null` price for the fuel falls back to the NVDB price, basis `nvdb-estimate`.
2. **Otherwise NVDB (basis `nvdb-estimate`).**
   - Price = `prices.small`, or `rush.small` inside the station's own windows. NVDB's "08:59" end
     is inclusive to the minute, and rush is Mon–Fri except public holidays.
   - **EV:** `smallEv` / `rush.smallEv` where present. Otherwise `small` is kept as an upper bound
     and the passing is flagged `ev-price-unknown`.
   - **Tag:** the national 20 % discount for takstgruppe 1 (D-040, A-17).
   - No price in NVDB → basis `unknown`. It is excluded from the total and counted in `flags`,
     never treated as 0.
3. **Hour rule.**
   - Group key: the table's `hourRuleGroup` where a table applies, otherwise the NVDB `group`.
   - A window opens at the first charged passing of a group and lasts `minutes`.
   - `first`: later passings in the window cost 0. `highest`: the window costs its maximum.
   - Each passing keeps its own `charged`/`reason` so the UI can explain it.
   - `minutes: null` → no hour rule (the cost errs high), flagged.
4. **Not modelled, documented** (A-18): monthly caps (A-13), Trondheim's Tverrforbindelsen and
   Moholt special rules (they need an agreement and very local trips), and takstgruppe 2 / heavy
   vehicles.

### Ferry matching and pricing
- **Matching:**
  - Each route ferry leg is compared with crossings whose two quays lie within 1.5 km of the leg's
    start and end, in either order.
  - The nearest pair wins. Crossings with null quays can't match.
  - No match → `unknown` with the leg's name and endpoints. It is shown as "price unknown", never 0
    (D-033).
  - The manual crossings (Moss–Horten) are included the same way.
- **Pricing:**
  - Options: `{ date, vehicleClass: 'AP1'|'AP2'|'MC', fuel, discount: 'none'|'tag10'|'company40'|'private50' }`.
  - Price = `prices[class][discountKey]`, with `zeroEmission` used for EV and hydrogen. The toll
    share is already included and is never added again.
  - A date outside `validFrom..validTo` → the price is still used, flagged `price-period-ended`
    (prices beyond the published period are unknown).
  - Moss–Horten has no 40/50 % discounts: those fall back to `full` and are flagged.

### Reference routes (golden tests)
- **Recorder:** `scripts/record-reference-routes.mjs` is run by hand and is not in CI. It throttles
  to 1 request per second, and saves to `tests/fixtures/routes/<id>/{valhalla.json, vegvesen-v2.json,
  meta.json}`. The fixtures carry attribution (ODbL / NLOD) in a README.
- **14 origin–destination pairs:**
  - Trondheim–Oslo; Oslo–Trondheim (direction).
  - Stavanger–Bergen (2 ferries + Bergen ring + Nord-Jæren).
  - Bergen–Sogndal (Lavik–Oppedal or Hella–Vangsnes).
  - Oslo inbound across Bygrensen at rush hour vs at 11:00.
  - Oslo outbound (Bygrensen is not charged).
  - Bergen ring in both directions.
  - Trondheim cordons.
  - Kristiansand–Stavanger.
  - Bodø–Moskenes.
  - Moss–Horten.
  - A route with no tolls.
  - A cross-January date.
- **Tests on Vegvesen's own geometry, which isolates the matcher from route differences:**
  - Our matched station-id set = Vegvesen's list. The target is exact equality; every difference
    is listed with its reason in `meta.json`.
  - In "Vegvesen mode" (NVDB base price, no rush, no tag, no hour rule) our sum = `toll_small`.
  - Separate assertions then show what our extras change: hour rule, rush, fuel, tag.
- **Tests on Valhalla geometry:**
  - ferry legs match the expected crossings;
  - totals are stable snapshots;
  - rush-hour and departure effects behave as expected (07:30 vs 11:00 for Oslo inbound).
- **Unit tests:**
  - geo maths against known distances and bearings;
  - the polyline decoder;
  - UTM33 against Kartverket reference points;
  - holidays 2026–2027 (Easter 2026-04-05, 2027-03-28);
  - DST changeover;
  - hour rule first vs highest;
  - the double-count guard for toll-included ferries;
  - `unknown` never adding 0.

### Decisions to log (proposed)
- **D-040:** NVDB-only stations get 20 % off with an AutoPASS tag. Source: the national toll
  guideline; the agent cites the official document, otherwise it stays an assumption.
- **D-041:** the matching tolerances: 30 m, 70°, 300 m between repeat passes, 1.5 km for quays.
- **D-042:** prices outside their published period are used but flagged, never extrapolated.

**New assumptions:** A-17 (tag discount for NVDB-only stations), A-18 (special rules not modelled),
A-19 (time at each station is spread evenly within a maneuver, so it is accurate to about a minute).

### Agents (parallel, disjoint files)
I write `geo.js` and `normalize.js` first: the `Route` shape is the contract between the agents.
- **Agent A:** `calendar.js`, `tolls.js` + `tests/route-tolls.test.js`, `tests/route-calendar.test.js`.
- **Agent B:** `ferries.js` + `tests/route-ferries.test.js`, and the Passat `lengthM` with its source.
- **Agent C:** the recorder script, the 14 fixtures, `tests/route-reference.test.js` (station sets
  and Vegvesen-mode totals), `tests/fixtures/routes/README.md`.
- **Me:** `index.js` (`priceRoute`), `tests/route-geo.test.js`, METHODS.md (toll and ferry formulas),
  ASSUMPTIONS A-17 to A-19, DECISIONS D-040 to D-042, ROUTE_PLAN status, review, commit, push.

### Verification
- `node --test`: all existing 50 tests plus the new suites pass, with no network.
- Reference routes:
  - the station sets equal Vegvesen's, or each difference is explained;
  - the Vegvesen-mode totals are equal;
  - the Oslo inbound route costs more at 07:30 than at 11:00, and the outbound route pays no
    Bygrensen;
  - the Stavanger→Bergen hour rule removes the duplicate Bergen-ring charges (Vegvesen's 208 → ours
    lower, explained).
- A tiny Node script prints `priceRoute` for Trondheim→Oslo (diesel, no tag, Friday 16:00) as a
  readable receipt, for review against vegvesen.no/trafikk.
- Performance: pricing one 500 km route takes under 50 ms in Node.
