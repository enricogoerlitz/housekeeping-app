// Spec 0223: two devices changed the same training (ADR-0024, Nachtrag 2026-12-23).
import { describe, expect, it } from 'vitest';

import { workoutMergedMessage } from '../workout-labels';
import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import { changeTimes, mergeWorkouts, overriddenLabels, sameTraining } from './merge-workout';
import {
  moveExercise,
  removeExercise,
  removeSet,
  setExerciseNote,
  setWorkoutNote,
} from './training';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(21);
const NADJA = uuid(22);
const at = (minute: number) => new Date(Date.UTC(2026, 11, 23, 10, minute)).toISOString();

const set = (n: number, change: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: uuid(n),
  reps: 10,
  weightKg: 30,
  doneAt: '2026-12-23T09:00:00.000Z',
  ...change,
});
const exercise = (n: number, name: string, sets: WorkoutSet[]): WorkoutExercise => ({
  id: uuid(n),
  name,
  logType: 'weight_reps',
  sets,
});
const base: Workout = WorkoutSchema.parse({
  id: uuid(100),
  householdId: uuid(1),
  memberId: NADJA,
  sportKey: 'strength',
  name: 'F0223 Kraft',
  date: '2026-12-23',
  status: 'done',
  durationS: null,
  note: null,
  exercises: [
    exercise(1, 'Bankdrücken', [set(11), set(12)]),
    exercise(2, 'Kniebeuge', [set(21)]),
    exercise(3, 'Rudern', [set(31)]),
  ],
  editedAt: at(0),
  updatedBy: NADJA,
  track: null,
  routes: [],
});

const edit = (workout: Workout, minute: number, change: Partial<Workout>): Workout => ({
  ...workout,
  ...change,
  editedAt: at(minute),
});
const withSet = (workout: Workout, setId: number, change: Partial<WorkoutSet>): Workout => ({
  ...workout,
  exercises: workout.exercises.map((item) => ({
    ...item,
    sets: item.sets.map((one) => (one.id === uuid(setId) ? { ...one, ...change } : one)),
  })),
});
const appended = (workout: Workout, exerciseId: number, added: WorkoutSet): Workout => ({
  ...workout,
  exercises: workout.exercises.map((item) =>
    item.id === uuid(exerciseId) ? { ...item, sets: [...item.sets, added] } : item,
  ),
});
const byEnrico = (workout: Workout) => ({ ...workout, updatedBy: ENRICO });
const merge = (
  mine: Workout,
  theirs: Workout,
  options: { known?: (Workout | null)[]; times?: Record<string, string> } = {},
) => {
  const merged = mergeWorkouts({ known: options.known ?? [base], mine, theirs, ...options });
  if (!merged) throw new Error('not merged');
  return merged;
};
const setOf = (workout: Workout, id: number) =>
  workout.exercises.flatMap((item) => item.sets).find((one) => one.id === uuid(id));
const names = (workout: Workout) => workout.exercises.map((item) => item.name);

