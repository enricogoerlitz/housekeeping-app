// Copies pure core modules into the edge functions (Deno cannot import workspace packages).
// `--check` only compares and exits non-zero when a copy is out of date.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import prettier from 'prettier';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const copies = [
  {
    source: 'packages/core/src/ai-contract.ts',
    target: 'supabase/functions/_shared/contract.gen.ts',
    allowedImports: ['zod'],
  },
  {
    source: 'packages/core/src/maps-link.ts',
    target: 'supabase/functions/_shared/maps-link.gen.ts',
    allowedImports: [],
  },
  {
    source: 'packages/core/src/image-source.ts',
    target: 'supabase/functions/_shared/image-source.gen.ts',
    allowedImports: [],
  },
  {
    source: 'packages/core/src/agent-proposals.ts',
    target: 'supabase/functions/_shared/agent-proposals.gen.ts',
    allowedImports: ['zod'],
    siblings: {
      './agent-changes': './agent-changes.gen.ts',
      './agent-drafts': './agent-drafts.gen.ts',
      './agent-rhythm': './agent-rhythm.gen.ts',
      './agent-target': './agent-target.gen.ts',
      './meal-slot-match': './meal-slot-match.gen.ts',
      './text': './text.gen.ts',
    },
  },
  {
    // Spec 0123: the drafts of `propose_drafts`, checked and resolved by the function too.
    source: 'packages/core/src/agent-drafts.ts',
    target: 'supabase/functions/_shared/agent-drafts.gen.ts',
    allowedImports: ['zod'],
    siblings: {
      './agent-form-drafts': './agent-form-drafts.gen.ts',
      './agent-target': './agent-target.gen.ts',
      './meal-slot-match': './meal-slot-match.gen.ts',
      './text': './text.gen.ts',
    },
  },
  {
    // Spec 0127: the drafts of a trip, chore, recurring item and article.
    source: 'packages/core/src/agent-form-drafts.ts',
    target: 'supabase/functions/_shared/agent-form-drafts.gen.ts',
    allowedImports: ['zod'],
    siblings: { './agent-rhythm': './agent-rhythm.gen.ts' },
  },
  {
    source: 'packages/core/src/agent-target.ts',
    target: 'supabase/functions/_shared/agent-target.gen.ts',
    allowedImports: [],
    siblings: { './text': './text.gen.ts' },
  },
  {
    source: 'packages/core/src/meal-slot-match.ts',
    target: 'supabase/functions/_shared/meal-slot-match.gen.ts',
    allowedImports: [],
    siblings: { './text': './text.gen.ts' },
  },
  {
    source: 'packages/core/src/agent-survey.ts',
    target: 'supabase/functions/_shared/agent-survey.gen.ts',
    allowedImports: ['zod'],
  },
  {
    source: 'packages/core/src/agent-search.ts',
    target: 'supabase/functions/_shared/agent-search.gen.ts',
    allowedImports: ['zod'],
    siblings: { './ai-contract': './contract.gen.ts' },
  },
  {
    source: 'packages/core/src/agent-shield.ts',
    target: 'supabase/functions/_shared/agent-shield.gen.ts',
    allowedImports: [],
  },
  {
    source: 'packages/core/src/text.ts',
    target: 'supabase/functions/_shared/text.gen.ts',
    allowedImports: [],
  },
  {
    source: 'packages/core/src/agent-handover.ts',
    target: 'supabase/functions/_shared/agent-handover.gen.ts',
    allowedImports: ['zod'],
    siblings: {
      './agent-proposals': './agent-proposals.gen.ts',
      './agent-shield': './agent-shield.gen.ts',
      './agent-survey': './agent-survey.gen.ts',
      './text': './text.gen.ts',
    },
  },
  {
    source: 'packages/core/src/ai-agent.ts',
    target: 'supabase/functions/_shared/ai-agent.gen.ts',
    allowedImports: ['zod'],
    // Spec 0067: the agent's contract uses other copies; Deno imports them by their file.
    siblings: {
      './agent-drafts': './agent-drafts.gen.ts',
      './agent-handover': './agent-handover.gen.ts',
      './agent-proposals': './agent-proposals.gen.ts',
      './agent-search': './agent-search.gen.ts',
      './agent-shield': './agent-shield.gen.ts',
      './agent-survey': './agent-survey.gen.ts',
      './ai-contract': './contract.gen.ts',
    },
  },
  {
    source: 'packages/core/src/agent-rhythm.ts',
    target: 'supabase/functions/_shared/agent-rhythm.gen.ts',
    allowedImports: [],
  },
  {
    // Spec 0165: a collection change checked in the household before its card shows.
    source: 'packages/core/src/agent-collections.ts',
    target: 'supabase/functions/_shared/agent-collections.gen.ts',
    allowedImports: [],
    siblings: { './agent-changes': './agent-changes.gen.ts', './text': './text.gen.ts' },
  },
  {
    source: 'packages/core/src/agent-changes.ts',
    target: 'supabase/functions/_shared/agent-changes.gen.ts',
    allowedImports: ['zod'],
    siblings: { './agent-rhythm': './agent-rhythm.gen.ts' },
  },
  {
    source: 'packages/core/src/agent-tools.ts',
    target: 'supabase/functions/_shared/agent-tools.gen.ts',
    allowedImports: ['zod'],
    siblings: {
      './agent-chores': './agent-chores.gen.ts',
      './agent-rhythm': './agent-rhythm.gen.ts',
      './list-amount': './list-amount.gen.ts',
    },
  },
  // Spec 0214: the agent reads chores through the app's own functions (household row, turn,
  // season), never a second implementation in the function.
  {
    source: 'packages/core/src/agent-chores.ts',
    target: 'supabase/functions/_shared/agent-chores.gen.ts',
    allowedImports: [],
    siblings: {
      './chore-schedule': './chore-schedule.gen.ts',
      './chores': './chores.gen.ts',
      './dates': './dates.gen.ts',
      './household-row': './household-row.gen.ts',
      './types': './types.gen.ts',
    },
  },
  {
    source: 'packages/core/src/household-row.ts',
    target: 'supabase/functions/_shared/household-row.gen.ts',
    allowedImports: [],
    siblings: {
      './chore-reasons': './chore-reasons.gen.ts',
      './chore-schedule': './chore-schedule.gen.ts',
      './chores': './chores.gen.ts',
      './dates': './dates.gen.ts',
      './notifications': './notifications.gen.ts',
      './types': './types.gen.ts',
    },
  },
  {
    source: 'packages/core/src/chore-reasons.ts',
    target: 'supabase/functions/_shared/chore-reasons.gen.ts',
    allowedImports: [],
    siblings: {
      './chore-schedule': './chore-schedule.gen.ts',
      './dates': './dates.gen.ts',
      './trips': './trips.gen.ts',
      './types': './types.gen.ts',
    },
  },
  {
    source: 'packages/core/src/chore-schedule.ts',
    target: 'supabase/functions/_shared/chore-schedule.gen.ts',
    allowedImports: [],
    siblings: {
      './chores': './chores.gen.ts',
      './dates': './dates.gen.ts',
      './trips': './trips.gen.ts',
      './types': './types.gen.ts',
    },
  },
  {
    source: 'packages/core/src/chores.ts',
    target: 'supabase/functions/_shared/chores.gen.ts',
    allowedImports: [],
    siblings: {
      './dates': './dates.gen.ts',
      './sync-delta': './sync-delta.gen.ts',
      './types': './types.gen.ts',
    },
  },
  {
    source: 'packages/core/src/trips.ts',
    target: 'supabase/functions/_shared/trips.gen.ts',
    allowedImports: [],
    siblings: { './dates': './dates.gen.ts', './types': './types.gen.ts' },
  },
  {
    source: 'packages/core/src/dates.ts',
    target: 'supabase/functions/_shared/dates.gen.ts',
    allowedImports: [],
    siblings: { './types': './types.gen.ts' },
  },
  {
    source: 'packages/core/src/notifications.ts',
    target: 'supabase/functions/_shared/notifications.gen.ts',
    allowedImports: [],
    siblings: { './types': './types.gen.ts' },
  },
  {
    source: 'packages/core/src/sync-delta.ts',
    target: 'supabase/functions/_shared/sync-delta.gen.ts',
    allowedImports: [],
  },
  {
    // The shared types; the two fields typed from modules the function does not need (an
    // activity's icon, a calendar reminder) are plain there.
    source: 'packages/core/src/types.ts',
    target: 'supabase/functions/_shared/types.gen.ts',
    allowedImports: ['zod'],
    replace: [
      ["import type { ActivityIcon } from './activity-kinds';", 'type ActivityIcon = string;'],
      ["import type { EntryReminder } from './reminder';", 'type EntryReminder = unknown;'],
    ],
  },
  {
    // Spec 0193: the list's summed amounts, as the agent reads them.
    source: 'packages/core/src/list-amount.ts',
    target: 'supabase/functions/_shared/list-amount.gen.ts',
    allowedImports: [],
  },
  {
    source: 'packages/core/src/agent-household-search.ts',
    target: 'supabase/functions/_shared/agent-household-search.gen.ts',
    allowedImports: ['zod'],
    siblings: { './agent-tools': './agent-tools.gen.ts' },
  },
  {
    source: 'packages/core/src/search-index.ts',
    target: 'supabase/functions/_shared/search-index.gen.ts',
    allowedImports: ['zod'],
  },
  {
    source: 'packages/core/src/web-results.ts',
    target: 'supabase/functions/_shared/web-results.gen.ts',
    allowedImports: [],
  },
  {
    // Spec 0135: the contract of ai-workout-capture.
    source: 'packages/core/src/workout-capture-contract.ts',
    target: 'supabase/functions/_shared/workout-capture.gen.ts',
    allowedImports: ['zod'],
  },
];
const check = process.argv.includes('--check');
let failed = false;

