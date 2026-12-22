// Spec 0201, REQ-010 (SH11-16): a partner taken in can be taken out again, with „Rückgängig“; her
// training made for it goes, her own training that was only linked stays and leaves the group.
import { addExercise, addSet, groupPartners, toggleSet } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import {
  addTrainingPartner,
  addTrainingPartnerWithUndo,
  removeTrainingPartner,
  restoreTrainingPartner,
  trainTogetherWithUndo,
  undoJoin,
} from './commands-together';
import { changeTraining, planTraining } from './commands-training';
import { getData, getState } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);

async function start() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold({ id: SPORT, name: 'Sport' }, [ENRICO, NADJA]);
  return fx.startAs(ENRICO);
}

const today = () => getState().today;
const visible = (id: string) => getData().workouts.find((workout) => workout.id === id);
const partners = (id: string) =>
  groupPartners(visible(id)!, getData().workouts).map((partner) => partner.id);

function myPush() {
  const mine = planTraining({
    sportKey: 'strength',
    name: 'Push',
    date: today(),
    memberId: ENRICO,
  });
  changeTraining(mine.id, (workout) =>
    addSet(
      addExercise(workout, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(5001)),
      uuid(5001),
      uuid(5002),
      { reps: 8, weightKg: 60 },
    ),
  );
  return mine;
}

describe('taking a partner out (spec 0201, REQ-010)', () => {
  it('AC-025: her training made for it goes, mine stands alone again', async () => {
    await start();
    const mine = myPush();
    const hers = addTrainingPartner(mine.id, NADJA);
    await fx.settle();
    const taken = removeTrainingPartner(mine.id, NADJA);
    expect(taken.deleted?.id).toBe(hers.id);
    expect(visible(hers.id)).toBeUndefined();
    expect(partners(mine.id)).toEqual([]);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toBeUndefined();
  });

  it('AC-026: „Rückgängig“ brings her part back with her sets, in the group', async () => {
    await start();
    const mine = myPush();
    const hers = addTrainingPartner(mine.id, NADJA);
    const exercise = hers.exercises[0]!;
    changeTraining(hers.id, (workout) =>
      toggleSet(workout, exercise.id, exercise.sets[0]!.id, new Date().toISOString()),
    );
    await fx.settle();
    const taken = removeTrainingPartner(mine.id, NADJA);
    await fx.settle();
    restoreTrainingPartner(taken);
    await fx.settle();
    expect(partners(mine.id)).toEqual([hers.id]);
    expect(visible(hers.id)!.exercises[0]!.sets[0]!.doneAt).toBeDefined();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toMatchObject({ group_id: mine.id });
  });

  it('AC-025: her own training that was only linked stays; mine leaves her group, and comes back', async () => {
    await start();
    const herOwn = planTraining({
      sportKey: 'strength',
      name: 'Beine',
      date: today(),
      memberId: NADJA,
    });
    const mine = myPush();
    expect(addTrainingPartner(mine.id, NADJA).id).toBe(herOwn.id);
    expect(visible(mine.id)!.groupId).toBe(herOwn.id);
    await fx.settle();
    const taken = removeTrainingPartner(mine.id, NADJA);
    expect(taken.deleted).toBeUndefined();
    expect(visible(herOwn.id)).toBeDefined();
    expect(partners(mine.id)).toEqual([]);
    await fx.settle();
    // save_workout keeps a stored group when the document has none: leaving is the own id.
    expect(fx.server.row(SPORT, 'workouts', mine.id)).toMatchObject({ group_id: mine.id });
    expect(partners(mine.id)).toEqual([]);
    restoreTrainingPartner(taken);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', mine.id)).toMatchObject({ group_id: herOwn.id });
  });

  it('AC-025: someone not in the group is refused, nothing queued', async () => {
    await start();
    const mine = myPush();
    await fx.settle();
    const before = getData().workouts;
    expect(() => removeTrainingPartner(mine.id, NADJA)).toThrow(
      'Diese Person trainiert hier nicht mit.',
    );
    expect(getData().workouts).toBe(before);
  });
});

// Security check of spec 0201: „Rückgängig“ in the hint undoes exactly what the join did, so a
// training that was there before and only got linked is never deleted.
describe('„Rückgängig“ of a join (spec 0201, REQ-010, Entscheidung 9)', () => {
  it('AC-025: Rückgängig after „Mitmachen“ unlinks my own training that was there before', async () => {
    await start();
    const mine = myPush();
    await fx.settle();
    const hers = planTraining({
      sportKey: 'strength',
      name: 'Beine',
      date: today(),
      memberId: NADJA,
    });
    await fx.settle();
    const { workout, undo } = trainTogetherWithUndo(hers.id);
    expect(workout.id).toBe(mine.id);
    expect(visible(mine.id)!.groupId).toBe(hers.id);
    await fx.settle();
    undoJoin(undo);
    await fx.settle();
    expect(visible(mine.id)).toBeDefined();
    expect(partners(mine.id)).toEqual([]);
    expect(visible(mine.id)!.exercises[0]!.name).toBe('Bankdrücken');
    expect(fx.server.row(SPORT, 'workouts', mine.id)).toMatchObject({ group_id: mine.id });
  });

  it('AC-025: Rückgängig after „Nadja dazunehmen“ deletes only the training made for it', async () => {
    await start();
    const mine = myPush();
    const { workout: hers, undo } = addTrainingPartnerWithUndo(mine.id, NADJA);
    await fx.settle();
    undoJoin(undo);
    await fx.settle();
    expect(visible(hers.id)).toBeUndefined();
    expect(fx.server.row(SPORT, 'workouts', hers.id)).toBeUndefined();
    expect(visible(mine.id)).toBeDefined();
  });

  it('AC-025: Rückgängig after linking her own training keeps hers and unlinks mine', async () => {
    await start();
    const herOwn = planTraining({
      sportKey: 'strength',
      name: 'Beine',
      date: today(),
      memberId: NADJA,
    });
    const mine = myPush();
    const { workout, undo } = addTrainingPartnerWithUndo(mine.id, NADJA);
    expect(workout.id).toBe(herOwn.id);
    await fx.settle();
    undoJoin(undo);
    await fx.settle();
    expect(visible(herOwn.id)).toBeDefined();
    expect(partners(mine.id)).toEqual([]);
    expect(fx.server.row(SPORT, 'workouts', mine.id)).toMatchObject({ group_id: mine.id });
  });
});
