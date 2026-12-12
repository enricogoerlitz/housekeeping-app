// Spec 0161: Bouldern als Verlauf (order, moving, − / +, Top as a switch, a Notiz per route) and
// Laufen auf einen Blick (cells of the Strecke, Kilometerzeiten, Zwischenzeiten, Distanzbereich,
// „Läufe“ in Fortschritt, the new values of the AI).
import { describe, expect, it } from 'vitest';

import { WorkoutSchema, type Workout } from '../workouts';
import { mergeAiReading, type CaptureReading } from './capture';
import { WorkoutRouteSchema, type WorkoutRoute } from './route-schema';
import {
  addRoute,
  moveRoute,
  setRouteNote,
  stepRouteAttempts,
  toggleRouteTop,
  updateRoute,
} from './routes';
import {
  canAddSplit,
  distanceRange,
  enterSplitTime,
  enterTrackCell,
  intermediateTimes,
  kmSplitLabel,
  runComparison,
  runRanges,
  strideHint,
  trackCellText,
} from './track';
import { WorkoutTrackSchema } from './track-schema';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-12';

let next = 100;
const id = () => uuid(next++);

function training(values: Partial<Workout> = {}): Workout {
  return {
    id: id(),
    householdId: HOUSEHOLD,
    memberId: ENRICO,
    sportKey: 'bouldering',
    name: null,
    date: TODAY,
    status: 'done',
    durationS: null,
    note: null,
    capture: null,
    exercises: [],
    editedAt: `${values.date ?? TODAY}T08:00:00.000Z`,
    planEntryId: null,
    seriesId: null,
    occurrenceDate: null,
    routes: [],
    ...values,
  };
}

const route = (values: Partial<WorkoutRoute> = {}): WorkoutRoute => ({
  id: id(),
  attempts: 0,
  ...values,
});

const colors = (workout: Workout) => workout.routes?.map((each) => each.color);

describe('Routen als Verlauf (REQ-001, REQ-002)', () => {
  it('AC-001: Blau, Grün, Gelb stay in the order they were entered', () => {
    let workout = training();
    for (const color of ['blue', 'green', 'yellow']) workout = addRoute(workout, { color }, id());
    expect(colors(workout)).toEqual(['blue', 'green', 'yellow']);
  });

  it('AC-003: Gelb to place 1 keeps values and ids', () => {
    const blue = route({ color: 'blue', attempts: 2 });
    const green = route({ color: 'green' });
    const yellow = route({ color: 'yellow', note: 'Überhang' });
    const moved = moveRoute(training({ routes: [blue, green, yellow] }), yellow.id, 0);
    expect(moved.routes).toEqual([yellow, blue, green]);
    expect(moveRoute(moved, yellow.id, 2).routes).toEqual([blue, green, yellow]);
  });

  it('AC-004: an unknown id, a place outside or an unreadable list change nothing', () => {
    const workout = training({ routes: [route(), route()] });
    expect(moveRoute(workout, uuid(9999), 0)).toBe(workout);
    expect(moveRoute(workout, workout.routes![0]!.id, 5)).toBe(workout);
    expect(moveRoute(workout, workout.routes![0]!.id, -1)).toBe(workout);
    const unreadable = training({ routes: undefined });
    expect(moveRoute(unreadable, uuid(1), 0)).toBe(unreadable);
  });
});

describe('Versuche mit − / + und Top als Schalter (REQ-003)', () => {
  const one = (values: Partial<WorkoutRoute>) => {
    const only = route(values);
    return { workout: training({ routes: [only] }), id: only.id };
  };
  const first = (workout: Workout) => workout.routes![0]!;

  it('AC-006: + counts one more attempt', () => {
    const { workout, id: routeId } = one({ attempts: 2 });
    expect(first(stepRouteAttempts(workout, routeId, 1))).toMatchObject({ attempts: 3 });
    expect(first(stepRouteAttempts(workout, routeId, -1))).toMatchObject({ attempts: 1 });
  });

  it('AC-007: never below 0 or above 999', () => {
    const low = one({ attempts: 0 });
    expect(stepRouteAttempts(low.workout, low.id, -1)).toBe(low.workout);
    const high = one({ attempts: 999 });
    expect(stepRouteAttempts(high.workout, high.id, 1)).toBe(high.workout);
  });

  it('AC-008: + after a Flash makes it a Top with 2 attempts', () => {
    const { workout, id: routeId } = one({ attempts: 1, result: 'flash' });
    expect(first(stepRouteAttempts(workout, routeId, 1))).toMatchObject({
      attempts: 2,
      result: 'top',
    });
  });

  it('AC-009: Top keeps the attempts; at 0 or 1 it is a Flash with 1', () => {
    const three = one({ attempts: 3 });
    expect(first(toggleRouteTop(three.workout, three.id))).toMatchObject({
      attempts: 3,
      result: 'top',
    });
    for (const attempts of [0, 1]) {
      const few = one({ attempts });
      expect(first(toggleRouteTop(few.workout, few.id))).toMatchObject({
        attempts: 1,
        result: 'flash',
      });
    }
  });

  it('AC-010: Top again opens the route and keeps its attempts', () => {
    for (const result of ['top', 'flash'] as const) {
      const topped = one({ attempts: 4, result });
      const opened = first(toggleRouteTop(topped.workout, topped.id));
      expect(opened.result).toBeUndefined();
      expect(opened.attempts).toBe(4);
    }
    // „Projekt“ is no Top: the switch makes it one.
    const project = one({ attempts: 2, result: 'project' });
    expect(first(toggleRouteTop(project.workout, project.id)).result).toBe('top');
  });
});

