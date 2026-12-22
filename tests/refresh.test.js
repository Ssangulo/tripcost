// The data refresh keeps a source's last good files when its build fails (TURSUM_PLAN T2).
// Fake builds in a temporary folder: no network, no change to the repo's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STEPS, runStep } from '../scripts/refresh.mjs';
import { endedRecordsToKeep } from '../scripts/lib/history.mjs';

const root = new URL('../', import.meta.url);

/** A temp root with data/x.json = {"n":1}; `script` is the fake build's JS source. */
function setup(script) {
  const dir = mkdtempSync(join(tmpdir(), 'refresh-test-'));
  mkdirSync(join(dir, 'data'));
  writeFileSync(join(dir, 'data/x.json'), '{"n":1}\n');
  writeFileSync(join(dir, 'build.mjs'), script);
  const step = {
    cmd: [process.execPath, 'build.mjs'],
    files: ['data/x.json', 'data/new.json'],
    check(r) {
      const d = JSON.parse(readFileSync(join(r, 'data/x.json'), 'utf8'));
      if (!(d.n > 0)) throw new Error('n must be positive');
    },
  };
  return { dir, step, x: () => readFileSync(join(dir, 'data/x.json'), 'utf8'), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a build that fails after writing half a file: the old file is put back, a new file removed', () => {
  const t = setup(`import { writeFileSync } from 'node:fs';
writeFileSync('data/x.json', '{"n":'); writeFileSync('data/new.json', '{}'); process.exit(3);`);
  try {
    const r = runStep('x', t.step, { root: t.dir, stdio: 'ignore' });
    assert.equal(r.ok, false);
    assert.match(r.error, /exited with code 3/);
    assert.equal(t.x(), '{"n":1}\n');
    assert.equal(existsSync(join(t.dir, 'data/new.json')), false);
  } finally {
    t.cleanup();
  }
});

test('a build that exits 0 but writes unusable data fails the check: the old file is kept', () => {
  const t = setup(`import { writeFileSync } from 'node:fs'; writeFileSync('data/x.json', '{"n":0}');`);
  try {
    const r = runStep('x', t.step, { root: t.dir, stdio: 'ignore' });
    assert.equal(r.ok, false);
    assert.match(r.error, /failed the check: n must be positive/);
    assert.equal(t.x(), '{"n":1}\n');
  } finally {
    t.cleanup();
  }
});

test('a good build keeps its new files', () => {
  const t = setup(`import { writeFileSync } from 'node:fs'; writeFileSync('data/x.json', '{"n":2}'); writeFileSync('data/new.json', '{}');`);
  try {
    const r = runStep('x', t.step, { root: t.dir, stdio: 'ignore' });
    assert.deepEqual(r, { step: 'x', ok: true, error: null, files: ['data/x.json', 'data/new.json'] });
    assert.equal(t.x(), '{"n":2}');
    assert.equal(existsSync(join(t.dir, 'data/new.json')), true);
  } finally {
    t.cleanup();
  }
});

test('the real steps: tolls, ferries, fuel, eur, sources; their files exist and pass their own checks as committed', () => {
  assert.deepEqual(Object.keys(STEPS), ['tolls', 'ferries', 'fuel', 'eur', 'sources'], 'sources last: it reads what the others wrote');
  for (const [name, s] of Object.entries(STEPS)) {
    for (const f of s.files) assert.ok(existsSync(new URL(f, root)), `${name}: ${f}`);
    assert.doesNotThrow(() => s.check(new URL('.', root).pathname), name);
  }
});

test('the refresh workflow runs each step on its own and keeps going when one fails', () => {
  const wf = readFileSync(new URL('.github/workflows/refresh-data.yml', root), 'utf8');
  for (const name of ['tolls', 'ferries', 'sources']) assert.match(wf, new RegExp(`node scripts/refresh\\.mjs ${name}\\b`), name);
  // Fuel and EUR run in their own workflow (D-160), so a toll failure or a waiting review never holds them back.
  assert.doesNotMatch(wf, /refresh\.mjs (fuel|eur)\b/);
  assert.doesNotMatch(wf, /npm run data\b/);
  assert.ok(existsSync(new URL('.github/workflows/test.yml', root)), 'test.yml');
});

test('the price workflow runs fuel and eur each on its own, and tests before it commits (D-160)', () => {
  const wf = readFileSync(new URL('.github/workflows/refresh-prices.yml', root), 'utf8');
  const steps = wf.split(/\n(?= {6}- )/);
  for (const name of ['fuel', 'eur']) {
    const own = steps.filter((s) => new RegExp(`node scripts/refresh\\.mjs ${name}\\b`).test(s));
    assert.equal(own.length, 1, name);
    assert.match(own[0], /continue-on-error: true/, `${name}: a failure does not stop the other source`);
  }
  assert.doesNotMatch(wf, /refresh\.mjs (tolls|ferries|fuel eur)\b/);
  const order = ['refresh.mjs sources', 'scripts/pages.mjs', 'run: node --test', 'git push', 'pages/builds'].map((s) => wf.indexOf(s));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), `order: ${order}`);
  const group = (s) => s.match(/^concurrency:\n {2}group: (\S+)/m)?.[1];
  assert.equal(group(wf), group(readFileSync(new URL('.github/workflows/refresh-data.yml', root), 'utf8')), 'never two pushes at once');
});

test('toll history: ended versions are kept across rebuilds; open-ended, future or overlapping ones are not', () => {
  const r = (id, validFrom, validTo, small) => ({ id, validFrom, validTo, prices: { small } });
  const prev = [
    r(1, '2025-10-16', '2026-12-15', 45), // ended before today, gone from NVDB's answer → kept
    r(1, '2026-12-15', null, 47), // still in NVDB → not duplicated
    r(2, '2024-01-01', null, 30), // open-ended and gone: NVDB removed the station → not kept
    r(3, '2026-01-01', '2026-12-30', 20), // ends after today: NVDB's answer decides → not kept
    r(4, '2026-01-01', '2026-12-10', 10), // ended, but NVDB now has a version over that time → not kept
    r(5, '2026-01-01', '2026-12-21', 12), // ends today (validTo exclusive) → kept
  ];
  const now = [r(1, '2026-12-15', null, 47), r(3, '2026-01-01', null, 20), r(4, '2025-06-01', null, 11), r(5, '2026-12-21', null, 13)];
  assert.deepEqual(endedRecordsToKeep(prev, now, '2026-12-21'), [prev[0], prev[5]]);
  assert.deepEqual(endedRecordsToKeep(undefined, now, '2026-12-21'), []);
});
