# Methods

How every number on the page is computed. The code is `src/model/cost.js` (pure functions, tested
in `tests/model.test.js`). Sources for every default are in the data files (`data/`) and shown on
the page under "How it's calculated".

## Trip cost (marginal: what the trip adds), D-008

```
km            = distance × (2 if return trip else 1)
fuel/km       = consumption [L/100 km] ÷ 100 × fuel price [per L]
tyres/km      = price per set ÷ km per set
wear/km       = parts/km + labour h per 1000 km × rate ÷ 1000
                where, from a complete component table (D-080):
                parts/km             = Σ km items parts ÷ interval km
                labour h per 1000 km = Σ km items labour hours ÷ interval km × 1000
                and until the table is complete: the interim placeholder values (D-021)
rate          = DIY rate if "I do the work myself" else workshop rate     (D-007)
trip cost     = km × (fuel/km + tyres/km + wear/km) + tolls + ferries + parking
per person    = trip cost ÷ people sharing
```

## Including ownership (shown beside, never added into the headline), D-008

```
ownership/km  = (insurance + depreciation + other fixed costs
                 + time-only service parts + time-only service hours × rate) per year ÷ km per year
time-only service per year = Σ time items (parts or hours) ÷ (interval months ÷ 12)        (D-075)
with ownership = trip cost + km × ownership/km
```

### Depreciation of a picked or looked-up car (D-163 to D-165, `src/model/depreciation.js`)

```
age              = this year − year first registered
value now        = Dutch list price as new (EUR) × nokPerEur[powertrain][age]
                   no list price: typical value[powertrain][mass band][age]
loss this year   = value now × (1 / keep[powertrain][age] − 1)
keep[age]        = share of the value left over the year that ends at that age; keep[0] from the new price
range            = loss × e^±√(value error² + ln(loss in a good or bad year ÷ average loss)²)
```

Curves: `data/depreciation.json`, built by `scripts/build-depreciation.mjs` from the November used-car guides
2014–2025 (statistics only, D-164); figures and accuracy in `docs/data-reports/depreciation.md`. The value level is
the newest guide's (A-57); the loss is the average over eleven pairs of guides, the same car a year apart, at the
guide's mileage of about 15,000 km a year (A-58). A looked-up car takes the list price of the same car in the catalogue.

## The receipt: one set of figures for every output (Tursum T5, D-147, `src/model/receipt.js`)

The hero, the receipt list, the mini bar, each route card, the share text and the PNG card all read
one `receipt(inputs, context)`, which calls `compute()` once; `src/ui/receiptview.js` only formats it.

```
expenses      = energy + tolls + ferries + parking                       (D-139 basis)
with wear     = trip cost (above)                                          (D-008 headline)
total         = the basis on the switch: a solo trip starts on with wear (D-008, D-156),
                a group on expenses (T8, D-150)
per person    = total ÷ people
rate per km driven = total ÷ km driven         (shown beside the total, "kr 4.38/km driven")
energy ratio  = total ÷ energy cost, only on with wear, when the energy cost is above 0 and nothing
                is missing (D-157)
```

- **The group receipt** (2+ people, T8, D-150): the amount per person on the switch's basis leads; the
  bar, the receipt list and the card hold that basis's lines only (expenses: energy and the fees); the
  other basis is one line, per person and in all. Ownership is never a basis and never shared.
