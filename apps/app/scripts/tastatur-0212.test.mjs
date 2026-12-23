// Spec 0212 (Review 14: Tastatur-Reste): what the screens must use so the keyboard stays. The
// behaviour behind it is tested in packages/ui; this guards that the screens use it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const src = new URL('../src/', import.meta.url);
const source = (file) => readFileSync(new URL(file, src), 'utf8');

test('AC-003 (T14-02): the servings of a new recipe are a Stepper, so "+" and "−" keep the keyboard', () => {
  const form = source('features/recipes/recipe-form.tsx');
  assert.match(form, /<Stepper\b/);
  assert.doesNotMatch(form, /<IconButton\b/);
});

test('AC-008 (T14-08): a load that hangs for good names it and offers the way out, a slow one does not', () => {
  const gate = source('features/auth/auth-gate.tsx');
  assert.match(gate, /stuck:\s*'Lädt immer noch … Hilft „Neu laden“ nicht, schließe den Browser/);
  assert.match(gate, /props\.stalled !== 'slow' \?/);
});
