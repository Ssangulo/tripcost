# Automatic fuel prices and NOK/EUR rate: plan

Planned 2026-12-22. Decision: D-160 (confirmed 2026-12-22). Backlog: B-01 and B-09. Two phases, one session each
(D-093); `/clear` between them; never start the next phase by yourself.

Status (2026-12-22): Phases 1 and 2 built and tested locally; not yet pushed, so nothing has run on GitHub.
Next: Phase 2 steps 4 and 5: Daniel pushes and runs "Refresh prices" by hand, then the failure test on a branch, then
the first Monday run (2026-12-28).

## Goal
Once a week the site picks up the newest official diesel and petrol 95 price and the NOK/EUR rate by itself,
with no server and no key. A bad or missing answer never reaches the page: the last good values stay and an
issue is opened.

## Findings (checked 2026-12-22)
- **Fuel: no usable weekly source for Norway, so the job checks weekly and the price moves monthly.**
  - SSB table 09654: official, CC BY 4.0, open API without a key, monthly. November came out 2026-12-21 at
    07:00 UTC: diesel **26.46**, petrol 95 **23.40**. The page still shows October (27.26 / 25.67).
  - Drivstoffpriser (crowd-sourced, ODbL, exported every 12 h): 202 prices, the newest from May 2026. Not usable.
  - EU Weekly Oil Bulletin: EU countries; no sign that it covers Norway. GlobalPetrolPrices: weekly, but a
    commercial series whose terms were not checked. Circle K and YX stopped publishing list prices, according to
    Konkurransetilsynet.
- **EUR:** Norges Bank's open API, no key, one rate per business day at about 16:00 Oslo time. 2026-12-21:
  **10.6535** (the page has 10.677 from 3 Dec). No reuse licence found; data.norge.no says "Open license" unnamed.
- **Dry run** (copy of the repo, new values put in, then `refresh.mjs sources`, the snapshot step, `pages.mjs`, `node --test`):
  - A new EUR rate breaks nothing.
  - A new fuel price breaks **12 tests** that pin kroner at the October price: `guides` 3, `model` 1, `receipt` 4,
    `route-sailing` 4. Unfixed, every automatic update would be refused.
  - The six guide pages change with the fuel price; `pages.mjs` rewrites them correctly.
  - `compare-data.mjs` says `changed=false`: it only watches tolls and ferries, so nothing would be committed.
- **Schedule:** the existing refresh runs Mondays 04:17 UTC, before SSB's 07:00 UTC release and Norges Bank's
  afternoon rate. It would have missed November by three hours and shown it a week late.
- **Largest real moves** (they set the limits below): fuel +35 % in one month (petrol, Sept 2026; SSB since Dec 2011);
  EUR 9.6 % in five business days (March 2020; since 2008).

## Design
- **Own workflow, `refresh-prices.yml`**, not a step in `refresh-data.yml`: a toll failure, or a large toll change
  waiting in a pull request, must not hold back the fuel price. Cron `37 15 * * 1` (Mondays, 16:37 or 17:37 Oslo) plus
  `workflow_dispatch`; same `concurrency` group as the data refresh, so the two never push at once.
- **`scripts/build-prices.mjs`** writes only `fuelPrice` and `exchangeRates.EUR` (values and source blocks) in
  `data/countries/no.json`; every other key stays as it is.
  - SSB: `https://data.ssb.no/api/pxwebapi/v2/tables/09654/data?lang=en&valueCodes[Tid]=top(1)&valueCodes[PetroleumProd]=*&valueCodes[ContentsCode]=*&outputFormat=json-stat2`
    (`031` = petrol 95, `035` = taxable diesel; read by code, never by position; `updated` = published date).
  - Norges Bank: `https://data.norges-bank.no/api/data/EXR/B.EUR.NOK.SP?format=csv&lastNObservations=1&locale=en`
    (`;`-separated; read columns by name).
- **Limits** (constants in the script, with the reason). Outside them the step fails, the old file stays, an issue opens:

  | | Allowed value | Move from the stored value | Too old |
  |---|---|---|---|
  | Fuel | 8–45 NOK/L | ≤ 50 % | month ended > 75 days ago |
  | EUR | 7–20 NOK | ≤ 15 % | rate > 10 days old |

  Also refused: an older period than the stored one. `--accept-move` lets Daniel accept a real larger move by hand.
- **The two sources are independent:** if one fails, the other is still written and the issue names the failed one.
- **Dates:** the source blocks carry `checked` and `changed` (`scripts/lib/freshness.mjs`), and the two entries in
  `data/sources.json` point to them, like tolls and ferries (D-143).
- **Tests use frozen prices:** tests that pin kroner take the October 2026 prices from a helper, so they test the model,
  not this month's pump price.

## Phase 1: script, tests and today's prices (local)
Read: this file, `data/CLAUDE.md`, `scripts/refresh.mjs`, `scripts/lib/freshness.mjs`, `tests/refresh.test.js`.
1. **Unpin the tests first.** `tests/helpers/frozen-prices.js`: the live `no.json` with diesel 27.26, petrol 25.67 and
   EUR 10.677. Use it in `receipt`, `route-sailing` and the golden test in `model`. `guideFigures()` takes an
   optional country (its cache must respect it): the pinned guide figures use the frozen one; the tests that read the
   guide HTML compare with live figures instead of literals.
