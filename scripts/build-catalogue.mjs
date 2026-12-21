#!/usr/bin/env node
// Car catalogue from RDW open data (EV_PLAN V3; D-112). Three stages, each resumable:
//
//   node scripts/build-catalogue.mjs download [--date YYYY-MM-DD] [--max-pages N]
//   node scripts/build-catalogue.mjs join     [--date YYYY-MM-DD]
//   node scripts/build-catalogue.mjs build    [--date YYYY-MM-DD]      (V3b)
//
// download: both RDW datasets (public domain, Socrata API), only the columns in scripts/lib/rdw.mjs,
//   passenger cars only for the vehicle table, 50,000 rows a page, one request at a time (≥ 1.5 s
//   apart, back-off on errors), keyset paging on the plate. Pages are cached as gzip CSV under
//   ~/scratch/rdw/<date>/ (never in the repo) and a rerun resumes where it stopped.
// join: sorts both tables by plate (LC_ALL=C), merge-joins them and writes
//   records.ndjson.gz: one plate-free record per car (scripts/lib/rdw.mjs carRecord). The plate is
//   only the join key: nothing after this stage sees it.
// build: records → data/catalogue/ and docs/data-reports/catalogue.md (V3b).
//
// Long runs on the shared server go under the CPU cap (~/CLAUDE.md):
//   setsid nohup taskset -c 88-95 nice -n 19 node scripts/build-catalogue.mjs download \
//     > ~/scratch/rdw/<date>/download.log 2>&1 &

