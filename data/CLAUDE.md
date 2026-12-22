# data/: defaults, datasets and their sources

One job: every number the calculator uses lives here, each with its source (D-010, D-078).

## Rules
- Every value carries a `source`, and its kind is one of owner, official, published, estimate,
  typical, assumption, placeholder, missing (D-079). A computed value takes its weakest input's
  kind; estimate/typical carry low/high.
- `source.text` is internal (it feeds `docs/SOURCES.md`); the page shows the `src.*` strings instead (D-162).
  Write "the owner", never a name.
- Every dataset or page used is listed in `sources.json` (licence, date, use).
- After any change here run `node scripts/sources.mjs`: it regenerates `docs/SOURCES.md` and the
  README source block (a test fails otherwise). Then `node --test`.
- Toll and ferry datasets are built, not hand-edited: `npm run data` (`scripts/refresh.mjs`: steps
  tolls, ferries, fuel, eur, sources; a failed step keeps its last good files; D-143). Hand-curated city tables live in `tolls/projects/` with source and valid-from date; `ferries/manual.json` holds hand-entered ferry data.
- `fuelPrice` and `exchangeRates.EUR` in `countries/no.json` are built too: `npm run data:prices`
  (`scripts/build-prices.mjs`: SSB, Norges Bank, with limits; D-160), then `refresh.mjs sources` and `pages.mjs`.
  Weekly by itself: `.github/workflows/refresh-prices.yml`. A real move over the limit: `node scripts/build-prices.mjs fuel --accept-move`. Tests that pin kroner
  use `tests/helpers/frozen-prices.js`, never the live prices.
- `depreciation.json` is built (`scripts/build-depreciation.mjs download|build`, cache `~/scratch/bol/`): statistics only,
  never a price or model name from the used-car guide (D-164). Rebuild after a catalogue rebuild or a new November guide.
- Reference car: `cars/passat_b6_bkc.json` → `wear.items` (component table, D-080).
- Catalogue (`catalogue/index.json`, `catalogue/makes/`) is built from RDW open data, not
  hand-edited: `node scripts/build-catalogue.mjs download|join|build` (cache `~/scratch/rdw/<date>/`,
  plates never leave it; long runs under the CPU cap). Name rules: `catalogue/aliases.json`.

## Car data from Daniel's Passat project (read-only)
`/home/daniel/Passat/` is a separate, large VCDS diagnostics project: **do not scan it, and never
open `raw/`**. For costs read only:
- `car.json`: specs, purchase date/km, home, modifications.
- `service_log.csv`: every job with date, km, interval, `cost_nok` (mostly blank), parts.
- `costs.csv`: running costs (empty as of 2026-12-04).
- `issues.csv`: open faults/symptoms (hints at upcoming repairs).
- `CLAUDE.md` there: driving profile (~13,500 km/yr, Steinkjer/Trondheim, salted winters, towing).
Copy figures into `data/` with a `source`; never write to that folder.

Do NOT load: the whole `tolls/` or `ferries/` JSON (grep for the station or route), `docs/SOURCES.md`,
`catalogue/index.json` and `catalogue/makes/*.json` (built; read one model with a script).
