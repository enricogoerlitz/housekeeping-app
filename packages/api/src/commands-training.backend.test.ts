// Spec 0132, task 4: the Trainingsmodus saves the whole training through the offline queue on every
// tap (ADR-0024); the fake server answers save_workout with the rule table of the migration and sets
// updated_by to the caller.
import {
  addExercise,
  addSet,
  setCapture,
  setDuration,
  setWorkoutNote,
  toggleSet,
  type Workout,
  type WorkoutExercise,
} from '@housekeeping/core';
import { afterEach, describe, expect, it } from 'vitest';

import { createEngine, unsentStoreChangeCount, type Engine } from './backend';
import { fakeEnvironment, withBackend } from './backend-test-helpers';
import { changeTraining, startTraining } from './commands-training';
import { saveWorkout } from './commands-workouts';
import { createMemoryStorage } from './storage';
import { getData, getState } from './store';
import { TransportError } from './transport';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const BENCH = uuid(500);

const passive: Engine[] = [];
afterEach(() => {
  for (const engine of passive.splice(0)) engine.stop();
});

async function start(): Promise<Engine> {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  return fx.startAs(ENRICO);
}

async function nadjasDevice(): Promise<Engine> {
  const engine = createEngine({
    transport: fx.server.transport(NADJA),
    storage: createMemoryStorage(),
    userId: NADJA,
    environment: fakeEnvironment(),
  });
  passive.push(engine);
  await engine.start();
  await fx.settle(engine);
  return engine;
}

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const mark = (id: string) => getData().workoutSync[id];
const saves = () => fx.calls.filter((call) => call.fn === 'saveWorkout');
const offline = () => fx.environment.setOnline(false);
async function online() {
  fx.environment.setOnline(true);
  await fx.settle();
}

