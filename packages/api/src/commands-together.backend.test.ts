// Spec 0143: „Für mich kopieren“, „Auch für Nadja“ and „Gemeinsam trainieren“ go through the offline
// queue as whole documents (ADR-0024), also into the training of another member of the household.
import { addDays, addExercise, addSet, groupPartners, toggleSet } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import {
  addEveryoneToTraining,
  addTrainingPartner,
  copyTraining,
  startGroupTraining,
  trainTogether,
} from './commands-together';
import { changeTraining, planTraining, startTraining } from './commands-training';
import { getData, getState } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);

async function start(): Promise<Engine> {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  return fx.startAs(ENRICO);
}

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const mark = (id: string) => getData().workoutSync[id];
const offline = () => fx.environment.setOnline(false);
async function online() {
  fx.environment.setOnline(true);
  await fx.settle();
}

/** Nadja's planned Oberkörper with Bankdrücken 2 × 8 × 35 as open sets, on `date`. */
function nadjasPlan(date: string) {
  const plan = planTraining({ sportKey: 'strength', name: 'Oberkörper', date, memberId: NADJA });
  return changeTraining(plan.id, (workout) => ({
    ...workout,
    exercises: [
      {
        id: uuid(1001),
        exerciseId: null,
        name: 'Bankdrücken',
        logType: 'weight_reps',
        sets: [
          { id: uuid(2001), reps: 8, weightKg: 35 },
          { id: uuid(2002), reps: 8, weightKg: 35 },
        ],
      },
    ],
  }))!;
}

describe('Für mich kopieren (REQ-003)', () => {
  it('AC-010, AC-013: a planned copy offline at once, Nadja’s training unchanged, then on the server', async () => {
    await start();
    const day = addDays(getState().today, 3);
    const hers = nadjasPlan(day);
    await fx.settle();
    offline();
    const copy = copyTraining(hers.id, { date: day, start: false });
    expect(visible(copy.id)).toMatchObject({
      memberId: ENRICO,
      status: 'planned',
      date: day,
      copiedFromId: hers.id,
    });
    // Enrico never did Bankdrücken: no weight.
    expect(visible(copy.id)!.exercises[0]!.sets.map((set) => set.weightKg)).toEqual([
      undefined,
      undefined,
    ]);
    expect(mark(copy.id)).toBe('pending');
    expect(visible(hers.id)).toMatchObject({ exercises: hers.exercises });
    expect(visible(hers.id)!.groupId ?? null).toBeNull();
    await online();
    expect(fx.server.row(SPORT, 'workouts', copy.id)).toMatchObject({
      member_id: ENRICO,
      copied_from_id: hers.id,
      group_id: null,
    });
  });

  it('AC-011: „Jetzt starten“ copies today as a planned training; another day is refused', async () => {
    await start();
    const hers = nadjasPlan(getState().today);
    const copy = copyTraining(hers.id, { date: getState().today, start: true });
    expect(visible(copy.id)).toMatchObject({ status: 'planned', memberId: ENRICO });
    const later = addDays(getState().today, 1);
    expect(() => copyTraining(hers.id, { date: later, start: true })).toThrow(
      'Starten geht nur heute.',
    );
  });

  it('AC-012: my own training is not copied for me', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    expect(() => copyTraining(mine.id, { date: getState().today, start: false })).toThrow(
      'Das ist schon dein Training.',
    );
  });

  it('0148 REQ-004: „Für Nadja kopieren“ copies my training for her, not into a group', async () => {
    await start();
    const day = addDays(getState().today, 2);
    const mine = planTraining({ sportKey: 'strength', name: 'Push', date: day, memberId: ENRICO });
    offline();
    const copy = copyTraining(mine.id, { date: day, start: false, memberId: NADJA });
    expect(visible(copy.id)).toMatchObject({
      memberId: NADJA,
      status: 'planned',
      date: day,
      copiedFromId: mine.id,
    });
    expect(copy.groupId ?? null).toBeNull();
    expect(mark(copy.id)).toBe('pending');
    // Her own training is not copied for her, nor for someone outside the household.
    expect(() => copyTraining(copy.id, { date: day, start: false, memberId: NADJA })).toThrow(
      'Das ist schon das Training dieser Person.',
    );
    expect(() => copyTraining(mine.id, { date: day, start: false, memberId: uuid(99) })).toThrow(
      'Diese Person gehört nicht zum Haushalt.',
    );
    // Starting is only for me.
    expect(() =>
      copyTraining(mine.id, { date: getState().today, start: true, memberId: NADJA }),
    ).toThrow('Starten geht nur für dich.');
  });

  it('REQ-003 with „Gemeinsam trainieren“: both in one group, hers is not written', async () => {
    await start();
    const day = addDays(getState().today, 2);
    const hers = nadjasPlan(day);
    await fx.settle();
    const before = visible(hers.id);
    const copy = copyTraining(hers.id, { date: day, start: false, together: true });
    // Entscheidung 16: the group of hers is her id; her document stays as it is.
    expect(copy.groupId).toBe(hers.id);
    expect(visible(hers.id)).toBe(before);
    expect(groupPartners(visible(hers.id)!, getData().workouts).map((w) => w.id)).toEqual([
      copy.id,
    ]);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', copy.id)).toMatchObject({ group_id: hers.id });
  });
});

