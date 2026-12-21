// Structure of the GitHub workflows (spec 0014, Tasks 3 and 7 to 10). Workflows cannot
// run locally; this test and actionlint are their gate, the real runs follow in Task 13.
//
//   node --test scripts/ci/workflows.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.join(root, '.github/workflows');

const workflows = readdirSync(dir)
  .filter((file) => /\.ya?ml$/.test(file))
  .sort()
  .map((file) => {
    const text = readFileSync(path.join(dir, file), 'utf8');
    return { file, text, doc: parse(text) };
  });
const byFile = (file) => workflows.find((w) => w.file === file);

/** [{ workflow, id, job }] of every workflow. */
const allJobs = workflows.flatMap(({ file, doc }) =>
  Object.entries(doc.jobs ?? {}).map(([id, job]) => ({ workflow: file, id, job })),
);
const steps = (job) => job.steps ?? [];
const runs = (job) => steps(job).map((step) => step.run ?? '');

/** Required status checks of the rulesets (plan 0014, decision 28): the job names of checks.yml. */
const REQUIRED_CHECKS = [
  'Konventionen',
  'Geheimnisse',
  'Migrationen',
  'Prüfungen',
  'Datenbank (pgTAP)',
  'Integration (API)',
];
/** Jobs that skip on a docs-only pull request (AC-011); the others always run. */
const HEAVY = ['Prüfungen', 'Datenbank (pgTAP)', 'Integration (API)'];

/** Spec 0066: the agent secrets of a run, from the upsert step's outputs. */
const AGENT_SECRETS =
  '"FOUNDRY_PROJECT_ENDPOINT=$FOUNDRY_PROJECT_ENDPOINT" "FOUNDRY_HOUSEHOLD_AGENT=$FOUNDRY_HOUSEHOLD_AGENT" "FOUNDRY_HOUSEHOLD_AGENT_VERSION=$FOUNDRY_HOUSEHOLD_AGENT_VERSION"';

/**
 * Spec 0066, ADR-0019: the build job (no environment) builds the agents and the upsert of our own
 * code; the job with the environment checks its variables, logs in with OIDC to the Foundry
 * tenant, upserts before the functions are deployed and hands the version to the secrets.
 */
function assertFoundryUpsert(workflow, buildId, deployId, env) {
  const build = workflow.doc.jobs[buildId];
  const deploy = workflow.doc.jobs[deployId];
  assert.equal(build.environment, undefined, `${buildId} has no environment`);
  assert.ok(runs(build).includes('pnpm --filter @housekeeping/foundry build'));
  assert.ok(steps(build).some((step) => step.with?.name === 'foundry-agents'));
  assert.equal(deploy.permissions['id-token'], 'write');
  for (const name of [
    'FOUNDRY_AZURE_CLIENT_ID',
    'FOUNDRY_AZURE_TENANT_ID',
    'FOUNDRY_PROJECT_ENDPOINT',
  ])
    assert.equal(deploy.env[name], `\${{ vars.${name} }}`);
  const check = stepIndex(
    deploy,
    /for name in FOUNDRY_AZURE_CLIENT_ID FOUNDRY_AZURE_TENANT_ID FOUNDRY_PROJECT_ENDPOINT/,
  );
  assert.match(steps(deploy)[check].run, /::error::.*fehlt[\s\S]*exit 1/);
  const login = steps(deploy).findIndex(
    (step) =>
      step.uses?.startsWith('azure/login@') &&
      step.with?.['client-id'] === '${{ vars.FOUNDRY_AZURE_CLIENT_ID }}' &&
      step.with?.['tenant-id'] === '${{ vars.FOUNDRY_AZURE_TENANT_ID }}',
  );
  const upsertAt = stepIndex(deploy, new RegExp(`foundry-agents\\.cjs" --env ${env} --agents`));
  const deployAt = stepIndex(deploy, /^supabase functions deploy/);
  const secretsAt = stepIndex(deploy, /^supabase secrets set/);
  assert.ok(check < login && login < upsertAt && upsertAt < deployAt && deployAt < secretsAt);
  assert.equal(steps(deploy)[upsertAt].id, 'foundry');
  assert.deepEqual(steps(deploy)[secretsAt].env, {
    FOUNDRY_HOUSEHOLD_AGENT: '${{ steps.foundry.outputs.household_agent_name }}',
    FOUNDRY_HOUSEHOLD_AGENT_VERSION: '${{ steps.foundry.outputs.household_agent_version }}',
  });
}

describe('all workflows', () => {
  test('the old ci.yml is replaced by checks.yml', () => {
    assert.equal(byFile('ci.yml'), undefined);
    assert.ok(byFile('checks.yml'));
  });

  test('AC-062: every action and reusable workflow is pinned to a commit SHA', () => {
    const unpinned = [];
    for (const { workflow, id, job } of allJobs) {
      const refs = [job.uses, ...steps(job).map((step) => step.uses)].filter(Boolean);
      for (const ref of refs) {
        const pinned =
          ref.startsWith('./') ||
          /^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/.test(ref) ||
          /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(ref);
        if (!pinned) unpinned.push(`${workflow} ${id}: ${ref}`);
      }
    }
    assert.deepEqual(unpinned, []);
  });

  test('pinned actions name their version in a comment, for review and Dependabot', () => {
    for (const { file, text } of workflows) {
      for (const line of text.split('\n')) {
        if (/uses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}/.test(line)) {
          assert.match(line, /@[0-9a-f]{40} # v\d+(\.\d+)*$/, `${file}: ${line.trim()}`);
        }
      }
    }
  });

  test('no pull_request_target, default permissions contents: read', () => {
    for (const { file, doc } of workflows) {
      assert.ok(!('pull_request_target' in (doc.on ?? {})), file);
      assert.deepEqual(doc.permissions, { contents: 'read' }, file);
    }
  });

  test('no job with an environment installs packages', () => {
    for (const { workflow, id, job } of allJobs) {
      if (!job.environment) continue;
      for (const run of runs(job)) {
        assert.doesNotMatch(run, /\b(pnpm|npm|yarn)\s+(install|i|ci|add)\b/, `${workflow} ${id}`);
      }
      assert.ok(
        !steps(job).some((step) => step.uses?.startsWith('pnpm/action-setup@')),
        `${workflow} ${id} sets up pnpm`,
      );
    }
  });

  test('no set -x, no --debug', () => {
    for (const { workflow, id, job } of allJobs) {
      for (const run of runs(job)) {
        assert.doesNotMatch(run, /\bset\s+-[a-wyz]*x|--debug\b/, `${workflow} ${id}`);
      }
    }
  });

  test('AC-062: the repository passes its own check "Konventionen"', () => {
    const result = spawnSync(process.execPath, ['scripts/ci/conventions.mjs'], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_EVENT_NAME: '' },
    });
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  });
});

