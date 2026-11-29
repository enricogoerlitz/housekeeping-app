// Spec 0071 (security check): the nightly sweep's edge function accepts exactly the object names
// of household-media that the storage policies accept (private.media_household_id). If they drift
// apart, the function refuses the whole run and no orphaned photo is deleted any more.
//
//   node --test scripts/ci/media-names.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The pattern of the newest migration that defines private.media_household_id. */
function databasePattern() {
  const dir = path.join(root, 'supabase/migrations');
  const latest = readdirSync(dir)
    .sort()
    .map((file) => readFileSync(path.join(dir, file), 'utf8'))
    .filter((sql) => /function private\.media_household_id/.test(sql))
    .at(-1);
  const pattern = /when p_name ~ '([^']+)'/.exec(latest ?? '')?.[1];
  assert.ok(pattern, 'no pattern in private.media_household_id');
  return new RegExp(pattern);
}

/** MEDIA_NAME of supabase/functions/media-sweep/handler.ts, rebuilt from its source. */
function handlerPattern() {
  const source = readFileSync(path.join(root, 'supabase/functions/media-sweep/handler.ts'), 'utf8');
  const uuid = /const UUID = '([^']+)'/.exec(source)?.[1];
  const template = /const MEDIA_NAME = new RegExp\(\s*`([^`]+)`/.exec(source)?.[1];
  assert.ok(uuid && template, 'MEDIA_NAME not found in media-sweep/handler.ts');
  return new RegExp(template.replaceAll('${UUID}', uuid).replaceAll('\\\\', '\\'));
}

test('the sweep function and the storage policies accept the same photo names', () => {
  const database = databasePattern();
  const handler = handlerPattern();
  const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
  const base = `${id(1)}/recipes/${id(2)}/${id(3)}`;
  const samples = [
    `${base}.jpg`,
    `${base}.thumb.jpg`,
    `${base}.thumb.thumb.jpg`,
    `${base}.small.jpg`,
    `${base}.mp4`,
    `${id(1)}/activities/${id(2)}/${id(3)}.jpg`,
    `${id(1)}/restaurants/${id(2)}/${id(3)}.thumb.jpg`,
    `${id(1)}/other/${id(2)}/${id(3)}.jpg`,
    `${id(1)}/recipes/../${id(3)}.jpg`,
    `x${base}.jpg`,
    `${base}.jpgx`,
  ];
  for (const sample of samples) {
    assert.equal(handler.test(sample), database.test(sample), sample);
  }
  assert.ok(handler.test(`${base}.thumb.jpg`), 'a preview is accepted');
});
