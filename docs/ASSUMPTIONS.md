# Assumptions register

Every number in the calculator that is NOT measured by Daniel or taken from an official source is
listed here: what was assumed, why, how much it matters, and exactly how to replace it. The ids
(`[A-01]` …) also appear in the `source.text` of the data value, and `tests/assumptions.test.js`
fails if a data file cites an id that is missing here, or an Assumption/Placeholder value cites none.

To fix one: change the value in the named file, set `source.kind` to `owner` (or `official`, with
a link) when it is no longer a guess, set the status here to `resolved` with the date, and run
`node --test`.

| id | status |
|---|---|
| A-01 tyre life | open |
| A-02 same tyre life in summer and winter | open, deferred to Phase 2 (D-022) |
| A-03 insurance includes trafikkforsikringsavgift | open |
| A-04 km per year | open |
| A-05 depreciation | open |
| A-06 other fixed costs | open |
| A-07 wear placeholder | resolved 2026-12-05: replaced by the reference car's component table (W4) |
| A-08 national average fuel price | accepted limitation |
| A-09 one consumption figure per season | superseded 2026-12-05 by A-28 (no season switch, D-067) |
| A-10 tyre ageing not modelled | open, Phase 2 |
| A-11 EUR exchange rate of one day | accepted limitation (D-160) |
| A-12 NVDB toll prices outside the city tables | accepted limitation, route planner (D-032) |
| A-13 monthly toll caps not applied | accepted limitation, route planner |
| A-14 ferries outside AutoPASS missing | open, route planner |
| A-15 toll charged direction derived from geometry | open, route planner (D-037) |
| A-16 ferry price data has no stated licence | open, permission requested (D-033) |
| A-17 20 % tag discount at stations without a city table | accepted limitation, route planner (D-040) |
| A-18 some local toll rules not modelled | accepted limitation, route planner |
| A-19 passing time from Valhalla's free-flow edge times | accepted limitation, route planner (D-045) |
| A-20 car length (ferry vehicle class) | open |
| A-21 OpenStreetMap toll gantries can be stale or missing | accepted limitation, route planner (D-046) |
| A-22 no traffic: free-flow travel times | accepted limitation, route planner |
| A-23 a searched place is joined to the nearest road | accepted limitation, route planner |
| A-24 the free routing server can be down | accepted limitation, route planner (D-030, D-044) |
| A-25 only Norwegian tolls and ferries priced; one fuel price for the whole trip | accepted limitation, route planner (D-098), see B-08 |
| A-26 fuel use is the same on every alternative route | open, Phase 2+ |
| A-27 a shared route is found again by its index and distance | accepted limitation, route planner (D-059) |
| A-28 one year-round consumption figure for the reference car | open (D-067) |
| A-29 reference-car intervals from the owner's service log | resolved 2026-12-05: intervals now cited from VW-based sources (W4) |
| A-30 one general Norwegian workshop rate | open (D-090) |
| A-31 reference-car wear lives, labour times and price bounds | open (W4, D-087) |
| A-32 km items with a time limit counted per km | open (D-082) |
| A-33 places abroad come from OpenStreetMap (Photon), inside a fixed box | accepted limitation, route planner (D-096) |
| A-34 a looked-up or picked fuel car uses its official consumption + 15 % | open (D-116) |
| A-35 a car with no official fuel figure uses the reference car's (tagged); wear and tyres from its archetype since V5 | open, narrowed 2026-12-16 (D-122, D-134) |
| A-36 an electric car's usable battery energy is the same in summer and winter | open (D-115, V2 checks) |
| A-37 electricity is priced where it is charged; PHEVs never fast-charge | open (D-107, D-110, D-115) |
| A-38 home charging costs the national average household price after support | open (D-117) |
| A-39 fast charging costs the median drop-in price of six large operators | open (D-117) |
| A-40 a BEV leaves home 100 % charged and fast-charges from 15 % | open (D-118) |
| A-41 a plug-in hybrid charged "sometimes" leaves with 55 % of a full battery | open (D-117) |
| A-42 electric consumption = official × 1.05 summer / × 1.35 winter | open (D-118) |
| A-43 a plug-in hybrid's empty-battery figure is backed out of its weighted figure | open (D-118) |
| A-44 a plug-in hybrid's battery-only kWh/100 km is backed out of its weighted figure | open (V3) |
| A-45 a catalogue version's figures are the medians of its registered cars, from the Dutch register | open (D-119) |
| A-46 a plate reply's plain electric figures are NEDC unless its method says WLTP | open (D-120) |
| A-47 kerb-mass bands and the fallback band for a car without a mass | open (D-122) |
| A-48 a representative car's figures stand for its band (typical, at least ±25 %) | open (D-127) |
| A-49 an electric car's tyre set lasts 33,300 km | open (D-125) |
| A-50 regenerative braking stretches brake intervals halfway to 1/friction share | open (D-124) |
| A-51 a round trip's way back uses the way out's season | accepted limitation (D-131) |
| A-52 sailing costs only the ticket; the sea km are the router's ferry line | accepted limitation (D-145) |
| A-53 a return trip's tolls run on one clock; a card's way back follows its own way out | open (D-146) |
| A-54 a return trip without its way back counts the way out's km twice, its fees once | accepted limitation (D-148) |
| A-55 a shared link spots a street address by its house number | accepted limitation (D-150) |
| A-57 a car's value from its Dutch list price and age | open (D-165) |
| A-58 yearly loss in value: the 2014–2025 average, at about 15,000 km a year | open (D-165) |

---

### A-01 Tyre life: 40,000 km per set (bounds 25,000–55,000)
- **Where:** `data/cars/passat_b6_bkc.json` → `tyres.setLifeKm`
- **Why assumed:** Daniel doesn't know how long a set lasts (2026-12-04). The price, 6,000 NOK per
  set, is his confirmed figure.
- **Impact:** tyres/km = 6,000 ÷ life → 0.15 NOK/km at 40,000 km, 0.24 at 25,000, 0.11 at 55,000.
  Small next to fuel (~1.55 NOK/km), so low priority.
- **How to fix:** at the next tyre change, note km fitted and km removed per set (tread at legal
  minimum: 1.6 mm summer, 3 mm winter in Norway). Better still, record tread depth once a season
  and extrapolate. Put the result in `setLifeKm` (kind `owner`).

### A-02 Summer and winter sets assumed to last equally long
- **Where:** same field; the model has one `setLifeKm` for all sets.
- **Why assumed:** Daniel expects winter tyres (especially studded) to wear faster, but splitting by
  tyre type is a Phase 2 feature (CLAUDE.md, confirmed as deferred in D-022).
- **Impact:** if winter sets wear faster, the true tyre cost is higher in winter and lower in summer;
  the yearly average is roughly right if 40,000 km is the average life.
- **How to fix (Phase 2):** give each tyre type its own `setPrice`/`setLifeKm` under `tyres` and let the
  season switch (D-019) pick the set: summer / piggfri / piggdekk. The model function
  `tyresPerKm` stays the same; only the defaults change.

### A-03 Insurance (8,000 NOK/yr) assumed to include trafikkforsikringsavgift
- **Where:** `ownership.insurancePerYear`
- **Why assumed:** in Norway the road-traffic insurance tax is collected together with the premium,
  but Daniel hasn't confirmed his 8,000 includes it.
- **Impact:** if it is NOT included, ownership cost is understated by that tax for the year.
- **How to fix:** check the insurance invoice; if the tax is separate, add it to
  `insurancePerYear` or as its own item.

### A-04 Km per year: 13,500 (odometer data says ~12,600)
- **Where:** `ownership.annualKm`
- **Why assumed:** 13,500 is the figure in Daniel's Passat notes; the odometer span 163,000 km
  (15 Feb 2025) → 185,060 km (15 Nov 2026) gives ~12,600 km/yr. Not yet resolved.
- **Impact:** only the "including ownership" figure, and only for the reference car (old links): a
  picked or looked-up car starts with km per year empty (D-137). 12,600 instead of 13,500 raises
  ownership/km by ~7%.
- **How to fix:** Daniel picks one; or compute from the latest odometer reading each year.

