// Spec 0200: the Sport windows follow the house rules of the skill `mobile-sheets-keyboard`. The
// handlers live in screens without component tests, so what each tap calls is read from the source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sport = path.resolve(here, '../src/features/sport');
const read = (file) => readFileSync(path.join(sport, file), 'utf8');

/** The source from `marker` on, `length` characters. */
function after(file, marker, length = 600) {
  const source = read(file);
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `${marker} not found in ${file}`);
  return source.slice(at, at + length);
}

test('AC-001: Notiz, „Als Vorlage speichern“ and renaming open the keyboard with suggestions', () => {
  assert.match(read('sheet-opening.ts'), /typing === 'text'[^\n]*autoCorrect: true/);
  assert.match(after('note-sheet.tsx', 'const open = (request: NoteRequest)'), /'text'\)/);
  assert.match(
    after('workout-screen.tsx', "action === 'template'"),
    /naming\.open\(undefined, 'text'\)/,
  );
  assert.match(
    after('template-screen.tsx', 'const openRename'),
    /renaming\.open\(undefined, 'text'\)/,
  );
});

test('AC-002, AC-003: a search that appears in an open window gets the cursor in the tap', () => {
  assert.match(after('goal-sheet.tsx', 'title={exercise?.name ??'), /focusAfterChange\(/);
  assert.match(after('exercise-picker.tsx', 'onClose={'), /focusAfterChange\(/);
});

test('AC-004, AC-005: windows with typed or ticked input ask before discarding', () => {
  for (const file of [
    'workout-sheet.tsx',
    'circuit-sheet.tsx',
    'route-editor.tsx',
    'training-start.tsx',
    'exercise-picker.tsx',
  ]) {
    assert.match(read(file), /onClose=\{[^}]*discardFirst\(/, `${file} closes without asking`);
  }
});

test('AC-007: a long press opens the set sheet when the finger lifts, inside the tap', () => {
  const cell = after('set-cells.tsx', 'onLongPress=', 500);
  assert.match(cell, /onPressOut=/);
});

test('AC-008: „übernehmen“ keeps the field and the keyboard', () => {
  assert.match(after('set-sheet.tsx', '<Pressable', 400), /KEEPS_FIELD/);
});

test('AC-009: „Mit KI ausfüllen“ opens with the keyboard in the tap and the cursor in its field', () => {
  assert.match(
    after('capture-sheet.tsx', 'export function CaptureButton', 1400),
    /openKeyboardNow\(/,
  );
  assert.match(after('capture-sheet.tsx', '<DictationField', 600), /autoFocus/);
});

test('AC-010: the dark full views hide the install tip', () => {
  assert.match(after('timer-screen.tsx', 'export function useDarkBrowserChrome', 600), /Immersive/);
});

test('AC-011, AC-012: the training page’s toasts stand at the bottom and name the person', () => {
  for (const marker of ['const take =', 'const play =', 'const removeWithUndo =']) {
    assert.match(after('set-cells.tsx', marker, 1400), /place: 'bottom'/, marker);
  }
  assert.match(after('group-training.tsx', 'if (group.shown)', 500), /person=\{/);
  assert.match(read('capture-sheet.tsx'), /partners\.length > 0/);
});

test('AC-013: „Vorlage … gespeichert · Öffnen“ ends when the page is left', () => {
  assert.match(after('workout-screen.tsx', "actionLabel: 'Öffnen'", 600), /onExpire/);
  assert.match(read('workout-screen.tsx'), /useFocusEffect/);
});
