// Spec 0140 (spec 0148): planning and taking up a planned training go through the offline queue as whole documents (ADR-0024); the catalogue keeps the step and rule of an exercise.
import { addDays } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import { createExercise, updateExercise } from './commands-sport-catalog';
import { changeTraining, planTraining, startPlannedTraining } from './commands-training';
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

/** A planned Oberkörper with Bankdrücken 2 × 8 × 75 as open sets. */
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
          { id: uuid(2001), reps: 8, weightKg: 75 },
          { id: uuid(2002), reps: 8, weightKg: 75 },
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
  it('AC-009: a plan of another day moves to today and stays planned with its open sets', async () => {
    await start();
    const plan = planBench(addDays(getState().today, 2));
    const moved = startPlannedTraining(plan.id);
    expect(moved).toMatchObject({ id: plan.id, status: 'planned', date: getState().today });
    expect(visible(plan.id)!.exercises[0]!.sets[0]).toMatchObject({ reps: 8, weightKg: 75 });
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({
      status: 'planned',
      date: getState().today,
    });
  });

  it('AC-009: a plan of today is returned as it is', async () => {
    await start();
    const plan = planBench(getState().today);
    expect(startPlannedTraining(plan.id)).toMatchObject({ id: plan.id, status: 'planned' });
    expect(startPlannedTraining(uuid(999))).toBeUndefined();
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
