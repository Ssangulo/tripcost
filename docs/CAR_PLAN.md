# Car picker and wear study: plan

Planned 2026-12-05. Decisions: D-066 to D-081 in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-07.
Each phase is its own session; agents when Plan Mode finds them useful (D-093). Update this file as phases finish.

Status (2026-12-11): W0–W2 and W4 done. W3 blocked by the EEA outage (retry check under "W3 stop
condition"). Plate field live (D-099–D-102). Proxy update (WLTP blocks, hybrid fields) deployed
2026-12-14 and checked with two real plates (a non-plug-in hybrid, a diesel). Still unconfirmed: a
WLTP-only car and the plug-in `hybridKategori` code (EV_PLAN V4).
Next: W6–W7 (W3 done as EV_PLAN V3 from RDW, 2026-12-14; W5 done as EV_PLAN V5, 2026-12-16); "Needs Daniel" lists what waits on Daniel.

**2026-12-14: W3 and W5 move to `docs/EV_PLAN.md`** (V3 catalogue from RDW open data, D-112; V5
archetype tables for every powertrain). W6 (repairs) and W7 stay here. EEA still 503 on 2026-12-14.

## Context
Until now the calculator has known one car, the reference car (a 2006 VW Passat B6 Variant 1.9 TDI,
BKC). Its wear figure is a placeholder (D-021, A-07). The goal (D-066):
- The user types their car's make, model and year (autocomplete) and gets a **sourced**
  approximation of fuel consumption, wear and maintenance per km, and tyre cost.
- The sliders move into a collapsible "Use my own numbers" box.
- The reference car is rebuilt as a per-item component table (D-013) from Daniel's own records in
  `/home/daniel/Passat/` (only the files CLAUDE.md lists).
- No made-up numbers: every value has a source, every estimate is labelled, and every dataset is in
  `data/sources.json` and the README (D-078).

## What the research found (2026-12-05)
| Need | Best open source | Licence | Gap |
|---|---|---|---|
| Make / model / year catalogue | EEA "Monitoring of CO2 emissions from passenger cars" (Reg. (EU) 2019/631): make, commercial name, fuel, mass, cc, kW, CO2, fuel use (from ~2021), per member state | CC BY 4.0 (credit EEA, DG CLIMA) | new registrations from 2010 only; used imports and older cars missing; endpoints were down during research |
| Norwegian fleet (incl. imports) | Statens vegvesen kjøretøyopplysninger bulk set | CC BY 4.0 | offline "while a new service is built" |
| Name normalisation | Wikidata | CC0 | sparse specs |
| Real-world consumption gap | European Commission OBFCM reports (2021/2022 cars): petrol about +20 %, diesel about +17–18 % over WLTP | CC BY 4.0 | NEDC-era gap needs ICCT (cite a figure only) |
| Maintenance per km | none open. OFV Kalkyle: "Kopiering/ettertrykk forbudt". ADAC: permission needed | – | build our own tables (D-071) |
| Age curve for repairs | Argonne/DOE, Burnham et al. 2021 (OSTI 1780970) | US government work (likely public domain; verify) | US prices |
| Per-km unit costs (Nordic) | DTU TERESA (DK), Statens vegvesen V712 kjøretøykostnader | unclear: ask permission | – |
| Service intervals | manufacturers' schedules (cite the value and edition, never copy text) | facts | one per model |
| Labour times | none open (Autodata, HaynesPro proprietary) | – | workshop fixed prices instead (D-073) |
| Parts prices | Norwegian retailers' pages, one dated citation each | facts, cited by hand | go stale; never scraped |
| Tyres | NAF ("3–4 seasons at ~15,000 km/yr"), dealer ranges | cite only | no open price-by-size data |
| km driven by age | SSB (CC BY 4.0) | OK | table id to confirm |

## Choices (Daniel, 2026-12-05)
- D-067: no season switch; the reference car uses 5.7/6.5 weighted by the legal studded-tyre season.
- D-068: the UI may name the user's car (share card too), never the reference car.
- D-069: first visit shows the reference car, unnamed.
- D-070: petrol and diesel first.
- D-071: archetypes plus an age curve.
- D-072: year plus an optional odometer.
- D-073: labour hours from published fixed prices.
- D-074: repairs on the ownership side.
- D-075: items due by time only are ownership costs.
- D-076: the picker stays behind a flag until W5.
- D-077: a picked car shows no ownership figure until the user enters it.

## Architecture
```
data/sources.json                 registry: every dataset/page, licence, attribution, date, use (D-078)
data/cars/<id>.json               cars with their own table (the reference car)
data/archetypes/<fuel>-<class>.json   W5: typical tables per fuel × size class
data/catalogue/index.json         W3: [id, make, model, fuels, yearFrom, yearTo, makeFile], lazy-loaded
data/catalogue/makes/<make>.json  W3: variants per year (cc, kW, mass, CO2, basis, L/100 km, registrations)
data/catalogue/gap.json           W3: real-world gap by fuel and test basis (sourced nodes)
scripts/build-catalogue.mjs       W3: EEA → data/catalogue/ (cached, polite, fixture-tested)
src/model/wear.js                 item table → wear inputs (km items) + yearly time-item cost
src/model/car.js                  W3: catalogue search, variants, consumption = official × (1 + gap)
src/ui/urlstate.js                URL ⇄ state, incl. old `season=winter` links
src/ui/combo.js                   generic ARIA combobox (from route.js makeCombo)
```

### Component-table item (`wear.items[]`)
```json
{ "id": "oil-service", "what": "Engine oil (VW 505 01) + oil filter",
  "intervalKm": {node}, "intervalMonths": {node},
  "parts": {node, NOK per job}, "labourHours": {node, h per job},
  "labourBasis": { "offer": {node, published fixed price}, "rate": {node} },
  "log": "service_log.csv rows 4, 20, 24" }
```
- An item with an `intervalKm` value is a **km item**: it counts in marginal wear.
- An item with only `intervalMonths` is a **time item**: it is a yearly ownership cost (D-075).
- A value not researched yet is `{ "value": null, "source": { "kind": "missing", … } }`.
- A table is **complete** when every km item has parts, labour hours and an interval. Until then the
  interim placeholder drives the result (D-080) and the UI tags wear "estimate pending".
- Repairs (things that broke: rear axle, mounts, EGR, …) are not items. They feed the W6 repairs
  allowance (D-074).

### Wear from a table (D-080)
```
km items:   parts/km           = Σ parts ÷ intervalKm
            labour h per 1000 km = Σ hours ÷ intervalKm × 1000
            wear/km            = parts/km + labour h per 1000 km × rate ÷ 1000   (unchanged model)
time items: per year           = Σ (parts + hours × rate) ÷ (intervalMonths ÷ 12)   → ownership
```
The summary node's kind is the weakest of its inputs (D-079); its low/high come from the items' bounds.

## Phases
| Phase | Content | Status |
|---|---|---|
| W0 | This plan, decisions D-066 to D-081, CLAUDE.md, BACKLOG B-07 | done 2026-12-05 |
| W1 | Season removal + old-link compat; new source kinds; `wear.js`; sources registry + README block; reference-car item skeleton | done 2026-12-05 |
| W2 | UI: Car group, reference line, `combo.js`, "Use my own numbers" box, en/nb/es, DESIGN.md | done 2026-12-05 (picker searches `data/catalogue/index.json`; until W3 builds it the picker says the list is not available yet) |
| W3 | Catalogue: EEA check (stop condition), build script, `data/catalogue/`, `car.js`, tests; picker behind `?picker=1` | **blocked 2026-12-05**: the stop condition hit (see below); own session |
| W4 | Reference-car wear study: 17 items + 6 not counted, VW-based intervals, Thansen/Prisradar parts prices, published labour times at 1,300 NOK/h (D-082 to D-090) | **done 2026-12-05**, see below |
| W5 | Archetype tables (fuel × size class from catalogue mass quantiles), tyre price + life per size class, mapping rule. **Picker goes public** | **done 2026-12-16 as EV_PLAN V5** (D-122–D-127); the picker goes public in EV_PLAN V6 |
| W6 | Repairs allowance by age/km (ownership), odometer default (SSB km by age) | own session, after permission replies |
| W7 | Release: METHODS, ASSUMPTIONS, README, browser checks (en/nb/es, light/dark, phone) | own session |

### W3 stop condition

**2026-12-05 attempt:** every EEA endpoint failed for about 6 minutes:
- Discodata SQL gave five HTTP 503s, each the same page "Temporary disruption to European
  Environment Agency online services".
- The datahub page timed out.
- The SDI catalogue and its webdav downloads gave 503.
- `co2cars.apps.eea.europa.eu` failed with a TLS error.

data.europa.eu lists the yearly records (2012–2024 final, 2025 provisional), but every download
link points back to `sdi.eea.europa.eu`. Nothing was written. Retry once
`curl -s -o /dev/null -w '%{http_code}' https://discodata.eea.europa.eu/` returns 200.

Verified meanwhile: the European Commission's OBFCM gap figures, read live from the page in
`data/sources.json` → `ec-obfcm` (COM(2024)122):

| first registered | petrol | diesel |
|---|---|---|
| 2021 | +19.8 % (1.2 L/100 km) | +18.2 % (1.1 L/100 km) |
| 2022 | +21.1 % (1.3 L/100 km) | +17.1 % (1.0 L/100 km) |

Still to research: an NEDC-era gap figure for pre-2021 rows, and a cited CO2 → L/100 km factor.

The stop condition:
First fetch about 10 rows where MS = 'NO', year = 2023, final status. Stop, write nothing, and
report if any of these holds:
- the endpoint still fails;
- there are no Norwegian rows;
- make, commercial name, fuel, mass, cc or CO2 is missing.

## Result of the first session (2026-12-05)
- **Done:**
  - W0, W1 and W2.
  - One consumption figure: 6.1 L/100 km (A-28).
  - Old `season=winter` links open at 6.5.
  - `wear.js` sums a component table into the existing wear inputs.
  - Time-only service goes to ownership.
  - Source registry, with a README table.
  - Reference-car table skeleton: 14 items, still partial.
  - Your car group; "Use my own numbers" box.
  - Picker behind `?picker=1`.
- **Tests:** 423 pass, offline.
- **Browser checks** (headless Chromium, playwright-core in the scratchpad):
  - Default page: kr 1,351 for 500 km. The box legend shows 1.66 / 0.15 / 0.89 kr per km.
  - Changing a value gives "1 changed"; "Reset all" clears the URL.
  - `season=winter&distanceKm=320` opens at 6.5 with the box open; the URL is rewritten without
    `season`.
  - Picker, served the fixture index: keyboard and mouse pick, year select, `car`/`yr` in the URL,
    ownership hidden until insurance and depreciation are entered, × back to the reference car.
  - Shared link and language switch keep the pick; an unknown car id shows a note.
  - Without a catalogue: "The car list is not available yet".
  - Checked in en/nb/es, light/dark, 1280 px and 375 px. No console errors.
- **Not done:** W3 (EEA down, see above). The live page is unchanged for anyone not using `?picker=1`,
  apart from the new layout and the 6.1 figure.

## Contracts left for W3/W5
- `src/model/car.js` searches the index format above (`searchIndex`, `findEntry`, `yearsOf`), tested on
  `tests/fixtures/catalogue-index.json`. W3 adds the per-make variant files and
  `consumptionFor(variant, gap)`.
- A picked car (`state.car` in `src/ui/app.js`, URL `car` + `yr`) changes only the labels today.
  W5 turns it into figures: build a car object with the reference car's shape (consumption, tyres,
  wear, `lengthM: null` → ferry class AP1), swap `nodes` with `defaultNodes(pickedCar, country)`,
  call `ctl[k].setNode` like the old season switch did, and pass `getCar` to `createRoute` so
  fuel and length follow the pick.
