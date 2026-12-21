// The e2e shards by measured duration (spec 0166). Playwright's own --shard splits by test count,
// so one shard ran 25 minutes and another 13. Here the files are spread longest first, each to the
// shard with the least time so far (durations from e2e/durations.json; a file without a value
// counts as the median). Every spec file lands in exactly one shard.
//
//   node scripts/ci/e2e-shards.mjs 3/8           → the Playwright filters of shard 3 of 8
//   node scripts/ci/e2e-shards.mjs --update LOG… → e2e/durations.json from CI logs of a green run
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const E2E = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'e2e');
const DURATIONS = path.join(E2E, 'durations.json');

/** The files split into `count` shards, each sorted by name. */
export function planShards(files, durations, count) {
  const known = Object.values(durations).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : 1;
  const seconds = (file) => durations[file] ?? median;
  const order = [...files].sort((a, b) => seconds(b) - seconds(a) || a.localeCompare(b));
  const shards = Array.from({ length: count }, () => ({ files: [], total: 0 }));
  for (const file of order) {
    const target = shards.reduce((least, shard) => (shard.total < least.total ? shard : least));
    target.files.push(file);
    target.total += seconds(file);
  }
  return shards.map((shard) => shard.files.sort());
}

/** A Playwright file filter that matches this file name only. */
export function fileFilter(file) {
  return `/${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
}

const UNIT = { ms: 0.001, s: 1, m: 60 };

/** Seconds per spec file from list-reporter lines: passed tests only, both projects summed. */
export function durationsFromLog(log) {
  const sums = {};
  for (const line of log.split('\n')) {
    const match = /✓\s+\d+\s+\[[^\]]+\]\s+›\s+([^\s:]+\.spec\.ts):.*\(([\d.]+)(ms|s|m)\)\s*$/.exec(
      line,
    );
    if (!match) continue;
    const [, file, value, unit] = match;
    sums[file] = Math.round(((sums[file] ?? 0) + Number(value) * UNIT[unit]) * 10) / 10;
  }
  return sums;
}

/** Every spec file under `root` (paths relative to it), as playwright.config.ts finds them: the
 * dev-mode smoke tests have their own config. */
export function specFiles(root = E2E) {
  return readdirSync(root, { recursive: true })
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => name.endsWith('.spec.ts'))
    .filter((name) => !/(^|\/)(dev|node_modules)\//.test(name))
    .sort();
}

function main(args) {
  if (args[0] === '--update') {
    const sums = durationsFromLog(
      args
        .slice(1)
        .map((file) => readFileSync(file, 'utf8'))
        .join('\n'),
    );
    const sorted = Object.fromEntries(Object.entries(sums).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(DURATIONS, `${JSON.stringify(sorted, null, 2)}\n`);
    console.error(
      `${Object.keys(sorted).length} Dateien nach ${path.relative(process.cwd(), DURATIONS)}`,
    );
    return;
  }
  const match = /^(\d+)\/(\d+)$/.exec(args[0] ?? '');
  if (!match || Number(match[1]) < 1 || Number(match[1]) > Number(match[2])) {
    console.error('Aufruf: node scripts/ci/e2e-shards.mjs <k>/<n> | --update <log>…');
    process.exit(2);
  }
  const durations = JSON.parse(readFileSync(DURATIONS, 'utf8'));
  const shard = planShards(specFiles(), durations, Number(match[2]))[Number(match[1]) - 1];
  console.log(shard.map(fileFilter).join('\n'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