### A-05 Depreciation: 1,000 NOK/yr (bounds 0–3,000)
- **Where:** `ownership.depreciationPerYear`
- **Why assumed:** Daniel bought the car for 34,000 NOK, keeps it long term and asked for "very,
  very little" depreciation. 1,000 NOK/yr is a placeholder in that spirit, not a market estimate.
- **Impact:** small (0.07 NOK/km).
- **How to fix:** compare current market value (finn.no listings of similar B6 1.9 TDI Variants by
  year and km) with the purchase price and the scrap value; divide the expected loss by the years
  you plan to keep the car.

### A-06 Other fixed costs: 1,500 NOK/yr (bounds 1,000–3,000)
- **Where:** `ownership.otherPerYear`
- **Why assumed:** Daniel's rough estimate (2026-12-04) for EU-kontroll (every 2nd year), parking,
  washing and the yearly rust spraying, not itemised. The bounds are Claude's: the lower end is below
  his estimate, while the upper end allows for spray products and a more expensive EU-kontroll year.
- **Impact:** small (0.11 NOK/km).
- **How to fix:** log the real costs in the Passat project's `costs.csv` for a year and sum them.

### A-07 Wear & maintenance: placeholder 0.50 NOK/km parts + 0.3 labour h per 1,000 km
- **Where:** `wear.interim` (both fields)
- **Why assumed:** the per-item wear estimate is a separate, larger task (D-006, D-013). Until it is
  done these are stand-ins, labelled Placeholder in the UI (D-021). They are NOT an estimate.
- **Impact:** large. At workshop rate it is 0.89 NOK/km, a third of the trip cost, and the main
  reason the "likely" range is wide.
- **How to fix:** the wear study fills `wear.items` with one row per job (parts cost, labour
  hours, interval km, sources), using the Passat project's `service_log.csv` (see CLAUDE.md) for this car's actual
  history. The skeleton is in place (2026-12-05: 14 items from the owner's log, parts and labour
  hours still `missing`). As soon as every item has its values the table is "complete", the model
  uses it (D-080) and the placeholder disappears; until then the UI tags wear as a placeholder.

### A-08 Fuel price is a national monthly average
- **Where:** `data/countries/no.json` → `fuelPrice.diesel` and `fuelPrice.petrol95` (SSB table 09654; the month is in `source.date`)
- **Why:** the best official, citable figure; local and day-to-day prices differ by a few NOK.
- **Impact:** the user can always set the pump price; the default only needs to be close.
- **How it updates:** by itself, every Monday afternoon (`.github/workflows/refresh-prices.yml`, D-160); SSB publishes
  a month about three weeks after it ends, so the price moves once a month. A failure or a value outside `LIMITS`
  (`scripts/build-prices.mjs`) keeps the last price and opens an issue. By hand: `npm run data:prices`, then
  `node scripts/refresh.mjs sources` and `node scripts/pages.mjs`.

### A-09 One consumption figure per season
- **Status:** superseded 2026-12-05. The season switch is gone (D-067); the single year-round figure
  is A-28. Daniel's two figures stay in `context.consumptionSummer` / `consumptionWinter`.
- **Where (was):** `consumption.summer` / `consumption.winter` (Daniel's own: 5.7 / 6.5 L/100 km)
- **Why:** speed, load, mountain driving and towing all change consumption; Phase 1 leaves that to
  the slider.
- **How to fix (later):** add presets or multipliers (towing, roof box, motorway vs mixed), each
  with its own source. Roof box is already a Phase 2 item.

### A-10 Tyre ageing not modelled
- **Why:** rubber hardens with age, so a low-mileage set may need replacing on age, not tread.
  With three sets in rotation, each set covers only part of the year's km.
- **Impact:** if sets are retired on age, the real cost/km is higher than price ÷ km.
- **How to fix (Phase 2):** tyre cost per km = price ÷ min(life km, max age × km per year on that set).

### A-11 EUR exchange rate: Norges Bank's rate of one day
- **Where:** `data/countries/no.json` → `exchangeRates.EUR` (the day is in `source.date`)
- **Why assumed:** Daniel asked for a NOK/EUR switch using the current rate (2026-12-04).
  The rate is Norges Bank's official daily rate (spot, ECB concertation 14:15 CET), fetched from its
  open API. The page states the rate and its date whenever EUR is shown.
- **Impact:** every amount shown in EUR drifts with the exchange rate. EUR/NOK moves about
  ±1–3% in a typical month, and every euro figure is off by the same percentage. NOK figures are
  unaffected: all calculations run in NOK.
- **How it updates:** by itself every Monday, or by hand, as A-08 (D-160). So the rate is at most about a week old
  while the refresh works.

### A-12 Toll prices outside the five city tables come from NVDB as they are
- **Where:** `data/tolls/stations.json` (built from NVDB object type 45 by `scripts/build-tolls.mjs`).
- **Why:** NVDB is the only open, national, machine-readable source of toll stations and prices. The
  five big city rings (Oslo, Bergen, Trondheim, Nord-Jæren, Kristiansand) have their own sourced
  tables in `data/tolls/projects/` because NVDB was out of date there and has no fuel-type split.
- **Impact:** elsewhere a price can lag an operator's change by weeks to months, and fuel-type,
  EV and AutoPASS-tag rules of smaller projects are not modelled. Such prices are labelled
  "estimate" in the route planner (D-032).
- **How to fix:** add a project table for any project whose price page differs from NVDB
  (`docs/data-reports/tolls.md` lists the projects); the weekly refresh keeps NVDB prices current.

### A-13 Monthly toll caps are not applied
- **Where:** route-planner toll pricing; caps are stored in the city tables for information only.
- **Why:** a single trip can't know how many passings the driver already made this month.
- **Impact:** for commuters near a cap the trip's real marginal toll can be 0; for an occasional
  trip there is no effect.
- **How to fix:** an optional "already at the monthly cap" switch per project.

### A-14 Ferries outside the AutoPASS price list are missing (except Moss–Horten)
- **Where:** `data/ferries/crossings.json`, `data/ferries/manual.json`.
- **Why:** the AutoPASS list covers state ferries and the counties using the AutoPASS regulation.
  Moss–Horten is entered by hand from Bastø Fosen's price page.
- **Impact:** a route over another ferry shows "price unknown" for it, never 0.
- **How to fix:** add each missing crossing to `data/ferries/manual.json` with its official source;
  `docs/data-reports/ferries.md` lists ferry routes with no price.

### A-15 Toll charged direction is derived from road geometry
- **Where:** `data/tolls/stations.json` → `direction.chargedHeading` (D-037).
- **Why:** NVDB stores one-way stations as "with/against metering", not as a compass direction, so
  the heading is computed from the road link at the station: the link's heading at the station,
  flipped when the road's metering runs against the link (ramps and side facilities use their own
  metering, not the main road's), flipped again for "Mot metrering". Where the station name gives
  a compass direction ("Nordgående") and the result is more than 90° off, the name wins (only
  Kroppan bru, 2026-12-04). Checks on the 2026-12-04 build: 137 of 144 lane numbers agree, 50 of 50
  compass names, 207 of 207 within 45° of rutepris.
- **Impact:** a wrong heading charges a one-way station in the wrong direction. Stations that can't
  be resolved are treated as two-way (charged both ways, so the cost errs high, not low).
- **How to fix:** `docs/data-reports/tolls.md` lists unresolved stations and disagreements with an
  independent source (rutepris); correct them in the build script's override list.

### A-16 Ferry price data is copied from autopassferje.no, which states no licence
- **Where:** `data/ferries/crossings.json` → `source.prices`.
- **Why:** it is the only per-crossing, per-vehicle-class price list (D-033). The prices are public
  facts; reuse permission was requested from Statens vegvesen / AutoPASS.
- **Impact:** if permission is refused, the data must be replaced (e.g. by the regulation's price
  zones, entered by hand).
- **How to fix:** record the answer here and in D-033's follow-up decision.

### A-18 Some local toll rules are not modelled
- **Where:** `src/model/route/tolls.js`.
- **What:** Trondheim's Tverrforbindelsen (no charge at Nydalsbrua after a paid Bøckmans veg or
  Tonstad passing, agreement holders only) and the Moholt rule (both Moholt stations in a row count
  once); vehicles over 3,500 kg (takstgruppe 2); monthly caps (A-13).