describe('Notiz je Route (REQ-004)', () => {
  const yellow = route({ color: 'yellow' });
  const workout = training({ routes: [yellow] });

  it('AC-011: a Notiz typed in the row', () => {
    const noted = setRouteNote(workout, yellow.id, '  Überhang links ');
    expect(noted?.routes?.[0]?.note).toBe('Überhang links');
    expect(WorkoutSchema.safeParse(noted).success).toBe(true);
  });

  it('AC-012: an emptied field removes the Notiz', () => {
    const noted = setRouteNote(workout, yellow.id, 'x')!;
    const cleared = setRouteNote(noted, yellow.id, '   ');
    expect(cleared?.routes?.[0]).not.toHaveProperty('note');
    expect(setRouteNote(workout, yellow.id, '')).toBe(workout);
  });

  it('AC-013: over 120 characters or control characters are refused', () => {
    expect(setRouteNote(workout, yellow.id, 'a'.repeat(121))).toBeUndefined();
    expect(setRouteNote(workout, yellow.id, 'a\nb')).toBeUndefined();
    expect(setRouteNote(workout, yellow.id, 'a'.repeat(120))?.routes?.[0]?.note).toHaveLength(120);
    const valid = (note: unknown) =>
      WorkoutRouteSchema.safeParse({ id: yellow.id, attempts: 0, note }).success;
    expect(valid('Überhang')).toBe(true);
    expect(valid('a'.repeat(121))).toBe(false);
    expect(valid(' ')).toBe(false);
    expect(valid('a​b')).toBe(false);
  });

  it('AC-014: „Route bearbeiten“ keeps the Notiz', () => {
    const noted = setRouteNote(workout, yellow.id, 'x')!;
    const edited = updateRoute(noted, yellow.id, { attempts: 2, grade: '6A' });
    expect(edited.routes?.[0]).toMatchObject({ note: 'x', grade: '6A', attempts: 2 });
  });
});

const run = (values: Partial<Workout> = {}) =>
  training({ sportKey: 'running', routes: undefined, track: null, ...values });

function entered(workout: Workout, cell: Parameters<typeof enterTrackCell>[1], text: string) {
  const result = enterTrackCell(workout, cell, text);
  if ('error' in result) throw new Error(result.error);
  return result.workout;
}

