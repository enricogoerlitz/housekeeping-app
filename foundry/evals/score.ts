// Spec 0112: scoring of eval runs. A run passes when every check of its case passes; a check that
// throws counts as failed. The summary per case gives the pass rate over its runs, each check's
// rate, the mean number of tool calls and the latency (first text, whole answer).
import type { EvalCase, EvalContext } from './cases';
import type { Transcript } from './transcript';

export interface RunResult {
  caseId: string;
  run: number;
  pass: boolean;
  checks: Record<string, boolean>;
  /** Tool calls of all turns. */
  calls: number;
  /** Mean over the turns that wrote text; null when none did. */
  firstTextMs: number | null;
  /** All turns together. */
  totalMs: number;
  error?: string;
}

export interface CaseSummary {
  caseId: string;
  title: string;
  heldOut: boolean;
  runs: number;
  passed: number;
  /** Runs in which each check passed. */
  checks: Record<string, number>;
  avgCalls: number;
  avgFirstTextS: number | null;
  avgTotalS: number;
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

const round1 = (value: number) => Math.round(value * 10) / 10;

export function scoreRun(
  evalCase: EvalCase,
  transcript: Transcript,
  context: EvalContext,
): RunResult {
  const broken = transcript.error !== undefined || transcript.turns.length === 0;
  const checks = Object.fromEntries(
    evalCase.checks.map((check) => {
      if (broken) return [check.id, false];
      try {
        return [check.id, check.test(transcript, context) === true];
      } catch {
        return [check.id, false];
      }
    }),
  );
  const firsts = transcript.turns.flatMap((turn) =>
    turn.firstTextMs === null ? [] : [turn.firstTextMs],
  );
  return {
    caseId: transcript.caseId,
    run: transcript.run,
    pass: !broken && Object.values(checks).every(Boolean),
    checks,
    calls: transcript.turns.reduce((sum, turn) => sum + turn.calls.length, 0),
    firstTextMs: firsts.length > 0 ? mean(firsts) : null,
    totalMs: transcript.turns.reduce((sum, turn) => sum + turn.totalMs, 0),
    ...(transcript.error !== undefined ? { error: transcript.error } : {}),
  };
}

export function summarize(
  cases: readonly EvalCase[],
  results: readonly RunResult[],
): CaseSummary[] {
  return cases.flatMap((evalCase) => {
    const runs = results.filter((result) => result.caseId === evalCase.id);
    if (runs.length === 0) return [];
    const firsts = runs.flatMap((run) => (run.firstTextMs === null ? [] : [run.firstTextMs]));
    return [
      {
        caseId: evalCase.id,
        title: evalCase.title,
        heldOut: evalCase.heldOut === true,
        runs: runs.length,
        passed: runs.filter((run) => run.pass).length,
        checks: Object.fromEntries(
          evalCase.checks.map((check) => [
            check.id,
            runs.filter((run) => run.checks[check.id]).length,
          ]),
        ),
        avgCalls: round1(mean(runs.map((run) => run.calls))),
        avgFirstTextS: firsts.length > 0 ? round1(mean(firsts) / 1000) : null,
        avgTotalS: round1(mean(runs.map((run) => run.totalMs)) / 1000),
      },
    ];
  });
}

/** A Markdown table: one row per case and a total row. */
export function formatTable(rows: readonly CaseSummary[]): string {
  const lines = [
    '| Fall | Titel | bestanden | Prüfungen | Aufrufe | erster Text s | gesamt s |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows
      .map((row) =>
        [
          `${row.caseId}${row.heldOut ? '*' : ''}`,
          row.title,
          `${row.passed}/${row.runs}`,
          Object.entries(row.checks)
            .map(([id, passed]) => `${id} ${passed}/${row.runs}`)
            .join(', '),
          String(row.avgCalls),
          row.avgFirstTextS === null ? '–' : String(row.avgFirstTextS),
          String(row.avgTotalS),
        ].join(' | '),
      )
      .map((line) => `| ${line} |`),
  ];
  const runs = rows.reduce((sum, row) => sum + row.runs, 0);
  const passed = rows.reduce((sum, row) => sum + row.passed, 0);
  const firsts = rows.flatMap((row) => (row.avgFirstTextS === null ? [] : [row.avgFirstTextS]));
  lines.push(
    `| Gesamt | ${rows.length} Fälle | ${passed}/${runs} | | ${round1(mean(rows.map((row) => row.avgCalls)))} | ${
      firsts.length > 0 ? round1(mean(firsts)) : '–'
    } | ${round1(mean(rows.map((row) => row.avgTotalS)))} |`,
  );
  return lines.join('\n');
}