- **Impact:** only short local trips in Trondheim can be overcharged by one passing (8.96–22 kr);
  long trips are unaffected. Heavy vehicles are outside the calculator's scope.
- **How to fix:** encode the rules from `data/tolls/projects/trondheim.json` → `hourRule.specialRules`
  as data-driven exceptions in `priceTolls`, with tests.

### A-19 Time of passing comes from Valhalla's per-edge times
- **Where:** `src/model/route/trace.js` → `applyTrace` (`cumS`); fallback `src/model/route/normalize.js`.
- **Why:** the time at a toll station decides rush prices and the hour rule. Since R2 it is the
  router's own cumulative time at every road edge, spread by length within that edge (D-045). When
  the trace is missing or fails its checks, each maneuver's time is spread over its vertices
  instead.
- **Impact:** with edge times, the error within an edge is seconds. The maneuver fallback was
  measured on the 23 reference trips at up to 3 min off at toll stations (Oslo inbound −186 s),
  enough to cross a rush-window edge. The fallback is used only when the trace fails (1 of 23
  trips). Traffic is not known at all (A-22). A route that leaves Norway (D-097) is traced only
  inside Norway; that partial trace feeds the gantry check, but the whole route keeps the maneuver
  timing, so its Norwegian toll times can be a minute or two off (up to the 3 min above).
- **How to fix:** nothing further for the fallback. For routes that leave Norway: apply the partial
  trace's edge times to its own runs, anchored at the maneuver time where each run starts; see A-22
  for traffic.

### A-20 Car length 4.774 m (bounds 4.774–4.82 m), for the ferry vehicle class
- **Where:** `data/cars/passat_b6_bkc.json` → `lengthM`.
- **Why assumed:** Daniel's Passat file has no length, and VW's own spec sheet wasn't found. The value
  is the published length of the 2006 Passat B6 Variant 1.9 TDI (cars-data.com); vehiclesizes.com
  gives up to 4.82 m.
- **Impact:** none on prices as long as the car stays at or below 6.00 m (AutoPASS class AP1). A
  towbar-mounted bike rack or a trailer can push it over: a trailer is not modelled (a car with a
  trailer pays 2× or 3× AP1, AutoPASS-regulativ §3.3).
- **How to fix:** Daniel measures the car or copies the length from the registration document
  (vognkort), sets `source.kind` to `owner`.

### A-17 Stations without a city table: 20 % tag discount, fuel and EV rules simplified
- **Where:** `src/model/route/tolls.js` → `NVDB_TAG_DISCOUNT`, NVDB-priced passings.
- **Source:** Statens vegvesen, "Takstretningslinjer for bompengeprosjekt på offentlig veg" (Feb 2025),
  §11: "Brikkerabatt: Det gis 20 prosent rabatt for kjøretøy i takstgruppe 1."
  https://www.autopass.no/siteassets/filer-og-vedlegg/04.-takstretningslinjene/takstretninglinjer-for-bompengeprosjekt-pa-offentlig-veg---februar-2025.pdf
- **Simplified:** projects that deviate from the guideline are only right if they have a city table.
  EVs and hydrogen cars pay NVDB's EV price where it exists (5 stations); elsewhere, with a tag,
  the ordinary price × 0.8 × 0.7, the guideline's least zero-emission discount (§11: "Det gis
  30-100 prosent rabatt i takstgruppe 1, hvor rabatten gis etter fratrekk av brikkerabatt"; D-132),
  and without a tag the ordinary price (§11: every discount needs a tag). Both are upper bounds and
  the passing is flagged: a project may give more than 30 %. NVDB's one small-car price is the
  diesel price where a project differentiates by fuel (e.g. Oslo 42 vs petrol 38), so petrol cars
  can be overcharged at fuel-differentiated stations without a city table.
- **How to fix:** add a city table for any project that differentiates by fuel or deviates from the
  guideline (`docs/data-reports/tolls.md` lists the projects).

### A-21 OpenStreetMap toll gantries can be stale or missing
- **Where:** `src/model/route/tolls.js` → `matchStationsDetailed` (gantry check, D-046),
  `IGNORED_GANTRIES`.
- **Why:** the gantry check uses OSM `toll_gantry` nodes as a second signal for tolls the NVDB
  match might miss. OSM is volunteer-mapped: on the reference routes, E6 Dal–Boksrud and
  Boksrud–Minnesund have no gantry, and ferry check-in lanes carry gantries that charge nothing
  beyond the ferry.
- **Impact:** the check only adds evidence. A missing gantry never removes a toll. An extra gantry
  is only a warning, unless an NVDB station rejected by the link check lies within 100 m: then it
  rescues that station. A stale gantry next to a correctly rejected ramp station could therefore add
  one toll that doesn't apply (errs high). No reference route shows this.
- **How to fix:** add verified stale gantries to `IGNORED_GANTRIES` with source and date.
  Listed so far: the E6 Svinesund bridge (toll collection ended 2021-03-15; seen on routes to Sweden).
  Investigate any recurring "possible toll not identified" as a possible missing NVDB station.

### A-22 Travel times assume free-flowing traffic
- **Where:** times from Valhalla (`/route`, `/trace_attributes`) → the time of each toll passing and
  ferry.
- **Why:** the public FOSSGIS server has no live or historical traffic. Its ferry legs also include
  a fixed ~300 s penalty, not the timetable.
- **Impact:** in rush hour the car reaches later stations later than computed, so a passing near
  the end of a rush window may be priced outside it (errs low). Waiting for a ferry is not counted.
- **How to fix:** a router with traffic data (self-hosted Valhalla with historical speeds, a
  "Later" item in `docs/ROUTE_PLAN.md`), or the ferry timetable.

### A-23 A searched place is joined to the nearest road
- **Where:** Kartverket's point for an address or place (`src/route/geocode.js`) → Valhalla's
  nearest road.
- **Why:** a place name's point is a representative point (a town centre, the middle of an area),
  and the router starts from the closest drivable road to it.
- **Impact:** near water or on islands the nearest road can be on the wrong side of a fjord, which
  shows up as a detour, an extra ferry, or a "bad location" error.
- **How to fix:** search for an address or a specific place instead, or drag the start or end pin
  on the map: the route then starts from the dragged point itself (R3, D-060).

### A-24 The free routing server can be down
- **Where:** `src/route/http.js`, `src/route/valhalla.js` (FOSSGIS Valhalla, D-030, D-044).
- **Why:** the server is free and community-run, with no uptime guarantee and a 1 request per
  second limit.
- **Impact:** when it is down or busy, no route is planned. The calculator still works with distance,
  tolls and ferries typed by hand. A failed trace only loses the edge timing and gantry check for
  that route.
- **How to fix:** self-host Valhalla or add a proxy ("Later" in `docs/ROUTE_PLAN.md`) if outages
  prove common.

### A-25 Only Norwegian tolls and ferries are priced; one fuel price covers the whole trip
- **Where:** `src/model/route/` (NVDB stations, AutoPASS ferries; the `toll-abroad` item from
  `normalize.js` `tollSpans`, D-098); fuel price `data/countries/no.json` → `fuelPrice` (A-08).
- **Why:** the toll, ferry and fuel price data cover Norway only. Routes can run anywhere in Europe
  (D-096, D-097), and each country charges in its own way (tolls per km, vignettes per period, city
  and bridge charges), so each needs its own sourced data.
- **Impact:**
  - Tolls abroad: where Valhalla flags a toll road outside Norway, the card shows one line "Tolls
    outside Norway: not included", tagged "price unknown", and its toll sum carries the tag (D-053).
    The amount is missing (errs low). Vignettes and city or low-emission charges are not modelled;
    whether a vignette motorway brings up the line depends on its OpenStreetMap toll tag.
  - A foreign toll inside a border-crossing maneuver that also carries a Norwegian toll is missed
    (none seen on the reference routes; D-098).
  - Ferries abroad match no AutoPASS crossing and show "price unknown", never 0.
  - Fuel: the Norwegian SSB average prices every km, abroad too. Fuel abroad is often cheaper than in
    Norway, sometimes dearer, so a long trip abroad errs high or low by up to a few NOK per litre on
    the foreign km.
