// Spec 0221 („Rückgängig“ schützt fremde Arbeit): what the screens must carry. The logic behind it
// is tested in packages/core (undo-guard.test.ts) and packages/api (commands-plan and
// commands-together-partner backend tests).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

test('spec 0221, AC-005, AC-006: the duplicate hint undoes only an unchanged entry', () => {
  const hint = source('features/calendar/duplicate-plan-hint.tsx');
  assert.match(hint, /const undo = plannedEntryUndo\(hint\.entryId\)/);
  assert.doesNotMatch(hint, /removePlanEntry/);
});

test('spec 0221, AC-009: an entry someone else planned is never taken for the own one', () => {
  const hint = source('features/calendar/duplicate-plan-hint.tsx');
  assert.match(hint, /entry\.updatedBy !== undefined && entry\.updatedBy !== me\) known\.add/);
});

test('spec 0221, AC-010: every sign-out hides the toast, after everything else is cleared', () => {
  const gate = source('features/auth/auth-gate.tsx');
  const clear = gate.slice(gate.indexOf('function clearDeviceStores()'));
  const body = clear.slice(0, clear.indexOf('\n}\n'));
  assert.match(body, /toast\.hide\(\);$/);
});

test('spec 0221, AC-011, AC-012: a save that fails after its session ended says nothing', () => {
  const held = source('features/shell/held-save.ts');
  assert.match(held, /const session = deviceSession\(\);\n\s+setSaving\(true\)/);
  assert.match(held, /if \(deviceSession\(\) === session\) toast\.show\(/);
  // Saved after all: the window's own hints name titles too, so it is told nothing was saved.
  assert.match(
    held,
    /await save\(\);[^}]*if \(deviceSession\(\) !== session\) return \{ ok: false/,
  );
});
