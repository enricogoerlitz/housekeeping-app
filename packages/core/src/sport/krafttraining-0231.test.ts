import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import { WorkoutSchema, type Workout, type WorkoutExercise, type WorkoutSet } from '../workouts';
import {
  applyCaptureReading,
  captureAiPart,
  captureQuestion,
  mergeAiReading,
  readCaptureLocally,
} from './capture';
import { lastTimeNotes } from './last-notes';
import { setSheetRepeat, repeatForNextSet } from './set-cells';
import { replacedTemplate, templateNamed, type WorkoutTemplate } from './templates';
import { lastTimeOf, unsureFields } from './training';

// Spec 0231: Krafttraining schneller eintragen.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const catalog: Exercise[] = ['Latzug breit', 'Latzug eng', 'Bankdrücken'].map((name, index) => ({
  id: uuid(500 + index),
  name,
  aliases: [],
  bodyParts: ['back'],
  logType: 'weight_reps',
}));
const exercise = (
  index: number,
  sets: WorkoutSet[] = [],
  extra: Partial<WorkoutExercise> = {},
): WorkoutExercise => ({
  id: uuid(20 + index),
  exerciseId: uuid(500 + index),
  name: catalog[index]!.name,
  logType: 'weight_reps',
  sets,
  ...extra,
});
const training = (exercises: WorkoutExercise[], extra: Partial<Workout> = {}): Workout =>
  WorkoutSchema.parse({
    id: uuid(10),
    householdId: uuid(11),
    memberId: uuid(12),
    sportKey: 'strength',
    name: 'Zugtag',
    date: '2026-12-23',
    status: 'planned',
    durationS: null,
    note: null,
    capture: null,
    exercises,
    editedAt: '2026-12-23T17:00:00.000Z',
    ...extra,
  });
const done = (n: number, reps: number, weightKg: number, minute = n): WorkoutSet => ({
  id: uuid(n),
  reps,
  weightKg,
  doneAt: `2026-12-23T18:${String(minute).padStart(2, '0')}:00.000Z`,
});
const open = (n: number, reps?: number, weightKg?: number): WorkoutSet => ({
  id: uuid(n),
  ...(reps === undefined ? {} : { reps }),
  ...(weightKg === undefined ? {} : { weightKg }),
});

describe('Spec 0231, REQ-001: the Mitschrift and the AI', () => {
  const own = [exercise(0), exercise(1)];
  const options = { form: 'exercises' as const, sportKey: 'strength' };

  it('AC-004: the question names the exercises', () => {
    const { ambiguous } = readCaptureLocally(['latz 3x10 57,5'], catalog, own, options);
    expect(captureQuestion(ambiguous)).toBe(
      '„latz“ kann „Latzug breit“ oder „Latzug eng“ sein – schreib dazu, welche Übung du meinst',
    );
    expect(captureQuestion([])).toBeUndefined();
  });

  it('AC-007: with a remark the AI gets the line with the name of the exercise found', () => {
    const lines = ['latz 3x10 57,5', 'letzter Satz war schwer', 'Landmine Press 3x8 30'];
    const local = readCaptureLocally(lines, catalog, [exercise(0)], options);
    expect(captureAiPart(lines, local, 'exercises').lines).toEqual([
      'Latzug breit 3x10 57,5',
      'letzter Satz war schwer',
      'Landmine Press 3x8 30',
    ]);
  });

  it('AC-008: an AI name that fits two exercises of the training is entered as unsure', () => {
    const reply = { exercises: [{ name: 'Latzug', sets: [{ reps: 10, weightKg: 57.5 }] }] };
    const context = {
      lines: [],
      photos: 1,
      catalog,
      form: 'exercises' as const,
    };
    const empty = { lines: [], photos: 0, exercises: [] };
    const both = mergeAiReading(empty, reply, { ...context, training: own });
    const entered = applyCaptureReading(training(own), both, {
      newId: () => uuid(900),
      now: '2026-12-23T18:00:00.000Z',
      today: '2026-12-23',
      rest: null,
    });
    expect(entered.workout.exercises[0]!.sets.map(unsureFields)).toEqual([['reps', 'weightKg']]);
    const one = mergeAiReading(empty, reply, { ...context, training: [exercise(1)] });
    expect(one.exercises[0]).toMatchObject({ choice: { name: 'Latzug eng' } });
    expect(one.exercises[0]!.sets[0]!.unsure).toBeUndefined();
  });
});

