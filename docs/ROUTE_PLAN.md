# Route planner with automatic tolls & ferries: plan

Planned 2026-12-04. Decisions: D-030 to D-036 in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-06.
Each phase below is one main session (D-092, which replaced D-006). Update this file as phases finish.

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

---

# Phase R2: done 2026-12-04

**Result:** the network layer is in `src/route/`; no UI yet (that is R3).
- `http.js`: the polite queue.
- `valhalla.js`: routes + traces, with a cache.
- `geocode.js`: Kartverket search, reverse lookup and autocomplete.
- `plan.js`: `planTrip`, progressive, with the way back, and `reprice`.
- `data.js`: lazy loading of the route datasets.
- Pure additions to the engine: `src/model/route/trace.js` (edge timing) and the gantry check in
  `tolls.js` (`matchStationsDetailed`).
- **Decisions:** D-044 to D-049 (proposed). **Assumptions:** A-19 revised, A-21 to A-24.
- **Fixtures:**
  - `trace.json` for the 13 reference routes (23 trips), recorded against the stored routes;
  - `tests/fixtures/valhalla-errors/` (442, 171, 154);
  - `tests/fixtures/geocode/` (22 answers).
- **Recorders:** `scripts/record-traces.mjs` and `scripts/record-geocode.mjs` (by hand, never in CI).
- **Receipt:** `node scripts/route-receipt.mjs <id> --trace` shows the edge timing and the gantry check.
- **Tests:** 372 pass, 5 TODO, all offline.

**What the evidence showed:**
- **Edge timing (A-19):** accepted on 22 of 23 trips. Maneuver spreading had toll-station times off
  by up to 3 min (Oslo inbound −186 s, outbound +136 s; Trondheim→Oslo +66 s), so R2 changes prices
  near rush-window edges. The one rejection is no-toll trip 0: `/trace_attributes` adds a 27 s node
  cost on a 19 m zig-zag edge that `/route` does not.
- **Gantries (D-043 risk):**
  - No reference trip has a missed toll or an unexplained gantry, so prices are unchanged.
  - Every gantry next to a station is 0–42 m from it along the route (E6 Lodalen 73 m).
  - E6 Dal–Boksrud and Boksrud–Minnesund have no OSM gantry.
  - The Stavanger–Bergen gantry with no NVDB station near is the Mortavika ferry check-in lane
    (OSM node 7355086897), and Moss has the same (node 13255365327). Hence the 500 m ferry-terminal
    rule in D-046.
- **Geocoding:** for "Ål" the place-name API's top 10 misses the town (16th of 50), so we request
  50 and rank them ourselves. The field filters were checked live, and the top result was right for
  Steinkjer, Ål, Lillehammer (typed "Lillehamer") and "Kongens gate 1 Trondheim".
- **Live smoke test** (Trondheim⇄Oslo, 3 alternatives each way):
  - 8 requests, at least 1,100 ms apart;
  - first prices after 0.9 s, all traced by 8.0 s;
  - edge timing and gantry check ok on all 6 routes;
  - 327 kr out (Tue 11:00) as in R1, 287 kr back (Fri 15:30).

**Open, for R3:**
- **Show the new states:** edge vs maneuver timing (maybe not at all), "possible toll not
  identified" (`unidentifiedTolls`; shown, D-046), `returnDepartureAssumed` (the way back leaves on
  arrival unless the user picks a time, D-047), and the error codes in en/nb/es. Uncertain prices
  get a tag on each item: estimate / price unknown / price list ended (D-050). Places: Norway only
  for now (D-048).
- **AutoPASS tick box (D-051, confirmed):** tag prices for tolls + the with-tag ferry price; reprices
  without a request; unticked by default; remembered between visits (localStorage, `tripcost.*` keys
  like the other inputs). Ferry agreements (30/40/50 %): R3's call whether to offer them as a separate
  optional choice.
- **URL state:** store the 5-decimal points plus the label. An alternative's index can change when
  OSM changes, so store the index + km and check them.
- **Search results:** matrikkel addresses ("115/66") appear in search results; demote or hide them.
  The reverse lookup returns the found address's point, not the clicked one.
- **Data:** the R1 data questions are still open (Dal–Boksrud price, unpriced NVDB objects, direction
  disputes).

## Phase R2 plan (as approved)

### Context
R0 (data) and R1 (pure pricing engine, `src/model/route/`) are done. R2 adds the network layer that
R3's map/UI will call. Per D-036, the adapters go in `src/route/` (that folder doesn't exist yet). R2 delivers:
- a Valhalla client (alternatives, 1 req/s throttle, cache, typed errors when the server is down);
- Kartverket geocoding (addresses + place names, for autocomplete);
- the two R1 open items:
  - Valhalla `/trace_attributes` toll-gantry nodes as a **second signal for missed tolls** (D-043 risk);
  - **per-edge timing** (A-19).