2. **`build-prices.mjs`** with pure parse and check functions, and offline tests on recorded answers in
   `tests/fixtures/prices/`: normal, one source down, malformed, too old, older than stored, move over the limit, no change.
3. **`prices` step** in `refresh.mjs` and `data:prices` in `package.json`; `tests/refresh.test.js` expects four steps, with
   `prices` in its own workflow. Since runStep restores files on failure, a partly successful run must keep the good half
   and still be reported (for example exit 0 plus a warnings file, or one step per source).
4. **Guide date:** `UPDATED` in `scripts/pages.mjs` is typed by hand; show the later of it and the fuel price's `changed`
   date. The README example (785 / 913 kr) stays as a dated example: say it uses October 2026 pump prices.
5. **Run it:** `prices`, `sources`, `pages.mjs`. This brings in the November prices and the newest rate.
6. Docs: A-08, A-11, the `norges-bank-exr` licence note, `data/CLAUDE.md`, Status/Next here.

Done when: `node --test` is green; with a different fuel price put in by hand and the pages rebuilt it is still green;
a second run changes no value; the browser shows the new price and the EUR rate with its date.

Done 2026-12-22, with these choices:
- One refresh step per source, `fuel` and `eur` (not one `prices` step), both writing `no.json`: each keeps its own
  last good values and gets its own status file, so the existing issue code works as it is. By hand: `npm run data:prices`.
- `--accept-move` lifts only the limit on the move, never the allowed range, and only in `build-prices.mjs` itself.
- `checked` moves on every run, so the files differ every week even when no value moved: phase 2 must decide on
  the values or `changed`, not on `git diff` alone.
- The guides say "Page last updated" (it was "Text"), since a price update now moves that date.
- Checked at other prices, pages rebuilt: diesel/petrol/EUR 8/45/7 and 45/8/20, all tests green.

## Phase 2: weekly workflow and live check
Read: this file, `.github/workflows/refresh-data.yml`.
1. **`refresh-prices.yml`:** `refresh.mjs fuel`, `refresh.mjs eur` → sources → guide pages → `node --test` → commit to `main` if something changed →
   ask Pages to rebuild. Reuse the issue code (one open issue per failed source, later failures as comments). Red tests or
   a refused push: nothing is published and an issue opens. Commit text: `Refresh prices: diesel 26.46, petrol 23.40, EUR 10.6535`.
2. `compare-data.mjs` stays as it is (tolls and ferries); the price limits live in `build-prices.mjs`.
   `tests/refresh.test.js`: add that this workflow runs both steps, each on its own.
   The EUR line in the result (`result.fx` in `src/i18n`, en/nb/es) ends "Not updated automatically yet.": drop that
   sentence when the workflow goes live.
3. Docs: A-08 and A-11 ("phase 2"), B-01 and B-09 closed, METHODS if it mentions a fixed rate, and "planned" out of the Currency line in
   `CLAUDE.md` ("Decided by Daniel").
4. **Daniel pushes, then runs "Refresh prices" by hand** in GitHub Actions. Check the run, the commit, and the price and rate on
   https://tursum.no/. No refresh workflow has yet made a commit in this repo, so this is the first real test of the
   bot's push and the Pages rebuild.
5. Failure test on a branch with a wrong URL: an issue opens and the price stays.

Done when: the hand-started run has published to the live page, the failure test behaved, and the first Monday run is green.

Built 2026-12-22 (steps 1–3), with these choices:
- `scripts/compare-prices.mjs` decides whether to commit: only when a price, its month or the rate's day moved, not
  when only `checked` did. It also writes the commit text.
- Sources, pages and tests run only when there is something to commit. The commit takes every tracked file they rewrote.
- An issue says why a source was refused (the build's own line). A separate issue, "Price refresh failed", covers red
  tests, a refused push and a failed Pages request.
- Run locally step by step against a clone with its own remote, a stand-in for `gh`, and the real SSB and Norges Bank:
  normal run, nothing new, wrong SSB URL, both sources refused, red tests, push refused, Pages request failed. All behaved.
- Not testable locally: the workflow token's right to push and to start a Pages build, and the schedule.
- For step 4: on a day when the values are already the newest, the run is green but commits nothing. To test the push,
  run it after about 16:00 Oslo time on a business day, when the rate is new.
- For step 5, on a branch: change `09654` in `SSB_URL` (`scripts/build-prices.mjs`) to a wrong number, push the branch, and
  pick it under "Run workflow". It commits only to that branch and never asks Pages to rebuild. Afterwards delete the
  branch and close the issue "Data refresh: fuel failed".

## What changes for Daniel
- The bot commits to `main` most Mondays (the rate nearly always moves): fetch/pull in GitHub Desktop and on the
  server before pushing.
- A shared link stores only values the sender changed (D-081), so an old link opens at the newest price, not the
  price on the day it was shared. Kept as is; storing the price in links would be a separate decision.

## Not in this plan
Electricity prices (SSB 09387 is quarterly and could use the same script later), fuel prices abroad (B-08), more currencies.
