// The live country file with the October 2026 prices put back (D-160). Tests that pin kroner use this, so
// they test the model and not this month's pump price: the weekly update moves data/countries/no.json.
// Tests that check what the page or the guides show read the live file instead.
import { readFileSync } from 'node:fs';

/** SSB table 09654, October 2026, and Norges Bank's rate of 3 December 2026. Never update these. */
export const FROZEN = { month: '2026-10', diesel: 27.26, petrol95: 25.67, rateDate: '2026-12-03', EUR: 10.677 };

export const FROZEN_COUNTRY = JSON.parse(readFileSync(new URL('../../data/countries/no.json', import.meta.url), 'utf8'));
for (const fuel of ['diesel', 'petrol95']) {
  FROZEN_COUNTRY.fuelPrice[fuel].value = FROZEN[fuel];
  FROZEN_COUNTRY.fuelPrice[fuel].source.date = FROZEN.month;
}
FROZEN_COUNTRY.exchangeRates.EUR.value = FROZEN.EUR;
FROZEN_COUNTRY.exchangeRates.EUR.source.date = FROZEN.rateDate;
