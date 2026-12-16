# Electric cars, hybrids and the make/model selector: plan

Planned 2026-12-14. Decisions: D-103 to D-115 in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-10.
Absorbs CAR_PLAN W3 (catalogue) and W5 (archetype tables); CAR_PLAN W6 (repairs) and W7 stay there.

Status (2026-12-16): V0 (research, plan, decisions), V1 (powertrain model), V2 (energy data), V3
(catalogue from RDW, one session: V3a + V3b), V4 (plate lookup for every powertrain; proxy with
the EV fields deployed 2026-12-15), V5 (archetype wear and tyre tables, D-122–D-127), V6
(public selector and electric UI, D-128–D-130), V7 (route integration, D-131–D-132) and V8 (full
design pass, D-133–D-134) and V9 (release: D-130 confirmed, V5 doubts re-checked, QA matrix,
accessibility pass, docs) done. Plan finished and archived 2026-12-16 (`docs/_archive/ev-V0-V9.md`).
Next: none here; follow-ups in `docs/BACKLOG.md` B-10.

## Goal
Any car gets the same honest trip cost as the reference car today, whatever its powertrain:
- **Norwegian plate:** the plate lookup finds the exact car, its powertrain and its official
  consumption (L/100 km, kWh/100 km, or both for a plug-in hybrid). Nothing to type but the plate.
- **No Norwegian plate:** a cascading selector, Make → Model → Year → Version, gives the same
  figures from an open register.
- **Light use:** pick the car, set the trip, read the result. Two or three plain choices at most
  (summer/winter for electric driving, "How often do you plug in?" for a plug-in hybrid,
  "I can charge at the destination" for an EV).
- **Careful use:** every default is editable in "Use my own numbers", as today.
- **Finished product:** a full design pass (V8) and a release with docs and QA (V9). No phase is
  done until its checks pass; no number without a source (D-078/D-079).

## Session protocol (every V phase)
1. Start in a fresh session with the phase's ready-to-paste prompt (end of this file). Read the root
   `CLAUDE.md`, this file's "Session protocol", the phase's section and only its "Read first" list.
   Do NOT load what the root `CLAUDE.md` lists under "Do NOT load".
2. Use Plan Mode for the phase. Agents when Plan Mode finds them useful (D-093); give each agent the
   phase's read list and the "Do NOT load" list.
3. Every new decision goes in `docs/DECISIONS.md` (proposed, or confirmed with Daniel's words); every
   new estimate in `docs/ASSUMPTIONS.md` (next free A-number); every dataset in `data/sources.json`,
   then `node scripts/sources.mjs`.
4. A phase is done only when: `node --test` passes; UI phases also pass the browser check in
   `src/ui/CLAUDE.md` (en/nb/es, light/dark, 375 px and 1280 px, no console errors); the phase's
   "Done when" list holds.
5. Commit after each logical change (no `Co-Authored-By` trailer, `~/CLAUDE.md`). Daniel pushes.
6. At the end, update this file: the phase's status line, its "Result" notes (short: what was built,
   figures checked, anything left open), the top `Status:`/`Next:` lines, and the next phase's
   prompt if something changed. Then **give Daniel the next phase's prompt, ready to paste**, in a
   code block, as the last thing in the reply.
7. If a phase is too big for one session, split it (V3a, V3b …), write the split here, and hand over
   the prompt for the remaining part.
8. Stop and ask Daniel when a step needs a decision that is his (anything in "Decided by Daniel",
   or a new trade-off he has not seen). Never invent a number: a missing value is `missing` (D-079).

## What the research found (2026-12-14)
| Need | Source | Licence | Notes |
|---|---|---|---|
| Make/model/year/version catalogue, all powertrains | **RDW open data** (Dutch vehicle register): `m9d7-ebf2` Gekentekende voertuigen + `8ys7-d773` Brandstof, Socrata API at `opendata.rdw.nl` | **Public domain** (API metadata, checked 2026-12-14) | 10.86 M passenger cars (`voertuigsoort='Personenauto'`), new and used imports, old cars too (a 2006 Passat 1.9 TDI 77 kW reads 5.9 L/100 km NEDC). Fields: make, `handelsbenaming`, first admission date, body, kerb mass, cc, length, list price, type-approval keys; per fuel: kW, NEDC and WLTP L/100 km, PHEV weighted L/100 km, **BEV Wh/km** (`elektrisch_verbruik_enkel_elektrisch_wltp`, e.g. Tesla Model 3 2023: 144), electric range, **hybrid class** (`OVC-HEV` plug-in, `NOVC-HEV` self-charging). Some records lack consumption: coverage to measure in V3. No engine names, no battery capacity. |
| Same, EU-wide | EEA CO2 monitoring (CC BY 4.0) | open | Still down 2026-12-14 (`discodata`, `sdi` 503; downloads only through them). Optional cross-check in V3 if it is back; not on the critical path. |
| Norwegian car by plate, EV fields | Vegvesen API (already used, D-091) | permission given | The spec has `elEnergiforbruk` (Wh/km), `rekkeviddeKm`, `vektetKombinertDrivstoff` (PHEV weighted), `utelukkendeElektriskDrift`, `hybridKategori`, and WLTP versions of each. `proxy/trim.js` passes none of the electric ones yet: needs a proxy update + deploy (V4). |
| Home electricity price, Norway | SSB table 09387 (quarterly; power + grid + taxes, øre/kWh; 2026 Q1: 122 øre after support) | CC BY 4.0 | Check Norgespris (fixed-price scheme) handling in V2. |
| Fast-charging price, Norway | operators' published price lists (V2, seen 2026-12-14: Mer 6.99 national, the 7.09/7.99 first seen not confirmed on Mer's page; Tesla, Ionity, Eviny, Recharge, Circle K) | facts, cited by hand | No official average found. A dated median of the largest operators, kind `published`/`estimate`, low/high from the spread. |
| EV real-world consumption by season | NAF/Motor "El Prix" winter and summer tests (12–32 % over WLTP in winter 2024), Green NCAP cold tests, ÖAMTC report | cite figures only | Needs a sourced summer factor and winter factor (V2). |
| Charging losses | UN GTR 15 / Reg. (EU) 2017/1151: WLTP electric energy consumption is measured at the mains (AC) | official | Confirmed in V2 (UN R154 B8 §4.3.4.2; R101 for NEDC): the official Wh/km includes charging losses; a dashboard figure does not (A-42). |
| PHEV real-world use | ICCT/Fraunhofer ISI 2022 (private cars 45–49 % electric km; 4.0–4.4 L/100 km real vs 1.6–1.7 WLTP); ICCT Sep 2026 OBFCM paper (real CO2 3.5–4.6× type approval) | cite figures | Default electric share for "sometimes" (D-110). |
| PHEV fuel use with an empty battery | derive: weighted L/100 km ÷ (1 − UF(electric range)), UF curve from Reg. (EU) 2017/1151 Sub-Annex 8 | official formula | V2 checks the formula and the edition (the EU is changing the UF curve in two steps). |
| EV maintenance | no open per-km table (Ayvens TCO 2024, BEUC 2021, industry pieces) | cite only | Build archetype tables like W4: no oil, belts, clutch; longer brake life (regeneration); heavier car, faster tyre wear. Each item sourced (V5). |

