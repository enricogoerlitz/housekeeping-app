// Spec 0215 (Review 14, Alltag): what the pages of the meal plan must carry. The logic behind it is
// tested in packages/core (meal-0215.test.ts); this guards that the screens use it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

/** The JSX element that contains `marker`, from its `<` to the end of its opening tag. */
function elementAround(text, marker) {
  const at = text.indexOf(marker);
  assert.ok(at >= 0, `${marker} not found`);
  const start = text.lastIndexOf('<', at);
  const end = text.indexOf('/>', at);
  return text.slice(start, end);
}

test('spec 0215, AC-032 (L14-11): under „Gekocht“ a time shows its stars, its comment only under „Kommentare“', () => {
  const visits = source('features/shell/visits.tsx');
  const history = visits.slice(visits.indexOf('function VisitHistory('));
  assert.match(elementAround(history, '<VisitStars'), /hideComments/);
  const stars = source('features/shell/visit-stars.tsx');
  assert.match(stars, /props\.hideComments \? undefined : entry\.comments/);
});

test('spec 0215, AC-032: the windows of the calendar keep the comments beside the stars', () => {
  for (const file of [
    'features/meal-plan/entry-sheet.tsx',
    'features/activities/series-occurrence-sheet.tsx',
  ]) {
    assert.doesNotMatch(elementAround(source(file), '<VisitStars'), /hideComments/);
  }
});

test('spec 0215, AC-021 (L14-03): the question before deleting a recipe names what goes and stays', () => {
  const hook = source('features/recipes/use-delete-recipe.tsx');
  assert.match(hook, /recipeDeletionQuestion\(/);
  assert.match(hook, /message: summary\(\)/);
});

test('spec 0215, AC-022 (L14-05): the question before removing a dish names its leftovers', () => {
  const sheet = source('features/meal-plan/entry-sheet.tsx');
  assert.match(sheet, /leftoversGoText\(leftoversGoingWith\(entries, entry\.id, today\)\)/);
});

test('spec 0215, AC-024 (L14-06): step two of „Hinzufügen“ shows the meal that is taken', () => {
  assert.match(source('features/meal-plan/add-entry-details.tsx'), /testID="add-entry-meal-clash"/);
});

test('spec 0215, AC-026 (L14-07): leftovers for a whole day get the free meal', () => {
  assert.match(source('features/meal-plan/add-entry-sheet.tsx'), /freeSlotId: freeSlotOf\(next\)/);
});

test('spec 0215, AC-028 (L14-08): the hint after saving a trip names stand-ins and cooks', () => {
  const hook = source('features/trips/use-moved-chores.ts');
  // Spec 0218, REQ-006: every time on the trip days (tripStandIns replaces choresStandInBy).
  assert.match(hook, /tripStandIns\(/);
  assert.match(hook, /standIns, cooks \}/);
});
