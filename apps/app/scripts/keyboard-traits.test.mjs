// Spec 0199, REQ-001 (F10-05, F10-10): a tap that opens a window whose first field corrects as you
// type opens the keyboard with its suggestion bar at once (`openKeyboardNow({ autoCorrect: true })`).
// Without it iOS adds the bar only when the field takes over, the keyboard grows by 27 pt and the
// window or its content moves a second time. The handlers live in screens without component tests,
// so the call after each action is read from the source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/features');

/** The first `openKeyboardNow(…)` call after `marker` in `file`, with its arguments. */
function keyboardCallAfter(file, marker) {
  const source = readFileSync(path.join(srcDir, file), 'utf8');
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `${marker} not found in ${file}`);
  const call = /openKeyboardNow\(([^)]*)\)/.exec(source.slice(at));
  assert.ok(call, `no openKeyboardNow after ${marker} in ${file}`);
  return call[1];
}

const corrects = (args) => /autoCorrect:\s*true/.test(args);

test('AC-001: "Markt anlegen" and "Bereich anlegen" open the keyboard with suggestions', () => {
  assert.ok(corrects(keyboardCallAfter('stores/stores-screen.tsx', 'label="Bereich anlegen"')));
  assert.ok(corrects(keyboardCallAfter('stores/stores-screen.tsx', 'label="Markt anlegen"')));
});

test('AC-002: "Haushalt umbenennen" opens the keyboard with suggestions', () => {
  assert.ok(
    corrects(keyboardCallAfter('household/members-screen.tsx', 'label="Haushalt umbenennen"')),
  );
});

test('AC-003: renaming an area opens the keyboard with suggestions, merging (a search) without', () => {
  const args = keyboardCallAfter('stores/areas-view.tsx', 'const onAction');
  assert.match(args, /action === 'rename'/);
  assert.ok(corrects(args));
});

test('AC-004: "Notiz hinzufügen" opens the keyboard with suggestions, the link field without', () => {
  const args = keyboardCallAfter('restaurants/restaurant-detail.tsx', 'const edit =');
  assert.match(args, /'link'/);
  assert.ok(corrects(args));
});