Tests run offline only, against recorded responses. No UI, no i18n strings (R3). `compute()` is untouched.

**Verified live this session (2026-12-04):**
- **Trace call.** `/trace_attributes` with `shape_match:'edge_walk'` on a route's own leg polyline:
  - The full 494 km Trondheim–Oslo route took 0.7 s.
  - The returned shape is identical to the input.
  - The last node's elapsed time is 24706.56 s; the summary says 24706.558 s.
  - Ferry edge times equal the type-28 maneuver times. The ~300 s penalty is in both, so nothing needs rescaling.
- **Gantries vs the R1 matcher.** Trondheim–Oslo: 12 OSM `toll_gantry` nodes, all on stations R1 already
  charges, 0–73 m along the route (Lodalen is 73 m away).
  - Two charged stations (Boksrud–Minnesund, Dal–Boksrud) have no gantry in OSM. So a missing gantry must never remove a toll.
  - Stavanger–Bergen has a gantry at [5.5929, 59.1377] with no NVDB station within 16 km. It is either stale OSM data or a toll we lack.
- **Kartverket.**
  - Both APIs answer with CORS `*`, and a `*` prefix works for autocomplete.
  - Place names have **no server-side type filter**: "Steinkj*" returns a town, a fjord, an island, a hill and a river. So ranking happens on our side.
  - With `utkoordsys=4258`, the place-name `nord`/`øst` fields are lat/lon.

### Contracts (I write these first; agents build against them)
```js
// src/route/http.js — the only fetch wrapper for the router
createQueue({ minGapMs, fetchImpl, now, sleep }) -> { request(url, init, { signal, timeoutMs }) -> json }
class RouteError extends Error { code } // offline|timeout|rate-limited|unavailable|no-route|bad-location|aborted|bad-response
// src/route/valhalla.js
createValhalla({ queue, baseUrl, cacheSize = 20 }) -> {
  routes(from, to, { alternates = 2, signal }) -> { key, trips: [trip] },   // trip = res.trip / alternates[i].trip
  trace(trip, { signal }) -> [legTraceResponse] }                           // one edge_walk call per leg
// src/model/route/trace.js (pure)
parseTrace(legResponses, trip) -> { ok, reason?, legs: [{ nodeTimes: [[idx, s]], gantries: [{ idx }] }] }
applyTrace(route, parsed) -> Route & { timing: 'edge'|'maneuver', gantries: [{ idx, alongM, lonlat }] }
// src/route/geocode.js
parseAddresses(json), parsePlaces(json) -> [Result]; rankResults(q, results); parseCoordinates(q) -> Result|null
createGeocoder({ fetchImpl }) -> { search(q, { signal }), reverse(lon, lat, { signal }) }
Result = { id, label, sublabel, kind: 'address'|'place'|'coords', type, lon, lat }   // lon/lat rounded to 5 dp
// src/route/data.js
PROJECT_TABLES = ['bergen','kristiansand','nord-jaeren','oslo','trondheim']
loadRouteData({ readJson }) -> { stations, tables, crossings }   // readJson injected: fetch in browser, fs in Node
// src/route/plan.js
planTrip({ from, to, withReturn, valhalla, data, priceOpts, onUpdate, signal }) -> { out: [Alt], back: [Alt] }
reprice(plan, data, priceOpts) -> plan                // departure/fuel/tag changes: no network (corrected in R3: data is the 2nd argument)
Alt = { tripIdx, route, priced, timing, gantryCheck: 'ok'|'pending'|'unavailable'|'partial' }
// tolls.js (extended)
matchStationsDetailed(route, stations, opts) -> { passings, gantries: [{ alongM, lonlat, status, stationId? }] }
// matchStations() stays = .passings, so the R1 tests and snapshots don't change
```

### Design decisions
**Valhalla client (D-044)**
- **Throttle:** one serial queue per host, ≥ 1.1 s between sends.
  - An aborted request still in the queue frees its slot.
  - No request is sent until both endpoints are chosen; never one per keystroke.
- **Retry:** at most one, only for `/route`, only on a network error or 5xx, after 2 s. Never on 429, never for traces.
- **Timeouts:** 20 s for a route, 15 s for a trace.
- **Identification:** the body carries `id:'tripcost'`, since the browser can't set a User-Agent.
- **Errors:** network errors, 429, 5xx and Valhalla codes 442/171 are mapped to `RouteError.code`.
- **Cache:** in memory only, LRU of 20.
  - Key = coordinates rounded to 5 dp + costing + alternates. Departure, fuel and tag are not part of it.
  - Traces are cached under `routeKey#tripIdx`.

