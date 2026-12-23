// Spec 0142 "Sport: Vorlagen": templates on the diff path (online only), and starting or planning a
// training with the exercises of a template or of „Wie letztes Mal“ through the 0140 path (offline
// queue).
import { describe, expect, it } from 'vitest';

import type { Engine } from './backend';
import { withBackend, startToday } from './backend-test-helpers';
import {
  changeWorkoutTemplate,
  deleteWorkoutTemplate,
  renameWorkoutTemplate,
  replaceTemplateWithWorkout,
  saveWorkoutAsTemplate,
} from './commands-templates';
import { changeTraining, planTraining } from './commands-training';
import { saveWorkout } from './commands-workouts';
import { getData, getState, OfflineError } from './store';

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

const templates = () => getData().workoutTemplates;
const bench = (sets: { reps: number; weightKg: number }[]) => ({
  id: uuid(1001),
  exerciseId: null,
  name: 'Bankdrücken',
  logType: 'weight_reps',
  sets: sets.map((set, index) => ({ id: uuid(2001 + index), ...set })),
});

/** Enrico's finished „Oberkörper“ with Bankdrücken 8 × 75 twice (ticked). */
function finishedTraining(): string {
  const saved = saveWorkout({
    memberId: getState().currentMemberId ?? '',
    sportKey: 'strength',
    name: 'Oberkörper',
    date: getState().today,
    durationS: 3600,
    note: null,
  });
  changeTraining(saved.id, (workout) => ({
    ...workout,
    exercises: [
      {
        id: uuid(1001),
        exerciseId: null,
        name: 'Bankdrücken',
        logType: 'weight_reps',
        sets: [
          { id: uuid(2001), reps: 8, weightKg: 75, doneAt: '2026-12-15T18:10:00.000Z' },
          { id: uuid(2002), reps: 8, weightKg: 75, doneAt: '2026-12-15T18:12:00.000Z' },
        ],
      },
    ],
  }));
  return saved.id;
}

describe('Als Vorlage speichern (REQ-001)', () => {
  it('AC-001: the template is saved with the sets as open sets, sent, and Nadja sees it', async () => {
    await start();
    const workoutId = finishedTraining();
    await fx.settle();
    const id = saveWorkoutAsTemplate(workoutId, 'Oberkörper A');
    expect(templates()).toMatchObject([{ id, name: 'Oberkörper A', sportKey: 'strength' }]);
    await fx.settle();
    const [row] = fx.server.rows(SPORT, 'workout_templates');
    expect(row).toMatchObject({
      id,
      name: 'Oberkörper A',
      sport_key: 'strength',
      created_by: ENRICO,
    });
    expect(row!.exercises).toMatchObject([
      { name: 'Bankdrücken', sets: [{ reps: 8, weightKg: 75 }, { reps: 8 }] },
    ]);
    await fx.startAs(NADJA);
    expect(templates()).toMatchObject([{ id, name: 'Oberkörper A', createdBy: ENRICO }]);
  });

  it('AC-003, AC-004: a training without exercises or a bad name is refused before anything is sent', async () => {
    await start();
    const empty = startToday({ sportKey: 'strength', name: 'Leer' });
    await fx.settle();
    const calls = fx.calls.length;
    expect(() => saveWorkoutAsTemplate(empty.id, 'A')).toThrow(
      'Nur ein fertiges oder geplantes Training mit Übungen',
    );
    expect(() => saveWorkoutAsTemplate(finishedTraining(), ' ')).toThrow('1 bis 80 Zeichen');
    await fx.settle();
    expect(fx.calls.slice(calls).map((call) => call.fn)).not.toContain('applyChanges');
    expect(templates()).toEqual([]);
  });

  it('AC-005: offline it is refused, nothing is queued', async () => {
    await start();
    const workoutId = finishedTraining();
    await fx.settle();
    fx.environment.setOnline(false);
    expect(() => saveWorkoutAsTemplate(workoutId, 'Oberkörper A')).toThrow(OfflineError);
    expect(templates()).toEqual([]);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workout_templates')).toEqual([]);
  });
});

describe('Spec 0231, REQ-002: die gleichnamige Vorlage ersetzen', () => {
  it('AC-010, AC-011: the Vorlage takes the training, stays one, and „Rückgängig“ brings it back', async () => {
    await start();
    const id = saveWorkoutAsTemplate(finishedTraining(), 'Oberkörper A');
    changeWorkoutTemplate(id, () => [bench([{ reps: 12, weightKg: 50 }])]);
    await fx.settle();
    const undo = replaceTemplateWithWorkout(id, finishedTraining(), 'Oberkörper A');
    await fx.settle();
    const rows = () => fx.server.rows(SPORT, 'workout_templates');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ id, name: 'Oberkörper A', created_by: ENRICO });
    expect(rows()[0]!.exercises).toMatchObject([{ sets: [{ weightKg: 75 }, { reps: 8 }] }]);
    undo();
    await fx.settle();
    expect(rows()[0]!.exercises).toMatchObject([{ sets: [{ reps: 12, weightKg: 50 }] }]);
  });

  it('AC-012: offline or gone meanwhile it is refused and nothing changes', async () => {
    await start();
    const workoutId = finishedTraining();
    const id = saveWorkoutAsTemplate(workoutId, 'Oberkörper A');
    await fx.settle();
    const before = templates();
    fx.environment.setOnline(false);
    expect(() => replaceTemplateWithWorkout(id, workoutId, 'Oberkörper A')).toThrow(OfflineError);
    expect(templates()).toEqual(before);
    fx.environment.setOnline(true);
    await fx.settle();
    deleteWorkoutTemplate(id);
    expect(() => replaceTemplateWithWorkout(id, workoutId, 'Oberkörper A')).toThrow(
      'Diese Vorlage gibt es nicht mehr.',
    );
  });
});

