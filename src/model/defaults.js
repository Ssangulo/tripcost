// Parameter schema: every adjustable input, where its default comes from, and its slider range.
// UI-agnostic (no DOM) so tests, the web page and a future app share it.

import { summariseItems } from './wear.js';
import { seasonOf } from './energy.js';

const ex = (value, text) => ({ value, source: { kind: 'example', text } });
const missing = (text) => ({ value: null, source: { kind: 'missing', text } });

/** Which inputs a powertrain uses (EV_PLAN V1). HEV = petrol/diesel path; PHEV uses both. */
const ALL = ['ice', 'hev', 'phev', 'bev'];
const FUEL = ['ice', 'hev', 'phev'];
const ELEC = ['phev', 'bev'];

/** A car's powertrain: 'ice' (petrol/diesel) unless the car says otherwise. */
export const powertrainOf = (car) => car?.powertrain ?? 'ice';

/** A car's fuel name → the country's fuel-price key (the route code says petrol/diesel too). */
export const FUEL_PRICE_KEY = { petrol: 'petrol95', diesel: 'diesel' };

/**
 * Wear defaults: from the component table once it is complete (D-080), otherwise the interim
 * placeholder (D-021). `status` tells the UI whether the table is still being researched.
 */
export function wearNodes(car) {
  const s = summariseItems(car.wear?.items ?? []);
  if (s.status === 'complete') return { status: s.status, ...s.km };
  return { status: s.status, ...car.wear.interim };
}

/**
 * Service due by time only (D-075, D-088): parts and labour hours per year from the table's
 * time items, for `ownershipPerYear()`. Null until the table is complete (a partial table adds
 * nothing, D-080) or when it has no time items.
 */
export function serviceNodes(car) {
  const s = summariseItems(car.wear?.items ?? []);
  return s.status === 'complete' ? s.time : null;
}

/** The two ownership inputs `compute()` takes from `serviceNodes()`; zeros when there are none. */
export function serviceInputs(car) {
  const t = serviceNodes(car);
  return { servicePartsPerYear: t?.partsPerYear.value ?? 0, serviceHoursPerYear: t?.hoursPerYear.value ?? 0 };
}

/**
 * Each entry: key (model input name), group, unit, min/max/step for the control, `scale`
 * ('linear' | 'sqrt': sqrt gives fine control at the low end of wide ranges),
 * `powertrains` (the powertrains that use the input: the UI shows only those, V6), and
 * `def(car, country, ctx)` returning the data node {value, low?, high?, source}; `ctx.season` is
 * the season in force ('summer' | 'winter'). Type 'choice' has `options` and their URL `codes`.
 */
