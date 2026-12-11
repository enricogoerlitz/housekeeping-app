// Spec 0140: planning, starting a planned training and „Einplanen fürs nächste Mal“ go through the
// offline queue as whole documents (ADR-0024); the catalogue keeps the step and rule of an exercise.
import { addDays, toggleSet } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import { createExercise, updateExercise } from './commands-sport-catalog';
import {
  changeTraining,
  finishTrainingAndPlan,
  planTraining,
  startPlannedTraining,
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

/** A planned Oberkörper with Bankdrücken 2 × Soll 8 × 75. */
function planBench(date: string) {
  const plan = planTraining({ sportKey: 'strength', name: 'Oberkörper', date, memberId: ENRICO });
  return changeTraining(plan.id, (workout) => ({
    ...workout,
    exercises: [
      {
        id: uuid(1001),
        exerciseId: null,
        name: 'Bankdrücken',
        logType: 'weight_reps',
        sets: [
          { id: uuid(2001), targetReps: 8, targetWeightKg: 75 },
          { id: uuid(2002), targetReps: 8, targetWeightKg: 75 },
        ],
      },
    ],
  }))!;
}

describe('planning a training (REQ-002)', () => {
  it('AC-005, AC-008: a plan for tomorrow, offline at once, then on the server', async () => {
    await start();
    offline();
    const tomorrow = addDays(getState().today, 1);
    const plan = planTraining({
      sportKey: 'strength',
      name: 'Oberkörper',
      date: tomorrow,
      memberId: ENRICO,
    });
    expect(visible(plan.id)).toMatchObject({ status: 'planned', date: tomorrow, durationS: null });
    expect(mark(plan.id)).toBe('pending');
    await online();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({
      status: 'planned',
      date: tomorrow,
      started_at: null,
      duration_s: null,
    });
  });

  it('AC-002: more than a year ahead is refused before anything is queued', async () => {
    await start();
    expect(() =>
      planTraining({
        sportKey: 'strength',
        name: null,
        date: addDays(getState().today, 366),
        memberId: ENRICO,
      }),
    ).toThrow('Höchstens ein Jahr im Voraus');
    expect(getData().workouts).toHaveLength(0);
  });

  it('AC-002: the server takes a plan a year ahead, also for Nadja', async () => {
    await start();
    const far = planTraining({
      sportKey: 'strength',
      name: null,
      date: addDays(getState().today, 365),
      memberId: NADJA,
    });
    await fx.settle();
    expect(mark(far.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', far.id)).toMatchObject({ member_id: NADJA });
  });
});

describe('starting a planned training (REQ-003)', () => {
  it('AC-009: it runs from now with the Soll as open sets', async () => {
    await start();
    const plan = planBench(getState().today);
    const running = startPlannedTraining(plan.id);
    expect(running).toMatchObject({ id: plan.id, status: 'running', date: getState().today });
    expect(visible(plan.id)!.exercises[0]!.sets[0]).toMatchObject({
      targetReps: 8,
      reps: 8,
      weightKg: 75,
    });
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ status: 'running' });
  });

  it('AC-011: with a running training of mine it leads there and the plan stays planned', async () => {
    await start();
    const plan = planBench(getState().today);
    const other = startTraining({ sportKey: 'running', name: null });
    expect(startPlannedTraining(plan.id)?.id).toBe(other.id);
    expect(visible(plan.id)!.status).toBe('planned');
  });

  it('AC-012: Nadja’s planned training cannot be started by Enrico', async () => {
    await start();
    const hers = planTraining({
      sportKey: 'strength',
      name: null,
      date: getState().today,
      memberId: NADJA,
    });
    expect(() => startPlannedTraining(hers.id)).toThrow('Nur eigene Trainings');
    expect(visible(hers.id)!.status).toBe('planned');
  });
});

describe('Fertig with Einplanen (REQ-009)', () => {
  it('AC-028, AC-030: offline both documents are there at once and reach the server', async () => {
    await start();
    const plan = planBench(getState().today);
    startPlannedTraining(plan.id);
    for (const setId of [uuid(2001), uuid(2002)]) {
      changeTraining(plan.id, (workout) =>
        toggleSet(workout, uuid(1001), setId, new Date().toISOString()),
      );
    }
    offline();
    const next = addDays(getState().today, 3);
    const result = finishTrainingAndPlan(plan.id, {
      durationS: 3600,
      note: null,
      next: {
        date: next,
        link: { planEntryId: null, seriesId: null, occurrenceDate: null },
        suggestions: [
          {
            exerciseId: null,
            name: 'Bankdrücken',
            logType: 'weight_reps',
            reason: 'increase',
            step: 2.5,
            sets: [
              { reps: 8, weightKg: 77.5 },
              { reps: 8, weightKg: 77.5 },
            ],
          },
        ],
      },
    });
    expect(visible(plan.id)).toMatchObject({ status: 'done', durationS: 3600 });
    const planned = visible(result.planned!.id)!;
    expect(planned).toMatchObject({ status: 'planned', date: next, name: 'Oberkörper' });
    expect(planned.exercises[0]!.sets[0]).toMatchObject({ targetReps: 8, targetWeightKg: 77.5 });
    expect(mark(plan.id)).toBe('pending');
    expect(mark(planned.id)).toBe('pending');
    await online();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ status: 'done' });
    expect(fx.server.row(SPORT, 'workouts', planned.id)).toMatchObject({ status: 'planned' });
  });

  it('AC-029: without Einplanen only the training is finished', async () => {
    await start();
    const running = startTraining({ sportKey: 'strength', name: null });
    const result = finishTrainingAndPlan(running.id, { durationS: 600, note: null });
    expect(result.planned).toBeUndefined();
    expect(getData().workouts).toHaveLength(1);
  });

  it('spec 0139 with 0140: „Fertig“ of a run keeps its Strecke', async () => {
    await start();
    const running = startTraining({ sportKey: 'running', name: null });
    finishTrainingAndPlan(running.id, { durationS: 1710, note: null, track: { distanceM: 5200 } });
    expect(visible(running.id)).toMatchObject({ status: 'done', track: { distanceM: 5200 } });
  });
});

describe('step and rule of an exercise (REQ-007)', () => {
  it('AC-023, AC-024: the catalogue keeps them and sends them to the server', async () => {
    await start();
    const id = createExercise({
      name: 'Sport0140 Bank',
      logType: 'weight_reps',
      bodyParts: ['chest'],
      aliases: [],
      progressionStep: 1.25,
      progressionRule: 'hold',
    });
    await fx.settle();
    expect(fx.server.row(SPORT, 'exercises', id)).toMatchObject({
      progression_step: 1.25,
      progression_rule: 'hold',
    });
    updateExercise(id, { progressionStep: undefined, progressionRule: 'increase' });
    await fx.settle();
    expect(fx.server.row(SPORT, 'exercises', id)).toMatchObject({
      progression_step: null,
      progression_rule: 'increase',
    });
    expect(getData().exercises.find((exercise) => exercise.id === id)?.progressionRule).not.toBe(
      'hold',
    );
  });

  it('AC-025: a step out of range is refused before anything is sent', async () => {
    await start();
    expect(() =>
      createExercise({
        name: 'Sport0140 Kurz',
        logType: 'weight_reps',
        bodyParts: [],
        aliases: [],
        progressionStep: 0,
      }),
    ).toThrow('Zwischen 0,25 und 1000');
  });
});