describe('checks.yml', () => {
  const checks = byFile('checks.yml');
  const jobs = Object.entries(checks?.doc.jobs ?? {});
  const job = (name) => jobs.find(([, j]) => j.name === name)?.[1];
  const runOf = (name) => runs(job(name) ?? {}).join('\n');

  test('AC-011 (spec 0031): runs on pull requests, after every merge to develop, when called and by hand', () => {
    const on = checks.doc.on;
    assert.deepEqual(Object.keys(on).sort(), [
      'pull_request',
      'push',
      'workflow_call',
      'workflow_dispatch',
    ]);
    assert.deepEqual(on.push, { branches: ['develop'] });
    // A corrected title or a new base reruns "Konventionen".
    assert.ok(on.pull_request.types.includes('edited'));
  });

  test('AC-006: no job has an environment, none reads a secret', () => {
    for (const [id, j] of jobs) assert.equal(j.environment, undefined, id);
    assert.doesNotMatch(checks.text, /secrets\./);
  });

  test('AC-002: the job names are exactly the required checks plus "Änderungen"', () => {
    const names = jobs.map(([, j]) => j.name);
    assert.deepEqual([...names].sort(), ['Änderungen', ...REQUIRED_CHECKS].sort());
  });

  test('AC-011: heavy jobs skip only on a docs-only PR; if "Änderungen" fails they run', () => {
    const changes = jobs.find(([, j]) => j.name === 'Änderungen');
    assert.ok(changes);
    const [changesId, changesJob] = changes;
    assert.ok(changesJob.outputs?.code);
    for (const name of HEAVY) {
      const j = job(name);
      assert.deepEqual([j.needs].flat(), [changesId], name);
      assert.equal(
        j.if,
        `\${{ !cancelled() && needs.${changesId}.outputs.code != 'false' }}`,
        name,
      );
    }
    for (const name of ['Konventionen', 'Geheimnisse', 'Migrationen']) {
      assert.equal(job(name).if, undefined, name);
      assert.equal(job(name).needs, undefined, name);
    }
    // Only pull requests can be docs-only; everything else counts as code.
    const script = runs(changesJob).join('\n');
    assert.match(script, /pull_request/);
    assert.match(script, /docs\/|\\\.md/);
  });

  test('pull request runs replace each other, called runs never cancel', () => {
    assert.match(
      checks.doc.concurrency['cancel-in-progress'],
      /github\.event_name == 'pull_request'/,
    );
    assert.match(checks.doc.concurrency.group, /github\.run_id/);
  });

  test('AC-011 (spec 0031): a push to develop has its own group per commit and is never cancelled', () => {
    const { group } = checks.doc.concurrency;
    assert.match(
      group,
      /github\.event_name == 'push' && github\.ref == 'refs\/heads\/develop' && format\('develop-\{0\}', github\.sha\)/,
    );
    // The pull request number comes first, the run id last: only a push to develop gets the
    // develop group, a release on main (push, called) keeps its run id.
    assert.ok(group.indexOf('pull_request.number') < group.indexOf("'develop-"));
    assert.ok(group.indexOf("'develop-") < group.indexOf('github.run_id'));
    assert.doesNotMatch(checks.doc.concurrency['cancel-in-progress'], /push/);
  });

  test('"Konventionen" runs the script and actionlint by digest', () => {
    assert.match(runOf('Konventionen'), /node scripts\/ci\/conventions\.mjs/);
    assert.match(runOf('Konventionen'), /rhysd\/actionlint(:[\w.]+)?@sha256:[0-9a-f]{64}/);
  });

  test('AC-008: "Geheimnisse" verifies the gitleaks download and scans the PR commits redacted', () => {
    const j = job('Geheimnisse');
    assert.match(j.env.GITLEAKS_VERSION, /^\d+\.\d+\.\d+$/);
    assert.match(j.env.GITLEAKS_SHA256, /^[0-9a-f]{64}$/);
    const script = runOf('Geheimnisse');
    assert.match(script, /sha256sum -c/);
    assert.match(script, /gitleaks"? git /);
    for (const flag of ['--redact', '--ignore-gitleaks-allow', '--log-opts=', '--config']) {
      assert.ok(script.includes(flag), flag);
    }
  });

  test('AC-009: "Migrationen" and "Geheimnisse" check out the full history with tags', () => {
    for (const name of ['Migrationen', 'Geheimnisse', 'Änderungen']) {
      const checkout = steps(job(name)).find((step) => step.uses?.startsWith('actions/checkout@'));
      assert.equal(checkout?.with?.['fetch-depth'], 0, name);
    }
    assert.match(runOf('Migrationen'), /node scripts\/ci\/migrations\.mjs --base "\$base"/);
  });

  test('AC-006: format, check, web build and pgTAP; AC-009 (spec 0031): the e2e suites only in e2e.yml', () => {
    assert.match(runOf('Prüfungen'), /pnpm format:check/);
    assert.match(runOf('Prüfungen'), /pnpm check/);
    assert.match(runOf('Prüfungen'), /pnpm build:web/);
    assert.match(runOf('Datenbank (pgTAP)'), /supabase db start/);
    assert.match(runOf('Datenbank (pgTAP)'), /supabase test db/);
    for (const { file, text } of workflows) {
      if (file !== 'e2e.yml') assert.doesNotMatch(text, /pnpm e2e/, file);
    }
    for (const file of ['checks.yml', 'preview.yml']) {
      assert.doesNotMatch(byFile(file).text, /e2e\.yml/, file);
    }
  });

  test('AC-014 (spec 0031): "Integration (API)" runs the API integration tests against a local stack without .env', () => {
    const j = job('Integration (API)');
    assert.ok(j, 'job "Integration (API)"');
    const script = runOf('Integration (API)');
    // The full stack (Auth, PostgREST, Storage, edge runtime) without the tools nobody tests.
    assert.match(script, /pnpm exec supabase start -x studio,logflare,vector(\s|$)/);
    assert.match(script, /pnpm test:integration/);
    assert.ok(
      script.indexOf('supabase start') < script.indexOf('pnpm test:integration'),
      'the stack starts before the tests',
    );
    assert.equal(j.env?.SUPABASE_LOCAL, '1');
    // Only the public local defaults of the Supabase CLI; no .env, no secret.
    assert.equal(j.env?.EXPO_PUBLIC_SUPABASE_URL, 'http://127.0.0.1:54321');
    assert.match(j.env?.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '', /^sb_publishable_/);
    assert.doesNotMatch(script, /\.env\b/);
  });

  test('no workflow names a push secret, key or function', () => {
    for (const file of readdirSync(path.join(root, '.github/workflows'))) {
      const text = readFileSync(path.join(root, '.github/workflows', file), 'utf8');
      assert.doesNotMatch(text, /va[p]id|push[-_]se[n]d|push[-_]key/i, file);
    }
  });
});

describe('infra/github rulesets (Task 10, decision 28)', () => {
  const read = (name) => {
    const file = path.join(root, 'infra/github', `ruleset-${name}.json`);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
  };
  const rulesets = { develop: read('develop'), main: read('main'), tags: read('tags') };
  const rule = (set, type) => set?.rules.find((r) => r.type === type);
  /** Every job name of checks.yml except the helper "Änderungen". */
  const checkJobNames = Object.values(byFile('checks.yml')?.doc.jobs ?? {})
    .map((j) => j.name)
    .filter((name) => name !== 'Änderungen')
    .sort();
  // The GitHub Actions app: only check runs from Actions can satisfy a required check.
  const GITHUB_ACTIONS_APP_ID = 15368;

  test('AC-001: three active rulesets, for develop, main and tags v*; develop and main without any bypass', () => {
    for (const [name, set] of Object.entries(rulesets)) {
      assert.ok(set, `infra/github/ruleset-${name}.json`);
      assert.equal(set.enforcement, 'active', name);
    }
    assert.deepEqual(rulesets.develop.bypass_actors, []);
    assert.deepEqual(rulesets.main.bypass_actors, []);
    assert.deepEqual(rulesets.develop.conditions.ref_name.include, ['refs/heads/develop']);
    assert.deepEqual(rulesets.main.conditions.ref_name.include, ['refs/heads/main']);
    assert.deepEqual(rulesets.tags.conditions.ref_name.include, ['refs/tags/v*']);
    assert.equal(rulesets.develop.target, 'branch');
    assert.equal(rulesets.main.target, 'branch');
    assert.equal(rulesets.tags.target, 'tag');
  });

  test('AC-001: develop and main take changes only through pull requests; no force push, no deletion', () => {
    for (const name of ['develop', 'main']) {
      const set = rulesets[name];
      assert.ok(rule(set, 'deletion'), name);
      assert.ok(rule(set, 'non_fast_forward'), name);
      const pr = rule(set, 'pull_request');
      assert.ok(pr, name);
      // One owner, and the hand-back merges itself: an approval could never be given.
      assert.equal(pr.parameters.required_approving_review_count, 0, name);
    }
  });

  test('AC-003, AC-066: develop allows squash and merge commit, main only merge commit', () => {
    const methods = (set) => [...rule(set, 'pull_request').parameters.allowed_merge_methods].sort();
    assert.deepEqual(methods(rulesets.develop), ['merge', 'squash']);
    assert.deepEqual(methods(rulesets.main), ['merge']);
  });

  test('AC-002: the required checks are exactly the job names of checks.yml, from GitHub Actions', () => {
    assert.deepEqual(checkJobNames, [...REQUIRED_CHECKS].sort());
    for (const name of ['develop', 'main']) {
      const checks = rule(rulesets[name], 'required_status_checks')?.parameters;
      assert.ok(checks, name);
      assert.deepEqual(
        checks.required_status_checks.map((c) => c.context).sort(),
        checkJobNames,
        name,
      );
      for (const c of checks.required_status_checks) {
        assert.equal(c.integration_id, GITHUB_ACTIONS_APP_ID, `${name}: ${c.context}`);
      }
      // "Up to date" is not required (decision 28).
      assert.equal(checks.strict_required_status_checks_policy, false, name);
    }
  });

  test('AC-020 (spec 0031, creation dropped 04.12.2026): tags v* cannot be moved or deleted, no bypass', () => {
    const types = rulesets.tags.rules.map((r) => r.type).sort();
    assert.deepEqual(types, ['deletion', 'non_fast_forward', 'update']);
    assert.deepEqual(rulesets.tags.bypass_actors, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Delivery workflows (Tasks 7 and 8)
// ---------------------------------------------------------------------------------------------

const jobsOf = (file) => byFile(file)?.doc.jobs ?? {};
const needsOf = (job) => [job?.needs ?? []].flat();
const envName = (job) =>
  typeof job?.environment === 'string' ? job.environment : job?.environment?.name;
/** Index of the first step whose `run` matches, or -1. */
const stepIndex = (job, pattern) => steps(job).findIndex((step) => pattern.test(step.run ?? ''));
/** Asserts that the patterns match steps of `job` in this order. */
function assertOrder(job, patterns, label) {
  let last = -1;
  for (const pattern of patterns) {
    const index = stepIndex(job, pattern);
    assert.ok(index > last, `${label}: ${pattern} after step ${last} (found at ${index})`);
    last = index;
  }
}
// Built from pieces: the check "Konventionen" scans this file for the command it forbids.
const RESET = new RegExp(['supabase', 'db', 'reset'].join(' '));
const REMOTE_REF = '--remote="$SUPABASE_PROJECT_REF"';
/**
 * GitHub runners have no IPv6: commands that open a database connection use the session pooler.
 * `db query` with the ref runs over the Management API (HTTP) and stays on the ref.
 */
const REMOTE_POOLER = '--remote="$SUPABASE_POOLER_URL"';
const DATABASE_COMMAND = /^\s*supabase (db (reset|push|dump)|migration (list|repair))\b/;

/** Deploy steps of a job: [{ index, step }]. */
const deploySteps = (job) =>
  steps(job)
    .map((step, index) => ({ index, step }))
    .filter(({ step }) => step.uses?.startsWith('Azure/static-web-apps-deploy@'));

/**
 * Spec 0110, REQ-010, AC-030: a build job builds Housekeeping, then Sport, from the same checkout,
 * with both addresses of its environment, and uploads both exports; nothing is delivered from it.
 */
function assertBothVariantsBuilt(build, prefix) {
  assert.equal(build.environment, undefined);
  assert.equal(build.env.EXPO_PUBLIC_HOME_WEB_ORIGIN, `\${{ vars.${prefix}_WEB_ORIGIN }}`);
  assert.equal(build.env.EXPO_PUBLIC_SPORT_WEB_ORIGIN, `\${{ vars.${prefix}_SPORT_WEB_ORIGIN }}`);
  assert.equal(build.env.EXPO_PUBLIC_APP_VARIANT, undefined, 'home is the default variant');
  const check = steps(build)[stepIndex(build, /for name in EXPO_PUBLIC_SUPABASE_URL/)].run;
  for (const name of ['EXPO_PUBLIC_HOME_WEB_ORIGIN', 'EXPO_PUBLIC_SPORT_WEB_ORIGIN'])
    assert.match(check, new RegExp(name), name);
  const builds = steps(build)
    .map((step, index) => ({ index, step }))
    .filter(({ step }) => step.run === 'pnpm build:web');
  assert.equal(builds.length, 2, 'two builds');
  assert.equal(builds[0].step.env, undefined, 'the first build is Housekeeping');
  assert.deepEqual(builds[1].step.env, { EXPO_PUBLIC_APP_VARIANT: 'sport' });
  const upload = (name) =>
    steps(build).findIndex(
      (step) => step.uses?.startsWith('actions/upload-artifact@') && step.with?.name === name,
    );
  const home = upload('web-dist');
  const sport = upload('web-sport-dist');
  assert.equal(steps(build)[home]?.with.path, 'apps/app/dist');
  assert.equal(steps(build)[sport]?.with.path, 'apps/app/dist-sport');
  for (const at of [home, sport]) {
    assert.ok(at > builds[1].index, 'uploaded only after both builds succeeded');
    assert.equal(steps(build)[at].with['if-no-files-found'], 'error');
  }
  // AC-029: both exports name the same version and commit before anything is uploaded.
  const same = stepIndex(build, /dist-sport\/version\.json/);
  assert.ok(same > builds[1].index && same < home, 'same version and commit checked');
  assert.match(steps(build)[same].run, /\.version/);
  assert.match(steps(build)[same].run, /\.commit/);
  assert.match(steps(build)[same].run, /exit 1/);
  assert.equal(deploySteps(build).length, 0);
}

/**
 * Spec 0110, REQ-010: a delivery job delivers Housekeeping (dist, SWA_NAME) and Sport (dist-sport,
 * SPORT_SWA_NAME) with the token of their own app, and reads both tokens before the first upload.
 */
function assertBothVariantsDelivered(job, label) {
  assert.equal(job.env.SWA_NAME, '${{ vars.SWA_NAME }}', label);
  assert.equal(job.env.SPORT_SWA_NAME, '${{ vars.SPORT_SWA_NAME }}', label);
  const deploys = deploySteps(job);
  assert.deepEqual(
    deploys.map(({ step }) => step.with.app_location),
    ['dist', 'dist-sport'],
    label,
  );
  const tokenFor = (name) =>
    steps(job).findIndex((step) =>
      new RegExp(`secrets list -n "\\$${name}" .*--query properties\\.apiKey`).test(step.run ?? ''),
    );
  const homeToken = tokenFor('SWA_NAME');
  const sportToken = tokenFor('SPORT_SWA_NAME');
  assert.ok(homeToken !== -1 && sportToken !== -1, `${label}: both tokens`);
  assert.ok(Math.max(homeToken, sportToken) < deploys[0].index, `${label}: tokens first`);
  assert.equal(
    deploys[0].step.with.azure_static_web_apps_api_token,
    `\${{ steps.${steps(job)[homeToken].id}.outputs.token }}`,
  );
  assert.equal(
    deploys[1].step.with.azure_static_web_apps_api_token,
    `\${{ steps.${steps(job)[sportToken].id}.outputs.token }}`,
  );
  assert.notEqual(steps(job)[homeToken].id, steps(job)[sportToken].id);
}

/** Spec 0110, AC-029, AC-038, AC-028: the verification runs once per address. */
function assertVerifiesBoth(job, prefix, { version, commit }) {
  const run = runs(job).join('\n');
  for (const [origin, old] of [
    [`${prefix}_WEB_ORIGIN`, `${prefix}_OLD_WEB_ORIGIN`],
    [`${prefix}_SPORT_WEB_ORIGIN`, `${prefix}_SPORT_OLD_WEB_ORIGIN`],
  ]) {
    const line = run
      .split('\n')
      .find((l) => l.startsWith(`node scripts/release/verify.mjs "$${origin}" `));
    assert.ok(line, `verify.mjs for ${origin}`);
    assert.ok(
      line.includes(
        `"$${prefix}_SUPABASE_URL" --environment ${prefix.toLowerCase()} --version ${version} --commit ${commit}`,
      ),
      line,
    );
    assert.ok(line.endsWith('${' + old + ':+--old-origin "$' + old + '"}'), line);
    assert.equal(job.env[origin], `\${{ vars.${origin} }}`);
    assert.equal(job.env[old], `\${{ vars.${old} }}`);
  }
}

describe('all delivery workflows', () => {
  test('AC-006, decision 3: a job without an environment never reads a secret', () => {
    for (const { workflow, id, job } of allJobs) {
      if (job.environment) continue;
      assert.doesNotMatch(JSON.stringify(job), /secrets\./, `${workflow} ${id}`);
    }
  });

  test('AC-013, AC-058, AC-071: preview only in preview.yml, production only in release and redeploy', () => {
    const where = (name) =>
      [
        ...new Set(
          allJobs.filter(({ job }) => envName(job) === name).map(({ workflow }) => workflow),
        ),
      ].sort();
    assert.deepEqual(where('preview'), ['preview.yml']);
    assert.deepEqual(where('production'), ['redeploy-web.yml', 'release.yml']);
    assert.doesNotMatch(byFile('preview.yml').text, /vars\.PRODUCTION_|secrets\.PRODUCTION_/);
    assert.doesNotMatch(byFile('release.yml').text, /vars\.PREVIEW_|secrets\.PREVIEW_/);
    assert.doesNotMatch(byFile('redeploy-web.yml').text, /vars\.PREVIEW_|secrets\.PREVIEW_/);
  });

  test('every Supabase command against the cloud names the project of its environment', () => {
    for (const file of ['preview.yml', 'release.yml', 'redeploy-web.yml']) {
      for (const [id, job] of Object.entries(jobsOf(file))) {
        for (const run of runs(job)) {
          for (const line of run.split('\n').filter((l) => /^\s*supabase /.test(l))) {
            const remote = DATABASE_COMMAND.test(line) ? REMOTE_POOLER : REMOTE_REF;
            assert.ok(line.includes(remote), `${file} ${id}: ${line.trim()}`);
            assert.doesNotMatch(
              line,
              /--linked|--db-url|--include-seed|--use-api/,
              `${file} ${id}`,
            );
          }
          if (/\bsupabase /.test(run))
            assert.equal(job.environment !== undefined, true, `${file} ${id}`);
        }
      }
    }
  });

  test('secrets set confirms with --yes and overrides every fixed value of [edge_runtime.secrets]', () => {
    // The CLI pushes the fixed values of config.toml with every `secrets set`; a local value such
    // as ALLOWED_ORIGINS = "http://localhost:8081" must never reach a cloud project.
    const config = readFileSync(path.join(root, 'supabase/config.toml'), 'utf8');
    const section = config.split(/^\[edge_runtime\.secrets\]$/m)[1].split(/^\[/m)[0];
    const fixed = [...section.matchAll(/^([A-Z0-9_]+)\s*=\s*"(?!env\()/gm)].map((m) => m[1]);
    assert.ok(fixed.includes('ALLOWED_ORIGINS'));
    for (const file of ['preview.yml', 'release.yml', 'redeploy-web.yml']) {
      for (const [id, job] of Object.entries(jobsOf(file))) {
        for (const run of runs(job).filter((r) => /supabase secrets set/.test(r))) {
          assert.match(run, / --yes /, `${file} ${id}`);
          for (const name of fixed)
            assert.match(run, new RegExp(`"${name}=`), `${file} ${id}: ${name}`);
        }
      }
    }
  });

  test('the pooler address comes from the job environment and is checked before the first database command', () => {
    for (const file of ['preview.yml', 'release.yml', 'redeploy-web.yml']) {
      for (const [id, job] of Object.entries(jobsOf(file))) {
        const first = runs(job).findIndex((run) =>
          run.split('\n').some((line) => DATABASE_COMMAND.test(line)),
        );
        if (first === -1) continue;
        assert.equal(
          job.env?.SUPABASE_POOLER_URL,
          '${{ secrets.SUPABASE_POOLER_URL }}',
          `${file} ${id}`,
        );
        assert.ok(job.environment, `${file} ${id}`);
        const guard = runs(job).findIndex((run) => /-z "\$SUPABASE_POOLER_URL"/.test(run));
        assert.ok(guard !== -1 && guard < first, `${file} ${id}`);
        // The address must belong to the project of this environment (security check 22.11.2026):
        // a production address in the preview secret would let the preview reset production.
        const check = runs(job)[guard];
        assert.match(check, /"postgres\.\$\{SUPABASE_PROJECT_REF\}"/, `${file} ${id}`);
      }
    }
  });

  test('AC-040: config push and the verification run on the prepared config of their environment', () => {
    for (const file of ['preview.yml', 'release.yml', 'redeploy-web.yml']) {
      for (const [id, job] of Object.entries(jobsOf(file))) {
        const uses = stepIndex(job, /supabase config push|scripts\/release\/verify\.mjs/);
        if (uses === -1) continue;
        const env = envName(job);
        const prepare = stepIndex(job, new RegExp(`node scripts/ci/supabase-remote\\.mjs ${env}$`));
        assert.ok(prepare !== -1 && prepare < uses, `${file} ${id}`);
        const prefix = env.toUpperCase();
        assert.equal(
          job.env?.[`${prefix}_WEB_ORIGIN`],
          `\${{ vars.${prefix}_WEB_ORIGIN }}`,
          `${file} ${id}`,
        );
        assert.equal(
          job.env?.[`${prefix}_WEB_ORIGIN_WILDCARD`],
          `\${{ vars.${prefix}_WEB_ORIGIN }}/**`,
          `${file} ${id}`,
        );
        assert.equal(
          job.env?.SUPABASE_PROJECT_REF,
          '${{ vars.SUPABASE_PROJECT_REF }}',
          `${file} ${id}`,
        );
        // Spec 0110, AC-034: the sport address and its /** join the redirects of the project.
        assert.equal(
          job.env?.[`${prefix}_SPORT_WEB_ORIGIN`],
          `\${{ vars.${prefix}_SPORT_WEB_ORIGIN }}`,
          `${file} ${id}`,
        );
        assert.equal(
          job.env?.[`${prefix}_SPORT_WEB_ORIGIN_WILDCARD`],
          `\${{ vars.${prefix}_SPORT_WEB_ORIGIN }}/**`,
          `${file} ${id}`,
        );
      }
    }
  });

  test('AC-059: the deployment token is read at run time, masked before anything else, and never printed', () => {
    let deploys = 0;
    for (const { workflow, id, job } of allJobs) {
      for (const { index: deploy, step } of deploySteps(job)) {
        deploys += 1;
        assert.ok(envName(job), `${workflow} ${id}: deploy without environment`);
        assert.equal(job.permissions?.['id-token'], 'write', `${workflow} ${id}`);
        const tokenId = /^\$\{\{ steps\.([\w-]+)\.outputs\.token \}\}$/.exec(
          step.with.azure_static_web_apps_api_token,
        )?.[1];
        const token = steps(job).findIndex((s) => s.id === tokenId);
        assert.ok(token !== -1 && token < deploy, `${workflow} ${id}`);
        const script = steps(job)[token].run;
        assert.match(script, /--query properties\.apiKey/);
        assert.ok(
          script.indexOf('::add-mask::$token') < script.indexOf('GITHUB_OUTPUT'),
          `${workflow} ${id}`,
        );
        const login = steps(job).findIndex((s) => s.uses?.startsWith('azure/login@'));
        assert.ok(login !== -1 && login < token, `${workflow} ${id}`);
        assert.equal(step.with.skip_app_build, true);
        assert.ok(['dist', 'dist-sport'].includes(step.with.app_location));
        assert.equal(step.with.action, 'upload');
      }
    }
    assert.equal(deploys, 6, 'Housekeeping and Sport in preview, release, redeploy');
  });
});

describe('preview.yml (Task 7)', () => {
  const preview = byFile('preview.yml');
  const jobs = jobsOf('preview.yml');

  test('AC-069, AC-071: runs only by hand (changed 22.11.2026), never on a push or pull request', () => {
    assert.deepEqual(Object.keys(preview.doc.on), ['workflow_dispatch']);
  });

  test('AC-069: a run by hand from another branch than develop stops before anything is delivered', () => {
    // The environment "preview" only allows develop as well; this stops earlier and visibly.
    assert.equal(jobs['web-bauen'].if, "github.ref == 'refs/heads/develop'");
  });

  test('AC-069: one run at a time, a waiting run is replaced by a newer push', () => {
    assert.deepEqual(preview.doc.concurrency, { group: 'preview', 'cancel-in-progress': false });
  });

  test('AC-070 (changed 10.12.2026): no own checks job, develop is checked by its PRs and pushes', () => {
    assert.equal(jobs.checks, undefined);
    assert.ok(byFile('checks.yml').doc.on.push.branches.includes('develop'));
  });

  test('AC-070: build → Supabase → web → verification, in this order', () => {
    assert.deepEqual(Object.keys(jobs), [
      'web-bauen',
      'supabase-vorschau',
      'web-vorschau',
      'pruefen',
    ]);
    assert.ok(needsOf(jobs['supabase-vorschau']).includes('web-bauen'));
    assert.ok(needsOf(jobs['web-vorschau']).includes('supabase-vorschau'));
    assert.ok(needsOf(jobs.pruefen).includes('web-vorschau'));
  });

  test('decision 3: the build has no environment and only public preview values', () => {
    const build = jobs['web-bauen'];
    assert.equal(build.environment, undefined);
    assert.equal(build.env.EXPO_PUBLIC_SUPABASE_URL, '${{ vars.PREVIEW_SUPABASE_URL }}');
    assert.equal(
      build.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      '${{ vars.PREVIEW_SUPABASE_PUBLISHABLE_KEY }}',
    );
    assert.equal(build.env.EXPO_PUBLIC_APP_VERSION, 'vorschau');
    assert.equal(build.env.EXPO_PUBLIC_DEV_LOGIN, undefined);
    assert.ok(stepIndex(build, /pnpm build:web/) !== -1);
  });

  test('spec 0110, AC-029, AC-030: Housekeeping and Sport are built from the same commit before anything is delivered', () => {
    assertBothVariantsBuilt(jobs['web-bauen'], 'PREVIEW');
    assert.ok(needsOf(jobs['web-vorschau']).includes('web-bauen'));
    assert.ok(needsOf(jobs['supabase-vorschau']).includes('web-bauen'));
  });

  test('spec 0110, REQ-010: the web job delivers both exports, each to its own Static Web App', () => {
    assertBothVariantsDelivered(jobs['web-vorschau'], 'preview.yml web-vorschau');
    const names = steps(jobs['web-vorschau'])
      .filter((step) => step.uses?.startsWith('actions/download-artifact@'))
      .map((step) => [step.with.name, step.with.path]);
    assert.deepEqual(names, [
      ['web-dist', 'dist'],
      ['web-sport-dist', 'dist-sport'],
    ]);
  });

  test('AC-071: every job that touches the preview uses the environment preview', () => {
    for (const id of ['supabase-vorschau', 'web-vorschau', 'pruefen'])
      assert.equal(envName(jobs[id]), 'preview', id);
  });

  test('AC-017, AC-014: status, config, reset without seed, preview seed, invitations, restart, then config, functions, secrets', () => {
    const job = jobs['supabase-vorschau'];
    assertOrder(
      job,
      [
        /^node scripts\/ci\/supabase-status\.mjs$/,
        /^node scripts\/ci\/supabase-remote\.mjs preview$/,
        RESET,
        /supabase db query .*--file supabase\/preview-seed\.sql/,
        /^node scripts\/preview-invites\.mjs$/,
        // Finding of 27.11.2026: the pg_cron launcher keeps its job list across the reset.
        /^node scripts\/ci\/supabase-restart\.mjs$/,
        /supabase config push/,
        /supabase functions deploy .*--prune/,
        /supabase secrets set/,
      ],
      'supabase-vorschau',
    );
    const reset = steps(job)[stepIndex(job, RESET)].run;
    assert.match(reset, /--no-seed/);
    assert.match(reset, /--yes/);
  });

  test('AC-014: the invitation addresses reach only the step that needs them', () => {
    const job = jobs['supabase-vorschau'];
    assert.equal(job.env.PREVIEW_INVITE_EMAILS, undefined);
    const invites = steps(job)[stepIndex(job, /preview-invites\.mjs/)];
    assert.equal(invites.env.PREVIEW_INVITE_EMAILS, '${{ secrets.PREVIEW_INVITE_EMAILS }}');
    assert.equal((preview.text.match(/PREVIEW_INVITE_EMAILS }}/g) ?? []).length, 1);
  });

  test('decision 8 (changed by spec 0066): the preview sets the origin and its agent, never an AI key', () => {
    const job = jobs['supabase-vorschau'];
    assert.equal(
      steps(job)[stepIndex(job, /supabase secrets set/)].run,
      `supabase secrets set ${REMOTE_REF} --yes "ALLOWED_ORIGINS=$PREVIEW_WEB_ORIGIN,$PREVIEW_SPORT_WEB_ORIGIN" ${AGENT_SECRETS}`,
    );
    assert.doesNotMatch(
      JSON.stringify(preview.doc),
      /FOUNDRY_API_KEY|SERPER_API_KEY|secrets\.FOUNDRY/,
    );
  });

  test('spec 0066, AC-043, AC-044: the agents are upserted as -preview before the functions go live', () => {
    assertFoundryUpsert(preview, 'web-bauen', 'supabase-vorschau', 'preview');
  });

  test('spec 0067, decision 13: the preview deletes its own Foundry chats before its reset', () => {
    const job = jobs['supabase-vorschau'];
    const login = steps(job).findIndex(
      (step) =>
        step.uses?.startsWith('azure/login@') &&
        step.with?.['client-id'] === '${{ vars.FOUNDRY_AZURE_CLIENT_ID }}',
    );
    const purgeAt = stepIndex(job, /foundry-agents\.cjs" --purge-conversations preview$/);
    const resetAt = stepIndex(job, /^supabase db reset/);
    assert.ok(login !== -1 && purgeAt !== -1, 'login and purge exist');
    assert.ok(login < purgeAt && purgeAt < resetAt, 'logged in, purged, then reset');
    // Nothing of the step can print a token: no shell tracing, no echo of the login.
    assert.doesNotMatch(steps(job)[purgeAt].run, /set -x|echo|az account get-access-token/);
  });

  test('AC-013, spec 0110 AC-032: before it reads its own tokens, the web job proves it cannot read either production one', () => {
    const job = jobs['web-vorschau'];
    const check = stepIndex(job, /secrets list -n "\$name"/);
    assert.ok(check !== -1 && check < stepIndex(job, /--query properties\.apiKey/));
    const script = steps(job)[check].run;
    assert.match(script, /for name in "\$PRODUCTION_SWA_NAME" "\$PRODUCTION_SPORT_SWA_NAME"; do/);
    assert.match(script, /> \/dev\/null/, 'a token must never reach the log');
    assert.match(script, /AuthorizationFailed/);
    assert.equal(job.env.PRODUCTION_SWA_NAME, 'swa-housekeeping-app-prd');
    assert.equal(job.env.PRODUCTION_SPORT_SWA_NAME, 'swa-housekeeping-sport-prd');
  });

  test('AC-013, AC-069: the verification checks the preview and the commit of develop', () => {
    const run = runs(jobs.pruefen).join('\n');
    assert.match(
      run,
      /node scripts\/release\/verify\.mjs "\$PREVIEW_WEB_ORIGIN" "\$PREVIEW_SUPABASE_URL" --environment preview --version vorschau --commit "\$GITHUB_SHA"/,
    );
    assert.equal(
      jobs.pruefen.env.SUPABASE_PUBLISHABLE_KEY,
      '${{ vars.PREVIEW_SUPABASE_PUBLISHABLE_KEY }}',
    );
  });

  test('spec 0110, AC-029, AC-038, AC-028: both addresses are verified with the same commit', () => {
    assertVerifiesBoth(jobs.pruefen, 'PREVIEW', { version: 'vorschau', commit: '"$GITHUB_SHA"' });
  });
});

describe('e2e.yml (spec 0031, REQ-002)', () => {
  const e2e = byFile('e2e.yml');
  const suite = e2e?.doc.jobs?.e2e;

  test('AC-009: called by the release and started by hand, nothing else', () => {
    assert.ok(e2e, 'e2e.yml');
    assert.deepEqual(Object.keys(e2e.doc.on).sort(), ['workflow_call', 'workflow_dispatch']);
    const callers = workflows
      .filter(({ text }) => /\.\/\.github\/workflows\/e2e\.yml/.test(text))
      .map(({ file }) => file);
    assert.deepEqual(callers, ['release.yml']);
  });

  test('AC-009: the job reads no secret and uses no environment', () => {
    assert.doesNotMatch(e2e.text, /secrets\./);
    for (const job of Object.values(e2e.doc.jobs)) assert.equal(job.environment, undefined);
  });

  test('AC-007, spec 0166 AC-005: eight shards by duration and the dev-mode smoke test, all run to the end', () => {
    assert.deepEqual(suite.strategy.matrix.suite, [
      '1/8',
      '2/8',
      '3/8',
      '4/8',
      '5/8',
      '6/8',
      '7/8',
      '8/8',
      'dev',
    ]);
    assert.equal(suite.strategy['fail-fast'], false);
    const script = runs(suite).join('\n');
    assert.match(script, /node scripts\/ci\/e2e-shards\.mjs "\$SUITE"/);
    assert.match(script, /if \[ "\$\{#files\[@\]\}" -eq 0 \]; then[\s\S]*exit 1/);
    assert.match(script, /pnpm e2e "\$\{files\[@\]\}"/);
    assert.doesNotMatch(script, /--shard/);
    assert.match(script, /pnpm e2e:dev/);
  });

  test('spec 0166, AC-006: the shards are skipped only when a run by hand was green on the same tree', () => {
    assert.equal(e2e.doc.on.workflow_call.inputs['skip-if-green'].default, false);
    const stand = e2e.doc.jobs.stand;
    assert.deepEqual(stand.permissions, { contents: 'read', actions: 'read' });
    const step = stand.steps.find((entry) => entry.id === 'stand');
    assert.equal(step.if, 'inputs.skip-if-green');
    assert.match(
      step.run,
      /actions\/workflows\/e2e\.yml\/runs\?event=workflow_dispatch&status=success/,
    );
    assert.match(step.run, /since=\$\(date -u -d '7 days ago' \+%Y-%m-%d\)/);
    assert.match(step.run, /&created=%3E%3D\$since/);
    assert.match(step.run, /git\/commits\/\$SHA" --jq \.tree\.sha/);
    assert.match(step.run, /sha_ok\(\) \{ \[\[ "\$1" =~ \^\[0-9a-f\]\{40\}\$ \]\]; \}/);
    assert.match(step.run, /if ! sha_ok "\$tree"; then[\s\S]*exit 1/);
    assert.match(
      step.run,
      /sha_ok "\$candidate" && \[ "\$candidate" = "\$tree" \]; then[\s\S]*echo "green=true"/,
    );
    assert.deepEqual(needsOf(suite), ['stand']);
    assert.equal(suite.if, "needs.stand.outputs.green != 'true'");
  });

  test('spec 0166, AC-007: the browser libraries come only from Ubuntu, with up to three attempts', () => {
    const installs = steps(suite).filter((step) => /playwright install/.test(step.run ?? ''));
    assert.equal(installs.length, 2);
    for (const step of installs) {
      assert.match(step.run, /for attempt in 1 2 3; do/);
      assert.match(step.run, /sleep 20/);
    }
    assertOrder(
      suite,
      [
        /sudo find \/etc\/apt\/sources\.list\.d -name '\*microsoft\*' -delete/,
        /playwright install/,
      ],
      'e2e',
    );
  });

  test('AC-007: against a local stack, before the suite', () => {
    assertOrder(
      suite,
      [
        /pnpm exec supabase start -x studio,logflare,vector/,
        /supabase status -o env .*PUBLISHABLE_KEY[\s\S]*EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=.*GITHUB_ENV/,
        /pnpm --filter @housekeeping\/e2e exec playwright install --with-deps chromium/,
        /pnpm e2e/,
      ],
      'e2e',
    );
    const cache = steps(suite).find((step) => step.uses?.startsWith('actions/cache@'));
    assert.equal(cache?.with?.path, '~/.cache/ms-playwright');
    assert.match(cache?.with?.key, /steps\.playwright\.outputs\.version/);
    const e2eStep = steps(suite).find((step) => step.name === 'e2e');
    assert.ok(
      e2eStep['timeout-minutes'] < suite['timeout-minutes'],
      'the step stops before the job',
    );
    assert.equal(suite.env.EXPO_PUBLIC_SUPABASE_URL, 'http://127.0.0.1:54321');
  });
});

describe('release.yml (Task 8)', () => {
  const release = byFile('release.yml');
  const jobs = jobsOf('release.yml');
  const PRODUCTION_JOBS = [
    'supabase-pruefen',
    'pakete-pruefen',
    'supabase-ausliefern',
    'web-ausliefern',
    'pruefen',
  ];

  test('runs on main, and by hand with the input erzwingen (default off)', () => {
    assert.deepEqual(Object.keys(release.doc.on).sort(), ['push', 'workflow_dispatch']);
    assert.deepEqual(release.doc.on.push.branches, ['main']);
    assert.deepEqual(release.doc.on.workflow_dispatch.inputs.erzwingen, {
      description: release.doc.on.workflow_dispatch.inputs.erzwingen.description,
      type: 'boolean',
      default: false,
    });
  });

  test('AC-032: one delivery at a time, never cancelled', () => {
    assert.deepEqual(release.doc.concurrency, { group: 'release', 'cancel-in-progress': false });
  });

  test('AC-028: the checks come first, everything else needs them', () => {
    assert.equal(jobs.checks.uses, './.github/workflows/checks.yml');
    assert.deepEqual(jobs.checks.permissions, { contents: 'read', 'pull-requests': 'read' });
    for (const [id, job] of Object.entries(jobs)) {
      if (id !== 'checks') assert.ok(needsOf(job).includes('checks'), id);
    }
  });

  test('AC-020, AC-026: version first; without a release nothing is built; --force only from the input', () => {
    assert.ok(needsOf(jobs.version).includes('checks'));
    for (const id of ['web-bauen', 'supabase-pruefen']) {
      assert.equal(jobs[id].if, "needs.version.outputs.release == 'true'", id);
    }
    for (const [id, job] of Object.entries(jobs)) {
      if (!['checks', 'version'].includes(id)) assert.ok(needsOf(job).includes('version'), id);
    }
    const step = steps(jobs.version)[stepIndex(jobs.version, /scripts\/release\/version\.mjs/)];
    assert.equal(
      step.env.FORCE,
      "${{ github.event_name == 'workflow_dispatch' && inputs.erzwingen }}",
    );
    assert.match(step.run, /if \[ "\$FORCE" = true \]; then args\+=\(--force\); fi/);
    assert.equal(jobs.version.outputs.release, '${{ steps.version.outputs.release }}');
  });

  test('AC-027: "Web bauen" and "Supabase prüfen" run side by side', () => {
    assert.deepEqual(needsOf(jobs['web-bauen']).sort(), ['checks', 'version']);
    assert.deepEqual(needsOf(jobs['supabase-pruefen']).sort(), ['checks', 'version']);
    assert.equal(jobs['web-bauen'].name, 'Web bauen');
    assert.equal(jobs['supabase-pruefen'].name, 'Supabase prüfen');
  });

  test('AC-027, AC-029, AC-061: Supabase is delivered only after build, guard, package scan and backup', () => {
    assert.ok(needsOf(jobs['pakete-pruefen']).includes('web-bauen'));
    assert.ok(needsOf(jobs['pakete-pruefen']).includes('supabase-pruefen'));
    assert.equal(jobs.sicherung.uses, './.github/workflows/backup.yml');
    assert.deepEqual(jobs.sicherung.permissions, { contents: 'read', 'id-token': 'write' });
    assert.equal(jobs.sicherung.with.prefix, 'release/v${{ needs.version.outputs.version }}');
    // A called workflow sees the secrets of its environment only with `secrets: inherit`; without
    // it BACKUP_DB_URL was empty in the first release ("BACKUP_DB_URL ohne Passwort").
    assert.equal(jobs.sicherung.secrets, 'inherit');
    assert.ok(needsOf(jobs.sicherung).includes('pakete-pruefen'));
    for (const id of ['web-bauen', 'supabase-pruefen', 'pakete-pruefen', 'sicherung']) {
      assert.ok(needsOf(jobs['supabase-ausliefern']).includes(id), id);
    }
  });

  test('AC-031, AC-064: web after Supabase, verification after web, tag and release after verification', () => {
    assert.ok(needsOf(jobs['web-ausliefern']).includes('supabase-ausliefern'));
    assert.ok(needsOf(jobs.pruefen).includes('web-ausliefern'));
    assert.ok(needsOf(jobs.veroeffentlichen).includes('pruefen'));
    assert.equal(
      jobs['web-ausliefern'].name,
      'Web ausliefern v${{ needs.version.outputs.version }}',
    );
    assert.deepEqual(jobs['web-ausliefern'].environment, {
      name: 'production',
      url: '${{ vars.PRODUCTION_WEB_ORIGIN }}',
    });
  });

  test('AC-058: the jobs that touch production use the environment production, the others none', () => {
    for (const [id, job] of Object.entries(jobs)) {
      if (id === 'checks' || id === 'sicherung') continue;
      assert.equal(envName(job), PRODUCTION_JOBS.includes(id) ? 'production' : undefined, id);
    }
  });

  test('only the release and the hand-back may write to the repository', () => {
    for (const [id, job] of Object.entries(jobs)) {
      const writes = job.permissions?.contents === 'write';
      assert.equal(writes, ['veroeffentlichen', 'rueckfuehrung'].includes(id), id);
    }
  });

  test('AC-007, AC-010 (spec 0031): the e2e suite runs before backup, Supabase and web delivery', () => {
    assert.equal(jobs.e2e.uses, './.github/workflows/e2e.yml');
    assert.deepEqual(jobs.e2e.permissions, { contents: 'read', actions: 'read' });
    assert.deepEqual(jobs.e2e.with, { 'skip-if-green': true });
    assert.deepEqual(needsOf(jobs.e2e).sort(), ['checks', 'version']);
    assert.equal(jobs.e2e.if, "needs.version.outputs.release == 'true'");
    assert.equal(jobs.e2e.secrets, undefined);
    for (const id of ['sicherung', 'supabase-ausliefern', 'web-ausliefern']) {
      assert.ok(needsOf(jobs[id]).includes('e2e'), id);
    }
  });

  test('AC-027: the build is the production build of this version, packed for the GitHub release', () => {
    const build = jobs['web-bauen'];
    assert.equal(build.env.EXPO_PUBLIC_SUPABASE_URL, '${{ vars.PRODUCTION_SUPABASE_URL }}');
    assert.equal(build.env.EXPO_PUBLIC_APP_VERSION, '${{ needs.version.outputs.version }}');
    assert.equal(build.env.EXPO_PUBLIC_DEV_LOGIN, undefined);
    assert.match(runs(build).join('\n'), /zip -qr "\$RUNNER_TEMP\/web-\$VERSION\.zip"/);
  });

  test('spec 0110, AC-029, AC-030: Housekeeping and Sport are built and packed from the same commit', () => {
    const build = jobs['web-bauen'];
    assertBothVariantsBuilt(build, 'PRODUCTION');
    const script = runs(build).join('\n');
    assert.match(
      script,
      /cd apps\/app\/dist-sport && zip -qr "\$RUNNER_TEMP\/web-sport-\$VERSION\.zip"/,
    );
    const zip = steps(build).find((step) => step.with?.name === 'web-zip');
    assert.deepEqual(zip.with.path.trim().split('\n'), [
      '${{ runner.temp }}/web-${{ needs.version.outputs.version }}.zip',
      '${{ runner.temp }}/web-sport-${{ needs.version.outputs.version }}.zip',
    ]);
  });

  test('spec 0110: the package scan covers both exports', () => {
    const job = jobs['pakete-pruefen'];
    const scan = runs(job).join('\n');
    assert.match(scan, /check-web-export\.mjs --scan "\$RUNNER_TEMP\/dist" --names/);
    assert.match(scan, /check-web-export\.mjs --scan "\$RUNNER_TEMP\/dist-sport" --names/);
    assert.ok(steps(job).some((step) => step.with?.name === 'web-sport-dist'));
  });

  test('spec 0110, REQ-010: the web delivery delivers both exports, each to its own Static Web App', () => {
    assertBothVariantsDelivered(jobs['web-ausliefern'], 'release.yml web-ausliefern');
  });

  test('spec 0110, AC-029, AC-038, AC-028: both addresses are verified with the version and commit', () => {
    assertVerifiesBoth(jobs.pruefen, 'PRODUCTION', {
      version: '"$VERSION"',
      commit: '"$GITHUB_SHA"',
    });
  });

  test('guard: history of production checked, pending migrations listed, nothing applied', () => {
    const job = jobs['supabase-pruefen'];
    assertOrder(
      job,
      [
        /supabase migration list .*--output-format json/,
        /supabase db push .*--dry-run --skip-vault/,
      ],
      'supabase-pruefen',
    );
    assert.match(
      runs(job).join('\n'),
      /node scripts\/release\/supabase-guard\.mjs "\$RUNNER_TEMP\/migrations\.json"/,
    );
    const checkout = steps(job).find((step) => step.uses?.startsWith('actions/checkout@'));
    assert.equal(checkout.with['fetch-depth'], 0);
  });

  test('AC-061: the package scan looks for the names and values of the production secrets', () => {
    const step = steps(jobs['pakete-pruefen'])[
      stepIndex(jobs['pakete-pruefen'], /check-web-export\.mjs --scan/)
    ];
    assert.match(step.run, /--names SUPABASE_ACCESS_TOKEN,GOOGLE_CLIENT_SECRET$/m);
    assert.equal(step.env.SUPABASE_ACCESS_TOKEN, '${{ secrets.SUPABASE_ACCESS_TOKEN }}');
    assert.equal(step.env.GOOGLE_CLIENT_SECRET, '${{ secrets.GOOGLE_CLIENT_SECRET }}');
  });

  test('AC-027, AC-040, AC-044, AC-045: migrations, then config, functions with prune, only ALLOWED_ORIGINS', () => {
    const job = jobs['supabase-ausliefern'];
    assertOrder(
      job,
      [
        /^node scripts\/ci\/supabase-remote\.mjs production$/,
        /^supabase db push .*--skip-vault --yes$/,
        /^supabase config push/,
        /^supabase functions deploy .*--prune --yes$/,
        /^supabase secrets set/,
      ],
      'supabase-ausliefern',
    );
    assert.doesNotMatch(runs(job).join('\n'), /--dry-run|--include-seed|--include-all/);
    assert.equal(
      steps(job)[stepIndex(job, /supabase secrets set/)].run,
      `supabase secrets set ${REMOTE_REF} --yes "ALLOWED_ORIGINS=$PRODUCTION_WEB_ORIGIN,$PRODUCTION_SPORT_WEB_ORIGIN" ${AGENT_SECRETS}`,
    );
    assert.doesNotMatch(
      JSON.stringify(release.doc),
      /FOUNDRY_API_KEY|SERPER_API_KEY|secrets\.FOUNDRY/,
    );
  });

  test('spec 0066, AC-043, AC-044: the agents are upserted as -prod before the functions go live', () => {
    assertFoundryUpsert(release, 'web-bauen', 'supabase-ausliefern', 'prod');
  });

  test('AC-064: verification with the version and the commit, then the tag with the change list and the package', () => {
    assert.match(
      runs(jobs.pruefen).join('\n'),
      /verify\.mjs "\$PRODUCTION_WEB_ORIGIN" "\$PRODUCTION_SUPABASE_URL" --environment production --version "\$VERSION" --commit "\$GITHUB_SHA"/,
    );
    const publish = runs(jobs.veroeffentlichen).join('\n');
    assert.match(
      publish,
      /gh release create "\$TAG" "\$RUNNER_TEMP\/release\/web-\$VERSION\.zip" "\$RUNNER_TEMP\/release\/web-sport-\$VERSION\.zip"/,
    );
    assert.match(publish, /--target "\$GITHUB_SHA"/);
    assert.match(publish, /--notes-file "\$RUNNER_TEMP\/release\/changelog\.md"/);
  });

  test('AC-067, AC-072: the hand-back runs only after a released hotfix pushed to main', () => {
    const job = jobs.rueckfuehrung;
    assert.equal(job.if, "github.event_name == 'push' && needs.version.outputs.hotfix == 'true'");
    assert.ok(needsOf(job).includes('veroeffentlichen'));
    assert.deepEqual(job.permissions, {
      contents: 'write',
      'pull-requests': 'write',
      actions: 'write',
    });
    const detect = steps(jobs.version).find((step) => /hand-back\.mjs detect/.test(step.run ?? ''));
    assert.match(detect.if, /github\.event_name == 'push'/);
    assert.equal(jobs.version.outputs.hotfix, '${{ steps.handback.outputs.hotfix }}');
  });

  test('AC-067: branch from main, PR to develop with the agreed title, checks started by hand', async () => {
    const { HAND_BACK_TITLE } = await import('../release/hand-back.mjs');
    const job = jobs.rueckfuehrung;
    assert.equal(job.env.TITLE, HAND_BACK_TITLE);
    assert.equal(job.env.BRANCH, '${{ needs.version.outputs.hand_back_branch }}');
    const script = runs(job).join('\n');
    assert.match(script, /-f ref="refs\/heads\/\$BRANCH" -f sha="\$GITHUB_SHA"/);
    assert.match(script, /-f head="\$BRANCH" -f base=develop/);
    assertOrder(
      job,
      [
        /--json mergeable/,
        /gh workflow run checks\.yml --ref "\$BRANCH"/,
        /gh pr merge "\$NUMBER" --merge/,
      ],
      'rueckfuehrung',
    );
    assert.match(script, /gh run watch "\$id" --exit-status/);
    assert.match(script, /gh workflow run preview\.yml --ref develop/);
  });

  test('AC-068: a conflict leaves the PR open and the job red; never squash, rebase, admin or force', () => {
    const job = jobs.rueckfuehrung;
    const conflict = steps(job)[stepIndex(job, /--json mergeable/)].run;
    assert.match(conflict, /if \[ "\$state" = CONFLICTING \]; then[\s\S]*?exit 1/);
    const script = runs(job).join('\n');
    assert.doesNotMatch(script, /--squash|--rebase|--admin|--auto|\bgit push\b|--force|-X PATCH/);
    assert.equal((script.match(/gh pr merge/g) ?? []).length, 1);
  });
});

describe('redeploy-web.yml (Task 8)', () => {
  const redeploy = byFile('redeploy-web.yml');
  const jobs = jobsOf('redeploy-web.yml');

  test('AC-033: only by hand, with the tag as input, never next to a release', () => {
    assert.deepEqual(Object.keys(redeploy.doc.on), ['workflow_dispatch']);
    assert.equal(redeploy.doc.on.workflow_dispatch.inputs.tag.required, true);
    for (const id of ['web-ausliefern', 'pruefen']) {
      assert.deepEqual(jobs[id].concurrency, { group: 'release', 'cancel-in-progress': false }, id);
    }
  });

  test('review 0031, P-1: it refuses while a release waits or runs, instead of replacing it', () => {
    // A workflow-level group would replace a waiting release run the moment this one is queued.
    assert.equal(redeploy.doc.concurrency, undefined);
    assert.deepEqual(jobs.version.permissions, { contents: 'read', actions: 'read' });
    assert.match(
      runs(jobs.version).join('\n'),
      /gh run list --workflow release\.yml --json status --jq '\[\.\[\] \| select\(\.status != "completed"\)\] \| length'/,
    );
  });

  test('AC-033: the tag is checked against the minimum version of production before anything is delivered', () => {
    const check = steps(jobs.version)[stepIndex(jobs.version, /version\.mjs --redeploy/)];
    assert.equal(
      check.run,
      'node scripts/release/version.mjs --redeploy "$TAG" --supabase-url "$PRODUCTION_SUPABASE_URL"',
    );
    assert.equal(check.env.TAG, '${{ inputs.tag }}');
    assert.equal(jobs.version.environment, undefined);
    assert.ok(needsOf(jobs['web-ausliefern']).includes('version'));
    assert.ok(needsOf(jobs.pruefen).includes('web-ausliefern'));
  });

  test('AC-033: the package of that release is delivered, and it must carry that version', () => {
    const script = runs(jobs['web-ausliefern']).join('\n');
    assert.match(script, /gh release download "\$TAG" --pattern "web-\$VERSION\.zip"/);
    assert.match(script, /jq -r \.version dist\/version\.json/);
  });

  test('spec 0110: the Sport package of that release is delivered too; a release before Sport delivers Housekeeping only', () => {
    const job = jobs['web-ausliefern'];
    const load = steps(job)[stepIndex(job, /gh release download/)];
    assert.equal(load.id, 'paket');
    assert.match(load.run, /gh release download "\$TAG" --pattern "web-sport-\$VERSION\.zip"/);
    assert.match(load.run, /jq -r \.version dist-sport\/version\.json/);
    assert.match(load.run, /echo "sport=true" >> "\$GITHUB_OUTPUT"/);
    assert.match(load.run, /::warning::/);
    // Both packages are loaded and checked before any token is read or anything delivered.
    assert.ok(stepIndex(job, /gh release download/) < stepIndex(job, /--query properties\.apiKey/));
    assertBothVariantsDelivered(job, 'redeploy-web.yml web-ausliefern');
    const sportToken = steps(job).find((step) =>
      /secrets list -n "\$SPORT_SWA_NAME"/.test(step.run ?? ''),
    );
    const sportDeploy = deploySteps(job)[1].step;
    for (const step of [sportToken, sportDeploy])
      assert.equal(step.if, "steps.paket.outputs.sport == 'true'");
    assert.equal(job.outputs.sport, '${{ steps.paket.outputs.sport }}');
  });

  test('spec 0110: the Sport address is verified only when its package was delivered', () => {
    assertVerifiesBoth(jobs.pruefen, 'PRODUCTION', { version: '"$VERSION"', commit: '"$COMMIT"' });
    const sport = steps(jobs.pruefen).find((step) =>
      /verify\.mjs "\$PRODUCTION_SPORT_WEB_ORIGIN"/.test(step.run ?? ''),
    );
    assert.equal(sport.if, "needs.web-ausliefern.outputs.sport == 'true'");
  });

  test('AC-033: Supabase stays unchanged', () => {
    assert.doesNotMatch(
      redeploy.text,
      /supabase (db (push|query)|config push|functions deploy|secrets set|migration)/,
    );
    assert.doesNotMatch(redeploy.text, RESET);
    assert.match(
      runs(jobs.pruefen).join('\n'),
      /verify\.mjs "\$PRODUCTION_WEB_ORIGIN" "\$PRODUCTION_SUPABASE_URL" --environment production --version "\$VERSION" --commit "\$COMMIT"/,
    );
  });
});

test('workflow files parse as YAML', () => {
  for (const { file, doc } of workflows) assert.equal(typeof doc, 'object', file);
  assert.ok(existsSync(path.join(root, '.github/dependabot.yml')));
});

describe('spec 0027, AC-043: every delivery checks the old address once its variable is set', () => {
  for (const [file, variable] of [
    ['release.yml', 'PRODUCTION_OLD_WEB_ORIGIN'],
    ['redeploy-web.yml', 'PRODUCTION_OLD_WEB_ORIGIN'],
    ['preview.yml', 'PREVIEW_OLD_WEB_ORIGIN'],
    // Spec 0110, AC-028: the old addresses of the Sport apps, once their variables are set.
    ['release.yml', 'PRODUCTION_SPORT_OLD_WEB_ORIGIN'],
    ['redeploy-web.yml', 'PRODUCTION_SPORT_OLD_WEB_ORIGIN'],
    ['preview.yml', 'PREVIEW_SPORT_OLD_WEB_ORIGIN'],
  ]) {
    test(`${file} passes --old-origin from the variable ${variable} only when it is set`, () => {
      const jobs = Object.values(byFile(file).doc.jobs);
      const verifying = jobs.filter((job) =>
        runs(job).some((run) => run.includes('scripts/release/verify.mjs')),
      );
      assert.ok(verifying.length > 0);
      for (const job of verifying) {
        const flag = '${' + variable + ':+--old-origin "$' + variable + '"}';
        assert.ok(runs(job).some((run) => run.includes(flag)));
        assert.equal(job.env[variable], `\${{ vars.${variable} }}`);
      }
    });
  }
});

test('spec 0110: turbo caches both web exports of build:web', () => {
  const turbo = JSON.parse(readFileSync(path.join(root, 'turbo.json'), 'utf8'));
  const task = turbo.tasks['build:web'];
  assert.deepEqual([...task.outputs].sort(), ['dist-sport/**', 'dist/**']);
  assert.ok(task.env.includes('EXPO_PUBLIC_*'), 'the variant is part of the hash');
});
