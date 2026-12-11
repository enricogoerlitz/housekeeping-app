// Global setup of the walk-through against the local backend (spec 0003, AC-033/AC-034):
// 1. `pnpm db:reset`: migrations, test accounts and the demo households, dated from today.
// 2. The production web export (`build:web`: CSP and service worker) with the developer switch,
//    the local Supabase values and the app version 2026.12.4 (spec 0014). EXPO_PUBLIC_* values are baked in at export time, so the
//    export is rebuilt whenever they, the app sources or the export itself changed.
// 3. A static server on 127.0.0.1:8790 — the only e2e origin the edge functions' CORS and the
//    Supabase redirect URLs allow. A running server is reused only when it serves this export
//    (serve.mjs `/__e2e`, spec 0031 AC-023); any other stops the setup with its PID.
// 4. The same for the Sport build (spec 0110, AC-031): `dist-sport` on 127.0.0.1:8791. Both
//    builds know both e2e addresses, so "Zu Sport" and "Zu Zuhause" stay inside the suite.
//
// Environment values come from `.env` (loaded into this process only, never printed) or, in CI,
// from the job environment. E2E_SKIP_RESET=1 skips the reset; E2E_REBUILD=1 forces the export.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const E2E_PORT = 8790;
/** The static server of the Sport build (spec 0110, AC-031). */
export const E2E_SPORT_PORT = 8791;
/**
 * The version the e2e export is built as (spec 0014): far above every minimum version a migration
 * may set, so no test but rundgang-version ever sees the lock screen (spec 0031, AC-021).
 */
export const E2E_APP_VERSION = '2099.12.1';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const dist = path.join(repo, 'apps/app/dist');
const distSport = path.join(repo, 'apps/app/dist-sport');
const markerFiles = {
  home: path.join(repo, 'tmp/e2e/build-marker.json'),
  sport: path.join(repo, 'tmp/e2e/build-marker-sport.json'),
} as const;
type Variant = keyof typeof markerFiles;

const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): void {
  const result = spawnSync(command, args, { cwd: repo, stdio: 'inherit', env });
  if (result.status !== 0) throw new Error(`e2e setup: ${command} ${args.join(' ')} failed`);
}

function git(args: string[]): string {
  const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  return result.status === 0 ? result.stdout : '';
}

/** Everything the export depends on: the public values and the state of the sources. */
function buildInputs(env: NodeJS.ProcessEnv): string {
  const sources = ['apps/app', 'packages', 'pnpm-lock.yaml'];
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--', ...sources])
    .split('\n')
    .filter(Boolean)
    .map((file) => `${file}:${sha256(readFileSync(path.join(repo, file)))}`)
    .join('\n');
  return sha256(
    [
      env.EXPO_PUBLIC_SUPABASE_URL,
      env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      env.EXPO_PUBLIC_DEV_LOGIN,
      env.EXPO_PUBLIC_APP_VERSION,
      env.EXPO_PUBLIC_APP_VARIANT,
      env.EXPO_PUBLIC_HOME_WEB_ORIGIN,
      env.EXPO_PUBLIC_SPORT_WEB_ORIGIN,
      git(['rev-parse', 'HEAD']),
      git(['diff', 'HEAD', '--', ...sources]),
      untracked,
    ].join('\0'),
  );
}

function indexHash(root: string = dist): string | undefined {
  const index = path.join(root, 'index.html');
  return existsSync(index) ? sha256(readFileSync(index)) : undefined;
}

function buildIfStale(env: NodeJS.ProcessEnv, variant: Variant = 'home'): void {
  const root = variant === 'sport' ? distSport : dist;
  const markerFile = markerFiles[variant];
  env = { ...env, EXPO_PUBLIC_APP_VARIANT: variant };
  const inputs = buildInputs(env);
  let marker: { inputs?: string; index?: string } = {};
  try {
    marker = JSON.parse(readFileSync(markerFile, 'utf8')) as typeof marker;
  } catch {
    // No marker yet: build.
  }
  const current = indexHash(root);
  if (!process.env.E2E_REBUILD && current && marker.inputs === inputs && marker.index === current) {
    console.log(`e2e setup: ${variant} web export is up to date.`);
    return;
  }
  console.log(`e2e setup: exporting the ${variant} web build with the developer switch …`);
  run('pnpm', ['--filter', '@housekeeping/app', 'build:web'], env);
  mkdirSync(path.dirname(markerFile), { recursive: true });
  writeFileSync(markerFile, JSON.stringify({ inputs, index: indexHash(root) }));
}