for (const { source, target, allowedImports, siblings = {}, replace = [] } of copies) {
  let content = await readFile(resolve(root, source), 'utf8');
  for (const [from, to] of replace) {
    if (!content.includes(from)) {
      console.error(`${source}: "${from}" not found; update the replace list in gen-edge.mjs.`);
      failed = true;
    }
    content = content.replace(from, to);
  }
  const imports = [...content.matchAll(/^\s*import[^;]*?from\s+['"]([^'"]+)['"]/gm)].map(
    (m) => m[1],
  );
  const foreign = imports.filter((name) => !allowedImports.includes(name) && !(name in siblings));
  if (foreign.length > 0) {
    const allowed = allowedImports.length > 0 ? `only ${allowedImports.join(', ')}` : 'nothing';
    console.error(`${source} may import ${allowed}, found: ${foreign.join(', ')}`);
    failed = true;
    continue;
  }
  for (const [from, to] of Object.entries(siblings)) {
    content = content.replaceAll(`from '${from}';`, `from '${to}';`);
  }
  const targetPath = resolve(root, target);
  // Longer import paths (`./dates.gen.ts`) can push a line past the print width: format the copy
  // as `pnpm format` would, so the check and format:check agree.
  const expected = await prettier.format(
    `// Generated from ${source} by \`pnpm gen:edge\` — do not edit.\n${content}`,
    { ...(await prettier.resolveConfig(targetPath)), filepath: targetPath },
  );
  if (check) {
    const actual = await readFile(targetPath, 'utf8').catch(() => undefined);
    if (actual !== expected) {
      console.error(`${target} is out of date. Run \`pnpm gen:edge\`.`);
      failed = true;
    }
  } else {
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, expected);
    console.log(`Wrote ${target}`);
  }
}
if (failed) process.exit(1);
