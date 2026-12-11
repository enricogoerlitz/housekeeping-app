// Spec 0112: `pnpm foundry:evals [--runs 3] [--cases K1,K4] [--concurrency 3] [--label name]
// [--functions http://127.0.0.1:…/functions/v1] [--keep-chats] | --cleanup`.
// Runs the catalogue against the LOCAL agent through the edge function, scores every run, prints
// a table and writes the results with all transcripts to tmp/agent-evals/ (git-ignored). Test data
// and chats it creates are deleted at the end; after a crash `--cleanup` does it from the state file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { CASES, daysFrom, type EvalCase, type EvalContext } from './cases';
import { deleteCreated, ensureFixtures, seedIds, type Created } from './fixtures';
import {
  callsOfItems,
  connect,
  conversationItems,
  conversationOf,
  deleteChat,
  sendTurn,
  type Local,
} from './local';
import { formatTable, scoreRun, summarize } from './score';
import type { Transcript } from './transcript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(root, 'tmp/agent-evals');
const stateFile = path.join(outDir, 'state.json');

interface State {
  rows: Created[];
  chats: string[];
}

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

function loadState(): State {
  return existsSync(stateFile)
    ? (JSON.parse(readFileSync(stateFile, 'utf8')) as State)
    : { rows: [], chats: [] };
}

const state = loadState();
const saveState = () => {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
};

async function cleanup(local: Local): Promise<void> {
  for (const chatId of [...state.chats])
    if (await deleteChat(local, chatId)) state.chats = state.chats.filter((id) => id !== chatId);
  state.rows = deleteCreated(local, state.rows);
  saveState();
  console.log(
    state.rows.length + state.chats.length === 0
      ? 'Testdaten und Chats gelöscht.'
      : `Nicht gelöscht: ${state.rows.length} Zeilen, ${state.chats.length} Chats (state.json).`,
  );
}

const todayInBerlin = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

async function runCase(
  local: Local,
  evalCase: EvalCase,
  run: number,
  context: EvalContext,
): Promise<Transcript> {
  const transcript: Transcript = { caseId: evalCase.id, run, turns: [] };
  let chatId: string | undefined;
  const seen = new Set<string>();
  try {
    for (const input of evalCase.turns(context)) {
      const sent = await sendTurn(local, { ...input, chatId });
      if (sent.chatId && !chatId) {
        chatId = sent.chatId;
        state.chats.push(chatId);
        saveState();
      }
      if (chatId) {
        const items = await conversationItems(conversationOf(chatId));
        const fresh = items.filter((item) => item.id && !seen.has(item.id));
        for (const item of fresh) if (item.id) seen.add(item.id);
        sent.record.calls = callsOfItems(fresh);
      }
      transcript.turns.push(sent.record);
      if (sent.record.error) break;
    }
  } catch (error) {
    transcript.error = error instanceof Error ? error.message.slice(0, 200) : 'Fehler';
  } finally {
    if (chatId && !args.includes('--keep-chats') && (await deleteChat(local, chatId, 24))) {
      state.chats = state.chats.filter((id) => id !== chatId);
      saveState();
    }
  }
  return transcript;
}

/** Runs the jobs with at most `limit` at a time. */
async function pool<T>(jobs: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, jobs.length) }, async () => {
      while (next < jobs.length) {
        const at = next;
        next += 1;
        results[at] = await jobs[at]!();
      }
    }),
  );
  return results;
}

async function main(): Promise<number> {
  const local = await connect(root, option('functions'));
  if (args.includes('--cleanup')) {
    await cleanup(local);
    return 0;
  }
  const runs = Number(option('runs') ?? 3);
  const concurrency = Number(option('concurrency') ?? 3);
  const wanted = option('cases')?.split(',');
  const label = option('label') ?? 'lauf';
  const cases = CASES.filter((entry) => !wanted || wanted.includes(entry.id));
  const record = (created: Created) => {
    state.rows.push(created);
    saveState();
  };
  const today = todayInBerlin();
  const context: EvalContext = {
    today,
    days: daysFrom(today),
    ids: { ...(await seedIds(local)), ...(await ensureFixtures(local, record, today)) },
  };
  const transcripts: Transcript[] = [];
  const job = (evalCase: EvalCase, run: number) => async () => {
    // A broken connection says nothing about the agent: the run is repeated (twice at most).
    let transcript = await runCase(local, evalCase, run, context);
    for (let retry = 1; retry <= 2 && transcript.turns.some((turn) => turn.transport); retry += 1) {
      console.log(`${evalCase.id} #${run}: Verbindung abgebrochen, Wiederholung ${retry}`);
      transcript = await runCase(local, evalCase, run, context);
    }
    const result = scoreRun(evalCase, transcript, context);
    console.log(
      `${evalCase.id} #${run}: ${result.pass ? 'bestanden' : 'nicht bestanden'} (${Object.entries(
        result.checks,
      )
        .filter(([, ok]) => !ok)
        .map(([id]) => id)
        .join(', ')}${result.error ? ` Fehler ${result.error}` : ''})`,
    );
    transcripts.push(transcript);
    return result;
  };
  const jobsOf = (list: EvalCase[]) =>
    list.flatMap((evalCase) =>
      Array.from({ length: runs }, (_, index) => job(evalCase, index + 1)),
    );
  const results = await pool(jobsOf(cases.filter((entry) => !entry.without)), concurrency);
  // K2: without the DB-Fahrt activity, which only the runner may delete (it created it).
  const without = cases.filter((entry) => entry.without);
  if (without.length > 0) {
    const ours = state.rows.find((row) => row.id === context.ids.dbFahrt);
    if (ours) {
      state.rows = [...deleteCreated(local, [ours]), ...state.rows.filter((row) => row !== ours)];
      saveState();
      results.push(...(await pool(jobsOf(without), concurrency)));
    } else {
      console.log('K2 übersprungen: „DB Fahrt“ gab es schon vor dem Lauf.');
    }
  }
  await cleanup(local);
  const summaries = summarize(cases, results);
  const table = formatTable(summaries);
  const agent = parse(
    readFileSync(path.join(root, 'foundry/agents/household-agent.yaml'), 'utf8'),
  ) as { definition?: { reasoning?: { effort?: string } } };
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(outDir, `${label}-${stamp}.json`);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    file,
    JSON.stringify(
      {
        label,
        date: today,
        reasoning: agent.definition?.reasoning?.effort ?? null,
        runs,
        summaries,
        results,
        transcripts,
      },
      null,
      2,
    ),
  );
  console.log(`\n${table}\n\n* zurückgehalten (nicht zum Tunen)\n${path.relative(root, file)}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Fehler');
    process.exit(1);
  },
);
