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

Tests (Node 20+): `node --test`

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
| `vendor/` | self-hosted Barlow fonts + third-party licences |

## Licences

Code: MIT (`LICENSE`). Data and documentation: CC BY 4.0. Barlow: SIL OFL 1.1
(`vendor/barlow/OFL.txt`). Colour values from Radix Colors and easing values from Open Props: MIT
(`vendor/`).
