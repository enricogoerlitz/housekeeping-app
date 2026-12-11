// Spec 0132, task 4: the Trainingsmodus saves the whole training through the offline queue on every
// tap (ADR-0024); the fake server answers save_workout with the rule table of the migration and sets
// updated_by to the caller.
import {
  addExercise,
  addSet,
  finishWorkout,
  setCapture,
  toggleSet,
  type Workout,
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
  it('AC-001: a started training runs at once and reaches the server running', async () => {
    await start();
    const started = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    expect(started).toMatchObject({
      householdId: SPORT,
      memberId: ENRICO,
      status: 'running',
      durationS: null,
      name: 'Oberkörper',
      date: getState().today,
    });
    expect(visible(started.id)).toEqual(started);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', started.id)).toMatchObject({
      status: 'running',
      started_at: started.startedAt,
      duration_s: null,
      updated_by: ENRICO,
    });
  });

  it('AC-002: with a running training of mine, starting leads into it and adds nothing', async () => {
    await start();
    const first = startTraining({ sportKey: 'strength', name: 'Oberkörper' });
    await fx.settle();
    const again = startTraining({ sportKey: 'running', name: null });
    expect(again.id).toBe(first.id);
    await fx.settle();
    expect(saves()).toHaveLength(1);
    expect(getData().workouts).toHaveLength(1);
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
    const final = changeTraining(id, (w) => finishWorkout(w, { durationS: 3300, note: 'gut' }));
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
    await fx.server
      .transport(NADJA)
      .saveWorkout(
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
          started_at: null,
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

  it('REQ-012: „Bearbeiten“ of a running training keeps it running with its sets and Mitschrift', async () => {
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
    expect(saved).toMatchObject({ status: 'running', durationS: null, capture: 'notiert' });
    expect(saved.exercises).toHaveLength(1);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', id)).toMatchObject({
      sport_key: 'cardio',
      status: 'running',
    });
  });
});
