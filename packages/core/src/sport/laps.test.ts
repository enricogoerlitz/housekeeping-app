// Spec 0232, REQ-005 to REQ-007: the Abschnitte of an interval run.
import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout } from '../workouts';
import {
  addLap,
  enterLapCell,
  lapLabels,
  lapsSummary,
  LAPS_MAX,
  readLaps,
  removeLap,
  withLaps,
  type Lap,
} from './laps';
import { mergeWorkouts } from './merge-workout';
import { paceTrend, trackRecords } from './pace';
import { newTrackBests, recentAverageRate, trainingDistanceM } from './track';
import { isWorkoutDone } from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const run = (values: Partial<Workout> = {}): Workout =>
  WorkoutSchema.parse({
    id: uuid(1),
    householdId: uuid(2),
    memberId: uuid(3),
    sportKey: 'running',
    name: null,
    date: '2026-12-23',
    status: 'planned',
    durationS: null,
    note: null,
    exercises: [],
    track: null,
    editedAt: '2026-12-23T10:00:00.000Z',
    updatedBy: uuid(3),
    ...values,
  });
const ok = (entry: ReturnType<typeof enterLapCell>): Workout => {
  if ('error' in entry) throw new Error(entry.error);
  return entry.workout;
};

const LAPS: Lap[] = [
  { kind: 'warmup', distanceM: 2000, durationS: 750 },
  { kind: 'lap', distanceM: 400, durationS: 105 },
  { kind: 'rest', distanceM: 200, durationS: 80 },
  { kind: 'lap', distanceM: 400, durationS: 105 },
  { kind: 'cooldown', distanceM: 1000 },
];

describe('Abschnitte als Text im Training (0232, REQ-007)', () => {
  it('AC-020: written as one scalar and read back the same', () => {
    const workout = withLaps(run(), LAPS);
    expect(workout.track?.laps).toBe('w2000/750 l400/105 r200/80 l400/105 c1000/');
    expect(readLaps(workout.track)).toEqual(LAPS);
    expect(WorkoutSchema.safeParse(workout).success).toBe(true);
    expect(withLaps(workout, []).track).toBeNull();
  });

  it('AC-022: a text this version cannot read never empties the training', () => {
    for (const laps of [5, '', 'x9 l400', null, 'l400/105 z1/2 l0/0']) {
      const parsed = WorkoutSchema.safeParse({ ...run(), track: { distanceM: 5000, laps } });
      expect(parsed.success).toBe(true);
      expect(parsed.data?.track?.distanceM).toBe(5000);
    }
    expect(readLaps({ laps: 'l400/105 z1/2 l999999/1 l200/' })).toEqual([
      { kind: 'lap', distanceM: 400, durationS: 105 },
      { kind: 'lap', distanceM: 200 },
    ]);
    expect(readLaps(null)).toEqual([]);
  });

  it('AC-021: laps of one device and the pulse of the other both stay', () => {
    const base = run({ track: { distanceM: 5000 }, durationS: 1500 });
    const mine = { ...withLaps(base, LAPS), editedAt: '2026-12-23T10:05:00.000Z' };
    const theirs = {
      ...base,
      track: { distanceM: 5000, avgHr: 150 },
      editedAt: '2026-12-23T10:03:00.000Z',
    };
    const merged = mergeWorkouts({ known: [base], mine, theirs });
    expect(merged?.lost).toEqual([]);
    expect(merged?.workout.track).toMatchObject({ distanceM: 5000, avgHr: 150 });
    expect(readLaps(merged?.workout.track)).toEqual(LAPS);
  });

  it('AC-021: both changed the laps: the later one counts and it is said', () => {
    const base = withLaps(run(), LAPS);
    const mine = { ...withLaps(base, LAPS.slice(0, 2)), editedAt: '2026-12-23T10:02:00.000Z' };
    const theirs = { ...withLaps(base, LAPS.slice(1)), editedAt: '2026-12-23T10:03:00.000Z' };
    const merged = mergeWorkouts({ known: [base], mine, theirs });
    expect(readLaps(merged?.workout.track)).toEqual(LAPS.slice(1));
    expect(merged?.lost).toContain('Strecke');
  });
});

