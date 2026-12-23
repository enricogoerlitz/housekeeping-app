// Spec 0135, REQ-011: `pnpm foundry:evals:mitschrift [--runs 2] [--cases M1,M5]
// [--functions http://127.0.0.1:…]`. Sends each case to the LOCAL ai-workout-capture as the local
// test person (real Foundry behind the local edge runtime), scores the answer, prints a table and
// writes the results to tmp/mitschrift-evals/ (git-ignored). It stores nothing: reading the
// Mitschrift writes no data.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { WorkoutCaptureReplySchema } from '@housekeeping/core';

import { connect, type Local } from '../local';
import { CAPTURE_CASES } from './cases';
import { describeCapture, formatCaptureTable, scoreCapture, type CaptureRun } from './score';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outDir = path.join(root, 'tmp/mitschrift-evals');

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

const headers = (local: Local) => ({
  apikey: local.anon,
  Authorization: `Bearer ${local.jwt}`,
  'Content-Type': 'application/json',
});

async function main(): Promise<void> {
  const local = await connect(root, option('functions'));
  const runs = Number(option('runs') ?? 1);
  const only = option('cases')?.split(',');
  const cases = CAPTURE_CASES.filter((entry) => !only || only.includes(entry.id));
  const results: CaptureRun[] = [];
  for (let run = 1; run <= runs; run += 1) {
    for (const evalCase of cases) {
      const photos = evalCase.pictures.map(
        (name) =>
          `data:image/jpeg;base64,${readFileSync(path.join(here, 'bilder', name)).toString('base64')}`,
      );
      const started = Date.now();
      const result: CaptureRun = {
        caseId: evalCase.id,
        pass: false,
        problems: [],
        got: '',
        ms: 0,
      };
      try {
        const res = await fetch(`${local.functions}/ai-workout-capture`, {
          method: 'POST',
          headers: headers(local),
          body: JSON.stringify({
            householdId: local.householdId,
            sportKey: evalCase.sportKey,
            sportName: evalCase.sportName,
            text: evalCase.text,
            photos,
            exercises: [],
            routesAndLaps: true,
          }),
        });
        if (!res.ok) result.error = `HTTP ${res.status}`;
        else {
          const reply = WorkoutCaptureReplySchema.parse(await res.json());
          result.problems = scoreCapture(evalCase, reply);
          result.pass = result.problems.length === 0;
          result.got = describeCapture(reply);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message.slice(0, 200) : 'Fehler';
      }
      result.ms = Date.now() - started;
      results.push(result);
      console.log(formatCaptureTable([result]).split('\n')[0]);
    }
  }
  console.log(`\n${formatCaptureTable(results)}`);
  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`Ergebnisse: ${path.relative(root, file)}`);
  if (results.some((result) => !result.pass)) process.exitCode = 1;
}

await main();
