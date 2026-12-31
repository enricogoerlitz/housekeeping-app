// The delivery jobs of preview.yml and release.yml have an environment and therefore install no
// packages (spec 0014, decision 3). What they run must start from a checkout without node_modules:
// a package imported anywhere in the chain fails only there, after the delivery (31.12.2026).
//
//   node --test scripts/release/no-packages.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const checkout = mkdtempSync(path.join(tmpdir(), 'no-packages-'));
after(() => rmSync(checkout, { recursive: true, force: true }));
for (const part of ['package.json', 'scripts', 'apps/app/package.json', 'apps/app/scripts']) {
  cpSync(path.join(repo, part), path.join(checkout, part), {
    recursive: true,
    filter: (source) => path.basename(source) !== 'node_modules',
  });
}
const run = (...args) =>
  spawnSync(process.execPath, args, { cwd: checkout, encoding: 'utf8', env: { PATH: '' } });

test('the scan for secrets of release.yml runs without packages', () => {
  const dist = path.join(checkout, 'dist');
  mkdirSync(dist);
  writeFileSync(path.join(dist, 'index.html'), '<html></html>');
  const { status, stdout, stderr } = run('apps/app/scripts/check-web-export.mjs', '--scan', dist);
  assert.equal(status, 0, stdout + stderr);
});

test('verify.mjs of preview.yml and release.yml starts without packages', () => {
  const { stderr } = run(
    '--input-type=module',
    '-e',
    "await import('./scripts/release/verify.mjs')",
  );
  assert.equal(stderr, '');
});
