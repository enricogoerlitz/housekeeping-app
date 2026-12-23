// Spec 0204 (review 12, KI-Agent): the cards, the chat and the day chips have no component tests,
// so what each handler does is read from the source.
//   node --test apps/app/scripts/agent-0204.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const features = path.resolve(here, '../src/features');
const read = (file) => readFileSync(path.join(features, file), 'utf8');

/** The source from `marker` on, `length` characters. */
function after(file, marker, length = 400) {
  const source = read(file);
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `${marker} not found in ${file}`);
  return source.slice(at, at + length);
}

// Spec 0209, REQ-009 (C13-04): what „Alle zurücknehmen“ does is `undoAll` in core, tested there
// (agent-apply.test.ts); here only that every card goes through it.
test('AC-005 (C12-01): „Alle zurücknehmen“ of every card goes through the tested undoAll', () => {
  for (const file of [
    'ai-agent/agent-proposal-card.tsx',
    'ai-agent/agent-week-fill-card.tsx',
    'ai-agent/agent-draft-card.tsx',
  ]) {
    assert.match(read(file), /useState<\(\(\) => boolean\) \| undefined>/, `${file}: restore type`);
    assert.match(after(file, 'const undoAllRows = () => {'), /undoAll\(restore, \(\) => \{/, file);
  }
  assert.match(read('meal-plan/add-entry-sheet.tsx'), /onSaved\?: \(undo: \(\) => boolean,/);
});

test('AC-006 (O12-01): „Nochmal“ of a chat the server never made goes as a new message', () => {
  assert.match(
    after('ai-agent/use-agent-chat.ts', 'const point ='),
    /edit === undefined \|\| !state\.chatId \? undefined : editPoint/,
  );
});

test('AC-011 (O12-06): offline the question can be typed, only sending waits', () => {
  assert.match(read('ai-agent/agent-screen.tsx'), /typing=\{!atLimit\}/);
  assert.match(read('ai-agent/agent-input.tsx'), /editable=\{props\.typing \?\? props\.editable\}/);
});

test('AC-012 (K12-06): the chosen day chip is scrolled into view', () => {
  const picker = after('meal-plan/add-entry-details.tsx', 'function DayPicker(', 2200);
  assert.match(picker, /useRevealChip\(/);
  assert.match(picker, /onLayout=\{onRow\}/);
  assert.match(read('chores/date-chips.tsx'), /useRevealChip\(/);
});

test('AC-009 (K12-05): the draft card says „1 Zwiebel“, and its head no wrong day', () => {
  assert.match(
    read('ai-agent/agent-recipe-draft-card.tsx'),
    /ingredientArticleName\(row\.name \?\? '', parseAmount\(row\.amountText \?\? ''\)\)/,
  );
  assert.match(read('ai-agent/agent-draft-card.tsx'), /const movedDay =/);
});
