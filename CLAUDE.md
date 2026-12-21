# CLAUDE.md: True trip cost calculator (router)

A calculator that answers one question: **how much does a trip (road trip) really cost the car owner?**
People usually count only fuel, but there are many more costs behind it. The goal is a calculation
that is as accurate as possible. Daniel's personal project, built with care in case others find it useful.

This file routes: it says where things live and what to read for a task, and holds rules, not
content. Exception, on purpose: "Decided by Daniel" stays here because it is the anti-drift guard
every session needs. Detail lives in the files below and in folder `CLAUDE.md` files
(`data/`, `src/ui/`, `src/route/`), which load by themselves when you work in that folder.

## Rules
- **Decided vs open.** "Decided by Daniel" changes only with his explicit confirmation; everything
  else is open: propose, decide and give the reasoning.
- **Decision log `docs/DECISIONS.md`** (the drift safeguard): every decision gets an entry with date,
  reasoning and status (`proposed` / `confirmed` / `superseded-by`). Only `confirmed` entries are
  cited below (`node --test` checks it). If a new decision contradicts an old one, flag it to Daniel
  before changing anything. Find entries with
  `grep -n '^### D-\|^- Status' docs/DECISIONS.md`, then read only the entry you need.
- Every default value has a source (`data/`, D-078/D-079); never hardcode a number in UI code.
- Commit after each logical change; Daniel pushes (see `~/CLAUDE.md`).

## How to work (D-093)
- One session per task; `/clear` between tasks. Plan Mode uses agents (Explore, Plan, build) when
  it judges them useful; a small, known change is done inline. Give each agent the files to read
  from the table below and the "Do NOT load" list, so it does not re-read the whole repo.
- Read this file, then only what the table below names for the task.
- Every step ends at a check: `node --test` (model maths, sources, en/nb/es keys, decision log,
  source registry + README block, no car name in the UI); UI work also gets a browser check.
- When a phase finishes, update the `Status:` / `Next:` lines at the top of its plan file.

## Run
- `python3 -m http.server 8765`, open http://localhost:8765 (no build step). Test: `node --test`.
- **CPU cap (shared 96-core server, `~/CLAUDE.md`):** run every local job as
  `nice -n 19 taskset -c 88-95 <cmd>` (8 cores): tests, data builds, headless browser checks, scripts.
  Uncapped, `node --test` starts one worker per core it sees (up to 95); capped it sees 8 and the
  suite still takes ~4 s. More cores only if Daniel agrees; `http.server` sits idle, no cap needed.
- Repo https://github.com/Ssangulo/tripcost (public), live https://ssangulo.github.io/tripcost/
  (Pages redeploys ~1 min after a push to `main`). `gh` is logged in as Ssangulo.

## Where to go
| Task | Read first |
|---|---|
| What's next, status | `docs/TURSUM_PLAN.md` (launch, phases T1–T14), `docs/ROUTE_PLAN.md` and `docs/CAR_PLAN.md` (Status/Next at the top), `docs/BACKLOG.md` |
| Tursum launch (name, domain, audit fixes, ferries, group receipt), phases T1–T14 | `docs/TURSUM_PLAN.md`: Context, Decisions, Inputs and your phase only; backlog B-11 |
| Electric cars, hybrids, make/model selector (V0–V9, done) | `docs/BACKLOG.md` B-10; finished plan `docs/_archive/ev-V0-V9.md` (read only the section needed) |
| Route planner (tolls, ferries, map), phase R4 | `docs/ROUTE_PLAN.md`; code `src/route/`, `src/model/route/` |
| Routes across Europe, base map by default, visible fuel price (E1–E5, done) | `docs/BACKLOG.md` B-08; finished plan `docs/_archive/europe-E1-E5.md` (read only the section needed) |
| Car picker, wear study (W3, W5–W7), plate lookup | `docs/CAR_PLAN.md`; reference car `data/cars/passat_b6_bkc.json` → `wear.items` |
| Formulas | `docs/METHODS.md` |
| An assumption and how to fix it | `docs/ASSUMPTIONS.md` (grep the A-number) |
| UI, design | `DESIGN.md` + `src/ui/CLAUDE.md` |
| Data values, sources | `data/CLAUDE.md` |
| Link-preview images `og.png`, `og-en.png`, `og-es.png` | screenshot `scripts/og.html?lang=…` at 1200×630 (see its header) |
| The three language pages, sitemap, robots | generated: `node scripts/pages.mjs` from `scripts/page.template.html` + `src/i18n` (never edit `index.html` by hand) |