- **The solo switch** (D-156, D-157): the same switch on a solo trip, starting on with wear; on expenses
  only the bar, the receipt and the card hold energy and fees, the other basis is one line ("With tyres
  and wear: kr 526."), the share text and card give both amounts, and there is no pump ratio.
- **Route tolls** come from the selected pair (`fillValues`, D-146), never each leg's own price.
- **Gaps.** A toll or ferry the route could not price is left out of the sum (never 0, D-033, D-053),
  and so are tolls abroad (D-098) and a missing official energy figure (D-134). The receipt counts them;
  every output then names the total "Partial sum" and says what is missing ("1 toll price missing").
  A route field the user typed over (D-054) replaces the route's figure, so that field's gaps (and, for
  the distance, the ferry km) no longer apply.
- **A return trip without its way back** (failed, or still being planned; T6, D-148, A-54): the way
  out's km count twice, its tolls and ferries once, and the gap reads "way back's tolls and ferries
  missing" or "way back still being planned". Typing over both tolls and ferries drops it.
- **Rates.** Each component row keeps its own per-km rate (energy, tyres, wear); the total row's rate
  is the total, fees included, over the km driven (not the running rate energy + tyres + wear, which
  left the fees out: audit A4).
- **Rounding.** Amounts are computed unrounded and formatted once, at display, to whole currency units
  (per-km rates to øre / 0.1 cent); every output formats the same number, so they agree to the krone.
  Rows are rounded one by one and may differ from the total by 1 in the last digit.

## Wear from a component table (D-013, D-080, `src/model/wear.js`)

A car's `wear.items` lists every scheduled job: parts cost, labour hours and an interval, each a
data node with its own source. An item with a km interval is a *km item* and counts in the trip
cost; an item due only by time (brake fluid, coolant) is a *time item* and counts in ownership
(D-075). Unplanned repairs are not items; they go to ownership as a yearly allowance (D-074, W6).

Because wear = Σ (parts + hours × rate) ÷ interval is linear in the rate, the table is summed into
the two wear inputs above; the DIY switch and the rate slider act on the summed hours exactly as
on the items (a test checks the two forms agree). The summary is only used when every item has
all its values; a partial table leaves the interim placeholder in place.

A summed value takes the weakest source kind of its inputs (owner, official, published, estimate,
typical, assumption, placeholder, missing: D-079). Its low end pairs every low price and hour
count with the longest interval, its high end the reverse.

### Where a table's values come from (D-086, D-087, D-090; reference car: CAR_PLAN W4)

- **Interval:** VW's schedule for the engine and model year, as restated by a dated source (a
  Gates interval table, Haynes' maintenance plan, a published VW interval list). The value is
  cited; the text is never copied.
- **Life of parts that wear out** (pads, discs, clutch + dual-mass flywheel, shock absorbers,
  glow plugs, serpentine belt, battery, wiper blades): VW gives none. The value is the middle of
  the ranges published by at least two parts makers or motoring bodies; low/high are the outer
  ends. Kind `estimate`.
- **Parts:** a mid-range brand at a Norwegian web shop, incl. VAT, for this exact car type
  (D-083). The low bound is a budget brand when one could be cited; the high bound would be the
  VW original part. Fluids are counted per litre used (oil 4.3 L, brake fluid 1.15 L), not per can.
- **Labour hours:** published workshop times for the job on this or a closely related car,
  value = the mean of the sources' midpoints, bounds = their spread (±25 % when there is one
  source). Kind `estimate`. The rate they are priced at is the user's labour rate, by default
  1,300 NOK/h, a general Norwegian estimate (A-30). A disc item's hours are only the time added on
  top of the pad job, so a disc change (which always includes pads) is not counted twice.
- **Not counted:** jobs left out on purpose are listed in `wear.notCounted` with the reason
  (lifetime fills, repairs, negligible items).

### A car without its own table: its archetype (EV_PLAN V5, D-071, D-122 to D-127, `src/model/archetype.js`)

A picked catalogue version or a looked-up plate gets the table of its archetype:
```
group = bev | phev | hev by powertrain, else petrol | diesel by fuel
band  = S < 1,150 kg ≤ M < 1,450 ≤ L < 1,800 ≤ XL   (kerb mass; none → the group's median band, A-47)
items = chassis.bands[band].items + powertrain.groups[group].bands[band].items   (sameAs followed)
brake km interval (hev, phev, bev) = band interval × regen[group]       pads, drum shoes
                                   = band interval × regenDiscs[group]  discs, where given (bev: 1.0)
tyres = chassis.bands[band].tyres; life = groups[group].tyreLifeKm when given (bev 33,300 km)
```
The regeneration factor is halfway between 1 and 1/c, c = the UN GTR No. 24 default friction-braking
share (HEV 0.52 → × 1.5, PHEV 0.34 → × 2.0, BEV 0.17 → × 3.4; D-124, A-50); a stretched interval's
low pairs the low interval with the low factor, its high the high with the high. Each band is
priced on one common car (named in the data files); its parts, hours and tyre prices are kind
`typical` with bounds at least ±25 % (A-48), so a picked car's wear and tyre rows carry the
"typical" tag. The table is summed exactly as above; a table with any value missing never reaches
the result (D-080). The reference car, and a plate matching its model, keep their own table.

