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
- Status: superseded-by D-092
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
- Status: superseded-by D-067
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
- Status: superseded-by D-068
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
  that can't be resolved count as two-way and are listed. Details: `docs/_archive/route-R0-R3.md` → Phase R0.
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

### D-066 Car picker: sourced figures for the user's own car; sliders move into a box
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel's brief for the wear-study session, 2026-12-05 ("the user types their car's
  brand, model and year (with autocomplete) and gets a sourced approximation … The current sliders
  move into a collapsible 'Use my own numbers' box")
- Decision: the user picks make, model and year (autocomplete) and gets sourced defaults for fuel
  consumption, wear and maintenance per km, and tyre cost. The sliders sit in a collapsible "Use my
  own numbers" box for anyone who wants to enter their own figures. The reference car keeps its
  own per-item table (D-013), built from Daniel's records. Plan: `docs/CAR_PLAN.md`, phases W0–W7.
- Why: makes the tool useful beyond one car, and keeps it simple for a general user while staying
  open for anyone who wants to adjust it.

### D-067 No season switch; one consumption figure, weighted by season length (supersedes D-019)
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05 ("For now remove the summer/winter for fuel consumption"; then chose
  "Weighted by season length" for the single figure)
- Decision: the Summer/Winter switch is removed. The reference car's consumption is Daniel's
  summer and winter figures (5.7 / 6.5) weighted by the length of the winter season, taken as the
  legal studded-tyre season outside Nordland, Troms and Finnmark (1 November to the first Sunday
  after Easter Monday, Statens vegvesen). The result is an assumption (A-28) with bounds 5.7–6.5.
  Old links with `season=winter` open at 6.5.
- Why: one figure is simpler for a general user; a weighted mean of Daniel's own figures is closer
  to a year-round average than either season alone.
- Note: amended by D-105 (2026-12-14): electric driving gets a Summer/Winter switch.

### D-068 The interface may name the car the user picked; never the reference car (supersedes D-029)
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "User's pick, share card too" when asked how to amend D-029
  for the car picker.
- Decision: the picker, a short "based on" line and the share card may show the car the user
  picked (make, model, year). The reference car is never named anywhere a user sees: it reads
  "Reference car (diesel estate, 2006)". Source notes never name it either. The repo docs and
  `data/cars/` may.
- Why: a picker has to show the user's own choice; the reasons for D-029 (a general product, not
  one person's car) still hold for the reference car.

### D-069 First visit: the reference car, unnamed, with an empty picker
- Date: 2026-12-05
- Status: superseded-by D-135
- Confirmed: Daniel, 2026-12-05: chose "Reference car, unnamed".
- Decision: a first-time visitor sees the reference car's figures and an empty picker that
  invites them to pick their own car. Existing links keep working.
- Why: the page shows a result at once, and nothing changes for links already shared.

### D-070 First picker release: petrol and diesel cars
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Petrol + diesel only".
- Decision: the picker covers petrol and diesel cars; non-plug-in hybrids count as petrol (or
  diesel). Electric cars and plug-in hybrids are a later phase (kWh, electricity price, charging),
  and so are tyre types (B-03).
- Why: combustion cars need no new inputs; EVs and PHEVs need their own model and data.
- Note: the later phase is D-103 (2026-12-14), `docs/_archive/ev-V0-V9.md`.

### D-071 Cars without their own table: archetype tables plus an age curve
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Archetypes + age curve".
- Decision: a few sourced component tables, built like the reference car's, one per archetype
  (fuel × size class). A picked model maps to its archetype by fuel and size data from the
  catalogue. The result is labelled "typical for <archetype>". A sourced age/km curve scales the
  repairs allowance (D-074).
- Why: no open per-model maintenance dataset exists (OFV and ADAC forbid copying; Autodata and
  HaynesPro are proprietary). Archetype tables keep every item traceable.

### D-072 Inputs: year from the picker, odometer optional
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Year + optional odometer".
- Decision: the year comes from the picker. The odometer (km on the clock) is optional; left
  blank, it is the sourced national average for a car of that age (SSB). Annual km stays in the
  ownership group.
- Why: age and km drive repairs; the odometer improves the estimate but is not required.

### D-073 Labour hours come from published workshop fixed prices
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Workshop fixed prices".
- Decision: a job's labour hours = (a Norwegian workshop chain's published fixed price − parts) ÷
  its hourly rate, each page cited by hand with its date. Labelled estimate. Never scraped.
- Why: there is no open source of labour times; a published fixed price is a checkable figure.

### D-074 Unplanned repairs count on the ownership side only
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Ownership side only".
- Decision: repairs (things that break, not scheduled service) are a yearly allowance by age and
  km, added into the "including ownership" figure, never into the headline trip cost. Amends
  D-013's "plus an allowance for unplanned repairs".
- Why: Daniel's call; the headline stays what a trip adds through scheduled wear.

### D-075 Items due by time only are ownership costs
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Ownership, like repairs" for brake fluid, coolant and rust
  protection.
- Decision: a component-table item with only a time interval (brake fluid every 2 years, coolant,
  rust protection) is a yearly ownership cost. Marginal wear counts the items that have a km
  interval. Rust spraying stays inside `otherPerYear` (A-06) so it is not counted twice.
- Why: they cost the same whether the car is driven or not.

### D-076 The picker stays behind a flag until archetype tables exist
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Hidden behind a flag".
- Decision: the picker is built and tested, but reachable only with `?picker=1` until the
  archetype tables (CAR_PLAN W5) exist. No picked car ever shows wear as 0 or a guess.
- Note: amended by D-099 (2026-12-11): the plate lookup goes live before W5, its wear tagged.
- Note: the flag ended with V6 (D-128, 2026-12-16): the archetype tables exist (V5).
- Why: a picked car with sourced consumption but no wear would understate the trip cost.

### D-077 A picked car shows no ownership figure until the user enters it
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Hide ownership for picked cars".
- Decision: insurance and depreciation have no open per-model source. For a picked car the
  "including ownership" figure is hidden until the user enters them in "Use my own numbers". The
  headline trip cost is unaffected.
- Why: showing the reference car's ownership costs for someone else's car would be made up.

### D-078 Every source is listed in the repo and in the README
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel's brief, 2026-12-05 ("Record all sources to make this reproducible and clear in
  the repo (and show it in the readme of the repo)")
- Decision: `data/sources.json` is a registry of every dataset and page the data uses (publisher,
  URL, licence, attribution, date retrieved, what it is used for, which files). `node
  scripts/sources.mjs` renders it into `docs/SOURCES.md` and a block of the README; a test fails
  when either is stale. Data values point to a registry entry with `source.ref`.
- Why: makes the data reproducible and the licences visible.

### D-079 New source kinds: published, estimate, typical
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-05: "OK to D-079, D-080 and D-081"
- Decision: besides owner / official / assumption / placeholder / missing / example:
  - `published`: a figure from a dated public page (a retailer's price, a manufacturer's
    schedule), with URL and date;
  - `estimate`: derived from sourced figures by a method in `docs/METHODS.md`; has low/high;
  - `typical`: an archetype value, not specific to the model; has low/high.
  A value computed from several nodes takes the weakest kind among them, in this order: owner,
  official, published, estimate, typical, assumption, placeholder, missing.
- Why: the badges must say how firm a number is; a sum is only as firm as its weakest part.

### D-080 A component table feeds the two wear inputs; a partial table never reaches the result
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-05: "OK to D-079, D-080 and D-081"
- Decision: wear = Σ (parts + labour hours × rate) ÷ interval km is linear in the rate, so a table
  gives exact defaults for the existing inputs: parts/km = Σ parts ÷ interval, labour h per
  1,000 km = Σ hours ÷ interval × 1,000. `compute()`, the URL keys and the user's overrides stay as
  they are. Until every km item has parts, hours and an interval, the table is "partial" and the
  interim placeholder (D-021) stays in use, tagged "estimate pending".
- Why: no rewrite of the model or old links (D-002), and no half-filled table understating wear.

### D-081 URL keys for the car; the box opens when the link holds own numbers
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-05: "OK to D-079, D-080 and D-081"
- Decision: the URL gains `car` (a catalogue variant id), `yr` (year) and `odo` (odometer); old
  links without them load the reference car. "Use my own numbers" opens by itself when the link
  carries a value that differs from its default. `picker=1` turns the picker on (D-076).
- Why: shared links must reproduce the sender's car and numbers.

### D-082 Oil service every 15,000 km (VW), counted per km
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-05: "Oil interval: 15,000 for VW"; then chose "Per 15,000 km"
  for how the trip cost counts it.
- Decision: the reference car's oil service (oil + filter) is a km item at VW's 15,000 km, not
  Daniel's own 7,000–11,000 km. VW's 1-year limit is recorded but not used: at ~13,500 km/yr it
  comes first, so the real yearly cost is about 11 % higher than the per-km figure (A-30).
- Why: the trip cost is marginal: each km uses 1/15,000 of an oil service.

### D-083 Parts prices: mid-range brands by default; budget and OE are the bounds
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Mid-range brand".
- Decision: each part's default price is a mid-range brand (Bosch, Mann, Febi, TRW, Valeo, …) at
  a Norwegian retailer, cited with URL and date. The budget aftermarket price is the low bound and
  the VW original (OE) price the high bound.
- Why: a middle figure; the bounds show what cheaper or genuine parts would do.

### D-084 Clutch kit + dual-mass flywheel is a km item in the trip cost
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "Trip cost, km item".
- Decision: the clutch kit and dual-mass flywheel count as a wear item with a sourced typical life
  in km and wide bounds, not as a repair (D-074).
- Why: they wear with use (km, starts, towing), like brakes.

### D-085 No seasonal tyre-swap item
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel, 2026-12-05: chose "No, leave it out".
- Decision: the twice-yearly summer/winter wheel swap is not in the wear table.
- Why: Daniel does it himself and does not want it counted.

### D-086 The reference car's item list
- Date: 2026-12-05
- Status: proposed
- Decision: km items: oil + filter, fuel filter, air filter, cabin filter (unless VW schedules it by
  time only), timing belt kit + water pump, serpentine belt, glow plugs, front pads, front discs,
  rear pads, rear discs (the brake items split by part, since pads and discs last differently),
  clutch kit + DMF, shock absorbers, gearbox oil (only if VW gives an interval). Time items
  (ownership, D-075): brake fluid, coolant, 12 V battery, wiper blades. Not counted, each with its
  reason in `wear.notCounted`: gearbox oil if VW calls it a lifetime fill, injector seals (a planned
  repair, W6), bulbs (negligible), A/C service (A/C is dead), rust protection (in `otherPerYear`).
- Why: every job a 2006 diesel estate needs on a schedule or by wear, once each.

