#!/usr/bin/env node
// Depreciation curves (D-163, D-164) → data/depreciation.json and docs/data-reports/depreciation.md.
//
//   node scripts/build-depreciation.mjs download   the PDFs → ~/scratch/bol/ and their text (pdftotext)
//   node scripts/build-depreciation.mjs build      cached text + data/catalogue → the curves
//
// Sources: the used-car price guide and OFV's new-car price lists that Skatteetaten publishes as PDFs,
// and the Dutch list price of each catalogue version (RDW). The guide and the lists carry no open
// licence: they stay in the cache, and only our own statistics over many cars are written (D-164).
// A new guide appears each November: add its year to GUIDES, run both steps, read the report.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { parseGuide, parseNewPrices } from './lib/bol.mjs';
import { deriveCurves, reportOf } from './lib/depreciation-build.mjs';

const ROOT = new URL('..', import.meta.url);
const CACHE = join(homedir(), 'scratch/bol');
const BOL = 'https://www.skatteetaten.no/contentassets/66e7124922fc470c8addc2f2458da065';
const OFV = 'https://www.skatteetaten.no/globalassets/tabeller-og-satser/listepris-bil';
const GUIDES = Object.fromEntries([2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]
  .map((y) => [y, `${BOL}/${y === 2025 ? '502093-bol_2025_11_november' : y === 2024 ? 'bol_2024_november' : `bol_${y}_11_november`}.pdf`]));
const NEW = Object.fromEntries([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]
  .map((y) => [y, `${OFV}/ofv-bilpriser-${y >= 2024 ? 'november-' : ''}${y}.pdf`]));

async function download() {
  for (const d of ['pdf', 'ofv', 'bbox', 'txt']) mkdirSync(join(CACHE, d), { recursive: true });
  const get = async (url, file) => {
    if (existsSync(file)) return;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  };
  for (const [y, url] of Object.entries(GUIDES)) {
    await get(url, join(CACHE, `pdf/bol${y}.pdf`));
    if (!existsSync(join(CACHE, `bbox/bol${y}.html`))) execFileSync('pdftotext', ['-bbox', join(CACHE, `pdf/bol${y}.pdf`), join(CACHE, `bbox/bol${y}.html`)]);
  }
  for (const [y, url] of Object.entries(NEW)) {
    await get(url, join(CACHE, `ofv/ny${y}.pdf`));
    if (!existsSync(join(CACHE, `txt/ny${y}.txt`))) execFileSync('pdftotext', ['-layout', join(CACHE, `ofv/ny${y}.pdf`), join(CACHE, `txt/ny${y}.txt`)]);
  }
}

function build() {
  const json = (p) => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
  const index = json('data/catalogue/index.json');
  const files = [...new Set(index.rows.map((r) => r[index.columns.indexOf('makeFile')]))];
  const makes = Object.fromEntries(files.map((f) => [f, json(`data/catalogue/makes/${f}`)]));
  const guides = Object.fromEntries(Object.keys(GUIDES).map((y) => [y, parseGuide(readFileSync(join(CACHE, `bbox/bol${y}.html`), 'utf8'))]));
  const news = Object.fromEntries(Object.keys(NEW).map((y) => [y, parseNewPrices(readFileSync(join(CACHE, `txt/ny${y}.txt`), 'utf8'))]));
  const { data, stats } = deriveCurves({ guides, news, makes, classes: json('data/archetypes/classes.json') });
  writeFileSync(new URL('data/depreciation.json', ROOT), `${JSON.stringify(data, null, 1).replace(/\[[\d.,\s]+\]/g, (a) => a.replace(/\s+/g, ''))}\n`);
  writeFileSync(new URL('docs/data-reports/depreciation.md', ROOT), reportOf(data, stats));
}

const stages = { download, build };
if (!stages[process.argv[2]]) { console.error('usage: node scripts/build-depreciation.mjs <download|build>'); process.exit(2); }
await stages[process.argv[2]]();