export const PARAMS = [
  // Trip
  { key: 'distanceKm', powertrains: ALL, group: 'trip', unit: 'km', min: 1, max: 2500, step: 1, scale: 'sqrt',
    def: () => ex(500, 'Example: Trondheim to Oslo is roughly 500 km by road.') },
  { key: 'roundTrip', powertrains: ALL, group: 'trip', type: 'bool', def: () => ex(false, 'One way by default.') },
  { key: 'passengers', powertrains: ALL, group: 'trip', unit: 'people', min: 1, max: 9, step: 1, type: 'stepper',
    def: () => ex(1, 'Cost per person = total / people in the car.') },
  { key: 'tolls', powertrains: ALL, group: 'extras', unit: 'money', min: 0, max: 3000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand in Phase 1 (automatic from route in Phase 2).') },
  { key: 'ferries', powertrains: ALL, group: 'extras', unit: 'money', min: 0, max: 3000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand in Phase 1 (automatic from route in Phase 2).') },
  { key: 'parking', powertrains: ALL, group: 'extras', unit: 'money', min: 0, max: 2000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand.') },
  // Fuel
  { key: 'consumptionL100', powertrains: FUEL, group: 'fuel', unit: 'L/100 km', min: 3, max: 20, step: 0.1,
    def: (car) => car.consumption },
  { key: 'fuelPrice', powertrains: FUEL, group: 'fuel', unit: 'money/L', min: 15, max: 40, step: 0.01,
    def: (car, country) => country.fuelPrice[FUEL_PRICE_KEY[car.fuel] ?? car.fuel] },
  // Tyres
  { key: 'tyreSetPrice', powertrains: ALL, group: 'tyres', unit: 'money', min: 1000, max: 25000, step: 100,
    def: (car) => car.tyres.setPrice },
  { key: 'tyreSetLifeKm', powertrains: ALL, group: 'tyres', unit: 'km', min: 5000, max: 100000, step: 1000,
    def: (car) => car.tyres.setLifeKm },
  // Wear & maintenance
  { key: 'diy', powertrains: ALL, group: 'wear', type: 'bool', def: () => ex(false, 'Workshop rate by default (D-007).') },
  { key: 'workshopRate', powertrains: ALL, group: 'wear', unit: 'money/h', min: 0, max: 2500, step: 10,
    def: (_car, country) => country.labourRate.workshop },
  { key: 'diyRate', powertrains: ALL, group: 'wear', unit: 'money/h', min: 0, max: 1500, step: 10,
    def: (_car, country) => country.labourRate.diy },
  { key: 'wearPartsPerKm', powertrains: ALL, group: 'wear', unit: 'money/km', min: 0, max: 3, step: 0.01,
    def: (car) => wearNodes(car).partsPerKm },
  { key: 'wearLabourHoursPer1000Km', powertrains: ALL, group: 'wear', unit: 'h/1000 km', min: 0, max: 2, step: 0.01,
    advanced: true, def: (car) => wearNodes(car).labourHoursPer1000Km },
  // Energy for electric driving (EV_PLAN V1); shown as the "Electricity" group since V6 (D-130).
  { key: 'season', powertrains: ELEC, group: 'energy', type: 'choice', options: ['summer', 'winter'],
    codes: { summer: 's', winter: 'w' },
    def: (_car, _country, ctx) => ex(ctx.season, 'From the trip date: winter from 1 November to the first Sunday after Easter Monday (D-106).') },
  { key: 'kwh100', powertrains: ELEC, group: 'energy', unit: 'kWh/100 km', min: 5, max: 50, step: 0.1,
    def: (car, _country, ctx) => car.electric?.kwh100?.[ctx.season]
      ?? missing('No electric consumption for this car yet (V3/V4 bring the figures).') },
  { key: 'batteryKwh', powertrains: ELEC, group: 'energy', unit: 'kWh', min: 1, max: 200, step: 0.5, advanced: true,
    def: (car) => car.electric?.batteryKwh ?? missing('No battery figure for this car yet (V3/V4 bring the figures).') },
  { key: 'elHome', powertrains: ELEC, group: 'energy', unit: 'money/kWh', min: 0, max: 5, step: 0.01,
    def: (_car, country) => country.energy?.electricityPrice?.home ?? missing('No home electricity price for this country.') },
  { key: 'elFast', powertrains: ['bev'], group: 'energy', unit: 'money/kWh', min: 0, max: 15, step: 0.01,
    def: (_car, country) => country.energy?.electricityPrice?.fast ?? missing('No fast-charging price for this country.') },
  { key: 'chargeStart', powertrains: ['bev'], group: 'energy', unit: 'share', min: 0, max: 1, step: 0.01, advanced: true,
    def: (_car, country) => country.energy?.charging?.start ?? missing('No departure charge level.') },
  { key: 'chargeReserve', powertrains: ['bev'], group: 'energy', unit: 'share', min: 0, max: 1, step: 0.01, advanced: true,
    def: (_car, country) => country.energy?.charging?.reserve ?? missing('No arrival reserve.') },
  { key: 'destCharge', powertrains: ELEC, group: 'energy', type: 'bool',
    def: () => ex(false, 'Off by default: the way back continues the same battery (D-107).') },
  { key: 'plugIn', powertrains: ['phev'], group: 'energy', type: 'choice', options: ['daily', 'sometimes', 'rarely'],
    codes: { daily: 'daily', sometimes: 'sometimes', rarely: 'rarely' },
    def: () => ex('sometimes', '"How often do you plug in?" starts on "sometimes" (D-110).') },
  { key: 'phevShare', powertrains: ['phev'], group: 'energy', unit: 'share', min: 0, max: 1, step: 0.01,
    def: (_car, country) => country.energy?.phev?.sometimesCharge ?? missing('No research share for "sometimes".') },
  // Ownership
  { key: 'insurancePerYear', powertrains: ALL, group: 'ownership', unit: 'money/yr', min: 0, max: 30000, step: 100,
    def: (car) => car.ownership.insurancePerYear },
  { key: 'depreciationPerYear', powertrains: ALL, group: 'ownership', unit: 'money/yr', min: 0, max: 300000, step: 100,
    scale: 'sqrt', def: (car) => car.ownership.depreciationPerYear },
  { key: 'otherPerYear', powertrains: ALL, group: 'ownership', unit: 'money/yr', min: 0, max: 20000, step: 100,
    scale: 'sqrt', def: (car) => car.ownership.otherPerYear },
  { key: 'annualKm', powertrains: ALL, group: 'ownership', unit: 'km/yr', min: 1000, max: 50000, step: 500,
    def: (car) => car.ownership.annualKm },
];

export const PARAM = Object.fromEntries(PARAMS.map((p) => [p.key, p]));

/** The inputs a powertrain uses, in PARAMS order. */
export const paramsFor = (powertrain) => PARAMS.filter((p) => p.powertrains.includes(powertrain));

/**
 * Data node (value + source + bounds) behind each input's default, for every key in PARAMS (so
 * links and the UI never meet a missing key). An input the car's powertrain does not use gets a
 * null `missing` node. `ctx`: `season` ('summer' | 'winter'), else `date` (the trip's departure,
 * 'YYYY-MM-DD' or a Date), else today, decides the season (D-106).
 */
export function defaultNodes(car, country, ctx = {}) {
  const pt = powertrainOf(car);
  const c = { ...ctx, season: ctx.season ?? seasonOf(ctx.date ?? new Date()) };
  return Object.fromEntries(PARAMS.map((p) => [p.key, p.powertrains.includes(pt)
    ? p.def(car, country, c)
    : missing('Not used for this powertrain.')]));
}

/** Flat model inputs from a car preset + country. */
export const defaultsFrom = (car, country, ctx) =>
  Object.fromEntries(Object.entries(defaultNodes(car, country, ctx)).map(([k, n]) => [k, n.value]));

/**
 * Nodes with a season the user chose (D-105, D-106): the `season` node keeps the trip date's
 * default (so a link writes `season` only when it differs from the date), while `kwh100` follows
 * the chosen season. Cars without electric driving: the plain nodes.
 */
export function seasonNodes(car, country, season, ctx = {}) {
  const base = defaultNodes(car, country, ctx);
  if (!season || base.season.value == null || season === base.season.value) return base;
  return { ...base, kwh100: defaultNodes(car, country, { ...ctx, season }).kwh100 };
}
