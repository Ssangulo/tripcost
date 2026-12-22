# Tursum launch: plan

Planned 2026-12-21 in Plan Mode, from Daniel's brief `Tursum-Plan-Mode.md`, the product audit
`Tripcost-review.pdf` (audited revision 9102ffc, 2026-12-21), the design sketch `Tripcost-Norge.html`
and the probes `tripcost-checks.mjs`. Pending work: `docs/BACKLOG.md` B-11 (added in T1).
Each phase is its own session (D-093); `/clear` between them; never start the next phase by yourself.

Status (2026-12-22): T12 and T13 done and pushed (next ferry departures and the wait, from Entur, under the route
cards, D-158 confirmed; the wait now moves the later tolls, arrival and way back, D-159 confirmed). T1 to T11 done and live at https://tursum.no/ (ferry prices from AutoPASS's JSON; a refresh that
keeps the last good data; sailing is not driving; one toll clock across both legs; one receipt for every output;
failures, loading and private sharing; phone-first layout; the group receipt; the Tursum name and the three language
pages; three guide pages with English versions; the domain cutover with HTTPS, redirects, counter, sitemap submitted,
and money written "913 kr" everywhere (D-155); see their Results). Test is green on `main`. This file is
the only live copy (the Plan Mode draft in `~/.claude/plans/` is history). Inputs in `/home/daniel/scratch/tursum-inputs/`.
Between phases (2026-12-21, Daniel's request): solo trips now get the "Expenses only / With tyres and wear" switch,
starting on with wear (D-156 confirmed, D-157 proposed; 769f87a, not pushed).
Next: T14 (Evidence and closeout), 2–4 weeks after T11, so from about 2027-01-04. Open now: confirm D-136, D-142 to D-155 and D-157, read the guides'
Bokmål, run `Refresh route data` by hand and close issues #1–#3 (T2 Result).
AutoPASS's window still ends 2026-12-31: the weekly refresh records 2027 ferry prices once it opens.

## Context

Daniel bought `tursum.no`. Tripcost becomes **Tursum**, served at **https://tursum.no/**, with
Norwegian Bokmål first, English fully usable and findable on its own, and Spanish kept. The depth
stays the same: a solo driver sees what the trip costs in their car, and a group agrees what each
person pays before leaving (vehicle-specific costs, Norwegian tolls and ferries, optional wear, and
an explanation worth sharing). The audit found pricing errors and a broken data refresh that must be
fixed before a public launch, plus interface, discovery and engineering gaps. This plan orders that
work into sessions small enough to do one at a time. Code, comments, docs and GitHub text stay in
English.

## Inputs and evidence (kept here so sessions work after `/clear`)

- Inputs live in `/home/daniel/scratch/tursum-inputs/` (moved there from the repo root in T1; never
  committed: the repo is public, the audit names other products, and the sketch is a mock-up):
  `Tursum-Plan-Mode.md` (brief), `Tripcost-review.pdf` (8 pages), `Tripcost-Norge.html` (open in a
  browser), `tripcost-checks.mjs` (read-only and offline; run
  `nice -n 19 taskset -c 88-95 node /home/daniel/scratch/tursum-inputs/tripcost-checks.mjs [--json]` from the repo root).
- **Re-run at HEAD 5eaf44d on 2026-12-21: every audit probe still reproduces.** Reference diesel, no tag,
  departure 2026-12-08 11:00:

  | Route | Sea km | Road km | App kr | Road only kr |
  |---|---|---|---|---|
  | Bodø–Moskenes | 94.34 | 7.1 | 867.40 | 642.89 |
  | Stavanger–Bergen | 30.56 | 178.7 | 985.79 | 913.01 |
  | Moss–Horten | 10.36 | 2.6 | 334.92 | 310.18 |
  | Trondheim–Oslo | 0 | 493.7 | 1501.20, `complete:false` (Dal–Boksrud unpriced) | same |

  The probe's Drammen–Oslo S return with AutoPASS: the app gives 100.80 kr; priced together the legs give 67.20 kr
  (E18 Maritim 11:34 and Bygdøylokket 11:50 are both in `oslo:osloringen-indre-ring`); a return at
  14:00 stays at 100.80. A manual 100 km trip with 200 kr of tolls gives a total of 437.84 kr, shown next to "2.38 kr/km"; the
  all-in rate is 4.38 kr/km.
- **Data, 2026-12-21:** `refresh-data.yml` failed on 12-14 and 12-21 at "Rebuild datasets" (issues
  #2, #3 open; #1 "City toll tables need new prices"). `extractPriceObject` in
  `scripts/build-ferries.mjs` throws `priceObject not found in the price page`. All **795** AutoPASS
  crossings in `data/ferries/crossings.json` have `validTo: 2027-01-01` (exclusive), and 492 are free.
  `check-tables.mjs` warns that Moss–Horten (`data/ferries/manual.json`) ends 2026-12-31 with no next period.
  City tables: Oslo since 2026-01-01, Trondheim since 2025-09-01, Nord-Jæren since 2026-08-04,
  Bergen since 2026-03-25, Kristiansand since 2026-06-03.
- **AutoPASS JSON (verified by the brief):** `https://autopassferje.no/api/autopassferje/ferry-prices?c=rogaland&d=2026-12-21&vc=AP1&ze=false`;
  query fields are county `c`, route ids `r`, date `d`, vehicle class `vc` and zero emission `ze`; prices are under
  `crossings[].vehicleClasses[].prices`, with totals and toll parts. Our schema per crossing:
  `prices.{AP1,AP2,MC}.{full,tag10,company40,private50}` plus `zeroEmission` and `tollShare`, `free`, `validFrom/validTo`.
- **Reference fix:** Rutepris commit `669e0c662caa1684fd77c33f53ef3ed82d667188` (2026-12-16):
  `scripts/lib/ferjer.js` (AutoPASS), `scripts/lib/selskaper.js` (Vegamot's changed tables, Ferde's
  overlapping tariff years), `test/tolkere.test.js`. Check its licence (code and data terms are
  separate) before reusing anything, and credit it in `data/sources.json`.
- **Timetables:** Rutepris uses Entur, see its `docs/beregning.md` and `docs/begrensninger.md` on GitHub (Mathias-EH/rutepris).
  We already call Entur's geocoder in `build-ferries.mjs` (`ET-Client-Name` header).
- **Code map for the fixes:** ferry spans `src/model/route/normalize.js` (`ferries:[{fromIdx,toIdx}]`,
  `cumM`); `fillValues`/`priceOptsFor`/alternative pricing `src/ui/routeview.js` (`fillValues` ~l.209,
  alternatives `compute` ~l.315); `priceTolls` `src/model/route/tolls.js`; `planTrip` `src/route/plan.js`;
  `compute` `src/model/cost.js` (`passengers`, `perPerson` l.71–81); share text, card and result figures
  `src/ui/app.js` ~l.915–1020, `src/ui/share.js`, `src/ui/card.js`; init and fetches `src/ui/app.js`
  l.14–17 and l.153; `src/ui/format.js` l.11 (strings); `src/route/data.js` l.16–19; language
  `pickLang` in `src/ui/app.js` l.72 (URL `lang` → localStorage → `navigator.language`).
- **Domain dependencies:** `index.html` (title, meta, `og:url`/`og:image` point to ssangulo.github.io);
  `proxy/wrangler.toml` `ALLOWED_ORIGINS = "https://ssangulo.github.io,http://localhost:8765"` (worker
  `tripcost-plate.tripcost.workers.dev`, deployed with `npx -y wrangler@4 deploy`, see `proxy/README.md`);
  `scripts/og.html`; README; client ids (`'tripcost'` in `src/route/valhalla.js`, user agents in
  `scripts/lib/*.mjs`, `build-catalogue.mjs`). GitHub: description set, homepage empty, no topics.

## Decisions

Daniel confirmed these in the planning session; T1 logged them in `docs/DECISIONS.md` and the router's "Decided by Daniel":
- **D-138 Tursum.** The name is Tursum, the home is https://tursum.no/; Bokmål is the main language at the root,
  English at `/en/` and Spanish at `/es/`, all three kept (D-009 unchanged). Hosting stays GitHub Pages (D-023),
  now on a custom domain. Supersedes the audit's "Tripcost Norge" and `/tripcost/nb/`.
- **D-139 Group receipt (amends D-008).** With 2 or more people, the per-person amount leads, with a switch
  "Kun utlegg / Med dekk og slitasje" that **defaults to expenses only** (energy + tolls + ferries + parking).
  The other amount is always shown in one line. Solo trips keep D-008 unchanged. Ownership stays separate, never mixed.
- **D-140 Guide pages (third exception to D-025).** Separate guide pages may explain the method in
  plain words, with a date and links to `docs/METHODS.md`. The calculator page keeps D-025.
- **D-141 Measuring use.** Google Search Console plus a cookieless counter (GoatCounter or similar):
  page paths with the query string removed and a few named events; never places, plates, coordinates or prices.

These are Claude's to propose; each is logged as `proposed` in its phase and confirmed by Daniel at the handoff:
- **Sailing is not driving** (T3): energy, tyres, wear and ownership per km use driven km; route km stay for the map, matching and time.
- **One toll clock across both legs** (T4): this amends how D-035 prices tolls. The way back is still fetched as its own route.
- **Repo name stays `tripcost` for launch.** Renaming breaks every `ssangulo.github.io/tripcost/` link that
  GitHub would otherwise redirect to the custom domain, plus the workers.dev and docs links. Revisit
  after launch as a separate owner decision. If renamed: GitHub keeps git/web redirects, but not Pages paths.
- **Internal identifiers stay** (`tripcost.*` localStorage keys, `tripcost:theme` event, test names).
  The new origin starts with empty storage anyway, so renaming them is churn. User-visible text, file names of
  downloads, user agents and client ids change to Tursum.
- **Language URLs:** an explicit path wins; `/` is never redirected by browser language (a small "English?" link
  instead); an old `?lang=en|es` link at `/` goes to `/en/` or `/es/` with its query kept; `x-default` → `/en/`.

Conflicts checked: D-025 vs the audit's inline "SSB · okt. 2026 · endre" → put the date inside the existing
source badge (allowed by D-025), no inline method text. D-039 and D-038 (proposed) are amended by T2. D-136
(proposed, no-car fuel price and ferry class) is settled in T7. D-052, D-065, D-068 and D-027 still hold.

## Audit findings ledger

| # | Finding | Status (2026-12-21) | Phase |
|---|---|---|---|
| A1 | Sailing km billed as driving | fixed locally in T3 (D-145 proposed) | T3 |
| A2 | Hour rule not shared across legs | fixed locally in T4 (D-146 proposed) | T4 |
| A3 | Missing toll (Dal–Boksrud) vanishes from totals and share | fixed locally in T5 (D-147 proposed) | T5 |
| A4 | "2.38 kr/km" next to a total that includes fees | fixed locally in T5 (D-147 proposed) | T5 |
| A5 | Zero energy → "271.6 × a 0 kr fuel bill" | fixed locally in T5 (D-147 proposed) | T5 |
| A6 | Refresh fails at the ferry build; tests skipped | open; parser confirmed | T1, T2 |
| A7 | Moss–Horten ends 2026-12-31; **plus all 795 AutoPASS crossings end 2027-01-01** (new) | open, urgent | T1, T2 |
| A8 | Last check vs last price change; fuel and EUR dates | open; in T7 the dates were on demand only (fuel month in the badge's source text, EUR date on the fx line), none in a badge label (not in T7's scope) | T2, T7 |
| A9 | Workflow: named steps, separate test CI, expiry job on last good data | open | T2 |
| A10 | Return route fails → outbound fees, doubled km | fixed locally in T6 (D-148 proposed) | T6 |
| A11 | Cold start waits for 6 JSON files, then the locale; setup text instead of a retry | fixed locally in T6 (D-148 proposed) | T6 |
| A12 | Links carry labels and coordinates at 5 decimals | fixed locally in T6 (D-148 proposed); in T8 the shared link cuts a street address to its town unless places are ticked (D-150 proposed, A-55) | T6, T8 |
| A13 | First input far down on a phone (Fra at y≈976 px) | fixed locally in T7: y = 331 px (366 es) at 320/390/768 (D-149 proposed) | T7 |
| A14 | Settings menu, brand visible under 480 px, one share action | fixed locally in T7 (D-149 proposed) | T7 |
| A15 | Car and people above the map, manual km path, map-failure fallback, collapsed passings | fixed locally in T7 (D-149 proposed; the car as a row linking to the Car group, D-052) | T7 |
| A16 | Per-person emphasis, driver label, mini-bar jump | fixed locally in T8 (D-150 proposed, carrying out D-139) | T8 |
| A17 | Title and meta omit Norway; English h1 in HTML; empty lede before JS | fixed locally in T9 (D-151 proposed) | T9 |
| A18 | Language paths, hreflang, canonical, sitemap | fixed in T9 (D-151 proposed); live at tursum.no since T11 (sitemap submitted) | T9, T11 |
| A19 | Three guide pages | done locally in T10 (D-153 proposed): Stavanger–Bergen, splitting, an EV in winter, nb + en | T10 |
| A20 | GitHub website, topics, description; README picker "future"; long source list | README and source list done in T9; description, topics and homepage `https://tursum.no/` set in T11 | T9, T11 |
| A21 | Measure in Search Console before expanding; 4-week pilot | open; counter live in T11 (paths without query, checked); Search Console verified, sitemap submitted; evidence in T14 | T11, T14 |
| A22 | "Official" is an input's kind, not the result's | checked in T5: no output names a kind (test) | T5 |
| A23 | Name "Tripcost Norge"; English-first `/tripcost/nb/` | superseded by D-138 | n/a |
| A24 | 5 TODO station-match tests | known, deferred (not launch-blocking) | n/a |

## Phases

Each phase: outcome, scope, depends on, owner actions, and done-when. "Local" means verified on
`python3 -m http.server 8765` + `node --test`; "Live" means it needs the deployed site or domain.
Every phase ends with `node --test` green, a browser check for UI work, commits per logical change,
and the handoff below.

**T1 Ferry prices from AutoPASS's JSON (urgent; before 2027-01-01)**
- Step 0: copy this plan to `docs/TURSUM_PLAN.md`; add router rows ("Tursum launch" → this file) and
  log D-138–D-141 (confirmed) in DECISIONS and the router's "Decided by Daniel"; add BACKLOG B-11; move the four
  inputs to `/home/daniel/scratch/tursum-inputs/` and fix the paths here. Commit, together with the
  CPU-cap line Daniel asked for in `CLAUDE.md` → Run (left uncommitted by the planning session).
- Replace `extractPriceObject` with a fetch of the JSON endpoint per county and vehicle class (AP1, AP2,
  MC; `ze` true/false), mapped into the **existing** crossing schema so the model doesn't change. Map discount
  levels from the response if present, otherwise from documented AutoPASS rules (METHODS). Keep genuinely
  free crossings and the difference between 0 and unknown. Fetch both today's date and the first day of 2027 to
  record the next period (`validFrom/validTo`). Fixture-based parser tests (`tests/fixtures/autopass/`).
- Check Rutepris's licence; reuse what applies, with credit. Note the Vegamot and Ferde leads for T2.
- Done when: `npm run data:ferries` succeeds; crossings carry 2027 prices or an explicit, tagged end;
  the data report shows a reviewed diff; route snapshots updated; `node --test` green. Local.
- Owner: Daniel pushes; the AutoPASS data permission (D-033) is still pending, as it was.

**T1 Result (2026-12-21): done, local.**
- Step 0: plan copied here; router rows; D-138–D-141 logged `confirmed` and in the router; BACKLOG B-11;
  inputs moved; CPU-cap line committed (7feee54).
- New reader `scripts/lib/autopass.mjs`: it reads the price page's setup block (`data-react-props-for`: API path,
  parameter names, 9 counties with route ids, `dateRange`) from `https://www.autopassferje.no/priser/`
  (the bare host 301s to `www`), then the API with every county at once: 1 request per date × class × fuel
  kind (~250 KB). The answers map into the **unchanged** crossing schema (model untouched): `autoPassTag`→`tag10`,
  `agreementBusiness`→`company40`, `agreementPrivate`→`private50` (the page's texts say 10/40/50 %); `total`
  is the price and `toll` the included toll share. A missing class or zero-emission answer stays null or absent, never 0;
  `free` needs all three classes at 0. The API gives **no validity dates**, so they are found by comparing dates
  (Rutepris's idea, MIT, method only, credited in `data/sources.json` `rutepris-ferjer`): `validFrom` = last AP1
  change inside the window (monthly samples + bisection), `validTo` (exclusive) = first later change in any
  class, else the day after the window. Changes after the build date go to `nextPeriods` (none now).
  `build-ferries.mjs` uses it (538573a); `extractPriceObject` is gone. A run is ~123 requests and ~90 s;
  with `FERRY_CACHE` it is offline and byte-identical (checked).
- **2027 is not available yet:** the API refuses any date after 2026-12-31 ("Date must be between
  2025-12-21 and 2026-12-31"). Every crossing therefore has `validTo: 2027-01-01`, an explicit end: from 1 January
  each ferry keeps its 2026 price with the "price list ended" tag (D-042/D-050). The first refresh after AutoPASS
  extends the window will record 2027 prices, so the refresh must run (T2).
- Data reviewed against the old file (4a4bf36): the same 795 crossings on 125 routes, 492 free, 9 with toll included, **0 price
  changes**. Ids changed only for 1097 Storselsøy → Storseløy (the operator's spelling; same NVDB quay, matched by edit
  distance). 20 names lost a double space or a capital. `validFrom` moved for 300 crossings: 297 unchanged
  ones now start at the window's first day (2025-12-21), and 3 crossings start earlier (Svelvik–Verket, Skånevik–Matre, Lavik–Oppedal),
  because the old list had re-issued identical prices (checked live for every class and fuel kind). NVDB: 2 sailing lines moved slightly.
- Tests: `tests/autopass-parse.test.js` (9 tests, fixtures `tests/fixtures/autopass/`, re-record with
  `node scripts/record-autopass.mjs [date]`); `data-ferries` gains a validity test; the "not started" test moved
  from Svelvik–Verket to Hareid–Sulesund (validFrom 2026-09-01). `node --test`: 594 pass, 0 fail, 5 todo.
  Probes (`tripcost-checks.mjs`): same figures as the Inputs table (prices unchanged); the route fixtures needed no update.
- Decisions: **D-142 proposed** (AutoPASS JSON, dating by comparing answers, an explicit end when the window
  stops). Daniel to confirm.
- Risks: a price that changes and changes back between monthly samples is not seen (validFrom only).
  Other classes are assumed to change with AP1 for `validFrom` (true for Utåker 2026). If AutoPASS changes
  the setup block or the API, the build fails loudly (tested) and T2 must keep the last good file.
- Leads for T2: `check-tables.mjs` checks only `manual.json` ferries, so the 795 AutoPASS crossings ending 2027-01-01
  raise no warning (add them). Rutepris 669e0c6 found **Ferde showing 2027 toll prices** ("Nye priser (Fra 1.
  januar …)") on the same page as today's, so check our Bergen, Kristiansand and Nord-Jæren tables, all "until further notice". It
  also found **Vegamot's tables changed layout** (rush-hour marks); our Trondheim table is hand-entered, so recheck its prices.

**T2 A data refresh that keeps the last good data**
- Split `npm run data` into named workflow steps (tolls, ferries, sources). If a source fails, keep that
  dataset's last good file, report it in an issue, and still run the rest plus the tests. A separate
  `test.yml` on push and PR. The expiry/calendar check runs as its own job on the committed data.
  Record `checked` (last successful fetch) separately from `changed` (last price change) per dataset in
  `data/sources.json` and the data reports. Moss–Horten 2027 from the operator's page (or tag it
  "price list ended"). Check Vegamot (Trondheim) and Ferde tariff-year overlaps against our tables
  (T1 lead: Ferde already publishes 2027 prices for Bergen, Kristiansand and Nord-Jæren). `check-tables.mjs` also checks
  AutoPASS crossings' `validTo` (T1 lead). Re-run `npm run data:ferries` once AutoPASS's date window
  reaches 2027 (T1: the window ended 2026-12-31 on 2026-12-21) and review the report's 2027 periods.
- Done when: a local dry run with one source made to fail keeps its old file and passes the tests;
  `check-tables.mjs` reports no unexplained expiry. Live: a `workflow_dispatch` run after Daniel's push passes,
  and issues #1–#3 are closed with a comment.

**T2 Result (2026-12-21): done locally; the live run and closing #1–#3 wait for Daniel's push.**
- Refresh: `scripts/refresh.mjs` runs `tolls`, `ferries`, `sources` as named steps (`npm run data` = all three,
  `data:tolls|ferries|sources` one each). A failed build, or output failing a basic check, gets its previous files
  back, the step is reported and the next one runs (exit 1 at the end). `refresh-data.yml`: one step per source
  (`continue-on-error`), one issue per failed source ("Data refresh: <step> failed", commented if already open),
  then snapshots, tests, compare, commit/PR as before (README now added). Job `calendar`, separate, on the committed
  data: `check-tables.mjs` into the run summary, an issue ("Price lists end soon: enter the next prices") only for
  unexplained ends, and the monthly reminder (now naming the ferry list too). New `test.yml` on push and PR (61c2f31).
- `checked` / `changed`: each built dataset's source block (`stations.json` `source`, `crossings.json`
  `source.prices` and `source.geometry`) carries both (`scripts/lib/freshness.mjs`; `changed` compares prices,
  periods or geometry, never build dates or the sliding AutoPASS window); `sources.mjs` copies them into the
  `data/sources.json` entries with a `dataset` pointer and shows them in SOURCES.md, the README and the data
  reports (3b573d4). Seeded from git: tolls changed 2026-12-04 (now 2026-12-21 with the 2027 versions), ferry
  prices 2026-12-04, ferry geometry 2026-12-21.
- `check-tables.mjs` also checks ferries: `manual.json` through its `nextPeriods`, AutoPASS crossings (validTo
  exclusive, paid only, grouped by day). An end on the AutoPASS window's last day carries its reason while the
  window lasts; after that it is a plain warning (d39ef18). Today: no unexplained end; "EXPLAINED ferry AutoPASS
  (303 paid crossings): prices end 2026-12-31".
- Model: a crossing's `nextPeriods` are now priced by the day of travel (they were written by the build but
  ignored, so 2027 AutoPASS prices would never have been used); a next period with `prices: null` is
  price unknown (1e48823). Toll rebuilds keep the previous file's ended NVDB versions (`scripts/lib/history.mjs`):
  without it the rebuild dropped the versions of E6 Søberg/Hofstad/Garli that ended 2026-12-15, so a 2026-12-08
  trip found no station, Trondheim–Oslo station sets failed and the Monday refresh would have stopped (e7373ea).
- Prices checked 2026-12-21: Moss–Horten 2027 from Bastø Fosen's "Detaljert prisliste 2027" (PDF, created
  2026-12-18): AP1 332 kr (tag 298.80, agreement 232.40, zero-emission 232), AP2 738 (369), MC 125 (63), valid to
  2027-12-31, entered as `nextPeriods`. Ferde: Bergen's 2027 page matches our 2027 period on every row; Kristiansand
  and Nord-Jæren show no 2027 prices and match; Ryfast (NVDB-priced, no table) rises 1 January (Ryfylketunnelen
  119→178, Hundvåg/Buøy 24→36, the extra state subsidy ends), NVDB agrees. Vegamot (Trondheim): no announced
  period, every price matches (Rutepris's layout change does not affect our hand-entered table). `checked` set to
  2026-12-21 on those four tables (Oslo not re-checked).
- Data: tolls rebuilt from NVDB 2026-12-21 (610 records: +124 versions from 2027-01-01 for Bergen, Oslo, Tromsø
  and Ryfast, 0 current prices changed, 4 ended versions kept); compare-data calls this "large" (+25 % records),
  so the workflow would have opened a PR; reviewed here instead. NVDB now types the unpriced Rv13 twins
  1017518892/3 as ferry collection points: the Bergen–Sogndal fixture's notes and snapshot (unknown 1→0) updated.
  Ferries not rebuilt (built in T1 today; the window still ends 2026-12-31).
- Checks: dry run `FERRY_CACHE=<dir with a corrupt autopass-setup.json> npm run data`: ferries failed on a real code
  path, its three files byte-identical afterwards, tolls and sources ran; then the snapshot step, `node --test`
  605 pass, 0 fail, 5 todo; `check-tables.mjs` no unexplained end; compare-data "no change". (A real bug of mine
  in the toll report was also caught that way: the step failed and kept its files.) Probes unchanged (Inputs table).
- Decisions (proposed, Daniel to confirm): **D-143** refresh per source, last good data kept, checked/changed,
  calendar job (amends D-038, D-039); **D-144** next periods used by the day of travel, ended toll versions kept
  (extends D-042).
- Risks: Ferde's Ryfast page says 142,20 kr with agreement in 2027, its announcement 142,40 (we compute 142.40 = 80 %).
  Toll history grows by the ended versions each year (no pruning yet). The calendar issue title changed, so issue #1
  is not reused: close it by hand.
- Owner actions: push; run `Refresh route data` (workflow_dispatch) and check that both jobs pass (the refresh will
  likely only re-stamp dates, or open a PR if NVDB moved); close #1 (prices entered for 2027 where published;
  check now covers ferries), #2 and #3 (refresh fixed in T1+T2) with a comment linking that run.