**Edge timing (D-045, amends A-19)**
- `applyTrace` replaces `cumS` with per-edge node times, spread within each edge by distance (export `spreadTime` from `normalize.js`).
- **No rescaling.** Edge timing is used only when all three hold:
  - each leg's returned shape equals the input;
  - the times never decrease;
  - `|total − summary.time| ≤ max(2 s, 0.5 %)`.
- **Fallback:** otherwise, maneuver timing (`timing:'maneuver'`).
- **Multi-leg:** handled like the `fromValhalla` offsets (`normalize.js:33`). If any leg fails, maneuver timing is used for the whole route.

**`geo.js` index fix (done before the agents start)**
- Today `segmentsNear` stores an enumerable `Map` on `route.index` (`geo.js:158`). A JSON round-trip turns it into `{}`, which then throws.
- Move it to a module-level `WeakMap` keyed on `route.coords`. `applyTrace` shares `coords`/`cumM`, so the index is shared too.

**Gantries as a second signal (D-046, extends D-043; one station per gantry)**
- In `tolls.js`:
  - Stations rejected *only* by the link check (`:142`) are kept as candidates.
  - The direction tests (`:145-157`) move into a `directionCheck(record, hit)` helper.
  - After the main loop and before clustering, each gantry gets one status:
    - `in-ferry`: it lies on a ferry leg. Skipped.
    - `explained`: a station point was hit within **100 m** along the route, whatever that station's outcome (accepted, free direction, wrong axis, future period, ferry type). Nothing is added.
    - `rescued`: otherwise, the best link-rejected candidate within 100 m that passes `directionCheck` is added, flagged `rescued-by-gantry`. At most one per gantry, which avoids charging twice at ramps or on divided roads.
    - `ignored`: on a sourced ignore list of stale OSM gantries (coordinate ±30 m + a reason; a constant in `tolls.js`).
    - `unmatched`: anything else. It is a **warning only** ("possible toll not identified"): it never adds a price and never changes `complete`.
- `priceRoute` adds `gantries` and `unidentifiedTolls` to its result.

**Progressive plan (D-047)**
- **Order:**
  1. `/route` out, then `/route` back (D-035).
  2. Price every alternative at once with maneuver timing.
  3. Fetch traces in priority order: first alternative out, its return, then the other alternatives. Each alternative is repriced as its trace lands, with `onUpdate` after each step.
- **Cost:** a full plan is at most 2 + 6 requests, about 9 s, but the first prices appear after about 1–2 s.
- **Failure:** a failed trace never fails the plan; it sets `gantryCheck:'unavailable'`.
- **Cancel and reprice:** `signal` cancels everything. `reprice` sends no requests.

**Geocoding (D-048)**
- **Requests:**
  - Addresses (`ws.geonorge.no/adresser/v1/sok`) and place names (`api.kartverket.no/stedsnavn/v1/navn`) are queried in parallel, with a `*` prefix.
  - `fuzzy=true` is retried only when both return 0 hits.
  - Autocomplete waits for 2 characters and 250 ms; a newer query aborts the older one.
- **Ranking:**
  - Place types are ranked on our side: town, urban settlement and city district first; nature features last.
  - Duplicates are removed.
  - Coordinate strings are accepted ("63.43, 10.40", "63.43 N 10.40 E", decimal commas).
- **Reverse:** `reverse()` uses `/punktsok` for addresses and `/punkt` for place names, for R3's map clicks.
- **Output:** results are rounded to 5 dp, so R3's URL state reproduces the cache key without geocoding again.

**Data loading (D-049)**
- Route data is loaded lazily, only in route mode (`stations.json` 424 KB, `crossings.json` 996 KB).
- The project-table list lives in code; a test checks it against the folder listing.

**Assumptions**
- A-19: revised.
- A-21: OSM gantries can be stale or missing. A missing gantry never removes a toll; an extra one is only a warning.
- A-22: Valhalla times are free-flow, with no traffic, and the ferry penalty is not a timetable, so passing times at rush hour run early.
- A-23: the geocoded point snaps to the nearest road, which can be on the wrong side of a fjord.
- A-24: the FOSSGIS server has no uptime guarantee; the manual inputs keep working when it is down.

### Fixtures (recorded by me, once, by hand; no CI network)
- Move `politeFetch` out of `scripts/record-reference-routes.mjs` into `scripts/lib/polite-fetch.mjs`.
- `scripts/record-traces.mjs`:
  - traces each trip **in the stored `valhalla.json`**, so routes are not re-recorded and the R1 snapshots stay put;
  - 13 routes, about 24 trips;
  - saves `tests/fixtures/routes/<id>/trace.json`, trimmed to `{b,e,t,use,toll,type}` per edge plus a `shapeSame` flag.
