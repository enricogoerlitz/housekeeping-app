// The cloud sections of supabase/config.toml and their preparation in the runner (spec 0014,
// Task 7; AC-040, plan decision 6 and threat model „Offene Weiterleitung über Platzhalter“).
//
// The Supabase CLI 3.2.0 picks [remotes.<name>] by its literal project_id; an env() there is not
// resolved for the match, and an unset one breaks every local command. So the committed sections
// carry placeholders, and scripts/ci/supabase-remote.mjs puts the ref of the job's environment
// into a copy that is never committed.
//
//   node --test scripts/ci/supabase-config.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { PLACEHOLDER_REFS, prepareRemoteConfig } from './supabase-remote.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const configPath = path.join(root, 'supabase/config.toml');
const config = readFileSync(configPath, 'utf8');
const tmp = mkdtempSync(path.join(root, 'tmp', 'supabase-config-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** { "<section>": { key: raw value } } of a TOML file of our shape (one key per line). */
function sections(text) {
  const out = {};
  let current = '';
  out[current] = {};
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (line === '' || line.startsWith('#')) continue;
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header) {
      current = header[1];
      out[current] ??= {};
      continue;
    }
    const pair = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(line);
    if (pair) out[current][pair[1]] = pair[2];
  }
  return out;
}

/** Multi-line arrays joined, so `key = [ … ]` is one line. */
const joinArrays = (text) =>
  text.replace(/=\s*\[([^\]]*)\]/g, (_m, items) => `= [${items.replace(/\s*\n\s*/g, ' ').trim()}]`);

const parsed = sections(joinArrays(config));
const ENVIRONMENTS = { production: 'PRODUCTION', preview: 'PREVIEW' };
const REF = 'abcdefghijklmnopqrst';
const input = (environment, overrides = {}) => {
  const webOrigin =
    environment === 'production'
      ? 'https://brave.example.azurestaticapps.net'
      : 'https://island.example.azurestaticapps.net';
  const sportWebOrigin =
    environment === 'production' ? 'https://sport.example.test' : 'https://test.sport.example.test';
  return {
    environment,
    ref: REF,
    supabaseUrl: `https://${REF}.supabase.co`,
    webOrigin,
    webOriginWildcard: `${webOrigin}/**`,
    sportWebOrigin,
    sportWebOriginWildcard: `${sportWebOrigin}/**`,
    ...overrides,
  };
};

