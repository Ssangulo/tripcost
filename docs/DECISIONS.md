# Decision log

Append-only. Every decision that shapes the calculator gets one entry here, so nothing drifts
silently. Rules:

- Never edit the substance of an old entry. To change a decision, add a NEW entry and set the old
  one's status to `superseded-by D-###`. If the new one contradicts a confirmed decision, flag it to
  Daniel BEFORE changing anything.
- Status is one of: `proposed` (Claude's call, open to change), `confirmed` (Daniel said yes —
  quote or describe where), `superseded-by D-###`.
- `CLAUDE.md` → "Decided by Daniel" may only cite `confirmed` entries. `tests/decisions.test.js`
  enforces this (run `node --test`).

Format of an entry:

```
### D-### Title
- Date: YYYY-MM-DD
- Status: proposed | confirmed | superseded-by D-###
- Confirmed: how/where Daniel confirmed it (only when confirmed)
- Decision: …
- Why: …
```

---

### D-001 Phase 1 = calculator for Daniel's own car
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: Phase 1 is a "simple" calculator for a 2006 VW Passat B6 Variant 1.9 TDI (BKC) in Norway.
- Why: start narrow, with a car whose history is fully known (Daniel's Passat project).

### D-002 Built to grow
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: everything must extend to Phase 2 (more cars, countries, route tolls/ferries) without rewriting.
- Why: the long-term goal is a product (possibly monetised), not a one-off.

### D-003 Phase 1 adjustable variables
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: (1) fuel consumption L/100 km, (2) fuel price, (3) tyre cost, editable default, low
  priority, (4) wear and use cost, one conservative estimate for Phase 1, (5) optional total cost per
  km including ownership.
- Why: these are the costs people forget besides fuel.

### D-004 Web page first, app later
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: an HTML web page first; possibly a Play Store app later.
- Why: fastest to build and share; an app can wrap the same code.

### D-005 Public GitHub repo, reproducible and transparent
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: all calculations and models live in a GitHub repository, reproducible and transparent.
- Why: trust: every number must be checkable.

### D-006 Large tasks split into Plan Mode sessions with agents
- Date: 2026-12-04
- Status: confirmed
- Confirmed: written by Daniel in the original CLAUDE.md
- Decision: big tasks, above all the per-model wear estimate, are split into individual Plan Mode
  sessions spread across agents.
- Why: avoid shortcuts and lazy estimates.

### D-007 Labour: workshop rate by default, DIY switch + adjustable rate
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the planning session, 2026-12-04 ("use workshop rate as default, but
  introduce a switch option for DIY … leave the option to be entered a value as a slide bar")
- Decision: wear and repair costs count labour at a workshop hourly rate by default. A DIY switch sets
  labour to 0, and a slider plus a number field allows any rate in between.
- Why: the workshop rate is what a typical owner pays; DIY owners like Daniel can switch.
  Consequence: the wear table stores parts cost and labour hours SEPARATELY per item.

### D-008 Result: marginal cost first, "including ownership" beside it
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the planning session, 2026-12-04 ("Both, marginal first")
- Decision: the headline figure is what the trip adds (fuel, tyres, wear, plus trip extras). The
  cost including ownership (insurance, depreciation, …) is shown next to it. The two are never mixed.
- Why: answers both "should I take the car?" and "what does driving really cost me?".

### D-009 Languages: English, Norwegian (bokmål), Spanish from day one
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the planning session, 2026-12-04
- Decision: all UI text lives in one strings file per language (`src/i18n/{en,nb,es}.json`).
- Why: Norway now, Spain next; retrofitting translation is expensive.

### D-010 Car defaults come from Daniel's own figures where he has them
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the planning session, 2026-12-04 ("I'll give them next message")
- Decision: fuel use, tyre costs, job costs, purchase price and insurance come from Daniel. Anything
  he can't supply is a researched estimate, labelled as such with its source.
- Why: CLAUDE.md principle: no invented numbers.

### D-011 Stack: static HTML + vanilla JS modules, no build step
- Date: 2026-12-04
- Status: proposed
- Decision: `index.html` + ES modules; calculation model as pure functions in `src/model/`, tested
  with `node --test`; car/country data as JSON where every number carries a `source`; hosting on
  GitHub Pages; later an installable PWA, wrapped for the Play Store via TWA or Capacitor.
- Why: no toolchain to rot; the same files work offline, on the web and inside an app wrapper.

### D-012 Cost model structure
- Date: 2026-12-04
- Status: proposed
- Decision: cost per km = sum of independent components (fuel, tyres, wear, later more), each with its
  own defaults and a documented low/high. Trip marginal cost = km × marginal rate + manual tolls/ferries/
  parking. Ownership cost per km = fixed yearly costs ÷ annual km. The result shows a low–high range.
- Why: new components (roof box, tyre types, route tolls) plug in without touching the others; a range
  is honest about uncertainty and cheap to build now.

### D-013 Wear model = component table, researched in its own session
- Date: 2026-12-04
- Status: proposed
- Decision: wear = Σ (parts + labour hours × rate) / interval_km over a per-model component table,
  plus an allowance for unplanned repairs. The Passat table is researched in a separate Plan Mode
  session with agents (D-006). Until then the UI shows a clearly marked placeholder.
- Why: satisfies D-006 and D-007; the per-item table is what makes "per car model" possible later.

### D-014 Design system
- Date: 2026-12-04
- Status: superseded-by D-024
- Decision: plain CSS custom properties (scales/easing from Open Props, grey/accent steps from Radix
  Colors, values copied into the repo), light/dark via `light-dark()`, self-hosted Inter with tabular
  figures, all assets vendored (no CDN). Our own `DESIGN.md`. Layout: sticky result card, one stacked
  breakdown bar, every input = slider + number field, "assumptions & sources" disclosure per value.
- Why: no build step, offline-capable, ports unchanged into an app; licences are MIT/OFL.

### D-015 Licences
- Date: 2026-12-04
- Status: proposed
- Decision: MIT for code; CC BY 4.0 for data and documentation.
- Why: open and reusable while requiring attribution. Revisit before any commercial launch.

### D-016 Drift safeguard = this log + a test
- Date: 2026-12-04
- Status: proposed
- Decision: this append-only file is the record of decisions; `tests/decisions.test.js` fails if
  CLAUDE.md's "Decided by Daniel" cites a decision that is missing, unconfirmed or superseded, or if
  that section holds a bullet without a decision id.
- Why: CLAUDE.md asked for a mechanism that leaves a record and prevents silent drift.

### D-017 Trip inputs in Phase 1: return trip, people sharing, manual tolls/ferries/parking
- Date: 2026-12-04
- Status: proposed
- Decision: the trip group has distance, a return-trip switch (doubles distance-based costs, not the
  fixed extras), people sharing the cost (per-person figure), and hand-entered tolls, ferries and
  parking. These three are fixed amounts per trip, part of the marginal cost.
- Why: cheap to build, and they answer the real questions ("what do we each owe?"). Phase 2 fills
  tolls and ferries from the route into the same fields.

### D-018 The range only reflects values marked Assumption or Placeholder
- Date: 2026-12-04
- Status: proposed
- Decision: values Daniel supplied or that come from an official source are treated as exact. Each
  estimate has a documented low/high. When the user moves it, the same relative spread follows the
  new value.
- Why: inventing a ± on numbers Daniel measured himself would be fake precision in the other direction.

### D-019 Season switch presets consumption
- Date: 2026-12-04
- Status: proposed
- Decision: Summer/Winter switch sets consumption to the car's seasonal figure (5.7 / 6.5 for the
  Passat); the slider stays free. Phase 2 tyre types (summer/studless/studded) can hang off the same switch.
- Why: Daniel's consumption differs clearly by season.

### D-020 Working name "Tripcost"
- Date: 2026-12-04
- Status: proposed
- Decision: "Tripcost" as a working name in the UI only.
- Why: needed something on screen. A real name (and domain/trademark check) is a business decision for Daniel.

### D-021 Interim wear placeholder: 0.50 NOK/km parts + 0.3 labour hours per 1,000 km
- Date: 2026-12-04
- Status: proposed
- Decision: until the wear study (D-013) delivers the component table, the Passat uses these two
  placeholder values (0.89 NOK/km at the workshop rate, 0.50 DIY), labelled "Placeholder" everywhere
  and bounded 0.5x to 2x in the range.
- Why: the page must show a number for wear (D-003) and keep parts and labour separate (D-007). These
  are stand-ins, not estimates, and are meant to be thrown away.

### D-022 Tyre wear by tyre type deferred; assumptions get a register
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("winter tires last less? something to implement in the future not
  now. record your assumptions clearly and how to fix them in the future")
- Decision: Phase 1 uses one tyre life for all sets. Different wear for summer/winter/studded tyres
  is a Phase 2 feature. Every assumption is recorded in `docs/ASSUMPTIONS.md` with its impact and how
  to replace it; data values cite their assumption id, enforced by `tests/assumptions.test.js`.
- Why: keep Phase 1 small without hiding what is guessed.

### D-023 Public GitHub repo "tripcost", hosted on GitHub Pages
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answers, 2026-12-04 (visibility "Public", name "tripcost")
- Decision: the code lives in a public GitHub repo named `tripcost`; the page is served by GitHub
  Pages from `main`, repository root (`.nojekyll` so files are served as-is).
- Why: free hosting, and public fits the "reproducible and transparent" rule (D-005). The brand,
  data and any future app remain Daniel's; revisit before monetising.

### D-024 Design direction v2: pump-display result panel, road-signage type (supersedes the visual part of D-014)
- Date: 2026-12-04
- Status: proposed
- Decision: the direction in DESIGN.md: dark result panel holding the trip cost and the "×
  what you pay at the pump" line; Barlow / Barlow Semi Condensed instead of Inter; no group numbers
  or dot-joined meta; badge doubles as the source button; example inputs carry no source.
- Why: Daniel asked for a deep, more professional design pass using the frontend-design plugin.
  v1 read as a generic SaaS calculator; v2 grounds type and the hero in the subject (road signs,
  the fuel pump). Daniel liked v1, so this stays proposed until he has seen v2.

### D-025 Method and sources live in the repo, not in the interface
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("Remove everything from 'how it's calculated' and below to the
  repo... not present in the tool interface"; "remove fuente for distance")
- Decision: the page has no method, sources table or footer. Formulas: `docs/METHODS.md`;
  defaults + sources: `docs/SOURCES.md`, generated by `node scripts/sources.mjs` and kept fresh by a
  test; assumptions: `docs/ASSUMPTIONS.md`. Per-value sources stay available behind each badge,
  except for example inputs such as distance.
- Why: the tool should feel like a product; the transparency moves to the repository.

### D-026 Display currency switch NOK / EUR at a fixed official rate
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("make a switch next to languages that lets you use euro also - use
  the current conversion and leave it fixed for now and write this pending fix for the future")
- Decision: a NOK/EUR switch beside the language switch. The model always computes in the country's
  own currency (NOK); conversion happens only at display and input (`src/ui/format.js`). Links store
  NOK values plus `cur=EUR`. The rate is Norges Bank's official rate of 3 Dec 2026 (1 EUR = 10.677 NOK),
  stated on the page whenever EUR is shown. Per-km amounts show 3 decimals in EUR. Automatic daily
  updating is pending: A-11, BACKLOG B-01.
- Why: Spain is the next market; a fixed, dated, official rate is honest until automation exists.

### D-027 Share card
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("Lets make a share card! that sends the trip cost")
- Decision: the result can be shared as a card with the trip cost. How it works is D-028.
- Why: sharing the cost (e.g. splitting a trip with friends) is the natural next step after
  calculating it.

### D-028 How sharing works
- Date: 2026-12-04
- Status: proposed
- Decision: a Share button in the result panel opens a dialog with a 1200×630 card drawn in the
  browser (`src/ui/card.js`, pump-display style). Phones get the native share sheet with the image,
  text and link. Every device can copy the link and summary, or download the image. A pasted link
  previews with one generic card (`og.png`, rendered from `scripts/og.html`): a static site can't
  produce a preview per trip (BACKLOG B-02).
- Why: works on GitHub Pages with no server; the image looks like the product.

### D-029 The interface does not name the car
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("remove any reference to passat in the calculator tool")
- Decision: no car model appears anywhere a user sees: header, share card, source notes. The car
  preset still lives in `data/cars/` and is described in the repo docs. Subtitle and link-preview
  text are just "Fuel is only part of it." in every language.
- Why: the tool should read as a general product, not as one person's car.

### D-030 Route planner: Valhalla live, Statens vegvesen as the offline reference
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the route-planner planning session, 2026-12-04 (routing: "Both")
- Decision: the live page routes with the free FOSSGIS Valhalla server (no key, works from GitHub
  Pages, 2–3 alternatives, toll/ferry flags per step; at most 1 request per second). Statens
  vegvesen's route planner API (v3, credentials by email) is used only offline: recorded reference
  routes in the tests check our toll and ferry totals. Credentials never enter the repo.
- Why: keeps the site on GitHub Pages with no server, while an official source still checks the sums.

### D-031 Map: custom vector style that matches the app
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the route-planner planning session, 2026-12-04 ("Custom style,
  matches the app")
- Decision: MapLibre GL (copied into `vendor/`) on OpenFreeMap vector tiles, restyled with the
  app's tokens: quiet greys, light and dark, route and toll colours from the data palette.
- Why: the map should look like part of the product, including the dark mode.

### D-032 Toll prices: NVDB rules + own sourced tables for the big city rings
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the route-planner planning session, 2026-12-04 ("Base prices + own
  city tables")
- Decision: all toll stations, base prices, rush hours, hour rule and charging direction come from
  NVDB (object type 45, NLOD). For Oslo, Bergen, Trondheim, Nord-Jæren and Kristiansand we keep our
  own price tables taken from each operator's price page (fuel type, AutoPASS discount, valid-from
  date, source URL). A price that rests on NVDB alone is labelled "estimate".
- Why: NVDB is open and complete for locations and rules, but its prices are stale in places (Oslo)
  and carry no fuel-type split.

### D-033 Ferry prices: copy the AutoPASS price list in, ask for permission in parallel
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel's answer in the route-planner planning session, 2026-12-04 ("Copy it in, ask
  for permission")
- Decision: a scheduled GitHub job copies the price list published on autopassferje.no/priser into
  `data/ferries/` with source and date, joined to NVDB ferry routes (object type 770). Daniel emails
  Statens vegvesen / AutoPASS asking for permission or an official file. Routes without price data
  show "price unknown", never 0.
- Why: it is the only per-route, per-vehicle-class price list; it states no licence, so the
  question is asked openly instead of ignored.

### D-034 Map attribution line (flagged against D-025)
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("OK to D-034 and D-035")
- Decision: the map shows one small attribution line (OpenStreetMap/OpenFreeMap, Statens vegvesen
  NLOD, Kartverket). Nothing else about method or sources appears in the interface.
- Why: those licences require visible attribution. D-025 (confirmed) keeps method and sources text
  out of the UI, so this needs Daniel's OK before it ships.

### D-035 Return trip with a route: price the reverse route (amends D-017 for route mode)
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel, 2026-12-04 ("OK to D-034 and D-035")
- Decision: when tolls and ferries come from a route and the return switch is on, the way back is
  fetched as its own route and priced, instead of reusing the outbound amounts. Hand-entered
  extras keep D-017's behaviour.
- Why: one-way toll stations and rush hours make the way back cost a different amount.

### D-036 Route planner architecture and phases
- Date: 2026-12-04
- Status: proposed
- Decision: plan in `docs/ROUTE_PLAN.md`. Pure pricing engines in `src/model/route/` (no fetch),
  generated datasets in `data/tolls/` and `data/ferries/` with dataset-level sources and a weekly
  refresh job, network adapters in `src/route/`, UI in `src/ui/map.js` + `src/ui/route.js`.
  `compute()` stays unchanged; every alternative route gets its full trip cost. Built in phases
  R0–R4, each its own Plan Mode session with agents (D-006).
- Why: same separation as Phase 1 (D-011, D-012), so the route layer plugs into the existing model.

### D-037 Toll charged direction derived from road geometry
- Date: 2026-12-04
- Status: proposed
- Decision: for one-way stations, compute the heading of the NVDB road link at the station's
  position (flipped for links running against metering and for "Mot metrering") and store it as
  `chargedHeading`. Checked against rutepris `belastesKurs` and 5 hand-checked stations; stations
  that can't be resolved count as two-way and are listed. Details: `docs/ROUTE_PLAN.md` → Phase R0.
- Why: NVDB toll points carry no heading, and wrong direction = a toll charged or missed.

### D-038 City toll tables are hand-curated, not scraped
- Date: 2026-12-04
- Status: proposed
- Decision: one JSON per city project with validity periods and a source URL + checked date per
  price; the refresh job opens a GitHub issue before a period expires and monthly as a re-check reminder.
- Why: scraping div markup breaks silently; a wrong price that looks official is worse than a stale
  one flagged as stale.

### D-039 Data refresh job commits only small, green changes
- Date: 2026-12-04
- Status: proposed
- Decision: weekly rebuild + tests; commit to `main` only if green and small (≤ 5 % stations/crossings
  added or removed, no price moves > 50 %), otherwise open a PR for Daniel.
- Why: keeps data fresh without letting a bad fetch publish wrong prices unseen.

### D-040 Toll stations without a city table: 20 % off with an AutoPASS tag
- Date: 2026-12-04
- Status: proposed
- Decision: for stations priced from NVDB, a driver with an AutoPASS agreement/tag pays 80 % of the
  NVDB price (takstgruppe 1), the national standard discount. City tables use their own columns.
- Why: NVDB carries no discount field; the 20 % rule is the national standard for small vehicles
  (A-17 records its source and limits).

### D-041 Route matching tolerances
- Date: 2026-12-04
- Status: proposed
- Decision: a toll station is passed within 30 m of the route; a one-way station needs the direction
  of travel within 70° of its charged heading; passes more than 300 m apart count separately; a ferry
  leg matches a crossing whose quays lie within 1.5 km of the leg's ends.
- Why: 30 m / 70° follow rutepris and catch both carriageways' gantries without picking up parallel
  roads; Valhalla's ferry ends lie up to ~150 m from NVDB quays. The reference-route tests (R1)
  check these values against Statens vegvesen's own station lists.

### D-042 Prices outside their published period are flagged, never extrapolated
- Date: 2026-12-04
- Status: proposed
- Decision: a trip dated after a price list's last day still uses the last published price, with a
  flag the interface must show ("price list ends …"); no inflation or guess is applied. The same
  applies before a period starts (flag `price-period-not-started`).
- Why: a guessed future price would look official; the flag keeps the result honest until the
  refresh job brings the new list.

### D-043 Toll matching also checks the station's own road (extends D-041)
- Date: 2026-12-04
- Status: proposed
- Decision: besides D-041's 30 m / 70° / 300 m, a passing needs the route within 4 m (carriageway
  links) or 15 m (single centreline of a divided road) of the station's position on its NVDB road
  link; a two-way station needs the route within 45° of the road axis; NVDB objects within 50 m of
  each other along the route count as one charging point.
- Why: the reference routes (Statens vegvesen's own station lists) showed the 30 m radius alone
  charged ramps and parallel roads (Lysaker, Strandveien, Tonstad …) and double-charged gantries with
  two NVDB objects (Endalausmarka, Hofstad …): up to 64 kr too much on a trip. After the change 19 of
  24 reference routes agree exactly with Vegvesen; the other 5 are listed data questions. On the
  Valhalla (OpenStreetMap) routes matched stations lie ≤ 0.7 m / ≤ 10.7 m from the link point, and
  every station rejected just beyond the limits was a correct rejection (checked by hand).
  Risk: where OpenStreetMap's road line strays further from NVDB's, a real toll could be missed (the
  cost errs low); R2 adds Valhalla's own toll-gantry nodes as a second signal to catch that.


### D-044 Valhalla client: one polite queue, a memory cache, typed errors
- Date: 2026-12-04
- Status: proposed
- Decision: `src/route/http.js` is the only fetch wrapper for the router. One serial queue keeps
  at least 1.1 s between sends (re-checked after each sleep). A request cancelled while queued frees
  its slot. Timeouts are 20 s for `/route` and 15 s for `/trace_attributes`. `/route` gets at most
  one retry, after 2 s, and only when offline or on a 5xx answer; 429 and traces are never retried.
  Every body carries `id: 'tripcost'`, since a browser cannot set a User-Agent. Answers are cached
  in memory only, in an LRU of 20 keyed on coordinates rounded to 5 decimals + costing +
  alternatives. Departure, fuel and tag are not part of the key, so changing them never refetches.
  Errors reach the UI as codes: offline, timeout, rate-limited, unavailable, no-route (442),
  bad-location (171), too-far (154), aborted, bad-response.
- Why: FOSSGIS asks for at most 1 request per second and gives no uptime guarantee (D-030). A live
  smoke test (Trondheim⇄Oslo with the way back) made 8 requests, the closest 1,100 ms apart.

### D-045 Times along the route come from Valhalla's per-edge times (amends A-19)
- Date: 2026-12-04
- Status: proposed
- Decision: each route is traced with `/trace_attributes` (`edge_walk` on its own polyline). The
  cumulative time at every edge's end node replaces the per-maneuver spreading; within an edge, time
  is still spread by length. This is used only when all of these hold, otherwise the maneuver timing
  stays:
  - the answer's shape matches the request (same vertex count, every vertex within 1 m);
  - edges are contiguous and times never decrease;
  - the total agrees with the route summary within max(2 s, 0.5 %).
  Times are never rescaled.
- Why: on the 23 reference trips, maneuver spreading put toll-station times off by up to 3 min
  (Oslo inbound −186 s, outbound +136 s). That is enough to move a passing across a rush or
  hour-rule boundary. Edge timing passed every check on 22 of 23 trips. On ferry legs the edge time
  equals the maneuver time. The one rejection (no-toll trip 0, +27 s) is a node cost that `/trace_attributes`
  adds and `/route` does not; rescaling would have spread that error over the whole trip.

### D-046 OpenStreetMap toll gantries as a second toll signal (extends D-043)
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-04: "For D-046, accept the warning" (the "possible toll not identified" warning is shown; it never changes the price). The 500 m ferry-terminal rule is part of this entry.
- Decision: the trace's `toll_gantry` nodes are checked against the matched stations. Each gantry
  gets exactly one status:
  - in-ferry: on a ferry leg, or unexplained and at most 500 m before one (a ferry check-in lane);
  - explained: an NVDB station hit within 100 m along the route, whatever its outcome;
  - ignored: on a sourced stale-gantry list (±30 m; empty today);
  - rescued: otherwise, the best station within 100 m rejected *only* by the link check, under the
    same direction rules, becomes a passing flagged "rescued by gantry" (at most one per gantry);
  - unmatched: anything else, shown as "possible toll not identified". It is never a price, never
    0, and never changes `complete`.
  A missing gantry never removes a toll.
- Why: D-043's link check can miss a real toll where OSM's line strays from NVDB's. On the 23
  traced reference trips: every gantry next to a station lay 0–42 m from it along the route (E6
  Lodalen 73 m); there were no rescues and no unmatched gantries; and two charged stations (E6
  Dal–Boksrud, Boksrud–Minnesund) have no gantry in OSM. The only two unexplained gantries were
  check-in lanes 370 m before Mortavika (OSM node 7355086897) and 322 m before Moss
  (node 13255365327). Hence the ferry-terminal rule, applied only after the rescue step so it
  never hides a rejected station.

### D-047 The trip plan is progressive
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-04: by default the way back leaves on arrival, and the user can select a return time (R3 adds that input; until then `returnDepartureAssumed` marks the default).
- Decision: `planTrip` (`src/route/plan.js`) works in this order:
  1. It fetches the way out, then the way back (D-035), and prices every alternative at once with
     maneuver timing.
  2. It traces the alternatives one at a time: first route out, its way back, then the others.
  3. It reprices each alternative as its trace lands, and reports after every step.
  If a trace fails, that alternative keeps its maneuver timing (gantry check "unavailable"). If the
  way back fails, the way out is kept. A cancel stops everything still pending. `reprice()` changes
  departure, fuel, tag or discount with no request. Without a return time, the way back is priced
  as leaving on arrival, and the plan says so (`returnDepartureAssumed`).
- Why: with the way back, a full plan needs up to 8 requests (about 8 s at 1 request per second).
  Progressive pricing shows prices after about 1 s and refines them after.

### D-048 Geocoding: Kartverket addresses and place names, ranked by us
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-04: Norway only for now; more countries will be added soon, so the Norway filter (`parsePlaces` drops names with no kommune) must stay easy to widen per country (D-002).
- Decision: both APIs are queried in parallel with a prefix search (50 place names and 20
  addresses, slim `filtrer`). A fuzzy retry happens only when both return nothing. We rank the
  results ourselves:
  - when the query has a house number, addresses come first;
  - otherwise settlements come first, then addresses, then other places, and nature features last;
  - an exact name match comes before a prefix match.
  Duplicates are removed (a town and its "X kommune" become one result; one address per street when
  no number was typed). Names abroad, which have no kommune, are dropped, because prices are
  Norway-only. A typed coordinate needs no request. Autocomplete waits for 2 characters and 250 ms,
  and a newer input cancels the older one. Results are rounded to 5 decimals, the same as the router
  cache key, so a shared URL reproduces the request without geocoding again.
- Why: the place-name API has no type filter. For "Ål" its top 10 holds islands, fjords and Danish
  Ålborg but not the town of Ål, which is 16th of 50. Nominatim forbids autocomplete. Live check on
  2026-12-04: Steinkjer, Ål, Lillehammer (typed "Lillehamer") and "Kongens gate 1 Trondheim" all come
  first.

### D-049 Route data is loaded only in route mode
- Date: 2026-12-04
- Status: proposed
- Decision: `src/route/data.js` loads the toll and ferry datasets (about 1.4 MB) the first time a
  route is planned, not when the page opens. The city-table file names are listed in code, and a
  test checks the list against `data/tolls/projects/`.
- Why: the page must stay quick and keep working with manual values (D-017). A browser cannot list
  a folder.

### D-050 Uncertain prices are tagged on each item
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-04: "To show prices that are unknown make it a tag as you proposed."
- Decision: in the route UI (R3), each toll passing and ferry crossing whose price is not certain
  carries a small tag on that item: "estimate" (NVDB-only price, D-032), "price unknown" (D-033;
  left out of the sum, never 0) or "price list ended" (D-042). There is no separate summary line
  per route. The tag text is localised in en/nb/es (D-009).
- Why: the tag sits next to the number it qualifies, so the user sees which item is uncertain
  without a separate explanation, and no method text enters the UI (D-025).

### D-051 An "I have an AutoPASS tag" tick box when planning a route
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-04: "Make a tick box whether you have AutoPASS or not when
  planning the route for the user." Then: "leave the box unticked by default. Make the choice have
  memory. And use your logic for the ferry agreements."
- Decision: the route planner (R3) shows one tick box, "I have an AutoPASS tag". Ticked:
  - tolls use the tag prices (the city table's agreement column, otherwise 20 % off, D-040);
  - ferries use the AutoPASS "with tag" price (`tag10`).
  Changing it reprices every route without a new request (`reprice`, D-047). The box starts
  unticked, which errs high, as elsewhere in the model, and the choice is remembered between visits,
  like the other inputs. The prepaid ferry agreements (30/40/50 %) are not part of this tick box;
  whether to offer them as a separate optional choice is left to the R3 plan (Claude's call).
- Why: the tag changes most toll and ferry prices, and the user knows whether they have one.

### D-052 Route planning comes first, with no mode switch; the map sits inside Trip
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in the R3 planning session, 2026-12-04: chose "Route mode first", "Left,
  inside Trip" for the desktop map, and "No switch, × clears" when asked whether to keep a
  "Plan a route | Enter by hand" switch.
- Decision: From/To sit at the top of the Trip group on every visit. There is no route/by-hand
  switch: the distance, toll and ferry sliders stay below and editable, and the route's × clears
  it back to the hand-entered values. On desktop the map sits in the left (controls) column inside
  Trip, about 340 px high, with the route cards under it; the result panel stays sticky on the
  right. On phones the map is a strip about 260 px high that can expand to full screen. The map
  library and route data load only once someone starts using From/To (extends D-049).
- Why: the route is the most accurate way to get distance, tolls and ferries, so it leads; a mode
  switch would add a state without adding meaning, since the badges already show where each value
  comes from.

### D-053 A card's toll or ferry total carries the "price unknown" tag when an item was left out
- Date: 2026-12-04
- Status: confirmed
- Confirmed: Daniel in the R3 planning session, 2026-12-04: "Yes, tag the total too".
- Decision: extends D-050. When a route has a toll or ferry whose price is unknown (left out of the
  sum, never 0), the route card's Tolls or Ferries total shows the same small "price unknown" tag as
  the item itself. Still a tag on a number, never a summary line.
- Why: otherwise the card's total looks complete when it is not.

### D-054 Route values fill distance, tolls and ferries, marked "From route"
- Date: 2026-12-04
- Status: proposed
- Decision: the selected route sets `distanceKm`, `tolls` and `ferries`, each with a "From route"
  badge. Typing over one keeps the typed value (badge "Changed") until its reset button, which
  restores the route value; picking another route, changing the time or the AutoPASS box updates
  only the fields not typed over. Clearing the route restores the values from before the route.
  The URL stores which fields were typed over (`own`).
- Why: the plan's Integration rule ("editing one by hand overrides it") with a way back.

### D-055 A return trip's distance is the average of the two legs; compute() unchanged
- Date: 2026-12-04
- Status: proposed
- Decision: with a return trip, `distanceKm = (out km + back km) / 2` with the return switch on, so
  the model's trip km equals out + back exactly; tolls and ferries are the out + back sums (D-035).
  The distance hint shows both legs when they differ by 0.5 km or more.
- Why: keeps `compute()` and the URL format unchanged (D-036) at no loss of accuracy.

### D-056 Routes are chosen per direction; "on arrival" follows the chosen way out
- Date: 2026-12-04
- Status: proposed
- Decision: with a return trip, Out | Back tabs switch the cards and the map. Each direction has its
  own selected alternative. A card's total is the full trip cost with this route plus the selected
  route of the other direction. When the way back leaves "on arrival" (D-047), its departure is the
  chosen way-out route's arrival, not route 1's.
- Why: the user may take a different road home, and the tolls depend on which.

### D-057 Ferry agreements: an optional choice under the AutoPASS box, with a fallback order
- Date: 2026-12-04
- Status: proposed
- Decision: resolves D-051's open point. While "I have an AutoPASS tag" is ticked, a select offers
  the prepaid ferry agreements: none (default), private 50 %, business 40 %, Moss–Horten 30 %. It is
  remembered between visits. A crossing that does not offer the chosen agreement is priced at the
  tag price, then the full price (`priceFerries` takes a fallback order), flagged
  `discount-not-offered`.
- Why: regular ferry users on the west coast pay half; without a fallback, an agreement user would
  be charged the full price where the agreement doesn't apply (Moss–Horten 304 kr instead of 273.6).

### D-058 Departure and return times are Norwegian clock time
- Date: 2026-12-04
- Status: proposed
- Decision: the departure defaults to now, rounded up to 15 minutes. Times typed and shown in the
  route planner are Europe/Oslo time whatever the browser's zone; a note says so only when the
  browser's zone differs. The way back is "on arrival" or a picked time.
- Why: rush hours and price periods are Norwegian clock time.

### D-059 Route state in the URL
- Date: 2026-12-04
- Status: proposed
- Decision: `from`/`to` = `lat,lon,label` (5 decimals), `alt`/`balt` = `index:km`, `dep`, `ret`
  (`arrive` or a time), `tag`, `fdisc`, `own`. The URL wins for that page view but never overwrites
  the visitor's stored AutoPASS/agreement choice. A shared link plans the route once; the stored
  alternative is matched by index when its km is within max(0.5 km, 1 %), else the closest within
  that, else route 1 with a visible note that the shared route has changed. Distance, tolls and
  ferries stay in the URL, so a link still shows its numbers when routing is down.
- Why: links reproduce the sender's trip; OSM changes can reorder alternatives.

### D-060 Map: style built in code, price markers in Barlow, page-friendly gestures
- Date: 2026-12-04
- Status: proposed
- Decision: implements D-031. `src/ui/mapstyle.js` builds the style on OpenFreeMap's OpenMapTiles
  source from the app's `--map-*` tokens, light and dark (base-map labels use the tiles' Noto Sans,
  the only glyphs served). Alternatives grey, the selected route ink, ferry legs dashed. Toll, ferry
  and warning markers are HTML markers (Barlow, tabular figures), shown for the selected route only.
  Two-finger (cooperative) gestures so the page scrolls on phones. From/To pins can be dragged; the
  route then starts from the dragged point (A-23). The map follows the OS theme and the theme button.
- Why: a map that reads as part of the product, and a long form that is never trapped by the map.

### D-061 Matrikkel addresses are hidden from search
- Date: 2026-12-04
- Status: proposed
- Decision: search drops gnr/bnr addresses ("115/66") unless the query looks like one; reverse lookup
  prefers a street address, then a settlement, then a matrikkel address.
- Why: they mean nothing to most users and crowded out real places (open point from R2).

### D-062 The receipt itemises tolls, ferries and parking; the share card names the route
- Date: 2026-12-04
- Status: proposed
- Decision: when extras are above 0, the receipt shows indented Tolls / Ferries / Parking rows under
  the extras row (zero rows left out). The share card's footer adds "From → To" when a route is set,
  capped at about 48 characters. No car name anywhere (D-029).
- Why: with real tolls and ferries the single extras row hides what the route costs.

### D-063 The route UI ignores stale plan updates
- Date: 2026-12-04
- Status: proposed
- Decision: every plan gets an id and its own cancel; updates from an older plan are dropped, and a
  snapshot made with older price options (e.g. the AutoPASS box ticked mid-plan) is repriced before
  it is shown.
- Why: cached routes answer without checking a cancel, so a replaced plan could still report.

### D-064 Map price markers merge when they touch
- Date: 2026-12-05
- Status: proposed
- Decision: extends D-060. Price markers of the same kind closer than about 46 px on screen merge
  into one marker showing their summed price and a count ("kr 157 ×6"); its title lists every item.
  Each marker is placed clear of the From/To pins, of the markers already placed and of the
  attribution line (a few nearby offsets are tried). Recomputed after every move or zoom; the
  selected route card still lists every item.
- Why: on the first browser run, a city's tolls (e.g. six in Trondheim) piled up into an unreadable
  stack that hid the pins.

### D-065 No "Likely range" in the result panel
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: "remove the 'likely range' from the main box".
- Decision: the result panel no longer shows the low–high range under the total (amends D-012's
  "the result shows a low–high range"). The model's `range()` and the low/high bounds in the data
  (D-018) stay, documented in METHODS, for later use.
- Why: Daniel's call; the panel stays a single headline figure with distance and per-person.