### D-087 How each value in a component table is sourced
- Date: 2026-12-05
- Status: proposed
- Decision:
  - Interval: VW's schedule for the engine and model year (value, edition and page cited, text never
    copied), kind official/published.
  - Wear-limited parts (brakes, clutch/DMF, shocks, battery, wipers) have no VW interval: their
    life is an `estimate` with low/high from at least two published sources; the owner's history is
    a check, not the value.
  - Parts: per D-083, kind published.
  - Labour hours: per D-073, hours = (a chain's fixed price − parts at that chain) ÷ that chain's
    published hourly rate, kind estimate, bounds from a second chain.
  - A value that cannot be sourced stays `missing` (the placeholder then stays, D-080).
- Why: one checkable rule per value, so the table is reproducible (D-005).

### D-088 Time items reach the ownership figure as one read-only line
- Date: 2026-12-05
- Status: proposed
- Decision: once a table is complete, its time items' parts and hours per year go into
  `ownershipPerYear()` (which already accepts them, at the current labour rate, so DIY zeroes the
  labour). They are not sliders or URL keys; the ownership group shows one line, "Service due by
  time: N per year". A picked car without a table adds nothing (D-077).
- Why: D-075 puts these costs in ownership; a read-only line keeps the box from growing.

### D-089 Reference-car labour hours: fixed prices the owner looks up with his registration number
- Date: 2026-12-05
- Status: superseded-by D-090
- Confirmed: Daniel, 2026-12-05: chose "You fetch quotes" after the W4 scout found no chain
  publishing an hourly rate or a fixed price without a registration-number lookup.
- Decision: amends D-073 for the reference car. The fixed prices come from Norwegian chains'
  booking pages (e.g. Mekonomen, Snap Drive), which show them only after a registration number is
  entered; Daniel looks them up and sends the figures with the date. Hours = (fixed price − parts
  at that chain, when shown) ÷ the chain's hourly rate, when quoted. Kind owner, dated. Until the
  quotes arrive every `labourHours` stays `missing` and the table stays partial (D-080).
- Why: no Norwegian chain publishes the figures openly (checked 2026-12-05: Mekonomen, Snap
  Drive, Vianor, Autoexperten publish neither; Bilxtra, Biltema, AD and Bilfiks pages failed to
  load). The plate is the owner's, so the owner does the lookup.

### D-090 Labour: 1,300 NOK/h as a general Norwegian estimate; hours from published labour times
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-05: "Use a labour rate of 1300 NOK/hour as a general rule in
  norway. Put a disclaimer that is an estimation."; then chose "Published labour times" for the
  hours.
- Decision: supersedes D-089 and amends D-073. The workshop rate is 1,300 NOK/h for Norway, kind
  estimate (shown with the Estimate badge), bounds 900–1,800 NOK/h from two published price guides
  (both incl. VAT). A job's labour hours come from published repair-time sources for the car
  (at least two where possible), kind estimate, low/high from their spread; they are not derived
  from fixed prices. No plate lookups.
- Why: no Norwegian chain publishes a rate or fixed prices openly (D-089); a general rate and
  published job times are checkable and need nothing from the owner.

### D-091 Norwegian plate lookup as the first way to pick a car
- Date: 2026-12-05
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-11: Statens vegvesen answered yes to the use described in our
  request (free, non-commercial site; the proxy stores and logs nothing; source credited), with no
  conditions stated; "go ahead with the plate field build". Proxy deployed 2026-12-11
  (`https://tripcost-plate.tripcost.workers.dev`).
- Proposal: Daniel asked for it in chat, 2026-12-05: "add a bar for reg number search to get all data, engine included? With little norsk flag, otherwise user can enter model engine etc."
- Decision (proposed): the Car group gets a registration-number field with a small Norwegian flag.
  It looks the car up in Statens vegvesen's technical-data API, through a small proxy that keeps
  the API key secret and stores nothing. Below it, "or search make and model" keeps the EU-list
  search (W3) for cars from other countries and anyone who would rather not type a plate. The
  plate never goes into a share link; only the car fields do (D-081). Plan: `docs/CAR_PLAN.md`
  "Plate lookup (Norway)".
- Why: in Norway people know their plate, and one lookup gives the exact engine, mass, length and
  tyre size. Other countries' registers are not open in the same way, so the EU list stays the
  general route.
- Note: D-090's "No plate lookups" is about workshop price quotes for labour, not this.

### D-092 Work in one main session; subagents only by exception
- Date: 2026-12-11
- Status: superseded-by D-093
- Confirmed: Daniel approved the plan "Leaner workflow for tripcost, using ideas from icm-architect"
  in chat, 2026-12-11, which stated that approving it supersedes D-006. He asked for it because
  the workflow kept hitting the usage limit: "I still want to be ambitious and do things
  properly... but at the same time optimising the resources."
- Decision: supersedes D-006. Each task is one main session. Plan Mode is used only to start a
  phase, and the planning is done inline, without Explore/Plan agents. Subagents are the
  exception: (a) a broad read-only search where only the conclusion matters, or (b) truly
  independent, sizeable sets of files. Sessions read the root `CLAUDE.md`, then only the files its
  routing table names for the task (ideas from icm-architect: small router entry file, folder
  contracts as nested `CLAUDE.md`, "Do NOT load" lists, finished plans archived).
- Why: every agent starts cold and reads the same context again, so parallel agents multiplied
  token use without making the estimates better. D-006's goal (no shortcuts, no lazy estimates)
  is kept by what actually guards it: every number sourced (D-078/D-079), `node --test`, and
  Daniel's checks.

### D-093 Lean context by default; agents when Plan Mode judges them useful
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-11: "I like the new workflow ideas, but I also want to still
  use agents when plan mode by default consider is useful.... SO dont bee too strict with that
  rule tho..."
- Decision: supersedes D-092 and keeps its structure (router `CLAUDE.md`, folder contracts,
  "Do NOT load" lists, archived plans, one session per task, `/clear` between tasks). Agents are
  no longer an exception: Plan Mode follows its normal workflow and uses Explore/Plan agents, and
  agents for building, when it judges them useful for the task. They are not started by habit:
  a small, known change is done inline. Each agent's prompt names the files to read (from the
  routing table) and the "Do NOT load" list, so it does not re-read the whole repo.
- Why: D-092 was stricter than Daniel wanted. The token saving comes mostly from small, routed
  docs that every session and agent reads instead of the large ones; agents stay available where
  they make the work better.

### D-094 The base map shows by default at Trondheim; the pan limit covers Europe (amends D-052)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel approved `docs/_archive/europe-E1-E5.md` on 2026-12-11 (see "Daniel's answers"): routes
  anywhere in Europe, and the base map shown on first load at Trondheim, zoomed out.
- Decision: the map is created when its strip first scrolls into view (IntersectionObserver,
  falling back to `requestIdleCallback`), not when someone starts using From/To. This amends
  D-052's "the map library loads only once someone starts using From/To". It loads MapLibre and
  tiles only; the route data stays lazy (D-049). The first view is centred on Trondheim
  (10.395°E, 63.43°N) at zoom 3. The phone strip (page ≤ 560 px) uses zoom 2.5, so both show
  Scandinavia and northern Europe: about 56–69°N on the 620×340 desktop map, about 55–70°N on
  the 358×260 strip. The pan limit (`MAX_BOUNDS`) widens from Norway with margins to Europe,
  [[−32, 27], [50, 75]]. All are UI view constants in `src/ui/map.js`, not model values.
- Why: an empty grey box hid what the planner does, and Europe-wide routes (E3, E4) need the
  wider pan limit. The plan guessed zoom 4 / 3.3, but in the browser that showed only central
  Scandinavia, so the zoom was set from the measured map sizes instead.

### D-095 The fuel price is always visible, outside "Use my own numbers" (amends D-066)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel's answer of 2026-12-11 in `docs/_archive/europe-E1-E5.md` ("Daniel's answers"): the fuel
  price must be always visible and editable, outside "Use my own numbers".
- Decision: the fuel price leaves the box and sits in the "Your car" group, under the line that
  says whose figures these are and above the DIY switch. It is a plain number field (the slider
  control without its track, `opts.field` in `src/ui/controls.js`), labelled by the reference
  car's fuel ("Diesel price"; "Petrol price" ready for a petrol car). It keeps its source badge,
  reset and source text; its default still comes from `data/countries/no.json` (SSB 09654). It is
  shown in the display currency (kr/L or €/L, D-026); the model keeps NOK. Consumption stays in
  the box. The URL key `fuelPrice` and its "changed" rule are unchanged (D-081), but the box's
  "{n} changed" count, "Reset all" and opening-by-link now cover only the inputs inside the box,
  so a changed price neither counts there nor opens the box (the field is visible anyway). The
  box keeps the fuel group's per-km rate in its closed legend: that is a rate, not a count, and
  consumption still feeds it.
- Why: the pump price changes week to week and differs by station, so it is the figure people
  most often want to set; behind a closed box few would find it. Checked in the browser: visible
  on first load (en/nb/es, light/dark, desktop and 390 px); editing it changes the result; a link
  with `fuelPrice=30` restores 30.00 without opening the box; in EUR, 2.5 €/L stores 26.6925 NOK
  and four NOK⇄EUR round trips (and a focus/blur) leave it unchanged.

### D-096 Places across Europe: Photon beside Kartverket, a data-driven country list (widens D-048)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel's answers of 2026-12-11 in `docs/_archive/europe-E1-E5.md` ("Daniel's answers" and the
  E3 section he approved): routes anywhere in Europe; the country list as planned (EU27 + IS, LI,
  CH, GB, the Western Balkans, AD, MC, SM, VA, UA, MD; not RU or BY).
- Decision: search runs Kartverket (Norway, unchanged) and Photon (`photon.komoot.io`, OpenStreetMap
  data, `src/route/photon.js`) in parallel and ranks both with the D-048 rules. Photon types are
  prefixed `osm:` and slotted into the settlement order next to their nearest Norwegian type
  (By, osm:city, Tettsted, osm:town, …), and on a full tie Norway comes first: "Bergen" gives Bergen
  NO, then the Dutch and German Bergens. A Photon hit is kept only when its country is in
  `data/countries/europe.json` and its point is inside that file's box; in search its Norwegian
  hits are dropped (Kartverket covers Norway better). Photon is asked from 3 characters, with the
  map centre (else Trondheim) as location bias, English names for the English page and local names
  (as on road signs) for nb and es. It is a side source: a Photon failure, a 4 s timeout or a
  throttle (after a 429 it is left alone for 60 s) returns Kartverket's results alone, and such a
  partial answer is not cached. Kartverket's fuzzy retry still depends only on Kartverket finding
  nothing ("Lillehamer" finds Lillemer FR in Photon, and Lillehammer must still come first). A map
  click asks Photon only when Kartverket names nothing. A place abroad shows its country, named in
  the page language: suggestions "Town · Sevilla · Spain", the chosen place "Seville, Spain",
  "Rue de Rivoli, Paris, France". Kartverket's foreign-exonym drop (`parsePlaces`) stays. The map
  attribution is unchanged: Photon's data is OpenStreetMap's, already credited (D-034).
- Why: Kartverket has Norwegian data only, and Nominatim forbids autocomplete (D-048). Photon is
  free, keyless, CORS-open and made for search-as-you-type. The country list lives in data so it
  can be widened or narrowed without code (D-048's "easy to widen"). Assumption A-33. Checked in
  the browser (en/nb/es, light/dark, desktop and 390 px): Sevilla → Seville ES first; Hamburg → the
  German city first; Bergen → Bergen NO first, the Dutch one second; "Kongens gate 1 Trondheim" as
  before. Trondheim–Hamburg plans with one Valhalla `/route` request, and its Rødby–Puttgarden
  ferry shows "price unknown"; a shared link to it restores the route.

### D-097 Long trips: an OSRM sketch cut into Valhalla pieces; traces only inside Norway (amends D-030)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel's answers of 2026-12-11 in `docs/_archive/europe-E1-E5.md` ("Long trips: auto-split. An
  OSRM sketch, cut into pieces each routed by Valhalla and joined. This amends D-030") and the E4
  section he approved.
- Decision: when From→To is over 1,400 km in a straight line (FOSSGIS Valhalla refuses over 1,500 km,
  error 154), one request to FOSSGIS OSRM (`routing.openstreetmap.de`, car profile,
  `alternatives=1`, `steps=true`, `overview=false`) gives up to 2 sketches. Each sketch is cut into
  n = ⌈length / 1,300 km⌉ pieces of about equal road length; each cut is the vertex nearest its
  target (within 60 km) that lies in a driving step at least 2 km long, at least 500 m from the
  step's ends, never on a ferry or roundabout. Each piece is one Valhalla `/route` (`alternates: 0`)
  with the direction of travel as `heading` (± 45°) on both sides of each cut, so the joined route
  never turns round at a seam. `stitchTrips` appends the pieces' legs (fromValhalla already joins
  legs) and sums the summaries. A sketch whose piece fails is dropped; two sketches that come out the
  same (length and time within 0.2 %) count once; when none is left the trip fails 'too-far' (or with
  the network error that stopped it). Every request, OSRM included, goes through the one 1 req/s
  queue. The way back is split on its own (D-035). The page shows "Planning a long route… 3/8".
  OSRM only places the cuts: every km, minute and toll flag comes from Valhalla.
  Traces (D-045/D-046): `/trace_attributes` is sent only for the route's runs inside Norway
  (`data/countries/no-land-border.json`: a box around mainland Norway minus Sweden, Finland and
  Russia from Natural Earth 1:10m and two sea polygons, the Baltic/Gulf of Bothnia and Swedish
  Skagerrak/Kattegat waters; sea near the Norwegian coast counts as Norway; runs < 5 km apart are
  joined), each piece at most 15,000 points. A route wholly in Norway sends its legs exactly as
  before. A partial trace keeps the maneuver timing but its gantries count (`gantryCheck: 'ok'`);
  a route that never enters Norway sends no trace. The answer may repeat the last vertex once when a
  piece ends inside an edge (Svinesund bridge); that is accepted.
- Why: checked live on 2026-12-11. The E3 failure on Trondheim–Hamburg was FOSSGIS's trace limit of
  16,000 shape points (error 153; the route has 22,970), not distance (a 450 km piece traced fine).
  Trondheim–Madrid: OSRM 3,708 km, 2 sketches cut into 3 and 4 pieces, Valhalla's joined routes
  3,707 and 3,795 km (route 1 within 0.03 % of OSRM; the alternative is shorter than its sketch
  because Valhalla picks its own road between cuts). Its Norwegian tolls equal Trondheim–Oslo's
  (327 kr). Browser (en/nb, light/dark, desktop and 390 px): progress 0/1 … 7/8, 2 routes out and 2
  back, no console errors, requests ≥ 1.1 s apart; Oslo–Bergen unchanged. The second sea polygon
  was added after the Uddevalla bridge (Sweden, over water) showed up as a "Norwegian" run.