describe('AC-040: committed cloud sections', () => {
  test('the local project stays as it is: its own project_id, e-mail on, local redirects', () => {
    assert.equal(parsed['']['project_id'], '"housekeeping-app"');
    assert.equal(parsed['auth.email'].enabled, 'true');
    assert.match(parsed.auth.site_url, /localhost/);
  });

  test('spec 0110, AC-037: locally the sport build on port 8082 may be a redirect target, site URL stays Housekeeping', () => {
    assert.equal(parsed.auth.site_url, '"http://localhost:8081"');
    const local = parsed.auth.additional_redirect_urls;
    assert.ok(local.includes('"http://localhost:8082"'), local);
    assert.ok(local.includes('"http://localhost:8082/**"'), local);
  });

  test('spec 0110, AC-031: the e2e server of the sport build (port 8791) may be a redirect target', () => {
    const local = parsed.auth.additional_redirect_urls;
    assert.ok(local.includes('"http://127.0.0.1:8791"'), local);
    assert.ok(local.includes('"http://127.0.0.1:8791/**"'), local);
  });

  for (const [environment, prefix] of Object.entries(ENVIRONMENTS)) {
    const section = (name) => parsed[`remotes.${environment}${name ? `.${name}` : ''}`];

    test(`[remotes.${environment}]: placeholder project_id, never a real ref in the repo`, () => {
      assert.equal(section('').project_id, `"${PLACEHOLDER_REFS[environment]}"`);
      assert.match(PLACEHOLDER_REFS[environment], /^[a-z]{20}$/);
    });

    test(`[remotes.${environment}]: site URL and redirects only from env(), exactly the two web addresses (spec 0110, AC-034)`, () => {
      // Decision 7 of spec 0110: the site URL stays Housekeeping; the sport address joins the
      // redirects, nothing else.
      assert.equal(section('auth').site_url, `"env(${prefix}_WEB_ORIGIN)"`);
      assert.equal(
        section('auth').additional_redirect_urls,
        `["env(${prefix}_WEB_ORIGIN)", "env(${prefix}_WEB_ORIGIN_WILDCARD)", "env(${prefix}_SPORT_WEB_ORIGIN)", "env(${prefix}_SPORT_WEB_ORIGIN_WILDCARD)"]`,
      );
    });

    test(`[remotes.${environment}]: e-mail sign-in off, TLS only`, () => {
      assert.equal(section('auth.email').enabled, 'false');
      assert.equal(section('db.ssl_enforcement').enabled, 'true');
    });

    test(`[remotes.${environment}]: nothing else is overridden (hook, Google, API schemas, seed from the base)`, () => {
      const keys = Object.entries(parsed)
        .filter(
          ([name]) =>
            name === `remotes.${environment}` || name.startsWith(`remotes.${environment}.`),
        )
        .flatMap(([name, pairs]) => Object.keys(pairs).map((key) => `${name}.${key}`))
        .sort();
      assert.deepEqual(keys, [
        `remotes.${environment}.auth.additional_redirect_urls`,
        `remotes.${environment}.auth.email.enabled`,
        `remotes.${environment}.auth.site_url`,
        `remotes.${environment}.db.ssl_enforcement.enabled`,
        `remotes.${environment}.project_id`,
        // Spec 0071, decision 1: production is on the Pro plan, which switches them on.
        ...(environment === 'production'
          ? [`remotes.${environment}.storage.image_transformation.enabled`]
          : []),
      ]);
    });
  }

  test('spec 0071: image transformations stay off in production (own previews)', () => {
    assert.equal(parsed['remotes.production.storage.image_transformation'].enabled, 'false');
  });

  test('no localhost and no wildcard host in any cloud section', () => {
    const cloud = config.slice(config.indexOf('[remotes.'));
    assert.doesNotMatch(cloud, /localhost|127\.0\.0\.1|https?:\/\/\*/);
  });

  test('what the cloud inherits from the base: hook on, Google on from env(), schemas public and graphql_public', () => {
    assert.equal(parsed['auth.hook.before_user_created'].enabled, 'true');
    assert.equal(
      parsed['auth.hook.before_user_created'].uri,
      '"pg-functions://postgres/private/before_user_created_hook"',
    );
    assert.equal(parsed['auth.external.google'].enabled, 'true');
    assert.equal(parsed['auth.external.google'].client_id, '"env(GOOGLE_CLIENT_ID)"');
    assert.equal(parsed['auth.external.google'].secret, '"env(GOOGLE_CLIENT_SECRET)"');
    assert.equal(parsed['auth.external.google'].skip_nonce_check, 'false');
    assert.equal(parsed.api.schemas, '["public", "graphql_public"]');
    assert.equal(parsed.auth.enable_anonymous_sign_ins, 'false');
    assert.equal(parsed['auth.sms'].enabled, 'false');
    assert.equal(parsed.auth.enable_signup, 'true');
  });
});