- Record `tests/fixtures/valhalla-errors/{442,171}.json`.
- `scripts/record-geocode.mjs` saves `tests/fixtures/geocode/*.json`: Steinkj*, an address, a fuzzy typo, an empty result, and reverse lookups.
- Update the fixture README with licences: ODbL for OSM/Valhalla, CC BY 4.0 for Kartverket.

### Agents (parallel, disjoint files, after the contracts + fixtures)
- **Agent A**
  - Files: `src/route/http.js`, `src/route/valhalla.js`, `src/model/route/trace.js`; tests `route-http`, `route-valhalla`, `route-trace`.
  - Tests:
    - queue spacing on a fake clock: 5 requests take ≥ 4.4 s and are sent in order;
    - an abort while queued frees the slot; timeouts;
    - error mapping;
    - a cache hit when only the price options differ;
    - one trace per leg.
  - Fixture checks on all ~24 trips:
    - edge timing is accepted;
    - a tampered shape or a time going backwards falls back;
    - the change in time at each station vs maneuver timing, reported as the A-19 evidence.
- **Agent B**
  - Files: `src/route/geocode.js` + `tests/route-geocode.test.js`.
  - Tests:
    - parsing both APIs, including the nord/øst mapping;
    - "Steinkj*" ranks the town first;
    - duplicates removed; addresses and places mixed;
    - coordinate formats;
    - fuzzy retry only on 0 hits; minimum length;
    - a superseded query is aborted.
- **Agent C**
  - Files: `src/model/route/tolls.js`, `src/model/route/index.js`, `tests/route-gantries.test.js`, and `meta.json` → `expected.gantries` only.
  - Tests:
    - with no gantries, the R1 suite is unchanged;
    - the ramp case (Lysaker-type) is not rescued;
    - a free-direction gantry counts as explained;
    - an in-ferry gantry is skipped;
    - the ignore list works; one station per gantry.
  - Report: a status table per fixture, with every rescue and every unmatched gantry explained, starting with the Stavanger–Bergen gantry. Stale gantries go on the sourced ignore list.
- **Me**
  - **Before the agents:** the `geo.js` WeakMap; the contracts; the recorders and fixtures.
  - **After the agents:**
    - `src/route/data.js` and `src/route/plan.js`, with tests:
      - the order out → back → traces;
      - abort;
      - `reprice` sends no requests;
      - a trace failure keeps the result.
    - `node scripts/route-receipt.mjs` gains `--trace` (fixture `trace.json`) to show timing + gantry status.
    - Docs:
      - DECISIONS D-044–D-049 as `proposed`;
      - ASSUMPTIONS A-19 revised, A-21–A-24;
      - METHODS (edge timing, the gantry signal);
      - README attribution rows (OSM/Valhalla ODbL, Kartverket CC BY 4.0);
      - ROUTE_PLAN "Phase R2: done" + the plan as approved;
      - BACKLOG B-06 updated.
    - Review the agents' work, then one commit per logical step on `main` and push (Pages redeploys; there is no UI change, so the live page is unaffected).

### Verification
- `node --test`: every existing test (233 + 5 TODO) still passes, plus the new suites, fully offline (fetch is never called without a fake).
- Fixture evidence in the R2 report:
  - edge timing is accepted on all trips, or each fallback is explained;
  - the largest time shift at a station vs A-19 maneuver timing;
  - the gantry status table; the result of the Stavanger gantry investigation.
- Manual smoke test (Node, real network, ≤ 10 requests): `planTrip` Trondheim → Oslo with a return
  prints both directions' alternatives, timing `edge`, the gantry check `ok`, and totals within a few
  kr of the R1 receipt. Geocoder "Steinkjer" → the town first.
- Network politeness: in the queue test, and in the smoke run's request log, no two Valhalla requests are less than 1.1 s apart.

---

# Phase R3: done 2026-12-05

**Result:** the route planner is in the page. From/To with Kartverket autocomplete, departure and
way back, AutoPASS tick box + ferry agreement, 2–3 alternatives per direction on a MapLibre map in
our own style (light/dark), route cards with the full trip cost, itemised tolls/ferries with D-050
tags, "From route" fill of distance/tolls/ferries, route state in the URL.
- **Files:** `src/ui/route.js` (DOM), `src/ui/routeview.js` (pure, tested), `src/ui/map.js`,
  `src/ui/mapstyle.js` (pure, tested), `vendor/maplibre/` (6.21.0, ESM + module worker),
  `app.js` integration, `app.css`/`tokens.css` route section, 79 strings × 3 languages.
- **Engine changes:** `priceFerries` takes a discount fallback order (D-057); geocoder hides
  matrikkel addresses (D-061) and exports its error codes; `controls.js` sliders can switch to a
  "From route" node and back.
- **Decisions:** D-052, D-053 confirmed; D-054 to D-064 proposed. **Assumptions:** A-23 revised,
  A-25 to A-27. **Tests:** 403 pass, 5 TODO, offline.