**T3 Sailing is not driving**
- Driven km = route length − each unique sailing edge once (`normalize.js` spans), subtracted before rounding,
  per leg, and passed through `fillValues` to `compute` (incl. `legKm` for batteries) and to alternative cards.
  Typed distance overrides are untouched. Show "178.7 km on the road · 30.6 km by ferry". Update METHODS,
  ASSUMPTIONS, and DECISIONS (proposed).
- Done when: tests replay the four fixtures and match the "road only" column above with the fixture data;
  EV legs use driven km; UI shows both distances. Local.

**T3 Result (2026-12-21): done, local.**
- Model (7ad83ef): `normalize.js` `sailedM(route)` sums every segment of the line inside a ferry span once
  (overlapping or touching spans too); `priceRoute` adds `drivenKm` and `sailedKm` beside `distanceKm` (the whole
  line, kept for the map, `alt`/`balt` matching and time, so old links still match). `fillValues` fills
  `distanceKm` and `legs` with driven km per leg, rounded after the subtraction, and adds `sailed: { outKm, backKm }`
  (display only); `cardModel` gives `km` (driven) and `sailedKm`, so alternative cards and EV `legKm` use driven km
  with no change to `compute()`. A typed distance is untouched (`state.own`). `route-receipt.mjs` prints both.
