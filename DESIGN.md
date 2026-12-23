# Design

Read this before touching the UI. Tokens: `src/ui/tokens.css`. Components: `src/ui/app.css`.
Claude Code has Anthropic's `frontend-design` plugin installed; use it for design work.

## Brief
- **Subject:** the true cost of a car trip, versus what the fuel pump shows.
- **Audience:** practical car owners (first: a DIY Passat owner in Norway; later: anyone, NO + ES).
- **Primary job:** set a trip, see the real cost, see exactly what it is made of and where every
  number comes from.

## Direction (2026-12-04, D-024)
- **The thesis is the hero.** One dark "pump display" panel holds the result: the trip cost in
  large condensed figures, then the line that makes the point: "1.7× what you pay at the pump
  (kr 777)". This panel is the one bold element; everything else is quiet.
- **Road-signage type.** Barlow is a grotesk drawn from public road signage, the subject's own
  vernacular. It is also the family Daniel's Passat health report uses, so his tools share a voice.
  Barlow for text, Barlow Semi Condensed 600 for figures. Tabular figures wherever numbers align
  (verified: digit widths equal with `tabular-nums`).
- **Colour only for data.** UI chrome is the Radix slate scale plus ink. The four component colours
  (fuel, tyres, wear, tolls/ferries/parking) appear only in the bar, the receipt and the group
  swatches, so colour means "this group feeds that slice". The panel uses the dark-surface steps.
- **Every value shows its basis on demand.** Each slider's badge (Your figure / Official /
  Assumption / Placeholder, dashed for estimates) is a button that opens its source. Inputs that are
  only examples (distance, tolls) carry no badge, notch or source.
- **Structure only where it means something.** No step numbers (the groups are not a sequence), no
  dot-joined meta strings: the panel uses labelled figures (Distance, Per person).
