// The route-data refresh, one named step per source (TURSUM_PLAN T2, amends D-039).
// Each step runs its build; if the build fails, or writes files that do not pass a basic check, the
// step's files are put back as they were (the last good data) and the next step still runs.
//
//   node scripts/refresh.mjs                       tolls, ferries, fuel, eur, sources (npm run data)
//   node scripts/refresh.mjs ferries               one step (the workflow runs each as its own step)
//   node scripts/refresh.mjs ferries --status=f    also write {step, ok, error, files} to f (JSON)
// Exit code: 0 when every step succeeded, 1 when any step failed (its old files are kept), 2 on bad usage.
// Run every local job under the CPU cap: nice -n 19 taskset -c 88-95 node scripts/refresh.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const readJson = (root, f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const dated = (src, where) => must(/^\d{4}-\d{2}-\d{2}$/.test(src?.checked ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(src?.changed ?? ''), `${where}: checked/changed missing`);

/**
 * The steps. `files` are everything the step writes (kept or put back together); `check` runs after a
 * build that exited 0 and throws if the output is unusable. The builds have their own minimum counts
 * (MIN_STATIONS, MIN_CROSSINGS); these checks only catch a file that is missing, cut short or not JSON.
 */
export const STEPS = {
  tolls: {
    source: 'NVDB toll stations (object type 45)',
    cmd: ['node', 'scripts/build-tolls.mjs'],
    files: ['data/tolls/stations.json', 'docs/data-reports/tolls.md'],
    check(root) {
      const d = readJson(root, 'data/tolls/stations.json');
      must(Array.isArray(d.stations) && d.stations.length > 0, 'stations.json: no stations');
      dated(d.source, 'stations.json source');
    },
  },
  ferries: {
    source: 'AutoPASS ferry prices and NVDB ferry routes (object types 770, 64)',
    cmd: ['node', 'scripts/build-ferries.mjs'],
    files: ['data/ferries/crossings.json', 'data/ferries/routes.geojson', 'docs/data-reports/ferries.md'],
    check(root) {
      const d = readJson(root, 'data/ferries/crossings.json');
      must(Array.isArray(d.crossings) && d.crossings.length > 0, 'crossings.json: no crossings');
      dated(d.source?.prices, 'crossings.json source.prices');
      dated(d.source?.geometry, 'crossings.json source.geometry');
      must(Array.isArray(readJson(root, 'data/ferries/routes.geojson').features), 'routes.geojson: no features');
    },
  },
  // Fuel and EUR write the same file, one step each, so one failing source never undoes the other (D-160).
  // The limits on the values are in the build; a refused value exits 1 like any failure.
  fuel: {
    source: 'SSB table 09654 (diesel and petrol 95 pump prices)',
    cmd: ['node', 'scripts/build-prices.mjs', 'fuel'],
    files: ['data/countries/no.json'],
    check(root) {
      const f = readJson(root, 'data/countries/no.json').fuelPrice;
      for (const k of ['diesel', 'petrol95']) {
        must(f?.[k]?.value > 0, `no.json: no ${k} price`);
        dated(f[k].source, `no.json ${k} source`);
      }
    },
  },
  eur: {
    source: 'Norges Bank EUR/NOK rate',
    cmd: ['node', 'scripts/build-prices.mjs', 'eur'],
    files: ['data/countries/no.json'],
    check(root) {
      const r = readJson(root, 'data/countries/no.json').exchangeRates?.EUR;
      must(r?.value > 0, 'no.json: no EUR rate');
      dated(r.source, 'no.json EUR source');
    },
  },
  sources: {
    source: 'source registry and docs (data/sources.json, docs/SOURCES.md, README)',
    cmd: ['node', 'scripts/sources.mjs'],
    files: ['data/sources.json', 'docs/SOURCES.md', 'README.md'],
    check(root) {
      must(Array.isArray(readJson(root, 'data/sources.json').sources), 'sources.json: no sources');
    },
  },
};

/**
 * Runs one step and keeps its last good files if it fails.
 * @returns {{ step, ok, error, files }}  error: null, or why the old files were kept
 */
export function runStep(name, step, { root = ROOT, env = process.env, stdio = 'inherit' } = {}) {
  const saved = new Map(step.files.map((f) => {
    const p = join(root, f);
    return [p, existsSync(p) ? readFileSync(p) : null];
  }));
  const restore = () => {
    for (const [p, bytes] of saved) {
      if (bytes === null) rmSync(p, { force: true });
      else writeFileSync(p, bytes);
    }
  };
  let error = null;
  const r = spawnSync(step.cmd[0], step.cmd.slice(1), { cwd: root, env, stdio });
  if (r.error) error = `could not start: ${r.error.message}`;
  else if (r.status !== 0) error = `the build exited with ${r.signal ? `signal ${r.signal}` : `code ${r.status}`}`;
  else {
    try {
      step.check(root);
    } catch (e) {
      error = `the build's output failed the check: ${e.message}`;
    }
  }
  if (error) restore();
  return { step: name, ok: !error, error, files: step.files };
}

function main(argv) {
  const status = argv.find((a) => a.startsWith('--status='))?.slice(9);
  const names = argv.filter((a) => !a.startsWith('--'));
  const run = names.length ? names : Object.keys(STEPS);
  const unknown = run.filter((n) => !STEPS[n]);
  if (unknown.length) {
    console.error(`unknown step(s): ${unknown.join(', ')}; steps: ${Object.keys(STEPS).join(', ')}`);
    return 2;
  }
  const results = [];
  for (const name of run) {
    console.log(`\n== refresh step: ${name} (${STEPS[name].source})`);
    const res = runStep(name, STEPS[name]);
    results.push(res);
    console.log(res.ok ? `== ${name}: ok` : `== ${name}: FAILED, ${res.error}; kept the last good files: ${res.files.join(', ')}`);
  }
  if (status) writeFileSync(status, `${JSON.stringify(results.length === 1 ? results[0] : results, null, 2)}\n`);
  const failed = results.filter((r) => !r.ok);
  if (failed.length) console.log(`\nrefresh: ${failed.length} of ${results.length} step(s) failed (${failed.map((r) => r.step).join(', ')}); their last good data is kept`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
