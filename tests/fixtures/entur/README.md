# Entur fixtures (Tursum T12, D-158)

Answers of Entur's journey planner (https://api.entur.io/journey-planner/v3/graphql) for
`tests/route-departures.test.js`, recorded 2026-12-22 by `node scripts/record-entur.mjs` (run by hand,
never in CI; one request at a time, ≥ 1.5 s apart). Each file is `{ recorded, stop, status, body }`, with
`body` unmodified; the request is built by `src/route/departures.js`. Why each is there: `CASES` in the script.

Licence: Entur's open data, NLOD (https://data.norge.no/nlod/no/2.0), made available by Entur.