describe('„Für: Gemeinsam“ (spec 0155, REQ-005)', () => {
  /** Nadja's done Bankdrücken 10 × 30 of yesterday: her last values. */
  function nadjasHistory() {
    const done = planTraining({
      sportKey: 'strength',
      name: 'Oberkörper',
      date: addDays(getState().today, -1),
      memberId: NADJA,
      exercises: [
        {
          id: uuid(1101),
          exerciseId: null,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [{ id: uuid(2101), reps: 10, weightKg: 30 }],
        },
      ],
    });
    const exercise = done.exercises[0]!;
    changeTraining(done.id, (workout) =>
      toggleSet(workout, exercise.id, exercise.sets[0]!.id, '2026-12-10T18:00:00.000Z'),
    );
  }

  it('AC-013: Nadja joins my new training with her own last values, no plan follows mine', async () => {
    await start();
    nadjasHistory();
    const mine = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: addDays(getState().today, 4),
      memberId: ENRICO,
      exercises: [
        {
          id: uuid(1201),
          exerciseId: null,
          name: 'Bankdrücken',
          logType: 'weight_reps',
          sets: [
            { id: uuid(2201), reps: 8, weightKg: 60 },
            { id: uuid(2202), reps: 8, weightKg: 60 },
          ],
        },
      ],
    });
    offline();
    const [hers] = addEveryoneToTraining(mine.id);
    expect(hers).toMatchObject({
      memberId: NADJA,
      status: 'planned',
      date: mine.date,
      name: 'Push',
      groupId: mine.id,
    });
    expect(hers!.copiedFromId ?? null).toBeNull();
    expect(hers!.exercises[0]!.sets.map((set) => [set.reps, set.weightKg, set.doneAt])).toEqual([
      [10, 30, undefined],
    ]);
    expect(mark(hers!.id)).toBe('pending');
    // My later change does not reach hers.
    changeTraining(mine.id, (workout) =>
      addExercise(workout, { name: 'Dips', logType: 'reps' }, uuid(3001)),
    );
    expect(visible(hers!.id)!.exercises.map((exercise) => exercise.name)).toEqual(['Bankdrücken']);
    await online();
    expect(fx.server.rows(SPORT, 'workouts')).toHaveLength(3);
  });

  it('AC-015: at Nadja’s plan only the others join, never Nadja herself', async () => {
    await start();
    const hers = nadjasPlan(getState().today);
    const joined = addEveryoneToTraining(hers.id);
    expect(joined.map((workout) => workout.memberId)).toEqual([ENRICO]);
    expect(getData().workouts.filter((workout) => workout.memberId === NADJA)).toHaveLength(1);
  });

  it('an unknown training is refused before anything is queued', async () => {
    await start();
    const count = getData().workouts.length;
    expect(() => addEveryoneToTraining(uuid(98))).toThrow('Dieses Training gibt es nicht mehr.');
    expect(getData().workouts).toHaveLength(count);
  });
});