## Consumption (D-067)

One figure per car. The reference car's is the owner's summer and winter figures weighted by the
legal studded-tyre season (A-28). Old links that carry `season=winter` open at the winter figure.

### A car looked up by plate (D-099, D-116, D-120, `src/model/plate.js`)
```
official    = mixed-driving L/100 km ?? WLTP combined ?? NEDC mixed   (Statens vegvesen, for the car's fuel)
consumption = official × (1 + gap),  gap = 0.15 (low 0.05, high 0.24)  (data/catalogue/gap.json, A-34)
```
Rounded to 0.1 L/100 km; kind assumption (official × assumption, D-079). The same 15 % for every
test method and fuel. No official figure: the reference car's figure, kind placeholder, tagged.
Length (ferry class) comes from the register. Wear and tyres come from the car's archetype (kerb
mass from the register, below; D-122, D-123); the reference model itself keeps its own table (A-35).
A shared link rebuilds the car from its `pc` key with no lookup (D-102; version 3 since V5 adds the
kerb mass; versions 1 and 2 still open, D-120).

Electric and hybrid cars (EV_PLAN V4, D-120): the powertrain comes from the fuel codes and
`hybridKategori` (`LADBAR` plug-in, `IKKE_LADBAR` self-charging). A self-charging hybrid is a fuel
car as above. Electric figures are read with their basis: the WLTP block, then the plain fields
(NEDC unless the method is WLTP, A-46), then the NEDC fields. From there the car is built as a
picked car is (below): kWh/100 km by season (A-42), battery = range × kWh/100 km; a plug-in's
register Wh/km and L/100 km are weighted, so the battery-only kWh and the empty-battery L/100 km
are backed out (A-43, A-44), with the UF edition from the Euro class, else the registration year.

## Energy by powertrain (EV_PLAN V1, `src/model/energy.js`), D-103, D-105–D-107, D-110, D-115

The trip's energy cost goes in the result's fuel slot (fuel + electricity, one colour); the
breakdown (litres, kWh at home, kWh at fast chargers) is kept for the receipt. An input marked
`missing` counts as 0.

