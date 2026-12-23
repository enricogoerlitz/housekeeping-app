// Spec 0215 (Review 14: Einkauf): the calls the list and „Einkaufen“ must make. What they say is
// tested in packages/core (shopping-0215.test.ts); this guards that the screens use it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');
const body = (text, start) => {
  const at = text.indexOf(start);
  assert.ok(at >= 0, `${start} not found`);
  return text.slice(at, text.indexOf('\n}\n', at));
};

test('spec 0215, AC-040 (L14-14): a tap on a row under „Erledigt“ reopens it with „Rückgängig“, as ticking it did', () => {
  const sheet = source('features/shopping/item-sheet.tsx');
  const reopen = body(sheet, 'export function reopenOnList(');
  assert.match(reopen, /setItemChecked\(itemId, false\)/);
  assert.match(reopen, /actionLabel: 'Rückgängig'/);
  assert.match(reopen, /setItemChecked\(itemId, true, \{ onList: true \}\)/);
  const row = body(source('features/shopping/list-screen.tsx'), 'function DoneRow(');
  assert.match(row, /reopenOnList\(item\.id, /);
});

// AC-042 and AC-044 are tested as behaviour in packages/core (shopping-0220.test.ts, spec 0220,
// REQ-002 and REQ-011): `notHereToastStep` and `undoClearedList`.