describe('Alle Werte eines Laufs auf der Seite (REQ-005)', () => {
  it('AC-015: a run without values has empty cells', () => {
    const empty = run();
    for (const cell of ['time', 'distance', 'avgHr', 'watts', 'stride', 'goal'] as const) {
      expect(trackCellText(empty, cell)).toBe('');
    }
  });

  it('AC-016: Zeit 28:30 and Strecke 5,2 give the duration and the pace', () => {
    const workout = entered(entered(run(), 'time', '28:30'), 'distance', '5,2');
    expect(workout.durationS).toBe(1710);
    expect(workout.track?.distanceM).toBe(5200);
    expect(trackCellText(workout, 'time')).toBe('28:30');
    expect(trackCellText(workout, 'distance')).toBe('5,2');
  });

  it('AC-017: Watt, Schrittlänge and Ziel', () => {
    let workout = entered(run(), 'watts', '240');
    workout = entered(workout, 'stride', '1,05');
    workout = entered(workout, 'goal', "Ø 7'30'' 5 km");
    workout = entered(workout, 'avgHr', '181');
    workout = entered(workout, 'kcal', '612');
    expect(workout.track).toEqual({
      watts: 240,
      strideCm: 105,
      goal: "Ø 7'30'' 5 km",
      avgHr: 181,
      kcal: 612,
    });
    expect(trackCellText(workout, 'stride')).toBe('1,05');
    expect(WorkoutSchema.safeParse(workout).success).toBe(true);
  });

  it('AC-018: values out of range are refused with a reason', () => {
    for (const [cell, text] of [
      ['avgHr', '300'],
      ['watts', 'abc'],
      ['watts', '2001'],
      ['stride', '5'],
      ['time', '0:30'],
      ['distance', '-1'],
      ['goal', 'a'.repeat(81)],
    ] as const) {
      const result = enterTrackCell(run(), cell, text);
      expect('error' in result && result.error.length > 0, `${cell} ${text}`).toBe(true);
    }
  });

  it('AC-019: an emptied cell clears the value; without any value the Strecke is null', () => {
    const workout = entered(run(), 'distance', '5,2');
    const cleared = entered(workout, 'distance', '');
    expect(cleared.track).toBeNull();
    const timed = entered(run({ durationS: 1710 }), 'time', '');
    expect(timed.durationS).toBeNull();
  });

  it('AC-020: without a measured stride it is computed as a hint', () => {
    const workout = run({ durationS: 1710, track: { distanceM: 5200, cadence: 168 } });
    expect(strideHint(workout)).toBe('1,09');
    expect(strideHint(run({ durationS: 1710, track: { distanceM: 5200 } }))).toBeUndefined();
  });

  it('Schema: the limits of the database', () => {
    const valid = (track: unknown) => WorkoutTrackSchema.safeParse(track).success;
    expect(valid({ watts: 0, strideCm: 30, goal: 'RUNDE' })).toBe(true);
    expect(valid({ watts: 2000, strideCm: 300 })).toBe(true);
    expect(valid({ watts: 2001 })).toBe(false);
    expect(valid({ strideCm: 29 })).toBe(false);
    expect(valid({ watts: 1.5 })).toBe(false);
    expect(valid({ goal: '' })).toBe(false);
    expect(valid({ goal: 'a\nb' })).toBe(false);
    expect(valid({ goal: 'a'.repeat(81) })).toBe(false);
  });
});

describe('Kilometerzeiten und Zwischenzeiten (REQ-006)', () => {
  const split = (workout: Workout, index: number, text: string) => {
    const result = enterSplitTime(workout, index, text);
    if ('error' in result) throw new Error(result.error);
    return result.workout;
  };

  it('AC-021: the kilometre after the Strecke is its rest', () => {
    let workout = run({ track: { distanceM: 3550 } });
    ['6:20', '10:28', '9:44', '11:49'].forEach((time, index) => {
      workout = split(workout, index, time);
    });
    expect(workout.track?.splits).toEqual([
      { distanceM: 1000, durationS: 380 },
      { distanceM: 1000, durationS: 628 },
      { distanceM: 1000, durationS: 584 },
      { distanceM: 550, durationS: 709 },
    ]);
    expect(kmSplitLabel(workout.track!.splits![0]!, 0)).toBe('1. km');
    expect(kmSplitLabel(workout.track!.splits![3]!, 3)).toBe('4. km · 0,55 km');
    // Without a Strecke every kilometre is a whole one; a changed time keeps its length.
    const plain = split(split(run(), 0, '5:00'), 0, '5:10');
    expect(plain.track?.splits).toEqual([{ distanceM: 1000, durationS: 310 }]);
  });

  it('AC-021: a kilometre more only until the Strecke is covered', () => {
    const covered = { distanceM: 1550, splits: [{ distanceM: 1000, durationS: 300 }] };
    expect(canAddSplit(covered)).toBe(true);
    expect(
      canAddSplit({ ...covered, splits: [...covered.splits, { distanceM: 550, durationS: 160 }] }),
    ).toBe(false);
    expect(canAddSplit({ splits: covered.splits })).toBe(true);
    expect(canAddSplit(null)).toBe(true);
  });

  it('AC-022: 3 km from the first three, none at 5 km', () => {
    const workout = run({
      track: {
        distanceM: 3550,
        splits: [
          { distanceM: 1000, durationS: 380 },
          { distanceM: 1000, durationS: 628 },
          { distanceM: 1000, durationS: 584 },
          { distanceM: 550, durationS: 709 },
        ],
      },
    });
    expect(intermediateTimes(workout.track)).toEqual([
      { label: '3 km', meters: 3000, durationS: 1592, text: '26:32' },
    ]);
    expect(intermediateTimes(null)).toEqual([]);
  });

  it('AC-023: 21,1 km lies inside the 22nd kilometre', () => {
    const splits = Array.from({ length: 22 }, () => ({ distanceM: 1000, durationS: 360 }));
    const marks = intermediateTimes({ distanceM: 22_000, splits });
    expect(marks.map((mark) => mark.label)).toEqual([
      '3 km',
      '5 km',
      '7 km',
      '10 km',
      '15 km',
      '20 km',
      '21,1 km',
    ]);
    expect(marks.at(-1)).toMatchObject({ durationS: 7596, text: '2:06:36' });
  });

  it('AC-024: a wrong time is refused, an emptied one removes the kilometre', () => {
    const workout = run({ track: { splits: [{ distanceM: 1000, durationS: 300 }] } });
    expect('error' in enterSplitTime(workout, 0, 'abc')).toBe(true);
    expect('error' in enterSplitTime(workout, 0, '0:00')).toBe(true);
    expect('error' in enterSplitTime(workout, 5, '5:00')).toBe(true);
    expect(split(workout, 0, '').track).toBeNull();
  });
});