import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { gzipSync, createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { createPoliteFetch } from './lib/polite-fetch.mjs';
import { buildCatalogue, writeCatalogue } from './lib/catalogue-build.mjs';
import {
  DATASETS, VEHICLE_COLS, FUEL_COLS, parseCsvLine, rowOf, pageTail, mergeJoin, carRecord, compact,
} from './lib/rdw.mjs';

const API = 'https://opendata.rdw.nl/resource';
const UA = 'tursum-catalogue-builder (https://tursum.no; github.com/Ssangulo/tripcost)';
const LIMIT = 50000;

const args = process.argv.slice(2);
const stage = args[0];
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const DATE = opt('date') ?? new Date().toISOString().slice(0, 10);
export const CACHE = join(homedir(), 'scratch/rdw', DATE);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const TABLES = {
  voertuigen: { id: DATASETS.vehicles, cols: VEHICLE_COLS, where: "voertuigsoort='Personenauto'", order: 'kenteken' },
  brandstof: { id: DATASETS.fuel, cols: FUEL_COLS, where: null, order: 'kenteken,brandstof_volgnummer' },
};

const csvField = (s) => `"${String(s).replace(/"/g, '""')}"`;

async function download() {
  const maxPages = Number(opt('max-pages') ?? Infinity);
  const http = createPoliteFetch({ minGapMs: 1500, maxRequests: 5000, ua: UA });
  for (const [name, t] of Object.entries(TABLES)) {
    const dir = join(CACHE, name);
    mkdirSync(dir, { recursive: true });
    const stateFile = join(CACHE, `state-${name}.json`);
    const st = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { pages: 0, after: '', rows: 0, done: false };
    let fetched = 0;
    while (!st.done && fetched < maxPages) {
      const where = [t.where, st.after ? `kenteken > '${st.after}'` : null].filter(Boolean).join(' AND ');
      const q = new URLSearchParams({ $select: t.cols.join(','), $order: t.order, $limit: String(LIMIT) });
      if (where) q.set('$where', where);
      const text = await http.fetchText(`${API}/${t.id}.csv?${q}`);
      const lines = text.split('\n').filter((l) => l.length);
      const header = parseCsvLine(lines.shift() ?? '');
      if (header.join(',') !== t.cols.join(',')) throw new Error(`${name}: unexpected header ${header.join(',')}`);
      const rows = lines.map((l) => rowOf(t.cols, parseCsvLine(l)));
      const { keep, next } = name === 'brandstof' ? pageTail(rows, LIMIT)
        : { keep: rows, next: rows.length < LIMIT ? null : rows[rows.length - 1].kenteken };
      const body = keep.map((r) => t.cols.map((c) => csvField(r[c])).join(',')).join('\n') + '\n';
      st.pages++;
      writeFileSync(join(dir, `p${String(st.pages).padStart(5, '0')}.csv.gz`), gzipSync(body));
      st.rows += keep.length;
      st.after = next ?? st.after;
      st.done = next == null;
      writeFileSync(stateFile, JSON.stringify(st));
      fetched++;
      if (st.pages % 10 === 0 || st.done) log(`${name}: page ${st.pages}, ${st.rows} rows${st.done ? ', done' : ''}`);
    }
  }
  writeFileSync(join(CACHE, 'download.json'), JSON.stringify({
    date: DATE, source: API, datasets: DATASETS, requests: http.count(),
    tables: Object.fromEntries(Object.keys(TABLES).map((n) => [n, JSON.parse(readFileSync(join(CACHE, `state-${n}.json`), 'utf8'))])),
  }, null, 2));
}

/** Sorted rows of one cached table (byte order), as objects. */
async function* sortedRows(name) {
  const t = TABLES[name];
  const dir = join(CACHE, name);
  const files = readdirSync(dir).filter((f) => f.endsWith('.csv.gz')).sort().map((f) => join(dir, f));
  const tmp = join(CACHE, 'sort-tmp');
  mkdirSync(tmp, { recursive: true });
  const p = spawn('bash', ['-c', `zcat "$@" | LC_ALL=C sort -S 2G -T "${tmp}"`, 'sort', ...files], { stdio: ['ignore', 'pipe', 'inherit'] });
  for await (const line of createInterface({ input: p.stdout, crlfDelay: Infinity })) {
    if (line) yield rowOf(t.cols, parseCsvLine(line));
  }
  const code = await new Promise((r) => (p.exitCode != null ? r(p.exitCode) : p.on('close', r)));
  if (code !== 0) throw new Error(`sort of ${name} exited ${code}`);
}

async function joinStage() {
  for (const n of Object.keys(TABLES)) {
    const s = join(CACHE, `state-${n}.json`);
    if (!existsSync(s) || !JSON.parse(readFileSync(s, 'utf8')).done) throw new Error(`download of ${n} is not finished`);
  }
  const counts = { cars: 0, byPowertrain: {}, unclassed: 0 };
  async function* records() {
    for await (const { vehicle, fuels } of mergeJoin(sortedRows('voertuigen'), sortedRows('brandstof'))) {
      const rec = compact(carRecord(vehicle, fuels));
      counts.cars++;
      counts.byPowertrain[rec.pt] = (counts.byPowertrain[rec.pt] ?? 0) + 1;
      if (rec.unc) counts.unclassed++;
      if (counts.cars % 1e6 === 0) log(`join: ${counts.cars} cars`);
      yield `${JSON.stringify(rec)}\n`;
    }
  }
  const out = join(CACHE, 'records.ndjson.gz');
  await pipeline(Readable.from(records()), createGzip(), createWriteStream(`${out}.part`));
  const { renameSync } = await import('node:fs');
  renameSync(`${out}.part`, out);
  writeFileSync(join(CACHE, 'join.json'), JSON.stringify({ date: DATE, ...counts }, null, 2));
  log('join done', counts);
}

/** Plate-free records from the join, one object at a time. */
async function* records() {
  const file = join(CACHE, 'records.ndjson.gz');
  if (!existsSync(file)) throw new Error('run the join stage first');
  const p = spawn('zcat', [file], { stdio: ['ignore', 'pipe', 'inherit'] });
  for await (const line of createInterface({ input: p.stdout, crlfDelay: Infinity })) if (line) yield JSON.parse(line);
}

async function build() {
  const ROOT = new URL('..', import.meta.url);
  const aliases = JSON.parse(readFileSync(new URL('data/catalogue/aliases.json', ROOT), 'utf8'));
  const dl = JSON.parse(readFileSync(join(CACHE, 'download.json'), 'utf8'));
  const cat = await buildCatalogue(records, aliases, { retrieved: dl.date, log });
  writeCatalogue(cat, ROOT);
  log('build done', cat.stats.summary);
}

const stages = { download, join: joinStage, build };
if (!stages[stage]) {
  console.error('usage: node scripts/build-catalogue.mjs <download|join|build> [--date YYYY-MM-DD] [--max-pages N]');
  process.exit(2);
}
mkdirSync(CACHE, { recursive: true });
await stages[stage]();