### D-098 Tolls outside Norway: one line, "price unknown"
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel's answers of 2026-12-11 in `docs/_archive/europe-E1-E5.md` ("Foreign tolls: one line
  'Tolls outside Norway: not included', tagged 'price unknown', so the card's toll total carries the
  tag (as D-053)").
- Decision: `normalize.js` keeps Valhalla's maneuver `toll` flag (`route.tollSpans`). A toll
  maneuver wholly in Norway never counts (Norwegian tolls stay NVDB's, D-032); one wholly outside
  Norway counts; one that crosses the border counts unless a Norwegian toll explains its flag (a
  matched passing or a traced toll gantry inside it). Any count gives one item `toll-abroad`
  ("Tolls outside Norway: not included" / "Bompenger utenfor Norge: ikke med" / "Peajes fuera de
  Noruega: no incluidos"), price null, tag "price unknown", placed where the first one leaves Norway,
  with no map marker; `complete` is false and the card's toll sum carries the tag (D-050/D-053).
- Why: the plan's first rule (the maneuver's midpoint outside Norway) failed on real data: on
  Trondheim–Madrid one maneuver runs 288 km from Oslo to Gothenburg, flagged by Oslo's tolls; a trace
  of its Swedish part (checked live) has no toll edge, yet its midpoint is in Sweden. With the
  refined rule the line starts at the Øresund bridge (km 789); Trondheim–Hamburg's ferry route has
  none, its two bridge routes have one; no reference route inside Norway gets one. Remaining risk,
  accepted: a foreign toll inside a border-crossing maneuver that also carries a Norwegian toll is
  missed (none seen).

### D-099 The plate field goes live before W5; a looked-up car's wear stays the placeholder, tagged (amends D-076)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-11: asked where the plate field goes while wear tables for
  other cars (W5) do not exist, chose "Live, wear tagged" over "Behind ?picker=1".
- Decision: amends D-076 for the plate lookup only (the make/model search stays behind
  `?picker=1`). The plate field (D-091) is on the live page. A looked-up car gets its own fuel
  consumption (official figure plus a sourced real-world gap), length and label. Its wear is not
  known yet, so the wear figure stays the placeholder and carries a visible tag in the result,
  never 0 and never presented as the car's own figure (D-080). Electric cars and plug-in hybrids
  get a "not supported yet" message (D-070).
- Why: in Norway the plate is the quickest way to the exact car, and fuel is the largest cost; a
  tagged placeholder keeps the wear gap visible instead of hiding the whole feature until W5.

### D-100 "Vehicle data: Statens vegvesen" under a looked-up car (second exception to D-025)
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel, 2026-12-11: approved the plate-field plan, which proposed this line and said
  it would be logged once he confirmed ("I promised Vegvesen to name them as the source").
- Decision: while a car looked up by plate is shown, one small muted line under the car line says
  "Vehicle data: Statens vegvesen" (en/nb/es). It is the second exception to D-025, beside the map
  attribution line (D-034). Nothing else about sources enters the interface.
- Why: Vegvesen's yes (D-091) was given on the understanding that the source is credited; the
  line sits next to the figures it qualifies and only while they are shown.

### D-101 A looked-up car's consumption is its official figure + 10 %
- Date: 2026-12-11
- Status: superseded-by D-116
- Confirmed: Daniel in the plate-field planning session, 2026-12-11: "Just use official consumption
  +10% always" and "Just use +10% of reg number hit everywhere with the option of the user
  entering its own value".
- Decision: consumption = official L/100 km × 1.10 for every car found by plate, whatever its test
  method (NEDC, WLTP, Vegvesen's "other") or fuel, the reference model included. The 10 % lives in
  `data/catalogue/gap.json` (kind assumption, bounds 0 to +20 %, A-34); the user overrides the
  figure under "Use my own numbers". No per-year or per-method gap (the ICCT NEDC series and the
  EC WLTP figures were weighed and set aside for now).
- Why: one simple, visible rule instead of a year-by-method model whose inputs exist only as
  chart readings; the reference car measures +5 % over its official figure, fleet studies more.

### D-102 A looked-up car in links: one `pc` key; the reference model keeps its wear table
- Date: 2026-12-11
- Status: confirmed
- Confirmed: Daniel, 2026-12-11: approved the plate-field plan (proposals 2 and 4); tyres stay
  the reference figures, untagged (his answer in the same session).
- Decision: a shared link carries the looked-up car as one versioned key,
  `pc=1~make~model~year~fuel~officialL100~lengthMm~cc~kW~engineCode~bodyCode`, which rebuilds the
  car with no lookup; never the plate, nothing in localStorage. Own numbers keep their own keys
  (D-081). A reply with make VOLKSWAGEN, a model containing PASSAT, engine code BKC and body code
  AC is the reference model: it gets the reference car's complete component table (W4) instead of
  the tagged placeholder; its consumption still follows D-101. Every looked-up car keeps the
  reference car's tyre figures, untagged (A-35).
- Amended: D-123 (2026-12-15): looked-up cars other than the reference model take their band's tyre price.
- Why: links must reproduce the sender's figures (D-081) without sending the plate (D-091); the
  W4 table was built for exactly that model and engine.

### D-103 Electric cars, plug-in hybrids and hybrids come into scope (follows D-070)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-14: "I would like to expand this tool for electric and
  hybrids", with a make/model/year/engine selector for cars without a Norwegian plate.
- Decision: the calculator prices four powertrains: petrol/diesel, self-charging hybrids (HEV),
  plug-in hybrids (PHEV) and battery-electric cars (BEV), both by plate and by the selector.
  Hydrogen, LPG, CNG and E85 stay "not supported yet". Plan: `docs/_archive/ev-V0-V9.md` (V0–V9). D-070
  described the first picker release; this is the later phase it named.
- Why: most new cars in Norway are electric; a trip-cost tool that refuses them misses most users.

### D-104 Cars without a Norwegian plate get Norwegian prices
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Norwegian prices for all" over energy prices per country
  and full country profiles.
- Decision: the selector only identifies the car (consumption, size, powertrain). Every price
  (fuel, electricity, labour, parts, tyres, tolls) stays the Norwegian default; users abroad edit
  them in "Use my own numbers".
- Why: smallest scope with no unsourced country data; country profiles can come later.

### D-105 A summer/winter switch for electric driving (amends D-067)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14, answering how the EV consumption default should be set:
  "Implement a summer / winter switch - Visible for now for EVs, but later we will incorporate
  this with summer / winter tires logic for all other cars consumption".
- Decision: BEVs (and the electric part of PHEVs) get a visible Summer/Winter switch, each season
  with its own sourced real-world factor over the official figure. Petrol and diesel keep D-067's
  single weighted figure until tyre types (B-03) bring the season to every car. Amends D-067 for
  electric driving only.
- Why: winter tests in Norway put EVs 12–32 % over their WLTP figure, far more than the
  petrol/diesel seasonal swing; one averaged figure would be wrong half the year.

### D-106 The season defaults from the trip date
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "From the trip date".
- Decision: the switch starts on Winter when the route's departure date (else today) falls in the
  studded-tyre season already used for A-28 (1 November to the first Sunday after Easter Monday);
  otherwise Summer. The user can flip it.
- Why: the right season with no input for most users, from a source the project already cites.

### D-107 EV electricity price: home battery first, then fast charging
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Automatic split by range".
- Decision: a BEV leaves with a home-charged battery; the km it covers (real-world range for the
  season, between a sourced departure level and reserve) cost the home price, every km after them
  the fast-charging price. Round trips continue the same battery unless the user ticks "I can
  charge at the destination". The receipt shows the two electricity rows; both prices are editable.
- Why: a long trip is mostly fast-charged at several times the home price; one blended price
  would misprice both short and long trips.

### D-108 Battery ageing counts on the ownership side only
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Ownership side only".
- Decision: EV/PHEV battery ageing is part of depreciation (ownership, D-008, entered by the user
  per D-077), never the headline trip cost. Documented in METHODS and ASSUMPTIONS.
- Why: battery capacity loss is driven mostly by time and is priced into resale value; like
  repairs (D-074), it is not what one trip adds.

### D-109 The selector is cascading: Make → Model → Year → Version
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Cascading steps".
- Decision: cars without a Norwegian plate are found in four steps, make by autocomplete, then
  model, year and version (powertrain, size, power; range for EVs), each step narrowing the next.
  It sits under the plate field. It goes public when the archetype tables exist (D-076 condition).
- Why: most users know make, model and year but not the engine code; four short steps finish
  quickly and never show an impossible combination.

### D-110 PHEV electric share: research default plus "How often do you plug in?"
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Research figure + simple choice".
- Decision: a PHEV's battery charge at departure comes from a choice: daily (full), sometimes
  (default: the real-world share of private PHEVs from published studies, sourced in V2) or rarely
  (empty); the exact share is editable. On a trip, electric km are capped by the real-world
  electric range; the rest burns fuel at the empty-battery consumption.
- Why: the official weighted figure underestimates real use 3–4×; real use depends on charging
  habits the user knows in one click.

### D-111 A full design pass over the whole page before release
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14: chose "Full design pass at the end".
- Decision: phase V8 of `docs/_archive/ev-V0-V9.md` reviews the whole page with the frontend-design skill,
  keeping the pump-display direction (D-024); Daniel approves before/after screenshots.
- Why: Daniel wants a professional-looking finished product; doing it after the new parts exist
  designs the page as it will really be.

### D-112 The car catalogue comes from the Dutch register (RDW open data)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-14: "I confirm D-112, D-113 and D-114".
- Decision: `scripts/build-catalogue.mjs` builds `data/catalogue/` from RDW's public-domain
  datasets (Gekentekende voertuigen + Brandstof): every passenger car registered in the
  Netherlands, new and used imports, with official L/100 km (NEDC/WLTP), Wh/km, electric range,
  hybrid class, kW, cc, mass and length. Only aggregates per version are kept (no plates). The EEA
  dataset (CAR_PLAN W3) becomes an optional cross-check. Supersedes CAR_PLAN W3's EEA source.
- Why: the EEA endpoints have been down since 2026-12-05 (still 503 on 2026-12-14); RDW is live,
  public domain, covers older cars and imports, and has the electric fields the EEA files lack
  before 2021.

### D-113 Picked cars follow the plate rules for consumption
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-14: "I confirm D-112, D-113 and D-114".
- Decision: a car from the selector gets official × (1 + gap) exactly like a looked-up car: +10 %
  for petrol, diesel and HEV (D-101); the V2 summer/winter factors for electric driving (D-105);
  the D-110 rule for PHEVs. Versions with no official figure show the archetype's, tagged.
- Why: one rule whatever the route to the car, so plate and selector give the same figure for the
  same version.

### D-114 Phase order for EV_PLAN: model, data, catalogue, plate, wear, UI, route, design, release
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-14: "I confirm D-112, D-113 and D-114".
- Decision: V1 model → V2 energy data → V3 RDW catalogue → V4 plate for EV/PHEV/HEV → V5
  archetype tables → V6 selector and electric UI → V7 route → V8 design → V9 release; each phase
  one session ending with the next phase's ready-to-paste prompt. V3 may run before or beside
  V1/V2.
- Why: the model and its data come first so every UI phase shows real, sourced numbers; the plate
  path (V4) gives Norwegian EV owners the feature before the larger selector work.

### D-115 Powertrain model details (EV_PLAN V1)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in chat, 2026-12-14: "I confirm D-115".
- Decision: (1) `compute()` takes `powertrain` ('ice' | 'hev' | 'phev' | 'bev', default 'ice') from
  the car, not from a user input; petrol, diesel and HEV keep the original arithmetic. (2) The
  result's `fuel` slot is the energy slot (fuel + electricity), so the result shape stays the
  same; `energy` holds litres, kWh at home and at fast chargers and their costs, for V6's receipt
  rows. (3) A car's electric block is `{ kwh100: { summer, winter }, batteryKwh }`, the energy from
  the mains for one full usable charge; a season's range is `batteryKwh ÷ kwh100 × 100`. At the
  default figures this equals EV_PLAN's `rangeKm[season]`, and a user's own consumption then
  shortens or lengthens the range as it should (A-36). (4) BEV: km on the home-charged battery
  between `chargeStart` and `chargeReserve` cost the home price, the rest the fast price; a round
  trip uses one battery unless `destCharge`, which starts each leg again at the home price (D-107).
  (5) PHEV: the same battery logic with the D-110 departure charge, and `destCharge` applies to
  PHEVs too, so a round trip does not silently assume charging at the destination; electric km
  cost the home price (A-37). (6) Energy inputs not yet sourced are `missing` (value null, counted
  as 0) in `data/countries/no.json`, not invented placeholders; V2 fills them. (7) New URL keys
  beyond EV_PLAN's list: `batteryKwh`, `chargeStart`, `chargeReserve` (advanced inputs); choices
  are written as short codes (`season=s`/`w`, `plugIn=daily|sometimes|rarely`).
- Why: one battery-energy figure keeps range and consumption consistent whatever the user edits;
  keeping the `fuel` slot avoids any UI change before V6; `missing` follows the rule never to
  invent a number (D-079).

### D-116 A fuel car's consumption is its official figure + 15 % (amends D-101)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in the V2 planning session, 2026-12-14, asked whether to change the +10 % for
  hybrids after the OBFCM and ICCT figures: "+15% for all fuel cars".
- Decision: consumption = official L/100 km × 1.15 for every looked-up or picked petrol, diesel
  and HEV car, and for a plug-in hybrid's empty-battery figure (D-113's rule, now at 15 %), whatever
  the test method; the reference car keeps Daniel's own figure. The 15 % lives in
  `data/catalogue/gap.json` (kind assumption, bounds +5 % to +24 %, A-34); the user overrides it
  under "Use my own numbers". Still one flat figure, no split by fuel or test method.
- Why: the EU on-board meter data (+18–24 %, ec-obfcm; ICCT 2026) put +10 % on the low side,
  owner-reported data (+11–12 %) and the reference car (+5 %) lower; +15 % sits between them. The
  data shows hybrids no worse than other petrol cars, so one rule stays for all fuel cars.

### D-117 Norway's energy defaults: home price after support, fast-charging median with Tesla, PHEV "sometimes" 55 %
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel in the V2 planning session, 2026-12-14, choosing among sourced options: home
  price "1.23, after support", fast price "6.24, with Tesla", PHEV share "55 %, TØI Norway".
- Decision: (1) home charging = SSB 09387's latest quarter, electricity + grid rent incl. taxes
  with the government's support (Norgespris and strømstøtte) deducted: 1.23 NOK/kWh for Q3 2026,
  kind official, bounds 1.09 (Norgespris household) to 2.02 (no support) (A-38). (2) Fast charging
  = the median of six large operators' drop-in prices, Tesla's station price for other makes
  included: 6.24 NOK/kWh seen 2026-12-14, kind estimate, bounds 4.20–7.29 (A-39). (3) D-110's
  "sometimes" = 0.55 of a full battery (TØI 1492/2016), bounds 0.28–0.55 (A-41).
- Why: what households actually pay on average, the largest network kept in the fast price, and
  the only Norwegian figure for plug-in hybrid use.

### D-118 Real-world electric consumption, charging levels and a PHEV's empty-battery figure (EV_PLAN V2)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-14, after the V2 summary: "I confirm D-118".
- Decision: (1) A car's real-world kWh/100 km = official (WLTP, from the mains) × 1.05 in summer
  and × 1.35 in winter (bounds 0.90–1.25 and 1.20–1.60), × 1.15 more for an NEDC figure; no
  separate charging-loss factor, because the official figure is measured at the mains (UN R154;
  R101 for NEDC) (A-42). (2) The winter factor comes from range tests, so a cold battery's lost
  capacity is counted as consumption and `batteryKwh` stays one figure (A-36, D-115 unchanged).
  (3) A BEV leaves at 100 % and fast-charges from 15 % (A-40). (4) A PHEV's empty-battery
  consumption = its weighted official figure ÷ (1 − UF(electric range)) with the UF curve of the
  car's emission stage (d_n 800, 2,200 or 4,260 km), or × (De + 25) ÷ 25 for an NEDC figure, then
  + 15 % (D-116) (A-43). (5) `batteryKwh` = official electric range × official kWh/100 km ÷ 100.
  Pure helpers in `src/model/gap.js`, data in `data/catalogue/gap.json`.
- Why: the El Prix range tests are Norwegian, cover both seasons and include motorway driving,
  as road trips do; ADAC and ICCT's metered data bound them. Range-based factors give the right
  range, which decides the home/fast split. The UF route is the official formula run backwards,
  as ICCT does.

### D-119 How the RDW catalogue groups cars into versions (EV_PLAN V3)
- Date: 2026-12-14
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, chose "Confirm as is" (V6 question, with the 10 km range split the
  build uses; the first text said 25 km).
- Decision: (1) A version = make + model family + first-registration year + powertrain + fuel +
  kW + engine size to 100 cc + body; electric cars are split further by battery: a new version
  where the sorted ranges jump by more than 10 km (`splitByRange`). (2) Its figures are the
  medians of its cars' official figures, WLTP when at least half have one (A-45). (3) Left out:
  versions under 3 cars, models under 20, makes under 50, first registration before 1995, bodies
  that are not cars (campers, hearses, ambulances), fuels other than petrol/diesel/electric (LPG,
  CNG, hydrogen, ethanol). (4) Old hybrids without RDW's class are plug-in only with a plug-in
  figure. (5) A PHEV's UF edition is chosen by first-registration month until RDW's emission codes
  are mapped. (6) A PHEV's register Wh/km is weighted; the battery-only figure is backed out (A-44).
- Why: the register names no trims, so engine, power and body are what tell versions apart for
  the selector (V6) and for size classes (V5); medians resist odd records; the minimums keep
  one-off imports and type codes out of the lists without losing cars people drive.


### D-120 Electric and hybrid cars by plate: powertrain rule, figures and `pc` version 2 (EV_PLAN V4)
- Date: 2026-12-15
- Status: confirmed
- Confirmed: Daniel, 2026-12-15: "I confirm d120" (after the plain explanation of its five parts).
- Decision: (1) The powertrain comes from the fuel codes and `hybridKategori`: electric only (code 5)
  = BEV; petrol/diesel + `IKKE_LADBAR` = HEV; + `LADBAR` = PHEV; a hybrid with any other category
  stays unsupported (A-35). (2) Figures with their basis: the WLTP block first, then the plain
  fields (WLTP when the reply's method says WLTP, else NEDC, A-46), then the NEDC figures of the
  WLTP block. (3) A PHEV's register Wh/km and L/100 km are both weighted: the battery-only kWh and
  the empty-battery L/100 km are backed out as for the catalogue (A-43, A-44); an NEDC PHEV's plain
  mixed figure counts as weighted (R101); a WLTP plain figure without a weighted field does not.
  (4) The cars are built like `carFromVersion` (D-113, D-116, D-118), with Vegvesen as the source.
  (5) The `pc` link key gets version 2 for every looked-up car:
  `2~make~model~year~powertrain~fuel~officialL100~lengthMm~cc~kW~engineCode~bodyCode~whPerKm~whBasis~rangeKm~rangeBasis~weightedL100~weightedBasis~stage`
  (basis `w`/`n`); version 1 links keep opening the same petrol/diesel car (D-081, D-102).
- Why: four real lookups (2026-12-15) showed the codes, that a 2016 electric car carries NEDC
  figures in the plain fields under method `ANNEN`, and that a 2023 plug-in has no
  charge-sustaining figure, only weighted ones; one key per car keeps links plate-free (D-091).

### D-121 Electric and plug-in plates: priced only in the preview until V6
- Date: 2026-12-15
- Status: confirmed
- Confirmed: Daniel, 2026-12-15, chose "Preview behind ?picker=1" for V4.
- Decision: until the electric UI (EV_PLAN V6) is live, a BEV or PHEV plate (or `pc` link) on the
  public page keeps the "not supported yet" message and the reference car's figures; with
  `?picker=1` it is priced with the defaults (season from the date, plug-in "sometimes"). Petrol,
  diesel and self-charging hybrids are priced on the public page as before.
- Why: the season switch, plug-in choice and electricity rows come with V6; showing a cost now
  would hide inputs that change it.
- Note: ended with V6 (D-128, 2026-12-16): electric and plug-in plates are priced for everyone.

### D-122 Archetype classes: four kerb-mass bands shared by every powertrain; SUVs by mass only (EV_PLAN V5)
- Date: 2026-12-15
- Status: confirmed
- Confirmed: Daniel, 2026-12-15: chose "Mass only" for SUVs and "Shared mass bands" over thirds per
  powertrain (V5 questions).
- Decision: a car without its own table is classed by kerb mass into S < 1,150 kg, M 1,150–1,449,
  L 1,450–1,799 and XL ≥ 1,800 kg (A-47), the same bands for petrol, diesel, HEV, PHEV and BEV.
  Chassis items (brakes, shocks, cabin filter, 12 V battery, wipers, brake fluid) and tyres are
  priced once per band and shared; engine items differ by group (petrol, diesel, hev, phev, bev).
  No SUV class: RDW files SUVs as MPV or estate (679 of 10.9 M cars carry "SUV"), and an SUV falls
  into its band by mass. A car with no usable mass gets its group's median band.
- Why: mass drives brake, tyre and suspension wear and is known for every picked and looked-up car;
  shared chassis prices keep a 1,900 kg petrol SUV and a 1,900 kg electric car consistent and halve
  the research. Thirds per powertrain would have needed 15 separately priced representative cars.

### D-123 Tyres for picked and looked-up cars: a price per band (amends D-102)
- Date: 2026-12-15
- Status: confirmed
- Confirmed: Daniel, 2026-12-15: chose "Price per band" (V5 question; flagged as amending D-102).
- Decision: a picked or looked-up car's tyre set price is its band's (D-122): a dated mid-range
  retailer price for a set of four in the band's common size, summer and non-studded winter
  averaged. Life stays 40,000 km for every set (A-01, D-022). The reference car, and a plate that
  matches the reference model, keep Daniel's 6,000 NOK (D-102).
- Amended: D-125 (2026-12-16): an electric car's set lasts 33,300 km.
- Why: a 15" small-car set and a 19" heavy-EV set differ by a factor of two or more; the
  reference price would understate the big cars and overstate the small ones.

### D-124 Regenerative braking: pads × half-way to 1/friction share; electric cars' discs × 1.0 (EV_PLAN V5)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16: chose "Half-way" (V5 question, regen brakes).
- Decision: a hybrid's or electric car's brake-pad and drum-shoe km intervals are the combustion
  band's × a factor halfway between 1 and 1/c, c = the UN GTR No. 24 default friction-braking share
  (HEV 0.52, PHEV 0.34, BEV 0.17): HEV × 1.5 (1.2–1.9), PHEV × 2.0 (1.5–2.9), BEV × 3.4 (2.2–5.9);
  low a quarter of the way, high the full 1/c. Discs follow the same factor, except an electric
  car's: × 1.0 (high 3.4), because rarely used discs rust on salted roads (TÜV-Report 2027 disc
  defects, UK MOT analysis). Kind estimate [A-50]; in `data/archetypes/classes.json`.
- Why: brake wear follows the energy the friction brakes take, but not strictly (creep braking,
  cold or full battery, ageing), so half the theoretical gain; no maker publishes a pad life.

### D-125 Electric cars' tyre sets last 33,300 km (amends D-123)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16: chose "BEV 33,300 km" (V5 question, EV tyres; flagged as amending D-123).
- Decision: a picked or looked-up electric car's tyre set lasts 40,000 km [A-01] ÷ 1.2 = 33,300 km
  (bounds 30,400–40,000), kind estimate [A-49]; the price stays its band's. Other powertrains keep 40,000 km.
- Why: Michelin, Bridgestone, fleet data (Epyx) and Woo et al. (2022) agree on about 20–30 % faster
  wear; tyre life is not scaled by mass anywhere, so the battery's weight is not counted twice.

### D-126 Clutch and dual-mass flywheel counted for every petrol and diesel archetype
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16: chose "Always count" (V5 question, clutch).
- Decision: every petrol and diesel band counts the clutch kit + flywheel item (as the reference
  car, D-084), whether the car is manual or automatic; automatic gearbox oil stays not counted.
- Why: the catalogue has no gearbox field; one rule for picked and looked-up cars. It overstates an
  automatic car's wear (most L/XL cars in Norway); a gearbox rule from the plate reply is in BACKLOG.

### D-127 How the archetype tables were merged (EV_PLAN V5)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16: "D-127 confirmed".
- Decision: (1) parts, workshop times and tyre prices of an archetype are kind `typical`: the
  representative car's figure stands for its band, bounds at least ±25 % [A-48]; intervals keep their
  own kind (maker figures where the representative car has them). (2) Generic intervals (brakes,
  shock absorbers, battery, wipers) and all chassis workshop times are one figure for every band:
  mean of the band studies, widest bounds. (3) Items whose 12-month limit comes first at Norwegian
  mileage (a plug-in's oil service, an electric car's caliper service) still count per km, as D-082.
  (4) Not counted: electric cars' 2-yearly inspection (no group counts inspection labour), A/C
  desiccant (no price), AdBlue (SCR diesels only; no year rule yet), petrol timing belts (no maker
  period), automatic gearbox oils, brake hardware, top mounts, alignment.
- Why: the studies used different generic sources per band (e.g. front-pad time 0.5 h for an XC60
  and 1.25 h for a Tiguan), which is noise, not a band difference; one rule per item keeps heavier
  bands from looking cheaper by accident.

### D-128 The make/model selector is public (EV_PLAN V6)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, chose "Fold-out under plate" and "List last, marked" (V6 questions);
  the selector going public is the V6 goal he set (D-109), D-076's condition (archetype tables) met in V5.
- Decision: (1) The selector is live for everyone; `?picker=1` is still read and changes nothing.
  (2) It sits under the plate field as a fold-out, "No Norwegian plate? Choose make and model", open
  when a picked car is shown: Make (autocomplete; a "make model" query also offers models) → Model →
  Year (only years with cars) → Version. (3) Versions without an official figure are listed last,
  marked "no official figure"; picking one shows the note and the "estimate pending" tag. (4) URL
  keys `car` (model id), `yr`, `v` (version id); an old `car` + `yr` link opens with the version
  still to choose; a year with one version picks it. (5) Electric and plug-in plates are priced on
  the public page (ends D-121).
- Why: the archetype tables give every picked car sourced or typical figures, so nothing needs
  the flag; a plate stays the fastest way in Norway, so the selector folds away under it.

### D-129 Electricity prices sit under the car, like the fuel price (EV_PLAN V6, extends D-095)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, chose "Visible, like fuel" (V6 question).
- Decision: an electric car shows the home electricity price and the fast-charging price under the
  car; a plug-in hybrid the fuel price and the home electricity price. Consumption, battery and
  charge levels stay in "Use my own numbers".
- Why: prices change often and differ by household and charger; they move the result most.

### D-130 Where the other electric controls sit (EV_PLAN V6)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, in the V9 session, chose "Confirm as is" (no UI change).
- Decision: (1) Under the car, for electric cars and plug-in hybrids: the Summer/Winter switch
  (D-105); for a plug-in hybrid "How often do you plug in?" (D-110); "I can charge at the
  destination" (D-107) only while "Return trip" is on, because it changes only the way back.
  (2) In "Use my own numbers", a group "Electricity" in the fuel colour (it feeds the same slice):
  electricity use; a plug-in's "sometimes" charge; under Advanced the battery, charge when leaving
  and reserve on arrival. (3) The receipt's energy row reads "Fuel", "Electricity" or "Fuel &
  electricity", with sub-rows (fuel, electricity at home, fast charging) showing litres or kWh.
- Why: the plain choices of the goal (season, plug-in habit, destination charging) belong where the
  car is; the rest is careful use, like consumption today.


### D-131 One season per trip, from the way out; each leg on its own battery (EV_PLAN V7)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, in the V7 planning session, asked how the way back's season should
  work: chose "One season per trip (Recommended)".
- Decision: (1) With a route, the way out's departure date sets the season default of electric
  driving (D-106) for the whole trip, way back included; without a route, today. A season the user
  chose (or a link's `season` key) stays whatever the date. A route link's `dep` is read before its
  `season` key, so the key keeps the meaning it was written with. (2) With "I can charge at the
  destination", each leg of a route's round trip spends its own battery: home km = Σ min(leg,
  budget) over the way out and the way back (D-107); a typed distance falls back to equal halves.
- Why: one switch and one kWh/100 km figure stay simple; only trips that cross 1 November or the
  end of Easter week are affected (A-51). Equal halves let a short leg lend unused charge to a long
  one, which no car can do.

### D-132 Electric cars with a tag: at most 70 % at NVDB-only toll stations (amends A-17)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, in the V7 session, shown the guideline's §11 and the Trondheim–Oslo
  effect (about 44 kr less each way for a BEV with a tag): chose "Apply the 30 % (Recommended)".
- Decision: at toll stations priced from NVDB (no city table) that have no NVDB EV price, an
  electric or hydrogen car with an AutoPASS tag pays the ordinary price × 0.8 (tag) × 0.7; without
  a tag, the ordinary price. Still labelled estimate and flagged `ev-price-unknown` (an upper bound).
  Plug-in hybrids pay the petrol price ("Bensin/ladbar hybrid" in the city tables).
- Source: Statens vegvesen, Takstretningslinjer for bompengeprosjekt på offentlig veg (February
  2025): §11 "Nullutslippskjøretøy: Det gis 30-100 prosent rabatt i takstgruppe 1, hvor rabatten
  gis etter fratrekk av brikkerabatt" and "Alle rabatter betinger gyldig brukeravtale og brikke med
  en AutoPASS-utsteder"; §7 "Nullutslippskjøretøy skal ikke betale mer enn 70 prosent av
  takstklasse bensin for takstgruppe 1".
- Why: the full price overstated an electric car's tolls on every long trip outside the city rings;
  the guideline's least discount keeps the price an honest upper bound.

### D-133 Version labels name the body only where it tells two versions apart (EV_PLAN V8)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, in the V8 session, shown the before/after screenshots and asked
  to confirm it: "Aproved, Comit and push".
- Decision: the selector's version list (`versionLabels` in `src/model/car.js`) drops the body word
  ("estate", "hatchback" …) from a label unless two versions in the same list would otherwise read
  the same; then both keep it. `versionLabel` (one version) is unchanged.
- Why: RDW's body "stationwagen" covers most five-door hatchbacks (Golf 2019: 12,827 "estate",
  12 "hatchback"; V6 "Left open" 1), so "estate" on every row mislabelled them. The body never
  changes a figure (archetypes go by mass, D-122); it is only needed to tell twins apart.

