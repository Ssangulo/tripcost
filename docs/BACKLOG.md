# Backlog: pending fixes and future work

Things deliberately left for later, with enough detail to pick them up cold. Decisions behind
them live in `docs/DECISIONS.md`; estimates in `docs/ASSUMPTIONS.md`.

## B-01 Exchange rates: daily automatic update (from A-11)
**Now:** EUR rate fixed in `data/countries/no.json` (Norges Bank, 3 Dec 2026).
**Want:** the rate updates itself every business day.
**Recommended route:** a scheduled GitHub Action (cron, weekdays ~17:00 Oslo time, after Norges Bank
publishes at ~16:00). It fetches
`https://data.norges-bank.no/api/data/EXR/B.EUR.NOK.SP?format=csv&lastNObservations=1&locale=en`,
writes the value + date into `exchangeRates.EUR`, runs `node scripts/sources.mjs` and `node --test`,
and commits only if the tests pass. Pages then redeploys by itself. No server or API key is needed,
and the open API needs no token.
**Alternative:** fetch the rate in the browser at page load and fall back to the stored rate.
This is simpler, but adds a third-party request on every visit, and the page is offline-first.
**When Spain launches:** the base currency there is EUR, so the same mechanism must provide NOK per EUR
(or more currencies). Keep the rule that the model always computes in the country's own currency.

## B-02 Link previews that show the shared trip's cost
**Now:** the share dialog makes a per-trip image (download or native share), but a pasted LINK
previews with one generic card (`og.png`), because a static site cannot vary `og:image` per URL.
**Want:** pasting a trip link shows that trip's cost in the preview.
**Route:** a small serverless function (e.g. Cloudflare Worker or Vercel) that renders the card
from the URL's query parameters with the same layout as `src/ui/card.js`, and an HTML shim that
serves the right `og:image`. Needs hosting beyond GitHub Pages: a business decision.

## B-03 Tyre wear by type (from A-02, D-022)
Separate price and life for summer, studless and studded sets. The season switch picks the set.

## B-04 Installable app (PWA), then Play Store
Add a manifest and service worker so the page installs with an icon and works offline. Then wrap it
for the Play Store as a Trusted Web Activity or with Capacitor.

## B-06 Route planner: tolls and ferries from the route, on a map (D-030 to D-036)
Full plan, research and phases R0–R4: `docs/ROUTE_PLAN.md`. R0 (data), R1 (pricing engine), R2
(routing + geocoding) and R3 (map + route UI, live) done; next: R4 (release docs). Open after R3:
the R1 data questions (Dal–Boksrud has no price, so every Trondheim–Oslo route shows "price
unknown"; Boksrud–Minnesund priced 0). Waiting on Daniel: the two emails (Vegvesen route
API credentials, AutoPASS ferry data permission). Moss–Horten 2027 prices due before 2026-12-31.

## B-05 Wear study (from A-07, D-013)
Replace the wear placeholder with a per-item table for the Passat. This needs its own Plan Mode
session with agents.
