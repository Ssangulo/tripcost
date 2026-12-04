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
  dot-joined meta strings: the panel uses labelled figures (Distance, Per person, Likely range).
- **Receipt.** Components are listed like a receipt with dotted leaders; rows at zero fade.
- **No method/sources text in the interface.** Formulas live in `docs/METHODS.md`, defaults and
  sources in the generated `docs/SOURCES.md`, assumptions in `docs/ASSUMPTIONS.md` (D-025).

- **Share card** (D-027): the same pump display, redrawn at 1200×630 on a canvas
  (`src/ui/card.js`), so the shared image looks like the product. The link-preview card (`og.png`)
  carries no numbers, because it is shown for every link.
- **Currency** (D-026): NOK/EUR sits beside the language switch. Codes, not symbols, because "kr" is
  also SEK/DKK. The panel states the rate and its date whenever EUR is shown.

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
panel all four clear 3:1 contrast, and the receipt names each slice anyway.

Type scale (minor third from 15.5px): 12.5 / 13.5 / 15.5 / 18 / 22 / 30, h1 34–48, hero 64–92.
Radius: 6 (controls), 10 (boxes), 18 (only the result panel). Motion: 160 ms, Open Props
ease-3; one count-up on the hero when it changes; nothing under `prefers-reduced-motion`.

## Layout
Desktop: title and controls on the left (max 640px), result panel sticky on the right, starting at
the top. Under 960px: title, then result, then controls; a compact total slides up from the bottom
once the panel scrolls away.

## Design log (what was tried)
- v1 (2026-12-04): Inter + slate, white result card with shadow, numbered groups 01–06, middle-dot
  meta line, "fuel alone is…" note at the bottom, method + sources section on the page.
  Read as a generic SaaS calculator. Replaced by v2 above.
