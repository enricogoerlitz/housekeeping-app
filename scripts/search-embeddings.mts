// Spec 0078, REQ-005: what "Jetzt aktualisieren" in the settings does, from the terminal: embeds the
// entries of a household that are missing in the agent's search, until none is open.
//
//   node scripts/with-env.mjs pnpm exec tsx scripts/search-embeddings.mts --household "<Name>" \
//     [--target local|<project-ref>] [--status]
//
// By hand, never in CI. It uses the database functions and the code of the edge function, as a
// member of the household; Foundry's address and key come from `.env` and are never printed.
// `--status` only counts. Prints counts, never entries.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { SearchIndexStatusSchema } from '../packages/core/src/search-index';
import type { DbResult, UserClient } from '../supabase/functions/_shared/deps';
import { catchUpEmbeddings, SEARCH_MODEL } from '../supabase/functions/_shared/embeddings';

const flag = (name: string) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};
const target = flag('--target') ?? 'local';
const name = flag('--household');
if (!name || !(target === 'local' || /^[a-z]{20}$/.test(target)))
  throw new Error('--household "<Name>" [--target local|<project-ref>] [--status]');

const lit = (value: unknown) =>
  value === null || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : `'${(typeof value === 'string' ? value : JSON.stringify(value)).replaceAll("'", "''")}'`;

function query(sql: string): Record<string, unknown>[] {
  const dir = mkdtempSync(path.join(tmpdir(), 'search-embeddings-'));
  try {
    const file = path.join(dir, 'query.sql');
    writeFileSync(file, sql, { mode: 0o600 });
    const args = ['exec', 'supabase', 'db', 'query', '-o', 'json', '--yes', '-f', file];
    if (target !== 'local') args.push(`--remote=${target}`);
    const out = execFileSync('pnpm', args, {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const { rows } = JSON.parse(out.slice(out.indexOf('{'))) as {
      rows?: Record<string, unknown>[];
    };
    return rows ?? [];
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const found = query(
  `select h.id, min(m.profile_id::text) as member from public.households h
   join public.household_members m on m.household_id = h.id where h.name = ${lit(name)} group by h.id`,
);
if (found.length !== 1) throw new Error(`${found.length} households named "${name}" in ${target}`);
const householdId = String(found[0]!.id);
const claims = JSON.stringify({ sub: found[0]!.member, role: 'authenticated' });

/** A function of the database, called as the member; its own checks apply. */
const rpc = (fn: string, args: Record<string, unknown>): Promise<DbResult> => {
  const list = Object.entries(args).map(([key, value]) => `${key} => ${lit(value)}`);
  const rows = query(
    `with me as materialized (select set_config('request.jwt.claims', ${lit(claims)}, true))
     select public.${fn}(${list.join(', ')}) as result from me`,
  );
  return Promise.resolve({ data: rows[0]?.result ?? null, error: null });
};
const client = { rpc } as Pick<UserClient, 'rpc'> as UserClient;
const status = async () =>
  SearchIndexStatusSchema.parse(
    (await rpc('search_embeddings_status', { p_household_id: householdId, p_model: SEARCH_MODEL }))
      .data,
  );

console.log('before', await status());
if (!process.argv.includes('--status')) {
  const deps = { fetch, env: (key: string) => process.env[key] };
  for (let retry = true; ; retry = false) {
    const embedded = await catchUpEmbeddings(deps, client, householdId, retry);
    console.log('embedded', embedded);
    if (embedded === 0) break;
  }
  console.log('after', await status());
}