## Decisions (2026-12-14)
Daniel's answers this session (confirmed): D-103 scope, D-104 Norwegian prices for every car,
D-105 summer/winter switch for electric driving (amends D-067), D-106 its default from the trip
date, D-107 charging split by range, D-108 battery ageing on the ownership side, D-109 cascading
selector, D-110 PHEV electric share, D-111 full design pass at the end.
Claude's proposals, confirmed by Daniel the same day: D-112 RDW as the catalogue, D-113
consumption rules for picked cars, D-114 phase order.

## Architecture (target)
```
data/catalogue/index.json          V3: [id, make, model, fuels, yearFrom, yearTo, makeFile, powertrains]
data/catalogue/makes/<make>.json   V3: model → year → version rows (lazy, one file per make)
data/catalogue/aliases.json        V3: make/model name rules for the build
data/catalogue/gap.json            V2: + EV summer/winter factors, HEV/PHEV rules (sourced nodes)
data/energy/no.json  (or in data/countries/no.json)  V2: home and fast-charging price, season dates
data/archetypes/<powertrain>-<size>.json   V5: wear tables (petrol, diesel, hev, phev, bev × size)
scripts/build-catalogue.mjs        V3: RDW → data/catalogue/ (cached under ~/scratch/rdw/, polite)
src/model/energy.js                V1: trip energy: fuel, electricity, charging split, PHEV split
src/model/cost.js                  V1: compute() takes the energy result; components unchanged
src/model/car.js                   V3: makes(), models(), years(), versions(), carFromVersion()
src/model/plate.js                 V4: BEV/PHEV/HEV support, pc key v2 (v1 links still work)
src/ui/selector.js                 V6: the cascading selector (built on combo.js)
proxy/trim.js                      V4: electric fields
```
Car shape (extends the reference car's, so `defaultNodes()`, `compute()` and the route take it):
```
{ id, label, year, country, powertrain: 'ice'|'hev'|'phev'|'bev', fuel: 'petrol'|'diesel'|null,
  consumption,              // L/100 km node (ice, hev, phev with an empty battery)
  electric: {               // bev, phev (V1, D-115: battery energy instead of a range per season)
    kwh100: { summer: node, winter: node },   // from the mains, after the real-world factor
    batteryKwh: node          // mains energy of one usable charge; range = batteryKwh ÷ kwh100 × 100
  },
  lengthM, tyres, wear, ownership, sizeClass, pc | v }
```

## Model (V1; formulas go to `docs/METHODS.md`)
- **Season** (D-105, D-106): `summer` | `winter`. Default: winter when the trip date (the route's
  departure, else today) falls in the studded-tyre season already used for A-28
  (`vegvesen-studded-season`: 1 November to the first Sunday after Easter Monday); otherwise
  summer. The switch shows for BEV and PHEV only. Petrol/diesel keep one figure until tyre types
  (B-03) bring the season to every car.
- **BEV, energy for a trip:** `kWh = km × kwh100[season] / 100`. Charging split (D-107): the car
  leaves with a home-charged battery worth `rangeKm[season] × (departure level − reserve)` km
  (V2: 100 % and 15 %, A-40); those km cost the home price, every km after them the
  fast-charging price. Round trip: the way back continues the same battery, unless "I can charge
  at the destination" is ticked (then the way back starts again at home price). Without a range
  (a user-typed consumption on a car with no range data) the archetype's range is used, tagged.
- **PHEV:** electric km per leg = `min(km, rangeKm[season] × departure charge)`, departure charge
  from "How often do you plug in?" (D-110): daily = 100 %, sometimes = the research share
  (default), rarely = 0; the exact % is editable. Electric km cost the home price (PHEVs rarely
  fast-charge: an assumption); the rest burns fuel at the empty-battery consumption. Tolls: PHEV
  pays the petrol price (already in `tolls.js`).
- **HEV:** like petrol/diesel: its official figure already includes the hybrid system.
- **Ice and HEV gap:** official + 15 % (D-116, amends D-101), for picked cars too (D-113), and for a PHEV's empty-battery figure.
- **Battery ageing:** ownership side only (D-108): part of depreciation, which the user enters
  (D-077). Documented in METHODS and ASSUMPTIONS; nothing added to the trip cost.
- **Result:** the fuel slot becomes the energy slot (same colour). Receipt rows: "Fuel",
  "Electricity, home", "Electricity, fast charging" (rows at zero fade). The thesis line names the
  pump, the charger, or both.
- **New inputs** (keys are part of the URL contract, D-081; old links keep working):
  `kwh100`, `elHome`, `elFast`, `season` (`s`/`w`; the old `season=winter` link rule for the
  reference car stays), `plugIn` (`daily`/`sometimes`/`rarely`), `phevShare`, `destCharge`; V1
  added the advanced `batteryKwh`, `chargeStart`, `chargeReserve` (D-115).

## Phases
| Phase | Content | Depends on | Status |
|---|---|---|---|
| V0 | Research, this plan, decisions D-103–D-114, router, backlog | – | done 2026-12-14 |
| V1 | Powertrain model: `energy.js`, `compute()`, PARAMS per powertrain, season, URL keys, tests (no UI change) | V0 | done 2026-12-14 |
| V2 | Energy data, Norway: home and fast-charging prices, EV summer/winter factors, charging losses, PHEV UF and research share, HEV check; sources + assumptions | V1 | done 2026-12-14 |
| V3 | Catalogue from RDW: build script, `data/catalogue/`, `car.js`, coverage report, fixture tests (V3a download/join, V3b names/versions, both in one session) | V0 (parallel to V1/V2 possible) | done 2026-12-14 |
| V4 | Plate lookup for BEV/PHEV/HEV: proxy fields + deploy (Daniel), `plate.js`, pc v2, real lookups | V1, V2; Daniel's deploy | done 2026-12-15 |
| V5 | Archetype wear and tyre tables: petrol, diesel, HEV, PHEV, BEV × size classes (from V3 mass quantiles); replaces the placeholder for looked-up and picked cars | V3 | done 2026-12-16 |
| V6 | UI: cascading selector (public, D-076 condition met), powertrain-aware Car group and "Use my own numbers", season switch, plug-in choice, destination charging, receipt and thesis line, share card | V1–V5 | done 2026-12-16 |
| V7 | Route integration: powertrain → tolls and ferries, season from departure date, charging split per leg, long-trip checks | V6 | done 2026-12-16 |
| V8 | Full design pass over the whole page (frontend-design), keeping D-024 | V7 | next |
| V9 | Release: METHODS, ASSUMPTIONS, README, SOURCES, DESIGN, og image, full QA matrix, performance, archive this plan | V8 | |

### V1 Powertrain model
- **Read first:** `docs/METHODS.md`, `src/model/cost.js`, `src/model/defaults.js`, `src/model/plate.js`
  (car shape), `src/ui/urlstate.js`, `tests/model.test.js` (style), this file's "Model".
- **Build:** `src/model/energy.js` (pure); `compute()` uses it and still returns the same shape for
  petrol/diesel (every existing test unchanged); `PARAMS` gain the new inputs with a `powertrains`
  field so the UI shows only the relevant ones; `defaultNodes()` per powertrain; season default
  from a date (pure function, tested over the 2016–2027 seasons); URL keys parsed/written.
- **Data stubs:** where V2 values do not exist yet, nodes are `placeholder` with a clear text; no
  UI shows them before V6.
- **Done when:** tests cover BEV (short trip all home, long trip split, round trip with and without
  destination charging, summer vs winter), PHEV (daily/sometimes/rarely, trip shorter and longer
  than the range), HEV = ICE path, reference car unchanged to the øre; METHODS has the formulas.
- **Result (2026-12-14, done):** `src/model/energy.js` (`seasonOf`, `departureCharge`,
  `electricKm`, `tripEnergy`); `compute()` takes `powertrain` (default 'ice') and returns the same
  shape plus `energy` (litres, kWh home/fast, costs); the `fuel` slot is the energy slot. PARAMS
  carry `powertrains`; new inputs in group `energy` (not rendered): `season`, `kwh100`,
  `batteryKwh`, `elHome`, `elFast`, `chargeStart`, `chargeReserve`, `destCharge`, `plugIn`,
  `phevShare`; `paramsFor()`, `powertrainOf()`; `defaultNodes(car, country, { season | date })`
  gives every key (unused ones a null `missing` node). Links: type `choice` with short codes;
  `season=winter` old links unchanged. Checked: reference car 500 km = 1,189.19 NOK marginal,
  1,666.68 with ownership, same as before (golden test); the season rule reproduces A-28's
  46.2 %. Design choices in D-115 (confirmed): battery energy instead of a range per season (A-36),
  destination charging for PHEVs too, priced-where-charged rules (A-37).
  **Left for V2:** the stubs in `data/countries/no.json` → `energy` (home and fast price,
  departure level, reserve, PHEV "sometimes" share) are `missing` (counted as 0). **For V6:** when
  the user flips the season, rebuild nodes with `defaultNodes(car, country, { season })` so
  `kwh100` follows (as `setPlate` does); show only `paramsFor(powertrain)`; pass
  `powertrain: car.powertrain` into `compute()`.

### V2 Energy data (Norway)
- **Read first:** `data/CLAUDE.md`, `data/sources.json` (structure only), `data/countries/no.json`
  (its `energy` block holds V1's `missing` stubs), `data/catalogue/gap.json`, `docs/ASSUMPTIONS.md`
  A-28, A-34, A-36, A-37, `docs/METHODS.md` "Energy by powertrain", this file's research table and
  V1 "Result".
- **Collect** (each a sourced node, kind per D-079, low/high where estimated):
  1. Home electricity price incl. grid, taxes, VAT: SSB 09387 latest quarter; decide how Norgespris
     shows (ask Daniel if it changes the default by more than ~10 %).
  2. Fast-charging price: the largest operators' published prices (dated), median + spread.
  3. EV summer and winter real-world factors over WLTP (NAF/Motor El Prix, Green NCAP; cite figures,
     never copy tables). Split NEDC-era EVs if the data says so.
  4. Confirm that WLTP Wh/km is measured at the mains (GTR 15 / 2017/1151): settles charging losses.
  5. PHEV: the UF formula (edition and date), the research electric share (ICCT/Fraunhofer, OBFCM).
  6. HEV: is +10 % (D-101) sane against OBFCM by powertrain? Report; Daniel decides.
  7. Departure level and reserve for the charging split (sourced or labelled assumption).
  8. Winter battery capacity (A-36): does range fall more than consumption explains? If so, a
     sourced winter factor on `batteryKwh`.
  Fill the V1 stubs in `data/countries/no.json` → `energy` (or move them to `data/energy/no.json`
  and point `PARAMS` there); a test then checks a BEV/PHEV trip with the real defaults.
- **Done when:** every node has a source, `node scripts/sources.mjs` ran, new A-numbers written, tests
  green; a short table of the chosen values in this file's V2 result.
- **Result (2026-12-14, done):** every V1 stub sourced; Daniel chose the four values that were his
  (D-116, D-117); Claude's calls in D-118 (confirmed by Daniel). Helpers for V3/V4 in `src/model/gap.js`
  (`electricKwh100`, `batteryKwh`, `emptyBatteryL100`, `utilityFactor`, `dnFor`), tested.

  | Value | Default (bounds) | Kind | Source, A-number |
  |---|---|---|---|
  | Home electricity | 1.23 NOK/kWh (1.09–2.02) | official | SSB 09387 Q3 2026, after support (Norgespris + strømstøtte); A-38 |
  | Fast charging | 6.24 NOK/kWh (4.20–7.29) | estimate | median: Tesla ≈4.80, Ionity 5.27, Eviny 5.49, Mer 6.99, Recharge 7.19, Circle K 7.29; A-39 |
  | BEV leaves / fast-charges from | 100 % (80–100) / 15 % (10–20) | assumption | NAF long-trip advice, Tesla manual, ABRP; A-40 |
  | PHEV "sometimes" | 55 % (28–55) | estimate | TØI 1492/2016; ICCT 2022 45–49 %, OBFCM 42 % / 27.6 %; A-41 |
  | EV summer / winter | × 1.05 (0.90–1.25) / × 1.35 (1.20–1.60) | estimate | NAF/Motor El Prix, ADAC, ICCT; A-42 |
  | NEDC EV figure | × 1.15 more (1.10–1.20) | estimate | ADAC e-Golf, Leaf; A-42 |
  | Charging losses | none added | official | WLTP and NEDC figures are from the mains (R154, R101) |
  | Winter battery capacity | no factor | estimate | range-based winter factor covers it (A-36 result) |
  | PHEV empty battery | weighted ÷ (1 − UF), NEDC × (De + 25) ÷ 25, then + 15 % | official formula | R154 App. 5, dₙ 800/2,200/4,260; R101; A-43 |
  | Fuel cars (petrol, diesel, HEV) | official + 15 % (5–24 %) | assumption | Daniel, D-116 (was +10 %, D-101): OBFCM +18–24 %, owner data +11–12 %; A-34 |

  Checked: a 144 Wh/km car reads 15.1 kWh/100 km in summer, 19.4 in winter; UF(50 km, dₙ 800) =
  75.5 %; 1.6 L weighted over 50 km → 6.5 L empty (7.5 with the gap); a 500 km summer BEV trip
  on a 60 kWh / 18 kWh/100 km car = 51 kWh at home + 39 kWh fast = 306.09 NOK; reference car
  unchanged to the øre. SOURCES.md now lists the electric-driving defaults and factors.
  **Left open:** the 4,260 km UF step may be frozen (Commission proposal IP/26/2604, not adopted:
  recheck in V4); Kople's price; Tesla's price read through search only; the home price follows
  SSB's next quarter (15 Feb 2027). **For V3/V4:** per version keep the emission stage (RDW
  `uitlaatemissieniveau`, Vegvesen's Euro class) for `dnFor`, the weighted PHEV L/100 km, the
  electric range and Wh/km with their basis; build the car with `electricKwh100`, `batteryKwh`
  and `emptyBatteryL100` + `realWorldGap`.

### V3 Catalogue from RDW
- **Read first:** `src/model/car.js`, `src/model/gap.js` (V2 helpers), `tests/fixtures/catalogue-index.json`,
  CAR_PLAN "Architecture" and "Contracts left for W3/W5", `scripts/lib/polite-fetch.mjs`, this file's
  research table and V2 "Result" ("For V3/V4").
- **Download:** both datasets for `Personenauto`, only the needed columns, paged (`$order=kenteken`)
  or the bulk CSV, one request at a time with back-off, cached under `~/scratch/rdw/<date>/` (never
  in the repo). Run long jobs with `setsid nohup` under the server's CPU cap (`~/CLAUDE.md`).
- **Join** on `kenteken` (fuel rows 1 and 2 for hybrids), classify powertrain from the hybrid class
  and fuels, keep only aggregates: **no plate ever leaves the cache**.
- **Group:** make → model family (cleaned `handelsbenaming`, alias table
  `data/catalogue/aliases.json` for the big makes) → first-admission year → version (powertrain,
  fuel, kW, cc; for EVs kW + range). Per version: official consumption with its basis (NEDC/WLTP),
  Wh/km, electric range, PHEV weighted L/100 km, emission stage (for the UF edition, `dnFor`),
  median kerb mass and length, registrations count. A minimum count per
  version (proposed 3) keeps one-offs out.
- **Version labels:** "1.5 petrol 110 kW (150 hp)", "electric 150 kW, 420 km", "plug-in hybrid
  1.4 petrol 160 kW". No marketing names (RDW has none).
- **Output and size:** `index.json` small (target < 150 kB gzip), one file per make, lazy.
  Coverage report `docs/data-reports/catalogue.md` (share of versions with a consumption figure, per
  powertrain and year band; top makes checked by hand against Vegvesen or the maker).
- **Done when:** the build is reproducible from the cache, fixture tests cover parse/join/group/
  labels, `car.js` API tested, sources registry entry `rdw-open-data` added.
- **Result (2026-12-14, done; V3a + V3b in one session):**
  - **Build:** `scripts/build-catalogue.mjs download|join|build`, helpers `scripts/lib/rdw.mjs`
    (CSV, keyset paging, merge join, powertrain, plate-free record), `scripts/lib/catalogue.mjs`
    (names, version key, medians, range clusters), `scripts/lib/catalogue-build.mjs` (output,
    report). Download 561 requests, ~25 min, no retries; join ~10 min; build ~3 min (under the
    CPU cap). Cache `~/scratch/rdw/2026-12-14/` (300 MB) holds the only plates;
    `records.ndjson.gz` and everything after it are plate-free. Checked: none of the 10.86 M
    cached plates appears in the output; two builds give identical bytes.
  - **Output:** 10.08 M cars (of 10.86 M) in 54,377 versions of 1,247 models from 94 makes.
    `index.json` 18 kB gzip (columns + `powertrains`); `makes/<make>.json` lazy, largest
    74 kB gzip (Mercedes-Benz); 7.9 MB in all. Name rules in `data/catalogue/aliases.json`.
  - **Coverage** (`docs/data-reports/catalogue.md`), cars in versions with the needed figures:
    petrol/diesel 99.0 % (90 % in 1995–2004), HEV 100 %, PHEV 99.6 %, BEV 99.7 %.
  - **Hand checks:** Passat 2006 1.9 diesel 77 kW estate 5.8 L NEDC (the reference car's
    record reads 5.9); Model 3 RWD 2023 491 km / 144 Wh/km and the late-2023 facelift 513 km /
    132 Wh/km (both as EV Database lists them; they were one version until the range split went
    to 10 km); Outlander PHEV 2015 52 km (52.3 on Wikipedia; its 1.8 L and 134 Wh/km not found
    online); Leaf 2014 199 km / 150 Wh/km NEDC not confirmed online; Prius 2010 4.0 L not checked.
  - **Found on the way:** RDW's plug-in Wh/km is the weighted figure: the battery-only one is
    backed out (`gap.js` `depletingKwh100`, A-44). Many plug-ins keep their range in the BEV
    range fields (fallback). RDW's emission codes ("EURO 6 EA") are not mapped: EUR-Lex refused
    automated reads, so a PHEV's UF edition goes by first-registration month (A-45). 23 k old
    BEVs have no kW in the register (label without kW). Campers registered as cars are left out.
  - **API** (`src/model/car.js`): `makes()`, `models()`, `versions()`, `versionLabel(v, words)`
    (English default; V6 passes en/nb/es words), `carFromVersion(v, meta, ref, gap)` (D-113,
    D-116, D-118 via `gap.js`; wear = tagged placeholder until V5; `consumptionPending`,
    `electricPending`, never invented). D-119 (version rules) proposed; A-44, A-45 new.
  - **Left open:** map RDW's Euro 6 codes when EUR-Lex can be read (Annex I App. 6 of 2017/1151);
    the long tail of model names (old type codes such as Porsche "986"); rebuild cadence (a
    rerun from a fresh date is ~40 min).

### V4 Plate lookup for electric and hybrid cars
- **Read first:** `proxy/README.md`, `proxy/trim.js`, `src/model/plate.js`, `src/model/gap.js`,
  `tests/plate*.test.js`, CAR_PLAN "Plate lookup", `docs/ASSUMPTIONS.md` A-34/A-35/A-42/A-43/A-44,
  this file's V2 "Result" and V3 "Result" ("Found on the way"); `carFromVersion` in
  `src/model/car.js` as the pattern for building BEV/PHEV cars.
- **Build:** trim passes `elEnergiforbruk`, `rekkeviddeKm`, weighted figures, `utelukkendeElektriskDrift`
  (plain and WLTP blocks); `supportOf` returns the powertrain instead of rejecting EV/PHEV;
  `carFromPlate` builds BEV/PHEV/HEV cars with V2 factors (as `carFromVersion` does; a PHEV's
  register Wh/km is weighted: check Vegvesen's `elEnergiforbruk` for a plug-in against a published
  battery-only figure, then use `depletingKwh100` if weighted, A-44); `pc` version 2 carries the
  electric fields (version 1 still decodes).
- **Daniel:** give three plates to
  check: one BEV, one PHEV, one HEV (plates are never written to the repo or logs). Claude deploys
  the proxy with the token in `~/.config/tripcost/cloudflare.token` (CAR_PLAN "Remaining build" 6).
- **Done when:** recorded, anonymised fixtures for the three, `hybridKategori` codes confirmed (A-35
  closed), live lookups checked in the browser.
- **Result (2026-12-15, done):**
  - **Proxy:** `trim.js` passes Wh/km, range and weighted L/100 km from the plain fields, the WLTP
    block and its NEDC fields, plus `utelukkendeElektriskDrift`; deployed 2026-12-15 (Claude, token
    file). Spec checked: `ForbrukOgUtslipp`, `WLTP`, `MotorOgDrivverk` in `/v3/api-docs`.
  - **Model** (`plate.js`, D-120 confirmed): `supportOf` returns the powertrain (`ice`/`hev`/`phev`/
    `bev`) or `hybrid`/`fuel`; `canPrice` gates electric and plug-in to the preview (D-121,
    Daniel's choice); readers with basis (`officialWhPerKm`, `electricRange`, `weightedL100`, A-46);
    `carFromPlate` builds every powertrain the way `carFromVersion` does; `pc` version 2 (v1 still
    opens); the label drops a make repeated in the model ("Toyota C-HR").
  - **Live lookups (Daniel's plates; four real fixtures, no plate):** Mercedes-Benz B 250 e 2016
    (BEV, method `ANNEN`, 166 Wh/km, 200 km NEDC → 20.0/25.8 kWh/100 km, 33.2 kWh); Toyota C-HR
    2026 (BEV, WLTP 157 Wh/km, 501 km → 16.5/21.2, 78.7 kWh); Toyota RAV4 plug-in 2023 (`LADBAR`,
    weighted 1 L/100 km and 166 Wh/km, 75 km → 7.8 L empty with the gap, 20.5/26.3 kWh/100 km,
    14.6 kWh); Toyota Yaris hybrid 2022 (`IKKE_LADBAR`, 4.0 → 4.6 L). Electric cars read `INGEN`.
    `hybridElektriskKjoretoy` is null on all four (the fuel codes decide).
  - **A-44 for Vegvesen:** weighted, as RDW: 166 Wh/km × 75 km = 12.5 kWh would not fill the
    RAV4's 18.1 kWh battery; backed out it is 14.6 kWh a charge. No maker page gives the
    battery-only figure (Toyota UK lists capacity, range, weighted only). Vegvesen has no
    charge-sustaining figure for the RAV4 and rounds its weighted L/100 km to a whole litre (A-43).
  - **Browser check** (localhost against the deployed proxy): public page prices the HEV ("petrol
    hybrid") and keeps the message for BEV/PHEV, and ignores a BEV `pc` link; `?picker=1` prices
    all three, `pc` links reload with no lookup and never hold the plate; hand check of the C-HR
    (500 km winter: 66.9 kWh home 82 kr + 39.1 kWh fast 244 kr = 326 kr) and the RAV4 (950 kr);
    en/nb/es, light/dark, 375/1280 px, no console errors. Fuel inputs are hidden for a BEV; the
    thesis line ("at the pump") and the "Fuel" row label are V6. `priceOptsFor` already maps
    `bev`/`phev` to the `ev`/`phev` toll and ferry classes (V7 checks it on real routes).
  - **Left open:** a 2018–2020 car with method `ANNEN` (WLTP or NEDC? A-46); the UF freeze
    (IP/26/2604) still a proposal on 2026-12-15, recheck in V9. D-120 confirmed by Daniel the same day.

### V5 Archetype wear and tyres
- **Read first:** CAR_PLAN "Component-table item", "Wear from a table", "Result of W4";
  `data/cars/passat_b6_bkc.json` → `wear.items` (as the pattern); `src/model/wear.js`; the wear
  placeholder in `carFromVersion` (`src/model/car.js`) and `carFromPlate` (`src/model/plate.js`):
  both set `powertrain`, and a plate reply carries `kerbMassKg` and `lengthMm` for the size class
  (add them to `pc` v2 only if the class needs them: bump the version, D-120).
- **Classes:** size classes from V3 kerb-mass quantiles (and length): every version row has median
  `kg`, `cm`, `body` and `n` (`data/catalogue/makes/*.json`; read with a script, not whole); RDW's
  body "MPV" holds many SUVs. SUV by mass only unless Daniel says otherwise (CAR_PLAN "Needs Daniel").
- **Tables:** petrol, diesel, HEV, PHEV, BEV per size class. Every item sourced like W4 (maker
  intervals, dated parts prices, published labour times, 1,300 NOK/h D-090). BEV: no oil, belts,
  clutch, exhaust; brake life from regeneration studies; coolant and cabin filter by maker
  schedules; tyre life shortened by mass/torque only with a source. Agents per table if Plan Mode
  finds them useful; each price re-checked before merging.
- **Tyres:** price per size class (dated retailer citations) + life.
- **Done when:** every table complete (D-080), looked-up and picked cars get their archetype (wear
  tag gone), tests for the mapping rule.
- **Result (2026-12-16, done; two sessions, the first closed while its research agents finished:
  their outputs were rebuilt from the agent transcripts):**
  - **Classes (D-122, A-47):** four kerb-mass bands S < 1,150, M < 1,450, L < 1,800 kg, XL, shared by
    every powertrain; SUVs by mass (Daniel); no mass (pc v1/v2) → the group's median band.
  - **Mapping (`src/model/archetype.js`):** table = band chassis items + group engine items (`sameAs`
    followed); hybrid/EV brake intervals × regen (D-124: HEV 1.5, PHEV 2.0, BEV 3.4; EV discs × 1.0,
    `regenDiscs`); band tyres (D-123), EV life 33,300 km (D-125, `tyreLifeKm`); `carFromVersion` and
    `carFromPlate` take the tables; `pc` v3 carries the kerb mass. A plate matching the reference
    model keeps its own table and tyres.
  - **Tables (`data/archetypes/`):** chassis on Polo VI / Golf VII / Tiguan II / XC60 II; engines on a
    common car per group and band (named in the files); parts, hours and tyre prices `typical`,
    bounds ≥ ±25 % (A-48); generic intervals and chassis hours one figure for all bands (D-127,
    confirmed 2026-12-16); clutch + flywheel for every fuel car (D-126). Tyres re-priced on one method
    (prisradar lowest shop price, 2026-12-16): S 3,808, M 4,418, L 6,693, XL 7,377 NOK a set.
  - **Re-check (spot-check, Daniel's choice):** 22 random prices of 106 all unchanged on 2026-12-16;
    outliers fixed: Golf 1.5 TSI clutch + release bearing (14,597), XC60 II rear dampers on a Volvo
    part (Bilstein B4 pair 2,397, was a VW ID.4 proxy).
  - **Wear + tyres per km** (1,300 NOK/h): petrol 0.55–0.81, diesel 0.71–0.95, HEV 0.47–0.68,
    PHEV 0.43–0.60, BEV 0.33–0.57 NOK/km; reference car 0.72.
  - **Browser check** (localhost, headless Chromium): looked-up Yaris hybrid → hev-S 0.37 NOK/km wear,
    RAV4 plug-in → phev-XL 0.41, B 250 e → bev-L 0.26, wear and tyre rows tagged "typical", en/nb/es,
    no console errors. A picked catalogue model still shows "not in yet": the UI has no version step,
    so it never calls `carFromVersion`; V6 wires it (pass the loaded archetype tables, as plates do).
  - **Left open:** petrol S/L flywheel (no manual DMF confirmed for the Polo
    1.0 TSI 95 hk or the Tiguan 1.4 TSI: kit only, so petrol-M, which has one, costs more than
    petrol-L); XC60 D4 fuel filter at 30,000 km rests on one weak page (Haynes lists none); Thansen
    disc prices read as per disc (its data says "package quantity 2"; the reference car reads them
    the same way).

### V6 Selector and electric UI
- **Read first:** `DESIGN.md`, `src/ui/CLAUDE.md`, `src/ui/app.js` (Car group: `renderCar`,
  `paintCar`, `plateField`), `src/ui/combo.js`, `src/i18n/en.json` (keys only), `src/model/car.js`
  (V3 API: `makes`, `models`, `versions`, `versionLabel` with translated words, `carFromVersion`).
- **Selector (D-109):** below the plate field, "No Norwegian plate? Choose make and model":
  Make (autocomplete) → Model → Year → Version; each step enables the next; keyboard and screen
  reader complete; a clear × back to the reference car. URL keys `car`, `yr` + `v` (version).
  The chosen version is built with `carFromVersion(v, meta, ref, gap, arch)`, `arch` = the archetype
  tables `app.js` already loads for plates (V5), so a picked car gets its typical wear and tyres.
- **Electric controls:** season switch (BEV/PHEV), "How often do you plug in?" (PHEV),
  "I can charge at the destination" (BEV), the energy inputs in "Use my own numbers".
- **Result:** receipt rows, thesis line, share card texts. All en/nb/es.
- **Done when:** browser matrix passes; picker live without `?picker=1` (the key stays harmless).
- **Result (2026-12-16, done):**
  - **Decisions:** D-119 confirmed (10 km range split, text fixed); D-128 selector public (fold-out
    under the plate, no-figure versions last and marked, `car`/`yr`/`v`, electric and plug-in plates
    for everyone, ends D-121) and D-129 electricity prices under the car, both confirmed by Daniel;
    D-130 (where the other electric controls sit, the receipt's energy rows) proposed.
  - **Model:** `car.js` `modelKey`, `yearsIn` (249 models skip years), `hasFigures` (agrees with
    `carFromVersion`'s pending flags on all 54,377 versions), `pickerVersions`; `defaults.js`
    `seasonNodes` (a chosen season moves kWh/100 km, the season default stays the date's, so links
    write `season` only when it differs); `urlstate.js` `pickFromQuery`/`writePick`; `canPrice` for
    every powertrain. Tests for each.
  - **UI:** `src/ui/selector.js` (Make combobox, a "make model" query offers models; Model, Year,
    Version selects; a year with one version picks it); the Car group is never re-attached, and a
    select refills only the steps after it, so focus and type-ahead survive (found in the keyboard
    check: typing "2016" landed on 2026 before). Car group: season and plug-in choices, the prices
    (fuel / home / fast), destination charging with a return trip. Box: "Electricity" group, charge
    levels in %. Receipt energy row per powertrain with L/kWh sub-rows; thesis, share text and card
    per powertrain ("to charge", "for fuel and charging"); en/nb/es.
  - **Hand checks** (Norwegian defaults, 2026-12-16, winter): Tesla Model 3 2023 491 km, 500 km one
    way: 97 kWh, battery 70.7 kWh × 85 % = 60.1 kWh home (kr 74) + 36.9 kWh fast (kr 230) = kr 304;
    return in summer with destination charging: 2 × 60.1 home + 30.8 fast; charge when leaving 80 %
    → 46.0 kWh home. RAV4 plug-in (catalogue and plate link) kr 950, "daily" kr 908; C-HR plate link
    kr 326 (as in V4); Golf 2019 1.5 petrol kr 963 fuel.
  - **Browser check** (localhost, headless Chromium): en/nb/es × light/dark × 375/1280 for the
    reference car, a BEV and a PHEV: no console errors, no horizontal overflow, no raw keys;
    keyboard-only selector run; old `?picker=1&car=…&yr=…` link opens with the version to choose;
    `v` link reloads; unknown model → note; × back to the reference car; share card (nb, BEV).
  - **Left open:** (1) RDW's body "stationwagen" covers most five-door hatchbacks (Golf 2019:
    12,827 cars "estate", 12 "hatchback"), so version labels say "estate" for many hatchbacks; a
    label rule or a body merge is for V8/V9 (labels only: archetypes go by mass). (2) A version with
    no official figure prices its energy at 0 until the user types a figure (tagged "estimate
    pending", D-115); V8 could make that state louder. (3) The season default comes from today; V7
    takes it from the route's departure.

### V7 Route integration
- **Read first:** `src/route/CLAUDE.md`, `src/ui/route.js` (`priceOptsFor`, getCar), `src/model/route/index.js`.
- Powertrain → `fuel` for tolls (`ev`, `phev`) and ferries (zero-emission prices); season from the
  departure date; the charging split per leg (out and back); check a real long trip (Trondheim–Oslo,
  Oslo–Bergen, a trip abroad) by hand against the receipt.
- **Result (2026-12-16, done):**
  - **Decisions** (both confirmed by Daniel in the session): D-131 one season per trip from the way
    out's departure (A-51), each leg of a route's round trip on its own battery with destination
    charging; D-132 an electric car with a tag pays at most 0.8 × 0.7 of the NVDB price where NVDB
    has no EV price (Takstretningslinjer Feb 2025 §11 "Det gis 30-100 prosent rabatt … etter
    fratrekk av brikkerabatt"; every discount needs a tag), A-17 amended.
  - **Model:** `energy.js` `legsOf` (a route's [out, back] km when they add up to the trip, else
    halves; a typed distance drops them); `tolls.js` `NVDB_ZERO_EMISSION_MAX_SHARE`. Tolls and
    ferries already had `ev`/`phev` from `priceOptsFor` (V4); now tested on Trondheim–Oslo: BEV <
    petrol < diesel, PHEV (petrol or diesel) = petrol ("Bensin/ladbar hybrid"), HEV = its fuel.
  - **UI:** `route.js` `fill()` carries the way out's `departure`; `app.js` `dateChanged` moves an
    unchosen season (and kWh/100 km unless typed) with it, `state.seasonChosen` (the switch or a
    link's `season` key) keeps a chosen one, a route link's `dep` is read before `season`;
    `modelValues` and `cardModel` pass `legKm`, so the selected card still equals the big total.
  - **Hand checks** (live routes, Norwegian defaults): Model 3 2023 491 km, Trondheim–Oslo return
    with destination charging, 15 Jan: 19.4 kWh/100 km × 985.9 km = 191.3 kWh; 2 × 70.7 × 0.85 =
    120.2 kWh home (kr 148) + 71.1 kWh fast (kr 444) = kr 591; 15 Jun: 15.1, 28.7 kWh fast, kr 327.
    Winter chosen on a June date stays through January and July dates (`season=w` written while it
    differs); a `season=s` link with a January `dep` opens on Summer. RAV4 plug-in 2023, Oslo–Bergen
    return, 5 Feb, tag: 14.6 × 55 % = 8.0 kWh (30.5 km) + 890.6 km × 7.8 L = 69.5 L, kr 1,793;
    tolls at the petrol tag price (Bygdøylokket 40 × 0.8 = 32, Sandviken rush 66 × 0.8 = 52.8).
    C-HR plate link, Trondheim–Hamburg 1,422 km, 18 Dec, tag: 66.9 kWh home + 234.6 kWh fast
    (kr 1,464), tolls kr 198 + "Tolls outside Norway" and Rødby–Puttgarden "price unknown".
    `route-receipt.mjs trondheim-oslo --fuel=ev --tag`: kr 241.04 → 197.12 with D-132 (E6 Søberg
    36.00 → 25.20).
  - **Browser check** (localhost, Chromium under Xvfb with the WebGL map, live FOSSGIS routing):
    BEV route link en/nb/es × light/dark × 375/1280, PHEV and plate link spot checks: map drawn,
    no console errors, no horizontal overflow, no raw keys.
  - **Left open:** (1) A-51: a way back across 1 November or the end of Easter week keeps the way
    out's season. (2) EV tolls at NVDB-only stations stay an upper bound (a project may give more
    than 30 %); without a tag an EV pays the full NVDB price, as the guideline says. (3) Fast
    charging abroad is priced at Norwegian prices (D-104) and foreign ferries stay "price unknown".
    (4) A chosen season equal to the date's default is not written to the link (only a difference
    is), so a reopened link follows the date again.

### V8 Full design pass (D-111)
- Use the `frontend-design` skill. Review the whole page: layout and rhythm, the Car group with
  plate + selector, the "Use my own numbers" box, receipt, phone view, empty and error states,
  motion, focus states. Keep the pump-display direction (D-024) unless Daniel agrees to change it.
- Show Daniel before/after screenshots; he approves before the commit lands.
- **Result (2026-12-16, done):**
  - **Audit** (Chromium under Xvfb with the map; before shots of the reference car, a BEV route
    link, a PHEV with the box open, the selector in es at 320 px, a plate error, versions with no
    official figure). D-024 kept; a refinement pass, no new look.
  - **Decisions (confirmed by Daniel at the screenshot approval):** D-133 version labels name the body only where two versions would
    otherwise read the same (`versionLabels`; closes V6 "Left open" 1); D-134 a missing official
    figure is said in the result panel ("Electricity is not counted …", "The battery is left out …",
    "Fuel uses a stand-in figure …") with "Enter your figure", which opens the box at the input
    and focuses it (closes V6 "Left open" 2; D-115 unchanged).
  - **UI:** `.group-body` gets an explicit `minmax(0, 1fr)` track (fixes a 17 px sideways scroll at
    320 px in Spanish); plate row and selector share `--car-w` 34rem; prices cap at 16rem (badge
    beside its number); plate errors in the route messages' look (error / warn), `.msg` shared;
    "Look up" no longer grows; inner box groups one step down (18 px); receipt tags beside the name,
    under it only when the line is full, swatch on the first line; slider focus = ink ring with a
    page gap (was ~1.1:1); selector summary wraps with its chevron on the first line. Copy:
    `plate.err.fuel` was stale ("only petrol and diesel") → hydrogen, gas or E85 not supported yet.
    en/nb/es for every new string.
  - **Checks:** `node --test` green (new label test). Browser matrix: reference, BEV Trondheim–Oslo
    route link, PHEV with the box open, BEV with no figure × en/nb/es × light/dark × 375/1280 (48
    pages): no console errors, `scrollWidth == clientWidth`, no raw keys, map drawn; es at 320 px no
    overflow (before: 17 px). Keyboard: "Enter your figure" lands focus in `#in-kwh100` /
    `#in-consumptionL100`, the box opens, the note goes once a figure is typed (BEV 17 kWh/100 km:
    the battery note follows, as the battery is still missing); slider ring visible light and dark.
  - **Left open:** (1) the selected route's item list can be long (Trondheim–Oslo: 14 rows) and
    pushes the Car group down on desktop; collapsing it needs the list outside the radio card
    (a later route task, not a release blocker). (2) `og.png` unchanged (the look did not change).

### V9 Release
- METHODS, ASSUMPTIONS, README (incl. RDW credit), SOURCES regenerated, DESIGN updated, `og.png`
  if the look changed, full QA matrix (each powertrain × plate/selector/reference × en/nb/es ×
  light/dark × phone/desktop), performance (catalogue load), accessibility pass.
- Move this file to `docs/_archive/`, update the root `CLAUDE.md` router and BACKLOG.
- **Result (2026-12-16, done):**
  - **Decisions:** D-130 confirmed by Daniel as is (electric controls, the "Electricity" group, the
    receipt's energy rows). Daniel's choices in the session: petrol L counts a dual-mass flywheel at
    the M band's price; the result bar's share labels in ink.
  - **V5 doubts re-checked:** petrol L (and petrol XL, `sameAs` L): LuK DMF 415 0702 10 "manual
    transmission" is listed for the 1.4 TSI CZDA in the Tiguan 1 and Sharan and for the Tiguan 2 at
    125 hk, so the clutch item counts a DMF at the M band's manual-gearbox Sachs price (7,299): 4,549
    → 11,848 NOK (≈ +0.06 NOK/km); no Norwegian price for the LuK part. Petrol S: Thansen's Vaico
    flywheel carries OE 04C 105 269 E/J, the single-mass flywheel of manual 1.0 TSI cars per parts
    sellers, so no DMF is counted (Autodoc, ProxyParts and Sachs refuse automated reading; a direct
    fetch was not allowed). XC60 D4 fuel filter: still auto-abc.eu only (30,000 km, low confidence).
    Thansen discs: each page is one "Bremseskive" with no quantity field; per disc stays (the
    reference car's Bosch discs were checked single in W4). No reference-car figure moved.
  - **Docs:** README (every powertrain, car data credits for Statens vegvesen and RDW, layout rows),
    METHODS (a plate car's wear and tyres from its archetype, `pc` version 3), ASSUMPTIONS (A-35
    narrowed to the no-figure stand-in, A-34 row +15 %), DESIGN (bar labels, zero rows, motion, V9
    log), `src/ui/CLAUDE.md` (axe recipe), meta description names every powertrain; `og.png` and
    og:description unchanged (the look did not change). BACKLOG B-10 holds every "Left open".
  - **QA matrix** (localhost, Chromium under Xvfb, phones `isMobile`): reference car, picked petrol
    (Golf 2019), diesel (Golf 2016), HEV (Yaris 2021), PHEV (RAV4 2023), BEV (Model 3 2023), a BEV
    with no official figure (e-tron 2020) and plate links (C-HR BEV WLTP, B 250 e BEV NEDC, Yaris HEV,
    RAV4 PHEV) × en/nb/es × light/dark × 1280/375, plus es at 320 px: 143 pages, no console errors,
    no overflow, no raw keys, energy row and sub-rows per powertrain, D-134 note on the no-figure car;
    totals equal across languages, themes and widths. Re-run after the CSS fixes (33 pages): clean.
    Routes with the map (live FOSSGIS): BEV Trondheim–Oslo return with destination charging, 15 Jan,
    tag: 120.2 kWh home (kr 148) + 71.3 kWh fast (kr 445), total kr 1,406 (V7: 71.1 kWh, a 1.4 km
    longer route today); PHEV Oslo–Bergen return, 5 Feb: 69.3 L + 8.0 kWh = kr 1,790 (V7 kr 1,793);
    each in en/nb/es, light/dark, 1280/375/320: clean, map drawn. Old links: `picker=1` (versions to
    choose), `pc` version 1 and 2 (rewritten as 3), `season=winter` (6.5 L/100 km), unknown model
    (reference car).
  - **Performance:** first load, desktop, 53 requests, 2.9 MB raw of which MapLibre 1.65 MB (loaded
    for the map strip); phone at Fast 3G: total shown at 6.5 s from an uncompressed local server
    (Pages gzips: the archetype tables are 500 kB raw, 67 kB gzip). The catalogue index (108 kB, 17 kB
    gzip) and one make file (Tesla 43 kB, 5 kB gzip) load only when the selector opens: make list in
    0.3 s (0.9 s at Fast 3G), a version picked in 1.0 s (2.0 s).
  - **Accessibility:** axe-core 4.14 (WCAG 2.1 AA) on 5 pages light/dark, every `<details>` open:
    fixed the bar's white labels (3.0–3.4:1), zero rows by opacity (4.1:1), the panel's faint step
    (4.2:1), the "Advanced" summary (3.5:1), a slice's `aria-label` without a role (now `img` in a
    `group`); now no violations. Keyboard-only: plate → selector → "Enter your figure" (focus lands
    in `#in-kwh100`) → box; reduced motion stops the bar and mini bar.
  - **Left open (in BACKLOG B-10):** the archetype tables load for the reference car too (lazy
    loading would save ~67 kB gzip at first load); the items from V5, V7 and V8 above.

## Needs Daniel
- Nothing open (2026-12-16): D-130 confirmed and the V5 doubts settled in V9.

## Out of scope (logged, not planned)
- Prices per country for cars abroad (D-104: Norwegian prices for every car).
- Hydrogen, LPG, CNG, E85 cars: "not supported yet".
- Summer/winter for petrol/diesel: with tyre types (B-03), Daniel's wish 2026-12-14.
- Depreciation defaults from RDW list prices (`catalogusprijs`): idea for later.

## Ready-to-paste prompts
Each phase's last step hands Daniel the next one (updated if the phase changed something).

**V1**
```
Tripcost, phase V1 of docs/EV_PLAN.md (powertrain model). Read CLAUDE.md, then EV_PLAN's
"Session protocol", "Model" and "V1" sections and only V1's "Read first" list. Use Plan Mode.
Build the model for petrol/diesel/HEV/PHEV/BEV with no UI change, keep the reference car's result
unchanged, and finish with node --test green, EV_PLAN updated and the ready-to-paste V2 prompt.
```

**V2**
```
Tripcost, phase V2 of docs/EV_PLAN.md (energy data, Norway). Read CLAUDE.md, then EV_PLAN's
"Session protocol", research table and "V2" section and only V2's "Read first" list. Use Plan Mode.
Research and source every value in V2's list (cite figures, never copy tables), fill the V1
`missing` stubs in data/countries/no.json → energy, ask me where a choice is mine (Norgespris,
anything that moves a default by more than ~10 %, and D-115 if you would change it), then finish
with sources regenerated, node --test green, EV_PLAN updated and the ready-to-paste V3 prompt.
```

**V3**
```
Tripcost, phase V3 of docs/EV_PLAN.md (catalogue from RDW open data). Read CLAUDE.md, then
EV_PLAN's "Session protocol", research table and "V3" section and only V3's "Read first" list.
Use Plan Mode; split into V3a/V3b if needed. Long downloads under the server CPU cap. No plate ever
leaves the cache. Keep per version what V2's "For V3/V4" note lists, and build cars with the
src/model/gap.js helpers. Finish with the coverage report, node --test green, EV_PLAN updated and
the ready-to-paste prompt for the next part.
```

**V4**
```
Tripcost, phase V4 of docs/EV_PLAN.md (plate lookup for electric and hybrid cars). Read CLAUDE.md,
then EV_PLAN's "Session protocol" and "V4" section and only V4's "Read first" list. Use Plan Mode.
The proxy deploy uses ~/.config/tripcost/cloudflare.token (never print it). Build BEV/PHEV/HEV
cars the way carFromVersion does, and settle whether Vegvesen's plug-in Wh/km is weighted (A-44)
before using depletingKwh100. Ask me for three plates (BEV, PHEV, HEV) when you reach the live
check. Finish with node --test green, a browser check, EV_PLAN updated and the ready-to-paste V5
prompt.
```

**V5**
```
Tripcost, phase V5 of docs/EV_PLAN.md (archetype wear and tyre tables for every powertrain and
size class). Read CLAUDE.md, then EV_PLAN's "Session protocol" and "V5" section and only V5's
"Read first" list. Use Plan Mode, agents per table if useful; re-check every price before merging.
Ask me the SUV rule (EV_PLAN "Needs Daniel"). Map both picked cars (carFromVersion) and looked-up
cars (carFromPlate, kerb mass from the plate) to their archetype, keeping old pc links working.
Finish with node --test green, EV_PLAN and CAR_PLAN updated and the ready-to-paste V6 prompt.
```

**V6**
```
Tripcost, phase V6 of docs/EV_PLAN.md (cascading make/model selector and the electric UI). Read
CLAUDE.md, then EV_PLAN's "Session protocol" and "V6" section and only V6's "Read first" list.
Use Plan Mode and the frontend-design skill. Finish with the full browser check (en/nb/es,
light/dark, phone/desktop), node --test green, EV_PLAN updated and the ready-to-paste V7 prompt.
```

**V7**
```
Tripcost, phase V7 of docs/EV_PLAN.md (route integration for electric and hybrid cars). Read
CLAUDE.md, then EV_PLAN's "Session protocol" and "V7" section and only V7's "Read first" list.
Use Plan Mode. The season default comes from today since V6: take it from the route's departure
(D-106) without overriding a season the user chose. Check real long trips by hand against the
receipt (a picked BEV and PHEV from the selector, and a plate link). Finish with node --test green,
a browser check with the map, EV_PLAN updated and the ready-to-paste V8 prompt.
```

**V8**
```
Tripcost, phase V8 of docs/EV_PLAN.md (full design pass). Read CLAUDE.md, DESIGN.md,
src/ui/CLAUDE.md, then EV_PLAN's "Session protocol", "V8" section and the "Left open" notes of V6
and V7. Use Plan Mode and the frontend-design skill. Screenshots need the map: Chromium under
Xvfb as src/ui/CLAUDE.md says. Show me before/after screenshots and wait for my approval before
committing. Finish with node --test green, EV_PLAN updated and the ready-to-paste V9 prompt.
```

**V9**
```
Tripcost, phase V9 of docs/EV_PLAN.md (release). Read CLAUDE.md, then EV_PLAN's "Session
protocol", "V9" section and the "Left open" notes of V7 and V8. Use Plan Mode. Ask me first to
confirm or change the proposed D-130. Run the full QA matrix (browser checks as
src/ui/CLAUDE.md says, phones with isMobile, es at 320 px), update every doc, archive the plan,
and tell me what to push and check on the live page.
```
