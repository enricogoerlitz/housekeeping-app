// Spec 0232: „Mit KI ausfüllen“ reads Routen (REQ-003) and intervals (REQ-005).
import { describe, expect, it } from 'vitest';

import { WorkoutCaptureReplySchema, type WorkoutCaptureReply } from '../workout-capture-contract';
import { WorkoutSchema, type Workout } from '../workouts';
import {
  applyCaptureReading,
  captureAiPart,
  captureEnteredText,
  mergeAiReading,
  readCaptureLocally,
  type CaptureForm,
  type CaptureReading,
} from './capture';
import { readLaps } from './laps';
import { intermediateTimes } from './track';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const workout = (values: Partial<Workout> = {}): Workout =>
  WorkoutSchema.parse({
    id: uuid(1),
    householdId: uuid(2),
    memberId: uuid(3),
    sportKey: 'bouldering',
    name: null,
    date: '2026-12-23',
    status: 'planned',
    durationS: null,
    note: null,
    exercises: [],
    routes: [],
    track: null,
    editedAt: '2026-12-23T10:00:00.000Z',
    ...values,
  });
const run = (values: Partial<Workout> = {}) => workout({ sportKey: 'running', ...values });
let counter = 100;
const at = {
  newId: () => uuid((counter += 1)),
  now: '2026-12-23T10:00:00.000Z',
  today: '2026-12-23',
  rest: null,
};
const nothing: CaptureReading = { lines: [], photos: 0, exercises: [] };
const enter = (training: Workout, reply: WorkoutCaptureReply, form: CaptureForm) => {
  const reading = mergeAiReading(nothing, WorkoutCaptureReplySchema.parse(reply), {
    lines: [],
    photos: 0,
    catalog: [],
    training: [],
    form,
    sportKey: training.sportKey,
  });
  const result = applyCaptureReading(training, reading, at);
  expect(WorkoutSchema.safeParse(result.workout).success).toBe(true);
  return result;
};
const withoutIds = (training: Workout) => training.routes?.map(({ id: _id, ...route }) => route);

describe('Routen aus Text (0232, REQ-003)', () => {
  it('AC-005, AC-006: colour, grade, attempts, result, place and the duration', () => {
    const { workout: entered, entered: done } = enter(
      workout(),
      {
        exercises: [],
        routes: [
          { color: 'blue', grade: '6a', result: 'flash' },
          { color: 'red', grade: '6b+', attempts: 4, result: 'top' },
          { color: 'black', grade: '6C', attempts: 5, result: 'project', note: 'an der Höhle.' },
          { color: 'green', attempts: 2 },
        ],
        durationS: 5400,
      },
      'routes',
    );
    expect(withoutIds(entered)).toEqual([
      { color: 'blue', grade: '6A', attempts: 1, result: 'flash' },
      { color: 'red', grade: '6B+', attempts: 4, result: 'top' },
      { color: 'black', grade: '6C', attempts: 5, result: 'project', note: 'an der Höhle' },
      { color: 'green', attempts: 2 },
    ]);
    expect(entered.durationS).toBe(5400);
    expect(entered.exercises).toEqual([]);
    expect(entered.note).toBeNull();
    expect(captureEnteredText(done)).toBe('4 Routen und Dauer eingetragen');
  });

  it('AC-007: with a line for the AI it gets all lines, so nothing is doubled or out of order', () => {
    const lines = ['das rote projekt 5 versuche', 'blau 6a flash', 'grün im dritten getoppt'];
    const local = readCaptureLocally(lines, [], [], { form: 'routes', sportKey: 'bouldering' });
    expect(local.reading.routes).toHaveLength(1);
    const part = captureAiPart(lines, local, 'routes');
    expect(part.lines).toEqual(lines);
    expect(part.base.routes).toBeUndefined();
    expect(part.fallback).toBe(local.reading);
  });

  it('AC-008: an unusable value goes, the route stays', () => {
    const { workout: entered } = enter(
      workout(),
      {
        exercises: [],
        routes: [
          { grade: 'V4', color: 'blue', attempts: 1, result: 'top' },
          { name: 'x'.repeat(60), note: `Zeile\n${'y'.repeat(200)}`, attempts: 2 },
          { result: 'top' },
        ],
      },
      'routes',
    );
    const routes = withoutIds(entered);
    expect(routes?.[0]).toEqual({ color: 'blue', attempts: 1, result: 'top', note: 'V4' });
    expect(routes?.[1]?.name).toHaveLength(40);
    expect(routes?.[1]?.note).toHaveLength(120);
    // Neither grade, colour, name nor remark: still a route the person climbed.
    expect(routes?.[2]).toEqual({ attempts: 0, result: 'top' });
    expect(
      WorkoutCaptureReplySchema.safeParse({ exercises: [], routes: [{ attempts: 1000 }] }).success,
    ).toBe(false);
  });

  it('AC-009: Routen stay out of a training without them', () => {
    const { workout: entered, entered: done } = enter(
      workout({ sportKey: 'strength' }),
      { exercises: [], routes: [{ color: 'blue', result: 'top' }] },
      'exercises',
    );
    expect(entered.routes).toEqual([]);
    expect(captureEnteredText(done)).toBeUndefined();
  });
});

