// Spec 0135, REQ-011: scoring of one answer of ai-workout-capture. A case passes when every expected
// exercise comes back (a name with its word) with exactly the expected sets, no other exercise
// comes back where the case says „only“, no name contains a forbidden word, the run values are
// close (distance ± 50 m, duration ± 5 s, pulse exact) and a note is there when one is expected.
// Spec 0232: Routen and Abschnitte in order and none besides them, no total the text does not name.
// Spec 0139: Puls max and Höhenmeter exact, every Teilstrecke in order to ± 50 m and ± 2 s.
import type { WorkoutCaptureReply } from '@housekeeping/core';

import type { CaptureCase, ExpectedLap, ExpectedRoute, ExpectedSet } from './cases';

export interface CaptureRun {
  caseId: string;
  pass: boolean;
  /** What was missing or wrong; empty when it passed. */
  problems: string[];
  /** What came back, readable. */
  got: string;
  ms: number;
  error?: string;
}

const lower = (text: string) => text.toLocaleLowerCase('de-DE');

type ReplySet = WorkoutCaptureReply['exercises'][number]['sets'][number];

function sameSet(expected: ExpectedSet, got: ReplySet | undefined): boolean {
  if (!got) return false;
  return (['reps', 'weightKg', 'durationS'] as const).every(
    (key) => expected[key] === undefined || got[key] === expected[key],
  );
}

type ReplyRoute = NonNullable<WorkoutCaptureReply['routes']>[number];

function sameRoute(expected: ExpectedRoute, got: ReplyRoute | undefined): boolean {
  if (!got) return false;
  return (
    got.color === expected.color &&
    lower(got.grade ?? '') === (expected.grade ?? '') &&
    got.result === expected.result &&
    (expected.attempts === undefined || got.attempts === expected.attempts) &&
    (expected.note === undefined || lower(got.note ?? '').includes(expected.note))
  );
}

/** Written out, a Pause between two: „times 3“ and three times the same are equal. */
function writtenOut(laps: readonly ExpectedLap[]): string[] {
  const pieces = laps.flatMap((lap) =>
    Array.from({ length: lap.times ?? 1 }, () => [
      `${lap.kind} ${lap.distanceM ?? ''}/${lap.durationS ?? ''}`,
      `rest ${lap.restDistanceM ?? ''}/${lap.restDurationS ?? ''}`,
    ]).flat(),
  );
  const real = pieces.filter((piece) => piece !== 'rest /');
  return real.at(-1)?.startsWith('rest') ? real.slice(0, -1) : real;
}