- **How to fix:** per-country toll, vignette and fuel price data (`docs/BACKLOG.md` B-08). Until
  then, type the foreign tolls into the tolls field (a typed value overrides the route's, D-054) and
  a trip-average price into the fuel price field (D-095).

### A-26 Fuel use is the same on every alternative route
- **Where:** each route card's total (`src/ui/routeview.js` → `cardModel` → `compute()`).
- **Why:** the model has one consumption figure (L/100 km) for the trip; it does not know a route's
  hills, speeds or towns.
- **Impact:** between two alternatives only distance, tolls and ferries differ. A slower, hillier or
  more urban alternative uses more fuel per km than shown, so its total errs low against a motorway.
- **How to fix:** a per-route consumption factor from the route's speed and elevation profile
  (Phase 2+).

### A-27 A shared route is found again by its index and distance
- **Where:** the URL (`alt`, `balt` = index:km, D-059) → `pickAlt` in `src/ui/routeview.js`.
- **Why:** the router has no stable id for an alternative, and OpenStreetMap edits can reorder or
  change them.
- **Impact:** a shared link may show a slightly different route than the sender saw. When no
  alternative is within max(0.5 km, 1 %) of the stored distance, route 1 is shown with a note that
  the shared route has changed, so it never passes silently.
- **How to fix:** store the route geometry (too long for a URL) or a hash of its roads.

### A-28 One year-round consumption figure: 6.1 L/100 km (bounds 5.7–6.5)
- **Where:** `data/cars/passat_b6_bkc.json` → `consumption`
- **Why assumed:** the season switch is gone (D-067). Daniel gave 5.7 L/100 km for summer and about
  6.5 for winter, not a year-round figure. They are weighted by the length of the legal studded-tyre
  season outside Nordland, Troms and Finnmark (1 November to the first Sunday after Easter Monday,
  [Statens vegvesen](https://www.vegvesen.no/kjoretoy/eie-og-vedlikeholde/dekk-og-kjetting/vinterdekk/)).
  Over the ten seasons 2016/17 to 2025/26 that season is 46.2 % of the year on average (159–179
  days, moving with Easter), giving 6.07, rounded to the slider's 0.1 step: 6.1.
- **Limits:** winter consumption does not start and stop on the tyre dates, and km are assumed to be
  spread evenly over the year (more summer road trips would lower the mean). The bounds are
  Daniel's two figures.
- **Impact:** ±0.4 L/100 km is about ±0.11 NOK/km at the October 2026 diesel price.
- **How to fix:** a year-round average from fuel receipts (litres ÷ km between two fill-ups a year
  apart); put it in `consumption` with kind `owner`.

### A-29 Reference-car service intervals come from the owner's service log
- **Where:** `data/cars/passat_b6_bkc.json` → `wear.items[].intervalKm` / `intervalMonths`
- **Why assumed:** the owner's `service_log.csv` records the intervals it follows: oil 15,000 km or
  1 year ("VW fixed service for PD engines"), timing belt 120,000 km or 5 years (marked there as a
  typical PD figure, not verified for this car), brake fluid 2 years ("VW: every 2 years"), coolant
  5 years (marked "verify"). VW's own schedule has not been cited yet.
- **Impact:** none yet: the table is partial (parts and labour hours not researched), so the result
  still uses the A-07 placeholder (D-080).
- **How to fix:** CAR_PLAN phase W4 cites VW's service schedule (edition and page) for each interval,
  and the dealer invoice for the timing belt; Daniel decides whether the oil interval follows VW or
  his own 7,000–11,000 km.

### A-30 Workshop labour rate: 1,300 NOK/h for all of Norway (bounds 900–1,800)
- **Where:** `data/countries/no.json` → `labourRate.workshop`
- **Why assumed:** Daniel's general rule (D-090). No Norwegian workshop chain publishes its hourly
  rate (checked 2026-12-05). Two published price guides give the spread, both incl. VAT: 900–1,500
  NOK/h for most workshops (verkstedtjenester.no, 28 Sep 2026) and 1,000–1,800 NOK/h (fleeti.no,
  2026). Brand workshops and big cities sit at the top; the rate differs by region.
- **Impact:** every labour hour in the wear table is priced at this rate. ±300 NOK/h moves the
  labour part of wear by about ±23 %. The DIY switch sets labour to 0, and the slider takes any
  rate.
- **How to fix:** a dated quote from your own workshop; put its rate in `labourRate.workshop`
  with kind `owner`.

### A-31 Reference-car wear lives, labour times and price bounds
- **Where:** `data/cars/passat_b6_bkc.json` → `wear.items[]` (every node of kind `estimate`, and
  the wiper blades' labour)
- **Why assumed:** VW gives no interval for parts that wear out (pads, discs, clutch and
  dual-mass flywheel, shock absorbers, glow plugs, serpentine belt, battery, wiper blades). Their
  lives are the middle of ranges published by parts makers and motoring bodies, and their bounds
  are the outer ends of those ranges. Labour hours are published workshop times for this or a
  closely related car (ClickMechanic, Haynes, repareo); several jobs rest on one source, with
  ±25 % bounds. A disc item's hours are only the time added on top of the pad job. Wiper blades
  count no labour. Parts prices are mid-range brands at Thansen and Prisradar on 2026-12-05. The
  low bound is a budget brand where one could be cited. No VW original price could be cited, so no
  part has a high bound. The shock absorbers' prices are for the dampers only: top mounts are
  not priced, so they run low.
- **Impact:** together the km items give 0.25 NOK/km in parts and 0.24 labour hours per 1,000 km,
  so 0.57 NOK/km at 1,300 NOK/h. The largest items are the oil service (0.15), the clutch and
  flywheel (0.09) and the timing belt (0.05). A life at the short end of its range raises an item
  in proportion.
- **How to fix:** the owner's receipts (`cost_nok` in the service log) for parts and labour, and the
  km at which parts actually wore out; enter them with kind `owner`.

### A-32 Items with both a km and a time limit are counted per km
- **Where:** `data/cars/passat_b6_bkc.json` → `wear.items[]` `oil-service` (15,000 km / 12 months),
  `cabin-filter` (60,000 km / 24 months), `air-filter` (90,000 km / 72 months)
- **Why assumed:** the trip cost is marginal: each km uses a share of the job at the km interval
  (D-082). At ~13,500 km a year the time limit comes first for the oil (an oil service every 13,500
  km, not 15,000) and the cabin filter (every ~27,000 km, not 60,000).
- **Impact:** the yearly cost of those two jobs is about 11 % (oil) and 2.2× (cabin filter) higher
  than the per-km figure: together about 0.03 NOK/km more at 13,500 km a year.
- **How to fix:** if the time limit should govern, count these items per `min(interval km, annual km
  × months ÷ 12)`; that needs a decision (it would make wear depend on the annual km).

### A-33 Places abroad come from OpenStreetMap (Photon), inside a fixed box
- **Where:** `data/countries/europe.json` → `bbox` (and `countries`); `src/route/photon.js`
- **Why assumed:** outside Norway there is no national register like Kartverket's that covers all of
  Europe, is free, takes autocomplete and needs no key; Photon (komoot, OpenStreetMap data) does
  (D-096). The box [−32, 27, 50, 75] is drawn by hand around the listed countries, the same as the
  map's pan limit; it also drops overseas territories that carry a European code (Réunion: FR).
- **Impact:** only on where a place is put, never on a price. A place abroad is where OpenStreetMap
  puts it: small villages and house numbers can be missing (then the street is offered), and
  addresses are written "Street 1" even where the local order is "1 Street" (France, the UK).
  Photon's public server is fair use: when it is slow (over 4 s) or throttles, search shows Norway
  only, and after a throttle it is left alone for a minute.
- **How to fix:** a better source for one country goes beside Photon in `src/route/geocode.js`, as
  Kartverket does for Norway; to search a wider or narrower area, edit `europe.json`.

### A-34 A looked-up or picked fuel car uses its official consumption + 15 % (bounds +5 % to +24 %)
- **Where:** `data/catalogue/gap.json` → `realWorldGap`; used by `src/model/plate.js` (and by the
  selector from V3/V6, D-113)
- **Why assumed:** Daniel's rule (D-116, 2026-12-14, amending D-101's +10 % of 2026-12-11): one flat
  uplift for every petrol, diesel and hybrid car found by plate or picked, and for a plug-in
  hybrid's empty-battery figure, whatever its test method (NEDC, WLTP, or Vegvesen's "other",
  `ANNEN`). The official figure is the reply's mixed-driving consumption, else its WLTP combined
  figure, else its NEDC figure.
- **Evidence:** EU on-board fuel meters put the WLTP fleet gap at about +17–21 % (ec-obfcm: 2021
  petrol +23.7 %, +19.8 % in their second year, 2022 petrol +21.1 %, diesel +17–18 %) and +18–19 %
  for 2021–2023 cars including hybrids (ICCT, *Real-world CO2 emission values of vehicles in
  Europe*, June 2026); owner-reported Spritmonitor data gives +11–12 % (same ICCT paper). The EU
  data groups self-charging hybrids with petrol cars, so no hybrid-only gap exists; ICCT (2022)
  assumes 1.23 × WLTP for them. For a PHEV running on an empty battery ICCT (Sep 2026) measures
  +6–16 % over its official charge-sustaining figure. NEDC cars: a gap that grew from about 8 %
  (2001) to 39 % (2016–17) (ICCT, *From laboratory to road*, 2018 update). The reference car
  measures +5 % (6.1 against an official 5.8).
- **Impact:** fuel is the largest cost, so this moves the trip cost most: ±10 points on the gap is
  about ±9 % on a fuel car's energy cost. Bounds: +5 % (the reference car) to +24 % (2021 petrol
  cars, ec-obfcm).
- **How to fix:** enter your own consumption under "Use my own numbers"; or replace the flat figure
  with one by fuel and test basis in `gap.json`, with its source.

### A-35 A car with no official fuel figure uses the reference car's (wear and tyres: its archetype)
- **Where:** `src/model/plate.js` → `carFromPlate()`, `src/model/car.js` → `carFromVersion()`;
  stand-in values from `data/cars/passat_b6_bkc.json` (`consumption`, `wear.interim`)
- **Now (since V5, 2026-12-16):** a looked-up or picked car's wear and tyres come from its archetype
  (kerb-mass band × powertrain, D-122, D-123, A-47, A-48), tagged "typical". What is left of this
  assumption: (1) a petrol or diesel car with no official consumption in the register uses the
  reference car's figure, kind placeholder, tagged "estimate pending"; the result panel says so
  ("Fuel uses a stand-in figure …", D-134) with "Enter your figure". (2) If the archetype tables
  cannot load, wear falls back to the reference car's placeholder, tagged. Ownership stays hidden
  until the user enters insurance and km per year (D-077, D-137, D-163).
- **Match rule:** a reply with make VOLKSWAGEN, a model containing PASSAT, engine code BKC and body
  code AC (estate) is the reference model, so it keeps the reference car's complete component table
  (W4) and tyres, untagged (D-102). Its consumption is still official + 15 % (A-34).
- **Support rule:** petrol (fuel code 1), diesel (2) and electric (5). `hybridKategori` codes seen
  on real lookups (2026-12-11 and 2026-12-15): `IKKE_LADBAR` (self-charging hybrid, priced as a
  fuel car), `LADBAR` (plug-in hybrid), `INGEN` (electric cars). Petrol/diesel with electric and
  any other category is "not supported yet"; other fuels too (D-070, D-120). Electric cars and
  plug-in hybrids are priced for everyone since V6 (D-128).
- **Impact:** only cars with no official figure: the fuel cost is the reference car's 5.7–6.5 L/100 km,
  which can be far off for a large or small car.
- **How to fix:** the user enters the car's own figure (the panel's "Enter your figure").

