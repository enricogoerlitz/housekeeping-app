// Spec 0218 (Review 15, Kalender und Aufgaben): what the screens must carry. The logic behind it is
// tested in packages/core (review-0218.test.ts) and packages/api (review-0218.backend.test.ts).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

/** The source from `marker` up to the next `marker2` (or 1500 characters). */
function after(text, marker, length = 1500) {
  const at = text.indexOf(marker);
  assert.ok(at >= 0, `${marker} not found`);
  return text.slice(at, at + length);
}

test('spec 0218, AC-001 (L15-01): the pantry check of an entry carries the entry', () => {
  const sheet = source('features/meal-plan/entry-sheet.tsx');
  assert.match(after(sheet, 'const listRecipe ='), /entryId: entry\.id/);
  const pantry = source('features/shopping/pantry-check-sheet.tsx');
  assert.match(after(pantry, 'function splitPantryRecipe('), /entryId/);
});

test('spec 0218, AC-004 (L15-02): removing an entry offers „Rückgängig“', () => {
  const remove = after(source('features/meal-plan/entry-sheet.tsx'), 'const remove = (withList');
  // Spec 0229: `removeWithTrainings` takes the snapshot.
  assert.match(remove, /undo \} = removeWithTrainings\(/);
  assert.match(remove, /actionLabel: 'Rückgängig'/);
  assert.match(remove, /onAction: undoAction\(undo\)/);
});

test('spec 0218, AC-006 (L15-02): deleting a trip offers „Rückgängig“', () => {
  const remove = after(source('features/trips/trip-window.tsx'), 'const removeNow = () =>');
  assert.match(remove, /snapshot\(\)/);
  assert.match(remove, /actionLabel: 'Rückgängig'/);
});

test('spec 0218, AC-007 (L15-03): the question before deleting a place names what goes', () => {
  const hook = source('features/shell/use-delete-place.ts');
  assert.match(hook, /placeDeletionSummary\(/);
  assert.match(hook, /recipeDeletionQuestion\(/);
});

test('spec 0218, AC-008 (L15-03): an entry gone with its place under its page closes its window', () => {
  const sheet = source('features/meal-plan/entry-sheet.tsx');
  assert.match(after(sheet, 'if (!gone || !last) return;', 800), /props\.suspended/);
});

test('spec 0218, AC-011 (L15-12): the pantry check counts Portionen, not Personen', () => {
  const pantry = source('features/shopping/pantry-check-sheet.tsx');
  assert.doesNotMatch(pantry, /Personen|Eine Person /);
  assert.match(pantry, /`Für \$\{portionsText\(value\)\}`/);
  assert.match(pantry, /`\$\{value\} Portionen`/);
});

test('spec 0218, AC-012 (L15-12): the recipe form says „1 Zwiebel“ like the recipe page', () => {
  const section = source('features/recipes/sections/ingredients-section.tsx');
  assert.match(after(section, 'function rowName('), /ingredientArticleName\(/);
});

test('spec 0218, AC-018 (Y15-03): the portion counters say their value', () => {
  for (const file of [
    'features/recipes/recipe-form.tsx',
    'features/recipes/servings-stepper.tsx',
    'features/shopping/pantry-check-sheet.tsx',
    'features/meal-plan/plan-fields.tsx',
  ]) {
    assert.match(source(file), /valueText=/, file);
  }
});

test('spec 0218, AC-021 (Y15-05): a booked chore in the calendar says who did it', () => {
  const parts = source('features/calendar/calendar-parts.tsx');
  assert.match(parts, /Erledigt von \$\{/);
});

test('spec 0218, AC-022 (Y15-06): the week grid names day and Tageszeit', () => {
  const week = source('features/calendar/week-view.tsx');
  assert.doesNotMatch(week, /accessibilityLabel="Hinzufügen"/);
  assert.match(after(week, 'function AddCell('), /Hinzufügen, \$\{/);
  assert.match(after(week, 'function WeekGrid(', 9000), /place=\{/);
});