describe('Distanzbereich (REQ-007)', () => {
  it('AC-025: as in Enrico’s table', () => {
    expect(distanceRange(3550)?.label).toBe('3–7 km');
    expect(distanceRange(7000)?.label).toBe('7–12 km');
    expect(distanceRange(12_000)?.label).toBe('7–12 km');
    expect(distanceRange(12_100)?.label).toBe('über 12 km');
    expect(distanceRange(2500)?.label).toBe('unter 3 km');
    expect(distanceRange(3000)?.label).toBe('3–7 km');
    expect(distanceRange(undefined)).toBeUndefined();
  });
});

describe('Läufe gegenüberstellen (REQ-008)', () => {
  const short = run({
    date: '2026-12-01',
    durationS: 1710,
    track: { distanceM: 3500, avgHr: 180, cadence: 134, kcal: 300 },
  });
  const long = run({
    date: '2026-12-05',
    durationS: 4650,
    track: { distanceM: 10_080 },
    memberId: NADJA,
  });
  const planned = run({ date: '2026-12-06', status: 'planned', track: { distanceM: 5000 } });
  const old = run({ date: '2026-10-01', durationS: 1800, track: { distanceM: 5000 } });
  const ride = run({ sportKey: 'cycling', durationS: 3600, track: { distanceM: 30_000 } });
  const all = [short, long, planned, old, ride];

  it('AC-026: newest first with their values; a range keeps only its runs', () => {
    const rows = runComparison(all, [ENRICO, NADJA], '2026-11-01');
    expect(rows.map((row) => row.workout.id)).toEqual([long.id, short.id]);
    expect(rows[1]).toMatchObject({
      memberId: ENRICO,
      range: '3to7',
      time: '28:30',
      distance: '3,5 km',
      pace: '8:09 /km',
      avgHr: '180',
      cadence: '134',
      kcal: '300',
    });
    expect(rows[0]).toMatchObject({ range: '7to12', avgHr: undefined });
    expect(rows.filter((row) => row.range === '7to12').map((row) => row.workout.id)).toEqual([
      long.id,
    ]);
    expect(runComparison(all, [ENRICO], '2026-11-01').map((row) => row.workout.id)).toEqual([
      short.id,
    ]);
  });

  it('AC-027: only ranges that occur', () => {
    const rows = runComparison([short], [ENRICO], '2026-11-01');
    expect(runRanges(rows).map((range) => range.label)).toEqual(['3–7 km']);
  });

  it('AC-028: none without runs with a Strecke', () => {
    expect(runComparison([planned, ride], [ENRICO], '2026-11-01')).toEqual([]);
  });
});

describe('Mit KI ausfüllen liest Watt und Schrittlänge (REQ-009)', () => {
  const nothing: CaptureReading = { lines: [], photos: 0, exercises: [] };
  const context = { lines: [], photos: 1, catalog: [], training: [], form: 'track' as const };

  it('AC-029: avgPowerW and strideLengthM become watts and strideCm', () => {
    const merged = mergeAiReading(
      nothing,
      { exercises: [], run: { distanceM: 8200, avgPowerW: 240, strideLengthM: 1.05 } },
      context,
    );
    expect(merged.track).toMatchObject({ distanceM: 8200, watts: 240, strideCm: 105 });
  });

  it('AC-030: values beyond the limits are left out, the rest stays', () => {
    const merged = mergeAiReading(
      nothing,
      { exercises: [], run: { distanceM: 8200, avgPowerW: 2500, strideLengthM: 0.1 } },
      context,
    );
    expect(merged.track).toEqual({ distanceM: 8200 });
  });
});
