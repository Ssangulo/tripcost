// The data refresh keeps a source's last good files when its build fails (TURSUM_PLAN T2).
// Fake builds in a temporary folder: no network, no change to the repo's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STEPS, runStep } from '../scripts/refresh.mjs';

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

test('the real steps: tolls, ferries, sources; their files exist and pass their own checks as committed', () => {
  assert.deepEqual(Object.keys(STEPS), ['tolls', 'ferries', 'sources']);
  for (const [name, s] of Object.entries(STEPS)) {
    for (const f of s.files) assert.ok(existsSync(new URL(f, root)), `${name}: ${f}`);
    assert.doesNotThrow(() => s.check(new URL('.', root).pathname), name);
  }
});

test('the refresh workflow runs each step on its own and keeps going when one fails', () => {
  const wf = readFileSync(new URL('.github/workflows/refresh-data.yml', root), 'utf8');
  for (const name of Object.keys(STEPS)) assert.match(wf, new RegExp(`node scripts/refresh\\.mjs ${name}\\b`), name);
  assert.doesNotMatch(wf, /npm run data\b/);
  assert.ok(existsSync(new URL('.github/workflows/test.yml', root)), 'test.yml');
});
