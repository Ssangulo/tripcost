# CLAUDE.md: True trip cost calculator

## What this is
A calculator that answers one question: **how much does a trip (road trip) really cost the car owner?**
People usually count only fuel, but there are many more costs behind it. The goal is a calculation that is as accurate as possible.

This is Daniel's personal project, built with care in case other people find it useful.

## How to use this document
This is a living document, and you may edit it as the project moves forward. Always keep two things apart:
- **Decided by Daniel**: these do not change without his explicit confirmation.
- **Open**: you propose and decide, and you give your reasoning.

**Safeguard against drift.** Design and implement a mechanism of your own that leaves a record of every decision: what was decided, why, when, and whether Daniel confirmed it. In addition:
- Never move anything to "Decided" without Daniel's confirmation.
- If a new decision contradicts an earlier one, flag it before changing anything.

This file contains no data. The car data for Phase 1 will come in a separate file.

**Decision log: `docs/DECISIONS.md`** (the drift safeguard). Every decision gets an entry there with
date, reasoning and status (`proposed` / `confirmed` / `superseded-by`). Each bullet under "Decided by
Daniel" cites its entry, e.g. `[D-007]`, and only `confirmed` entries may be cited. `node --test`
checks this (`tests/decisions.test.js`). New proposals go into the log as `proposed`; they are not
added to the section below until Daniel confirms.

## Car data source (Phase 1)
Daniel's Passat project lives in `/home/daniel/Passat/` (a separate VCDS diagnostics project). It is
large; **do not scan it, and never open `raw/`**. For costs, read only:
- `car.json`: specs, purchase date/km, home, modifications.
- `service_log.csv`: every job with date, km, interval, `cost_nok` (mostly blank), parts.
- `costs.csv`: running costs (empty as of 2026-12-04).
- `issues.csv`: open faults/symptoms (hints at upcoming repairs).
- `CLAUDE.md` there: driving profile (~13,500 km/yr, Steinkjer/Trondheim, salted winters, towing).
Treat that folder as read-only from this project; copy figures into `data/` with a `source` instead.

## Working on the code
- Run: `python3 -m http.server 8765` in this folder, open http://localhost:8765 (no build step).
- Repo: https://github.com/Ssangulo/tripcost (public). Live: https://ssangulo.github.io/tripcost/ ; GitHub Pages
  redeploys ~1 min after every push to `main`. `gh` is logged in as Ssangulo on this server.
- Test: `node --test` (model maths, every data value has a source, en/nb/es keys in sync, decision log, source registry + README block, no car name in the UI).
- Formulas: `docs/METHODS.md`. Assumptions + how to fix each: `docs/ASSUMPTIONS.md`. Pending work: `docs/BACKLOG.md`. Defaults + sources:
  `docs/SOURCES.md` and the README's source table are GENERATED from `data/` + `data/sources.json`, so after any change there run `node scripts/sources.mjs` (a test fails otherwise). Design rules: `DESIGN.md` (use the installed `frontend-design` plugin for UI work). Defaults + sources: `data/` (never hardcode a number in UI code).