- The route's From/To fields keep their own combobox (`route.js makeCombo`); `src/ui/combo.js` is
  the generic copy. Merging them is optional, only if `tests/route-ui.test.js` stays green.

## Result of W4 (2026-12-05)
- **Item list** (D-086):
  - km items (14): oil service; fuel, air and cabin filters; timing-belt kit + water pump;
    serpentine belt + tensioner; glow plugs; front pads; front discs; rear pads; rear discs;
    clutch + dual-mass flywheel; front shocks; rear shocks.
  - Time items (3): brake fluid, battery, wiper blades.
  - Not counted (6):
    - coolant (no change interval, only a check);
    - gearbox oil (0A4: level check only);
    - calipers and guide pins (repairs, W6);
    - bulbs;
    - A/C service (the A/C is dead).
- **Agents:** four ran in parallel, one per group (engine service, brakes, driveline/chassis,
  electrical/body). Each wrote a JSON draft with notes; drafts are not kept in the repo.
  - Every price, plus the Gates and LuK figures, was checked again on the live page or PDF before
    merging.
  - Five bounds were dropped because the cited part did not fit this car, was a smaller job, or
    was a temporary price:
    - shocks' low bound, front and rear;
    - serpentine belt's low bound;
    - budget oil;
    - brake fluid's campaign price.