```
season        = winter from 1 November to Easter Sunday + 7 (the first Sunday after Easter Monday),
                both days included, Europe/Oslo date of the trip's departure (else today); else
                summer (D-106; the studded-tyre season of A-28, 46.2 % of 2016/17–2025/26).
                With a route: the way out's departure, for both legs (D-131, A-51)
kwh100        = the car's real-world kWh/100 km for that season, from the mains      (D-105)
battery km(s) = batteryKwh × s ÷ kwh100 × 100        batteryKwh = mains energy of one usable charge (A-36)

petrol, diesel, HEV
  energy cost = km × consumption ÷ 100 × fuel price          (the formula above; HEV: its official
                                                              figure already includes the hybrid)
BEV (D-107)
  budget      = battery km(departure level − reserve)
  home km     = min(km, budget)                               one way, or round trip on one battery
              = Σ min(leg km, budget)                         round trip, "I can charge at the destination":
                                                              legs = the route's way out and way back
                                                              (D-131), else two halves of km
  energy cost = home km × kwh100 ÷ 100 × home price + (km − home km) × kwh100 ÷ 100 × fast price
PHEV (D-110)
  charge      = 1 (daily) | research share (sometimes, editable) | 0 (rarely)
  electric km = min(km, battery km(charge))                   (destination charging as for a BEV)
  energy cost = electric km × kwh100 ÷ 100 × home price
              + (km − electric km) × empty-battery consumption ÷ 100 × fuel price
```
From official figures to the model's (EV_PLAN V2, `src/model/gap.js`, data `data/catalogue/gap.json`):
```
fuel L/100 km      = official × (1 + 0.15)                         petrol, diesel, HEV (D-116, A-34)
kwh100[season]     = official kWh/100 km × 1.05 (summer) | 1.35 (winter)
                     × 1.15 more for an NEDC figure                 (D-118, A-42; official is
                                                                     from the mains: no loss factor)
batteryKwh         = official electric range × official kWh/100 km ÷ 100           (D-115, D-118)
PHEV empty battery = weighted L/100 km ÷ (1 − UF(range))            WLTP (A-43)
                   = weighted L/100 km × (range + 25) ÷ 25          NEDC (R101)
                     then × (1 + 0.15)
PHEV kWh/100 km    = weighted kWh/100 km ÷ UF(range)               WLTP (A-44): registers give the
                   = weighted kWh/100 km × (range + 25) ÷ range    NEDC (R101)  weighted figure;
                     then the season factors above                              this is battery only
UF(d)              = 1 − exp(−Σᵢ₌₁…₁₀ cᵢ (d/dₙ)ⁱ)                   UN R154 Annex B8 App. 5;
                     dₙ = 800 km (Euro 6d/6e), 2,200 (6e-bis), 4,260 (6e-bis-FCM), by emission
                     stage, else by first registration date
```
A picked car (EV_PLAN V3, `src/model/car.js` → `carFromVersion`) takes its official figures from
its catalogue version: the medians of its registered cars in RDW's register (A-45, D-119), WLTP
when at least half have one; a PHEV's UF edition follows its first-registration month.

Prices for Norway (`data/countries/no.json` → `energy`, D-117): home = SSB 09387, latest quarter,
after support (A-38); fast = median of six operators' drop-in prices (A-39); a BEV leaves at 100 %
and fast-charges from 15 % (A-40); a PHEV "sometimes" leaves with 55 % (A-41).

Electricity is priced where it is charged, leftover charge is not counted, and a PHEV never
fast-charges (A-37). Battery ageing is never part of the trip cost: it belongs to depreciation, on
the ownership side (D-108, D-163). Northern Norway's longer studded-tyre
season is not modelled (A-28).

## Range, D-012 / D-018

Only inputs whose default is an Assumption or Placeholder have bounds (`low`/`high` in the data).
The model is evaluated at every corner of those bounds (2^n combinations, n ≤ 5), and the lowest
and highest totals are computed. If the user moves such an input, its bounds keep the same relative
spread around the new value. The page does not show this range (D-065); the model keeps it.

## Source kinds

| kind | meaning |
|---|---|
| owner | a figure from the reference car's owner |
| official | a public statistic (e.g. SSB) with link and date |
| published | a figure from a dated public page (retailer price, manufacturer schedule), with URL |
| estimate | derived from sourced figures by a method on this page; has low/high |
| typical | an archetype value, not specific to the model (D-071); has low/high |
| assumption | a reasoned value not yet confirmed; has low/high |
| placeholder | a stand-in to be replaced by a proper estimate; has low/high |
| missing | not provided or not researched yet: value null (an input counts it as 0 and says so; a component table with one stays partial) |
| example | an illustration of the input, e.g. the default trip distance |

`tests/model.test.js` fails if any number in `data/` lacks a source, or an estimate lacks bounds.

## Route: tolls and ferries (route planner, D-030 to D-049)

Code: `src/model/route/`. The engine prices one route; each alternative route is priced separately and
fed into the trip cost above as `distanceKm`, `tolls` and `ferries` (D-036).

**Route.** A routing provider's answer (Valhalla, `src/route/valhalla.js`) is turned into one line
with the cumulative distance and time at every vertex (`normalize.js`). Ferry legs are the maneuvers
that board a ferry. Times come in two steps:
- at first, each maneuver's time is spread over its part of the line in proportion to length;
- once the route has been traced (`/trace_attributes`), the router's own cumulative time at the end
  of every road edge replaces it, spread by length within each edge (`trace.js`, D-045, A-19).
  The trace is used only if its line matches the route vertex for vertex (within 1 m), its times
  never go back, and its total agrees with the route's within max(2 s, 0.5 %); otherwise the
  maneuver timing stays. Times are free-flow, with no traffic (A-22).

