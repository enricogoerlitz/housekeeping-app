// Spec 0143: „Für mich kopieren“, „Auch für Nadja“ and „Gemeinsam trainieren“ go through the offline
// queue as whole documents (ADR-0024), also into the training of another member of the household.
import {
  addDays,
  addExercise,
  addTargetSet,
  groupPartners,
  startPlannedWorkout,
  toggleSet,
} from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import {
  addTrainingPartner,
  copyTraining,
  startGroupTraining,
  trainTogether,
} from './commands-together';
import {
  changeTraining,
  finishTrainingAndPlan,
  planTraining,
  startTraining,
} from './commands-training';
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

/** Nadja's planned Oberkörper with Bankdrücken 2 × Soll 8 × 35, on `date`. */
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
          { id: uuid(2001), targetReps: 8, targetWeightKg: 35 },
          { id: uuid(2002), targetReps: 8, targetWeightKg: 35 },
        ],
      },
    ],
  }))!;
}

/** Nadja's plan of today, started (as her own phone would). */
function nadjaRunning() {
  const plan = nadjasPlan(getState().today);
  return changeTraining(plan.id, (workout) =>
    startPlannedWorkout(workout, { now: new Date().toISOString(), today: getState().today }),
  )!;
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
    expect(visible(copy.id)!.exercises[0]!.sets.map((set) => set.targetWeightKg)).toEqual([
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

  it('AC-011: „Jetzt starten“ runs the copy today; a running training of mine refuses it', async () => {
    await start();
    const hers = nadjasPlan(getState().today);
    const copy = copyTraining(hers.id, { date: getState().today, start: true });
    expect(visible(copy.id)).toMatchObject({ status: 'running', memberId: ENRICO });
    expect(() => copyTraining(hers.id, { date: getState().today, start: true })).toThrow(
      'Erst das laufende Training beenden',
    );
  });

  it('AC-012: my own training is not copied for me', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    expect(() => copyTraining(mine.id, { date: getState().today, start: false })).toThrow(
      'Das ist schon dein Training.',
    );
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

describe('Auch für Nadja (REQ-004, REQ-005)', () => {
  it('AC-014: planning with „Auch für Nadja“ gives two plans in one group', async () => {
    await start();
    const day = addDays(getState().today, 4);
    const mine = planTraining({
      sportKey: 'strength',
      name: 'Oberkörper',
      date: day,
      memberId: ENRICO,
      alsoFor: [NADJA],
    });
    const hers = getData().workouts.find((workout) => workout.memberId === NADJA)!;
    expect(hers).toMatchObject({
      status: 'planned',
      date: day,
      name: 'Oberkörper',
      groupId: mine.id,
      copiedFromId: mine.id,
    });
    expect(groupPartners(mine, getData().workouts).map((w) => w.id)).toEqual([hers.id]);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workouts')).toHaveLength(2);
  });

  it('AC-017: an exercise added to my plan comes into Nadja’s, also offline', async () => {
    await start();
    const mine = planTraining({
      sportKey: 'strength',
      name: null,
      date: addDays(getState().today, 1),
      memberId: ENRICO,
      alsoFor: [NADJA],
    });
    offline();
    changeTraining(mine.id, (workout) =>
      addExercise(workout, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(3001)),
    );
    changeTraining(mine.id, (workout) =>
      addTargetSet(workout, uuid(3001), uuid(3002), { reps: 8, weightKg: 75 }),
    );
    const hers = getData().workouts.find((workout) => workout.memberId === NADJA)!;
    expect(hers.exercises.map((exercise) => exercise.name)).toEqual(['Bankdrücken']);
    expect(hers.exercises[0]!.sets.map((set) => [set.targetReps, set.targetWeightKg])).toEqual([
      [8, undefined],
    ]);
    expect(mark(hers.id)).toBe('pending');
    await online();
    expect((fx.server.row(SPORT, 'workouts', hers.id)!.exercises as unknown[]).length).toBe(1);
  });
});

describe('Gemeinsam trainieren (REQ-006, REQ-007, REQ-009)', () => {
  it('AC-020: at Nadja’s running training without one of mine: my running copy in her group', async () => {
    await start();
    const hers = nadjaRunning();
    const mine = trainTogether(hers.id);
    expect(mine).toMatchObject({
      memberId: ENRICO,
      status: 'running',
      copiedFromId: hers.id,
      groupId: hers.id,
    });
    expect(visible(hers.id)!.groupId).toBeUndefined();
  });

  it('AC-021: at my running training Nadja gets a running copy in my group', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    const hers = addTrainingPartner(mine.id, NADJA);
    expect(hers).toMatchObject({
      memberId: NADJA,
      status: 'running',
      copiedFromId: mine.id,
      groupId: mine.id,
    });
    expect(groupPartners(visible(mine.id)!, getData().workouts).map((w) => w.id)).toEqual([
      hers.id,
    ]);
  });

  it('AC-022: both running: linked, nothing new', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    const hers = nadjaRunning();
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

  it('REQ-006: at Nadja’s plan while mine runs, mine joins her group, no copy', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    const hers = nadjasPlan(getState().today);
    const count = getData().workouts.length;
    expect(trainTogether(hers.id).id).toBe(mine.id);
    expect(getData().workouts).toHaveLength(count);
    expect(visible(mine.id)!.groupId).toBe(hers.id);
  });

  it('Entscheidung 8: in a group I start Nadja’s plan; outside a group I cannot', async () => {
    await start();
    const hers = nadjasPlan(getState().today);
    expect(() => startGroupTraining(hers.id)).toThrow('Nur eigene Trainings');
    copyTraining(hers.id, { date: getState().today, start: true, together: true });
    expect(startGroupTraining(hers.id)).toMatchObject({ id: hers.id, status: 'running' });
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
        addTargetSet(workout, uuid(4001), uuid(4002), { reps: 8, weightKg: 75 }),
        uuid(4001),
        uuid(4002),
        new Date().toISOString(),
      ),
    );
    const herExercise = visible(hers.id)!.exercises[0]!.id;
    changeTraining(hers.id, (workout) =>
      toggleSet(
        addTargetSet(workout, herExercise, uuid(4003), { reps: 10, weightKg: 35 }),
        herExercise,
        uuid(4003),
        new Date().toISOString(),
      ),
    );
    expect([mark(mine.id), mark(hers.id)]).toEqual(['pending', 'pending']);
    await online();
    const sets = (id: string) =>
      (fx.server.row(SPORT, 'workouts', id)!.exercises as { sets: { doneAt?: string }[] }[])[0]!
        .sets;
    expect(sets(mine.id)[0]!.doneAt).toBeTruthy();
    expect(sets(hers.id)[0]!.doneAt).toBeTruthy();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toMatchObject({ updated_by: ENRICO });
  });

  it('AC-030: „Fertig“ with Nadja ends both, each with its own duration', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    const hers = addTrainingPartner(mine.id, NADJA);
    finishTrainingAndPlan(mine.id, { durationS: 3600, note: null, partners: [hers.id] });
    expect(visible(mine.id)).toMatchObject({ status: 'done', durationS: 3600 });
    expect(visible(hers.id)).toMatchObject({ status: 'done', durationS: 60 });
  });

  it('AC-031: without partners hers keeps running', async () => {
    await start();
    const mine = startTraining({ sportKey: 'strength', name: null });
    const hers = addTrainingPartner(mine.id, NADJA);
    finishTrainingAndPlan(mine.id, { durationS: 3600, note: null });
    expect(visible(hers.id)!.status).toBe('running');
  });
});