### D-134 A missing official figure is said in the result panel, with a way to fix it (EV_PLAN V8)
- Date: 2026-12-16
- Status: confirmed
- Confirmed: Daniel, 2026-12-16, in the V8 session, shown the before/after screenshots and asked
  to confirm it: "Aproved, Comit and push".
- Decision: when a picked or looked-up car has no official energy figure (D-115) and the user has
  not entered one, the result panel says what that does to the total, under the thesis line:
  "Electricity is not counted" (a BEV without kWh/100 km), "The battery is left out" (no battery or
  a plug-in's electric figure), or "Fuel uses a stand-in figure" (the reference car's L/100 km,
  A-35). The sentence ends with "Enter your figure", which opens "Use my own numbers" at that input
  and focuses it; the Car group's dashed note carries the same action. The note goes away once the
  user sets the figure. Drawn as the receipt's dashed tag at panel scale, no colour.
- Why: the headline is the number people read. A Golf 2010 electric showed kr 232 with electricity
  at 0 and only a small "estimate pending" tag in the receipt (V6 "Left open" 2). D-115 still
  holds (nothing is invented); the panel now says so where the total is.

### D-135 First visit: no car, every car figure empty until the user enters something (supersedes D-069)
- Date: 2026-12-17
- Status: confirmed
- Confirmed: Daniel, 2026-12-17: asked to remove the reference car from a first visit and leave
  the numbers empty until the user enters something, keeping the default map; then chose "Empty
  until a car or own numbers", "Keep the country price" and "Reference car, as before" for old
  links.