- UI (291430a): route cards "178.7 km on the road · 30.6 km by ferry"; the distance hint says the same (a split
  return names each leg: "Average of 179 km out and 7 km back on the road · 31 km and 94 km by ferry"); the Distance
  figure's note adds the trip's ferry km ("one way · 31 km by ferry"), hidden for a typed distance. Keys
  `route.km.split`, `route.km.ferry`, `route.hint.distanceFerry` in en/nb/es.
- Docs (1765601): METHODS "From route to trip cost"; A-52 (sailing costs only the ticket; the sea km are the router's
  ferry line; loading/queueing under 1 km per crossing not counted); **D-145 proposed** (amends D-036, D-055).
- Checks: `tests/route-sailing.test.js` (9 tests) replays the four fixtures and matches the Inputs table's road-only
  column exactly (642.89, 913.01, 310.18, 1501.20 kr; sea 94.34, 30.56, 10.36, 0 km), card total = big total, a
  synthetic return (Stavanger–Bergen out, Bodø–Moskenes back) gives legs [178.7, 7.1] and a BEV spends its battery on
  those (home (150 + 7.1) × 0.3 kWh, fast 28.7 × 0.3). `node --test`: 613 pass, 0 fail, 5 todo. Probes
  (`tripcost-checks.mjs`): `current == roadOnlyPlusFees` on all five routes (difference 0). Browser (playwright-core,
  Valhalla answered from the fixtures, map tiles blocked): en 1280 px Stavanger–Bergen kr 913 on the card and the
  hero; nb and es at 320 px with a split return: no overflow, card and hint wrap cleanly.
- Decisions: **D-145 proposed**, Daniel to confirm.
- Risks: the sea km come from Valhalla's ferry shape; a few hundred metres per crossing can sit on either side (A-52).
  The share text and PNG card still say only the driven km ("7 km one way" for Bodø–Moskenes): left for T5's one
  receipt. Seen at 320 px, not from T3: the passings list breaks long toll names letter by letter ("Nye broe n"):
  for T7, which collapses that list anyway.
- Next: T4 (One toll clock across both legs).

**T4 One toll clock across both legs**
- For the chosen out+back pair, merge timestamped passings and run `priceTolls` once, then give each
  charged row back to its leg; route cards price each alternative with the chosen other leg.
- Done when: tests cover an immediate return (67.20), a return outside the hour (100.80) and the edges of
  the limit; receipt and cards agree. Local.

**T4 Result (2026-12-21): done, local.**
- Model (74f558d): `priceRoute` also returns `tollPassings` (the matched passings before pricing);
  `index.js` `pricePair(out, back, tables, opts, { backShiftMs })` prices both legs' passings in one
  `priceTolls` call (each passing tagged `leg`; same-instant ties put the way out first) and splits them back
  with `tolls.js` `tollSummary`. `plan.js` `pairAll` stores every way out × way back pair in `plan.pairs['i:j']`
  after each pricing step (first prices, each trace, `reprice`); with "on arrival" (`priceOptsFor` now sets
  `returnOnArrival`, part of `optsKey`) a pair's way back passings move to that pair's way out's arrival, so a
  card keeps its total once chosen. `routeview.js`: `pairFor`, `pairedAlt`, `selectedLegs`; `fillValues` sums the
  selected pair; `cardModel` takes `pair`; `mapView` takes `roundTrip`. One-way trips and the legs' own
  `priced` are unchanged; a snapshot without `pairs` falls back to the legs alone.
- UI (ee0d52b): `route.js` pairs each card with the selected other leg; the selected card's passing list and
  the map markers show the pair's prices ("hour rule · 0 kr" on the way back).
- Docs: **D-146 proposed** (amends how D-035 prices tolls; the router line for D-035 is unchanged until
  confirmed), A-53, METHODS "Hour rule".
- Checks: `tests/route-toll-clock.test.js` (6 tests): Drammen–Oslo S with a tag, immediate return 67.20 (legs
  alone 100.80; Bygdøylokket `hour-rule`), return at 14:00 100.80, the way back's ring passing at 59:59 and
  59:59.999 after E18 Maritim free, at 60:00 and 61:00 charged; Trondheim–Oslo–Trondheim for three selections:
  both cards = the big total, card Tolls sums = the receipt's, counted list items = the receipt; the way back's
  E6 Lodalen free under the way out's Alnabru window (one ring price, 42 kr, saved); map marker muted only with
  `roundTrip`; "on arrival" card = the same pair after choosing it. `route-ui.test.js` updated to the pair
  contract (3 tests). `node --test`: 619 pass, 0 fail, 5 todo. Probe (`tripcost-checks.mjs`): appTolls 67.2 on
  arrival, 100.8 at 14:00, both = groupedTolls. Browser (playwright-core, Valhalla from the fixtures, tiles
  blocked): en 1280 px Drammen–Oslo S with tag: way out card Tolls kr 67, way back card kr 0 with "E18
  Bygdøylokket · hour rule · kr 0", both cards and the hero kr 270, hero tolls kr 67; nb return 14:00: kr 101 and
  303 kr everywhere; es 320 px Trondheim–Oslo return: Lodalen/Alnabru "regla de la hora 0 kr", no overflow.
- Decisions: **D-146 proposed**, Daniel to confirm.
- Risks: the stay at the destination is zero with "on arrival" (A-53; a return time fixes it). A non-selected
  card's way back moves only its toll passings, not its ferry dates (A-53, rare). T5's one receipt should take
  the tolls from `fillValues`/`selectedLegs` (the pair), not from `alt.priced` of each leg.
- Next: T5 (One receipt for every output).

**T5 One receipt for every output**
- One pure function (model side, e.g. `src/model/receipt.js`) returns totals (route tolls from the selected
  pair, T4: `fillValues`/`selectedLegs`, never each leg's own `priced`), the expense basis (expenses
  only / with tyres and wear / ownership beside), per person, rounding, unknown items, overrides and
  share-safe text. The hero, route cards, mini bar, clipboard text, PNG card and link use it. An incomplete
  total says so everywhere ("Delsum · 1 bompris mangler"). Label the running rate "Energy, tyres and wear per km"
  or show total ÷ driven km, with the denominator named. Leave out the fuel-ratio sentence when energy is 0 or missing.
  The share text and card name the driven km only; add the ferry km (`sailedPerWay`, T3) where the distance is shown.
- Done when: a test matrix (complete or incomplete, solo or group, zero energy, override) gives identical
  figures in every output; en/nb/es keys pass. Local, plus a browser check.

