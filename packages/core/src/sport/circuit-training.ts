// A finished Zirkel in its training (spec 0234, REQ-006): the total time as Dauer, unless one is
// entered already, and a line with rounds and intervals in the Notiz. „Rückgängig“ takes back only
// what is still as it was entered.
import {
  WORKOUT_DURATION_MAX_S,
  WORKOUT_DURATION_MIN_S,
  WORKOUT_NOTE_MAX,
  type Workout,
} from '../workouts';
import { timerClock, timerState, type CircuitEntry, type TimerRun } from './interval-timer';
import { formatTimerSeconds, intervalTimes } from './timer-templates';
import { setWorkoutNote } from './training';

const counted = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The intervals worked to their end. */
export function circuitIntervalsDone(run: TimerRun, now: number): number {
  const state = timerState(run, now);
  let end = 0;
  return state.phases.filter((phase) => {
    end += phase.durationMs;
    return phase.kind === 'work' && end <= state.elapsedMs;
  }).length;
}

/** „Zirkel „Bauch“ · 3 Runden · 18 Intervalle 45/15 · 19:15“; one ended early says how far it got. */
export function circuitLine(run: TimerRun, now: number): string | undefined {
  if (run.mode !== 'circuit') return undefined;
  const state = timerState(run, now);
  const intervals = run.config.rounds * run.config.stations;
  // „45/15“; without a rest „45 s“, which alone would not read as a time.
  const times =
    run.config.restS > 0 ? intervalTimes(run.config) : formatTimerSeconds(run.config.workS);
  const done = circuitIntervalsDone(run, now);
  return [
    run.name ? `Zirkel „${run.name}“` : 'Zirkel',
    ...(run.endedAt === undefined
      ? [
          counted(run.config.rounds, 'Runde', 'Runden'),
          `${counted(intervals, 'Intervall', 'Intervalle')} ${times}`,
        ]
      : [`nach ${done} von ${counted(intervals, 'Intervall', 'Intervallen')} ${times} beendet`]),
    timerClock(state.totalTimeMs),
  ].join(' · ');
}

/** What the Zirkel adds to the training, and what „Rückgängig“ needs to take it out again. */
export function enterCircuit(
  workout: Workout,
  run: TimerRun,
  now: number,
): { workout: Workout; entry: CircuitEntry } {
  const totalS = Math.round(timerState(run, now).totalTimeMs / 1000);
  const line = circuitLine(run, now);
  const note = [workout.note, line].filter(Boolean).join('\n');
  // An own Dauer is never overwritten; a full Notiz is not cut.
  const takesDuration =
    workout.durationS === null &&
    totalS >= WORKOUT_DURATION_MIN_S &&
    totalS <= WORKOUT_DURATION_MAX_S;
  const takesLine = line !== undefined && note.length <= WORKOUT_NOTE_MAX;
  return {
    workout: {
      ...workout,
      ...(takesDuration ? { durationS: totalS } : {}),
      ...(takesLine ? { note } : {}),
    },
    entry: {
      workoutId: workout.id,
      ...(takesLine ? { line } : {}),
      ...(takesDuration ? { durationS: totalS } : {}),
    },
  };
}

/** „Rückgängig“: the line and the Dauer go where they are still the entered ones. */
export function takeBackCircuit(workout: Workout, entry: CircuitEntry): Workout {
  let next = workout;
  if (entry.durationS !== undefined && workout.durationS === entry.durationS) {
    next = { ...next, durationS: null };
  }
  if (entry.line !== undefined && workout.note) {
    const lines = workout.note.split('\n');
    const at = lines.lastIndexOf(entry.line);
    if (at >= 0) next = setWorkoutNote(next, lines.filter((_, index) => index !== at).join('\n'));
  }
  return next;
}
