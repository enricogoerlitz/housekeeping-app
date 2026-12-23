// Spec 0220 (Review 15: Einkauf): where the keyboard focus goes when a row moves to another place
// of the page. Node strips the types of the dependency-free .ts file.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const load = (file) => import(new URL(file, src).href);

test('spec 0220, AC-004 (Y15-01): „doch da“, „Ein andermal“, „doch heute“ and „wieder offen“ leave the focus at the place the row left', async () => {
  const { rowToFocusAfterMove } = await load('features/shopping/focus-after-removal.ts');
  // The next row slides into the place.
  assert.equal(rowToFocusAfterMove(['senf', 'honig', 'birne'], 'senf'), 'honig');
  assert.equal(rowToFocusAfterMove(['senf', 'honig', 'birne'], 'honig'), 'birne');
  // The last one: the one before.
  assert.equal(rowToFocusAfterMove(['senf', 'honig', 'birne'], 'birne'), 'honig');
});

test('spec 0220, AC-004: the last row of its place: the focus follows it to where it went', async () => {
  const { rowToFocusAfterMove } = await load('features/shopping/focus-after-removal.ts');
  assert.equal(rowToFocusAfterMove(['senf'], 'senf'), 'senf');
  // Not among the rows of the place (changed meanwhile): it follows the row too.
  assert.equal(rowToFocusAfterMove(['honig'], 'senf'), 'senf');
});
