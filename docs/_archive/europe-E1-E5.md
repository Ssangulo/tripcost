# Routes across Europe + visible fuel price: plan

Planned 2026-12-11 (research verified live that day). Decisions: D-094 to D-098, logged phase by
phase in `docs/DECISIONS.md`. Pending work: `docs/BACKLOG.md` B-08 (Europe), B-09 (fuel price update).
Each phase is its own session; agents when Plan Mode finds them useful (D-093).

Status (2026-12-11): E1 done (D-094). The base map shows at Trondheim, zoomed out, when its strip
scrolls into view; the pan limit covers Europe. Zoom is 3, or 2.5 on the phone strip; the plan's
4 / 3.3 showed only central Scandinavia. Checked in the browser (desktop + 390 px, light + dark):
first view, Oslo–Bergen fit, shared `from`/`to` link. Seen, not caused by E1: one Valhalla
`/trace_attributes` call returns 400 on Oslo–Bergen (it was there before E1; the gantry check
degrades as designed).
E2 done (D-095): the fuel price is a plain number field ("Diesel price") under the car line,
outside "Use my own numbers", with its badge, reset and source; the box's changed count, reset and
link-opening now cover only what is inside it. The unit shows the currency symbol like every other
field (kr/L, €/L), not the code. Checked in the browser (en/nb/es, light/dark, desktop + 390 px):
visible on first load, editing changes the result, a `fuelPrice` link restores it without opening
the box, EUR⇄NOK round trips leave the stored value unchanged.
E3 done (D-096, A-33): Photon (`src/route/photon.js`) runs beside Kartverket; the country list and
box live in `data/countries/europe.json`; places abroad show their country in the page language
("Seville, Spain"). Photon is asked from 3 characters, times out at 4 s, and rests 60 s after a
429; its failure leaves Norwegian search intact. Foreign towns show as "Town"/"By"/"Ciudad".
Checked in the browser (en/nb/es, light/dark, desktop + 390 px): Sevilla, Hamburg, Bergen and
"Kongens gate 1 Trondheim" rank as planned; Trondheim–Hamburg (1,422 km) plans with one `/route`
request (one way), Rødby–Puttgarden shows "price unknown", and a shared link restores it.
E4 done (D-097, D-098). Long trips: one FOSSGIS OSRM request (`src/route/osrm.js`) gives up to 2
sketches, each cut every ≤ 1,300 km of road (never on a ferry), each piece routed by Valhalla with a
heading on both sides of the cut, joined by `stitchTrips`; "Planning a long route… 3/8" meanwhile.
The E3 trace 400s were FOSSGIS's 16,000-point trace limit (error 153), not distance: traces now go
only to the route's runs inside Norway (`data/countries/no-land-border.json`, built by
`scripts/build-no-border.mjs` from Natural Earth; neighbours' land + Baltic box + Swedish
Skagerrak/Kattegat waters, added after the Uddevalla bridge read as Norway), ≤ 15,000 points each.
Foreign tolls: one "Tolls outside Norway: not included" line, "price unknown". The plan's midpoint
rule was refined (D-098): a border-crossing toll maneuver counts only if no Norwegian toll explains
it (Oslo→Gothenburg is one 288 km maneuver flagged by Oslo's tolls). Receipt
`trondheim-madrid --trace`: 327 kr Norwegian tolls (= Trondheim–Oslo), the foreign line from the
Øresund bridge, 3,707 km vs OSRM 3,708 km. Browser (en/nb, light/dark, desktop + 390 px):
Trondheim–Madrid with progress, 2 routes out and 2 back; a pin dragged in Germany is named by
Photon ("Yachthafen Münsterdorf, Germany"); Oslo–Bergen as before; no console errors from our code.
E5 done: A-25 rewritten (tolls, ferries and fuel price abroad; added to the A-index with A-26/27),
METHODS "Long trips: split and stitched" + "Norway test", B-08 (later work + two small fixes),
`src/route/CLAUDE.md` rules for Photon/OSRM. Sources: Photon, OSRM and Natural Earth were already
registered; attribution unchanged (all three use OSM data, already credited, or are public domain).
E4's open items: (1) Kartverket reverse abroad → B-08 small fix; (2) partial-trace timing → A-19
+ B-08; (3) Svinesund gantry: the bridge's toll ended 2021-03-15 (regjeringen.no), so the gantry is
on `IGNORED_GANTRIES` (source registered); Trondheim–Madrid/Hamburg now show 0 unidentified;
(4) alternatives shorter than their sketch → METHODS (expected).
Next: none. **Plan done and archived:** Daniel checked E1–E5 live (2026-12-11); moved to
`docs/_archive/`. Remaining Europe work: `docs/BACKLOG.md` B-08 (later).

## Handoff rule (every session)
1. Read `CLAUDE.md`, then this file: only "Status/Next", "Findings", and your phase's section.
2. Do the phase. Each phase ends with `node --test` green plus the browser checks in its "Done when".
3. Log the phase's decision in `docs/DECISIONS.md` (`confirmed`, citing Daniel's 2026-12-11 answers)
   and update the matching "Decided by Daniel" line in `CLAUDE.md` if the phase changes one.
