// Parameter schema: every adjustable input, where its default comes from, and its slider range.
// UI-agnostic (no DOM) so tests, the web page and a future app share it.

const ex = (value, text) => ({ value, source: { kind: 'example', text } });

/**
 * Each entry: key (model input name), group, unit, min/max/step for the control, `scale`
 * ('linear' | 'sqrt': sqrt gives fine control at the low end of wide ranges),
 * and `def(car, country, season)` returning the data node {value, low?, high?, source}.
 */
export const PARAMS = [
  // Trip
  { key: 'distanceKm', group: 'trip', unit: 'km', min: 1, max: 2500, step: 1, scale: 'sqrt',
    def: () => ex(500, 'Example: Trondheim to Oslo is roughly 500 km by road.') },
  { key: 'roundTrip', group: 'trip', type: 'bool', def: () => ex(false, 'One way by default.') },
  { key: 'passengers', group: 'trip', unit: 'people', min: 1, max: 9, step: 1, type: 'stepper',
    def: () => ex(1, 'Cost per person = total / people in the car.') },
  { key: 'tolls', group: 'extras', unit: 'money', min: 0, max: 3000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand in Phase 1 (automatic from route in Phase 2).') },
  { key: 'ferries', group: 'extras', unit: 'money', min: 0, max: 3000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand in Phase 1 (automatic from route in Phase 2).') },
  { key: 'parking', group: 'extras', unit: 'money', min: 0, max: 2000, step: 10, scale: 'sqrt',
    def: () => ex(0, 'Enter by hand.') },
  // Fuel
  { key: 'consumptionL100', group: 'fuel', unit: 'L/100 km', min: 3, max: 12, step: 0.1,
    def: (car, _c, season) => car.consumption[season] },
  { key: 'fuelPrice', group: 'fuel', unit: 'money/L', min: 15, max: 40, step: 0.01,
    def: (car, country) => country.fuelPrice[car.fuel] },
  // Tyres
  { key: 'tyreSetPrice', group: 'tyres', unit: 'money', min: 1000, max: 25000, step: 100,
    def: (car) => car.tyres.setPrice },
  { key: 'tyreSetLifeKm', group: 'tyres', unit: 'km', min: 5000, max: 100000, step: 1000,
    def: (car) => car.tyres.setLifeKm },
  // Wear & maintenance
  { key: 'diy', group: 'wear', type: 'bool', def: () => ex(false, 'Workshop rate by default (D-007).') },
  { key: 'workshopRate', group: 'wear', unit: 'money/h', min: 0, max: 2500, step: 10,
    def: (_car, country) => country.labourRate.workshop },
  { key: 'diyRate', group: 'wear', unit: 'money/h', min: 0, max: 1500, step: 10,
    def: (_car, country) => country.labourRate.diy },
  { key: 'wearPartsPerKm', group: 'wear', unit: 'money/km', min: 0, max: 3, step: 0.01,
    def: (car) => car.wear.interim.partsPerKm },
  { key: 'wearLabourHoursPer1000Km', group: 'wear', unit: 'h/1000 km', min: 0, max: 2, step: 0.01,
    advanced: true, def: (car) => car.wear.interim.labourHoursPer1000Km },
  // Ownership
  { key: 'insurancePerYear', group: 'ownership', unit: 'money/yr', min: 0, max: 30000, step: 100,
    def: (car) => car.ownership.insurancePerYear },
  { key: 'depreciationPerYear', group: 'ownership', unit: 'money/yr', min: 0, max: 30000, step: 100,
    scale: 'sqrt', def: (car) => car.ownership.depreciationPerYear },
  { key: 'otherPerYear', group: 'ownership', unit: 'money/yr', min: 0, max: 20000, step: 100,
    scale: 'sqrt', def: (car) => car.ownership.otherPerYear },
  { key: 'annualKm', group: 'ownership', unit: 'km/yr', min: 1000, max: 50000, step: 500,
    def: (car) => car.ownership.annualKm },
];

export const PARAM = Object.fromEntries(PARAMS.map((p) => [p.key, p]));

/** Data node (value + source + bounds) behind each input's default. */
export const defaultNodes = (car, country, season = 'summer') =>
  Object.fromEntries(PARAMS.map((p) => [p.key, p.def(car, country, season)]));

/** Flat model inputs from a car preset + country. */
export const defaultsFrom = (car, country, season = 'summer') =>
  Object.fromEntries(Object.entries(defaultNodes(car, country, season)).map(([k, n]) => [k, n.value]));