**Planning a trip** (`src/route/plan.js`, D-047): the alternatives out and the alternatives back
(D-035) are fetched and priced at once. Each is then traced, one request per second, and repriced.
Places come from Kartverket in Norway and Photon (OpenStreetMap) abroad, inside the country list and
box of `data/countries/europe.json` (`src/route/geocode.js`, `photon.js`, D-048, D-096, A-33).

**Long trips: split and stitched** (`src/route/plan.js`, `osrm.js`, D-097). FOSSGIS Valhalla
refuses a request whose straight-line distance is over 1,500 km. When From→To is over 1,400 km in
a straight line:
1. one FOSSGIS OSRM request gives up to 2 sketches of the route (OSRM has no toll flags, so a sketch
   only places the cuts);
2. a sketch of road length L is cut into n = ⌈L / 1,300 km⌉ pieces of about equal length. Each
   cut is the vertex nearest its target (within 60 km) that lies in a driving step at least 2 km
   long and at least 500 m from the step's ends, never on a ferry or a roundabout;
3. each piece is one Valhalla `/route` (no alternatives), with the direction of travel as its
   heading (± 45°) on both sides of each cut, so the joined route never turns round at a seam;
4. `stitchTrips` appends the pieces' legs and sums their distance and time.
Every km, minute and toll flag comes from Valhalla. Valhalla picks its own road between two cuts, so
a joined route can be shorter than its sketch (Trondheim–Madrid route 2: 3,795 km against a
3,936 km sketch; route 1 is within 0.03 % of OSRM). A sketch whose piece fails is dropped; two
routes within 0.2 % in length and time count once; none left = "too far" (or the network error).
The way back is split on its own. All requests, OSRM's included, share the one 1 request/s queue.

**Norway test** (`geo.js` `norwayTest`, `data/countries/no-land-border.json`, built from Natural
Earth 1:10m by `scripts/build-no-border.mjs`). A point is in Norway when it lies inside a box around
mainland Norway and outside every "not Norway" ring: the land of Sweden, Finland and Russia, a box
over the Baltic Sea and the Gulf of Bothnia, and Swedish waters south of Hvaler. Sea near the
Norwegian coast counts as Norway. Used for two things:
- *traces* (D-045/D-046) go only to the route's runs inside Norway (runs under 5 km apart joined,
  at most 15,000 points each: FOSSGIS refuses over 16,000). A route wholly in Norway is traced as
  before. A partial trace gives the gantry check but keeps the maneuver timing (A-19); a route that
  never enters Norway sends no trace;