- Decision: a first visit shows no car. Every figure that describes a car or its owner is empty
  (consumption, tyre set price and life, wear parts and labour hours, insurance, depreciation, other
  yearly costs, km per year): `blankCar()` in `src/model/car.js`, kind `missing`. The country's
  figures stay: fuel price (D-095), labour rates, and the trip's example distance; the base map
  shows as before (D-094). The result panel shows "Choose your car to see what this trip costs" and
  "Or enter your own numbers" (opens the box at consumption) until a car is picked or looked up, or
  a fuel consumption is entered. Then the total counts what is entered; tyres and wear left empty
  count 0 and carry a "not entered" tag. "Including ownership" waits for insurance, depreciation
  and km per year. Clearing a car (selector, plate ×, a plate the page cannot price) goes back to
  no car. Links: the page writes `car=none` while no car is chosen, so a reload stays empty; a link
  with `lang` and no `car`/`pc` was made before this decision with the reference car and still
  opens with it (and so does a `pc` link that cannot be read), so shared totals still reproduce.
  An empty input shows an empty field, not 0 (also a missing official figure, D-115).
- Why: Daniel prefers that a first visit shows no numbers that are not the user's; the reference
  car's figures are one person's car. Old links keep their totals (D-081).

### D-136 No car yet: the fuel-price field is petrol's; no ferry class
- Date: 2026-12-17
- Status: proposed
- Decision: with no car (D-135) the always-visible fuel price (D-095) is the country's petrol
  (95) price, labelled "Petrol price"; a picked car switches it to its own fuel. No car length is
  known, so ferries on a route stay "price unknown" (D-033) until a car is chosen or the price is
  typed; tolls are priced as for a petrol car.
- Why: the field needs one fuel and petrol is the usual pump price; inventing a length would
  invent a ferry class. Open for Daniel: a Petrol/Diesel switch for the no-car state, or diesel.
- Settled in Tursum T7 (2026-12-21), still for Daniel to confirm: no switch. With no car there is
  no total anywhere, so the fuel price only matters once the user types their own consumption, and
  then the field is theirs to edit; a switch would add a state to a screen that asks for a car. The
  route cards follow the result panel: with no car (and no own consumption) a card shows its toll and
  ferry sums but no total, because a total without energy reads as the trip's cost (T5 risk);
  `cardModel` takes `context.noCar` (`tests/layout.test.js`).

### D-137 Km per year starts empty for every car but the reference car (amends D-077)
- Date: 2026-12-17
- Status: confirmed
- Confirmed: Daniel, 2026-12-17: "yes, leave km per year empty for picked cars too", when told
  that a picked or looked-up car still showed the reference car's 13,500 km a year as "Owner's figure".
- Decision: a picked or looked-up car's km per year is empty (kind `missing`,
  `pickedOwnership()` in `src/model/car.js`), as with no car (D-135). "Including ownership" waits
  for insurance, depreciation and km per year (D-077 named the first two). The reference car, still
  opened by old links, keeps its 13,500 (A-04).
- Why: km per year is the owner's own driving; the reference car's figure is Daniel's, not the user's.

### D-138 The name is Tursum, at tursum.no; Bokmål at the root, English and Spanish under paths
- Date: 2026-12-21
- Status: confirmed
- Confirmed: Daniel, 2026-12-21, in the Tursum launch planning session (`docs/TURSUM_PLAN.md`,
  Decisions): he bought `tursum.no` and chose the name, the home and the language order.
- Decision: the product is called Tursum and lives at https://tursum.no/. Norwegian Bokmål is the
  main language at the root `/`, English at `/en/`, Spanish at `/es/`; all three stay (D-009
  unchanged). Hosting stays GitHub Pages (D-023), now on a custom domain. Code, comments, docs and
  GitHub text stay in English. This replaces the audit's suggested "Tripcost Norge" name and its
  English-first `/tripcost/nb/` path.
- Why: a Norwegian name and a Norwegian-first page fit the users the calculator is built for
  (Norwegian tolls, ferries and prices); English stays fully usable and findable on its own path.

### D-139 Group receipt: per person leads, expenses only by default (amends D-008)
- Date: 2026-12-21
- Status: confirmed
- Confirmed: Daniel, 2026-12-21, in the Tursum launch planning session (`docs/TURSUM_PLAN.md`, Decisions).
- Decision: with 2 or more people the per-person amount leads, with a switch "Kun utlegg / Med dekk og
  slitasje" (Expenses only / With tyres and wear) that defaults to expenses only (energy + tolls +
  ferries + parking). The other amount is always shown in one line. Solo trips keep D-008 unchanged.
  Ownership stays separate, never mixed.
- Why: a group agrees what each person pays before leaving; most groups split what is paid out on
  the trip, and the wear-inclusive figure stays one line away.

### D-140 Guide pages may explain the method (third exception to D-025)
- Date: 2026-12-21
- Status: confirmed
- Confirmed: Daniel, 2026-12-21, in the Tursum launch planning session (`docs/TURSUM_PLAN.md`, Decisions).
- Decision: separate guide pages may explain the method in plain words, with a date and links to
  `docs/METHODS.md`. The calculator page keeps D-025 (no method or sources text).