describe('Spec 0231, REQ-002: „Als Vorlage speichern“ with a name that exists', () => {
  const template = (n: number, name: string, sportKey = 'strength'): WorkoutTemplate => ({
    id: uuid(n),
    name,
    sportKey,
    exercises: [exercise(2, [open(1, 8, 60)])],
    createdBy: uuid(13),
  });

  it('AC-009: finds the Vorlage of the same Sportart, whatever the case or the spaces', () => {
    const list = [template(1, 'Oberkörper A', 'yoga'), template(2, 'Oberkörper A')];
    expect(templateNamed(list, ' oberkörper  a ', 'strength')?.id).toBe(uuid(2));
    expect(templateNamed(list, 'Oberkörper', 'strength')).toBeUndefined();
    expect(templateNamed(list, ' ', 'strength')).toBeUndefined();
  });

  it('AC-010: replaced, it keeps id and creator and takes the exercises of today', () => {
    const next = replacedTemplate(
      template(2, 'oberkörper a'),
      training([exercise(2, [done(1, 8, 62.5)])]),
      {
        name: ' Oberkörper A ',
        newId: () => uuid(901),
      },
    );
    expect(next).toMatchObject({ id: uuid(2), name: 'Oberkörper A', createdBy: uuid(13) });
    expect(next.exercises[0]!.sets).toEqual([{ id: uuid(901), reps: 8, weightKg: 62.5 }]);
  });
});

describe('Spec 0231, REQ-003: „Wie Satz 1“', () => {
  const G = 'weight_reps';

  it('AC-013: an open set offers the last set done when it differs from its plan', () => {
    const sets = [done(1, 8, 62.5), open(2, 8, 60), open(3, 8, 60)];
    expect(setSheetRepeat({ sets }, sets[1], G)).toEqual({
      label: 'Wie Satz 1',
      values: { reps: 8, weightKg: 62.5 },
      text: '8 × 62,5 kg',
    });
  });

  it('AC-013: the last one done, not the last in the row', () => {
    const sets = [done(1, 8, 62.5, 5), done(2, 8, 60, 2), open(3, 8, 60)];
    expect(setSheetRepeat({ sets }, sets[2], G)?.label).toBe('Wie Satz 1');
    const together = [done(1, 8, 60, 2), done(2, 8, 65, 2), open(3, 8, 60)];
    expect(setSheetRepeat({ sets: together }, together[2], G)?.label).toBe('Wie Satz 2');
  });

  it('AC-014: nothing when it says the same as the tap, nothing is done, or it is unsure', () => {
    const same = [done(1, 8, 60), open(2, 8, 60)];
    expect(setSheetRepeat({ sets: same }, same[1], G)).toBeUndefined();
    const none = [open(1, 8, 60), open(2, 8, 60)];
    expect(setSheetRepeat({ sets: none }, none[1], G)).toBeUndefined();
    const unsure = [{ ...done(1, 8, 625), unsure: 'weightKg' }, open(2, 8, 60)];
    expect(setSheetRepeat({ sets: unsure }, unsure[1], G)).toBeUndefined();
    const last = [done(1, 8, 60), open(2)];
    expect(setSheetRepeat({ sets: last }, last[1], G, done(9, 8, 60))).toBeUndefined();
    expect(setSheetRepeat({ sets: last }, last[1], G)?.text).toBe('8 × 60 kg');
    expect(setSheetRepeat({ sets: same }, same[0], G)).toBeUndefined();
  });

  it('AC-015: a new set offers it too', () => {
    const sets = [done(1, 8, 60), done(2, 6, 65)];
    expect(setSheetRepeat({ sets }, undefined, G)?.label).toBe('Wie Satz 2');
  });

  it('AC-014: no button while the sets went as planned, also when the plan gets heavier', () => {
    const planned = { ...done(1, 8, 60), planReps: 8, planWeightKg: 60 };
    const sets = [planned, open(2, 8, 65)];
    expect(repeatForNextSet({ sets, logType: G }, undefined)).toBeUndefined();
    expect(setSheetRepeat({ sets }, sets[1], G)?.label).toBe('Wie Satz 1');
    const heavier = [{ ...planned, weightKg: 62.5 }, open(2, 8, 65)];
    expect(repeatForNextSet({ sets: heavier, logType: G }, undefined)).toBeDefined();
    // Without a plan „Zuletzt“ is what a tap enters.
    const before = training([exercise(2, [done(8, 8, 60), done(9, 8, 65)])], { id: uuid(70) });
    const last = {
      workout: before,
      exercise: before.exercises[0]!,
      sets: before.exercises[0]!.sets,
    };
    const like = [done(1, 8, 60), open(2)];
    expect(repeatForNextSet({ sets: like, logType: G }, last)).toBeUndefined();
    const more = [done(1, 8, 62.5), open(2)];
    expect(repeatForNextSet({ sets: more, logType: G }, last)?.values.weightKg).toBe(62.5);
    // Nothing to tap: the set before is all there is.
    expect(repeatForNextSet({ sets: [planned, open(2)], logType: G }, undefined)).toBeDefined();
  });

  it('AC-016: below the cells for the first open set, not for a set with a countdown', () => {
    const sets = [done(1, 8, 62.5), open(2, 8, 60), open(3, 8, 60)];
    expect(repeatForNextSet({ sets, logType: G }, undefined)).toMatchObject({
      set: { id: uuid(2) },
      values: { reps: 8, weightKg: 62.5 },
      label: 'Satz 2 wie Satz 1: 8 × 62,5 kg',
    });
    expect(repeatForNextSet({ sets: sets.slice(0, 1), logType: G }, undefined)).toBeUndefined();
    const plank: WorkoutSet[] = [
      { id: uuid(1), durationS: 70, doneAt: '2026-12-23T18:01:00.000Z' },
      { id: uuid(2), durationS: 60 },
    ];
    expect(repeatForNextSet({ sets: plank, logType: 'time' }, undefined)).toBeUndefined();
  });
});