### A-36 An electric car's usable battery energy is the same in summer and winter
- **Where:** `src/model/energy.js` → `electricKm()`; `batteryKwh` and `kwh100` in the car's
  `electric` block (EV_PLAN V1, D-115)
- **Why assumed:** the register gives a WLTP range and consumption, not a winter battery capacity.
  The model keeps one usable energy figure and lets winter act through the higher consumption
  (D-105), so winter range = battery ÷ winter consumption.
- **Impact:** a cold battery also holds and delivers less energy, so the real winter range is
  somewhat shorter than this gives: slightly too many km at the home price on long winter trips.
- **V2 result (2026-12-14):** range does fall more than consumption explains in NAF/Motor's
  winter 2024 test (range 21 % short of WLTP, trip-computer consumption only 13 % over), but the
  trip computer leaves out charging losses, so most of the difference is not lost capacity; a
  heated pack loses an estimated 0–8 % at −5 to −10 °C (no study separates it). The winter factor
  (A-42) is therefore taken from range tests: winter range = battery ÷ winter consumption comes out
  right, and any lost capacity is counted as consumption, so winter cost is slightly high
  (at most a few per cent), never too low. No separate factor on `batteryKwh` (D-118).
- **How to fix:** a sourced pack-level winter capacity figure would move part of the winter factor
  to `batteryKwh` (lower cost per km, same range).