4. Update `Status:`/`Next:` above (date, what landed, anything left open), commit (Daniel pushes).
5. End the session by printing a short prompt for the next fresh session, in this form:
   > Continue `docs/EUROPE_PLAN.md`: phase E<n> (<title>). Read `CLAUDE.md`, then the plan's
   > Status/Next, "Findings" and the E<n> section only. <one line on anything open from E<n-1>.>

## Context
Before this plan the route planner only worked inside Norway: the geocoder is Kartverket
(Norway-only data), the map's pan limit stops at 53.5°N / −3°E, and the map is a grey placeholder
until From/To is set. Daniel wants routes **anywhere in Europe**. Tolls and ferries stay priced only
in Norway (foreign tolls are a later backlog item). He also wants the base map shown on first load,
at Trondheim, zoomed out. Separately, the fuel price must be easy to find and edit (today it sits
inside the closed "Use my own numbers" box).

## Findings (checked live, 2026-12-11)
- **No server storage needed.** Routing, tiles and geocoding are public services called from the
  browser. The repo grows by about 1–3 MB (border polygons, fixtures). Self-hosting Valhalla for
  Europe (~30 GB OSM extract, ~50+ GB tiles, plus a public HTTPS endpoint) is not needed.
- **OpenFreeMap tiles** are planet-wide (`tiles.openfreemap.org/planet`); only our pan limit
  (`src/ui/map.js` `MAX_BOUNDS`) blocks Europe.
- **FOSSGIS Valhalla** (`valhalla1.openstreetmap.de`) has a planet graph, but refuses any request
  whose summed straight-line distance is over **1,500 km** (error 154, already mapped to `too-far`
  in `src/route/http.js`). Via points count toward the same total.
  - Trondheim–Hamburg works: 0.7 s, 413 kB, `toll` and `ferry` flags per maneuver; the
    Rødby–Puttgarden ferry is a type-28 maneuver.
  - Trondheim–Madrid is refused.
  - `admin_crossings` is not enabled on that server, so country per maneuver needs our own test.
- **FOSSGIS OSRM** (`https://routing.openstreetmap.de/routed-car/route/v1/driving/…`, same operator
  and terms, 1 req/s, CORS, no key) routes Trondheim–Madrid: 3,708 km, 2 alternatives, 2.9 s,
  1.7 MB with `steps=true`. It returns **no toll classes** (tested on Paris–Lyon, where Valhalla
  says `has_toll`), so it serves only as a sketch of the route. Step `mode` gives ferries.