**T5 Result (2026-12-21): done, local.**
- Model (271fd6b): `src/model/receipt.js` `receipt(inputs, { unknown, overrides, sailedKm, energyMissing, basis })`
  calls `compute()` once and returns totals (`expenses`, `withWear`, `ownership`, `withOwnership`), `total` on the
  basis (`withWear` by default; `expenses` ready for T8; ownership is never a basis), per person, `perKmDriven`
  (total ÷ driven km), `runningPerKm`, `energyRatio` (null when the energy is 0 or missing), `missing` and
  `complete`. A typed-over tolls/ferries/distance field drops that field's gaps and sea km. `routeview.js`
  `unknownOf(...legs)` counts unpriced tolls and ferries and tolls abroad; `fillValues` returns it as `unknown`
  (from the selected pair, T4); `cardModel` takes `context` and returns the receipt's `total` and `complete`.
  `src/ui/receiptview.js` formats it: `statusLine` ("Partial sum · 1 toll price missing"), `rateText`
  ("kr 4.38/km driven"), `thesisParts`, `shareText`, `cardData`, `miniData`. `format.js` `useStrings` lets node
  tests load the string files. 12 keys in en/nb/es (`result.partial`, `result.perKmDriven`, `rcpt.missing.*`,
  `share.text.plain`, `share.ferry`, `share.partial`).
- UI (9404a0e): `app.js` computes one receipt per update (`receiptCtx`: the fill's gaps, `state.own`, sea km, a
  missing energy figure) and the hero, a new partial line under it (gaps other than energy, which keeps its D-134
  line with the fix button), the receipt rows and total row ("Partial sum", the rate per km driven), the figures,
  the mini bar, ownership and the share dialog (text, card, title) read it. Route cards get the same energy
  context (`createRoute` `getContext`) and a "Partial sum" tag before an incomplete total.
- Docs: METHODS "The receipt"; **D-147 proposed**; ledger A3, A4, A5 fixed locally, A22 checked.
- Checks: `tests/receipt.test.js` (9 tests): the manual 100 km + 200 kr trip = 437.84 kr, 4.38 kr/km driven,
  running 2.38; bases and per person; zero energy → no ratio; missing energy → partial; overrides drop gaps;
  Trondheim–Oslo `unknown` = 1 toll, "Partial sum · 1 toll price missing" / "Delsum · 1 bompris mangler" /
  "Suma parcial · falta 1 precio de peaje"; a 16-trip matrix (Stavanger–Bergen and Trondheim–Oslo × solo/3 people
  × default/0 fuel price × route/typed tolls) in en, nb and es: hero, mini bar, route card, share text, card total,
  legend, per person, gaps, ratio, ferry km identical; no output says "Official" (A22). `node --test`: 628 pass,
  0 fail, 5 todo. Probes unchanged (T3 difference 0, T4 67.20/100.80). Browser (playwright-core, Valhalla from the
  fixtures, tiles blocked): en 1280 Trondheim–Oslo: hero, partial line, total row, mini bar, three cards, share
  text and PNG card all kr 1,501 and "Partial sum · 1 toll price missing" (all three alternatives pass Dal–Boksrud);
  nb 320 Stavanger–Bergen return, 3 people: 1 794 kr, 598 kr each, "61 km med ferje" on the figure, share and
  card, 5,02 kr/kjørt km, no overflow; es 390 typed 100 km + 200 kr, consumption 0: "Este viaje de 100 km cuesta
  en realidad 272 kr." (no ratio); en typed 100 km + 200 kr: kr 438 beside "kr 4.38/km driven"; es 320 dark and
  1280 light panels read cleanly (a class clash that boxed the total row was caught and fixed here).
- Decisions: **D-147 proposed**, Daniel to confirm.
- Risks: a missing energy figure (BEV without an official figure) is tested in the model, not in the browser (it
  needs a plate lookup). At 320 px the card's "Partial sum" tag squeezes the via names further (T7 lays the card
  out). With no car the route cards still show a total without energy (as before T5; T7 settles the no-car path,
  D-136). The card legend's shares are of the with-wear total; T8's expenses basis must pick the components it
  shows. The share text still names places through the card's route title (T6). Download file names still say
  `tripcost` (T9).
- Next: T6 (Failures, loading and private sharing).

**T6 Failures, loading and private sharing**
- A failed way back marks the trip incomplete (or offers one-way explicitly), with a retry that keeps the trip.
  Render the intro and inputs before the data loads, defer archetype data, and replace setup text with a retry.
  Sharing: the default summary has no places; links round coordinates (about 100 m) and a preview shows the
  full link before copying; plates never appear (as now).
- Done when: simulated failures (offline return, a slow or failed JSON) show the right states; the shared text
  has no place names by default. Local.

**T6 Result (2026-12-21): done, local.**
- A10 (14d14b6, da79d20): `fillValues` marks a return trip without its way back (`unknown.back`: 'failed' when
  `plan.backError`, 'pending' while it is being planned); `receipt` carries `missing.back` (typing over both tolls
  and ferries drops it); every output then reads "Partial sum · way back's tolls and ferries missing" / "… way
  back still being planned" (nb "bom og ferje på hjemturen mangler" / "hjemturen planlegges fortsatt", es "faltan
  peajes y ferris de la vuelta" / "la vuelta aún se está planificando"); `cardModel` takes `backError`. The warning
  gets "One way only" beside "Try again" (route.js `onOneWay` → the app turns the return off). Found in the browser
  check: a share opened while the way back was loading sent kr 1,338 as a complete return (the hero settled at
  kr 1,794 a second later); the 'pending' gap fixes that.
- A11 (e4a5543): `init` fetches the strings, the reference car and the country together (the intro text is
  painted as soon as the strings land); archetype and gap data (~0.5 MB) load on first use (`loadCarData`: a
  `car`/`pc` link at boot, the selector's make, a plate lookup), and can be retried; `getJson` checks `r.ok`;
  `loadStrings` checks `ok` and fetches each language once. `index.html` holds a skeleton in `#controls`
  (`aria-busy`); a failed boot is one `role=alert` message with "Try again" (re-runs the boot; strings missing →
  a 3-language fallback in app.js, kept in step with `boot.error` by a test). `.result:empty` hides the dark
  panel before the first render.
- A12 (da79d20): `encodePlace` writes 3 decimals (about 110 × 55 m); 5-decimal links still decode as before.
  `receiptview.js` `sharePayload(rc, { withPlaces, route, carName, … })` → `{ text, card }`; places only with
  `withPlaces` ("Stavanger sentrum → Bergen: …"). The share dialog has a "Name the places in the text and image"
  box (unticked each time it opens; hidden without a route) and a read-only "Text and link" box holding exactly
  what copy and the share sheet send. 8 keys in en/nb/es (`boot.error`, `route.oneWay`, `rcpt.missing.back`,
  `rcpt.missing.backPending`, `share.route`, `share.places`, `share.message`).
- Docs: **D-148 proposed**; A-54 (and the missing A-53 index row); METHODS "The receipt" gap note; ledger A10–A12.
- Checks: `tests/failures.test.js` (9 tests: failed and pending way back in en/nb/es, cards, one way, typed
  fees; boot fallback = i18n; no archetype fetch in `init`; share payload without places by default in en/nb/es,
  with places when asked, same totals; the dialog starts unticked; `share()` never reads the plate);
  `route-ui.test.js` updated for 3 decimals plus an old-link case. `node --test`: 642 tests, 637 pass, 0 fail,
  5 todo. Probes unchanged (T3 difference 0, T4 67.20/100.80, manual 437.84 / 4.38).
  Browser (playwright-core, Valhalla from the Stavanger–Bergen fixture, tiles blocked): default nb load renders
  the inputs in ~250 ms with no archetype or gap request even when those files are delayed 5 s; picking a make
  fetches them and builds the car; a 2.5 s country file shows the skeleton and the translated intro first (es
  390); an aborted country file shows the message and retry in nb/en/es at 320 px (no overflow) and the retry
  recovers; aborted nb strings show the nb fallback; a `car=toyota-corolla&yr=2019` link opens with the model
  and year chosen. Way back aborted: the warning with both buttons, "Partial sum · way back's tolls and ferries
  missing", kr 1,338 and a card tag (en 1280); "Try again" sends one /route request (the way back) and the
  total becomes kr 1,794; "One way only" removes `roundTrip` and the gap. Share (en 1280 light, nb 390 dark,
  es 320): text without places, link `from=58.97,5.733,…`, ticking adds the route to text and card, the
  clipboard equals the box, dialog axe clean, no overflow; mid-load the hero and card say "way back still
  being planned".
- Decisions: **D-148 proposed**, Daniel to confirm.
- Risks: the link still carries the place labels (an address label names a street); T8's "Copy to group chat"
  decides addresses. Rounding can move a point up to ~60 m: Valhalla snaps to the nearest road, and the
  alternative match allows 0.5 km / 1 %, but a point on a quay or an island tip could snap differently (not
  seen). The hero flashes "way back still being planned" for the 1–2 s the way back takes on every return plan.
  A plate lookup whose archetype download fails says "not available right now" (the plate proxy was not
  exercised in the browser). The boot retry reloads the page if a failure came after the inputs rendered (not
  seen). Download file names still say `tripcost` (T9).
- Next: T7 (Phone-first layout).

**T7 Phone-first layout (design direction, part 1)**
- From/To, car, people and a clear "enter km by hand" path come first; the brand stays visible under 480 px;
  language, theme and currency move into one settings menu; one strong share action; passings collapse under the
  chosen route; if WebGL fails, a one-line notice and a working list replace the map. Keep Barlow, the road mark,
  the bar and the dark receipt; take ideas from the sketch, not its saved prices. Settle D-136. Update DESIGN.md.
- Done when: the first input is visible without scrolling at 320, 390 and 768 px (measured); axe is clean;
  the map-failure path works. Local.
- T3 note: at 320 px the passings list wraps long toll names letter by letter (`.rc-iname` squeezed by tag + note).

**T7 Result (2026-12-21): done, local.**
- A14 (a879123): one settings menu in the header (`#settings-btn` → `#settings`: language by its own name,
  Bokmål first; currency; theme as Auto / Light / Dark); the button shows what is set ("NB | NOK"); Escape,
  a click or focus outside close it; a pick keeps focus on the new choice. The name stays beside the mark
  under 480 px. Share (2ff0e6a) is the panel's one light pill, top right (a foot button would sit below an
  800 px laptop screen: the sticky panel already reaches y = 790).
