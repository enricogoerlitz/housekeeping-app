// Spec 0198 (Review 11, C11-06, C11-07): questions the app and `packages/api` ask in many places
// have one answer each, so a change reaches all of them.
//   node --test apps/app/scripts/shared-helpers.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const offenders = (dirs, pattern, allowed = new Set()) =>
  dirs
    .flatMap((dir) => sources(path.join(root, dir)))
    .map((file) => path.relative(root, file))
    .filter((file) => !allowed.has(file))
    .filter((file) => pattern.test(readFileSync(path.join(root, file), 'utf8')));

test('AC-003: app and api collapse spaces only through collapseSpaces from core', () => {
  assert.deepEqual(offenders(['apps/app/src', 'packages/api/src'], /\\s\+\/g,\s*' '/), []);
});

test('AC-004: only src/lib/installed-web-app.ts asks whether the app runs from the home screen', () => {
  const allowed = new Set(['apps/app/src/lib/installed-web-app.ts']);
  assert.deepEqual(
    offenders(['apps/app/src'], /display-mode:\s*standalone|\.standalone\b/, allowed),
    [],
  );
});