- **Browser checks** (headless Chromium with WebGL via Xvfb + SwiftShader, live services):
  - Trondheim → Oslo: 3 routes, prices after ~1 s, traces done by ~6 s; hero = receipt = selected
    card; router requests ≥ 1.1 s apart (5 requests one way, 9 with return).
  - Return on: Back tab prices the reverse route; distance hint "Average of 494 km out and 493 km back".
  - AutoPASS tick: tolls 655 → 524 kr (both ways), 0 new requests, remembered.
  - Theme, language (nb) and currency (EUR) switches with a route on screen: map, cards and
    selection survive, 0 new requests, no console errors.
  - Stavanger → Bergen at 375 px: ferries priced and tagged; markers readable after D-064.
  - No WebGL: the map says so and the cards still work. A shared link reproduces route and total.

**Open, for R4 and later:**
- Daniel's review of D-054 to D-064 (all proposed) and of the look on a real phone.
- Data: Dal–Boksrud has no price, so every Trondheim–Oslo route carries "price unknown" (D-053);
  Boksrud–Minnesund is priced 0 (R1 data questions).
- OSM asks for a link on its attribution; ours is plain text (D-034). Could become a link.
- R4: METHODS/SOURCES/README polish, release note.

---

# Phase R3 plan (as approved 2026-12-04)

### Context
R0 (data), R1 (pure pricing engine) and R2 (network layer in `src/route/`) are done; the page still
takes tolls/ferries by hand. R3 puts the route planner into the calculator: From/To with
autocomplete, a departure time, AutoPASS tick box, alternatives on a custom-styled map with toll and
ferry markers, route cards that each show the full trip cost, and the chosen route filling distance,
tolls and ferries. All text en/nb/es. Built on `planTrip`, `reprice(plan, data, priceOpts)` (note:
data is the 2nd argument; the R2 contract text in ROUTE_PLAN is wrong and gets fixed),
`createGeocoder`/`createAutocomplete`, `createValhalla({queue: createQueue()})`, `loadRouteDataOnce`.

**Daniel's answers this session (log as `confirmed`):**
- Route first: From/To sit at the top of the Trip group on first visit. No "route / by hand" switch:
  sliders below stay editable, the route's × clears back to hand-entered values.
- Desktop map sits in the left column inside Trip (≈340 px high); result panel stays sticky right.
  Phones: ≈260 px strip with an expand-to-full-screen button.
- A card's Tolls/Ferries total also carries the "price unknown" tag when an item was left out of it
  (extends D-050).

### Conflicts found in existing code (fixed in step 0)
1. `renderAll()` wipes `#controls` on every language/currency change → the route block is one
   persistent element owned by `route.js`, re-inserted by `renderControls`; the map node moves with it.
2. `slider()` decides once whether it has a badge (`controls.js:66`, `example` kind) → build badge,
   reset and notch always, show/hide per repaint; reset calls `onChange(key, v, {reset:true})`;
   add `setHint()` to `slider()` and `toggle()`.
3. `backDeparture` (`plan.js:28`) uses `out[0]` → the UI passes
   `returnDeparture = departure + selectedOut.durationS` itself in "on arrival" mode.
4. `priceFerries` falls back to full price when the chosen discount isn't offered → accept an array,
   order `[agreement, 'tag10', 'none']` (Moss–Horten, private50 + tag → 273.6 not 304).
5. Valhalla cache hits ignore the abort signal → UI-side plan id; stale snapshots dropped.
6. Error code lists not exported → export `ROUTE_ERROR_CODES` (`http.js`), `GEO_ERROR_CODES` (`geocode.js`).
7. Matrikkel addresses ("115/66") rank like real ones → hidden in search unless the query looks
   like gnr/bnr; last in `reverse()`.
8. Theme button fires no event → dispatch `tripcost:theme`.
9. Copy now wrong: `group.extras.desc` ("Entered by hand for now"), return-switch hint in route mode.

### Design
- **Trip group top:** From / To comboboxes (ARIA 1.2 combobox, keyboard, live result count), swap,
  clear (×). Once both are set: departure (`datetime-local`, default now rounded up to 15 min),
  return switch (existing `roundTrip`) + way-back choice "On arrival | Pick a time", "I have an AutoPASS
  tag" tick box (unticked, `localStorage tripcost.autopass`), and under it, only while ticked, a ferry
  agreement select: none / private 50 % / business 40 % / Moss–Horten 30 % (`tripcost.ferryAgreement`).
  Before both places are set the map area is a quiet placeholder; MapLibre and route data are
  imported on first focus of From/To (head start, D-049 spirit), never for a visitor who doesn't touch them.