- A13/A15 (2ff0e6a): `route.el` is split into the places (+ messages) and `route.detailEl` (times,
  AutoPASS, map, direction tabs, cards, passings). Trip reads From/To → Distance (the by-hand path, hint
  "No route? Type the distance here", a route's split as its hint) → Return trip → People → a car row
  (`#car-row`: "Car / None chosen yet · Choose car", or the car and "Change"; a tap focuses the Car group's
  plate field) → the route detail. Under 960 px `#controls` is `display: contents` and `order` puts the
  result after Trip, before Car; the mini bar shows whenever the panel is out of view, and stays down
  before a result. The passings fold under the cards ("Tolls and ferries on Route n (k)", outside the radio
  cards, open state kept across route switches); names wrap at word ends, a tag drops a line first, a wrapped
  price stays right. No WebGL: the map box is one sunken line, the cards and passings are the list.
- D-136 settled (8dde189): no Petrol/Diesel switch; with no car a card shows its toll and ferry sums, no
  total (`cardModel` `context.noCar`). Still **proposed** for Daniel.
- Fixes found in the browser check (8d23b86): passings times, notes and uncounted rows used `--faint`
  (3.9:1, axe) → `--muted`; a price wrapped alone sat left; the no-map line wrapped balanced in 3 lines.
- Docs (7ad6b47): DESIGN.md (header, share, Layout and Trip order, car row, passings, no-WebGL line,
  no-car cards, design log T7); **D-149 proposed**; D-136 "Settled in T7". 11 new keys in en/nb/es
  (`settings.label`, `lang.name.*`, `param.distanceKm.hint`, `carRow.*`, `route.passings`).
- Checks: `tests/layout.test.js` (4: D-136 card, the menu holds `#lang`/`#cur`/`#theme`, phone order,
  Trip order + passings + no-WebGL CSS). `node --test`: 646 tests, 641 pass, 0 fail, 5 todo. Probes
  unchanged (67.20/100.80; manual 437.84 / 4.38).
  Browser (playwright-core, Valhalla from fixtures, tiles blocked): first input `#rt-from` at y = 331–375 px
  (es 366–410) at 320 × 568, 390 × 844 and 768 × 1024 in nb/en/es, first visit and `?lang=` old link alike
  (was 976 at 390, 1,023 at 320 on an old link; 555–599 on a first visit, out of a 568 px screen in es);
  no sideways scroll anywhere. axe (WCAG 2.1 AA, every `<details>` and the settings menu open) clean in 8
  cases: first visit nb 390; no car + Stavanger–Bergen es 320 dark; reference car + Stavanger–Bergen en 1280
  return, nb 390 dark, es 768 return; Trondheim–Oslo nb 320, es 390 dark, en 1280. Map failed
  (`--disable-gpu`): the line shows, Trondheim–Oslo's 3 cards switch by tap and arrow keys, the link's `alt`
  updates, the fold-out lists 14 items and stays open. Real map (Xvfb + SwiftShader, nb 390): ready at
  260 px between the car row and the cards, full screen 844 px, Escape back. Car row: "None chosen yet"
  on a first visit and on a model+year link without a version, "Toyota Corolla, 2019 · Endre" once the
  version is chosen; a tap focuses `#plate-in`. No-car route card: Tolls 96 kr, Ferries "price unknown",
  no total.
- Decisions: **D-149 proposed**, D-136 settled (proposed), Daniel to confirm both.
- Risks: under 960 px the visual order (Trip, result, Car) differs from the DOM order (controls, then the
  result), as the old result-first layout did; keyboard and screen readers reach the result after "Use my
  own numbers". On a phone with a result the mini bar covers the bottom ~70 px of the first screen (the
  car row at 390 × 844 on an old link). The plate lookup itself was not exercised. A8's dates in the badge
  label itself are not done (see the ledger). T8: "Copy to group chat" must stay the one share action
  (fold it into the Share pill and its dialog, not a second button); the mini bar's jump now has a panel
  that can sit below as well as above.
- Next: T8 (The group receipt).

**T8 The group receipt (design direction, part 2)**
- D-139: with 2+ people, per person leads, with the expenses / with-wear switch (expenses by default), "including
  the driver" on the count, the other amount in one line, ownership in its own fold-out. "Copy to group chat"
  with a preview (no plates, no addresses by default). The mini bar jumps to the receipt.
- Done when: the sketch's Stavanger–Bergen case reads as the sketch does, with the live figures; the share text
  matches the receipt (T5 tests); phone check. Local.
- T7 note: Share is the panel's one light pill (A14, D-149); "Copy to group chat" goes into that pill's
  dialog rather than a second button. The panel sits after Trip on phones, so the mini bar's jump may go down.

**T8 Result (2026-12-21): done, local.**
- Model and words (ac30153): `receipt()` takes the basis only with 2+ people (a solo trip always leads with
  the with-wear total, D-008) and returns `components` (`COMPONENTS_OF`: expenses = energy + fees). `receiptview.js`
  adds `isGroup`, `leadAmount`/`leadText` (per person for a group), `headingText`, `peopleText`, `otherLine`,
  `basisName`, `receiptItems`; the share text for a group is the group-chat message ("Turen på 179 km: Drivstoff
  kr 297, Bompenger kr 134, Ferje kr 354. Kun utlegg: kr 785, kr 196 hver på 4 personer, sjåføren medregnet.
  Med dekk og slitasje: kr 228 hver. Pluss 31 km med ferje."); the card leads with the per-person amount, its
  legend holds the basis's lines as shares of its total (the T5 risk). 13 keys in en/nb/es; `share.perPerson`
  and `card.each` removed.
- UI (1541df5): the panel's switch "Kun utlegg / Med dekk og slitasje" (expenses by default; `segmented`
  radios), "Hver person betaler", the per-person hero and "4 personer, sjåføren medregnet", bar and receipt on
  the basis, total row "Til deling" (name kept on one line), the other basis in one line, no thesis for a
  group, ownership in a fold-out; solo unchanged. Route cards show the basis's total (`getContext().basis`).
  People stepper hint "Sjåføren medregnet" (`aria-describedby`). Link key `basis=wear` (2+ people only). The
  mini bar is a `<button>` (inert off screen): per person + basis for a group; a tap scrolls to the panel and
  focuses it (`#result` `tabindex=-1`); its chevron points to the panel. Share dialog: `build()` returns the
  link too; for a group "Kopier til gruppechatten" is first and primary; unticked places → the link's street
  address becomes its town (`publicLabel`, A-55); the address bar keeps the full label. `card.js` shrinks the
  thesis and meta lines to fit.
- Docs: **D-150 proposed**; A-55; METHODS "The receipt" (group basis); DESIGN.md (group receipt, mini bar,
  design log T8); ledger A12, A16.
- Checks: `tests/receipt.test.js`: the matrix now runs solo, group-expenses and group-with-wear (24 trips × 3
  languages: hero, mini bar, route card, share text, card total and legend agree; no ratio for a group; the
  driver named); the sketch's case: Stavanger–Bergen one way, no tag, 4 people = kr 785 / kr 196 each and
  kr 913 / kr 228 with wear, as the sketch says, and the share text exact in nb. `tests/group.test.js` (4:
  `publicLabel` cases, the private link, the wiring, the words). `node --test`: 651 tests, 646 pass, 0 fail,
  5 todo. Probes unchanged (Stavanger–Bergen difference 0; 67.20/100.80; manual 437.84 / 4.38).
  Browser (playwright-core, Valhalla from the Stavanger–Bergen fixture, tiles blocked, a from-label
  "Kongsgårdbakken 1, Stavanger"): nb 390 light: hero 196 kr, switch on Kun utlegg, Drivstoff 297 + Bompenger
  134 + Ferje 354 = Til deling 785 kr (4,39 kr/kjørt km), "Med dekk og slitasje: 228 kr per person (913 kr i
  alt).", card total 785 kr; the switch gives 228 kr, 913 kr on the card, `basis=wear` in the URL, back
  removes it; the mini bar from the top shows "Per person 196 kr Kun utlegg", a tap brings the panel to y = 0
  with focus on it and the bar goes down; below the panel its chevron points up. Share: "Kopier til
  gruppechatten" first, primary and focused, the text above, the link `from=58.97,5.733,Stavanger`; ticking
  places names "Kongsgårdbakken 1, Stavanger → Bergen" in text and link; the clipboard equals the box. es 320
  dark and en 768 (3 people: kr 262 / kr 304) the same; en 1280 solo unchanged (kr 913, the 3.1× thesis, no
  switch, "Copy link"). axe clean on the page (every `<details>` open) and the dialog in all four; no overflow.
  Fixed during the check: "A / repartir" broke at 320 px; the card's meta capitalised the basis mid-line; the
  card's Spanish with-wear thesis would have run off the card (now shrinks; checked with places ticked).
- Decisions: **D-150 proposed** (carries out the confirmed D-139), Daniel to confirm.
- Risks: the address rule reads labels (A-55): a numberless address or a home under a place name stays in the
  link. The group text's line labels keep their capitals mid-sentence ("Drivstoff kr 297, Bompenger …"), as in
  the sketch. A group with no car shows nothing (as solo, D-135). A link with `basis=wear` and 1 person ignores
  the key. The card's four-item legend wraps to a second line in Spanish (as solo before T8). The plate lookup
  was not exercised (no change there). Download file names and the card's brand still say Tripcost (T9).
- Next: T9 (The Tursum name and the three language pages).

**T9 The Tursum name and the three language pages**
- The name Tursum in strings, the share card, `og.png` (via `scripts/og.html`) and download names. A generator
  (`scripts/pages.mjs`, checked for freshness by a test, like `sources.mjs`) writes `index.html` (nb),
  `en/index.html` and `es/index.html` from one template: translated `<title>`, description, h1, intro text and
  noscript content in the HTML; self-canonical to the clean `https://tursum.no/…`; reciprocal hreflang +
  x-default; OG/Twitter per language; `sitemap.xml`, `robots.txt`. The app resolves data and strings from the
  project root through `import.meta.url` (works at `/`, `/en/` and under `/tripcost/`); `document.title`
  follows the language; old `?lang=` links are handled as above; analytics are prepared but not yet live (D-141).
  README rewritten to lead with Tursum, a Norwegian example, a phone image and the live link; the generated
  source table folded behind a link (adjust `sources.mjs`).
- Done when: all three pages work at localhost root and under a simulated `/tripcost/` path; old links
  (car, `pc`, route, `lang`) open the same trip; HTML validates; tests green. Local.
- T8 note: the template must keep `#mini` as `<button type="button" class="mini" id="mini" inert>` and
  `#result` with `tabindex="-1"` (`tests/group.test.js` reads `index.html`); old links also carry `basis=wear`.

**T9 Result (2026-12-21): done, local.**
- Pages (e14b3af): `scripts/pages.mjs` writes `index.html` (nb), `en/index.html`, `es/index.html`, `sitemap.xml`
  and `robots.txt` from `scripts/page.template.html` + `src/i18n` (new keys `page.title`, `page.description`,
  `page.noscript`; `app.name` = Tursum). Each page: `<html lang>`, title with Norway/tolls/ferries ("Bilturkalkulator
  med bom, ferje og slitasje i Norge | Tursum", "Norway road trip cost calculator: tolls, ferries, fuel | Tursum",
  "Coste de un viaje en coche por Noruega: peajes y ferris | Tursum"), description, h1, intro, no-script text,
  self-canonical `https://tursum.no/`, `/en/`, `/es/`, hreflang nb/en/es + x-default → `/en/`, OG per language
  (`og:locale`, alternates, image). robots leaves `src/`, `data/`, `vendor/` open (rendering needs them) and
  names the sitemap. Only the root page has the `?lang=en|es` redirect (query and hash kept). The settings
  button has its name in the HTML (html-validate). App: `src/ui/paths.js` (`ROOT` from `import.meta.url`,
  `asset()`, `pagePath()`, `siteName()`); every data/strings fetch goes through it (`app.js`, `route.js`,
  `format.js`, `src/route/data.js`). `pickLang` = the page's `<html lang>`; `setLang` stores only an explicit
  pick; the address follows the language (`writeUrl`/`shareUrl` use `pagePath`); `document.title =
  t('page.title')`; `#lang-hint`: the visitor's language (stored pick, else browser) when it is not the page's,
  a real link (query kept, its own `lang`), a plain click switches in place. Card site = `siteName()`; download
  `tursum-<km>km.png`. `src/ui/count.js`: the counter, off (`COUNTER = null`), wired at boot and for `route`,
  `plate`, `share`/`share-group`. Links keep writing `lang` (`carOfQuery` reads it for pre-D-135 links).