- **Labour:**
  - No Norwegian chain publishes a rate or open fixed prices (Mekonomen, Snap Drive, Vianor and
    Autoexperten checked), so D-073's method could not run.
  - Daniel set 1,300 NOK/h as a general estimate (D-090, A-30). Hours come from published
    workshop times instead.
- **Result:** wear 0.57 NOK/km at 1,300 NOK/h (0.25 parts + 0.24 h per 1,000 km), against the
  0.89 placeholder; DIY 0.25.
  - Time items add about 2,390 NOK/yr to ownership.
  - Default 500 km trip: 1,189 NOK (was 1,351).
- **Open:**
  - No VW original price could be cited, so no part has a high bound (A-31).
  - Shock prices exclude top mounts.
  - Cabin filter and oil are counted per km although the time limit comes first at 13,500 km/yr
    (A-32).
  - Wiper life uses the 9-month middle of 6–12 months.

## Needs Daniel
- Optional: fill `cost_nok` in the Passat project's `service_log.csv` from receipts; your own figures
  would replace the published ones (kind owner, A-31).
- Email DTU (TERESA) and Statens vegvesen (V712) asking permission to reuse their per-km vehicle
  cost tables (W6).
- Decide in W6: convert Argonne's USD figures, or wait for TERESA/V712.
- Decided in W5 (EV_PLAN V5): SUVs by mass only (D-122, Daniel 2026-12-15).
- Still open from W5:
  - Should EU-wide registrations be added to cover used imports?