- Why: people search for questions ("what does it cost to drive Stavanger–Bergen?"); a guide page
  answers them and leads to the calculator without cluttering it.

### D-141 Measuring use: Search Console and a cookieless counter, no trip data
- Date: 2026-12-21
- Status: confirmed
- Confirmed: Daniel, 2026-12-21, in the Tursum launch planning session (`docs/TURSUM_PLAN.md`, Decisions).
- Decision: Google Search Console plus a cookieless counter (GoatCounter or similar), recording page
  paths with the query string removed and a few named events; never places, plates, coordinates or prices.
- Why: the launch needs evidence of whether people find and use the page (TURSUM_PLAN T14), without
  collecting anything about a person's trip or car.

### D-142 Ferry prices from AutoPASS's JSON price search, dated by comparing answers
- Date: 2026-12-21
- Status: proposed
- Decision: `build-ferries.mjs` reads the price search setup on autopassferje.no/priser (API path,
  counties, date window) and its JSON API (`scripts/lib/autopass.mjs`) instead of the embedded
  `priceObject`, which the page dropped in December 2026. The answers map into the existing crossing
  schema, so the model is unchanged: `autoPassTag` → `tag10`, `agreementBusiness` → `company40`,
  `agreementPrivate` → `private50` (the page's own texts give 10, 40 and 50 %); a class or a
  zero-emission answer that is missing stays null or absent, never 0 (D-033); `free` needs all three
  classes at 0 kr. The API gives no validity dates, so `validFrom` is the day the AP1 prices last
  changed inside the API window, and `validTo` (exclusive) the first later change or the day after the
  window's last date (METHODS, Ferry price data). When the API offers no date in the next year yet
  (2026-12-21: window ends 2026-12-31), every crossing ends there and a trip after it keeps the price
  with the "price list ended" tag (D-042, D-050); the weekly refresh picks up the next year once the
  API offers it. The approach follows Rutepris (MIT; method only, credited in `data/sources.json`).
- Why: the old parser failed, so the weekly refresh stopped (audit A6) and every AutoPASS price
  ends on 2027-01-01 (A7). On 2026-12-21 the JSON gave the same 795 crossings on 125 routes with
  identical prices. Dating by the price instead of the published list row moved three crossings'
  `validFrom` earlier (Svelvik–Verket, Skånevik–Matre, Lavik–Oppedal: the list had re-issued the same
  prices; checked for every class) and 297 unchanged crossings to the window's first day (2025-12-21).

### D-143 The data refresh runs one step per source and keeps the last good data (amends D-038, D-039)
- Date: 2026-12-21
- Status: proposed
- Decision: `scripts/refresh.mjs` runs the steps `tolls`, `ferries` and `sources` (`npm run data` runs
  all three); the weekly workflow runs each as its own step that may fail. A step whose build fails,
  or whose output fails a basic check, gets its previous files back; the workflow opens (or comments
  on) one issue per failed source, and the other sources, the snapshot refresh and the tests still
  run; D-039's commit/PR rule then applies to what changed. Tests run on every push and pull request
  (`test.yml`). The expiry check is its own job on the committed data and covers city tables,
  hand-entered ferries (with their next periods) and AutoPASS crossings; it opens an issue only for an
  end without a recorded reason (an end at the AutoPASS window's last day is explained while the window
  lasts). Each built dataset records `checked` (last successful fetch) and `changed` (last build that
  found different prices, periods or geometry), copied into `data/sources.json` by `scripts/sources.mjs`.
- Why: in December 2026 one source's parser failure stopped the whole refresh twice (issues #2, #3),
  so every dataset aged, and the build date alone could not tell a fresh check from a price change.

### D-144 Known price periods are kept and used by the day of travel (extends D-042)
- Date: 2026-12-21
- Status: proposed
- Decision: (1) A ferry crossing's `nextPeriods` are priced: the last period that has started on the
  day of travel wins; a known change with unknown prices is "price unknown", never the old price or 0.
  Moss–Horten's 2027 list (Bastø Fosen, created 2026-12-18) is entered as such a period. (2) A toll
  rebuild keeps the previous file's NVDB versions that have ended (end date not after the build date,
  no overlap with a new version); a record that vanishes while open-ended is dropped, since NVDB
  removed it.
- Why: the model ignored `nextPeriods`, so a 2027 trip would have paid 2026 ferry prices once AutoPASS
  publishes 2027; and NVDB answers only current and next-year versions, so each rebuild dropped
  versions that ended on 2026-12-15 (E6 Ulsberg–Melhus) and a trip on an earlier date found no station.