- **Times** are Norwegian clock time (Europe/Oslo, DST-safe), note shown only if the browser zone differs.
- **Out | Back tabs** (only with return): alternatives picked per direction; map and cards follow the
  tab. Each card: via-road names, km, duration, Tolls and Ferries sums (with tags), and its full trip
  cost = `compute()` of this alt + the selected alt of the other direction. Selected card expands an
  itemised list sorted along the route: toll (time, name, price, tags estimate / price unknown /
  price list ended, hour-rule note), ferry (name, price, tags, free), "possible toll not identified"
  warnings (D-046). While `gantryCheck` is pending: quiet "Refining times…". Timing type and
  `unavailable` are not shown.
- **Fill:** selected route sets `distanceKm`, `tolls`, `ferries` with a "From route" badge (new
  badge kind `route`). Return: `distanceKm = (outKm+backKm)/2` with roundTrip on, so `compute().km`
  is exactly out+back and `compute()` stays unchanged; hint "Average of 494 km out and 496 km back"
  when they differ ≥0.5 km. Tolls/ferries = out + back. A field typed over joins `state.own` and stays
  until its reset button; clearing the route restores the pre-route values.
- **Receipt:** indented Tolls / Ferries / Parking sub-rows under extras when extras > 0 (both modes).
  Share card footer gains "Trondheim → Oslo" (capped ~48 chars).
