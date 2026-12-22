// Spec 0187, REQ-001 (C10-02): text typed and not sent is kept in memory (useKeptDraft). It must
// not reach another account or another household: sign-out forgets it, and the shopping list's
// composers keep it per household.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => readFileSync(path.join(srcDir, file), 'utf8');

test('AC-001: signing out forgets the kept drafts', () => {
  const gate = read('features/auth/auth-gate.tsx');
  const stores = gate.slice(gate.indexOf('function clearDeviceStores'));
  assert.match(stores.slice(0, stores.indexOf('\n}')), /forgetKeptDrafts\(\)/);
});

test('AC-002: the shopping composer keeps its text per household', () => {
  const composer = read('features/shopping/smart-composer.tsx');
  assert.match(composer, /useKeptDraft\(`smart-composer:\$\{householdId\}:/);
  assert.match(composer, /const householdId = useActiveHouseholdId\(\)/);
});