describe('Seite der Vorlage (REQ-003)', () => {
  async function saved(): Promise<string> {
    await start();
    const id = saveWorkoutAsTemplate(finishedTraining(), 'Oberkörper A');
    await fx.settle();
    return id;
  }

  it('AC-009: a changed Soll reaches the server', async () => {
    const id = await saved();
    changeWorkoutTemplate(id, () => [bench([{ reps: 12, weightKg: 50 }])]);
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workout_templates')[0]!.exercises).toMatchObject([
      { name: 'Bankdrücken', sets: [{ reps: 12, weightKg: 50 }] },
    ]);
  });

  it('AC-009: an invalid change is refused before it is sent', async () => {
    const id = await saved();
    expect(() =>
      changeWorkoutTemplate(id, () => [bench([{ reps: 1000, weightKg: 50 }])]),
    ).toThrow();
    expect(templates()[0]!.exercises[0]!.sets[0]).toMatchObject({ reps: 8 });
  });

  it('AC-010: renamed everywhere; a bad name is refused', async () => {
    const id = await saved();
    renameWorkoutTemplate(id, ' Oberkörper B ');
    await fx.settle();
    expect(templates()[0]).toMatchObject({ name: 'Oberkörper B' });
    expect(fx.server.rows(SPORT, 'workout_templates')[0]).toMatchObject({ name: 'Oberkörper B' });
    expect(() => renameWorkoutTemplate(id, 'x'.repeat(81))).toThrow('1 bis 80 Zeichen');
  });

  it('AC-011: deleted with „Rückgängig“; the training it came from stays', async () => {
    const id = await saved();
    const trainings = getData().workouts.length;
    const undo = deleteWorkoutTemplate(id);
    await fx.settle();
    expect(templates()).toEqual([]);
    expect(fx.server.rows(SPORT, 'workout_templates')).toEqual([]);
    undo();
    await fx.settle();
    expect(fx.server.rows(SPORT, 'workout_templates')).toMatchObject([
      { id, name: 'Oberkörper A' },
    ]);
    expect(getData().workouts).toHaveLength(trainings);
  });

  it('AC-012: offline nothing changes', async () => {
    const id = await saved();
    fx.environment.setOnline(false);
    expect(() => renameWorkoutTemplate(id, 'B')).toThrow(OfflineError);
    expect(() => deleteWorkoutTemplate(id)).toThrow(OfflineError);
    expect(templates()).toHaveLength(1);
  });

  it('a template that is gone is refused', async () => {
    await start();
    expect(() => renameWorkoutTemplate(uuid(999), 'B')).toThrow(
      'Diese Vorlage gibt es nicht mehr.',
    );
  });
});

describe('Starten und Planen mit Übungen (REQ-004, REQ-005)', () => {
  const exercises = [
    bench([
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
      { reps: 8, weightKg: 75 },
    ]),
  ];

  it('AC-017: starts with the sets of the template as open sets, new ids, through the queue', async () => {
    await start();
    const started = startToday({ sportKey: 'strength', name: 'Oberkörper A', exercises });
    expect(started).toMatchObject({ status: 'planned', name: 'Oberkörper A', memberId: ENRICO });
    const [first] = started.exercises;
    expect(first!.id).not.toBe(uuid(1001));
    expect(first!.sets).toHaveLength(3);
    expect(first!.sets[0]).toMatchObject({ reps: 8, weightKg: 75 });
    expect(first!.sets[0]!.doneAt).toBeUndefined();
    await fx.settle();
    expect(fx.calls.map((call) => call.fn)).toContain('saveWorkout');
  });

  it('AC-014, AC-016: planned with the sets of the template, offline too', async () => {
    await start();
    fx.environment.setOnline(false);
    const plan = planTraining({
      sportKey: 'strength',
      name: 'Oberkörper A',
      date: getState().today,
      memberId: NADJA,
      exercises,
    });
    expect(plan).toMatchObject({ status: 'planned', memberId: NADJA });
    expect(plan.exercises[0]!.sets.map((set) => set.weightKg)).toEqual([75, 75, 75]);
    expect(plan.exercises[0]!.sets[0]!.doneAt).toBeUndefined();
    expect(getData().workoutSync[plan.id]).toBe('pending');
    fx.environment.setOnline(true);
    await fx.settle();
    expect(getData().workoutSync[plan.id]).toBeUndefined();
  });
});