describe('REQ-001: independent changes all stay', () => {
  it('AC-001: another set of the same training on each side', () => {
    const mine = edit(withSet(base, 11, { reps: 11, weightKg: 32.5 }), 5, {});
    const theirs = byEnrico(edit(withSet(base, 21, { reps: 12, weightKg: 45 }), 10, {}));
    const { workout, lost } = merge(mine, theirs);
    expect(setOf(workout, 11)).toMatchObject({ reps: 11, weightKg: 32.5 });
    expect(setOf(workout, 21)).toMatchObject({ reps: 12, weightKg: 45 });
    expect(lost).toEqual([]);
    // Later than both, so a device without this rule never takes it for an older one.
    expect(Date.parse(workout.editedAt)).toBeGreaterThan(Date.parse(theirs.editedAt));
  });

  it('AC-002: a set added on each side: both, the stored one first', () => {
    const mine = edit(appended(base, 1, set(13, { reps: 7 })), 5, {});
    const theirs = edit(appended(base, 1, set(14, { reps: 8 })), 10, {});
    const { workout } = merge(mine, theirs);
    expect(workout.exercises[0]?.sets.map((one) => one.id)).toEqual([11, 12, 14, 13].map(uuid));
  });

  it('AC-003: different fields of the training', () => {
    const mine = edit(base, 5, { note: 'Schulter zwickt' });
    const theirs = edit(base, 10, { name: 'Kraft A', durationS: 3600 });
    const { workout, lost } = merge(mine, theirs);
    expect(workout).toMatchObject({ note: 'Schulter zwickt', name: 'Kraft A', durationS: 3600 });
    expect(lost).toEqual([]);
  });

  it('AC-004: an exercise moved there, a set added here', () => {
    const mine = edit(appended(base, 1, set(13)), 5, {});
    const theirs = edit(moveExercise(base, uuid(3), -1), 10, {});
    const { workout } = merge(mine, theirs);
    expect(names(workout)).toEqual(['Bankdrücken', 'Rudern', 'Kniebeuge']);
    expect(workout.exercises[0]?.sets).toHaveLength(3);
    // And the other way round.
    const other = merge(edit(theirs, 5, {}), edit(mine, 10, {})).workout;
    expect(names(other)).toEqual(['Bankdrücken', 'Rudern', 'Kniebeuge']);
    expect(other.exercises[0]?.sets).toHaveLength(3);
  });

  it('AC-004: both moved exercises differently: the later order, said on the losing device', () => {
    const mine = edit(moveExercise(base, uuid(3), -1), 5, {});
    const theirs = edit(moveExercise(base, uuid(1), 1), 10, {});
    const { workout, lost } = merge(mine, theirs);
    expect(names(workout)).toEqual(names(theirs));
    expect(lost).toEqual(['Reihenfolge der Übungen']);
  });

  it('an exercise added on each side, and a Notiz at the exercise beside a changed set', () => {
    const mine = edit(
      setExerciseNote(
        { ...base, exercises: [...base.exercises, exercise(4, 'Dips', [])] },
        uuid(1),
        'eng',
      ),
      5,
      {},
    );
    const theirs = edit(
      withSet({ ...base, exercises: [...base.exercises, exercise(5, 'Plank', [])] }, 11, {
        reps: 6,
      }),
      10,
      {},
    );
    const { workout, lost } = merge(mine, theirs);
    expect(names(workout)).toEqual(['Bankdrücken', 'Kniebeuge', 'Rudern', 'Plank', 'Dips']);
    expect(workout.exercises[0]).toMatchObject({ note: 'eng' });
    expect(setOf(workout, 11)).toMatchObject({ reps: 6 });
    expect(lost).toEqual([]);
  });

  it('Routen and the values of the Strecke merge one by one', () => {
    const route = (n: number, attempts: number) => ({ id: uuid(n), attempts });
    const start = { ...base, routes: [route(61, 1), route(62, 1)], track: { distanceM: 5000 } };
    const mine = edit(start, 5, {
      routes: [route(61, 2), route(62, 1)],
      track: { distanceM: 5000, avgHr: 140 },
    });
    const theirs = edit(start, 10, {
      routes: [route(61, 1), route(62, 3), route(63, 1)],
      track: { distanceM: 5200 },
    });
    const { workout, lost } = merge(mine, theirs, { known: [start] });
    expect(workout.routes).toEqual([route(61, 2), route(62, 3), route(63, 1)]);
    expect(workout.track).toEqual({ distanceM: 5200, avgHr: 140 });
    expect(lost).toEqual([]);
  });

  it('a document without group or origin keeps the stored ones: no change, no notice', () => {
    const grouped = { ...base, groupId: uuid(200), copiedFromId: uuid(201) };
    const mine = edit(base, 9, { note: 'x' });
    const { workout, lost } = merge(mine, edit(grouped, 5, { groupId: uuid(100) }), {
      known: [grouped],
    });
    expect(workout).toMatchObject({ note: 'x', groupId: uuid(100), copiedFromId: uuid(201) });
    expect(lost).toEqual([]);
  });

  it('a merged training is later than both, so its time never names another state', () => {
    for (const [mine, theirs] of [
      [5, 10],
      [10, 5],
      [5, 5],
    ] as const) {
      const { workout } = merge(edit(base, mine, { note: 'x' }), edit(base, theirs, { name: 'y' }));
      expect(Date.parse(workout.editedAt)).toBeGreaterThan(Date.parse(at(Math.max(mine, theirs))));
    }
  });

  it('a Strecke or Routen this version cannot read stay unknown, so the server keeps them', () => {
    const { track: _track, routes: _routes, ...unread } = base;
    const { workout } = merge(edit(base, 5, { note: 'x' }), edit(unread as Workout, 10, {}));
    expect('track' in workout).toBe(false);
    expect('routes' in workout).toBe(false);
    const mine = edit(base, 5, { track: { distanceM: 5000 } });
    expect(merge(mine, edit(unread as Workout, 10, {})).lost).toEqual(['Strecke']);
  });
});

