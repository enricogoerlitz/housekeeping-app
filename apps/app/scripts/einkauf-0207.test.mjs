// Spec 0207 (Review 13: „Was fehlt?“ und Einkauf): the few attributes and calls the screens must
// carry. The behaviour behind them is tested in packages/ui and packages/core; this guards that
// the screens use it.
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
  const end = text.indexOf('>', at);
  return text.slice(start, end);
}

test('AC-006 (A13-01): "+" and the suggestions under „Was fehlt?“ leave the cursor in the field', () => {
  const composer = source('features/shopping/smart-composer.tsx');
  assert.match(elementAround(composer, 'testID={submitTestID}'), /keepsField/);
  assert.match(elementAround(composer, 'testID={`suggestion-${match.item.id}`}'), /keepsField/);
});

test('AC-009 (D13-03, Y13-01): the big name area in „Einkaufen“ is no tab stop', () => {
  const screen = source('features/shopping/shopping-mode-screen.tsx');
  const area = elementAround(screen, 'aria-hidden');
  assert.match(area, /tabIndex=\{-1\}/);
  assert.doesNotMatch(area, /focusable=\{false\}/);
});

test('AC-010 (Y13-01): the checkbox of a row in „Einkaufen“ says the dishes and who checked it', () => {
  const screen = source('features/shopping/shopping-mode-screen.tsx');
  assert.match(elementAround(screen, 'testID={`sm-item-${item.id}-check`}'), /hint=\{/);
});

test('AC-011 (L13-03): a question hides a toast still standing, so it covers none of its buttons', () => {
  const dialog = source('features/shell/confirm-dialog.tsx');
  const body = dialog.slice(dialog.indexOf('export function confirmFirst('));
  assert.match(body.slice(0, body.indexOf('\n}\n')), /toast\.hide\(\)/);
});

test('AC-013 (Z13-02): an item gone from the list leaves its window entry like ✕', () => {
  const list = source('features/shopping/list-screen.tsx');
  assert.match(list, /const clearItem = \(\) => address\.close\(\{ posten: undefined \}\);/);
});

test('AC-007 (D13-02): the two columns of the list wrap under each other when they get narrow', () => {
  const list = source('features/shopping/list-screen.tsx');
  assert.match(list, /minWidth: LIST_COLUMN_MIN/);
  assert.match(list, /flexWrap: 'wrap'/);
});

test('AC-015 (A13-02): amount and buttons of a row in „Einkaufen“ stand close, the name gets the room', () => {
  const screen = source('features/shopping/shopping-mode-screen.tsx');
  const group = screen.slice(screen.lastIndexOf('<View', screen.indexOf('{summary.amount ? (')));
  assert.match(group.slice(0, group.indexOf('>')), /gap: 4, marginLeft: 'auto'/);
});

test('AC-016 (L13-04): pantry check and the question on removing a dish date it like the list', () => {
  assert.match(
    source('features/shopping/pantry-check-sheet.tsx'),
    /datedOriginLabel\(\s*contribution\.label/,
  );
  assert.match(
    source('features/meal-plan/entry-sheet.tsx'),
    /Für \$\{datedOriginLabel\(share\.label, entry\.date, today\)\}/,
  );
});

test('AC-017 (L13-04): „Aus diesen Gerichten“ gets the dated rows and the plan dates for its order', () => {
  assert.match(
    source('features/shopping/list-screen.tsx'),
    /listHeadline\(items\.map\(datedOrigins\)[^;]*dateOf: planDates/s,
  );
});

test('AC-018, AC-019 (L13-08): step 1 names the dishes of other pages, step 2 starts at the top', () => {
  const sheet = source('features/shopping/pantry-check-sheet.tsx');
  assert.match(sheet, /listPickerElsewhere\(shown, entryIds\)/);
  assert.match(sheet, /testID="pc-elsewhere"/);
  assert.match(sheet, /else scrollToTopOf\(list\.current\)/);
});