describe('preparing the copy in the runner', () => {
  test('puts the ref into the section of the environment and drops the other cloud section', () => {
    const prepared = prepareRemoteConfig(config, input('preview'));
    const out = sections(joinArrays(prepared));
    assert.equal(out['remotes.preview'].project_id, `"${REF}"`);
    assert.ok(!Object.keys(out).some((name) => name.startsWith('remotes.production')));
    assert.ok(!prepared.includes(PLACEHOLDER_REFS.preview));
    // The rest of the file is untouched.
    assert.equal(
      prepared.slice(0, config.indexOf('[remotes.')),
      config.slice(0, config.indexOf('[remotes.')),
    );
  });

  test('AC-013: the ref must be the project of the environment’s Supabase address', () => {
    assert.throws(
      () =>
        prepareRemoteConfig(
          config,
          input('production', { supabaseUrl: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co' }),
        ),
      /SUPABASE_PROJECT_REF passt nicht/,
    );
  });

  test('a ref that is not 20 lowercase letters is refused', () => {
    for (const ref of ['', 'abc', 'ABCDEFGHIJKLMNOPQRST', `${REF}"\n[x]`]) {
      assert.throws(
        () => prepareRemoteConfig(config, input('preview', { ref })),
        /SUPABASE_PROJECT_REF/,
      );
    }
  });

  test('open redirect: only https://<host> of the environment, no path, no wildcard host, no localhost', () => {
    for (const webOrigin of [
      'http://island.example.azurestaticapps.net',
      'https://island.example.azurestaticapps.net/',
      'https://island.example.azurestaticapps.net/app',
      'https://*.azurestaticapps.net',
      'https://localhost:8081',
      'https://127.0.0.1',
      'https://island.example.azurestaticapps.net?x=1',
      '',
    ]) {
      assert.throws(
        () =>
          prepareRemoteConfig(
            config,
            input('preview', { webOrigin, webOriginWildcard: `${webOrigin}/**` }),
          ),
        /WEB_ORIGIN/,
        webOrigin,
      );
    }
  });

  test('the wildcard redirect must be exactly <origin>/**', () => {
    assert.throws(
      () =>
        prepareRemoteConfig(
          config,
          input('preview', { webOriginWildcard: 'https://evil.example/**' }),
        ),
      /WEB_ORIGIN_WILDCARD/,
    );
  });

  test('spec 0110, AC-034: the sport address follows the same rules (https://<host>, no path, no wildcard, no localhost)', () => {
    for (const sportWebOrigin of [
      'http://test.sport.example.test',
      'https://test.sport.example.test/',
      'https://test.sport.example.test/sport',
      'https://*.example.test',
      'https://localhost:8082',
      'https://fremd.example/sport',
      '',
    ]) {
      assert.throws(
        () =>
          prepareRemoteConfig(
            config,
            input('preview', { sportWebOrigin, sportWebOriginWildcard: `${sportWebOrigin}/**` }),
          ),
        /PREVIEW_SPORT_WEB_ORIGIN/,
        sportWebOrigin,
      );
    }
  });

  test('spec 0110, AC-034: the sport wildcard redirect must be exactly <sport origin>/**', () => {
    assert.throws(
      () =>
        prepareRemoteConfig(
          config,
          input('production', { sportWebOriginWildcard: 'https://fremd.example/**' }),
        ),
      /PRODUCTION_SPORT_WEB_ORIGIN_WILDCARD/,
    );
  });

  test('an unknown environment or a file without the placeholder is refused', () => {
    assert.throws(() => prepareRemoteConfig(config, input('staging')), /Umgebung/);
    const prepared = prepareRemoteConfig(config, input('preview'));
    assert.throws(() => prepareRemoteConfig(prepared, input('preview')), /Platzhalter/);
  });

  test('the CLI writes the prepared file and prints neither ref nor addresses', () => {
    const file = path.join(tmp, 'config.toml');
    writeFileSync(file, config);
    const env = input('production');
    const result = spawnSync(
      process.execPath,
      [path.join(root, 'scripts/ci/supabase-remote.mjs'), 'production', '--file', file],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_ACTIONS: '',
          SUPABASE_PROJECT_REF: REF,
          PRODUCTION_SUPABASE_URL: env.supabaseUrl,
          PRODUCTION_WEB_ORIGIN: env.webOrigin,
          PRODUCTION_WEB_ORIGIN_WILDCARD: env.webOriginWildcard,
          PRODUCTION_SPORT_WEB_ORIGIN: env.sportWebOrigin,
          PRODUCTION_SPORT_WEB_ORIGIN_WILDCARD: env.sportWebOriginWildcard,
          GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(file, 'utf8'), new RegExp(`project_id = "${REF}"`));
    const output = `${result.stdout}${result.stderr}`;
    assert.ok(
      !output.includes(REF) &&
        !output.includes(env.webOrigin) &&
        !output.includes(env.sportWebOrigin),
      output,
    );
  });

  test('the CLI refuses to run without GOOGLE_CLIENT_ID (config push would turn Google off)', () => {
    const file = path.join(tmp, 'config-no-google.toml');
    writeFileSync(file, config);
    const env = input('preview');
    const result = spawnSync(
      process.execPath,
      [path.join(root, 'scripts/ci/supabase-remote.mjs'), 'preview', '--file', file],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_ACTIONS: '',
          SUPABASE_PROJECT_REF: REF,
          PREVIEW_SUPABASE_URL: env.supabaseUrl,
          PREVIEW_WEB_ORIGIN: env.webOrigin,
          PREVIEW_WEB_ORIGIN_WILDCARD: env.webOriginWildcard,
          PREVIEW_SPORT_WEB_ORIGIN: env.sportWebOrigin,
          PREVIEW_SPORT_WEB_ORIGIN_WILDCARD: env.sportWebOriginWildcard,
          GOOGLE_CLIENT_ID: '',
        },
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /GOOGLE_CLIENT_ID/);
    assert.equal(readFileSync(file, 'utf8'), config);
  });
});

// The Supabase CLI of the repository validates offline (`config validate` never contacts the API
// and reads no .env without --resolve-env). Skipped where it is not installed.
const cli = path.join(root, 'node_modules/.bin/supabase');
// The npm shim exists even where the CLI binary was not downloaded (e.g. CI installs without
// the package's postinstall), so probe the binary itself.
const cliRuns = existsSync(cli) && spawnSync(cli, ['--version'], { encoding: 'utf8' }).status === 0;
describe(
  'Supabase CLI: config validate',
  { skip: !cliRuns && 'supabase CLI binary not available' },
  () => {
    const validate = (text) => {
      const workdir = mkdtempSync(path.join(tmp, 'validate-'));
      mkdirSync(path.join(workdir, 'supabase'));
      cpSync(path.join(root, 'supabase/functions'), path.join(workdir, 'supabase/functions'), {
        recursive: true,
      });
      writeFileSync(path.join(workdir, 'supabase/config.toml'), text);
      // The report format is requested explicitly: by default the CLI prints text (JSON only when
      // it detects an agent), so CI and terminals would otherwise differ.
      const result = spawnSync(
        cli,
        ['config', 'validate', '--output-format', 'json', '--workdir', workdir],
        { encoding: 'utf8' },
      );
      return {
        status: result.status,
        report: JSON.parse(result.stdout.slice(result.stdout.indexOf('{'))),
      };
    };

    test('the committed config is valid and names both cloud sections', () => {
      const { status, report } = validate(config);
      assert.equal(status, 0, JSON.stringify(report.errors));
      assert.deepEqual([...report.remotes].sort(), ['preview', 'production']);
    });

    test('the prepared copy is valid and has only the one cloud section', () => {
      const { status, report } = validate(prepareRemoteConfig(config, input('production')));
      assert.equal(status, 0, JSON.stringify(report.errors));
      assert.deepEqual(report.remotes, ['production']);
    });
  },
);

// Spec 0198, REQ-005 (Review 11, S-02): the edge functions' npm packages, the indirect ones too,
// are pinned with integrity hashes. `supabase functions deploy` bundles with Deno, which reads
// supabase/functions/deno.lock next to deno.json and refuses a package whose hash differs; a
// version changed in deno.json without the lock would not be checked at all.
describe('edge functions lock (spec 0198, REQ-005)', () => {
  const functions = path.join(root, 'supabase/functions');

  test('AC-007: deno.lock pins exactly the imports of deno.json, each package with its hash', () => {
    assert.ok(existsSync(path.join(functions, 'deno.lock')), 'supabase/functions/deno.lock fehlt');
    const imports = Object.values(
      JSON.parse(readFileSync(path.join(functions, 'deno.json'), 'utf8')).imports,
    ).sort();
    const lock = JSON.parse(readFileSync(path.join(functions, 'deno.lock'), 'utf8'));
    // Deno 2.1 of the edge runtime (Supabase CLI 3.2.0) reads version 4 only.
    assert.equal(lock.version, '4');
    assert.deepEqual(Object.keys(lock.specifiers).sort(), imports);
    assert.deepEqual([...lock.workspace.dependencies].sort(), imports);
    for (const specifier of imports) {
      const [, name, version] = /^npm:(.+)@([^@]+)$/.exec(specifier) ?? [];
      assert.equal(lock.specifiers[specifier], version, specifier);
      assert.ok(lock.npm[`${name}@${version}`], `${specifier} without its package`);
    }
    for (const [name, entry] of Object.entries(lock.npm)) {
      assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]+=*$/, name);
    }
  });

  test('AC-007: a package in both locks has the same hash in deno.lock as in pnpm-lock.yaml', () => {
    const lock = JSON.parse(readFileSync(path.join(functions, 'deno.lock'), 'utf8'));
    const pnpm = readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8');
    let compared = 0;
    for (const [name, entry] of Object.entries(lock.npm)) {
      const quoted = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
      const known = new RegExp(`^  '?${quoted}'?:\\n    resolution: \\{integrity: (\\S+)\\}`, 'm');
      const integrity = known.exec(pnpm)?.[1];
      if (integrity === undefined) continue;
      assert.equal(entry.integrity, integrity, name);
      compared += 1;
    }
    // zod and supabase-js are in both: the comparison never runs empty.
    assert.ok(compared >= 2, `only ${compared} packages compared`);
  });
});