describe('REQ-002: the same set', () => {
  it('AC-006: the later one there wins, the rest of mine stays, and it is named', () => {
    const mine = edit(setWorkoutNote(withSet(base, 21, { reps: 8, weightKg: 50 }), 'Notiz'), 0, {});
    const theirs = byEnrico(edit(withSet(base, 21, { reps: 12, weightKg: 45 }), 5, {}));
    const { workout, lost } = merge(mine, theirs);
    expect(setOf(workout, 21)).toMatchObject({ reps: 12, weightKg: 45 });
    expect(workout.note).toBe('Notiz');
    expect(lost).toEqual(['Kniebeuge, Satz 1']);
    expect(workoutMergedMessage(workout, lost)).toBe(
      '„F0223 Kraft“: Kniebeuge, Satz 1 wurde inzwischen anders geändert – deine Änderung dort gilt nicht, alles andere ist gespeichert.',
    );
  });

  it('AC-007: mine is later: it wins and carries whose state it replaced', () => {
    const mine = edit(withSet(base, 21, { reps: 8, weightKg: 50 }), 5, {});
    const theirs = byEnrico(edit(withSet(base, 21, { reps: 12, weightKg: 45 }), 1, {}));
    const { workout, lost } = merge(mine, theirs);
    expect(setOf(workout, 21)).toMatchObject({ reps: 8, weightKg: 50 });
    expect(lost).toEqual([]);
    expect(overriddenLabels(ENRICO, theirs, workout)).toEqual(['Kniebeuge, Satz 1']);
    expect(overriddenLabels(NADJA, theirs, workout)).toEqual([]);
    // Said once: the mark is no news once the device has it.
    expect(overriddenLabels(ENRICO, workout, edit(workout, 9, { note: 'x' }))).toEqual([]);
    expect(WorkoutSchema.safeParse(workout).success).toBe(true);
  });

  it('AC-006: never a mix of two sets, and the same time keeps the stored one', () => {
    const mine = edit(withSet(base, 21, { reps: 8 }), 5, {});
    const theirs = edit(withSet(base, 21, { weightKg: 45 }), 5, {});
    expect(setOf(merge(mine, theirs).workout, 21)).toMatchObject({ reps: 10, weightKg: 45 });
  });

  it('AC-008: the same change on both sides, also ticked at different seconds, is no conflict', () => {
    const open = withSet(base, 21, { doneAt: undefined });
    const mine = edit(withSet(open, 21, { doneAt: at(4) }), 4, {});
    const theirs = byEnrico(edit(withSet(open, 21, { doneAt: at(3) }), 3, {}));
    const { workout, lost } = merge(mine, theirs, { known: [open] });
    expect(lost).toEqual([]);
    expect(overriddenLabels(ENRICO, theirs, workout)).toEqual([]);
    expect(sameTraining(workout, theirs)).toBe(true);
  });

  it('AC-009: changed beats deleted, whichever was later; the deleting device hears of it', () => {
    const changed = withSet(base, 12, { reps: 5 });
    const removed = removeSet(base, uuid(1), uuid(12));
    const deletedHere = merge(edit(removed, 9, {}), byEnrico(edit(changed, 1, {})));
    expect(setOf(deletedHere.workout, 12)).toMatchObject({ reps: 5 });
    expect(deletedHere.lost).toEqual(['Bankdrücken, Satz 2']);
    const theirs = byEnrico(edit(removed, 9, {}));
    const deletedThere = merge(edit(changed, 1, {}), theirs);
    expect(setOf(deletedThere.workout, 12)).toMatchObject({ reps: 5 });
    expect(deletedThere.lost).toEqual([]);
    expect(overriddenLabels(ENRICO, theirs, deletedThere.workout)).toEqual(['Bankdrücken, Satz 2']);
  });

  it('AC-009: an exercise removed while a set was added to it stays with all its sets', () => {
    const removed = removeExercise(base, uuid(1)).workout;
    const added = appended(base, 1, set(13));
    const here = merge(edit(removed, 9, {}), edit(added, 1, {}));
    expect(names(here.workout)).toEqual(names(base));
    expect(here.workout.exercises[0]?.sets).toHaveLength(3);
    expect(here.lost).toEqual(['Bankdrücken']);
    const there = merge(edit(added, 1, {}), edit(removed, 9, {}));
    expect(there.workout.exercises.find((item) => item.id === uuid(1))?.sets).toHaveLength(3);
  });

  it('a set or exercise only one side removed is gone', () => {
    const removed = removeSet(removeExercise(base, uuid(3)).workout, uuid(1), uuid(12));
    const changed = withSet(base, 21, { reps: 5 });
    for (const [mine, theirs] of [
      [removed, changed],
      [changed, removed],
    ] as const) {
      const { workout, lost } = merge(edit(mine, 1, {}), edit(theirs, 9, {}));
      expect(names(workout)).toEqual(['Bankdrücken', 'Kniebeuge']);
      expect(workout.exercises[0]?.sets).toHaveLength(1);
      expect(setOf(workout, 21)).toMatchObject({ reps: 5 });
      expect(lost).toEqual([]);
    }
  });

  it('AC-010: the time of each change counts, not the last one of the training', () => {
    const first = edit(withSet(base, 11, { reps: 5 }), 0, {});
    const mine = edit(withSet(first, 12, { reps: 6 }), 10, {});
    const times = changeTimes({ base, before: first, after: mine });
    const theirs = edit(withSet(base, 11, { reps: 9 }), 5, {});
    const { workout, lost } = merge(mine, theirs, { times });
    expect(setOf(workout, 11)).toMatchObject({ reps: 9 });
    expect(setOf(workout, 12)).toMatchObject({ reps: 6 });
    expect(lost).toEqual(['Bankdrücken, Satz 1']);
  });

  it('Entscheidung 14: a training of someone else is named with its person', () => {
    expect(workoutMergedMessage(base, ['Kniebeuge, Satz 1'], 'Nadja (Test)')).toMatch(
      /^„F0223 Kraft“ von Nadja: Kniebeuge, Satz 1 wurde/,
    );
  });

  it('several lost places are named, many are counted', () => {
    const two = workoutMergedMessage(base, ['Kniebeuge, Satz 1', 'Notiz']);
    expect(two).toBe(
      '„F0223 Kraft“: Kniebeuge, Satz 1 und Notiz wurden inzwischen anders geändert – deine Änderungen dort gelten nicht, alles andere ist gespeichert.',
    );
    expect(workoutMergedMessage(base, ['a', 'b', 'c', 'd'])).toContain('4 Stellen wurden');
  });
});

