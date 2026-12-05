# Tripcost: what does this trip really cost?

**Live: https://ssangulo.github.io/tripcost/**

A calculator for the true cost of a car trip: fuel, tyres, wear and maintenance, plus tolls,
ferries and parking, with the cost of owning the car shown alongside. Every default has a
documented source.

Phase 1 is built around one car (a 2006 VW Passat B6 1.9 TDI in Norway) and is designed to grow
into more cars, countries and automatic route-based tolls and ferries.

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
| `index.html` | the page |
| `src/model/` | the calculation (pure functions) and the parameter schema |
| `src/ui/` | controls, rendering, design tokens |
| `src/i18n/` | English, Norwegian (bokmål), Spanish strings |
| `data/cars/`, `data/countries/` | presets; every number carries a `source` |
| `docs/METHODS.md` | the formulas |
| `docs/SOURCES.md` | every default and its source (generated: `node scripts/sources.mjs`) |
| `docs/ASSUMPTIONS.md` | every assumption, its impact, and how to replace it |
| `docs/BACKLOG.md` | pending fixes and future work |
| `docs/DECISIONS.md` | decision log (what, why, when, confirmed or not) |
| `DESIGN.md` | design system |
| `vendor/` | self-hosted Barlow fonts, MapLibre GL JS + third-party licences |

## Route data (tolls and ferries)

The route planner (`docs/ROUTE_PLAN.md`) uses datasets built by scripts, refreshed
weekly by `.github/workflows/refresh-data.yml`:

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
| OpenFreeMap vector tiles + fonts (tiles.openfreemap.org), `src/ui/mapstyle.js` | the base map (our own style) | OpenMapTiles, © OpenStreetMap contributors (ODbL) |

The map shows one attribution line for these sources (D-034).

Recorded answers from both, used by the tests, are in `tests/fixtures/` with the same licences.

## Licences

Code: MIT (`LICENSE`). Data and documentation: CC BY 4.0, except the route datasets above, which
keep their sources' licences. Barlow: SIL OFL 1.1
(`vendor/barlow/OFL.txt`). MapLibre GL JS: BSD-3-Clause (`vendor/maplibre/LICENSE.txt`). Colour values from Radix Colors and easing values from Open Props: MIT
(`vendor/`).
