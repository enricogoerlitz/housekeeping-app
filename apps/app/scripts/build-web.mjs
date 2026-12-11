// `pnpm build:web` (spec 0014, spec 0110): the static web export of one variant of the app.
// EXPO_PUBLIC_APP_VARIANT chooses Housekeeping (unset, `home`, into dist/) or Sport (`sport`, into
// dist-sport/); an unknown value stops here, before anything is exported (AC-023). Then
// finish-web-export.mjs (CSP, the Sport head and files, service worker, version.json) and
// check-web-export.mjs verify the result.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { appVariant, VARIANTS, webOriginProblems } from './app-variant.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`build-web: ${message}`);
  process.exit(1);
}

let variant;
try {
  variant = appVariant(process.env.EXPO_PUBLIC_APP_VARIANT);
} catch (error) {
  fail(error.message);
}
const problems = webOriginProblems(process.env);
if (problems.length > 0) fail(problems.join('; '));

const { dist } = VARIANTS[variant];
// The value the bundle reads, also when it was unset (`home`).
const env = { ...process.env, EXPO_PUBLIC_APP_VARIANT: variant };

function run(command, args) {
  const result = spawnSync(command, args, { cwd: appDir, env, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

rmSync(path.join(appDir, dist), { recursive: true, force: true });
run('pnpm', ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', dist]);
run(process.execPath, ['scripts/finish-web-export.mjs', dist]);
run(process.execPath, ['scripts/check-web-export.mjs', dist]);
console.log(`build-web: ${VARIANTS[variant].title} in ${dist}/`);
