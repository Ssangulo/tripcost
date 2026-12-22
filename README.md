# Tursum: what does a drive in Norway really cost?

**[tursum.no](https://tursum.no/)** (Norsk) · [English](https://tursum.no/en/) · [Español](https://tursum.no/es/)

Old links to `ssangulo.github.io/tripcost/` redirect to the same page at tursum.no.

Tursum works out what a car trip really costs, and what each person in the car pays: fuel or charging,
Norwegian tolls and ferries, parking, tyres and wear, with the cost of owning the car shown alongside,
never mixed in. Every default value has a documented source. Norwegian Bokmål first, with English and Spanish.

<img src="docs/img/tursum-phone-nb.png" width="280" align="right" alt="Tursum on a phone: Stavanger to Bergen for four people, 196 kr each in expenses, 228 kr each with tyres and wear">

**Example: Stavanger–Bergen, four people.** Plan the route and say how many are going. The trip is
179 km on the road plus 31 km on two ferries. What the group pays out on the way, with the reference car
and no AutoPASS tag: fuel 297 kr, tolls 134 kr and ferries 354 kr, so **785 kr to share, 196 kr each**,
the driver included. Counting tyres and wear too, it is 913 kr, 228 kr each. (Leaving 8 December 2026 at
11:00, at the October 2026 pump price; `tests/receipt.test.js` checks these figures.) The group can copy one
message with both amounts to its chat.

Any car, whatever it runs on: petrol, diesel, hybrid, plug-in hybrid or electric. Find it by its
Norwegian plate, or choose make, model, year and version; its official consumption, battery and range set
the figures, and its size class and powertrain set the wear and tyre costs. Old links that carry no car
open a reference car (a 2006 VW Passat B6 1.9 TDI in Norway; the page never names it). Tolls and ferries
come from the planned route; electric cars are priced for charging at home and at fast chargers.

<br clear="right">

## Run it

No build step. Serve the folder over http (ES modules and `fetch` don't work from `file://`):

```
python3 -m http.server 8765
# open http://localhost:8765
```

Tests (Node 20+): `node --test`. Rebuild the route datasets: `npm run data`.

## Layout

| path | what |
|---|---|
| `index.html`, `en/`, `es/` | the page in Bokmål, English and Spanish, with `sitemap.xml` and `robots.txt` (generated: `node scripts/pages.mjs` from `scripts/page.template.html` and `src/i18n`) |
| `src/model/` | the calculation (pure functions) and the parameter schema |
| `src/ui/` | controls, rendering, design tokens |
| `src/i18n/` | English, Norwegian (bokmål), Spanish strings |
| `data/cars/`, `data/countries/` | the reference car and country prices (fuel, electricity); every number carries a `source` |
| `data/catalogue/` | the make/model/year/version list, built from RDW open data (`node scripts/build-catalogue.mjs`) |
| `data/archetypes/` | wear and tyre tables per size class and powertrain, for cars without their own table |
| `proxy/` | the plate-lookup proxy (Cloudflare Worker) in front of Statens vegvesen's API |
| `docs/METHODS.md` | the formulas |
| `docs/SOURCES.md` | every default and its source, and the source registry (generated: `node scripts/sources.mjs`, which also writes the README's source summary) |
| `data/sources.json` | registry of every source: publisher, licence, date checked, what it is used for |
| `docs/CAR_PLAN.md` | wear study (repairs, W6–W7): plan and phases |
| `docs/_archive/` | finished plans: electric cars, hybrids and the selector (V0–V9), routes (R0–R3), Europe (E1–E5) |
| `docs/ASSUMPTIONS.md` | every assumption, its impact, and how to replace it |
| `docs/BACKLOG.md` | pending fixes and future work |
| `docs/DECISIONS.md` | decision log (what, why, when, confirmed or not) |
| `DESIGN.md` | design system |
| `vendor/` | self-hosted Barlow fonts, MapLibre GL JS + third-party licences |

## Route data (tolls and ferries)

The route planner (`docs/ROUTE_PLAN.md`) uses datasets built by scripts, refreshed
weekly by `.github/workflows/refresh-data.yml` (the fuel prices from SSB and the NOK/EUR rate from
Norges Bank have their own weekly job, `refresh-prices.yml`):

| path | what | source | licence |
|---|---|---|---|
| `data/tolls/stations.json` | every toll station: position, prices, rush hours, hour rule, charged direction | NVDB object type 45, Statens vegvesen (`npm run data:tolls`) | NLOD |
| `data/tolls/projects/*.json` | price tables for Oslo, Bergen, Trondheim, Nord-Jæren, Kristiansand | the operators' official price pages, checked by hand | public prices, each with its source |
| `data/ferries/crossings.json` | every AutoPASS ferry crossing with prices per vehicle class | autopassferje.no/priser (prices); NVDB types 770/64 (routes, quays) (`npm run data:ferries`) | prices: no licence stated, permission requested; NVDB: NLOD |
| `data/ferries/manual.json` | ferries outside AutoPASS (Moss–Horten) | the operator's price page | public prices |
| `docs/data-reports/` | what each build found and what is missing | generated | |

Inneholder data under norsk lisens for offentlige data (NLOD) tilgjengeliggjort av Statens vegvesen.

The planner fetches routes and place names live, from the browser:

| service | used for | licence |
|---|---|---|
| FOSSGIS Valhalla (valhalla1.openstreetmap.de), `src/route/valhalla.js` | routes, travel times, toll-gantry nodes | © OpenStreetMap contributors, ODbL |
| Kartverket Adresser + Stedsnavn (ws.geonorge.no, api.kartverket.no), `src/route/geocode.js` | address and place search | © Kartverket, CC BY 4.0 |
| Entur journey planner (api.entur.io), `src/route/departures.js` | next ferry departures; it gets two quay ids and a time, never the trip's places | NLOD, made available by Entur |
| OpenFreeMap vector tiles + fonts (tiles.openfreemap.org), `src/ui/mapstyle.js` | the base map (our own style) | OpenMapTiles, © OpenStreetMap contributors (ODbL) |

The map shows one attribution line for these sources (D-034).

Recorded answers from both, used by the tests, are in `tests/fixtures/` with the same licences.

## Car data (plate lookup and make/model selector)

| what | source | licence |
|---|---|---|
| plate lookup (Norway): make, model, year, powertrain, official consumption, electric range, kerb mass | Statens vegvesen, API for tekniske kjøretøyopplysninger, through `proxy/` (stores and logs nothing) | written permission, 2026-12-11; credited under a looked-up car |
| make/model/year/version list with official figures (`data/catalogue/`) | RDW open data, the Dutch vehicle register (datasets m9d7-ebf2 and 8ys7-d773); no plate is kept | public domain |

Vehicle data: Statens vegvesen. Car catalogue built from RDW open data (Dienst Wegverkeer).

## Data sources

No number is made up. Every value in `data/` carries a `source` (kind, text, link, date); estimates
carry low–high bounds and an entry in `docs/ASSUMPTIONS.md`. Every default with its source is in
`docs/SOURCES.md`. The datasets and pages they come from, with their licences, are listed in
`data/sources.json`, including sources we looked at and did not use, and why.

<!-- sources:start -->
<!-- generated by node scripts/sources.mjs from data/sources.json; do not edit -->
120 sources are listed in `data/sources.json`: 109 used, 3 planned and 8 looked at and
not used, with the reason. The full table (publisher, licence, what each is used for, the date it was last
checked) is in [`docs/SOURCES.md` → Source registry](docs/SOURCES.md#source-registry), after every default value and its source.
<!-- sources:end -->

## Licences

Code: MIT (`LICENSE`). Data and documentation: CC BY 4.0, except the route datasets above, which
keep their sources' licences. Barlow: SIL OFL 1.1
(`vendor/barlow/OFL.txt`). MapLibre GL JS: BSD-3-Clause (`vendor/maplibre/LICENSE.txt`). Colour values from Radix Colors and easing values from Open Props: MIT
(`vendor/`).
