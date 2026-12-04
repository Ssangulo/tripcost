# Geocoding fixtures (R2)

Kartverket answers for `tests/route-geocode.test.js`, recorded by `node scripts/record-geocode.mjs`
(run by hand, never in CI; one request at a time, ≥ 1.5 s apart). Each file is
`{ recorded, url, status, body }`, with `body` unmodified. The list of queries and why each is there
is `CASES` in the script. Recorded 2026-12-04.

- `addresses-*`, `reverse-addresses-*`: address search, https://ws.geonorge.no/adresser/v1/
- `places-*`, `reverse-places-*`: place names, https://api.kartverket.no/stedsnavn/v1/

Both are queried with `utkoordsys=4258` (ETRS89, within a metre of WGS84). In place-name answers
`representasjonspunkt.nord` is the latitude and `representasjonspunkt.øst` the longitude.

## Licence

© Kartverket, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ (Adresser and Stedsnavn).