- **Photon** (`https://photon.komoot.io/api`, `/reverse`): CORS (`*`), no key, fair use ("extensive
  usage will be throttled or banned"), made for search-as-you-type. It supports `bbox`, `lat/lon`
  bias and `lang` (default/en/de/fr), and every hit carries a `countrycode`. "Sevilla" → Seville ES
  city among the top 2. Nominatim forbids autocomplete (D-048).
- **What the code does abroad today** (see `src/route/CLAUDE.md` for the folder):
  - `normalize.js` reads only ferry maneuvers; maneuver `toll` flags are ignored.
  - Tolls come from NVDB stations (Norway) plus OSM `toll_gantry` nodes from the trace, which is
    not limited to Norway. So foreign gantries would show as D-046 warnings, and toll booths
    (péage) add a silent 0.
  - Unmatched ferries already become `no-matching-crossing` → price unknown (`ferries.js`,
    `index.js` `complete:false`). That is the right behaviour for foreign ferries.
  - `encodePlace`/`decodePlace` in `routeview.js` have no country limit; typed coordinates already
    work anywhere.
  - Each plan sends 2 `/route` calls + up to 6 `/trace_attributes` calls through the 1 req/s queue.
    A 3,500 km trace might time out (`valhalla.js` 15 s, no retry) and degrades to
    `gantryCheck:'unavailable'`.
  - Tests that encode Norway-only behaviour:
    - `tests/route-geocode.test.js` "parsePlaces drops foreign exonyms" (keep it);
    - `tests/mapstyle.test.js:20` exact attribution string;
    - the data tests' `inNorway` boxes (data only, unaffected).

## Daniel's answers (2026-12-11)
- Long trips: **auto-split**. An OSRM sketch, cut into pieces each routed by Valhalla and joined.
  This amends D-030.
- Foreign tolls: **one line "Tolls outside Norway: not included", tagged "price unknown"**, so the
  card's toll total carries the tag (as D-053).
- Fuel price: **always visible and editable**, outside "Use my own numbers". This amends D-066.
- Daily automatic fuel price: wanted, but a **future** task (B-09), not in E1–E5.

## Phases

### E1. Base map by default (small)
- `src/ui/map.js`:
  - replace the `NORWAY` fit with named constants: `center: [10.395, 63.43]` (Trondheim) and a zoom
    of about 4 (about 3.3 on the narrow phone strip), so Scandinavia and northern Europe show;
  - widen `MAX_BOUNDS` to Europe, about `[[-32, 27], [50, 75]]`.
  These are UI view constants, not model values; give each a comment.
- `src/ui/route.js`:
  - create the map when the map strip first scrolls into view (IntersectionObserver, falling back
    to `requestIdleCallback`), not on From/To. Reuse `ensureMap()` / `importMap()`.
  - This loads MapLibre and tiles only; the route data stays lazy (D-049).
  - `route.map.idle` text is then only seen while loading; `unavailable` stays as is.
- Decision **D-094** (default map view, Europe pan limit).
- **Done when:**
  - `node --test` is green;
  - in the browser, the first load shows the map at Trondheim, light and dark, on desktop and on a
    phone-width strip;
  - planning Oslo–Bergen still fits the route;
  - the shared-link load (a `from`/`to` URL) still works.

### E2. Fuel price always visible (small)
- Today: the fuel price is inside the closed "Use my own numbers" box (`src/ui/app.js:14`
  `BOX_GROUPS`, D-066).
- Move it out as a plain number field in the main column, right under the car block. Units: NOK/L,
  or EUR/L when the display is EUR (D-026).
  - It keeps its source-kind tag (official, national average).
  - Its default comes from `data/countries/no.json` (never hardcoded).
  - Consumption stays in the box.
- The URL key and "changed value" logic stay unchanged (D-081); if the box still lists the fuel
  group, its closed-box legend must not double-count the price. Add en/nb/es labels.
- Decision **D-095** (amends D-066); update the D-066 line in `CLAUDE.md`.
- **Done when:**
  - `node --test` is green;
  - in the browser, the field is visible on first load and editing it changes the result;
  - a link with a changed price restores it;
  - the EUR display converts the price both ways without drift.

### E3. Places across Europe (geocoding)
- New `src/route/photon.js`, shaped like the Kartverket client: injected `fetchImpl`, AbortSignal,
  coordinates rounded to 5 decimals.
  - Search: `/api?q=&limit=&lang=&bbox=`, with location bias at the map centre or Trondheim.
  - Reverse: `/reverse?lat=&lon=`.
  - `parsePhoton()` maps hits onto the existing result shape (`kind`, `type`, `label`, `lat`,
    `lon`): `place=city|town|village` → settlement; house or street → address; the rest → other.
    The label adds the country name.
- **Country filter, data-driven** (D-048 "easy to widen"): new `data/countries/europe.json` holds
  the allow-list of ISO codes and the Europe bbox, with a source line.
  - Allowed: EU27 + IS, LI, CH, GB, AL, BA, ME, MK, RS, XK, AD, MC, SM, VA, UA, MD.
  - Left out: RU and BY.
  - A Photon hit outside the list is dropped.
  - Photon `NO` hits are dropped too: Kartverket covers Norway better.
- `src/route/geocode.js`: `search()` runs Kartverket + Photon in parallel and merges them with the
  existing `rankResults` rules: exact match, then settlements, addresses, others.
  - On a tie Norway comes first, so "Bergen" gives Bergen NO before Bergen NL.
  - The foreign-exonym drop in `parsePlaces` stays.
  - Reverse geocoding (pin drag): Kartverket first, then Photon when it finds nothing.
  - Photon failing or throttled must never break Norwegian search.
- Fixtures: `scripts/record-photon.mjs` (1 request per 1.5 s) records Sevilla, Bergen, Hamburg,
  "Rue de Rivoli 1 Paris" and one reverse lookup into `tests/fixtures/geocode/photon/`.
- Tests: parse; filter (non-Europe and NO dropped); merge order; country in the label; Photon error
  → Norway-only results.
- Decision **D-096** (Europe-wide places; widens D-048 and the "Places" line in `CLAUDE.md`).
- **Done when:**
  - `node --test` is green;
  - in the browser, "Sevilla", "Hamburg", "Bergen" and "Kongens gate 1 Trondheim" rank sensibly;
  - Trondheim–Hamburg plans (one Valhalla request, under the cap), and its Rødby–Puttgarden ferry
    shows "price unknown".

### E4. Long routes (auto-split) and pricing abroad
- **Norway test:** new `data/countries/no-land-border.json` holds the Sweden, Finland and Russia
  polygons from Natural Earth 1:10m (public domain), simplified and cut to the Norway box. A
  script in `scripts/` builds it.
  - `inNorway(p)` in `src/model/route/geo.js` = inside the Norway box (about 57.9–71.5°N,
    4–31.5°E) and not inside those polygons.
  - Sea near the coast counts as Norway, so coastal roads are safe.
- **Splitting** (`src/route/plan.js`, new `src/route/osrm.js`):
  - Straight-line From→To ≤ 1,400 km: unchanged path.
  - Above that: one OSRM request (`alternatives=1`, `steps=true`, `geometries=polyline6`) gives up
    to 2 sketches.
  - Each sketch is cut every ≤ 1,300 km of straight line, at a vertex on a non-ferry step, with the
    bearing at that vertex.
  - Each piece is one Valhalla `/route` (`alternates: 0`), with `heading` + `heading_tolerance` on
    both sides of a cut, so there is no U-turn at the seam.
  - A sketch whose piece fails is dropped. If all fail, the existing `too-far` error shows.
  - All calls go through the existing 1 req/s queue (D-030): about 1 + 2×3 per direction.
  - The return trip is split on its own (D-035).
- **Stitching** (`src/model/route/normalize.js`): a pure `stitchTrips(trips)` joins:
  - shapes, shifting the maneuver shape indices;
  - maneuvers;
  - summaries (sums; `has_toll`/`has_ferry` OR'd).
  Pricing then sees one ordinary trip.
- **Trace only in Norway** (`plan.js`, `trace.js`): `/trace_attributes` is sent only for the shape
  runs inside Norway. Long traces stay small and foreign gantries drop out, so D-046 stays
  Norwegian. A route that never enters Norway sends no trace.
- **Foreign tolls** (`tolls.js` + `index.js`):
  - `normalize.js` keeps the maneuver `toll` flag.
  - Toll maneuvers whose midpoint is not `inNorway` give one item
    `{kind:'toll-abroad', price:null, flag:'price-unknown'}`.
  - That item sets `complete:false`, so the card total carries the tag (D-050/D-053).
  - Norwegian tolls are unchanged.
- **UI** (`src/ui/route.js`, `routeview.js`): a progress line on long trips ("Planning a long
  route… 3/7"), the new card line, and en/nb/es keys.
- Fixtures: the `scripts/record-*.mjs` scripts gain Trondheim–Hamburg (single request) and
  Trondheim–Madrid (OSRM + pieces), trimmed to the fields used.
- Tests:
  - split points: ≤ 1,300 km, never on a ferry;
  - stitch indices;
  - `inNorway` on Oslo, Svinesund on both sides, Kiruna, Haparanda and Kirkenes;
  - the foreign-toll line + tag;
  - a short route is unchanged.
- Decisions **D-097** (long trips: OSRM sketch + Valhalla pieces, amends D-030; update the
  "Routing" line in `CLAUDE.md`) and **D-098** (foreign tolls: line + "price unknown" tag).
- **Done when:**
  - `node --test` is green;
  - `node scripts/route-receipt.mjs <trondheim-madrid> --trace` shows the Norwegian tolls as on a
    Trondheim–Svinesund run, plus "Tolls outside Norway" with its tag, and total km within ~2% of
    OSRM's;
  - in the browser, Trondheim–Madrid plans with a progress line, 2 alternatives and the way back;
  - a pin dragged in Germany gets a Photon label;
  - Oslo–Bergen is unchanged.

### E5. Docs and sources (final pass)
- `data/sources.json`: add Photon (OSM data, ODbL, fair use), FOSSGIS OSRM and Natural Earth;
  then run `node scripts/sources.mjs` (README block + `docs/SOURCES.md`).
  - Attribution: change `src/ui/mapstyle.js:16` and `tests/mapstyle.test.js:20` only if a new
    source's terms ask for it; OSM is already credited.
- `docs/ASSUMPTIONS.md` A-25: foreign tolls and ferries are not priced. One fuel price (the
  Norwegian SSB average) covers the whole trip, which errs low or high abroad.
- `docs/METHODS.md`: splitting, stitching, Norway test.
- `docs/BACKLOG.md` B-08: foreign tolls and vignettes per country; fuel price per country; a "via
  stop" input; self-hosted routing if FOSSGIS limits bite.
- `src/route/CLAUDE.md`: add Photon/OSRM to "Rules".
- Close this plan: Status "done"; move it to `docs/_archive/` once Daniel has checked it live.

## Critical files
`src/ui/map.js`, `src/ui/route.js`, `src/ui/routeview.js`, `src/ui/app.js`,
`src/route/geocode.js`, `src/route/plan.js`, `src/route/valhalla.js`, `src/route/http.js`,
new `src/route/photon.js` + `src/route/osrm.js`,
`src/model/route/{normalize,tolls,index,geo,trace}.js`, `data/countries/`, `data/sources.json`,
`src/i18n/{en,nb,es}.json`, `docs/DECISIONS.md`, `CLAUDE.md`.