describe('REQ-003: states of this device that may already be on the server', () => {
  it('AC-013: a set of mine that arrived although the answer got lost stays deleted', () => {
    const sent = edit(appended(base, 1, set(13)), 1, {});
    const mine = edit(base, 2, {});
    const { workout, lost } = merge(mine, byEnrico(edit(sent, 3, { note: 'Enrico' })), {
      known: [base, sent],
    });
    expect(setOf(workout, 13)).toBeUndefined();
    expect(workout.note).toBe('Enrico');
    expect(lost).toEqual([]);
  });

  it('a training made here, its first answer lost: changes on top of it merge', () => {
    const sent = base;
    const mine = edit(withSet(base, 11, { reps: 3 }), 2, {});
    const theirs = edit(withSet(base, 21, { reps: 4 }), 3, {});
    const { workout, lost } = merge(mine, theirs, { known: [null, sent] });
    expect(setOf(workout, 11)).toMatchObject({ reps: 3 });
    expect(setOf(workout, 21)).toMatchObject({ reps: 4 });
    expect(lost).toEqual([]);
  });

  it('Entscheidung 10: doubled ids are not merged', () => {
    const doubled = { ...base, exercises: [...base.exercises, base.exercises[0]!] };
    expect(mergeWorkouts({ known: [base], mine: doubled, theirs: base })).toBeUndefined();
    expect(mergeWorkouts({ known: [base], mine: base, theirs: doubled })).toBeUndefined();
  });
});

