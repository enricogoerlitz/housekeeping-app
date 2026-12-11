// Spec 0134, REQ-007: `pnpm foundry:evals:geraete [--runs 2] [--cases G1,G6]
// [--functions http://127.0.0.1:…/functions/v1]`. Sends each photo to the LOCAL ai-equipment as
// the local test person (real Foundry behind the local edge runtime), scores the answer against the
// household's catalogue, prints a table and writes the results to tmp/equipment-evals/
// (git-ignored). It stores nothing: recognising writes no data.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { EquipmentRecognitionReplySchema } from '@housekeeping/core';

import { connect, type Local } from '../local';
import { EQUIPMENT_CASES } from './cases';
import { describeReply, formatEquipmentTable, scoreEquipment, type EquipmentRun } from './score';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const outDir = path.join(root, 'tmp/equipment-evals');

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

/** The household's devices by id, read under the test person's RLS. */
async function deviceNames(local: Local): Promise<Map<string, string>> {
  const url = `${local.base}/rest/v1/equipment?select=id,name&household_id=eq.${local.householdId}`;
  const res = await fetch(url, { headers: headers(local) });
  if (!res.ok) throw new Error(`Geräte ${res.status}`);
  const rows = (await res.json()) as { id: string; name: string }[];
  return new Map(rows.map((row) => [row.id, row.name]));
}

async function main(): Promise<void> {
  const local = await connect(root, option('functions'));
  const names = await deviceNames(local);
  const runs = Number(option('runs') ?? 1);
  const only = option('cases')?.split(',');
  const cases = EQUIPMENT_CASES.filter((entry) => !only || only.includes(entry.id));
  const results: EquipmentRun[] = [];
  for (let run = 1; run <= runs; run += 1) {
    for (const evalCase of cases) {
      const photo = readFileSync(path.join(here, 'photos', evalCase.photo)).toString('base64');
      const started = Date.now();
      const result: EquipmentRun = { caseId: evalCase.id, pass: false, got: '', ms: 0 };
      try {
        const res = await fetch(`${local.functions}/ai-equipment`, {
          method: 'POST',
          headers: headers(local),
          body: JSON.stringify({
            householdId: local.householdId,
            photo: `data:image/jpeg;base64,${photo}`,
          }),
        });
        if (!res.ok) result.error = `HTTP ${res.status}`;
        else {
          const reply = EquipmentRecognitionReplySchema.parse(await res.json());
          result.pass = scoreEquipment(evalCase, reply, names);
          result.got = describeReply(reply, names);
        }
      } catch (error) {
        result.error = error instanceof Error ? error.message.slice(0, 200) : 'Fehler';
      }
      result.ms = Date.now() - started;
      results.push(result);
      console.log(formatEquipmentTable([result]).split('\n')[0]);
    }
  }
  console.log(`\n${formatEquipmentTable(results)}`);
  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`Ergebnisse: ${path.relative(root, file)}`);
  if (results.some((result) => !result.pass)) process.exitCode = 1;
}

await main();