/** True when anything answers HTTP on the port. */
async function serverResponds(port: number): Promise<boolean> {
  try {
    await fetch(`http://127.0.0.1:${port}/`);
    return true;
  } catch {
    return false;
  }
}

/** What a `serve.mjs` on a port says about itself (`/__e2e`), if anything. */
interface ServerIdentity {
  dist?: unknown;
  index?: unknown;
  pid?: unknown;
}

/** The process listening on `port`, for the message when it does not name itself. */
function listeningPid(port: number): string {
  const result = spawnSync('lsof', ['-t', `-iTCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
  return (result.stdout ?? '').trim().split('\n').filter(Boolean).join(', ') || 'unknown';
}

/**
 * What listens on `port` (spec 0031, AC-023): "free", or "own" when it is a `serve.mjs` of the
 * export in `root` (same dist path, same index.html). Anything else, e.g. a server of another
 * worktree or an older serve.mjs, would test a foreign build: the setup stops and names its PID.
 */
export async function serverOnPort(port: number, root: string): Promise<'free' | 'own'> {
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/__e2e`);
  } catch {
    return 'free';
  }
  let identity: ServerIdentity = {};
  try {
    identity = (await response.json()) as ServerIdentity;
  } catch {
    // Not a serve.mjs that names itself: an older one answers with index.html.
  }
  const own = path.resolve(root);
  const hash = indexHash(own);
  if (identity.dist === own && hash !== undefined && identity.index === hash) return 'own';
  const pid = typeof identity.pid === 'number' ? String(identity.pid) : listeningPid(port);
  const serving = typeof identity.dist === 'string' ? `, serves ${identity.dist}` : '';
  throw new Error(
    `e2e setup: port ${port} is taken by a server that does not serve ${own} ` +
      `(PID ${pid}${serving}). Stop it and run again.`,
  );
}

/** Starts serve.mjs on the port, or reuses one there that serves this export. */
async function startServer(root: string, port: number): Promise<ChildProcess | undefined> {
  if ((await serverOnPort(port, root)) === 'own') {
    console.log(`e2e setup: reusing the server of this export on port ${port}.`);
    return undefined;
  }
  const server = spawn(process.execPath, [path.join(here, 'serve.mjs'), root, String(port)], {
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await serverResponds(port)) return server;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error(`e2e setup: the static server did not start on port ${port}`);
}

/** Loads the root .env into this process (values never printed) and checks the public values. */
export function loadEnv(): void {
  const envFile = path.join(repo, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  for (const name of ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) {
    if (!process.env[name]?.trim()) throw new Error(`e2e setup: ${name} is not set`);
  }
  const host = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('e2e setup: EXPO_PUBLIC_SUPABASE_URL must point at the local Supabase');
  }
}

/** `pnpm db:reset` unless E2E_SKIP_RESET is set. */
export function resetDatabase(): void {
  if (!process.env.E2E_SKIP_RESET) run('pnpm', ['db:reset']);
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  loadEnv();
  resetDatabase();
  // A release version, so the version check runs as in production (rundgang-version.spec.ts).
  const env = {
    ...process.env,
    EXPO_PUBLIC_DEV_LOGIN: '1',
    EXPO_PUBLIC_APP_VERSION: E2E_APP_VERSION,
    EXPO_PUBLIC_HOME_WEB_ORIGIN: `http://127.0.0.1:${E2E_PORT}`,
    EXPO_PUBLIC_SPORT_WEB_ORIGIN: `http://127.0.0.1:${E2E_SPORT_PORT}`,
  };
  buildIfStale(env, 'home');
  buildIfStale(env, 'sport');
  const server = await startServer(dist, E2E_PORT);
  const sportServer = await startServer(distSport, E2E_SPORT_PORT);
  return async () => {
    server?.kill();
    sportServer?.kill();
  };
}
