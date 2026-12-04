# Methods

How every number on the page is computed. The code is `src/model/cost.js` (pure functions, tested
in `tests/model.test.js`). Sources for every default are in the data files (`data/`) and shown on
the page under "How it's calculated".

## Trip cost (marginal: what the trip adds), D-008

```
km            = distance × (2 if return trip else 1)
fuel/km       = consumption [L/100 km] ÷ 100 × fuel price [per L]
tyres/km      = price per set ÷ km per set
wear/km       = Σ items (parts + labour hours × rate) ÷ interval km       (when a wear table exists)
              = parts/km + labour h per 1000 km × rate ÷ 1000            (Phase 1 interim, D-021)
rate          = DIY rate if "I do the work myself" else workshop rate     (D-007)
trip cost     = km × (fuel/km + tyres/km + wear/km) + tolls + ferries + parking
per person    = trip cost ÷ people sharing
```

## Including ownership (shown beside, never added into the headline), D-008

```
ownership/km  = (insurance + depreciation + other fixed costs) per year ÷ km per year
with ownership = trip cost + km × ownership/km
```

## Range, D-012 / D-018

Only inputs whose default is an Assumption or Placeholder have bounds (`low`/`high` in the data).
The model is evaluated at every corner of those bounds (2^n combinations, n ≤ 5), and the lowest
and highest totals are shown. If the user moves such an input, its bounds keep the same relative
spread around the new value.

## Source kinds

| kind | meaning |
|---|---|
| owner | Daniel's own figure |
| official | a public statistic (e.g. SSB) with link and date |
| assumption | a reasoned value not yet confirmed; has low/high |
| placeholder | a stand-in to be replaced by a proper estimate; has low/high |
| missing | not provided yet (counts as 0 and says so) |
| example | an illustration of the input, e.g. the default trip distance |

`tests/model.test.js` fails if any number in `data/` lacks a source, or an estimate lacks bounds.

## Assumptions and limitations

All of them, with their impact and how to replace each, are in `docs/ASSUMPTIONS.md`.
