// Spec 0225, REQ-004: what the screens must carry; the logic of „Rückgängig“ is tested in
// packages/api (review-0225.backend.test.ts) and supabase/tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const comments = readFileSync(
  new URL('../src/features/comments/item-comments.tsx', import.meta.url),
  'utf8',
);

test('spec 0225, AC-011, AC-012: only gone from the same household counts as deleted', () => {
  assert.match(comments, /const householdId = useHousehold\(\)\.id;/);
  assert.match(
    comments,
    /const gone = id === undefined && last\?\.householdId === householdId && !skip;/,
  );
});