describe('Abschnitte von Hand (0232, REQ-006)', () => {
  it('AC-016: 400 in 1,45, Pause 200 in 1,20, the next one starts with 400 m and no time', () => {
    let workout = addLap(run({ track: { intensity: 'intervals' } }), 'lap');
    expect(readLaps(workout.track)).toEqual([{ kind: 'lap' }]);
    expect(isWorkoutDone(workout)).toBe(false);
    workout = ok(enterLapCell(workout, 0, 'distance', '400'));
    workout = ok(enterLapCell(workout, 0, 'time', '1,45'));
    workout = addLap(workout, 'rest');
    workout = ok(enterLapCell(workout, 1, 'distance', '200'));
    workout = ok(enterLapCell(workout, 1, 'time', '1,20'));
    workout = addLap(workout, 'lap');
    expect(readLaps(workout.track).at(-1)).toEqual({ kind: 'lap', distanceM: 400 });
    workout = addLap(workout, 'rest');
    expect(readLaps(workout.track).at(-1)).toEqual({
      kind: 'rest',
      distanceM: 200,
      durationS: 80,
    });
    expect(lapLabels(readLaps(workout.track), 'running')).toEqual(['1', 'Pause', '2', 'Pause']);
    expect(isWorkoutDone(workout)).toBe(true);
  });

  it('AC-017: Strecke and Zeit follow the sum while they are empty or that sum', () => {
    let workout = addLap(run(), 'lap');
    workout = ok(enterLapCell(workout, 0, 'distance', '1,5'));
    expect(workout.track?.distanceM).toBe(1500);
    expect(workout.durationS).toBeNull();
    workout = ok(enterLapCell(workout, 0, 'time', '6,00'));
    expect(workout.durationS).toBe(360);
    workout = addLap(workout, 'lap');
    expect(workout.track?.distanceM).toBe(3000);
    expect(workout.durationS).toBe(360);
    workout = ok(enterLapCell(workout, 1, 'time', '6:10'));
    expect(workout.durationS).toBe(730);
    workout = removeLap(workout, 0);
    expect(workout.track?.distanceM).toBe(1500);
    expect(workout.durationS).toBe(370);
  });

  it('AC-017: own values stay, also when the last lap goes', () => {
    let workout = withLaps(run({ track: { distanceM: 8000 }, durationS: 2700 }), LAPS);
    expect(workout.track?.distanceM).toBe(8000);
    expect(workout.durationS).toBe(2700);
    workout = withLaps(workout, []);
    expect(workout.track).toEqual({ distanceM: 8000 });
    expect(workout.durationS).toBe(2700);
  });

  it('AC-017: a lap without a time gives no invented total', () => {
    const workout = withLaps(run(), LAPS);
    expect(workout.track?.distanceM).toBe(4000);
    expect(workout.durationS).toBeNull();
    // A Stehpause has a time and no metres; a minute lap without metres leaves the Strecke empty.
    expect(
      withLaps(run(), [
        { kind: 'lap', distanceM: 400, durationS: 90 },
        { kind: 'rest', durationS: 60 },
      ]).track?.distanceM,
    ).toBe(400);
    expect(withLaps(run(), [{ kind: 'lap', durationS: 180 }]).track?.distanceM).toBeUndefined();
  });

  it('AC-018: what is no distance or time is refused with its reason', () => {
    const workout = withLaps(run(), LAPS);
    for (const text of ['abc', '5', '0', '-400', '200000']) {
      expect(enterLapCell(workout, 1, 'distance', text)).toHaveProperty('error');
    }
    for (const text of ['1,2', '0,00', 'x', '45']) {
      expect(enterLapCell(workout, 1, 'time', text)).toHaveProperty('error');
    }
    expect(enterLapCell(workout, 9, 'time', '1,45')).toHaveProperty('error');
    expect(readLaps(ok(enterLapCell(workout, 1, 'distance', '2 km')).track)[1]?.distanceM).toBe(
      2000,
    );
    expect(readLaps(ok(enterLapCell(workout, 1, 'time', '')).track)[1]).toEqual({
      kind: 'lap',
      distanceM: 400,
    });
  });

  it('AC-019: at most 100', () => {
    const many = withLaps(
      run(),
      Array.from({ length: LAPS_MAX + 5 }, () => ({ kind: 'lap', distanceM: 400 }) as const),
    );
    expect(readLaps(many.track)).toHaveLength(LAPS_MAX);
    expect(addLap(many, 'lap')).toBe(many);
  });

  it('names the laps as the Sportart does and sums them up', () => {
    expect(lapLabels(LAPS, 'running')).toEqual(['Einlaufen', '1', 'Pause', '2', 'Auslaufen']);
    expect(lapLabels(LAPS, 'cycling')[0]).toBe('Einfahren');
    expect(lapsSummary(LAPS)).toBe('Zusammen 4 km · noch nicht alle Zeiten');
    expect(lapsSummary(LAPS.slice(0, 4))).toBe('Zusammen 3 km · 17:20');
    expect(lapsSummary([{ kind: 'lap' }])).toBeUndefined();
  });
});

describe('Abschnitte unter „Fortschritt“ (0232 mit 0233)', () => {
  const done = (n: number, date: string, values: Partial<Workout>) =>
    run({ id: uuid(n), date, status: 'done', ...values });
  const steady = done(10, '2026-12-10', { track: { distanceM: 5000 }, durationS: 1800 });
  // Without „Intervalle“ chosen: the laps alone say it.
  const laps = done(11, '2026-12-12', {
    track: { distanceM: 6000, intensity: 'race', laps: 'l3000/600 r/60 l3000/600' },
    durationS: 1260,
  });
  const all = [steady, laps];
  const me = steady.memberId!;

  it('AC-031: counts its kilometres and is the longest, but gives no pace', () => {
    expect(trainingDistanceM(laps)).toBe(6000);
    const trend = paceTrend(all, me, 'running', { from: '2026-12-01', today: '2026-12-23' });
    expect(trend.points).toHaveLength(1);
    expect(trend.intervals).toBe(1);
    const next = done(12, '2026-12-14', { track: { distanceM: 5000 }, durationS: 1700 });
    expect(recentAverageRate([...all, next], next)).toBe('Ø letzte 1: 6:00');
  });

  it('AC-031: gives no best time over 5 km', () => {
    expect(newTrackBests(all, laps).map((best) => best.kind)).toEqual(['longest']);
    const records = trackRecords(all, me, 'running', '2026-12-01');
    expect(records.find((record) => record.key === 'fastest5k')?.ever.workoutId).toBe(steady.id);
    expect(records.find((record) => record.key === 'longest')?.ever.workoutId).toBe(laps.id);
  });
});