describe('Spec 0231, REQ-004: the notes of last time', () => {
  const before = (extra: Partial<WorkoutExercise>, sets: WorkoutSet[]) =>
    training([exercise(2, sets, extra)], {
      id: uuid(70),
      date: '2026-12-04',
      editedAt: '2026-12-04T18:00:00.000Z',
    });
  const notesOf = (workout: Workout) => {
    const today = training([exercise(2)]);
    return lastTimeNotes(lastTimeOf([workout], today, today.exercises[0]!));
  };

  it('AC-017: the note of the exercise, then those of the sets', () => {
    expect(
      notesOf(
        before({ note: 'Nächstes Mal 60 kg,\nGriff enger' }, [
          { ...done(1, 8, 55), note: 'Sitz 4' },
          { ...done(2, 8, 55), note: ' Sitz 4 ' },
          { ...open(3, 8, 55), note: 'Schulter zwickt' },
        ]),
      ),
    ).toEqual([
      'Nächstes Mal 60 kg, Griff enger',
      'Satz 1 und 2: Sitz 4',
      'Satz 3: Schulter zwickt',
    ]);
  });

  it('AC-018: the same note at every set stands once; none is nothing', () => {
    const sets = [1, 2, 3].map((n) => ({ ...done(n, 8, 55), note: 'Sitz 4' }));
    expect(notesOf(before({}, sets))).toEqual(['Satz 1 bis 3: Sitz 4']);
    expect(notesOf(before({}, [done(1, 8, 55)]))).toEqual([]);
    expect(lastTimeNotes(undefined)).toEqual([]);
  });

  it('AC-019: only the notes of the person of the training', () => {
    const nadjas = { ...before({ note: 'Griff weit' }, [done(1, 8, 30)]), memberId: uuid(13) };
    expect(notesOf(nadjas)).toEqual([]);
  });
});
