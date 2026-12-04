# Design

Read this before touching the UI. Tokens live in `src/ui/tokens.css`; components in `src/ui/app.css`.

## Principles
- **The number is the product.** One bold thing per screen: the trip cost. Everything else stays quiet.
- **Monochrome interface, colour only for data.** UI chrome is the Radix *slate* grey scale plus ink.
  The four data colours belong to the cost components (fuel, tyres, wear, extras) and appear only in
  the breakdown bar, the receipt and the swatch next to each control group, so colour = "this
  input feeds that slice".
- **Controls are instruments, not form boxes.** Each value is a large, inline-editable number with a
  custom track underneath: drag, type, or use the arrow keys (Shift for ×10). A notch marks the car's
  default; a reset button appears when you leave it; a badge says where the value comes from.
- **Every value shows its basis.** Badge (Your figure / Official / Assumption / Placeholder) plus
  a collapsible source note. Estimates use a dashed outline, measured values a solid fill.
- Avoid the generic AI-page look: no gradient hero, no all-caps eyebrows, no fade-up on scroll,
  no identical card grid. (Anthropic frontend-design skill, see below.)

## Tokens
| role | light | dark | source |
|---|---|---|---|
| page | `#f9f9fb` | `#111113` | Radix slate-2 / slate-1 dark |
| panel | `#ffffff` | `#18191b` | white / Radix slate-2 dark |
| ink | `#1c2024` | `#edeef0` | Radix slate-12 |
| muted text | `#60646c` | `#b0b4ba` | Radix slate-11 |
| fuel | `#257de0` | `#338ced` | validated categorical slot 1 |
| tyres | `#f47230` | `#e76624` | slot 2 |
| wear | `#00b894` | `#00a888` | slot 3 |
| extras | `#f2a600` | `#d28e05` | slot 4 |

The four data colours were checked with a colour-blindness validator against both panel surfaces
(worst adjacent CVD ΔE 11.8 light / 11.1 dark, target ≥ 8). Three sit below 3:1 contrast on white,
so the bar is never the only carrier: the receipt list underneath names every slice with its amount.

Type: Inter (variable, self-hosted, OFL), tabular figures wherever numbers align.
Motion: 160 ms, Open Props ease-3; none under `prefers-reduced-motion`.

## Layout
Desktop: controls left, sticky result panel right. Mobile: result first, controls below, and a
compact total bar slides up from the bottom once the result scrolls away.

## Tooling for Claude
Install Anthropic's official frontend-design skill in Claude Code (Daniel's call):
`/plugin marketplace add anthropics/claude-plugins-official` then
`/plugin install frontend-design@claude-plugins-official`.
For reference designs, VoltAgent/awesome-design-md (MIT) has DESIGN.md files of well-known products. Use it for
inspiration only, never to copy a brand.
