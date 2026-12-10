// Review 0003, N-1 (spec 0033, REQ-005, AC-014): iOS must never offer "Kontakt autom. ausfüllen".
// Only `TextField` from @housekeeping/ui gives a field the attributes against it, so the app has
// no raw `TextInput`, `<input>` or `<textarea>`. The same check for packages/ui lives in
// packages/ui/src/text-inputs.test.ts; it is split so each package's tests read only their own
// files and the CI cache of one package is never stale after a change in the other.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const RAW_INPUT = /<TextInput\b|<input\b|<textarea\b|createElement\(['"](input|textarea)['"]\)/;

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

test('AC-014: every text field of the app is a TextField', () => {
  const raw = sources(srcDir).filter((file) => RAW_INPUT.test(readFileSync(file, 'utf8')));
  assert.deepEqual(raw, []);
});