### A-37 Electricity is priced where it is charged; PHEVs never fast-charge
- **Where:** `src/model/energy.js` → `tripEnergy()` (D-107, D-110, D-115)
- **Rules:** only the energy the trip uses is priced; charge left in the battery on arrival is not
  counted. A BEV's home-charged energy between the departure level and the reserve costs the home
  price, everything after it the fast-charging price. Charging at the destination ("I can charge at
  the destination") costs the home price. A PHEV's electric km cost the home price; once its
  battery is empty it burns fuel, never fast-charges.
- **Impact:** destination charging at a paid public charger, or a PHEV owner who does fast-charge,
  costs more than shown; a BEV owner who stops at slow chargers on the way pays less.
- **How to fix:** a destination price input (V6) or a sourced share of PHEV fast charging (none
  found in V2, 2026-12-14).

### A-38 Home charging costs the national average household price after support: 1.23 NOK/kWh
- **Where:** `data/countries/no.json` → `energy.electricityPrice.home` (D-117)
- **Why assumed:** SSB table 09387 gives one national quarterly price for households: electricity +
  grid rent incl. taxes and VAT, with the government's support deducted as a consumption-weighted
  average over Norgespris households and those on ordinary strømstøtte (Q3 2026: 123.4 øre/kWh;
  201.6 before support; the four quarters to Q3 2026 average 121.7). Daniel chose the price after
  support (2026-12-14).
- **Limits:** a national average: prices differ by price area (cheap in the north, where VAT is also
  0) and by scheme. A Norgespris household pays 40 øre + VAT for power plus grid rent, about 1.09
  (the low bound); a household without support about 2.02 (the high bound). SSB's grid rent per
  kWh includes the fixed and capacity parts spread over consumption (NVE's method), so the true
  extra cost of one more kWh is somewhat lower, unless home charging lifts the capacity step. The
  quarter's price is used for every season.
- **Impact:** every 0.10 NOK/kWh is 0.02 NOK/km at 20 kWh/100 km.
- **How to fix:** enter your own price under "Use my own numbers" (power + grid energy part + VAT
  from your bill); update with SSB's next quarter (15 Feb 2027).

### A-39 Fast charging costs the median drop-in price of six large operators: 6.24 NOK/kWh
- **Where:** `data/countries/no.json` → `energy.electricityPrice.fast` (D-117)
- **Why assumed:** no official average exists (the EU Alternative Fuels Observatory's country
  figures date from January 2024). The median covers the largest networks by number of fast
  chargers (Norsk elbilforening, Dec 2025) with a published price, seen 14 Dec 2026: Tesla about
  4.80 for other makes (Skei, daytime; it varies by station and hour, from 4.20), Ionity 5.27,
  Eviny 5.49, Mer 6.99, Recharge 7.19, Circle K 7.29. Daniel chose to keep Tesla in (2026-12-14);
  without it the median is 6.99. Kople (985 chargers) publishes no current price and is left out.
- **Limits:** not weighted by use; Tesla's price is read from station pages through search (the site
  refuses automated fetches). Subscriptions (Ionity Power 3.00, Recharge Move 4.79, Tesla's
  membership) and Tesla-owner prices are lower; minute fees (Eviny above 80 %, Kople after 45–60
  min, Tesla congestion) are not counted.
- **Impact:** bounds 4.20–7.29: ±1.5 NOK/kWh is ±0.30 NOK/km on fast-charged km at 20 kWh/100 km.
- **How to fix:** enter your own price (your operator or subscription); recheck the six price pages
  every few months.

### A-40 A BEV leaves home 100 % charged and fast-charges from 15 % left
- **Where:** `data/countries/no.json` → `energy.charging.start`, `.reserve` (D-107, D-118)
- **Why assumed:** no study measures departure levels on road trips. NAF's long-trip advice: charge to
  100 % before leaving and plan to reach chargers with 10–20 % left; Tesla's manual keeps about
  80 % for daily use and 100 % for long drives (the start's low bound); A Better Routeplanner
  defaults to 10 % on arrival.
- **Impact:** with a 60 kWh battery at 20 kWh/100 km, 85 % of the battery is 255 km at the home
  price; start 80 % takes 60 km off that, reserve 10 % or 20 % moves it by ±15 km, each km moving
  from 0.25 to 1.25 NOK at the default prices.
- **How to fix:** set your own levels under "Use my own numbers" (advanced).

### A-41 A plug-in hybrid charged "sometimes" leaves with 55 % of a full battery
- **Where:** `data/countries/no.json` → `energy.phev.sometimesCharge` (D-110, D-117)
- **Why assumed:** D-110 maps "sometimes" to the research share of electric driving. Daniel chose the
  Norwegian figure (2026-12-14): plug-in hybrid owners drive electrically on grid power 55 % of the
  time (TØI report 1492/2016, a survey of 8,000 vehicle owners). Other studies find less: private
  cars in Europe 45–49 % of km (ICCT/Fraunhofer ISI 2022); all EU plug-in hybrids of 2021, company
  cars included, 42 % of km in battery mode and 27.6 % of energy (European Commission, OBFCM; the
  low bound).
- **Limits:** a share of driving is used as a charge level: on a trip shorter than the range it
  gives the share of km on electricity, on a longer one the battery is the share of a full charge.
  The TØI figure is self-reported, from 2016 cars with shorter ranges, and its article does not say
  whether "time" means km; 55 % is the highest of the studies.
- **Impact:** with a 60 km range, 0.55 against 0.28 is 16 km more on electricity per trip, about
  1.0 L of petrol.
- **How to fix:** choose "daily" or "rarely", or enter your own share under "Use my own numbers".

### A-42 An electric car uses its official kWh/100 km × 1.05 in summer and × 1.35 in winter
- **Where:** `data/catalogue/gap.json` → `electric`; `src/model/gap.js` → `electricKwh100()` (D-105, D-118)
- **Why assumed:** the official (WLTP) figure is measured from the mains, so it already includes
  charging losses (UN R154 Annex B8 §4.3.4.2; NEDC cars under R101 too): no loss factor is added.
  Real use differs by season. Summer: NAF/Motor's El Prix summer range tests come out about at the
  WLTP range (2026: −0.4 % on average, ±12 % between cars); one car metered at the wallbox for three
  years used about 0.84 × WLTP in summer months and 1.12 year-round (ICCT blog, 2024); ADAC's test
  from the mains, with motorway driving, about +26 %. Winter: El Prix range falls short of WLTP by
  18.5 % (2020), 21 % (2024), 19.4 % (2025) and 38 % (2026, −7 to −32 °C), × 1.23–1.61 as
  consumption, mean 1.34; the metered car about 1.56 in December. Road trips mean motorway speeds,
  so the summer factor sits a little above WLTP. NEDC figures (EVs approved before about 2018) are
  further from real use: ADAC measured an e-Golf at +43 % and a Leaf at +45 % over NEDC against
  about +26 % over WLTP today, so an NEDC figure takes × 1.15 more.
- **Limits:** cars differ by ±10 points around these means; short winter trips without preheating
  use far more (Green NCAP at −7 °C: +70 % on a short cycle). The El Prix factors are range-based
  (A-36). One figure per season, not per temperature.
- **Impact:** bounds 0.90–1.25 (summer) and 1.20–1.60 (winter); at 15 kWh/100 km official, ±0.15 is
  ±2.3 kWh/100 km: ±0.03 NOK/km at home, ±0.14 NOK/km fast-charged.
- **How to fix:** enter your own consumption under "Use my own numbers" (from the mains: kWh on the
  charger's bill ÷ km, not the dashboard, which reads about 15–20 % low).

### A-43 A plug-in hybrid's empty-battery consumption is backed out of its weighted official figure
- **Where:** `data/catalogue/gap.json` → `phev.utilityFactor`; `src/model/gap.js` →
  `emptyBatteryL100()`, `dnFor()` (D-110, D-118)
- **Why assumed:** the registers give one weighted L/100 km, not the empty-battery figure. The
  weighting is official and can be run backwards: WLTP weighted = UF × charged + (1 − UF) × empty,
  UF from the R154 curve for the car's electric range with the dₙ of its emission stage (800 km
  Euro 6d/6e, 2,200 km Euro 6e-bis, 4,260 km Euro 6e-bis-FCM; by registration date when the stage
  is unknown); NEDC weighted = (De × charged + 25 × empty) ÷ (De + 25) (R101). Taking the fuel
  used on a charged battery as 0 gives empty = weighted ÷ (1 − UF), or weighted × (De + 25) ÷ 25,
  as ICCT does. The real-world +15 % (D-116) then applies, close to the +6–16 % ICCT measures for
  empty-battery driving (Sep 2026).
- **Limits:** UF is applied to the whole electric range rather than phase by phase; a PHEV whose
  engine starts on a charged battery burns some fuel there, so the empty figure comes out slightly
  high. A 2025 registration may be either edition; by date it gets 800 km.
- **Impact:** a WLTP car with 1.6 L/100 km and 50 km range: 6.5 L/100 km empty (7.5 with the gap).
  With dₙ 2,200 instead of 800 the same 1.6 L gives 2.8 L: the edition matters most.
- **Plate lookup (V4, 2026-12-15):** Vegvesen's spec has the WLTP charge-sustaining field
  (`forbrukKombinert`), but a 2023 Toyota RAV4 plug-in returns only the weighted figure, rounded to
  a whole litre (1 L/100 km; Toyota UK: 282.5 mpg weighted ≈ 1.0), so the plate lookup backs it out
  the same way (`src/model/plate.js`): 1.0 L over 75 km gives 6.8 L/100 km empty, 7.8 with the gap.
  A whole-litre figure is ±0.5 L before the back-calculation (±3.4 L at UF 0.85): large.
- **How to fix:** enter your own empty-battery consumption under "Use my own numbers"; a register
  field with the charge-sustaining figure would replace the back-calculation.

### A-44 A plug-in hybrid's battery-only kWh/100 km is backed out of its weighted official figure
- **Where:** `src/model/gap.js` → `depletingKwh100()`; used by `src/model/car.js` →
  `carFromVersion()` (EV_PLAN V3) and `src/model/plate.js` → `carFromPlate()` (V4; D-115, D-118, D-120).
- **Why assumed:** RDW gives one Wh/km per plug-in hybrid, and it is the weighted figure of the
  certificate of conformity, not the battery-only one: a BMW 330e (57 km) and a Toyota RAV4
  plug-in (75 km) both read 171 Wh/km, and range × 171 gives 9.7 and 12.8 kWh, below their usable
  batteries; read as weighted, they give 12.3 and 15.0 kWh from the mains, which fits. The weighting
  is official and runs backwards like A-43: WLTP weighted = Σ UFᵢ × EC_CD,ᵢ ≈ UF(range) × EC_CD,
  so EC_CD = weighted ÷ UF (R154 Annex B8, UF edition by registration date, A-45); NEDC weighted =
  EC_CD × De ÷ (De + 25), so EC_CD = weighted × (De + 25) ÷ De (R101 Annex 8). Then the season
  factors (A-42) and `batteryKwh` = range × EC_CD (D-118).
- **Limits:** UF is applied to the whole range, not phase by phase; the check against batteries is
  two cars, from makers' usable-capacity figures as remembered, not cited. A register field that
  is in fact battery-only would make the figure too high by 1 ÷ UF (≈ 1.2 at 57 km).
- **Impact:** a WLTP car with 170 Wh/km weighted and 50 km range: 22.5 kWh/100 km battery-only
  (23.6 in summer), 11.3 kWh per charge; read as battery-only it would be 17.0 and 8.5 kWh.
- **Vegvesen holds the weighted figure too (V4, 2026-12-15):** a 2023 Toyota RAV4 plug-in by
  plate reads 166 Wh/km and 75 km (ADAC's catalogue lists the same 16.6 kWh/100 km; RDW reads 171).
  Read as battery-only, one charge would take 12.5 kWh from the mains, less than its 18.1 kWh
  battery (Toyota UK tech spec, 23 Jan 2023) can hold after losses; read as weighted (UF 0.852 at
  75 km, dₙ 800) it is 19.5 kWh/100 km and 14.6 kWh a charge, which fits. No maker page found gives
  the battery-only figure itself (Toyota UK lists only capacity, range and the weighted figures), so
  the check is by battery energy, as for RDW. `carFromPlate` uses `depletingKwh100` for plates too.
- **How to fix:** enter the car's own kWh/100 km and battery under "Use my own numbers".

### A-45 A catalogue version's figures are the medians of its registered cars, from the Dutch register
- **Where:** `scripts/build-catalogue.mjs`, `scripts/lib/catalogue.mjs`,
  `data/catalogue/makes/*.json`, `data/catalogue/aliases.json`; report
  `docs/data-reports/catalogue.md` (EV_PLAN V3; D-112, D-119).
- **Why assumed:** no open register names trims, so a version is a group of cars of one make,
  model family, first-registration year, powertrain, fuel, power (kW), engine size (to 100 cc) and
  body (electric cars also range to 25 km). Its figures are the medians of the cars' official
  figures; WLTP when at least half the cars with a figure have one, else NEDC. Model families come
  from hand-made name rules for the big makes (`aliases.json`); the long tail keeps the first word
  (or two) of RDW's commercial name. RDW's emission codes ("EURO 6 EA") could not be mapped to
  Euro 6e/6e-bis (EUR-Lex refused automated reads, 2026-12-14), so a PHEV's UF edition follows the
  most common first-registration month of its version, by the official dates (A-43). Old hybrids
  without RDW's hybrid class count as plug-in only when they carry a plug-in figure.
- **Limits:** cars sold new in Norway and in the Netherlands mostly share versions, but a Norwegian
  car's exact trim (wheels, options) may differ from the median; versions with fewer than 3 cars,
  models with fewer than 20 and cars first registered before 1995 are left out; some long-tail
  names stay odd (old type codes such as Porsche "986").
- **Impact:** small for consumption (a version's cars usually share one figure); the label may show
  a model family a little broader than the badge on the car.
- **How to fix:** pick the car by plate (Norway) for its own figures, or enter your own numbers;
  better name rules go in `aliases.json` and the build reruns from the cache.

### A-46 A plate reply's plain electric figures are NEDC unless its method says WLTP
- **Where:** `src/model/plate.js` → `officialWhPerKm()`, `electricRange()`, `weightedL100()` (EV_PLAN V4, D-120)
- **Why assumed:** Vegvesen's reply has figures in three places: the WLTP block (always WLTP), the
  NEDC fields inside it, and the plain fields, whose test basis follows `malemetode` (WLTP, NEDC
  or `ANNEN`, "other"). Cars approved before WLTP carry `ANNEN` with NEDC figures: the reference
  car (5.8 L/100 km, its NEDC figure) and a 2016 Mercedes-Benz B 250 e (166 Wh/km and 200 km; EV
  Database lists 200 km NEDC for it; the 166 Wh/km was not found online; WLTP figures became
  mandatory for new cars only from September 2018). So plain figures count as NEDC unless the method is WLTP, and the
  NEDC extra factor (× 1.15, A-42) applies to them.
- **Limits:** cars registered 2018–2020 may carry WLTP-measured figures under `ANNEN`; not seen yet.
  Then their kWh/100 km would come out 15 % high.
- **Impact:** an electric car's energy cost ±15 % for a car read on the wrong basis.
- **How to fix:** enter your own kWh/100 km under "Use my own numbers"; a lookup of a 2018–2020 car
  with `ANNEN` would show which basis it carries.

### A-47 Cars are classed into four kerb-mass bands; a car without a mass gets its group's median band
- **Where:** `data/archetypes/classes.json` → `cutoffs`, `fallbackBand`; `src/model/archetype.js` → `bandOf()` (D-122)
- **Why assumed:** wear and tyre cost grow with mass, and mass is known for every picked catalogue
  version (RDW `massa_ledig_voertuig`, median of its cars) and every looked-up plate (Vegvesen
  `egenvekt`). Cut-offs 1,150 / 1,450 / 1,800 kg are round figures near the fleet's quantiles
  (registration-weighted, cars from 2010: terciles 1,105 and 1,404 kg, 90th percentile 1,860 kg).
  The two registers' masses are compared directly; whether both include a driver was not checked
  (a 75 kg difference would move only cars within 75 kg of a cut-off).
  A `pc` link written before V5 carries no mass: its car gets the band holding its group's median car.
- **Limits:** a car just over a cut-off jumps to the next band (about 10–25 % dearer chassis parts).
- **Impact:** wear and tyre cost per km of a car near a cut-off, roughly ±10 %.
- **How to fix:** move the cut-offs in `classes.json` (tests check they stay ordered); a per-car table
  replaces the band for that car.

### A-48 A representative car's figures stand for every car in its band
- **Where:** `data/archetypes/chassis.json`, `data/archetypes/powertrain.json` (every `parts`, `labourHours`, `tyres.setPrice`) (D-127)
- **Why assumed:** each band is priced on one common car (chassis: VW Polo VI, Golf VII, Tiguan II,
  Volvo XC60 II; engines: a common petrol, diesel, hybrid, plug-in and electric car per band, named in
  the files). Its dated mid-range retailer prices and published workshop times are labelled `typical`,
  with bounds at least ±25 % around the value (or the budget/premium prices found, if wider). Generic
  intervals (brakes, shock absorbers, battery, wipers) and chassis workshop times are one figure for
  every band: the mean of the band studies, the widest bounds.
- **Limits:** premium makes (original parts only, larger brakes) sit above the high bound; small
  budget cars may sit below the low bound. The clutch item assumes a manual gearbox (D-126).
- **Impact:** wear per km of a given car may differ from its archetype by 25 % or more; the typical tag says so.
- **How to fix:** a car's own component table (as the reference car's, W4) replaces its archetype;
  or enter the car's own wear figures under "Use my own numbers".

### A-49 An electric car's tyre set lasts 33,300 km
- **Where:** `data/archetypes/powertrain.json` → `groups.bev.tyreLifeKm` (D-125)
- **Why assumed:** sources agree on about 20 % faster tread wear for electric cars (Michelin Canada;
  Michelin Nordic: 12,000 km less on a 50,000 km tyre; Bridgestone 20–30 %; Epyx fleet data 22 %;
  Woo et al. 2022, 27 % against petrol), so 40,000 km [A-01] ÷ 1.2. Low 30,400 km (Michelin Nordic's
  ratio), high 40,000 km (UTAC/ACEA: the gap is mostly the car's weight).
- **Limits:** built on the 40,000 km base, which is itself an assumption [A-01]; no Nordic measurement.
- **Impact:** an electric car's tyre cost per km × 1.2 against a combustion car on the same tyres.
- **How to fix:** enter your own tyre life under "Use my own numbers"; a measured Nordic figure
  would replace the ratio in `powertrain.json`.

### A-50 Regenerative braking stretches brake intervals halfway to 1/friction share
- **Where:** `data/archetypes/classes.json` → `regen`, `regenDiscs`, `discItems`; `src/model/archetype.js` → `stretch()` (D-124)
- **Why assumed:** no maker publishes a hybrid's or electric car's pad life. The UN GTR No. 24 default
  friction-braking shares c (HEV 0.52, PHEV 0.34, BEV 0.17; Green NCAP procedure, JRC/Komnos et al.
  2025) give a theoretical life gain of 1/c; wear is not strictly proportional to braking energy
  (creep braking, cold or full battery, ageing), so the value is halfway: HEV × 1.5, PHEV × 2.0,
  BEV × 3.4, low a quarter of the way, high 1/c. An electric car's discs rust from disuse on salted
  roads (TÜV-Report 2027 disc defects on MG4 and Model Y; UK MOT data), so they keep × 1.0 (high 3.4).
- **Limits:** one factor per powertrain; a 48 V mild hybrid counts as its fuel (no factor).
- **Impact:** a hybrid's brake cost per km ÷ 1.5, an electric car's pads ÷ 3.4.
- **How to fix:** change the factors in `classes.json`; a measured pad life for a hybrid or electric car would replace the rule.


### A-51 A round trip's way back uses the way out's season
- **Where:** `src/ui/app.js` → `dateChanged`, `nodesFor` (D-131); `src/model/energy.js` → `seasonOf`.
- **Why assumed:** one Summer/Winter switch and one kWh/100 km figure per trip (Daniel's choice,
  D-131). The way out's departure date sets the season; the way back follows it.
- **Impact:** only trips whose way back falls on the other side of 1 November or the end of Easter
  week (Easter Sunday + 7). Such a way back is priced 1.35 ÷ 1.05 = 29 % too high or 22 % too low
  in electricity use (A-42's factors) for the electric km of that leg.
- **How to fix:** give the model a kWh/100 km per leg (`legKm` already splits the battery per
  leg) and take the way back's season from its own departure.

### A-52 Sailing costs only the ticket; the sea km are the router's ferry line
- **Where:** `src/model/route/normalize.js` → `sailedM`; `src/model/route/index.js` → `priceRoute`
  (`drivenKm`, `sailedKm`); `src/ui/routeview.js` → `fillValues` (D-145).
- **Why assumed:** on board, the car does not move under its own power, so no fuel, tyre or wear km
  and no ownership km. The sea km are the length of the router's ferry maneuvers (Valhalla's ferry
  shape), the only line we have.
- **Limits:** queueing and loading are not counted: the few hundred metres on and off the ferry and
  any idling or heating in the queue or on deck (an electric car kept warm on board uses some kWh). A
  ferry maneuver's shape may start or end a little before or after the ramp, so a few hundred metres
  per crossing can move between road and sea.
- **Impact:** small: under 1 km of driving per crossing, i.e. under about 2.5 kr for the reference
  car (2.38 kr/km) and 0.3 kWh for a typical electric car. Idling in winter is not estimated.
- **How to fix:** add a per-crossing allowance (km or kWh) with a source, or take the quay-to-quay
  distance from the crossing data and recompute the road km from the quays.

### A-53 A return trip's tolls run on one clock; a card's way back follows its own way out
- **Where:** `src/model/route/index.js` → `pricePair`; `src/route/plan.js` → `pairAll`;
  `src/ui/routeview.js` → `selectedLegs`, `cardModel` (D-146).
- **Why assumed:** the hour rule is the operator's: it groups paid passings by time within the group,
  not by trip or direction. With "on arrival" the way back leaves the minute the way out arrives
  (D-047), so a short trip's way back can fall inside the way out's window.
- **Limits:** the stay at the destination is zero unless the user picks a return time; a real stop of a
  few minutes can move a passing out of the window (the user's return time fixes that). For a card
  other than the selected way out, only the way back's toll passings are moved to that card's arrival;
  its ferries keep the selected way out's arrival (a ferry price only changes with the date).
  Monthly caps (A-13) still not modelled.
- **Impact:** a return trip through one hour-rule area can drop one or more passings: Drammen–Oslo S
  and back with a tag 100.80 → 67.20 kr; Trondheim–Oslo and straight back one Osloringen price less.
  A ferry on the way back of a non-selected card could be priced on the wrong day only when the two
  arrivals straddle midnight on a price change (rare; choosing the card reprices it).
- **How to fix:** let the user set a stay at the destination; move the way back's ferries with its tolls
  (reprice the leg instead of shifting its passings).

### A-54 A return trip without its way back counts the way out's km twice, its fees once
- **Where:** `src/ui/routeview.js` → `fillValues` (`unknown.back`); `src/model/receipt.js` (`missing.back`) (D-148).
- **Why assumed:** while the way back is being planned, or after the router failed to plan it, the
  page has only the way out. Its km are the best estimate of the way back's; its tolls and ferries are
  not (an hour-rule window, a different ferry or toll direction), so they are left out, never guessed.
- **Limits:** the total is labelled "Partial sum" with the reason in the hero, cards, mini bar, share
  text and card; the per-km rate uses the doubled km.
- **Impact:** Stavanger–Bergen and back with the way back failed: kr 1,338 (partial) against kr 1,794
  once the way back is priced (its kr 456 of tolls and ferries missing).
- **How to fix:** "Try again" (the way back alone is fetched again) or "One way only".

### A-55 A shared link spots a street address by its house number
- **Where:** `src/ui/routeview.js` → `publicLabel`, used by `writeRouteQuery(…, { privatePlaces })` for the
  share dialog's link while "Name the places" is unticked (D-150).
- **Why assumed:** a place opened from a link carries only its label, not whether the geocoder called it
  an address, so the label is read: a first part that ends ("Kongens gate 1", "Storgata 12-14",
  "Nedre gate 5 B") or starts ("12 Rue de Rivoli") with a house number is a street address and is cut,
  leaving the town ("Trondheim", "Paris, France"); a label of bare coordinates goes. The point stays at
  3 decimals (about 110 × 55 m, D-148).
- **Limits:** an address without a number (a farm name used as an address) or a place name that is
  someone's home stays as typed; a name that ends in a number after a space is cut to its town.
- **Impact:** the default link names the town instead of the street; the receiver's From field shows the
  town (or the rounded point) and the route plans as before.
- **How to fix:** keep the geocoder's `kind` on the place and drop the label of any `address` kind; a
  link would still need the label rule.

### A-56 The car reaches the quay when the router says; 5 minutes is a tight margin, 14 days is far ahead
- **Where:** `src/ui/routeview.js` → `ferryStops`; `src/model/route/departures.js` → `TIGHT_MIN`, `FAR_DAYS` (D-158).
- **Why assumed:** the arrival at the quay is the departure plus the router's driving time, without
  traffic, breaks or the queue on the quay, and Entur does not say whether a ferry is full. The two limits
  are judgement, not sourced: they only decide when a note is shown.
- **Limits:** a full ferry or a queue makes the wait longer. The car takes any departure in or after the
  minute it arrives, with no margin for boarding. A wait that is not known is left out (said at that ferry).
  A timetable change under 14 days ahead gets no note.
- **Impact (since T13, D-159):** the wait moves the toll times after the ferry, so near the edge of a rush hour or an
  hour-rule window a missed ferry can change the tolls (Stavanger–Bergen left at 10:24: 134 kr with the waits, 102
  without). It also moves the next ferry, the arrival and a way back on arrival. No effect on km or energy.
- **How to fix:** queue data has no open source we know of; a boarding margin would need a source.

### A-57 A car's value today follows from its Dutch list price and its age
- **Where:** `data/depreciation.json` → `nokPerEur`, `typical`, `valueError`, `typicalError`.
- **Why assumed:** no open source gives a Norwegian used price per car. One factor per powertrain and age turns the Dutch
  list price (RDW) into a Norwegian value; it is measured on the November 2025 guide and used as it is until the next.
- **Limits:** condition, equipment and brand reputation are not seen. Cars from before 2010 mostly lack a list price and
  take the typical value of their mass band, which is rougher. A looked-up car's match can be a sister version.
- **Impact:** ownership side only. The value of a typical car is 11–17 % off with a list price, 21–33 % without.
- **How to fix:** a yearly rebuild with the new November guide; a licensed price source per model.

### A-58 A car loses what similar cars lost on average in 2014–2025, at about 15,000 km a year
- **Where:** `data/depreciation.json` → `keep`, `keepLow`, `keepHigh`.
- **Why assumed:** the loss differs a lot between years (used prices rose in 2021–22, electric cars fell after), so the
  average of eleven years stands for the coming one; the 10th and 90th percentile years are in the range.
- **Limits:** the guide's mileage is fixed, so a car driven much more or less loses more or less than shown. Plug-in
  hybrids are measured to age 6, electric cars to 8, hybrids to 10; older ones borrow a curve. One model can differ from
  its group: of eight cars checked by hand, five lost an amount inside the range in the guide's last year.
- **Impact:** ownership side only; the likely range is shown in the badge.
- **How to fix:** loss per brand or model once more years exist; a mileage term when km per year is entered.