export function scoreCapture(evalCase: CaptureCase, reply: WorkoutCaptureReply): string[] {
  const problems: string[] = [];
  const used = new Set<number>();
  for (const expected of evalCase.exercises) {
    const at = reply.exercises.findIndex(
      (exercise, index) => !used.has(index) && lower(exercise.name).includes(expected.word),
    );
    const exercise = reply.exercises[at];
    if (!exercise) {
      problems.push(`fehlt: ${expected.word}`);
      continue;
    }
    used.add(at);
    const ok =
      exercise.sets.length === expected.sets.length &&
      expected.sets.every((set, index) => sameSet(set, exercise.sets[index]));
    if (!ok) problems.push(`Sätze von ${exercise.name}`);
  }
  if (evalCase.only) {
    const extra = reply.exercises.filter((_, index) => !used.has(index));
    if (extra.length > 0) problems.push(`zu viel: ${extra.map((entry) => entry.name).join(', ')}`);
  }
  for (const word of evalCase.forbidden ?? []) {
    if (reply.exercises.some((exercise) => lower(exercise.name).includes(word))) {
      problems.push(`verboten: ${word}`);
    }
  }
  const run = evalCase.run;
  if (run) {
    const got = reply.run;
    const close =
      got?.distanceM !== undefined &&
      Math.abs(got.distanceM - run.distanceM) <= 50 &&
      got.durationS !== undefined &&
      Math.abs(got.durationS - run.durationS) <= 5 &&
      (run.avgHeartRate === undefined || got.avgHeartRate === run.avgHeartRate) &&
      (run.maxHeartRate === undefined || got.maxHeartRate === run.maxHeartRate) &&
      (run.elevationGainM === undefined || got.elevationGainM === run.elevationGainM);
    if (!close) problems.push('Lauf-Werte');
    const splits = run.splits;
    if (splits) {
      const gotSplits = got?.splits ?? [];
      const same =
        gotSplits.length === splits.length &&
        splits.every((split, index) => {
          const other = gotSplits[index];
          return (
            other !== undefined &&
            Math.abs(other.distanceM - split.distanceM) <= 50 &&
            Math.abs(other.durationS - split.durationS) <= 2
          );
        });
      if (!same) problems.push('Teilstrecken');
    }
  } else if (reply.run && !evalCase.laps) {
    problems.push('Lauf ohne Lauf');
  }
  const { routes, laps } = evalCase;
  if (routes) {
    const got = reply.routes ?? [];
    const same =
      got.length === routes.length && routes.every((route, index) => sameRoute(route, got[index]));
    if (!same) problems.push('Routen');
  }
  if (evalCase.durationS !== undefined && reply.durationS !== evalCase.durationS) {
    problems.push('Dauer');
  }
  if (laps) {
    if (writtenOut(laps).join() !== writtenOut(reply.run?.laps ?? []).join()) {
      problems.push('Abschnitte');
    }
    if (
      !run &&
      (reply.run?.distanceM !== evalCase.total?.distanceM ||
        reply.run?.durationS !== evalCase.total?.durationS)
    ) {
      problems.push('Gesamtwerte');
    }
    if (!run && reply.run?.splits?.length) problems.push('Kilometerzeiten');
  }
  if (evalCase.note && !reply.note) problems.push('Notiz fehlt');
  return problems;
}

export function describeCapture(reply: WorkoutCaptureReply): string {
  const parts = reply.exercises.map((exercise) => {
    const sets = exercise.sets
      .map((set) =>
        [
          set.reps !== undefined ? `${set.reps}` : '',
          set.weightKg !== undefined ? `${set.weightKg}kg` : '',
          set.durationS !== undefined ? `${set.durationS}s` : '',
          set.distanceM !== undefined ? `${set.distanceM}m` : '',
        ]
          .filter(Boolean)
          .join('×'),
      )
      .join(' ');
    return `${exercise.name} [${sets}]`;
  });
  if (reply.run) {
    const { distanceM, durationS, avgHeartRate, maxHeartRate, elevationGainM, splits } = reply.run;
    parts.push(
      [
        `Lauf ${distanceM ?? '?'} m, ${durationS ?? '?'} s, Puls ${avgHeartRate ?? '?'}`,
        maxHeartRate !== undefined ? `max ${maxHeartRate}` : '',
        elevationGainM !== undefined ? `${elevationGainM} Hm` : '',
        splits?.length
          ? `Teilstrecken ${splits.map((split) => `${split.distanceM}/${split.durationS}`).join(' ')}`
          : '',
      ]
        .filter(Boolean)
        .join(', '),
    );
  }
  if (reply.run?.laps?.length) parts.push(`Abschnitte ${writtenOut(reply.run.laps).join(', ')}`);
  for (const route of reply.routes ?? []) {
    const { color, grade, attempts, result, name, note } = route;
    parts.push(
      `Route ${[color, grade, attempts, result ?? 'offen', name, note].filter((value) => value !== undefined).join(' ')}`,
    );
  }
  if (reply.durationS !== undefined) parts.push(`Dauer ${reply.durationS} s`);
  if (reply.note) parts.push(`Notiz: ${reply.note}`);
  return parts.join('; ') || 'nichts';
}

export function formatCaptureTable(runs: readonly CaptureRun[]): string {
  const lines = runs.map((run) =>
    [
      run.caseId.padEnd(4),
      run.pass ? 'ok  ' : 'FAIL',
      `${(run.ms / 1000).toFixed(1).padStart(5)} s `,
      run.error ?? (run.pass ? run.got : `${run.problems.join(', ')} — ${run.got}`),
    ].join(' '),
  );
  const passed = runs.filter((run) => run.pass).length;
  return [...lines, `${passed}/${runs.length} bestanden`].join('\n');
}