- Previews (c11f1ab): `scripts/og.html?lang=` draws the card from the strings; `og.png` (nb), `og-en.png`,
  `og-es.png` (1200×630). Router and `src/ui/CLAUDE.md` point to the generator (e879291).
- README (e684961): leads with Tursum, the live link (github.io until T11), the three languages, the
  Stavanger–Bergen example for four (785 kr, 196 kr each; 913/228 with wear; T8's tested case) and a phone image
  `docs/img/tursum-phone-nb.png`; the source table is now a count and a link to `docs/SOURCES.md#source-registry`
  (`sources.mjs` `readmeBlock`); the layout table names the generator.
- Checks: `tests/pages.test.js` (12: fresh files; per-page tags and lengths; canonical/hreflang/OG; root-relative
  assets and T8's `#mini`/`#result` contract in all three; the `?lang=` redirect run on 5 URLs incl. `/tripcost/`
  and `index.html`; sitemap/robots; no page-relative fetch, no `location.pathname` in app.js; paths.js; the name
  and download name; the counter sends no query, place or unknown event; the preview images' size);
  `tests/carname.test.js` reads all three pages and the template. `node --test`: 662 tests, 657 pass, 0 fail,
  5 todo. Probes unchanged (Stavanger–Bergen difference 0; 67.20/100.80; manual 437.84/4.38). html-validate
  (recommended) clean on the three pages; `sitemap.xml` parses. Browser (playwright-core; the pre-T9 tree served
  at the root as the reference; this tree at the root and under a simulated `/tripcost/` via a symlink):
  `/`, `/en/`, `/es/` at both bases boot with no error or 404, right language, title and h1; six old links
  (reference car en, es and nb; a picked Golf; a `pc` Yaris hybrid; Stavanger–Bergen for 4 with `basis=wear`)
  land on `/`, `/en/` or `/es/` (`/tripcost/…`) with the same result panel text as before T9; the menu switch
  nb → es moves the address to `/es/?lang=es&…` (`/tripcost/es/`), title and `lang` follow, a reload stays;
  the hint ("English" on `/` for an en browser, "Norsk" on `/en/` for nb) switches in place; the share link
  is `…/tripcost/en/?lang=en&…`. axe clean and no overflow at es 320 dark (with hint), nb 390, en 768 dark,
  nb 1280, es 320.
- Decisions: **D-151 proposed** (the pages, the path sets the language, old links, root-relative loading, the
  name, internal ids stay, the counter off), **D-152 proposed** (the repo stays `tripcost` for launch).
- Risks: the pages' canonical, hreflang, `og:url` and `og:image` name `https://tursum.no/`, which does not
  serve yet: pushed before T11's DNS, link previews from github.io show no image and search engines see a
  canonical they cannot fetch. Daniel either holds the T9 push until the DNS is set, or pushes and does T11's
  owner steps soon after. A visitor who used English at the old root now lands on Bokmål at `/` (an old
  `?lang=en` link still goes to `/en/`; a bare visit shows the "English" hint). The counter's GoatCounter
  parameters (`p`, `r`, `e`) are from memory: T11 checks them against GoatCounter's documentation before turning
  it on. The language switch rewrites the address but not the `<head>` (canonical, description stay the
  first page's until a reload; only crawlers read them, and they load each page fresh). The phone image is the
  reference car (an old link); it is not named on the page (D-068) and the README already named it.
- Next: T10 (Guide pages). Note for T10: extend `scripts/pages.mjs` (`renderAll`, the sitemap and hreflang
  sets) rather than a second generator; the calculator page has no footer yet, so a link from it to the
  guides needs a place (DESIGN.md).

**T10 Guide pages (D-140)**
- Three Norwegian pages with English versions: "Hva koster det å kjøre fra Stavanger til Bergen?" (both ferries,
  driven km, tariff date, what a tag changes), "Hvordan dele utgifter på biltur?" (the two per-person amounts,
  why the driver counts, a group message), "Hva koster en elbiltur om vinteren?" (home vs fast charging). Figures
  are built from recorded fixtures and the model, dated, regenerated by the generator, and open the calculator with
  public endpoints only. Use the brief's search themes where they read naturally.
- Done when: pages build, link to and from the calculator, sit in the sitemap and hreflang sets; figures match the
  model test. Local.

**T10 Result (2026-12-21): done, local.**
- Pages (f6c4c38, d050947): six guide pages written by the same `scripts/pages.mjs` (T9's note: no second
  generator) from `scripts/guide.template.html` and `scripts/guides/`: `figures.mjs` replays the recorded
  reference routes (`tests/fixtures/routes/`, via `tests/helpers/trace-fixture.js`) through the app's own
  path (planTrip → fillValues → receipt, `tripEnergy`), `content.mjs` holds the words (Bokmål and English)
  and formats with `src/ui/format.js`. Paths: `/guide/stavanger-bergen/` + `/en/guide/stavanger-bergen/`,
  `/guide/dele-utgifter-biltur/` + `/en/guide/split-car-trip-costs/`, `/guide/elbil-vinter/` +
  `/en/guide/ev-winter-trip/`. All figures are for one fixed departure, `GUIDE_DEP` = Tue 2026-12-08 11:00
  (the model tests' trip), shown on every page with the ferry price periods, the Bergen table's period, the
  SSB fuel month and the electricity sources' dates; "text last updated" = `UPDATED` (2026-12-21).
  - Stavanger–Bergen (reference car, "a 2006 diesel estate", never named): kr 913 one way (3.1× the pump's
    kr 297), the receipt, both ferries (Mortavika–Arsvågen kr 178 incl. a kr 74 toll share, Sandvikvåg–Halhjem
    kr 176; with tag 167.60/158.40) and their periods, 209.3 km route = 178.7 driven + 30.6 by ferry (kr 986
    if the sea counted as driving, the audit's A1), the four toll passings with clock time, rush and the
    60-minute "dearest passing" rule from the Bergen table, and the tag: kr 858 (−kr 55; 20 % on tolls,
    10 % on ferry fares outside the toll share).
  - Splitting: 4 people, kr 785 / kr 196 each in expenses, kr 913 / kr 228 with tyres and wear (T8's tested
    case), why the driver counts (kr 262 each if only the 3 passengers paid), fixed costs left out, and the
    group message = the app's own `shareText`, with a copy button (`src/ui/guide.js`; falls back to
    selecting the text).
  - EV in winter: Tesla Model Y 2024 (the selector's first version, `bev-378kW-mpv-533km`, 16.9 kWh/100 km,
    battery 90.1 kWh), Oslo–Trondheim 492.5 km driven, electricity only: summer kr 160 (433 km on home power,
    60 km fast), winter kr 317 (336 + 157 km); home kr 94 both seasons; one assumption at a time: fast
    charging at its low/high (kr 244 / kr 354), home power without support (kr 378), leaving at 80 %
    (kr 407), all at home (kr 138), all fast (kr 701); diesel estate's fuel for comparison kr 819.
  - Each guide: CTA into the calculator in its language with city centres only (`?lang=…&from=…&to=…`,
    plus `passengers=4` or the EV's `car/yr/v`), today's departure; a methods section linking
    `docs/METHODS.md` and `docs/ASSUMPTIONS.md` on GitHub; a footer with the calculator and the other guides;
    the other language's version in the header. Head: self-canonical, nb/en/x-default (→ en) hreflang,
    `og:type` article with the language's preview image, a schema.org Article.
  - Calculator pages: a "Guides" footer (i18n `footer.guides`) in the controls' column; the Spanish page lists
    the English guides ("Guías (en inglés)", `lang`/`hreflang` en). `sitemap.xml` lists the six guides with
    `lastmod` and their pairs. The weekly refresh runs `node scripts/pages.mjs` before its tests and commits
    `guide/` and `en/guide/` with the data.
- Checks: `tests/guides.test.js` (7: the figures equal the model test's 913/858/785/196/228/262, the audit's
  986, both ferries priced inside their periods; EV consistency; the pages show the figures as the calculator
  formats them; the group message equals `shareText`; dated, canonical, hreflang, OG, JSON-LD, methods link;
  every relative link on the 9 pages resolves to a file; guide links open `/` or `/en/` with public places
  only, no `dep`/`pc`; the footer links in nb/en/es); `tests/pages.test.js` sitemap test extended;
  `tests/carname.test.js` reads the guides, their template and words. `node --test`: 669 tests, 664 pass,
  0 fail, 5 todo. Probes unchanged (67.20/100.80; manual 437.84/4.38). html-validate (recommended) clean on
  the six guides (an English title was cut to fit 70 characters); the calculator pages still report the
  `<noscript>` paragraph's inline style (there before T10). Browser (playwright-core + axe-core, outside
  services blocked): the six guides at 320 dark, 390 light, 768 dark, 1280 light: no console error or 404,
  no overflow, no table scrolls, axe clean; the copy button puts exactly the quoted message on the clipboard
  and says "Kopiert"; the header link goes to the other version; the Stavanger–Bergen CTA opens the
  calculator with Stavanger → Bergen and the reference car ("Referansebil: stasjonsvogn med diesel, 2006"),
  the EV CTA opens `/en/` with "Tesla Model Y, 2024" and Oslo → Trondheim; the calculator footer at es 320,
  nb 390 (above the mini bar: last link bottom 580 px, bar top 621 px) and en 1280, axe clean, no overflow,
  a footer link opens its guide.
- Decisions: **D-153 proposed** (the guides, their paths and languages, figures computed at one dated
  departure, the cars, the EV guide prices electricity only, the links, the footer), Daniel to confirm.
- Risks: (1) The guides show December 2026 prices on a site that launches later; they say so, and moving
  `GUIDE_DEP` (with `DEP` in `tests/receipt.test.js`) re-dates them. (2) Pre-existing, now shared with the
  guides: when the refresh replaces the 2026 AutoPASS or Bergen periods with 2027's, a trip on 2026-12-08 may
  price differently or not at all; then `tests/receipt.test.js` (and `tests/guides.test.js`) fail and the
  refresh commits nothing, which would hold back the 2027 ferry prices. Check this before or at the first
  2027 refresh (T2's handling of past periods). (3) The EV guide picks a named car by a rule (RDW's most
  registered version, Dutch registrations, not Norwegian); Daniel may prefer another. (4) The English guide
  slugs differ from the Norwegian ones by design; the hreflang pairs tie them. (5) The guides' `og:image` is
  the calculator's preview card (no guide-specific image). (6) The guide texts are mine: Daniel should read
  the Bokmål for tone before launch.
- Next: T11 (Domain cutover). Note for T11: the guides live under the same domain; check
  `https://tursum.no/guide/stavanger-bergen/` and `/en/guide/…` serve, and that the submitted sitemap lists
  them; `guide.js` counts their page views once `COUNTER` is set.

**T11 Domain cutover (live)**
- Owner (Daniel): DNS at the registrar (apex A/AAAA to GitHub Pages, `www` CNAME); GitHub verified domain;
  set the custom domain in Pages; Enforce HTTPS; a Search Console domain property (DNS TXT); a GoatCounter account (D-141).
- T9 note: set `COUNTER` in `src/ui/count.js` (after checking GoatCounter's `/count` parameters); `SITE` in
  `scripts/pages.mjs` is already `https://tursum.no/`; the card's site name comes from the root's host by itself.
- Claude: the `CNAME` file; `ALLOWED_ORIGINS` gains `https://tursum.no` and `https://www.tursum.no` (keep
  github.io during the move); Daniel runs `wrangler deploy` or approves Claude running it; client ids and user agents
  renamed; turn the counter on; GitHub description, homepage and topics (with Daniel's OK, `gh repo edit`).
- Done when (live): `https://tursum.no/`, `/en/` and `/es/` serve over HTTPS; `www` redirects; old
  `ssangulo.github.io/tripcost/?…` links land on the same trip at tursum.no (path and query kept: check this,
  since it's GitHub's redirect); a plate lookup works from tursum.no; OG previews show Tursum; the sitemap is submitted;
  the counter records paths without queries.

**T11 Result (2026-12-21): Claude's local part done; live part blocked on Daniel's owner steps.**
- State found: the 56 local commits (T1–T10) not pushed; `tursum.no` has nameservers (infohost) but no A,
  AAAA, CNAME or TXT records; Pages has no custom domain (`cname: null`, legacy branch build from `main`).
  So none of the live checks could run.
- Done: client ids and user agents say Tursum (b3ab874: Valhalla `id`, Entur `ET-Client-Name`, NVDB
  `X-Client`, builders and recorders); GoatCounter's `/count` parameters checked against its docs
  (goatcounter.com/help/pixel, /help/events, count.js): `p`, `e=true`, `r` and `rnd` are right, an event
  name must not start with `/` (ours don't), count.js itself uses `sendBeacon`; the counter now skips
  localhost and private hosts as count.js does (`isLocal`, tested). Daniel then made the GoatCounter site
  `tursum` (dashboard https://tursum.goatcounter.com): `COUNTER` = `https://tursum.goatcounter.com/count`
  (6e0d0a0; GoatCounter's own `<script … count.js>` snippet is not used: it would send the title and the
  query, where the trip lives). Browser check (playwright, local server): no counter request from
  `localhost` or `127.0.0.1`; on a public host name (`tursum.test` mapped to the local server, requests
  intercepted and blocked, nothing recorded) a trip link sends exactly `p=/en/` and the `route` event.
  Proxy `ALLOWED_ORIGINS` adds `https://tursum.no` and `https://www.tursum.no` (75c8364),
  **deployed** with Daniel's OK (worker version 08e713a7): a preflight from tursum.no and www answers
  204 with the origin echoed (after ~20 s of propagation), github.io still answers. GitHub description and
  topics set with Daniel's OK (`gh repo edit`); homepage left empty until the site serves. A test (d7a5322) checks a
  future `CNAME` names `tursum.no`.
- Changed from the plan: Claude does **not** commit `CNAME` (D-154 proposed): pushed before the DNS, it
  would redirect every github.io link to a name that does not resolve. Daniel's Pages setting writes it.
- Checks: `node --test` 671 tests, 666 pass, 0 fail, 5 todo; probes unchanged (67.20/100.80; manual
  437.84/4.38).
- Decisions: **D-154 proposed** (above), Daniel to confirm.
- Owner steps, in this order (Daniel). Values checked against docs.github.com ("Managing a custom domain",
  "Verifying your custom domain") and Google's Search Console help on 2026-12-21; GitHub asks for the
  domain to be verified before the site's DNS points at it (so nobody else can claim it):
  1. GitHub verified domain: profile picture → Settings → Pages (account settings, not the repo's) →
     "Add a domain" → `tursum.no`; GitHub shows a TXT record (`_github-pages-challenge-Ssangulo`, a value
     to copy); add it at infohost; wait, then "Continue verifying" → "Verify". Keep the record forever.
  2. Search Console: search.google.com/search-console → Add property → **Domain** → `tursum.no`; it
     shows a TXT value `google-site-verification=…` for the apex (`@`/blank) at infohost; Verify (can
     take hours). Keep the record.
  3. At infohost (DNS for tursum.no): four A records on the apex `@` → `185.199.108.153`,
     `185.199.109.153`, `185.199.110.153`, `185.199.111.153`; four AAAA → `2606:50c0:8000::153`,
     `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`; `www` CNAME →
     `ssangulo.github.io.` (no `/tripcost`). No other A/AAAA on `@`, no wildcard `*` record.
  4. Wait until `dig +short tursum.no` shows the four 185.199.x.153 addresses (minutes, up to 24 h).
  5. Push T1–T11 from GitHub Desktop.
  6. Repo Ssangulo/tripcost → Settings → Pages → Custom domain `tursum.no` → Save (GitHub commits `CNAME`;
     pull it in GitHub Desktop). When the DNS check is green and the certificate is issued (up to 24 h;
     if it hangs for long: Remove, type it again, Save), tick "Enforce HTTPS".
  GoatCounter (the visitor counter, D-141): done, site code `tursum`.
- Later the same day: Daniel did owner steps 1–3; checked at Infodesk's nameserver (`ns1.infohost.no`; the
  registrar is Infodesk AS per Norid) and publicly: four A, four AAAA, `www` CNAME → `ssangulo.github.io.`,
  the GitHub and Google TXT records, no wildcard; `http://tursum.no` reaches GitHub (404 until step 6).
  Claude pushed T1–T11 on Daniel's request (`9102ffc..c1e6b86`, fetch first: nothing upstream); Pages
  rebuilt, github.io serves Tursum. The new Test workflow failed: GitHub's latest Node 20 writes Norwegian
  money as "913 kr", the server's 20.17.0 as "kr 913", so the built guide pages and their tests disagreed.
  Fixed by pinning Node 20.17.0 in Test and Refresh (1ca293b). Risk (pre-existing): the calculator formats
  money with the browser's own locale data, so a newer browser shows "913 kr" while the static guides say
  "kr 913"; making `format.js` place the symbol itself would settle it (a wording choice for Daniel).
- Next (resume T11 after owner steps 1–6): pull `CNAME`; README line 5 and the router's live URL → `https://tursum.no/`; `gh repo edit --homepage`;
  the live checks under "Done when", including `/guide/stavanger-bergen/` and `/en/guide/…`, a plate lookup
  from tursum.no, OG previews, old `ssangulo.github.io/tripcost/?…` links (path and query kept);
  Daniel submits `https://tursum.no/sitemap.xml` in Search Console.

**T11 Result, resumed (2026-12-21, ~22:00–22:15 UTC): live checks done; three owner items left.**
- State found: Daniel did owner steps 1–6; GitHub's `Create CNAME` (b36b0f2, `tursum.no`) pulled (local commits
  rebased on it). Pages API: `cname: tursum.no`, `protected_domain_state: verified`, certificate `approved` for
  `tursum.no` and `www.tursum.no` (expires 2027-03-21), **`https_enforced: false`**. DNS: four A, four AAAA,
  `www` CNAME → `ssangulo.github.io.`.
- Done: README (line 5) and the router's live URL → `https://tursum.no/` (a55c92b); `gh repo edit --homepage
  https://tursum.no/` (prompt's request; description and topics unchanged).
- Live checks (curl and playwright-core on the live site):
  - `https://tursum.no/`, `/en/`, `/es/`, `sitemap.xml`, `robots.txt`, `og.png`, `og-en.png`, `og-es.png` → 200 over HTTPS;
    all six guide pages (`/guide/stavanger-bergen/`, `/en/guide/stavanger-bergen/`, `dele-utgifter-biltur`,
    `split-car-trip-costs`, `elbil-vinter`, `ev-winter-trip`) → 200; the sitemap lists the 3 pages and 6 guides.
  - `https://www.tursum.no/` → 301 `https://tursum.no/`; `http://www.tursum.no/en/` → 301 `http://tursum.no/en/`.
  - **`http://tursum.no/` → 200 (no HTTPS redirect): Enforce HTTPS is off.** Daniel ticks it himself (asked, he chose to).
  - Old links: `ssangulo.github.io/tripcost/?km=137&car=passat` → 301 `http://tursum.no/?km=137&car=passat`,
    `/tripcost/en/?…` and `/tripcost/guide/…` likewise, path and query kept. For the first ~10 min after the CNAME
    build the root and `/en/` still served the old page from GitHub's CDN (max-age 600, query ignored in the cache key);
    then they redirected. In the browser `…/tripcost/?lang=en&distanceKm=300` lands on `tursum.no/en/` with 300 km,
    `…/tripcost/es/?distanceKm=250&passengers=3` on `/es/` with 250 km and 3 people.
  - Titles, canonical, `og:url`, `og:image` and `og:site_name` say Tursum at tursum.no on the three pages and the
    guides (guides use the calculator's card, T10 risk 5).
  - Plate lookup from the live page (`/en/`, plate `ZZ99999`): the proxy answers 404 with
    `access-control-allow-origin: https://tursum.no`, the page shows "No car found with that plate" (so the
    request is not blocked; a real plate's hit is Daniel's to try with his own car).
  - Counter: the live `/en/?distanceKm=137&people=2` sent `count?p=/en/` and `count?p=plate&e=true` only,
    no query (this check recorded one page view and one `plate` event in the `tursum` dashboard; the old-link check blocked the counter).
- Not pushed: 3e0e141 (Node 20.17.0 pin), c825f30, a55c92b and this Result. The live **Test workflow fails** on `Create CNAME`
  (money "913 kr" vs "kr 913" in the guide tests) until 3e0e141 is pushed.
- Checks: `node --test` 671 tests, 666 pass, 0 fail, 5 todo.
- Decisions: none new; D-154 still proposed.
- Owner items left for T11 (Daniel): (a) ~~Enforce HTTPS~~ done by Claude; (b) ~~push~~ done (Test stays red, see
  below); (c) ~~sitemap~~ submitted by Daniel the same evening. Optional: look up your own plate on tursum.no.
- Next (resume T11 after (a)–(c), short): check `http://tursum.no/…` and old github.io links → 301 to
  `https://tursum.no/…` with path and query; `https_enforced: true`; Test green on `main`; sitemap shows as
  submitted (Daniel says so); then mark T11 done and hand off to T12.
- Later (~22:15 UTC), on Daniel's request: Claude pushed the 4 commits (`b36b0f2..8c915e2`, fetch first: nothing
  upstream) and turned on Enforce HTTPS (`gh api -X PUT …/pages -F https_enforced=true` → `true`). Now
  `http://tursum.no/…` and `http://www.tursum.no/…` → 301 `https://tursum.no/…` (query kept); old github.io links
  → 301 `http://tursum.no/…` → 301 `https://…` (2 hops, path and query kept, ends 200).
- **Test is still red on `main` (8c915e2), and the Node pin was the wrong diagnosis.** CI ran Node 20.17.0, the
  server's version, and still wrote "913 kr". The cause is ICU data, not Node: the server's conda Node is linked to
  ICU 73.1 ("kr 913"); GitHub's official binary bundles a newer ICU, as do browsers: Chromium 129 writes
  `Intl.NumberFormat('nb-NO', NOK)` as **"913 kr"**. So live visitors see "913 kr" in the calculator and "kr 913" on
  the guide pages and in their group message (built on the server). Fix (a wording choice for Daniel): `format.js`
  places the symbol itself, the same everywhere (CLDR's current Bokmål is "913 kr"), then rebuild the pages; the
  Node pin and its comment in `test.yml`/`refresh-data.yml` can then go. Until then every push shows a red Test run.

**T11 Result, closed (2026-12-21, ~22:20–22:35 UTC): money wording fixed, Test green, T11 done.**
- Daniel chose **"913 kr"** (the form browsers and current CLDR write for Bokmål).
- Done: `src/ui/format.js` places the symbol itself (4e6b5ac): the number keeps the locale's grouping, decimal
  sign and minus (`num`), the narrow symbol (`kr`, `€`, from a small table) goes after it with a no-break space in
  Bokmål and Spanish ("913 kr", "1 913 kr", "913 €") and before it in English ("kr 913", "€913"); `moneyRange`
  carries one symbol ("1 054–1 787 kr"); `currencySymbol` reads the same table. The app, share text, card and the
  guide pages all go through `money`, so they agree whatever the ICU. Guide pages rebuilt (`node scripts/pages.mjs`:
  the three Bokmål guides change, the English ones and the three app pages do not). New `tests/format.test.js`
  (exact strings in nb/en/es, NOK and EUR; it passes on the server's ICU 73, which itself writes "kr 913").
  The Node 20.17.0 pin and its comment are gone from `test.yml` and `refresh-data.yml` (`node-version: 20`, ba1567c).
- Decisions: **D-155 proposed** (the wording and the fixed placement), Daniel to confirm.
- Checks: `node --test` 675 tests, 670 pass, 0 fail, 5 todo. Browser (Chromium 129, local server, reference car
  via an old `?lang=` link, 137 km, after the headline's count-up): nb and es "326 kr", "228 kr", "1,66 kr/km"; en
  "kr 326", "kr 1.66/km"; EUR nb/es "31 €", "0,156 €/km", en "€31", "€0.156/km"; built guides nb "913 kr", en "kr 913".
- Pushed with Daniel's OK (`8c915e2..ba1567c`, 4 commits, fetch first: nothing upstream; this Result's docs commit is not pushed). **Test green on
  `main`** (run 50913269615, GitHub's Node 20.20.2: 675 / 670 pass / 0 fail / 5 todo); Pages deployed. Live:
  `https://tursum.no/guide/stavanger-bergen/`, `/guide/dele-utgifter-biltur/` and `/guide/elbil-vinter/` write money
  only as "N kr" (42, 29 and 29 amounts, none "kr N"); `/en/guide/…` write "kr 913"; the live `format.js` is the new one.
- Remaining risk: GitHub warns that Node 20 actions are deprecated (forced onto Node 24); `actions/checkout@v4` and
  `setup-node@v4` will need a bump some day (not a T11 item). Still open from earlier: D-136, D-142 to D-155 to confirm.
- **T11 is done.** Next: T12 (Ferry departures, part 1).

**T12 Ferry departures, part 1: show them**
- From the route's ferry legs (quay ids/NSR from `crossings.json`), ask Entur's journey planner for the next
  departures after the estimated arrival at the quay; show 2–3 departures and the expected wait, with
  clear states for no timetable, a stale timetable or uncertainty. No effect on prices yet. Read Rutepris's
  `beregning.md`/`begrensninger.md` first.
- Done when: recorded Entur fixtures drive tests; the UI states work; Live: a real lookup from tursum.no (CORS, client name).

Result (2026-12-22): done, pushed the same day.
- **What changed.** "Ferry departures" under the route cards: for each ferry of the selected route the estimated
  time at the quay, the next 3 car ferries and the wait. `src/route/departures.js` (lookup),
  `src/model/route/departures.js` (reads it), `ferryStops`/`ferryLines` in `src/ui/routeview.js`, `paintFerries` in
  `src/ui/route.js`; `priceFerries` crossings carry `quays` (stop ids in the direction sailed).
- **States.** Finding, departures, none within 24 h, no timetable, failed with "Try again"; notes for a stale answer, a
  time passed, over 14 days ahead, and an earlier ferry's wait not counted.
- **Checked.** `tests/route-departures.test.js` on recorded answers, full suite green. Browser: en/nb/es, 320, 390
  and 1280 px, one dark run, way-back tab, retry; no overflow, axe clean on the block. Real lookups from a page
  served locally under the origin `https://tursum.no` worked (CORS and client name). On the deployed site: see T13's Result.
- **Decisions.** D-158 confirmed by Daniel 2026-12-22, with a tiny "Entur" footnote under the departures; A-56.
- **For T13.** Each departure already carries `arrive`, so the real crossing time can replace the router's. Take
  out `ferry.notCounted` and the `after-ferry` note once the wait is counted. Lookups run after the trace, for the selected
  route only; prices of the other cards need a rule (their waits are unknown until looked up).
- **Risks.** Entur only knows the published timetable (Moss–Horten on 2027-08-10 has none yet: "no timetable"); 44 of 796 crossings lack a stop id
  at one end or both; a full ferry or queue is not known.

**T13 Ferry departures, part 2: the wait shifts the timeline**
- The wait moves later arrival times: time-dependent tolls after the ferry, connections, arrival and a
  return that leaves on arrival (D-047). Say clearly when the wait is an estimate.
- Done when: tests show a rush-hour toll change caused by a wait; the receipt explains it. Local.

Result (2026-12-22): done, pushed the same day.
- **What changed.** Known waits move every later time: tolls, the next ferry, the arrival, a way back on arrival; a
  ferry is priced on the day it sails. `withWaits` in `src/model/route/departures.js`, applied by `reprice` in
  `src/route/plan.js`; `askFerries` in `src/ui/route.js` asks for both directions' selected routes in turn;
  `waitEffect`, `waitLine` and `cardTime` in `src/ui/routeview.js`.
- **What the user sees.** "kr 32 more in tolls because of the ferry times (about 19 min waiting, an estimate)." under
  Tolls in the receipt; "4 h 24 min incl. about 19 min ferry wait" or "+ ferry wait" on the cards; each wait in the
  passings list; the block says the wait is an estimate, and names a ferry whose wait is not counted.
- **Checked.** `node --test`: 695 tests, 690 pass, 0 fail, 5 todo. `tests/route-ferry-wait.test.js`: Stavanger–Bergen left at
  10:24, 102 → 134 kr, from two newly recorded Entur answers. Browser (recorded routes): en/nb/es, 320, 390 and 1280 px,
  one dark run, no overflow; return on arrival, failed lookup and retry, second ferry without a timetable, tolls typed over;
  one run with real Entur answers gave the same figures. axe: one finding, `aria-prohibited-attr` on the map's From/To
  pins, code this phase did not touch; not fixed. **Live** (after the push, 5bc484d; Test green): Stavanger–Bergen
  left at 10:24 on tursum.no/en/ got both ferries from Entur (200, no CORS error) and "4 h 3 min incl. about 3 min ferry wait".
- **Decisions.** D-159 confirmed by Daniel 2026-12-22; A-56 updated.
- **Risks.** The total can change a second or two after the route appears, when the timetable answers, and a link opened
  later uses the timetable of that moment. Unselected cards leave their waits out until opened ("+ ferry wait"). No
  boarding margin or queue (A-56).

**T14 Evidence and closeout (2–4 weeks after T11)**
- Search Console indexing, non-brand impressions and clicks by page; counter paths and events; the audit's
  pilot (10 organisers: EV and diesel, an AutoPASS user, a ferry route; aim for 7 who finish and 3 who share).
  Decide on L1/L2. Write the closeout: what's verified and what the owner still has to do.

**Later, only if justified (not launch work)**
- **L1 Compare two cars on one trip** (recommended first): the model is pure, so it's two `compute` runs and one
  receipt view, a stronger point of difference.
- **L2 Fastest/cheapest/compromise routes** (Rutepris-style): only if T14 shows people asking for it; it
  multiplies routing calls on a free server (D-030) and pricing combinations.

**Owner prep any time (none of this moves the site):** check access at the registrar; add the GitHub verified-domain TXT;
add the Search Console domain TXT; follow up on the AutoPASS permission (D-033).

## Session protocol (every phase)

1. Read `CLAUDE.md`, this file's Context, Decisions and your phase, and only the files the phase names.
2. Do only that phase. Commit after each logical change (no push; Daniel pushes).
3. Verify: `node --test`; a browser check for UI; live checks only where the phase says so. Every
   local job runs under the CPU cap in `CLAUDE.md` → Run (`nice -n 19 taskset -c 88-95`, 8 cores).
4. Hand off: under the phase, add a dated "Result" with what changed, checks and results, decisions (and
   their status), remaining risks, blockers and the next action; update `Status:`/`Next:` at the top; revise later
   phases if the evidence changed. Finish the reply with one fenced block that holds the exact prompt to
   paste after `/clear`: a resume prompt for this phase if unfinished, or the next ready phase's prompt.
   After T14: a verified closeout and the owner actions still open.

## Starter prompts

Each one is pasted alone after `/clear`. `<ID>` and the title are the only parts that change:

```
Tursum launch, phase <ID> (<title>). Read CLAUDE.md, then docs/TURSUM_PLAN.md: Context, Decisions, Inputs and phase <ID>, and only the files it names. Do only phase <ID>. Verify it as the phase says, then follow the plan's Session protocol: update the plan with a dated Result and Status/Next, and end with one fenced block holding the exact prompt to paste after /clear (resume this phase or start the next ready one), with the instruction to repeat this handoff. Do not start the next phase.
```

Phase titles: T1 Ferry prices from AutoPASS's JSON · T2 A data refresh that keeps the last good data ·
T3 Sailing is not driving · T4 One toll clock across both legs · T5 One receipt for every output · T6 Failures,
loading and private sharing · T7 Phone-first layout · T8 The group receipt · T9 The Tursum name and the three
language pages · T10 Guide pages · T11 Domain cutover · T12 Ferry departures, part 1 · T13 Ferry departures, part 2 · T14 Evidence and closeout.

## Verification (whole project)

- After every phase: `node --test` green; the probes (`tripcost-checks.mjs`) show the fixed findings
  (after T3 `current == roadOnlyPlusFees`; after T4 the immediate return = 67.20 kr).
- Before T11: a full local QA pass (phones at 320, 390 and 768 px, axe, old links, all three languages).
- After T11: the live checks listed in T11; after T14: the closeout.