### D-145 Sailing is not driving: per-km costs use the km driven (amends D-036, D-055)
- Date: 2026-12-21
- Status: proposed
- Decision: a route fills `distanceKm` with the km **driven** = route length − its sailing, each
  segment of the line inside a ferry span counted once (`normalize.js` `sailedM`), subtracted before
  rounding to 0.1 km, per leg (so D-055's average and `legKm` for batteries use driven km too). Energy,
  tyres, wear and ownership per km therefore skip the sea; ferry tickets stay in `ferries`. The full
  route length stays for the map, matching a stored alternative (D-059 `alt`/`balt` keep route km, so
  old links still match) and time. A typed distance is the user's and is not changed. The UI shows both:
  route cards "178.7 km on the road · 30.6 km by ferry", the distance hint (a split return names each
  leg's sailing), and the Distance figure's note ("one way · 30.6 km by ferry", hidden for a typed distance).
- Why: the audit (Tursum A1) found sailing billed as driving: Bodø–Moskenes counted 101.5 km of
  fuel, tyres and wear for 7.1 km of road (867.40 kr instead of 642.89 kr); Stavanger–Bergen 985.79
  instead of 913.01 kr. The car's odometer does not move on a ferry. Assumptions in A-52.

### D-146 One toll clock across both legs of a return trip (amends how D-035 prices tolls)
- Date: 2026-12-21
- Status: proposed
- Decision: on a return trip with a route, the way out's and the way back's timestamped toll passings
  are priced together, by one `priceTolls` call (`src/model/route/index.js` `pricePair`), so an
  hour-rule window opened on the way out also covers the way back; each passing then goes back to its
  leg (field `leg`). The way back is still fetched as its own route (D-035), and its ferries and
  everything else are priced as before. `plan.js` prices every way out × way back pair (`plan.pairs`);
  the receipt (`fillValues`) uses the selected pair, each route card is paired with the selected
  alternative of the other direction, and the selected card's passing list and the map markers show the
  pair's prices ("hour rule, 0 kr" on the way back). With "on arrival" (D-047, D-056) a card's way back
  leaves when that card's way out arrives, so a card keeps its total when chosen. A one-way trip is unchanged.
- Why: the operators' hour rule counts passings by time, whichever way the car drives. The audit (Tursum
  A2) found Drammen–Oslo S and back with an AutoPASS tag priced at 100.80 kr, while E18 Maritim (11:34,
  out) and E18 Bygdøylokket (11:50, back) are both in Osloringen indre ring: 67.20 kr. Trondheim–Oslo and
  straight back saves one Osloringen price the same way. Assumptions in A-53.

### D-147 One receipt for every output; a partial sum says so; the total's rate is per km driven
- Date: 2026-12-21
- Status: proposed
- Decision: one pure function (`src/model/receipt.js`) gives every figure the page and its shares show:
  totals on two bases (expenses only, with tyres and wear), ownership beside, per person, the all-in rate
  per km driven and the energy ratio; `src/ui/receiptview.js` formats it for the hero, receipt, mini bar,
  route cards, share text and PNG card. An item left out of the sum (an unpriced toll or ferry, tolls
  abroad, a missing official energy figure) makes the total a "Partial sum" everywhere, with what is
  missing ("Partial sum · 1 toll price missing"); a typed-over route field drops its gaps. The total row
  and the mini bar show the total over the km driven, named so ("kr 4.38/km driven"); the component rows
  keep their own rates. With no energy cost (0 or missing) the "1.7× what you pay at the pump" sentence is
  left out of the hero, the share text and the card. The share text and card name the ferry km beside the
  driven km (D-145).
- Why: the audit (Tursum A3–A5) found the Trondheim–Oslo total silently missing the Dal–Boksrud toll in
  the hero and the share, "2.38 kr/km" beside a total that included 200 kr of tolls (4.38 kr/km all in),
  and "271.6× a 0 kr fuel bill" in the share text when the energy was 0. One source of figures makes the
  outputs agree by construction; `tests/receipt.test.js` checks a 16-trip matrix in en, nb and es.


### D-148 Failures say so, the page paints before its heavy data, and shares are private by default
- Date: 2026-12-21
- Status: proposed
- Decision: (1) a return trip without its way back (the router failed, or it is still being planned)
  is a partial sum in every output: the receipt counts the way back's km as the way out's but not its
  tolls and ferries, and says "way back's tolls and ferries missing" or "way back still being planned"
  (D-147's gap list); the warning offers "Try again" (re-plans with the way out from the router cache,
  the trip kept) and "One way only" (turns the return off). (2) The first paint waits for the strings,
  the reference car and the country only, fetched together; the archetype tables and the real-world gap
  (~0.5 MB) load on first use (a car link, a make in the selector, a plate lookup); a skeleton shows
  meanwhile; a failed load is one translated message with a retry, never server setup text. (3) Links
  round places to 3 decimals (about 100 m; old links open as they were); the share text and card leave
  the places out unless the user ticks "Name the places" (unticked every time the dialog opens); the
  dialog shows the full text and link that copying and sharing send. Plates never appear (D-091).
- Why: the audit (Tursum A10–A12): a failed way back showed the way out's fees beside doubled km as if
  complete; a cold start waited for six JSON files, then the strings, and a failure printed
  "Serve the folder over http"; links carried labels and 5-decimal coordinates, and the card named the
  route. Checked in T6 with simulated failures (offline way back, slow and failed JSON, failed strings)
  and `tests/failures.test.js`.

### D-149 Phone-first page: the trip's inputs first, one settings menu, one share action
- Date: 2026-12-21
- Status: proposed
- Decision: (1) The Trip group reads From/To, Distance (typed by hand, hint "No route? Type the
  distance here"; filled by a route, badge "From route"), Return trip, People, then a car row
  ("Car: None chosen yet · Choose car", or the car and "Change", a tap focusing the Car group's plate
  field), and only then departure, AutoPASS, the map and the route cards (D-052 holds: From/To lead
  Trip, the map stays inside it). (2) Under 960 px the result panel sits after the Trip group and
  before the Car group; the mini bar shows the total whenever the panel is out of view, above or
  below, and stays down before there is a result. Desktop is unchanged: the panel sticky on the right.
  (3) Language (by its own name, Bokmål first), currency and theme (Auto / Light / Dark) sit in one
  settings menu; its button shows the language and currency set; the name stays beside the mark at
  every width. (4) Share is the panel's one light pill, top right. (5) The selected route's tolls and
  ferries fold under the cards in "Tolls and ferries on Route n (k)", outside the radio cards (no
  control inside a radio, V8); long names wrap and a tag drops a line before a name breaks. (6) With no
  WebGL the map box becomes one sunken line ("The map can't be shown on this device. The routes below
  still work."); the cards are the working list.
- Why: the audit (Tursum A13–A15): on a 390 px phone "Fra" started at y ≈ 976 px under the example's
  receipt, the plate field near 1,758 px; three switches pushed the name off narrow phones; the share
  button was a faint chip; the passings list made the selected card long and wrapped names letter by
  letter; a failed map kept a 260 px empty box. Measured in T7: From starts at y = 331 px (366 in
  Spanish) at 320, 390 and 768 px, first visit and old link alike.

### D-150 The group receipt: per person leads, a two-way switch, and a group-chat message without addresses
- Date: 2026-12-21
- Status: proposed
- Decision: carries out D-139 (confirmed) in the page. (1) With 2 or more people the panel reads "Each
  person pays", the amount per person, then "4 people, including the driver"; a two-way switch above
  it, "Expenses only / With tyres and wear", defaults to expenses only (energy + tolls + ferries +
  parking). The bar and the receipt list hold that basis's lines only (expenses: energy and the fees);
  the total row is "To share" (still "Partial sum" when an item is missing) with its rate per km driven;
  under it the other basis in one line ("With tyres and wear: kr 228 per person (kr 913 in all).").
  No thesis ratio for a group. Ownership folds away under "Ownership" (it is the owner's cost, never
  shared; D-008 holds). Solo trips are unchanged (D-008): the switch is hidden and the with-wear total
  leads. Route cards show the basis's total. (2) The People stepper's hint says "Including the driver".
  (3) Link key `basis=wear`, written only with 2+ people and the with-wear basis; no key = expenses.
  (4) Share, still the one pill (D-149): for a group the text is the group-chat message (the lines on the
  basis, the amount to share, each person's part with "including the driver", the other basis) and
  "Copy to group chat" is the first, primary button; the card leads with the per-person amount. (5) The
  shared link follows the "Name the places" box (T6): unticked, a street address keeps only its town and a
  coordinate label goes (A-55); the page's own address bar keeps the full label. Plates never appear
  (D-091). (6) The phone mini bar is a button: per person and the basis for a group, the total and its
  rate solo; a tap scrolls to the panel and moves focus to it; its chevron points where the panel is.
- Why: the brief and the audit (A16): a group wants to agree what each person pays before leaving,
  whether the driver counts, and the difference between direct expenses and tyres and wear, and to send
  that to a group chat without a plate or a home address. The sketch's Stavanger–Bergen for four (196 kr
  each in expenses, 228 with wear) is the acceptance case: the live figures give the same (kr 785 / 4,
  kr 913 / 4). The link carried the place labels after T6, so the default share named the street the
  text left out.
- Checked: `tests/receipt.test.js` (the matrix by basis: hero, mini bar, route card, share text, card
  total and legend agree in en/nb/es; the sketch's case), `tests/group.test.js`, a browser check at
  nb 390, es 320 dark, en 768 and en 1280 solo (axe clean, no overflow).

### D-151 Three language pages from one template; the path sets the language; old links keep their trip
- Date: 2026-12-21
- Status: proposed
- Decision: carries out D-138 (confirmed) and prepares D-141 (confirmed). (1) `node scripts/pages.mjs`
  writes `index.html` (Bokmål, at the root), `en/index.html` and `es/index.html` from
  `scripts/page.template.html` and `src/i18n`, plus `sitemap.xml` and `robots.txt`; a test fails when
  they are stale. Each page carries in its HTML a title with Norway, tolls and ferries in its language,
  a description, the h1, the intro line, a no-script paragraph, a self-canonical to the clean
  `https://tursum.no/…` address, reciprocal hreflang (nb, en, es) with x-default → `/en/`, and its own
  Open Graph tags and preview image (`og.png`, `og-en.png`, `og-es.png`, from `scripts/og.html`).
  (2) The page's path sets its language and wins over everything: the browser's language never
  redirects; when the visitor's language (the one they last picked here, else the browser's) is not the
  page's, the header shows that language's name as one small link to its page; a plain click switches in
  place. The menu's language switch moves the address to `/`, `/en/` or `/es/` without a reload, and only
  an explicit pick is remembered. (3) An old link with `?lang=en` or `?lang=es` at the root goes to
  `/en/` or `/es/` with its query and hash kept, before the app runs; `lang=nb` stays at the root.
  Links keep writing `lang` (it marks a link from before D-135 for `carOfQuery`). (4) The app finds
  its data and strings from the project root (`import.meta.url`, `src/ui/paths.js`), so it works at
  `/`, in `/en/` and `/es/`, and under the old `/tripcost/` path. (5) The name is Tursum in the strings,
  the tab title (the page's title, following the language), the share card (site = the project root's
  host and path, `tursum.no` after T11) and download names (`tursum-<km>km.png`). Internal identifiers
  stay (`tripcost.*` storage keys, the `tripcost:theme` event, test names): the new origin starts with
  empty storage, so renaming them would be churn. Client ids and user agents change in T11.
  (6) The counter (`src/ui/count.js`) is ready and off (`COUNTER = null`) until T11: a page view sends
  the path without its query and the referring site's origin only; the only events are `route`,
  `plate`, `share` and `share-group`, never a place, plate, coordinate or price.
- Why: the audit's A17 (the title omitted Norway, the HTML held an English heading and an empty intro)
  and A18 (no language paths, hreflang, canonical or sitemap); the plan's language-URL rule (an explicit
  path wins; `/` is never redirected by browser language; old `?lang=` links keep their trip). One
  template keeps the three pages from drifting apart; the strings stay in `src/i18n` (D-009).
- Checked: `tests/pages.test.js` (fresh files, tags per page, hreflang set, root-relative assets, the
  `?lang=` redirect at the root and under `/tripcost/`, sitemap and robots, no page-relative fetch, the
  counter sends no query or place), `tests/carname.test.js` over all three pages; html-validate clean;
  a browser check: the three pages at the root and under a simulated `/tripcost/` path, old links
  (reference car en/es/nb, a picked car, a `pc` plate car, a Stavanger–Bergen route for 4 with
  `basis=wear`) give the same result as before T9, the menu switch and the hint, axe clean, no overflow.

### D-152 The repository keeps the name `tripcost` for the launch
- Date: 2026-12-21
- Status: proposed
- Decision: the GitHub repository stays `Ssangulo/tripcost` through the Tursum launch (T9–T11); its
  description, website and topics change in T11. A rename is a separate owner decision after launch.
- Why: GitHub Pages serves a project site at `/tripcost/`; after T11 GitHub redirects
  `ssangulo.github.io/tripcost/…` to the custom domain, which keeps every shared link working. A rename
  would end that redirect for Pages paths (GitHub keeps git and web redirects, not Pages paths), and
  would break the workers.dev and docs links.

### D-153 Three guide pages, computed from the model at one dated departure
- Date: 2026-12-21
- Status: proposed
- Decision: (1) Three guides in Bokmål with English versions (D-140): "Hva koster det å kjøre fra
  Stavanger til Bergen?" (`/guide/stavanger-bergen/`, `/en/guide/stavanger-bergen/`), "Hvordan dele
  utgifter på biltur?" (`/guide/dele-utgifter-biltur/`, `/en/guide/split-car-trip-costs/`) and "Hva
  koster en elbiltur om vinteren?" (`/guide/elbil-vinter/`, `/en/guide/ev-winter-trip/`). No Spanish
  guides: the Spanish page links to the English ones, marked "(en inglés)". (2) `scripts/pages.mjs`
  writes them (no second generator) from `scripts/guide.template.html` and `scripts/guides/`
  (`figures.mjs` computes, `content.mjs` words them); every figure comes from the recorded reference
  routes and the model, the calculator's own path (planTrip → fillValues → receipt) and formatting,
  never typed by hand. (3) One fixed departure for every figure, `GUIDE_DEP` = Tuesday 2026-12-08 11:00
  (the model tests' trip), shown on each page with the price periods and source dates; a "text last
  updated" date (`UPDATED`) changes by hand. The weekly refresh writes the pages again. When the data no
  longer cover that day, `GUIDE_DEP` moves together with `DEP` in `tests/receipt.test.js`. (4) The cars:
  the reference car, described as "a 2006 diesel estate" and never named (D-068); for the electric car,
  the Tesla Model Y 2024 in the version the selector lists first (most registered in RDW's data,
  D-128). (5) The electric guide prices electricity only (Oslo–Trondheim one way, summer and winter,
  home vs fast, one assumption moved at a time); tolls are mentioned, not priced (the route has an
  unpriced toll, Dal–Boksrud). (6) Each guide opens the calculator in its language with city centres
  only (`from`/`to` as a shared link writes them, no `dep`, no plate), the reference car by the link's
  `lang` key (as the app writes it) or the electric car by `car`/`yr`/`v`. (7) The calculator pages get
  a quiet "Guides" footer; guides link to `docs/METHODS.md` and `docs/ASSUMPTIONS.md` on GitHub.
  (8) Search: self-canonical, nb/en hreflang pairs with x-default → English, `og:type` article, a
  schema.org Article, the sitemap with `lastmod`.
- Why: the audit's A19 and the brief's search themes (*hva koster bilturen*, *ferjepriser*, *dele
  bilutgifter*, *bilspleis*, a real journey such as Stavanger–Bergen). Computing the figures keeps the
  guides from drifting away from the calculator; a fixed, dated departure keeps them reproducible and
  honest (prices change; the page says which day's). A named, common electric car is easier to follow
  than an abstract one; the selector's own first choice keeps the pick a rule rather than a taste.
- Checked: `tests/guides.test.js` (figures equal the model test's 913/858/785/196/228/262 and the
  audit's 986 with the sea counted; the pages show them as the calculator formats them; the group
  message is the app's share text; dated, canonical, hreflang, Open Graph, JSON-LD; every link inside
  the site resolves; calculator links carry public places only; the footer links in all three pages),
  `tests/pages.test.js` (fresh files, the sitemap), `tests/carname.test.js` over the guides;
  html-validate clean on the six guides; a browser check at 320/390/768/1280, light and dark.

### D-154 Domain cutover: GitHub writes the CNAME, the counter skips local hosts, client ids say Tursum
- Date: 2026-12-21
- Status: proposed
- Decision: (1) The `CNAME` file is not committed by Claude ahead of time: Daniel sets the custom domain
  `tursum.no` in GitHub Pages' settings once the DNS resolves, and GitHub commits `CNAME` to `main`
  itself (branch publishing does this); a test checks the file names `tursum.no` once it exists.
  (2) The plate proxy's `ALLOWED_ORIGINS` adds `https://tursum.no` and `https://www.tursum.no`; github.io
  and localhost stay while old links move (deployed 2026-12-21). (3) Client ids and user agents say
  Tursum: Valhalla's `id: 'tursum'`, Entur's `ET-Client-Name: tursum-calculator`, NVDB's `X-Client` and
  the builders' and recorders' user agents (`tursum-… (https://tursum.no; github.com/Ssangulo/tripcost)`);
  internal names stay (D-151: storage keys, the map style's name, the worker `tripcost-plate`).
  (4) The counter's GoatCounter parameters were checked against its documentation (`p` path or event
  name, an event name never starting with `/`, `e=true`, `r`, `rnd` ignored; count.js itself uses
  `sendBeacon`); like count.js, nothing is sent from localhost or a private address. (5) The repo's
  description and topics name Tursum and Norway; the homepage is set once `https://tursum.no/` serves.
- Why: a `CNAME` pushed before the DNS exists makes GitHub redirect every github.io link to a name that
  does not resolve, so the site would go dark; letting the Pages setting write it ties the switch to the
  one moment Daniel has checked the DNS, and the 56 local commits can be pushed before or after it.
  Skipping local hosts keeps test runs and local checks out of the figures (D-141 counts real use).
- Amends: TURSUM_PLAN T11's "Claude: the `CNAME` file".

### D-155 Money text places the currency symbol itself: "913 kr" in Bokmål and Spanish, "kr 913" / "€913" in English
- Date: 2026-12-21
- Status: proposed
- Decision: `src/ui/format.js` no longer lets `Intl.NumberFormat`'s currency style place the symbol. It
  formats the number with the locale's own grouping, decimal sign and minus, then adds the narrow symbol
  (`kr`, `€`) itself: after the number with a no-break space in Bokmål and Spanish ("913 kr", "1 913 kr",
  "913 €"), before it in English ("kr 913" with a no-break space after a letter symbol, "€913" without).
  Ranges carry one symbol ("1 054–1 787 kr", "kr 1,054–1,787"). The app, share text, card and the built
  guide pages all go through it, so they agree whatever ICU data the runtime has.
- Why: ICU changed Bokmål's currency pattern (CLDR's current form is "913 kr"). The server's Node (ICU 73)
  wrote "kr 913", GitHub's Node and browsers "913 kr", so live visitors saw "913 kr" in the calculator and
  "kr 913" on the guide pages and in their group message, and Test failed on GitHub. Pinning Node 20.17.0
  (3e0e141) did not help: the ICU data, not the Node version, differs. Daniel chose "913 kr", the form
  browsers already show. With the order fixed in code the Node pin is dropped (`node-version: 20`).
- Tests: `tests/format.test.js` (exact strings in nb, en, es for NOK and EUR).

### D-156 The "Expenses only / With tyres and wear" switch shows on solo trips too, starting on with wear
- Date: 2026-12-21
- Status: confirmed
- Confirmed: Daniel, 2026-12-21, in chat after T11 ("show the switch for solo trips too"; solo default: with tyres and wear).
- Decision: the switch D-139 gave groups shows on every trip. A solo trip starts on "With tyres and
  wear", so its headline is the D-008 trip cost as before; a group still starts on "Expenses only". The
  receipt follows the switch for any number of people (`src/model/receipt.js`). A side the user picks
  stays when the number of people changes.
- Why: Daniel asked for it (2026-12-21): a driver alone may also want the plain outlay, and the switch was
  missing for them. He chose with wear as the solo default, so the number solo drivers see does not change.
- Amends: D-008 (the solo headline can now be expenses only, by choice) and D-139 (the switch is no longer
  group-only).

### D-157 How a solo trip shows expenses only; the link key `basis=expenses`
- Date: 2026-12-21
- Status: proposed
- Decision: (1) Solo on expenses only: the hero, bar, receipt, rate per km driven and card hold energy and
  fees; the other basis is one line under the receipt ("With tyres and wear: kr 526."; on with wear
  "Expenses only: kr 428."); the "N× what you pay at the pump" ratio is not shown (it says what the trip
  costs beyond the pump, which expenses leave out); the share text reads "This 137 km trip costs kr 428 in
  expenses only; kr 526 with tyres and wear."; the card names the basis and the with-wear total; the
  mini bar shows the basis instead of the rate. (2) The switch's accessible name is "What to count" solo,
  "What the group shares" for a group. (3) Links: `basis=wear` or `basis=expenses`, written only when the
  side differs from the default for the trip's people; old `basis=wear` links open as before; no key =
  the default.
- Why: one clear amount at a time, the other always one line away (as D-139 does for groups); the ratio
  next to an expenses total would contradict it. Writing the key only when it differs keeps links short
  and lets a link without it follow the people count.
- Tests: `tests/receipt.test.js` (matrix: solo on both bases in en/nb/es; Stavanger–Bergen solo
  785/913 kr), `tests/group.test.js` (default and link key).

### D-158 Ferry departures: Entur's next car ferries under the route cards, shown but not counted yet
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat, as written, plus a tiny "Entur" footnote where ferry times show (his addition).
- Decision: (1) Under the route cards a "Ferry departures" block gives, for each ferry of the selected route,
  the estimated time at the quay, the next 3 departures (Entur's journey planner, live, from the browser)
  and the wait. Prices, travel time, receipt, share text and links do not change; the block says so (the
  wait moves the timeline in T13). (2) Only one direct car-ferry leg between exactly the two quays counts: the
  query filters by submode and the answer is checked again. (3) States: finding; departures; none within
  24 h; no timetable (no such connection, quay without a stop id, crossing outside the price list);
  failed, with "Try again". A failure never reads as "no departures". (4) Uncertainty in words: a wait of
  5 min or less also names the wait for the next one; notes for an old answer that could not be
  refreshed, a time already passed, travel more than 14 days ahead, and an earlier ferry whose wait is not
  counted (A-56). (5) One lookup per ferry of the selected route, after the route's times are final; kept
  5 min. Entur gets two quay ids and a time, never the places. (6) Entur (NLOD) is credited in the README
  and `docs/SOURCES.md`, like NVDB, and by a tiny "Entur" footnote in the block whenever departures are
  shown (Daniel's addition: it makes the times more credible).
- Why: the plan's T12. In a sample of 125 ferry routes (2026-12-22) 104 had a direct car sailing; others came
  back as passenger boats, walks to another quay or changes of boat, which a car cannot use. With the
  submode filter Onøy–Selvær's car ferry appears, hidden before behind passenger boats. Rutepris
  (MIT, read, no code reused) takes the first water leg of any kind and drops waits over 6 h; Bodø–Moskenes
  has real waits longer than that, so ours are shown, with the weekday when it is another day.
- Amends: D-025 (the footnote is another exception, after D-034, D-100 and D-140).
- Tests: `tests/route-departures.test.js` (recorded answers in `tests/fixtures/entur/`).

### D-159 The ferry wait moves the timeline: tolls after it, the next ferry, arrival and a return on arrival
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat, as written.
- Decision: (1) When the timetable is known, the car takes the first departure at or after its arrival at the
  quay. The wait and the timetable's own crossing time replace the router's crossing, and everything after that
  ferry moves: toll times (rush prices, hour rule), the next ferry's quay time, the arrival and a way back that
  leaves on arrival (D-047). A way back at a picked time stays put. A ferry is priced on the day it sails.
  (2) An unknown wait (no timetable, no departures, failed) adds nothing, and the block says so at that ferry.
  (3) Lookups stay with the selected way out and way back (D-158), now both whichever tab shows, one after the
  other because each wait moves the next arrival. A card whose waits are not all known reads
  "4 h 11 min + ferry wait"; one that knows them "4 h 24 min incl. about 19 min ferry wait". Its tolls count
  only the waits known. (4) The receipt explains a changed toll under the Tolls line: "kr 32 more in tolls because
  of the ferry times (about 19 min waiting, an estimate)."; nothing when the tolls do not change or were typed
  over. The passings list shows each wait. Share text, card and links do not mention it.
- Why: the plan's T13. Stavanger–Bergen left at 10:24 on 2026-12-29 passes Bergen's stations from 14:20 to 14:29 by the
  router's times and from 14:33 to 14:42 with waits of 13 and 6 min, after the rush price starts at 14:30:
  tolls 134 kr, not 102. Looking up every alternative would multiply the requests to Entur for routes nobody
  opened; saying "+ ferry wait" keeps the comparison honest without them.
- Amends: D-158 (the wait is now counted), D-047 and D-056 (the arrival holds the waits).
- Tests: `tests/route-ferry-wait.test.js` (recorded route and Entur answers).

### D-160 Fuel prices and the NOK/EUR rate update themselves weekly (amends D-026)
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat ("yes, I confirm D-160").
- Decision: a weekly GitHub Action of its own (Mondays, after Norges Bank's afternoon rate) fetches SSB table 09654
  (diesel, petrol 95) and Norges Bank's EUR/NOK, and commits only when the values pass fixed limits and the tests are
  green; otherwise the last good values stay and an issue opens. SSB publishes monthly, so the check is weekly and
  the fuel price moves once a month. The rate is weekly, not daily as D-026 and B-01 foresaw. Tests that pin kroner use
  frozen October 2026 prices.
- Why: Daniel asked for a weekly update (2026-12-22). No usable weekly pump-price source for Norway was found: the open
  crowd-sourced one had no price newer than May 2026. Findings, limits and phases: `docs/PRICES_PLAN.md`.

### D-161 "Start over" in the header: back to a first visit
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat, as described.
- Decision: a labelled button in the header, left of the settings, on every calculator page. It is a link to the
  page's own address without a query, so it opens as a first visit (D-135): no route, no car, no own numbers.
  Language, currency, theme and the remembered AutoPASS choices (D-051) stay: they are settings, not the trip.
  No confirm question: the trip is written to the address first, so the browser's Back button restores it.
- Why: Daniel asked for an obvious button to go back to the start (2026-12-22). "Reset all" only covers "Use my own
  numbers", and the route's × only the route. Loading the clean page cannot leave a half-cleared state behind.
- Tests: `tests/layout.test.js`.

### D-162 Badge explanations are written for the user; internal notes never reach the page
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat (the request itself).
- Decision: pressing a badge ("Assumption", "Estimate", …) shows a short text in the page language: what the figure
  is, where it comes from, its likely range and, where there is one, a link to the source. The words are `src.*`
  strings in `src/i18n`, picked by `src/ui/notes.js`; figures and dates are filled in from the data node, never
  typed into the string. A node's `source.text` stays the project's own record (A- and D-numbers, method) for
  `docs/SOURCES.md` and the tests, and is never shown. No person is named in the pages, `data/`, `docs/SOURCES.md` or
  `docs/METHODS.md`: write "the owner". The guide pages no longer link to `docs/ASSUMPTIONS.md`.
- Why: the page printed `source.text` as it was, in English on every page, with names, decision numbers and
  "Fix: docs/ASSUMPTIONS.md". That is unprofessional and of no use to a visitor.
- Amends: D-025 (the badge text is the one place in the app that explains a figure).
- Tests: `tests/notes.test.js`.

### D-163 A picked or looked-up car gets an estimated depreciation (amends D-077)
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22: asked for an automatic depreciation figure from the chosen car and its year; chose
  "After insurance + km" for when the ownership total shows.
- Decision: depreciation fills itself in as an estimate with a likely range; the user can type over it. The result
  panel says what the car loses in value a year and asks for insurance and km per year; "Including ownership" shows
  once both are entered. Km per year still starts empty (D-137). It never enters the trip cost (D-008, D-108). The
  reference car keeps its owner's figure (A-05); a first visit stays empty (D-135).
- Why: for most cars this is the largest cost of owning one, and few people know their own figure.
- Tests: `tests/depreciation.test.js`.

### D-164 The used-car price guide is read for statistics only; its prices never enter the repo
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22: chose "Derived curves only", told that no open licence was found and that OFV's
  new-car list forbids copying.
- Decision: the November used-car guides (2014–2025) and OFV's new-car lists, public PDFs at Skatteetaten, are read
  offline (`scripts/build-depreciation.mjs`, cache `~/scratch/bol/`). Only our own statistics over many cars are
  published (`data/depreciation.json`): no price, table or model name from them. The price of one car comes from RDW's
  open data.
- Why: they are the only Norwegian source that follows the same car from year to year. This lowers the licence risk;
  it is not a legal clearance.
- Tests: `tests/depreciation-build.test.js`.

### D-165 How depreciation is worked out
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat ("confirm D-165").
- Decision: value now = the version's Dutch list price × Norwegian kroner per euro at its age and powertrain; the loss
  this year = that value × the average loss at that age over all guide pairs 2014–2025. Without a list price (most cars
  before 2010, or a plate with no match) the typical value of the powertrain and mass band. A car from this year loses
  the step from its new price. Likely range = two in three cars, combined with the spread between years. Ages with few
  data borrow petrol's loss (hybrids) or keep the last one (electric). Formulas: METHODS.md; limits: A-57, A-58.
- Why: one factor per age absorbs the tax differences between the countries, and averaging eleven years keeps the
  2021–22 price rise from deciding the loss. A single car is typically 11–17 % from the estimated value with a list
  price, 21–33 % without.

### D-166 Insurance starts empty for every car but the reference car (amends D-077)
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat ("make the insurance field start empty").
- Decision: a picked or looked-up car's insurance is empty (kind `missing`), like its km per year (D-137), and the
  ownership total shows once both are entered. The reference car, still opened by old links, keeps its 8,000 (A-03).
- Why: the field held the reference car's 8,000 and the total waited for a changed value, so someone who really pays
  8,000 never saw it.
- Tests: `tests/car.test.js`.

### D-167 "I do the work myself" moves into "Use my own numbers"; two captions go
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat (the request itself).
- Decision: the switch sits first under "Wear & maintenance" in the box, above the hourly rate it changes, without its
  hint. It counts in "{n} changed" and in "Reset all", and a link that carries it opens the box (D-081). The captions
  under "Tolls, ferries & parking" and "Use my own numbers" are removed: the titles say enough.
- Why: it is a setting of the wear figures, used by few; the Car group gets shorter.

### D-168 The logo: a T with a winding road, and the name as artwork
- Date: 2026-12-22
- Status: confirmed
- Confirmed: Daniel, 2026-12-22, in chat (chose the kit "Tursum-A-Switchback", then approved the plan).
- Decision: the kit's logo replaces the old road mark in every header (30 px high, 24 px up to 640 px wide), on the
  trip card and on the three link previews. Its paths live once, in `src/ui/logo.js`, unchanged from the kit. The site
  icon is `favicon.ico` (16, 32, 48 px) and `favicon.png` (96 px), with `apple-touch-icon.png`, all the kit's own files,
  the same on every page. No SVG icon and no web manifest.
- Why: one mark everywhere. Google's list of icon formats has no SVG, it does not say which icon it takes when several are
  declared, and it asks for a stable address
  (https://developers.google.com/search/docs/appearance/favicon-in-search); the ICO already holds the small sizes.
- The kit stays outside the repo, which GitHub Pages publishes whole: `/home/daniel/scratch/tursum-inputs/brand/`.
- Tests: `tests/pages.test.js`, `tests/layout.test.js`.

### D-169 The guides are hidden from the calculator until Daniel has rewritten them (pauses the footer of D-153)
- Date: 2026-12-23
- Status: confirmed
- Confirmed: Daniel, 2026-12-23, in chat (the request itself).
- Decision: the "Guides" footer is off on the three calculator pages (`SHOW_GUIDES = false` in `scripts/pages.mjs`; set it
  to `true` and run the script to bring it back). The guide pages stay at their addresses and in the sitemap.
- Why: the texts read as machine-written; Daniel wants to go over them first.
- Tests: `tests/guides.test.js`.

### D-170 Languages show only inside the settings box (amends D-151)
- Date: 2026-12-23
- Status: confirmed
- Confirmed: Daniel, 2026-12-23, in chat (the request itself).
- Decision: the header link with the visitor's own language ("Español") beside the settings button is removed. The button
  shows the page's language as a code ("NB | NOK") and the menu under it changes it. The last picked language is no longer
  stored, since only that link read it; the page's path still sets the language.
- Why: it appeared for some visitors only and looked like a stray word outside the box.
- Tests: `tests/pages.test.js`.