// ---------- Random edits (AC-005) ----------

/** mulberry32: the same runs every time. */
function random(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * below);
  };
}

let nextId = 5000;
const pickOf = <T>(below: (n: number) => number, items: readonly T[]): T | undefined =>
  items[below(items.length)];

/** One change as a person makes it: a set, an exercise, the order or a field. */
function anyChange(workout: Workout, below: (n: number) => number): Workout {
  const one = pickOf(below, workout.exercises);
  const inside = one && pickOf(below, one.sets);
  switch (below(8)) {
    case 0:
    case 1:
      return one ? { ...appendedTo(workout, one.id, set(++nextId, { reps: below(50) })) } : workout;
    case 2:
    case 3:
      return inside ? withSetId(workout, inside.id, { reps: below(900) }) : workout;
    case 4:
      return one && inside ? removeSet(workout, one.id, inside.id) : workout;
    case 5:
      return {
        ...workout,
        exercises: [...workout.exercises, exercise(++nextId, `Übung ${nextId}`, [set(++nextId)])],
      };
    case 6:
      return one ? moveExercise(workout, one.id, below(2) === 0 ? 1 : -1) : workout;
    default:
      if (below(4) === 0 && one) return removeExercise(workout, one.id).workout;
      return below(2) === 0
        ? { ...workout, note: `Notiz ${below(900)}` }
        : { ...workout, name: `Name ${below(900)}` };
  }
}
const appendedTo = (workout: Workout, id: string, added: WorkoutSet): Workout => ({
  ...workout,
  exercises: workout.exercises.map((item) =>
    item.id === id ? { ...item, sets: [...item.sets, added] } : item,
  ),
});
const withSetId = (workout: Workout, id: string, change: Partial<WorkoutSet>): Workout => ({
  ...workout,
  exercises: workout.exercises.map((item) => ({
    ...item,
    sets: item.sets.map((one) => (one.id === id ? { ...one, ...change } : one)),
  })),
});

/** The sets as text, by id: what the people see, written here without the code under test. */
const seen = (workout: Workout): Map<string, string> =>
  new Map([
    ...workout.exercises.flatMap((item) =>
      item.sets.map((one): [string, string] => [one.id, `${one.reps}×${one.weightKg}`]),
    ),
    ['name', workout.name ?? ''],
    ['note', workout.note ?? ''],
  ]);

