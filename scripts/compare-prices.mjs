// Decides whether the weekly price refresh has something to commit (D-160). Prints GitHub Actions outputs:
//   changed=true|false  summary=<the prices now, one line>
// Changed means a price or its period moved. `checked` moves on every run, so a plain diff of the file
// would commit every week with nothing new in it. The limits on the values are in build-prices.mjs.
// Usage: node scripts/compare-prices.mjs <old no.json> <new no.json>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fingerprints } from './lib/freshness.mjs';

const print = (c) => JSON.stringify([fingerprints.fuelPrice(c.fuelPrice), fingerprints.rate(c.exchangeRates.EUR)]);

export function comparePrices(before, after) {
  const { diesel, petrol95 } = after.fuelPrice;
  return {
    changed: print(before) !== print(after),
    summary: `diesel ${diesel.value.toFixed(2)}, petrol ${petrol95.value.toFixed(2)}, EUR ${after.exchangeRates.EUR.value}`,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [before, after] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const r = comparePrices(before, after);
  console.log(`changed=${r.changed}\nsummary=${r.summary}`);
}