const EXAMPLE: WorkoutCaptureReply = {
  exercises: [],
  run: {
    laps: [
      { kind: 'warmup', times: 1, distanceM: 2000, durationS: 750 },
      {
        kind: 'lap',
        times: 6,
        distanceM: 400,
        durationS: 105,
        restDistanceM: 200,
        restDurationS: 80,
      },
      { kind: 'cooldown', times: 1, distanceM: 1000 },
    ],
  },
};

describe('Intervalle aus Text (0232, REQ-005)', () => {
  it('AC-012: laps with their own distance and time, no kilometre times, nothing invented', () => {
    const { workout: entered } = enter(run(), EXAMPLE, 'track');
    const laps = readLaps(entered.track);
    expect(laps).toHaveLength(14);
    expect(laps.filter((lap) => lap.kind === 'lap')).toEqual(
      Array.from({ length: 6 }, () => ({ kind: 'lap', distanceM: 400, durationS: 105 })),
    );
    expect(laps.at(-1)).toEqual({ kind: 'cooldown', distanceM: 1000 });
    expect(entered.track?.distanceM).toBe(6600);
    expect(entered.track?.intensity).toBe('intervals');
    expect(entered.track?.splits).toBeUndefined();
    expect(entered.durationS).toBeNull();
    expect(intermediateTimes(entered.track)).toEqual([]);
  });

  it('AC-012: no rest after the last interval when nothing follows', () => {
    const { workout: entered } = enter(
      run(),
      {
        exercises: [],
        run: {
          laps: [{ kind: 'lap', times: 8, distanceM: 200, durationS: 45, restDurationS: 60 }],
        },
      },
      'track',
    );
    expect(readLaps(entered.track)).toHaveLength(15);
    expect(entered.track?.distanceM).toBe(1600);
    expect(entered.durationS).toBe(8 * 45 + 7 * 60);
  });

  it('AC-019: at most 100 laps, and the Strecke is the sum of those', () => {
    const laps = Array.from({ length: 3 }, () => ({
      kind: 'lap' as const,
      times: 50,
      distanceM: 100,
    }));
    const { workout: entered } = enter(run(), { exercises: [], run: { laps } }, 'track');
    expect(readLaps(entered.track)).toHaveLength(100);
    expect(entered.track?.distanceM).toBe(10_000);
  });

  it('AC-013: a total named in the text goes before the sum', () => {
    const { workout: entered } = enter(
      run(),
      { exercises: [], run: { ...EXAMPLE.run, distanceM: 7000, durationS: 2400 } },
      'track',
    );
    expect(entered.track?.distanceM).toBe(7000);
    expect(entered.durationS).toBe(2400);
  });

  it('AC-014: kilometres stay Kilometerzeiten, other pieces become laps', () => {
    const local = (text: string) =>
      readCaptureLocally(text.split('\n'), [], [], { form: 'track', sportKey: 'running' }).reading;
    expect(local('1 km 5:52\n1 km 5:44\n0,5 km 2:50').track?.splits).toHaveLength(3);
    const mixed = local('2 km 12:30\n0,4 km 1:45\n1 km 6:00');
    expect(mixed.track?.splits).toBeUndefined();
    expect(readLaps(mixed.track)).toHaveLength(3);
    expect(mixed.track?.distanceM).toBe(3400);
    expect(mixed.durationS).toBe(1215);
    const { workout: entered } = enter(
      run(),
      {
        exercises: [],
        run: {
          splits: [
            { distanceM: 2000, durationS: 750 },
            { distanceM: 400, durationS: 105 },
          ],
        },
      },
      'track',
    );
    expect(entered.track?.splits).toBeUndefined();
    expect(readLaps(entered.track)).toHaveLength(2);
  });

  it('AC-015: the chosen Belastung stays; new laps take the place of old kilometre times', () => {
    const { workout: entered } = enter(
      run({
        track: { intensity: 'race', splits: [{ distanceM: 1000, durationS: 300 }], avgHr: 150 },
      }),
      EXAMPLE,
      'track',
    );
    expect(entered.track).toMatchObject({ intensity: 'race', avgHr: 150 });
    expect(entered.track?.splits).toBeUndefined();
  });
});
