# Route planner with automatic tolls & ferries: plan

Planned 2026-12-04. Decisions: D-030 to D-036 in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-06.
Each phase below is its own session; agents when Plan Mode finds them useful (D-093). Update this file as phases finish.

## Status (2026-12-11)

Status: R0–R3 done (R3 = map + route UI, 2026-12-05). Results and the plans as approved:
`docs/_archive/route-R0-R3.md`.
Next: R4 Release (see "Phases" below) and the open items here.
Europe-wide routes (2026-12-11): phases E1–E5 done; finished plan in `docs/_archive/europe-E1-E5.md`.

**Open, for R4 and later:**
- Daniel's review of D-054 to D-064 (all proposed) and of the look on a real phone.
- Data: Dal–Boksrud has no price, so every Trondheim–Oslo route carries "price unknown" (D-053);
  Boksrud–Minnesund is priced 0 (R1 data questions).
- OSM asks for a link on its attribution; ours is plain text (D-034). Could become a link.
- R4: METHODS/SOURCES/README polish, release note.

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

## Phases (R0–R3 ran as Plan Mode sessions with agents; from R4 on, D-093)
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
