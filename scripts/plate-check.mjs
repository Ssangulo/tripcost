// One plate lookup straight against Statens vegvesen, printing only the trimmed fields (never the
// key, plate or VIN). For checking the API by hand (D-091); the live site goes through proxy/.
// Key file: ~/.config/tripcost/vegvesen.key (outside the repo, chmod 600).
// Run: node scripts/plate-check.mjs AB12345
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { normalisePlate, trimVehicle } from '../proxy/trim.js';

const plate = normalisePlate(process.argv[2]);
if (!plate) { console.error('usage: node scripts/plate-check.mjs <plate>'); process.exit(1); }
const key = readFileSync(`${homedir()}/.config/tripcost/vegvesen.key`, 'utf8').trim();
const r = await fetch(`https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata?kjennemerke=${encodeURIComponent(plate)}`, {
  headers: { 'SVV-Authorization': `Apikey ${key}`, Accept: 'application/json' },
});
if (!r.ok) { console.error(`HTTP ${r.status}`); process.exit(1); }
console.log(JSON.stringify(trimVehicle(await r.json()), null, 2));