describe('Gemeinsam trainieren (REQ-006, REQ-007, REQ-009)', () => {
  it('AC-020, 0151 AC-002: at Nadja’s training without one of mine: mine in her group, empty sets I never did', async () => {
    await start();
    const hers = nadjasPlan(getState().today);
    const mine = trainTogether(hers.id);
    expect(mine).toMatchObject({
      memberId: ENRICO,
      status: 'planned',
      date: hers.date,
      groupId: hers.id,
    });
    // 0151 Entscheidung 2: no origin, so it does not follow hers.
    expect(mine.copiedFromId ?? null).toBeNull();
    expect(mine.exercises[0]!.sets).toEqual([
      { id: expect.any(String) },
      { id: expect.any(String) },
    ]);
    expect(visible(hers.id)!.groupId).toBeUndefined();
  });

  it('AC-021, 0151 AC-001: at my training Nadja gets hers in my group with her values', async () => {
    await start();
    // Nadja's Bankdrücken three days ago: 10 × 30, ticked.
    const herEarlier = planTraining({
      sportKey: 'strength',
      name: null,
      date: getState().today,
      memberId: NADJA,
    });
    changeTraining(herEarlier.id, (workout) =>
      toggleSet(
        addSet(
          addExercise(
            { ...workout, date: addDays(getState().today, -3) },
            { name: 'Bankdrücken', logType: 'weight_reps' },
            uuid(5001),
          ),
          uuid(5001),
          uuid(5002),
          { reps: 10, weightKg: 30 },
        ),
        uuid(5001),
        uuid(5002),
        new Date().toISOString(),
      ),
    );
    const mine = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    changeTraining(mine.id, (workout) =>
      addSet(
        addExercise(workout, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(5003)),
        uuid(5003),
        uuid(5004),
        { reps: 8, weightKg: 75 },
      ),
    );
    const hers = addTrainingPartner(mine.id, NADJA);
    expect(hers.id).not.toBe(herEarlier.id);
    expect(hers).toMatchObject({
      memberId: NADJA,
      status: 'planned',
      groupId: mine.id,
    });
    expect(hers.exercises[0]!.sets.map((set) => [set.reps, set.weightKg, set.doneAt])).toEqual([
      [10, 30, undefined],
    ]);
    expect(hers.copiedFromId ?? null).toBeNull();
    expect(groupPartners(visible(mine.id)!, getData().workouts).map((w) => w.id)).toEqual([
      hers.id,
    ]);
  });

  it('AC-022: both have a training that day: linked, nothing new', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    const hers = nadjasPlan(getState().today);
    await fx.settle();
    const herState = visible(hers.id);
    const count = getData().workouts.length;
    expect(trainTogether(hers.id).id).toBe(mine.id);
    expect(getData().workouts).toHaveLength(count);
    // Entscheidung 16: only mine changes; hers (maybe newer on her phone) is not written.
    expect(visible(mine.id)!.groupId).toBe(hers.id);
    expect(visible(hers.id)).toBe(herState);
    expect(mark(hers.id)).toBeUndefined();
    // From my side the same.
    expect(addTrainingPartner(mine.id, NADJA).id).toBe(hers.id);
  });

  it('Entscheidung 8: in a group I take up Nadja’s plan today; outside a group I cannot', async () => {
    await start();
    const day = addDays(getState().today, 1);
    const hers = nadjasPlan(day);
    expect(() => startGroupTraining(hers.id)).toThrow('Nur eigene Trainings');
    copyTraining(hers.id, { date: day, start: false, together: true });
    expect(startGroupTraining(hers.id)).toMatchObject({
      id: hers.id,
      status: 'planned',
      date: getState().today,
    });
  });

  it('AC-026: offline a set for Nadja and one for me, both documents reach the server', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    changeTraining(mine.id, (workout) =>
      addExercise(workout, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(4001)),
    );
    const hers = addTrainingPartner(mine.id, NADJA);
    await fx.settle();
    offline();
    changeTraining(mine.id, (workout) =>
      toggleSet(
        addSet(workout, uuid(4001), uuid(4002), { reps: 8, weightKg: 75 }),
        uuid(4001),
        uuid(4002),
        new Date().toISOString(),
      ),
    );
    const herExercise = visible(hers.id)!.exercises[0]!.id;
    changeTraining(hers.id, (workout) =>
      toggleSet(
        addSet(workout, herExercise, uuid(4003), { reps: 10, weightKg: 35 }),
        herExercise,
        uuid(4003),
        new Date().toISOString(),
      ),
    );
    expect([mark(mine.id), mark(hers.id)]).toEqual(['pending', 'pending']);
    expect([visible(mine.id)!.status, visible(hers.id)!.status]).toEqual(['done', 'done']);
    await online();
    const sets = (id: string) =>
      (fx.server.row(SPORT, 'workouts', id)!.exercises as { sets: { doneAt?: string }[] }[])[0]!
        .sets;
    expect(sets(mine.id)[0]!.doneAt).toBeTruthy();
    expect(sets(hers.id)[0]!.doneAt).toBeTruthy();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toMatchObject({ updated_by: ENRICO });
  });
});

describe('dazunehmen (spec 0151, REQ-001)', () => {
  it('AC-003: her Kraft training of the day is linked; her run of the day is not', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    const run = planTraining({
      sportKey: 'running',
      name: null,
      date: getState().today,
      memberId: NADJA,
    });
    const hers = addTrainingPartner(mine.id, NADJA);
    expect(hers.id).not.toBe(run.id);
    expect(hers).toMatchObject({ sportKey: 'strength', groupId: mine.id });
    expect(visible(run.id)!.groupId).toBeUndefined();
  });

  it('her training of the day already with another of mine is not linked a second time: she gets a new one', async () => {
    await start();
    const earlier = startTraining({ sportKey: 'strength', name: 'Morgen' });
    const herEarlier = addTrainingPartner(earlier.id, NADJA);
    await fx.settle();
    const later = startTraining({ sportKey: 'strength', name: 'Abend' });
    const hers = addTrainingPartner(later.id, NADJA);
    expect(hers.id).not.toBe(herEarlier.id);
    expect(hers.groupId).toBe(later.id);
    expect(visible(later.id)!.groupId).toBeUndefined();
  });

  it('AC-005: a person outside the household or a former member’s training: refused, nothing queued', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    const count = getData().workouts.length;
    expect(() => addTrainingPartner(mine.id, uuid(99))).toThrow(
      'Diese Person gehört nicht zum Haushalt.',
    );
    expect(() => addTrainingPartner(mine.id, ENRICO)).toThrow(
      'Diese Person gehört nicht zum Haushalt.',
    );
    expect(getData().workouts).toHaveLength(count);
    expect(mark(mine.id)).toBeUndefined();
  });
});