- *tolls abroad* (D-098, A-25): Valhalla flags each maneuver on a toll road. A flagged maneuver
  wholly in Norway never counts (Norwegian tolls stay NVDB's); one wholly outside counts; one that
  crosses the border counts unless a Norwegian toll explains its flag (a matched passing or a
  traced gantry inside it). Any count adds one item "Tolls outside Norway: not included", price
  unknown, at the point where the first one leaves Norway; the toll sum carries the tag (D-053).
Ferries abroad need no test: a ferry leg with no AutoPASS crossing is already "price unknown".

**Toll passings** (`tolls.js`, tolerances D-041):
- a station is a candidate where the route comes within 30 m of it; passes more than 300 m apart
  along the route count separately (out and back, loops);
- the route must also run along the station's own road: within 4 m of the station's position on its
  NVDB road link where the link is a carriageway, within 15 m where NVDB draws one centreline for a
  divided road (D-043). This rejects ramps and parallel roads that pass within 30 m;
- a one-way station counts only when the direction of travel is within 70° of its charged heading
  (D-037); a two-way station only when the route runs within 45° of the road's axis; a station with
  no known heading or axis counts both ways and is flagged (A-15);
- several NVDB objects within 50 m of each other along the route are one charging point (NVDB often
  holds one per carriageway, or an old and a new version): one is kept, preferring a priced one;
- ferry collection points are skipped, because their toll is already inside the ferry price;
- each passing uses the station's price period valid on the local (Europe/Oslo) date of passing.

**Toll gantries, a second signal** (D-046, A-21). Where the route was traced, every OpenStreetMap
toll gantry it drives through gets exactly one status:
- *in-ferry*: it lies on a ferry leg, or no station explains it and it is at most 500 m before a
  ferry leg (a ferry check-in lane; its charge is in the ferry price). Skipped;
- *explained*: an NVDB station point was hit within 100 m along the route, whatever that station's
  outcome (charged, free direction, crossing street, not in operation, ferry collection point). Adds
  nothing;
- *ignored*: it is on the sourced list of stale gantries (within 30 m);
- *rescued*: otherwise, the nearest station within 100 m that was rejected **only** by the road-link
  check, and passes the same direction rules, becomes a passing flagged "rescued by gantry". At most
  one per gantry; it then clusters, follows the hour rule and is priced like any other. In a 50 m
  cluster a station that passed every check is kept before a rescued one;
- *unmatched*: anything else, shown as "possible toll not identified". It never adds a price, is
  never counted as 0, and never changes whether the price is complete.
A missing gantry never removes a toll.

**Toll price of one passing.**
1. If a city table (D-032) covers the station on that date:
   price = table price for the fuel, × rush if the zone has rush pricing, the time falls in a rush
   window (Mon–Fri, end exclusive) and no exception applies (public holidays, July in Oslo, …),
   with the AutoPASS-agreement column when the driver has a tag.
2. Otherwise NVDB: base price, or the rush price inside the station's own windows (Mon–Fri except
   public holidays); EVs pay the NVDB EV price where it exists, else the base price, flagged; a tag
   gives 20 % off (D-040, A-17), and an EV with a tag without an NVDB EV price pays at most 70 % of
   that (the guideline's least zero-emission discount, D-132). Plug-in hybrids pay the petrol price. These prices are labelled *estimate*.
3. No price anywhere → *unknown*: left out of the total and shown as unknown, never as 0.

**Hour rule.** Passings in the same hour-rule group within the group's duration (usually 60 min,
counted from the first paid passing) are charged once: the first passing (`first`) or the most
expensive one (`highest`), as the table or NVDB says. A passing after the window opens a new one.
On a return trip the way out and the way back run on one clock (D-146, A-53): their passings are priced
together, so a window opened on the way out also covers the way back, and each passing is then counted on
its own leg. With "on arrival", each pair's way back leaves when that pair's way out arrives.

Not modelled (A-13, A-18): monthly caps, Trondheim's Tverrforbindelsen and Moholt rules, vehicles
over 3,500 kg.

**Ferries** (`ferries.js`): a ferry leg matches the crossing whose two quays both lie within 1.5 km
of the leg's ends (either direction). Price = the AutoPASS (or manual) price for the vehicle class
(AP1 up to 6 m), the zero-emission column for EVs and hydrogen cars, and the chosen discount
(none, AutoPASS tag 10 %, ferry agreement 40/50 %). Toll shares included in a ferry price are never
added again. A leg with no matching crossing is *unknown* (never 0). A price used outside its
published period is flagged, not extrapolated (D-042). The discount may be a fallback order: with a
tag and a prepaid agreement it is agreement → tag price → full price, the first one the crossing
offers (D-057).

*Ferry price data* (`scripts/build-ferries.mjs`, `scripts/lib/autopass.mjs`, D-142): AutoPASS's price
search answers one date, one vehicle class (AP1, AP2, MC) and one fuel kind (ordinary or zero
emission) per request, with every discount (full, AutoPASS tag 10 %, ferry agreement company 40 % /
private 50 %) and the toll share inside each price, but no validity dates. The build takes the prices
on the build date and dates them by comparing answers: `validFrom` is the day the crossing's AP1 prices
last changed inside the API's date window (sampled on the 1st of each month, change days found by
bisection; the window's first day if they did not change), and `validTo` (exclusive) is the first day
any class differs after the build date, or the day after the window's last date. A price that changes
and changes back between two sampled days is not seen. A trip after `validTo` keeps the price and is
tagged "price list ended" (D-042). A crossing may carry `nextPeriods` (AutoPASS changes after the build
date; a hand-entered next list such as Moss–Horten 2027 in `manual.json`): the model prices a trip
with the last period that has started on the day of travel, and a next period without prices is
"price unknown" (D-144).

