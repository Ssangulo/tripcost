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

