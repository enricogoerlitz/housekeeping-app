// Spec 0208 (Review 13: Haushalt, Kalender, Desktop): the pure decisions behind the household
// switch, the week range on narrow phones and the cooked-today entry. Node strips the types of
// these dependency-free .ts files.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const load = (file) => import(new URL(file, src).href);

test('AC-001: a page that showed its id does not switch back after the household changed', async () => {
  const { addressedOutcome } = await load('lib/addressed-outcome.ts');
  // Shown in A, then the person switched to B: the lookup now says "switch" (back to A).
  assert.equal(addressedOutcome('switch', 'lasagne', 'lasagne'), 'left');
  assert.equal(addressedOutcome('shown', 'lasagne', 'lasagne'), 'shown');
});

test('AC-003: a link to an object of another own household still switches there', async () => {
  const { addressedOutcome } = await load('lib/addressed-outcome.ts');
  assert.equal(addressedOutcome('switch', 'lasagne', undefined), 'switching');
  // Another id on the same page (a swipe to the neighbour) counts as a new address.
  assert.equal(addressedOutcome('switch', 'curry', 'lasagne'), 'switching');
  assert.equal(addressedOutcome('missing', 'x', 'x'), 'missing');
  assert.equal(addressedOutcome(undefined, undefined, undefined), 'none');
});

test('AC-013: "Heute gekocht eintragen" names who cooked', async () => {
  const { cookedTodayEntry } = await load('features/recipes/cooked-today-entry.ts');
  const entry = cookedTodayEntry({
    today: '2026-12-22',
    slotId: 'abend',
    eaterIds: ['e', 'n'],
    recipeId: 'lasagne',
    servings: 4,
    variantId: undefined,
    cookId: 'e',
  });
  assert.equal(entry.cookId, 'e');
  assert.equal(entry.kind, 'recipe');
  assert.equal(entry.portions, 4);
  assert.equal(entry.variants, undefined);
});