describe('AC-005: random edits', () => {
  it('two devices from one state: what only one side added or changed is there', () => {
    for (let run = 0; run < 300; run += 1) {
      const below = random(run);
      let mine = base;
      let theirs = base;
      for (let step = below(6); step >= 0; step -= 1) mine = anyChange(mine, below);
      for (let step = below(6); step >= 0; step -= 1) theirs = anyChange(theirs, below);
      mine = edit(mine, 1 + below(20), {});
      theirs = edit(theirs, 1 + below(20), {});
      const { workout, lost } = merge(mine, theirs);
      const [before, here, there, after] = [base, mine, theirs, workout].map(seen);
      for (const id of new Set([...here!.keys(), ...there!.keys(), ...before!.keys()])) {
        const [b, m, t, r] = [before, here, there, after].map((doc) => doc!.get(id));
        const context = `run ${run}, ${id}: ${b} | ${m} | ${t} -> ${r}`;
        if (m !== b && m !== undefined && t === b) expect(r, context).toBe(m);
        else if (t !== b && t !== undefined && m === b) expect(r, context).toBe(t);
        else if (m !== b && t !== b) {
          if (m === undefined || t === undefined) expect(r, context).toBe(m ?? t);
          else expect([m, t], context).toContain(r);
          if (r !== m) expect(lost.length, context).toBeGreaterThan(0);
        } else if (m === b && t === b) expect(r, context).toBe(b);
      }
      expect(new Set(workout.exercises.map((item) => item.id)).size).toBe(workout.exercises.length);
      expect(WorkoutSchema.safeParse(workout).success).toBe(true);
    }
  });

  it('merging a result again changes nothing (sent twice)', () => {
    for (let run = 0; run < 100; run += 1) {
      const below = random(run + 7000);
      const mine = edit(anyChange(anyChange(base, below), below), 3, {});
      const theirs = edit(anyChange(anyChange(base, below), below), 5, {});
      const once = merge(mine, theirs).workout;
      expect(sameTraining(merge(once, once, { known: [theirs] }).workout, once)).toBe(true);
      // The order alone may turn to mine: once an exercise is gone, theirs may look unmoved.
      const again = merge(mine, once, { known: [base, mine] }).workout;
      const sorted = (workout: Workout) => [...seen(workout)].sort().map(String);
      expect(sorted(again)).toEqual(sorted(once));
    }
  });

  it('three devices that send in any order all end with the same training, additions included', () => {
    for (let run = 0; run < 100; run += 1) {
      const below = random(run + 90_000);
      let server = base;
      const devices = [0, 1, 2].map(() => ({ base, mine: base, added: [] as string[] }));
      let minute = 0;
      const removed = new Set<string>();
      for (let step = 0; step < 14; step += 1) {
        const device = devices[below(3)]!;
        minute += 1;
        if (below(3) > 0) {
          const next = edit(anyChange(device.mine, below), minute, {});
          const [had, has] = [seen(device.mine), seen(next)];
          for (const id of has.keys()) if (!had.has(id)) device.added.push(id);
          for (const id of had.keys()) if (!has.has(id)) removed.add(id);
          device.mine = next;
          continue;
        }
        // Send (merge when the server moved on), then pull.
        if (!sameTraining(device.mine, device.base)) {
          server =
            server.editedAt === device.base.editedAt
              ? device.mine
              : merge(device.mine, server, { known: [device.base] }).workout;
        }
        device.base = server;
        device.mine = server;
      }
      for (const device of devices) {
        if (!sameTraining(device.mine, device.base)) {
          server = merge(device.mine, server, { known: [device.base] }).workout;
        }
      }
      const final = seen(server);
      for (const device of devices) {
        for (const id of device.added) if (!removed.has(id)) expect(final.has(id)).toBe(true);
      }
    }
  });
});
