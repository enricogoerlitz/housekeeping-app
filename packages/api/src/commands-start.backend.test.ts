// Spec 0150: „Training starten“ for any day and person, „Gemeinsam“, „Nächstes Mal planen“, moving a
// plan whose day passed to today and „Vorlage anlegen“. Trainings go through the offline queue as
// whole documents (ADR-0024); a Vorlage is online only (spec 0142).
import { addDays } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend } from './backend-test-helpers';
import { createWorkoutTemplate } from './commands-templates';
import { changeTraining, moveTrainingToToday, planTraining } from './commands-training';
import { deleteWorkout } from './commands-workouts';
import { getData, getState, OfflineError } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const STRANGER = uuid(23);

async function start(): Promise<Engine> {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  return fx.startAs(ENRICO);
}

const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const offline = () => fx.environment.setOnline(false);
async function online() {
  fx.environment.setOnline(true);
  await fx.settle();
}

const bench = {
  id: uuid(1001),
  exerciseId: null,
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets: [
    { id: uuid(2001), reps: 8, weightKg: 60, doneAt: '2026-12-08T18:00:00.000Z' },
    { id: uuid(2002), reps: 8, weightKg: 62.5 },
  ],
};

describe('Training starten (REQ-001 to REQ-003)', () => {
  it('AC-002, AC-006: a past day with an earlier training: values as open sets, offline too', async () => {
    await start();
    offline();
    const yesterday = addDays(getState().today, -1);
    const logged = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: yesterday,
      memberId: ENRICO,
      exercises: [bench],
    });
    expect(visible(logged.id)).toMatchObject({
      date: yesterday,
      status: 'planned',
      name: 'Push',
      exercises: [{ name: 'Bankdrücken', sets: [{ reps: 8, weightKg: 60 }, { reps: 8 }] }],
    });
    expect(visible(logged.id)?.exercises[0]?.sets.some((set) => set.doneAt)).toBe(false);
    expect(visible(logged.id)?.exercises[0]?.id).not.toBe(bench.id);
    await online();
    expect(fx.server.row(SPORT, 'workouts', logged.id)).toMatchObject({ date: yesterday });
  });

  it('AC-009: „Gemeinsam“ gives Nadja her own training in one group', async () => {
    await start();
    const mine = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: getState().today,
      memberId: ENRICO,
      exercises: [bench],
      alsoFor: [NADJA],
    });
    const hers = getData().workouts.find((workout) => workout.memberId === NADJA);
    expect(hers).toMatchObject({ date: getState().today, groupId: mine.id, name: 'Push' });
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workouts')).toHaveLength(2);
  });

  it('AC-010: a person outside the household is refused before anything is queued', async () => {
    await start();
    expect(() =>
      planTraining({
        sportKey: 'strength',
        name: null,
        date: getState().today,
        memberId: STRANGER,
      }),
    ).toThrow('Diese Person gehört nicht zum Haushalt.');
    expect(() =>
      planTraining({
        sportKey: 'strength',
        name: null,
        date: getState().today,
        memberId: ENRICO,
        alsoFor: [STRANGER],
      }),
    ).toThrow('Diese Person gehört nicht zum Haushalt.');
    expect(getData().workouts).toEqual([]);
  });

  it('AC-003: more than a year ahead is refused', async () => {
    await start();
    expect(() =>
      planTraining({
        sportKey: 'strength',
        name: null,
        date: addDays(getState().today, 367),
        memberId: ENRICO,
      }),
    ).toThrow('Höchstens ein Jahr im Voraus');
    expect(getData().workouts).toEqual([]);
  });
});

describe('Nicht gemacht (REQ-009)', () => {
  it('AC-021: Nadja’s plan of Tuesday moves to today without its Termin, offline too', async () => {
    await start();
    const before = addDays(getState().today, -2);
    const plan = planTraining({
      sportKey: 'strength',
      name: 'Oberkörper',
      date: before,
      memberId: NADJA,
      exercises: [bench],
    });
    await fx.settle();
    offline();
    const moved = moveTrainingToToday(plan.id);
    expect(moved).toMatchObject({ date: getState().today, status: 'planned', planEntryId: null });
    expect(visible(plan.id)?.date).toBe(getState().today);
    await online();
    expect(fx.server.row(SPORT, 'workouts', plan.id)).toMatchObject({ date: getState().today });
  });

  it('AC-021: a done training or an unknown id is not moved', async () => {
    await start();
    const done = planTraining({
      sportKey: 'strength',
      name: null,
      date: addDays(getState().today, -2),
      memberId: ENRICO,
      exercises: [bench],
    });
    changeTraining(done.id, (workout) => ({
      ...workout,
      exercises: workout.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => ({ ...set, doneAt: '2026-12-08T18:00:00.000Z' })),
      })),
    }));
    expect(moveTrainingToToday(done.id)).toBeUndefined();
    expect(visible(done.id)?.date).toBe(addDays(getState().today, -2));
    expect(moveTrainingToToday(uuid(999))).toBeUndefined();
  });

  it('AC-022: „Löschen“ removes only that plan', async () => {
    await start();
    const day = addDays(getState().today, -2);
    const a = planTraining({ sportKey: 'strength', name: 'A', date: day, memberId: ENRICO });
    const b = planTraining({ sportKey: 'strength', name: 'B', date: day, memberId: ENRICO });
    await fx.settle();
    deleteWorkout(a.id);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workouts').map((row) => row.id)).toEqual([b.id]);
  });
});

describe('Vorlage anlegen (REQ-011)', () => {
  it('AC-027: an empty Vorlage with name and Sportart reaches the server', async () => {
    await start();
    const id = createWorkoutTemplate({ name: ' Beine ', sportKey: 'strength' });
    expect(getData().workoutTemplates).toMatchObject([{ id, name: 'Beine', exercises: [] }]);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workout_templates')).toMatchObject([
      { id, name: 'Beine', sport_key: 'strength', exercises: [] },
    ]);
  });

  it('AC-027: an empty name, an unknown Sportart or offline is refused, nothing is sent', async () => {
    await start();
    expect(() => createWorkoutTemplate({ name: ' ', sportKey: 'strength' })).toThrow(
      '1 bis 80 Zeichen',
    );
    expect(() => createWorkoutTemplate({ name: 'A', sportKey: 'chess' })).toThrow(
      'Unbekannte Sportart.',
    );
    offline();
    expect(() => createWorkoutTemplate({ name: 'Beine', sportKey: 'strength' })).toThrow(
      OfflineError,
    );
    await online();
    expect(fx.server.rows(SPORT, 'workout_templates')).toEqual([]);
  });
});
