# Valhalla error answers (R2)

Error answers of FOSSGIS Valhalla `/route` (valhalla1.openstreetmap.de), recorded by
`node scripts/record-traces.mjs` for the client's error mapping (`src/route/http.js`). Each file is
`{ recorded, request, status, body }`. Recorded 2026-12-04.

| file | request | answer |
|---|---|---|
| `no-route.json` | Longyearbyen → Barentsburg (no road or ferry between them) | 400, `error_code` 442 "No path could be found for input" |
| `no-edges.json` | a point in the Norwegian Sea → Oslo | 400, `error_code` 171 "No suitable edges near location" |
| `too-far.json` | Longyearbyen → Oslo | 400, `error_code` 154 "Path distance exceeds the max distance limit: 1500000 meters" |

Derived from OpenStreetMap data, © OpenStreetMap contributors, ODbL.