- **Receipt.** Components are listed like a receipt with dotted leaders; rows at zero fade by colour
  (text in the panel's faint step, swatch and leader at 45 %), never by opacity, so they stay 4.5:1. A tag
  (typical, estimate pending) sits beside its name and drops under it only when the line is full;
  the swatch stays on the name's first line. The
  energy row names what it holds ("Fuel", "Electricity", "Fuel & electricity"); for an electric car
  or a plug-in its sub-rows (fuel, electricity at home, fast charging) carry the litres or kWh in
  the per-km column, so the receipt shows the split the charging model made (D-130).
- **No method/sources text in the interface.** Formulas live in `docs/METHODS.md`, defaults and
  sources in the generated `docs/SOURCES.md`, assumptions in `docs/ASSUMPTIONS.md` (D-025).

- **Share card** (D-027): the same pump display, redrawn at 1200×630 on a canvas
  (`src/ui/card.js`), so the shared image looks like the product, the logo 44 px high at the top. The link-preview card (`og.png`)
  carries no numbers, because it is shown for every link.
- **Currency** (D-026): NOK/EUR sits in the settings menu with the language. Codes, not symbols,
  because "kr" is also SEK/DKK. The panel states the rate and its date whenever EUR is shown.
- **Header** (T7, D-149): the whole logo at every width; on the right one quiet settings
  button (sliders glyph, then the language code and currency, e.g. "NB | NOK", so it says what is set).
  It opens a panel under it (page surface, 10 px radius, hairline ring and a soft shadow) with three
  labelled segmented rows: language by its own name, Bokmål first; currency; theme as Auto / Light /
  Dark with their glyphs. Languages show only in this box, never as a link beside it (D-170). Escape, a click or focus outside close it; a pick keeps focus on the new
  choice.
- **Logo** (D-168): a T with a winding road cut into it, and the name drawn as artwork, never set in Barlow. One source,
  `src/ui/logo.js`; always whole and in its own 378:100 shape, 30 px high, 24 px up to 640 px wide. Ink on the page, light on
  the dark cards; never a data colour. A link to the GitHub repo, same tab, the ink fading slightly on hover; on guide
  pages it goes to the calculator. Back brings the trip back. The link's name is hidden text, the artwork is silent.
- **Start over** (D-161): a labelled button left of the settings (circular arrow, then "Start over"), same
  40 px sunken shape but in ink, so it is found at once. No confirm step: Back brings the trip back. On
  phones the words stay while they fit; the glyph alone under 380 px.
- **Share** (T7): the panel's one light fill, a 40 px pill top right ("Share", glyph first), so it is
  the one action that reads at once; it stays at the top because the sticky panel's foot can sit
  below a laptop screen.
- **Group receipt** (T8, D-139, D-150): with 2+ people the heading reads "Each person pays", a
  two-way switch sits under it at panel scale (a full-width segmented control on a 8 % white track, the
  chosen side in panel ink with dark text, 40 px tall, labels wrap balanced), then the per-person hero
  and "4 people, including the driver" in panel-muted. The bar and receipt hold the basis's lines; the
  total row reads "To share" and keeps its name on one line (the rate wraps); the other basis is one
  muted sentence under the receipt. No thesis ratio for a group. Ownership folds under a quiet
  "Ownership" summary with a chevron (44 px target), the same fold as the passings. In the share
  dialog "Copy to group chat" comes first and is the primary button. The card leads with the
  per-person amount, "Expenses only:" bold before "kr 785 to share between 4 people, including the
  driver", the other basis in the meta line; the thesis and meta lines shrink (34→22 px, 24→17 px) to
  fit rather than run off the card.
- **Mini bar** (T8, A16): a button. Solo: the total and its rate; a group: "Per person", the amount
  and the basis. A chevron at its end points where the panel is (down while it is below, up once it is
  above); a tap scrolls to the panel and moves focus to it (smooth unless reduced motion). Off screen
  it is `inert`.

## Route planner (R3)
Markup + class contract: `docs/_archive/route-R0-R3.md` "Phase R3 plan". Styles: the "Route planner (R3)"
section of `app.css`. The pump panel stays the one bold element; the route block is page chrome.
- **Map = the page, flattened.** A quiet grey base one step darker than the page, water a muted
  grey-blue, parks and woods barely tinted. Ordered by lightness so every route class survives any
  colour-vision deficiency: selected route (ink, white casing) > ferry legs (slate blue, dashed) >
  alternatives (mid grey) > water > land. No hue for roads; colour on the map is data only.
- **Markers are the receipt in miniature.** Toll pills: page surface, extras swatch, Barlow 600
  tabular price. Uncertain = dashed outline and muted text (the badge vocabulary); charged 0 (hour
  rule, free) = faded. Ferries: same pill with a ferry glyph. "Possible toll" = small dashed "?" disc.
  From/To pins are the only round solid marks: hollow ink ring = From, filled ink dot = To; the
  same marks sit inside the From/To fields, so field and pin read as one thing. 44 px drag grip.
- **Fields.** 44 px, white (dark: `#18191b`) on the page, 9 px radius like the segmented controls,
  ink border + ring on focus. From/To side by side with the swap (⇄) between; under 560 px stacked
  with the swap (⇅) at the right. Tick box = the switch's language (ink when on), 44 px row.
- **Route cards** are radio cards: hairline border, selected = 2 px ink border on the white surface
  with a filled radio mark. Total in Barlow Semi Condensed 22 px tabular, top right; muted while
  times are refining. Tolls/Ferries sums carry the extras swatch (they feed that slice). The
  selected route's items fold under the cards (T7), outside the radio cards: "Tolls and ferries on
  Route n (k)", closed by default, staying open across a switch of route; open, a receipt: time,
  name, tag, dotted leader, price on the right. Long names wrap at word ends, a tag or note drops a
  line first, a wrapped price stays right. Times, notes and uncounted rows in muted (faint read
  3.9:1). With no car a card shows its Tolls/Ferries sums and no total (D-136).
- **Tags** (D-050): the receipt's dashed tag redrawn for the page; "price unknown" a step stronger
  (ink text), because that number is left out of the sum.
- **Messages** use no colour: info = sunken fill; warn = dashed border + "!" ring; error = solid
  border + filled "!" disc.
- **Map box.** 340 px (260 px under 960 px), 10 px radius. Before a route: the bare base with a faint
  dot grid and one line of direction. No WebGL (T7): the box becomes one sunken line of muted text
  ("The map can't be shown on this device. The routes below still work."), no height of its own; the
  cards and the passings are the working list. Phones get an expand button; full screen is a fixed overlay
  that clears the safe areas and locks page scroll. MapLibre's attribution is one small quiet line
  (D-034), its controls redrawn on the marker surface.
- **Receipt sub-rows** (D-062): Tolls / Ferries / Parking indented under extras, smaller and muted,
  no swatch. **"From route" badge:** solid outline, ink text (computed, not a default).

| map token | light | dark | contrast against |
|---|---|---|---|
| `--map-bg` | `#eceef1` | `#18191c` | |
| `--map-water` | `#cbd5df` | `#1d2835` | bg 1.28 / 1.18 (texture, not information) |
| `--map-park` / `--map-wood` | `#e2e7e1` / `#dbe1da` | `#1a1e1b` / `#1b201c` | |
| `--map-building` / `--map-boundary` | `#e1e3e8` / `#b9bbc6` | `#202125` / `#4a4f57` | |
| `--map-road-minor` / `-major` / `-motorway` | `#fafbfc` / `#ffffff` / `#ffffff` | `#232529` / `#2b2e33` / `#363a41` | |
| `--map-road-casing` | `#d6d8df` | `#111113` | |
| `--map-label` / `--map-label-halo` | `#60646c` / `#eceef1` | `#8e929b` / `#18191c` | bg 5.1 / 5.6 |
| `--map-route-sel` | `#1c2024` | `#edeef0` | bg 14.1 / 15.1; alt 4.8 / 4.1 |
| `--map-route-alt` | `#878a94` | `#6f747d` | bg 3.0 / 3.7; white road 3.5 |
| `--map-route-casing` | `#ffffff` | `#111113` | |
| `--map-ferry` | `#3e5f80` | `#8fa9c4` | water 4.5 / 6.1; bg 5.7 / 7.2 |

CIE L\* of the route classes, light: selected 12, ferry 39, alternative 58, water 85, land 94;
dark: selected 94, ferry 68, alternative 49, water 16, land 9 (≥ 18 L\* between classes, so they
stay apart under CVD). Marker text: ink on surface 16.4 / 13.6, muted 5.9 / 7.6. `--mk-surface`,
`--mk-line`, `--mk-shadow` are marker-only tokens.

## Car group and own-numbers box (CAR_PLAN W2, D-066 to D-077)
Page chrome, like the route block: the pump panel stays the one bold element.
- **Order:** Trip → Your car → Tolls, ferries & parking → "Use my own numbers". The car comes
  before the figures it sets; the trip's extras stay next to the trip.
- **Your car.** Plate field first; under it the make/model selector (D-128), folded away behind a
  quiet ink summary line, "No Norwegian plate? Choose make and model", with the "Advanced" chevron
  one step stronger (a way in, not a detail); open whenever a picked car is shown. Open: Make
  (combobox, the route fields' look: 44 px, page surface, ink focus; no pin mark), then Model | Year
  (narrow), then Version full width (its labels are long), indented 14 px to hang from the summary.
  The plate row and the selector share one measure (`--car-w`, 34rem), so their right edges line
  up. Version labels name the body only where two versions would otherwise read the same (D-133). Steps are disabled (sunken) until the step before is chosen; no step
  numbers. Only a pick in the Make list moves focus on: a native select fires `change` on every
  arrow key, so Tab moves on there. The Car group is never re-attached on a re-render (a moved
  select loses focus and type-ahead). Under it one sentence says whose figures these are, the car
  in ink 600: "Figures for a reference car: **diesel estate, 2006**" (built from i18n +
  `car.descriptor`, never `car.name`, D-068), or "Your car: **Tesla Model 3, 2023, electric**". A
  dashed note (the estimate vocabulary) says when a car's own figure is missing. The DIY switch
  sits in the own-numbers box, first under Wear & maintenance, above the rate it changes (D-167).
- **Electric choices** (D-130): Season (Summer | Winter) and, for a plug-in, "How often do you plug
  in?" (Daily | Sometimes | Rarely) are the header's segmented control at 36 px, label above, hint
  below, two-up on desktop. "I can charge at the destination" is a switch shown only with a return
  trip.
- **Prices** (D-095, D-129): the fuel price, the home electricity price and the fast-charging
  price (whichever the powertrain uses) sit under the car, side by side: the slider control
  without its track, so a plain number with its badge. The underline is always drawn (other
  values show it only on hover), because without a track nothing else says "edit me". The label
  names the fuel ("Diesel price"). Columns cap at 16rem, so a lone price keeps its badge beside it.
- **"Use my own numbers"** is a `<details>` with the group-title type and a chevron. Closed, its
  summary carries the result bar's legend in miniature: the fuel, tyres and wear swatches with
  their rate per km, so the box says what it holds and the colours keep meaning "feeds that
  slice". Open, the legend hides (the groups' own headers carry the rates). The "{n} changed"
  chip uses the ink "Changed" badge look; "Reset all" sits alone at the right, no intro (D-167), and is disabled
  at zero. A link carrying own numbers opens the box (D-081).
  For an electric car or a plug-in the box holds an "Electricity" group in the fuel colour (it feeds
  the same slice); charge levels read as whole per cent.
- **Ownership for a picked car** (D-077, D-163): the line says what the car loses in value a year (rounded
  to 1,000) and asks for insurance and km per year; no ownership amount until both are entered.
- **Plate field** (D-091, D-099): first in the Car group, live for everyone. One 44 px field in the
  route fields' look with a small drawn Norwegian flag inside on the left (the one non-data colour
  on the page, because Daniel asked for it), the plate in Barlow Semi Condensed 600, uppercase,
  slightly tracked (a plate's feel without a plate frame, see the W2 log), × back to the reference
  car, and a quiet "Look up" button beside. One status line under it: busy is muted text; a failed
  lookup is an error message and an unsupported car a warn message, in the route messages' look.
  A hit fills the car sentence, "Your car: **Volkswagen Passat 1.9, 2006, diesel**", and a 12.5 px
  muted credit line under it, "Vehicle data: Statens vegvesen" (D-100). Stand-in figures carry the
  receipt's dashed tag "estimate pending" on their row (wear, or fuel without an official figure).
- **No car yet** (D-135): the car sentence reads "No car chosen yet." with a hint under it. The
  result panel keeps its heading and puts one sentence where the total goes, "Choose your car to
  see what this trip costs." (display face, 30 px, balanced, max 16em), then the text button "Or
  enter your own numbers"; hero, bar, receipt, figures, ownership, rate line and Share are hidden.
  The phone mini bar stays down until there is a result (T7; it used to show "–"). An empty input shows an empty field with a "–" placeholder, its
  badge "Not provided"; receipt rows the user left empty carry the dashed tag "not entered".
- **A missing official figure** (D-134): the Car group's dashed note and the result panel both end
  with "Enter your figure", a text button (underlined ink, 600) that opens "Use my own numbers" at
  the input and focuses it. In the panel the note sits under the thesis, drawn as the receipt's
  dashed tag at panel scale (1 px dashed white 32 %, 10 px radius, ink text): it says what the gap
  does to the total ("Electricity is not counted …"), because the total is what people read.
- **Inside "Use my own numbers"** the groups sit one step down (18 px titles, 9 px swatch, tighter
  padding): they are the box's contents, not the page's sections.
- **Badges:** `estimate` and `typical` are dashed like assumption; `published` is solid like
  official; `owner` now reads "Owner's figure" (the reference car's owner, not the visitor).

- **Guide pages** (T10, D-140, D-153): a quiet reading page in the calculator's voice
  (`src/ui/guide.css`, tokens only). The header is the logo, a link home, and the other
  language's version as a muted link on the right. One column of 680 px: a small uppercase "Guide"
  kicker, the h1 in Barlow Semi Condensed, a lede at 22 px, then the date line in muted. The one bold
  element is the same dark pump-display panel, small (max 452 px, hero 56–76 px): a label, the amount,
  one line, one muted sub-line. Under it the way into the calculator: one ink pill with an arrow (44 px).
  Tables are the receipt (swatches in the four data colours, dotted rows, a 2 px ink rule over the total)
  or plain comparisons (hairline rows, tabular figures right-aligned, a total row only where it is one,
  scrolling inside its box if ever too wide). The group message sits in a sunken box with a left rule and
  an outlined "Copy" pill under it. The method note is muted with ink links; the footer lists the
  calculator and the guides (44 px rows), the current one muted. No settings menu: the theme follows the
  one saved by the calculator.
- **Calculator footer** (T10; hidden since D-169, `SHOW_GUIDES` in `scripts/pages.mjs`): under the layout, in the controls' column (the footer uses the layout's
  grid), a hairline, a small uppercase "Guides" label and the three guide titles as underlined 44 px
  links. On the Spanish page the English guides, the label "Guías (en inglés)" and `lang`/`hreflang` en.
  On phones it keeps clear of the mini bar.

## Tokens
| role | light | dark |
|---|---|---|
| page | `#f5f6f8` | `#111113` |
| ink | `#1c2024` | `#edeef0` |
| muted | `#60646c` | `#b0b4ba` |
| result panel | `#1c2024` | `#202226` |
| fuel / tyres / wear / extras (page) | `#257de0` `#f47230` `#00b894` `#f2a600` | `#338ced` `#e76624` `#00a888` `#d28e05` |
| same, inside the panel | `#338ced` `#e76624` `#00a888` `#d28e05` | same |

The data colours pass a colour-blindness check on every surface they sit on: white, `#1c2024`,
`#212327`, `#18191b`. The worst adjacent pair has CVD ΔE 11.1, against a target of ≥ 8. On the dark
panel all four clear 3:1 contrast, and the receipt names each slice anyway. The share printed in a
slice is ink `#111113` on every colour (5.5–6.8:1; white read 3.0–3.4:1, V9); each slice is a
focusable `img` with its label, inside the bar's labelled `group`.

Type scale (minor third from 15.5px): 12.5 / 13.5 / 15.5 / 18 / 22 / 30, h1 34–48, hero 64–92.
Radius: 6 (controls), 10 (boxes), 18 (only the result panel). Motion: 160 ms, Open Props
ease-3; one count-up on the hero when it changes; nothing under `prefers-reduced-motion` (the bar's
slices and the phone mini bar included since V9).

## Layout
Desktop: title and controls on the left (max 640px), result panel sticky on the right, starting at
the top. Under 960px (T7, D-149): title, the Trip group, then the result, then the Car group, the
fees and "Use my own numbers" (the groups are the grid's items; `order` places the panel). A compact
total slides up from the bottom whenever the panel is out of view, above or below, and stays down
before there is a result.

**Trip group order** (T7): From/To; Distance (typed, hint "No route? Type the distance here"; a
route fills it, badge "From route", the road/ferry split as its hint); Return trip; People; the car
row; then departure and return times, AutoPASS, the map, the cards and the passings. The **car row**
is a plain row between hairlines like the switch and stepper rows: "Car" muted over the car's name in
ink 600 ("Reference car: diesel estate, 2006", "Toyota Corolla, 2019"; "None chosen yet" muted), and
on the right an underlined text action with a chevron, "Choose car" or "Change", which focuses the
Car group's plate field. Measured: From starts at y = 331 px (366 in Spanish) at 320 × 568, 390 × 844
and 768 × 1024, first visit and old link alike (was 976 px at 390 on an old link).

## Design log (what was tried)
- v1 (2026-12-04): Inter + slate, white result card with shadow, numbered groups 01–06, middle-dot
  meta line, "fuel alone is…" note at the bottom, method + sources section on the page.
  Read as a generic SaaS calculator. Replaced by v2 above.
- W2 (2026-12-05): car group and own-numbers box. Considered a number-plate frame for the car
  name (road vernacular) but it competed with the pump panel and read as decoration; a plain
  sentence with the name in ink won.
- R3 (2026-12-05): route planner styled (map palette, markers, radio cards, tick box). Tried a
  graph-paper grid for the empty map: read as a chart, replaced by a faint dot grid. Hover-lift on
  cards left out (motion only answers an action).
- V6 (2026-12-16): make/model selector and electric controls. A two-way plate/model switch was
  considered and dropped: in Norway the plate is the fast path, so the selector folds under it.
  Moving focus to the next select on `change` broke keyboard use (arrow keys and type-ahead fire
  `change`), so only the combobox pick moves focus.
- V8 (2026-12-16): full design pass; D-024 kept. Fixed: a car without an official figure showed a
  low total with no word in the panel (D-134); a 17 px sideways scroll at 320 px in Spanish (a
  `max-content` summary in an implicit grid track: `.group-body` now has a `minmax(0, 1fr)` track);
  plate row and selector widths; the lone price's far-away badge; plate errors as plain text; flat
  groups inside the box; the phone receipt breaking "Wear & maintenance" mid-name; a slider focus
  ring at ~1.1:1 (now an ink ring with a page gap). Considered and left: collapsing a long
  selected-route list (the card is a radio, so a toggle inside it would be nested interactive, and
  the list is the receipt); a bolder panel (the pump display still carries the page).
- V9 (2026-12-16): release QA. axe-core (WCAG 2.1 AA) on the reference car, a BEV, a PHEV, a car with
  no official figure and a plate link, light and dark: fixed the bar's white share labels (ink now,
  Daniel's choice), zero rows faded by opacity (4.1:1), the panel's faint step (#7d828b, 4.2:1 →
  #8a8f98, 5.0:1), the grey "Advanced" summary (3.5:1 → muted), a labelled slice with no role, and the
  bar still sliding under reduced motion. Number fields show focus by their ink underline and sliders
  by the thumb ring (V8); both checked by keyboard.
- T7 (2026-12-21, Tursum audit A13–A15): phone-first order. The audit measured "Fra" at y ≈ 976 px
  under the example's receipt; with the result first, an old link's receipt fills a phone's first
  screen whatever the intro does, so the panel moved after Trip. Considered moving the whole Car group above the map:
  it would take the map out of Trip (D-052), so a car row in Trip links to the group instead. The
  passings list V8 left inside the card now folds under the cards (outside the radio, so no nested
  control). The share chip became the panel's one light pill, kept top right: the panel already reached
  y = 790 of an 800 px laptop screen, so a button at its foot would sit below it. axe found `--faint` text in the
  passings at 3.9:1 (no earlier axe run in the logs reported it); now muted.
- T8 (2026-12-21, D-150, A16): the group receipt. The sketch put "Kun utlegg / Med slitasje" above the
  amount; kept, in the panel's own segmented style rather than the settings menu's light one, since the
  dark panel is the one bold element. Considered keeping the thesis ratio for groups: with a
  per-person hero, "3.1× what you pay at the pump" compares the whole trip to the whole fuel bill and
  read as a second, competing headline, so a group drops it (solo keeps it). At 320 px in Spanish the
  total row broke "A / repartir"; its name is now on one line. The card's meta capitalised the basis
  after a comma; mid-line it now starts in lower case.
- T9 (2026-12-21, D-151, A17/A18): the language hint (removed 2026-12-23, D-170). Redirecting by browser language was ruled out
  (the plan: an explicit path wins), so a visitor whose language is not the page's sees that language's
  own name ("English", "Norsk", "Español") as one small muted underlined link left of the settings button,
  40 px tall like the button; a plain click switches in place. Tried "English?" with a question mark:
  Spanish needs "¿Español?" and the name alone already reads as an offer, so no mark. At 320 px in
  Spanish with the hint the header stays one line (72 px), no overflow.
