// Records AutoPASS for ferje price search answers for tests/autopass-parse.test.js (TURSUM_PLAN T1).
//
// Run by hand, never in CI:   node scripts/record-autopass.mjs [YYYY-MM-DD]
//
// Saves into tests/fixtures/autopass/:
//   page.html                  the price page's setup block(s) only (data-react-props-for scripts), unmodified
//   <date>-<class>-<ze>.json   { recorded, url, status, body } for routes 1013 Mortavika–Arsvågen (toll share,
//                              lower with zero emission), 1031 Skånevik–Matre–Utåker (priced, toll share),
//                              1137 Finnøyferjen (free), classes AP1, AP2, MC, ordinary and zero emission.
// Politeness: one request at a time, ≥ 1.5 s between requests, at most 10 per run.
// Licence: not stated by AutoPASS for ferje; copied with source and date while permission is
// requested (D-033), as data/ferries/crossings.json.
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { PRICE_PAGE_URL, CLASSES, parseSearchSetup, priceUrl } from './lib/autopass.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tests', 'fixtures', 'autopass');
const ROUTES = [1013, 1031, 1137];
const polite = createPoliteFetch({ minGapMs: 1500, maxRequests: 10, ua: 'tursum-reference-recorder (https://tursum.no; github.com/Ssangulo/tripcost)' });

const date = process.argv[2] || new Date().toISOString().slice(0, 10);
const recorded = new Date().toISOString().slice(0, 10);
await mkdir(OUT, { recursive: true });

const html = await polite.fetchText(PRICE_PAGE_URL, { headers: { Accept: 'text/html' } });
const blocks = [...html.matchAll(/<script[^>]*data-react-props-for=[^>]*>[\s\S]*?<\/script>/g)].map((m) => m[0]);
await writeFile(join(OUT, 'page.html'), `<!-- ${PRICE_PAGE_URL}, recorded ${recorded}: setup block(s) only -->\n${blocks.join('\n')}\n`);
const setup = parseSearchSetup(html);

for (const vc of CLASSES) {
  for (const ze of [false, true]) {
    const url = priceUrl(setup, { date, vc, ze, routeIds: ROUTES });
    const body = JSON.parse(await polite.fetchText(url, { headers: { Accept: 'application/json' } }));
    await writeFile(join(OUT, `${date}-${vc}-${ze}.json`), `${JSON.stringify({ recorded, url, status: 200, body })}\n`);
  }
}
console.log(`autopass fixtures: page.html + ${CLASSES.length * 2} answers for ${date} (${polite.count()} requests)`);