## Decisions on Claude's proposals
D-079 (source kinds), D-080 (table feeds the wear inputs), D-081 (URL keys, box opening): confirmed by Daniel 2026-12-05.

## Plate lookup (Norway), D-091 (2026-12-05) and D-099 (2026-12-11)
**Goal:** the user types a Norwegian plate and gets every figure for their exact car (engine
included). Make and model search (W3, EU list) stays below it for everyone else.

**UI.** The Car group starts with one field: a small Norwegian flag, then the plate ("AB 12345").
A hit shows "VW Passat 1.9 TDI, 2006, diesel" and fills the figures. Under it is a link, "or search
make and model", which opens the existing picker. Errors: not found; lookup unavailable (then fall
back to the search).

**Data (Statens vegvesen technical-data API, lookup by plate).**
- Fields listed by Vegvesen: dimensions, weights, engine and power, brakes, axles, approved tyre
  and rim sizes, first registration. No owner data and no odometer.
- Use: make and model, first registration year, fuel, engine (cc, kW), kerb mass (size class),
  length (ferry class AP1/AP2), tyre size.
- **Unverified:** whether it returns official consumption or CO₂. If yes, fuel = official ×
  (1 + real-world gap). If no, fuel comes from the EU list's matching engine, or else the
  size-class figure.

**Architecture.** GitHub Pages is static and the API key must stay secret, so the lookup needs a
proxy.
- A Cloudflare Worker (free tier) in `proxy/`, about 60 lines.
- `GET /no/<plate>` calls Vegvesen with the key (a Worker secret) and returns about 12 trimmed
  fields.
- CORS allows only the live site; a simple per-IP rate limit; no logging and no storage.
- Tests use one recorded response with the plate and VIN removed.