describe('starting a training (REQ-001)', () => {
  it('AC-001: a started training is a planned one of today and reaches the server', async () => {
    await start();
    const started = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    expect(started).toMatchObject({
      householdId: SPORT,
      memberId: ENRICO,
      status: 'planned',
      durationS: null,
      name: 'Oberkörper',
      date: getState().today,
    });
    expect(visible(started.id)).toEqual(started);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({
      status: 'planned',
      duration_s: null,
      updated_by: ENRICO,
    });
  });

  it('0148 AC-001: ticking a set through changeTraining makes it done, taking it back planned', async () => {
    await start();
    const { id } = startTraining({ sportKey: 'strength', name: null });
    const exerciseId = uuid(1001);
    changeTraining(id, (w) =>
      addExercise(w, { name: 'Latzug', logType: 'weight_reps' }, exerciseId),
    );
    changeTraining(id, (w) => addSet(w, exerciseId, uuid(2000), { reps: 8, weightKg: 50 }));
    expect(visible(id)?.status).toBe('planned');
    const ticked = changeTraining(id, (w) =>
      toggleSet(w, exerciseId, uuid(2000), new Date().toISOString()),
    );
    expect(ticked?.status).toBe('done');
    const back = changeTraining(id, (w) =>
      toggleSet(w, exerciseId, uuid(2000), new Date().toISOString()),
    );
    expect(back?.status).toBe('planned');
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', id)).toMatchObject({ status: 'planned' });
  });

  it('0148 REQ-011: startTraining creates a planned training of today with open sets from a template', async () => {
    await start();
    const exercise: WorkoutExercise = {
      id: uuid(1500),
      exerciseId: BENCH,
      name: 'Bankdrücken',
      logType: 'weight_reps',
      sets: [{ id: uuid(1501), reps: 8, weightKg: 75, doneAt: '2026-11-01T10:00:00.000Z' }],
    } as WorkoutExercise;
    const started = startTraining({ sportKey: 'strength', name: 'Push', exercises: [exercise] });
    expect(started).toMatchObject({ status: 'planned', date: getState().today, memberId: ENRICO });
    expect(started.exercises).toHaveLength(1);
    expect(started.exercises[0]?.id).not.toBe(exercise.id);
    expect(started.exercises[0]?.sets).toHaveLength(1);
    expect(started.exercises[0]?.sets[0]).toMatchObject({ reps: 8, weightKg: 75 });
    expect(started.exercises[0]?.sets[0]?.doneAt).toBeUndefined();
    const second = startTraining({ sportKey: 'strength', name: null });
    expect(second.id).not.toBe(started.id);
    await fx.settle();
    expect(getData().workouts).toHaveLength(2);
  });

  it('AC-005: offline it starts as well and waits as „Wird gesendet“', async () => {
    await start();
    offline();
    const started = startTraining({ sportKey: 'tennis', name: null });
    expect(mark(started.id)).toBe('pending');
    await online();
    expect(mark(started.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({ sport_key: 'tennis' });
  });

  it('REQ-001: an unknown sport is refused before anything is queued', async () => {
    await start();
    expect(() => startTraining({ sportKey: 'padel', name: null })).toThrow('Unbekannte Sportart.');
    expect(unsentStoreChangeCount()).toBe(0);
  });
});

describe('every tap saves the whole training (REQ-013)', () => {
  it('AC-048: offline a whole training is one entry, and Nadja sees exactly that state', async () => {
    await start();
    offline();
    const { id } = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    const exerciseId = uuid(1001);
    changeTraining(id, (w) =>
      addExercise(
        w,
        { exerciseId: BENCH, name: 'Bankdrücken', logType: 'weight_reps' },
        exerciseId,
      ),
    );
    changeTraining(id, (w) =>
      addExercise(w, { name: 'Latzug', logType: 'weight_reps' }, uuid(1002)),
    );
    for (let n = 0; n < 3; n += 1) {
      changeTraining(id, (w) => addSet(w, exerciseId, uuid(2000 + n), { reps: 8, weightKg: 75 }));
      changeTraining(id, (w) => toggleSet(w, exerciseId, uuid(2000 + n), new Date().toISOString()));
    }
    for (let n = 3; n < 5; n += 1) {
      changeTraining(id, (w) =>
        addSet(w, uuid(1002), uuid(2000 + n), { reps: 12, weightKg: 57.5 }),
      );
    }
    changeTraining(id, (w) => setCapture(w, 'rudern 3x12 50'));
    const final = changeTraining(id, (w) => setDuration(setWorkoutNote(w, 'gut'), 55));
    expect(unsentStoreChangeCount()).toBe(1);
    expect(mark(id)).toBe('pending');
    await online();
    expect(saves()).toHaveLength(1);
    const nadja = await nadjasDevice();
    const seen = nadja.getState()?.households[SPORT]?.workouts.find((w) => w.id === id);
    expect(seen).toEqual({ ...final, editedAt: expect.any(String), updatedBy: ENRICO });
    expect(seen?.exercises.flatMap((exercise) => exercise.sets)).toHaveLength(5);
  });

  it('a change that changes nothing queues nothing', async () => {
    await start();
    const { id } = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    expect(changeTraining(id, (w) => w)).toBeUndefined();
    expect(changeTraining(uuid(999), (w) => setCapture(w, 'x'))).toBeUndefined();
    await fx.settle();
    expect(saves()).toHaveLength(1);
  });

  it('AC-050: a refused state shows „Nicht gespeichert“ and the next tap sends again', async () => {
    await start();
    const { id } = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    fx.server.failNext('save_workout', new TransportError('permanent', 'invalid_workout', 400));
    changeTraining(id, (w) => setCapture(w, 'bank 2x8 75'));
    await fx.settle();
    expect(mark(id)).toBe('rejected');
    expect(visible(id)?.capture).toBe('bank 2x8 75');
    changeTraining(id, (w) => setCapture(w, 'bank 2x8 75, 1x6 77,5'));
    await fx.settle();
    expect(mark(id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', id)).toMatchObject({
      capture: 'bank 2x8 75, 1x6 77,5',
    });
  });

  it('AC-052: Nadja changes Enrico’s training: „zuletzt geändert“ is Nadja on every device', async () => {
    const engine = await start();
    const { id } = startTraining({ sportKey: 'strength', name: null });
    await fx.settle();
    expect(visible(id)?.updatedBy).toBe(ENRICO);
    await fx.server.transport(NADJA).saveWorkout(
      SPORT,
      {
        ...(visible(id) as Workout),
        capture: 'von Nadja',
        editedAt: new Date(Date.now() + 1000).toISOString(),
        updatedBy: ENRICO,
      },
      false,
    );
    await engine.pull();
    expect(visible(id)).toMatchObject({ capture: 'von Nadja', updatedBy: NADJA });
  });

  it('REQ-012: a former member’s training cannot be changed', async () => {
    await start();
    fx.server.insertRows(SPORT, {
      workouts: [
        {
          id: uuid(100),
          member_id: null,
          sport_key: 'strength',
          name: null,
          date: '2026-11-19',
          status: 'done',
          duration_s: 3600,
          note: null,
          capture: null,
          exercises: [],
          edited_at: '2026-11-19T18:00:00.000Z',
        },
      ],
    });
    await fx.settle();
    await fx.startAs(ENRICO);
    expect(() => changeTraining(uuid(100), (w) => setCapture(w, 'x'))).toThrow(
      'Ehemaliges Mitglied',
    );
  });

  it('REQ-012: „Bearbeiten“ of a training keeps its sets and Mitschrift', async () => {
    await start();
    const { id } = startTraining({ sportKey: 'strength', name: null });
    changeTraining(id, (w) =>
      setCapture(addExercise(w, { name: 'Latzug', logType: 'reps' }, uuid(1002)), 'notiert'),
    );
    const saved = saveWorkout({
      id,
      memberId: ENRICO,
      sportKey: 'cardio',
      name: 'Kardio',
      date: visible(id)!.date,
      durationS: null,
      note: null,
    });
    expect(saved).toMatchObject({ status: 'planned', durationS: null, capture: 'notiert' });
    expect(saved.exercises).toHaveLength(1);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', id)).toMatchObject({
      sport_key: 'cardio',
      status: 'planned',
    });
  });
});
