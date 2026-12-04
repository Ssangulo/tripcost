// Drift safeguard (D-016): CLAUDE.md "Decided by Daniel" may only cite confirmed decisions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const log = readFileSync(new URL('docs/DECISIONS.md', root), 'utf8');
const claude = readFileSync(new URL('CLAUDE.md', root), 'utf8');

// Parse "### D-### Title" entries and their "- Status:" line.
const entries = new Map();
for (const block of log.split(/^### /m).slice(1)) {
  const id = block.match(/^(D-\d{3})/)?.[1];
  if (!id) continue;
  const status = block.match(/^- Status:\s*(.+)$/m)?.[1].trim();
  assert.ok(!entries.has(id), `duplicate decision id ${id}`);
  entries.set(id, { status, confirmedBy: /^- Confirmed:\s*\S/m.test(block) });
}

const decided = claude.split(/^## Decided by Daniel\s*$/m)[1]?.split(/^## /m)[0];

test('decision log entries are well formed', () => {
  assert.ok(entries.size > 0, 'no entries parsed');
  for (const [id, e] of entries) {
    assert.match(e.status ?? '', /^(proposed|confirmed|superseded-by D-\d{3})$/, `${id}: bad status`);
    if (e.status === 'confirmed') assert.ok(e.confirmedBy, `${id}: confirmed without a "Confirmed:" line`);
    const sup = e.status.match(/superseded-by (D-\d{3})/)?.[1];
    if (sup) assert.ok(entries.has(sup), `${id}: superseded by unknown ${sup}`);
  }
});

test('CLAUDE.md "Decided by Daniel" cites only confirmed decisions', () => {
  assert.ok(decided, 'section "## Decided by Daniel" not found');
  const bullets = decided.split('\n').filter((l) => /^- /.test(l));
  for (const b of bullets) assert.match(b, /\[D-\d{3}\]/, `bullet without decision id: ${b.slice(0, 60)}`);
  for (const [, id] of decided.matchAll(/\[(D-\d{3})\]/g)) {
    assert.ok(entries.has(id), `${id} cited but not in docs/DECISIONS.md`);
    assert.equal(entries.get(id).status, 'confirmed', `${id} cited in CLAUDE.md but is ${entries.get(id).status}`);
  }
});