- **Map (D-031/D-034):** `mapstyle.js` builds the style in code on OpenFreeMap's `openmaptiles`
  source (positron-like layer set, quiet greys, light + dark from `--map-*` tokens; labels in the
  tiles' Noto Sans, the only glyphs offered). Alternatives grey, selected ink with casing, ferry legs
  dashed. DOM markers in Barlow, tabular figures: toll price at passing time (extras colour, dashed if
  uncertain), ferries, warning markers at unmatched gantries — selected route only. Draggable
  From/To pins route from the dragged point (A-23); label from `reverse()`. Click a grey line to
  select. `cooperativeGestures` so the page scrolls on phones. Theme follows OS + `data-theme`
  (`setStyle(…, {diff:true})`, overlays kept). One attribution line:
  "OpenFreeMap © OpenMapTiles · Data © OpenStreetMap · Statens vegvesen NLOD · Kartverket".
  No WebGL → `map-unavailable` message, cards still work.
- **URL:** `from=lat,lon,label`, `to=…` (5 dp), `alt=idx:km`, `balt=idx:km`, `dep=YYYY-MM-DDTHH:mm`,
  `ret=arrive|time`, `tag=0|1`, `fdisc=…`, `own=distanceKm,tolls`. URL wins for that view but never
  overwrites stored preferences. A shared link plans once; stored alt matched by index if km within
  max(0.5 km, 1 %), else closest within tolerance, else route 1 + visible note "the shared route has
  changed". `distanceKm`/`tolls`/`ferries` stay in the URL, so a link still shows its numbers offline.
- **Errors:** one localised message per code + "Try again"; `aborted` never shown; own codes `data`
  and `map-unavailable`; way back failing keeps the way out with a message; manual inputs always work (A-24).

### Contracts (written into ROUTE_PLAN "Phase R3 plan" before agents start)
- `src/ui/routeview.js` (pure, Node-tested): `ROUTE_KEYS`, `AGREEMENTS`, `osloWallToDate`,
  `dateToOsloWall`, `defaultDeparture`, `encodePlace/decodePlace`, `encodeAlt/decodeAlt`, `pickAlt`,
  `readRouteQuery/writeRouteQuery`, `discountChain`, `priceOptsFor`, `fillValues`, `items(alt)`,
  `cardModel`, `viaNames`, `mapView`, `errorKey`, `isMatrikkel`.
- `src/ui/mapstyle.js` (pure): `ATTRIBUTION`, `TILES`, `FONTS`, `PALETTE{light,dark}`,
  `overlayData(lines)`, `buildStyle(theme, overlays)` — same layer ids in both themes.
- `src/ui/map.js` (DOM): `effectiveTheme()`, `createMap(container, {labels, onSelect, onDrag})` →
  `{show(view,{fit}), select(idx), setLabels, resize, destroy}`; lazy-imports `vendor/maplibre/`.
- `src/ui/route.js` (DOM): `createRoute({car, getValues, onFill, onChange})` →
  `{el, relabel, readQuery, writeQuery, setRoundTrip, valuesChanged, active, title}`; owns geocoder,
  valhalla, data loader, plan + plan id, selection, times, tag/agreement storage.
- DOM class contract for the design agent: `.route .place[data-end] .combo .combo-list .combo-opt
  .route-swap .route-when .route-opts .check .route-msg[data-tone] .map-wrap(.full) .map-expand
  .route-dirs .route-cards .route-card[aria-checked] .rc-items .rc-item[data-kind] .tag[data-tag]
  .mk-toll .mk-ferry .mk-warn .mk-pin[data-uncertain|data-muted]`.

### Work order
**0. Me, first (one commit each):** contracts in ROUTE_PLAN; `format.js` `clock`, `weekdayClock`,
`duration`; error-code exports; matrikkel handling + tests; ferry discount fallback + tests
(`route-ferries`); `controls.js` badge/reset/`setHint` changes; full i18n key list as stubs in en.

**1. Three agents in parallel, disjoint files:**
- **Design agent** (uses the `frontend-design` skill): `DESIGN.md` route section (map style, cards,
  markers, mobile), `src/ui/app.css` route section, `src/ui/tokens.css` `--map-*` + marker tokens
  (delivers the map palette first; CVD/contrast check like the data colours).
- **Map agent:** `vendor/maplibre/` (maplibre-gl 6.21.0 `.mjs`, CSS, LICENSE, VERSION note; check
  whether the ESM build needs a worker URL and that `.mjs` is served as JS by Pages and
  `http.server`), `src/ui/mapstyle.js`, `src/ui/map.js`, `tests/mapstyle.test.js`.
- **Route UI agent:** `src/ui/routeview.js`, `src/ui/route.js`, `src/i18n/{en,nb,es}.json` (all
  keys: route.*, map.*, tag.*, kind.route, dur.*, rewritten group.extras.desc), `tests/route-ui.test.js`
  (includes existence checks for variable-part keys the literal-key test can't see).

**2.** Map agent second pass: `PALETTE` synced with the design tokens (test compares them).

**3. Me:** `app.js` (`state.own`, `routeNodes`, `onFill`, route URL keys, receipt sub-rows, share
footer, `tripcost:theme` event, init order readUrl → createRoute → setLang → route.readQuery),
`index.html`; review the agents' work; browser checks; docs. Commits per logical step on `main`, then push (Pages redeploys).

### Docs and decisions
- DECISIONS (new entries): Daniel's three answers as `confirmed` (route first, no switch, map in Trip;
  card-total tag). `proposed`: "From route" badge + override rules; return distance as average;
  per-direction selection, "on arrival" follows selected way out; ferry agreement select + fallback
  order (resolves D-051's open point); URL format + changed-route note; Norwegian clock time; map
  interaction (style in code, Noto labels, Barlow DOM markers, cooperative gestures, draggable pins);
  matrikkel hidden; receipt itemised + share footer; stale-update guard.
- CLAUDE.md "Decided by Daniel": add the confirmed ones with their ids.
- ASSUMPTIONS: A-25 routes through Sweden/Finland priced for Norwegian tolls/ferries only; A-26 same
  fuel consumption on every alternative; A-27 stored alternative identified by index + km.
- ROUTE_PLAN "Phase R3: done" + plan as approved; fix the `reprice` signature; BACKLOG B-06; README
  attribution row for MapLibre (BSD-3) and OpenFreeMap; `node scripts/sources.mjs` if `data/` changes.

### Verification
- `node --test`: everything existing passes, plus `route-ui` (URL round trips incl. commas/"Ålesund",
  `pickAlt`, Oslo time across 2026-03-29 and 2026-10-25 independent of TZ, `fillValues` km = out+back,
  items/tags on Stavanger–Bergen, unknown never 0, selected card = big total, `viaNames` separates the
  Trondheim–Oslo alternatives, every key exists in en/nb/es), `mapstyle` (same layers both themes,
  Noto only, palette = tokens, exact attribution), ferry fallback, matrikkel filtering.
- Browser (`python3 -m http.server 8765`), checked by me with screenshots:
  1. Trondheim → Oslo: 3 routes, "refining" then final prices.
  2. 07:30 vs 11:00 changes the Oslo/Trondheim ring prices.
  3. Return: Back tab prices the reverse route; "on arrival" follows the selected way out.
  4. Bergen → Stavanger ferries with tags; Moss–Horten agreement fallback.
  5. AutoPASS tick reprices with zero requests, survives reload, writes `tag=1`.
  6. Router blocked: message, sliders still work; shared link offline shows its numbers.
  7. Network: router requests ≥1.1 s apart; no map/data download if From/To never focused.
  8. en/nb/es switch with a route showing: map, inputs, selection survive.
  9. Light/dark/theme button: map restyles, routes kept.
  10. 375 px: cards fit, full-screen map opens/closes, page scroll not captured, pins drag.
  11. Keyboard only + screen-reader announcements; shared link reproduces route and total.

### Detailed contracts (agents build against these)
```js
// src/ui/routeview.js — pure: no DOM, no fetch. Imports src/model/cost.js and format.js only for numbers.
export const ROUTE_KEYS = ['distanceKm', 'tolls', 'ferries'];
export const AGREEMENTS = ['none', 'private50', 'company40', 'agreement30'];   // ferry agreement select
export const TAGS = ['estimate', 'unknown', 'ended'];                          // D-050 item tags
export function osloWallToDate(s /* 'YYYY-MM-DDTHH:mm', Oslo clock */) -> Date  // DST-safe, any host TZ
export function dateToOsloWall(d) -> 'YYYY-MM-DDTHH:mm'
export function defaultDeparture(now = new Date()) -> string                   // rounded UP to 15 min, Oslo
export function encodePlace({ lat, lon, label }) -> 'lat,lon,label' (5 dp);  decodePlace(s) -> Place|null
export function encodeAlt({ idx, km }) -> 'idx:km';  decodeAlt(s) -> { idx, km }|null
export function pickAlt(alts, wanted) -> { idx, matched }   // same idx if km within max(0.5 km, 1 %), else closest within, else 0 + matched:false
export function readRouteQuery(URLSearchParams) -> RouteUrl|null;  writeRouteQuery(URLSearchParams, RouteUrl|null)
//   RouteUrl = { from, to, dep, ret: 'arrive'|wallString, alt, balt, tag: boolean|null, fdisc: string|null, own: string[] }
export function discountChain({ tag, agreement }) -> string[]   // tag off: ['none']; tag on: [agreement?, 'tag10', 'none']
export function priceOptsFor({ car, dep, ret, tag, agreement }, outAlt) -> PriceOpts
//   { departure, returnDeparture (= departure + outAlt.route.durationS when ret==='arrive'), fuel: car.fuel,
//     tag, ferryDiscount: discountChain(..), lengthM: car.lengthM.value }
export function fillValues(plan, sel /* {out, back} */, roundTrip) -> { distanceKm, tolls, ferries, legs: { outKm, backKm|null } }
//   roundTrip && back: distanceKm = (outKm+backKm)/2; tolls/ferries = out + back. Else the out route alone.
export function items(alt) -> Item[]   // tolls + ferries + 'possible toll' warnings, sorted by alongM
//   Item = { kind: 'toll'|'ferry'|'warning', name, time: Date|null, price: number|null, counted: boolean,
//            tags: ('estimate'|'unknown'|'ended')[], note: 'hour-rule'|'free'|null, lonlat: [lon,lat], alongM }
export function sumTags(alt) -> { tolls: tags[], ferries: tags[] }  // 'unknown' when an item was left out of that sum (D-053)
export function cardModel(alt, { otherAlt, values, roundTrip }) -> { idx, dir, via: string[], km, durationS,
          tolls, ferries, tags, total /* compute().marginal for this alt + otherAlt */, refining, selected }
export function viaNames(alts) -> string[][]   // road names that tell the alternatives apart (from trip maneuvers)
export function mapView(plan, dir, sel) -> MapView
export function errorKey(err) -> 'route.err.<code>'   // unknown codes -> 'route.err.unavailable'; aborted -> null

// src/ui/mapstyle.js — pure
export const ATTRIBUTION = 'OpenFreeMap © OpenMapTiles · Data © OpenStreetMap · Statens vegvesen NLOD · Kartverket';
export const TILES = { url: 'https://tiles.openfreemap.org/planet', glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf' };
export const FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'];
export const PALETTE = { light: {...}, dark: {...} };      // mirrors tokens.css --map-* (a test compares)
export function overlayData(lines) -> { routes: FeatureCollection, ferries: FeatureCollection }
export function buildStyle(theme, overlays = overlayData([])) -> StyleSpecification
//   same layer ids/order in both themes; tc-routes-alt, tc-routes-casing, tc-routes-sel, tc-ferries below the first symbol layer

// src/ui/map.js — DOM, lazy-imports vendor/maplibre/
export function effectiveTheme() -> 'light'|'dark'       // data-theme override, else OS
export async function createMap(container, { labels, onSelect(idx), onDrag(end: 'from'|'to', { lon, lat }) }) -> MapApi
//   rejects { code: 'map-unavailable' } without WebGL; listens to matchMedia + document 'tripcost:theme'
MapApi = { show(view, { fit = true }), select(idx), setLabels(labels), resize(), destroy() }
MapView = { lines: [{ idx, coords, ferries: [[fromIdx, toIdx]], selected }],
            markers: [{ kind: 'toll'|'ferry'|'warning', lonlat, text, title, uncertain, muted }],
            from: Place|null, to: Place|null }

// src/ui/route.js — DOM
export function createRoute({ car, getValues, onFill, onChange }) -> RouteApi
//   onFill(fill|null): fill = fillValues(..) for the current selection; null = route cleared
//   onChange(): route state changed, app rewrites the URL
RouteApi = { el, relabel(), readQuery(q), writeQuery(q), setRoundTrip(on), valuesChanged(), active(), title() }
```