*Refreshing the data* (`scripts/refresh.mjs`, `.github/workflows/refresh-data.yml`, D-143): the weekly
job runs tolls, ferries and sources as separate steps; a step that fails, or writes files that fail a
basic check, gets its previous files back and an issue, and the other steps and the tests still run.
Each built dataset records `checked` (the last successful fetch) and `changed` (the last build that
found different prices, periods or geometry; build dates and the sliding AutoPASS window do not
count), copied into `data/sources.json` and the data reports. NVDB is asked for the toll versions
valid today and on next 1 January; a rebuild also keeps the previous file's versions that have
ended (end date not after today, no overlap with a new version), so a trip dated before a price
change keeps the old price (D-144). `scripts/check-tables.mjs` (its own job, on the committed data)
reports every price list that ends within 30 days: city tables, hand-entered ferries and AutoPASS
crossings; an end at the AutoPASS window's last day is explained while the window lasts.
The fuel prices and the NOK/EUR rate have their own weekly job (`.github/workflows/refresh-prices.yml`,
D-160): each value is checked against fixed limits (`scripts/build-prices.mjs`) and committed only when a
price or its period moved and the tests pass.

**From route to trip cost** (`src/ui/routeview.js`, R3):
- The selected route fills distance, tolls and ferries (D-054). One way: that route's values.
- **Sailing is not driving** (D-145, A-52): the distance is the km driven,
  `driven km = round₀.₁(route length − sailed length)`, where the sailed length sums every segment of
  the line inside a ferry span once (`normalize.js` `sailedM`), subtracted before rounding, per leg.
  So fuel or electricity, tyres, wear and ownership per km count road km only; the crossing costs its
  ticket (`ferries`). The full route length stays for the map, for finding a stored alternative again
  (A-27) and for time. A typed distance is used as typed.
- Return trip (D-035, D-055): the way back is its own route. Tolls and ferries are the sums of both
  directions; `distanceKm = (out km + back km) / 2` (driven km) with the return switch on, so
  `compute()`'s trip km is exactly out + back and `compute()` itself is unchanged; `legKm` (each
  leg's own battery, D-131) is the two legs' driven km.
- The way back leaves on arrival of the chosen way-out route (departure + its travel time), or at
  a picked time (D-047, D-056). All times are Norwegian clock time (D-058).
- Each route card's total = `compute()` with that route plus the selected route of the other
  direction, with every other input as set; so the selected card equals the headline total unless a
  route field was typed over. Fuel use per km is the same on every alternative (A-26).
- An unknown toll or ferry price is left out of its sum, and the sum carries the "price unknown"
  tag (D-050, D-053).

## Ferry departures (Tursum T12, D-158, `src/model/route/departures.js`)

```
arrival at the quay = departure + the route's time to the start of the ferry leg
shown               = the first 3 direct car-ferry departures at or after that minute
wait                = first departure − arrival at the quay (whole minutes)
```

Live from Entur (`src/route/departures.js`), searched 24 h ahead. Limits: A-56.

**The wait moves the timeline** (T13, D-159, `withWaits`): at each ferry, in route order,

```
wait      = first departure − arrival at the quay (which holds the earlier ferries' waits)
landing   = arrival at the quay + wait + the timetable's crossing time
shift     = landing − the router's landing time          (added to every time after the ferry)
```

So toll passings, the next ferry, the arrival and a way back that leaves on arrival move by the shift; a
ferry is priced on the day it sails. An unknown wait adds nothing. The line itself does not change, so km and
energy do not either. The receipt's explanation = tolls with the waits − tolls of the same legs by the router's
times alone (`waitEffect`).

## Assumptions and limitations

All of them, with their impact and how to replace each, are in `docs/ASSUMPTIONS.md`.