**Checked 2026-12-05** (API description and OpenAPI spec at `akfell-datautlevering.atlas.vegvesen.no`):
- The key goes in the header `SVV-Authorization: Apikey <key>`; the limit is 50,000 lookups per key per day.
- The reply holds official consumption and CO₂ (`forbrukBlandetKjoring`, `co2BlandetKjoring`) and
  the test method (`malemetode`, NEDC/WLTP). It also holds engine code, cc, kW, fuel, kerb mass,
  length, tyre size, used-import flag and first-registration dates.
- The API sends no CORS headers, so a browser cannot call it: the proxy is needed.
- **Built:** `proxy/` (Worker + `trim.js`; the Cloudflare dry-run build passes),
  `tests/plate-proxy.test.js`, `scripts/plate-check.mjs`. Deployed 2026-12-11; trim update 2026-12-14.

**Before going live (Daniel):**
1. Order an API key on vegvesen.no with BankID (free for private persons). Done.
2. Write to Vegvesen through the "API kjøretøy" contact form
   (https://dinsak.vegvesen.no/csm?id=pb_sc_cat_item&sys_id=8e71895887fd8b1041b4dd773cbb357b; checked
   2026-12-11: neither the API pages nor the API portal list an email address). Ask whether a free, public, non-commercial site may let users
   look up a plate through our proxy, showing the result without storing or republishing it.
   Ask for the daily quota too. Vegvesen says data fetched by automated lookups "cannot be freely
   redistributed", so this needs a written yes.
3. Create a Cloudflare account (free). Done 2026-12-11 (subdomain `tripcost`).

If Vegvesen says no, drop this plan; the EU-list search stands.

**Remaining build (Vegvesen said yes, no conditions, 2026-12-11):**
1. Deploy (`proxy/README.md`). Done 2026-12-11.
2. One real lookup on the reference car to confirm the trimmed fields. Done 2026-12-11: engine BKC,
   1,896 cc, 77 kW, kerb 1,477 kg, length 4,770 mm, tyre 205/55R16, 5.8 L/100 km, 157 g/km,
   method `ANNEN` (not NEDC/WLTP: needs a rule).
3. Plate field in `src/ui/app.js` plus en/nb/es texts. Done 2026-12-11 (browser check with the
   reference car's plate: label, credit line, 6.4 L/100 km, its wear table, `pc` link without the
   plate reloads with no lookup; a made-up non-matching car by link shows the "estimate pending"
   tag; en/nb/es, light/dark, phone).
4. Map the fields into a car object (CAR_PLAN "Contracts left for W3/W5"). Done:
   `src/model/plate.js`, consumption official + 10 % (D-101; +15 % since D-116), match rule and `pc` key (D-102).
5. Set the registry entry `vegvesen-kjoretoy-api` to "used" (D-078). Done.
6. `proxy/trim.js` also passes the WLTP blocks' combined figures and the hybrid fields (newer cars
   may carry consumption only there). Done: committed 2026-12-11, deployed 2026-12-14 (Claude, with
   the token in `~/.config/tripcost/cloudflare.token`: `CLOUDFLARE_API_TOKEN=$(cat …) npx -y
   wrangler@4 deploy` in `proxy/`). Live check with two real plates: a 2012 non-plug-in hybrid
   returns `hybridKategori` code `IKKE_LADBAR` ("Ikke ladbar hybrid") and `supportOf` gives `ok`;
   a 2007 diesel returns as before. Both are NEDC-era (method `ANNEN`), so a WLTP-only car and the
   plug-in code are still to check in EV_PLAN V4.
7. Electric fields (EV_PLAN V4): `trim.js` passes Wh/km, range and weighted figures (plain, WLTP,
   NEDC) and `utelukkendeElektriskDrift`; deployed 2026-12-15. Four real lookups: codes `LADBAR`
   (plug-in), `IKKE_LADBAR` (self-charging), `INGEN` (electric); BEV/PHEV/HEV cars built in
   `plate.js` (D-120), `pc` version 2; electric and plug-in priced only with `?picker=1` until V6 (D-121).

**Depends on W5 for wear.** Until the archetype tables exist, a plate lookup drives fuel, length
and the label, live on the page; wear stays the placeholder, tagged (D-099, amends D-076).

**Other countries.** Not planned. Most do not offer an open plate lookup (Spain's DGT, for
example, sells a per-car report), so they use the EU-list search.