## Do NOT load (grep them instead, or skip)
- `docs/SOURCES.md` and the README source table: generated from `data/` by `node scripts/sources.mjs`.
- `docs/DECISIONS.md` whole (grep, as above); `docs/_archive/` (finished plans: history only).
- `docs/data-reports/`, `vendor/`, `tests/fixtures/**`, `data/tolls/` and `data/ferries/` JSON,
  `data/catalogue/index.json` and `data/catalogue/makes/` (built from RDW).
- `/home/daniel/Passat/` beyond the files `data/CLAUDE.md` lists; never its `raw/`.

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
- **How to work:** lean context (router `CLAUDE.md`, folder contracts, "Do NOT load" lists), one session per task; Plan Mode uses agents when it judges them useful, each pointed at the files it needs. Rigour comes from sources, tests and Daniel's checks. [D-093]
- **Labour:** workshop hourly rate by default; a DIY switch sets labour to 0, and a slider + number field allows any rate. The wear table keeps parts and labour hours separate. [D-007]
- **Result:** marginal cost (what the trip adds) is the headline; cost including ownership is shown beside it, never mixed. [D-008] With 2+ people the per-person amount leads, switch "Expenses only / With tyres and wear" defaulting to expenses only, the other amount in one line. [D-139]
- **Languages:** English, Norwegian (bokmål) and Spanish from day one. [D-009]
- **Car defaults:** Daniel's own figures where he has them; anything else is a labelled, sourced estimate. [D-010]
- **No method/sources text in the UI:** formulas, sources and assumptions live in `docs/`; example inputs (distance) show no source. [D-025] Separate guide pages may explain the method in plain words, dated, linking to `docs/METHODS.md`. [D-140]
- **Currency:** NOK/EUR display switch at a fixed official rate; the model always computes in NOK; daily auto-update pending (B-01). [D-026]
- **Share card:** Share button → card image + text + link (native share / copy / download). [D-027]
- **Car names:** the UI and share card may show the car the user picked; the reference car is never named ("Reference car (diesel estate, 2006)"). [D-068]
- **Hosting:** public GitHub repo `tripcost`, served by GitHub Pages from `main`. [D-023]
- **Tursum:** the product is Tursum at https://tursum.no/ (GitHub Pages, custom domain); Bokmål at `/`, English `/en/`, Spanish `/es/`. [D-138]
- **Measuring use:** Search Console + a cookieless counter; paths without query, a few named events; never places, plates, coordinates or prices. [D-141]
- **Routing:** FOSSGIS Valhalla on the live page; trips over 1,400 km: a FOSSGIS OSRM sketch cut into Valhalla pieces, joined; the Statens vegvesen route API only offline, as a test reference. [D-030] [D-097]
- **Map:** custom vector style matching the app (MapLibre + OpenFreeMap), light and dark. [D-031]
- **Toll prices:** NVDB stations and rules + our own sourced price tables for the big city rings; NVDB-only prices are labelled "estimate". [D-032]
- **Ferry prices:** the AutoPASS price list is copied in with source and date while permission is requested; no data = "price unknown", never 0. [D-033]
- **Map attribution:** one small attribution line on the map, required by the data licences; an exception to D-025. [D-034]
- **Return trip with a route:** the way back is fetched and priced as its own route (amends D-017 in route mode). [D-035]
- **Assumptions:** one tyre life for all sets in Phase 1 (per-type wear is Phase 2); every assumption is listed in `docs/ASSUMPTIONS.md` with how to fix it. [D-022]
- **Unidentified tolls:** an OpenStreetMap toll gantry no station explains is shown as a "possible toll not identified" warning; it never changes the price. [D-046]
- **Way back:** by default it leaves on arrival; the user can pick a return time. [D-047]
- **Places:** across Europe: Kartverket for Norway, Photon (OpenStreetMap) abroad; the country list lives in `data/countries/europe.json` (no RU, BY). [D-048] [D-096]
- **Uncertain prices:** each toll/ferry item carries a small tag (estimate / price unknown / price list ended), no summary line. [D-050]
- **AutoPASS:** a tick box "I have an AutoPASS tag" in route planning; it sets tag prices for tolls and the with-tag price for ferries; unticked by default, remembered between visits. [D-051]
- **Route first:** From/To lead the Trip group, no route/by-hand switch (the route's × clears it); the map sits in the left column inside Trip, a full-screen-able strip on phones. [D-052]
- **Unknown in a total:** a card's toll/ferry total carries the "price unknown" tag when an item was left out of it. [D-053]
- **Tolls abroad:** not priced; one line "Tolls outside Norway: not included", tagged "price unknown". [D-098]
- **No range in the result:** the result panel shows no "Likely range"; the model keeps `range()` for later. [D-065]
- **Car picker:** make/model/year with autocomplete gives sourced fuel, wear and tyre figures; the sliders sit in a collapsible "Use my own numbers" box, except the fuel price, which is always visible and editable under the car (consumption stays in the box). Plan: `docs/CAR_PLAN.md`. [D-066] [D-095]
- **No season switch:** one consumption figure; the reference car's is 5.7/6.5 weighted by the legal studded-tyre season; old `season=winter` links open at 6.5. [D-067] Exception: electric driving gets a Summer/Winter switch, defaulting from the trip date; petrol/diesel follow later with tyre types. [D-105] [D-106]
- **First visit:** no car; every car figure empty and the result asks for a car (or own numbers) until the user enters something; country prices and the base map stay; old links without a car keep the reference car. [D-135]
- **Picker scope:** petrol + diesel (hybrids count as their fuel); EVs, PHEVs and tyre types later. [D-070]
- **Other cars:** archetype component tables (fuel × size class) + a sourced age/km curve, labelled "typical". [D-071]
- **Age/km inputs:** year from the picker; odometer optional (blank = SSB average for that age). [D-072]
- **Labour hours:** (published workshop fixed price − parts) ÷ rate, cited by hand, labelled estimate. [D-073]
- **Repairs:** a yearly allowance by age/km on the ownership side only, never in the headline. [D-074]
- **Time-only items** (brake fluid, coolant, rust protection) are ownership costs; marginal wear = km items. [D-075]
- **Picker:** no picked car shows wear as 0 or a guess (the flag `?picker=1` ended with V6, D-128). [D-076]
- **Picked car ownership:** hidden until the user enters insurance/depreciation and km per year; km per year starts empty. [D-077] [D-137]
- **Sources registry:** `data/sources.json` lists every dataset/page (licence, date, use); rendered into `docs/SOURCES.md` and the README. [D-078]
- **Source kinds:** owner, official, published, estimate, typical, assumption, placeholder, missing; a computed value takes its weakest input's kind; estimate/typical carry low/high. [D-079]
- **Component tables** feed the two wear inputs (parts/km, labour h per 1,000 km); an incomplete table never reaches the result: the placeholder stays, tagged. [D-080]
- **Car URL keys:** `car`, `yr`, `odo`, `picker=1`; "Use my own numbers" opens by itself when a link carries changed values. [D-081]
- **Oil service:** VW's 15,000 km, counted per km; the 1-year limit is recorded, not used. [D-082]
- **Parts prices:** mid-range brands by default; budget = low bound, VW original = high bound. [D-083]
- **Clutch + dual-mass flywheel:** a km item in the trip cost. [D-084]
- **No tyre-swap item.** [D-085]
- **Labour:** 1,300 NOK/h as a general Norwegian rate, shown as an estimate; job hours from published labour times (amends D-073). [D-090]
- **Map on first load:** the base map shows at Trondheim, zoomed out, before any route; the pan limit covers Europe. [D-094]
- **Plate lookup (Norway):** a plate field with a small flag looks the car up in Vegvesen's API through `proxy/` (Vegvesen said yes, 2026-12-11); live before W5, a looked-up car's wear stays the placeholder, tagged (amends D-076); electric and plug-in plates priced for everyone since V6 (D-128). [D-091] [D-099] [D-121]
- **Plate credit:** "Vehicle data: Statens vegvesen" under a looked-up car, the second exception to D-025. [D-100]
- **Plate consumption:** official figure + 15 % for every looked-up or picked fuel car (any test method or fuel; a PHEV's empty-battery figure too); the user can enter their own. [D-116]
- **Energy defaults (Norway, V2):** home 1.23 NOK/kWh (SSB, after support), fast 6.24 (operator median); PHEV "sometimes" 55 %; EV kWh = official × 1.05 summer / × 1.35 winter (× 1.15 more for NEDC), no extra charging loss; BEV leaves at 100 %, fast-charges from 15 %; a PHEV's empty-battery figure from its weighted figure by the official utility factor. [D-117] [D-118]
- **All powertrains:** petrol/diesel, HEV, PHEV and BEV, by plate and by a cascading Make → Model → Year → Version selector; Norwegian prices for every car; the selector's list is built from the Dutch register (RDW open data); picked cars follow the plate consumption rules; phases V1–V9 in order. Plan (done) `docs/_archive/ev-V0-V9.md`. [D-103] [D-104] [D-109] [D-112] [D-113] [D-114]
- **EV charging:** a trip's first battery (home-charged) costs the home price, the rest the fast-charging price; "I can charge at the destination" refills for the way back. [D-107]
- **Powertrain model:** range = the car's battery energy ÷ consumption; the fuel slot holds fuel + electricity; destination charging applies to PHEVs too; unsourced energy inputs stay `missing` (0), never invented. [D-115]
- **PHEV:** "How often do you plug in?" (daily / sometimes = research share / rarely) sets the charge at departure; electric km capped by range. [D-110]
- **Battery ageing:** ownership side only, never the trip cost. [D-108]
- **Design:** a full design pass over the whole page before the EV release (EV_PLAN V8). [D-111]
- **Plate links:** one `pc` key holds the looked-up car (never the plate); the reference model (VW Passat, BKC, estate) keeps its wear table and tyres. [D-102]
- **Selector (public, V6):** a fold-out under the plate field, Make → Model → Year → Version; versions without an official figure listed last, marked; URL `car`, `yr`, `v`; RDW versions grouped by D-119. [D-128] [D-119]
- **Electricity prices** (home, fast charging) sit under the car like the fuel price. [D-129]
- **Electric controls:** under the car the Summer/Winter switch, a plug-in's "How often do you plug in?" and, with a return trip, "I can charge at the destination"; an "Electricity" group in "Use my own numbers"; the receipt's energy row reads Fuel / Electricity / Fuel & electricity with L or kWh sub-rows. [D-130]
- **Archetype classes:** four kerb-mass bands (S < 1,150, M, L, XL ≥ 1,800 kg) shared by every powertrain; SUVs by mass only; chassis items and tyres priced per band, engine items per powertrain. [D-122]
- **Tyres for other cars:** a picked or looked-up car takes its band's tyre set price; life stays 40,000 km, an electric car's 33,300 km. [D-123] [D-125]
- **Regenerative braking:** hybrid/EV pad intervals × halfway to 1/friction share (HEV 1.5, PHEV 2.0, BEV 3.4); EV discs × 1.0 (rust). [D-124]
- **Clutch:** counted for every petrol and diesel archetype, manual or automatic. [D-126]
- **Archetype figures:** parts, hours and tyre prices `typical` (±25 % at least); one generic interval and chassis time for all bands; 12-month-limited items per km (as D-082); inspection, A/C desiccant, AdBlue not counted. [D-127]
- **Season per trip:** with a route, the way out's departure sets the electric season for both legs; a chosen season stays; with destination charging each leg spends its own battery. [D-131]
- **EV tolls without an EV price:** with a tag, NVDB price × 0.8 × 0.7 (the guideline's least discount), labelled estimate; without a tag, the full price. [D-132]
- **Version labels:** the body word only where it tells two versions apart (RDW calls most hatchbacks "estate"). [D-133]
- **Missing official figure:** the result panel says what it does to the total ("Electricity is not counted …") with "Enter your figure", which opens the box at that input. [D-134]
- **Plate powertrains:** fuel codes + `hybridKategori` decide BEV/PHEV/HEV (other hybrids unsupported); figures read WLTP block → plain fields (NEDC unless the method says WLTP) → NEDC fields; a plug-in's register figures are weighted and backed out; built like a picked car; `pc` version 2, version 1 still opens. [D-120]

## Principles
- An accurate result matters more than a simple one. No assumption stays hidden, and every default value has a documented source.
- If you don't know something, say so. Ask Daniel before making anything up.