- Link-preview image `og.png`: regenerate by screenshotting `scripts/og.html` at 1200×630 (see its header).
- Big tasks, each in its own Plan Mode session with agents:
  - **Route planner** (tolls + ferries from the route, map): plan in `docs/ROUTE_PLAN.md`, phases
    R0–R4. R0–R3 done (R3 = map + route UI: `src/ui/route.js`, `routeview.js`, `map.js`,
    `mapstyle.js`, `vendor/maplibre/`); next: R4 (release docs; R3's "Open" list). Rebuild data: `npm run data`.
    Browser checks with a real map: headless Chromium needs Xvfb (WebGL via SwiftShader); see R3 "done".
    Check a route's prices by eye: `node scripts/route-receipt.mjs <fixture-id> --at=2026-12-11T07:30 [--trace]`.
    Tests never touch the network; fixtures are re-recorded by hand (`scripts/record-*.mjs`, 1 req/1.5 s).
  - **Car picker + wear study** (D-013, D-066 to D-081): plan in `docs/CAR_PLAN.md`, phases W0–W7.
    W0–W2 and W4 done (W4: reference-car table complete, 17 items, wear 0.57 kr/km; CAR_PLAN "Result of W4").
    W3 (EEA catalogue) blocked by EEA outage 2026-12-05, retry when `https://discodata.eea.europa.eu/`
    answers 200; then W5–W7. Reference-car table = `data/cars/passat_b6_bkc.json` → `wear.items`.
    Browser checks: playwright-core (not in the repo) driving `~/.cache/ms-playwright/chromium-1134`
    with `--no-sandbox --disable-gpu --disable-dev-shm-usage`, `waitUntil: 'domcontentloaded'`.

## Decided by Daniel
- **Phase 1 first:** a "simple" calculator built for Daniel's car, a 2006 VW Passat B6 Variant 1.9 TDI (BKC engine) in Norway. [D-001]
- **Built to grow:** everything must be built so it extends to Phase 2 easily, without rewriting. [D-002]
- **Adjustable variables in Phase 1:** [D-003]
  1. Fuel consumption (L/100 km).
  2. Fuel price.
  3. Tyre cost: an editable default value (low priority).
  4. Added cost from wear and use (oil and filters, timing belt, brakes, …). In Phase 1 this is one conservative number that you estimate from the context and the car data. Later, the idea is to estimate it per car model.
  5. Optional: total cost per km, which adds ownership costs (insurance, depreciation, …).
- **Format:** design it as a web page (HTML) first. Later, possibly a Play Store app. [D-004]
- **GitHub repository:** all calculations and models must be reproducible and transparent. [D-005]
- **How to work:** one main session per task; Plan Mode only to start a phase, planned inline; subagents only for a broad read-only search or truly independent, sizeable file sets. Rigour comes from sources, tests and Daniel's checks. [D-092]
- **Labour:** workshop hourly rate by default; a DIY switch sets labour to 0, and a slider + number field allows any rate. The wear table keeps parts and labour hours separate. [D-007]
- **Result:** marginal cost (what the trip adds) is the headline; cost including ownership is shown beside it, never mixed. [D-008]
- **Languages:** English, Norwegian (bokmål) and Spanish from day one. [D-009]
- **Car defaults:** Daniel's own figures where he has them; anything else is a labelled, sourced estimate. [D-010]
- **No method/sources text in the UI:** formulas, sources and assumptions live in `docs/`; example inputs (distance) show no source. [D-025]
- **Currency:** NOK/EUR display switch at a fixed official rate; the model always computes in NOK; daily auto-update pending (B-01). [D-026]
- **Share card:** Share button → card image + text + link (native share / copy / download). [D-027]
- **Car names:** the UI and share card may show the car the user picked; the reference car is never named ("Reference car (diesel estate, 2006)"). [D-068]
- **Hosting:** public GitHub repo `tripcost`, served by GitHub Pages from `main`. [D-023]
- **Routing:** FOSSGIS Valhalla on the live page; the Statens vegvesen route API only offline, as a test reference. [D-030]
- **Map:** custom vector style matching the app (MapLibre + OpenFreeMap), light and dark. [D-031]
- **Toll prices:** NVDB stations and rules + our own sourced price tables for the big city rings; NVDB-only prices are labelled "estimate". [D-032]
- **Ferry prices:** the AutoPASS price list is copied in with source and date while permission is requested; no data = "price unknown", never 0. [D-033]
- **Map attribution:** one small attribution line on the map, required by the data licences; the only exception to D-025. [D-034]
- **Return trip with a route:** the way back is fetched and priced as its own route (amends D-017 in route mode). [D-035]
- **Assumptions:** one tyre life for all sets in Phase 1 (per-type wear is Phase 2); every assumption is listed in `docs/ASSUMPTIONS.md` with how to fix it. [D-022]
- **Unidentified tolls:** an OpenStreetMap toll gantry no station explains is shown as a "possible toll not identified" warning; it never changes the price. [D-046]
- **Way back:** by default it leaves on arrival; the user can pick a return time. [D-047]
- **Places:** Norway only for now; more countries are coming, so keep the country filter easy to widen. [D-048]
- **Uncertain prices:** each toll/ferry item carries a small tag (estimate / price unknown / price list ended), no summary line. [D-050]
- **AutoPASS:** a tick box "I have an AutoPASS tag" in route planning; it sets tag prices for tolls and the with-tag price for ferries; unticked by default, remembered between visits. [D-051]
- **Route first:** From/To lead the Trip group, no route/by-hand switch (the route's × clears it); the map sits in the left column inside Trip, a full-screen-able strip on phones. [D-052]
- **Unknown in a total:** a card's toll/ferry total carries the "price unknown" tag when an item was left out of it. [D-053]
- **No range in the result:** the result panel shows no "Likely range"; the model keeps `range()` for later. [D-065]
- **Car picker:** make/model/year with autocomplete gives sourced fuel, wear and tyre figures; the sliders sit in a collapsible "Use my own numbers" box. Plan: `docs/CAR_PLAN.md`. [D-066]
- **No season switch:** one consumption figure; the reference car's is 5.7/6.5 weighted by the legal studded-tyre season; old `season=winter` links open at 6.5. [D-067]
- **First visit:** the reference car, unnamed, with an empty picker. [D-069]
- **Picker scope:** petrol + diesel (hybrids count as their fuel); EVs, PHEVs and tyre types later. [D-070]
- **Other cars:** archetype component tables (fuel × size class) + a sourced age/km curve, labelled "typical". [D-071]
- **Age/km inputs:** year from the picker; odometer optional (blank = SSB average for that age). [D-072]
- **Labour hours:** (published workshop fixed price − parts) ÷ rate, cited by hand, labelled estimate. [D-073]
- **Repairs:** a yearly allowance by age/km on the ownership side only, never in the headline. [D-074]
- **Time-only items** (brake fluid, coolant, rust protection) are ownership costs; marginal wear = km items. [D-075]
- **Picker behind `?picker=1`** until archetype tables exist; no picked car shows wear as 0 or a guess. [D-076]
- **Picked car ownership:** hidden until the user enters insurance/depreciation. [D-077]
- **Sources registry:** `data/sources.json` lists every dataset/page (licence, date, use); rendered into `docs/SOURCES.md` and the README. [D-078]
- **Source kinds:** owner, official, published, estimate, typical, assumption, placeholder, missing; a computed value takes its weakest input's kind; estimate/typical carry low/high. [D-079]
- **Component tables** feed the two wear inputs (parts/km, labour h per 1,000 km); an incomplete table never reaches the result: the placeholder stays, tagged. [D-080]
- **Car URL keys:** `car`, `yr`, `odo`, `picker=1`; "Use my own numbers" opens by itself when a link carries changed values. [D-081]
- **Oil service:** VW's 15,000 km, counted per km; the 1-year limit is recorded, not used. [D-082]
- **Parts prices:** mid-range brands by default; budget = low bound, VW original = high bound. [D-083]
- **Clutch + dual-mass flywheel:** a km item in the trip cost. [D-084]
- **No tyre-swap item.** [D-085]
- **Labour:** 1,300 NOK/h as a general Norwegian rate, shown as an estimate; job hours from published labour times (amends D-073). [D-090]

## Phase 2 and beyond (end goal, not now)
- Calculate bom (road tolls) and ferje (ferries) automatically from the route.
- Distinguish tyre types: summer, piggfri (studless winter) and piggdekk (studded).
- Presets per car model.
- Other factors, such as a roof box.

## Open (you propose and decide)
Everything else, for example: stack, repo structure, mathematical model, UI, hosting, tests, licence, and how to package the Android app.
Current proposals are logged in `docs/DECISIONS.md` (D-011 onwards, status `proposed`).

Ideas that came up in conversation and are **not decided**:
- Enter tolls, ferries and parking by hand in Phase 1.
- Split the cost between passengers.
- Show an uncertainty range instead of a single number.

## Principles
- An accurate result matters more than a simple one. No assumption stays hidden, and every default value has a documented source.
- If you don't know something, say so. Ask Daniel before making anything up.
