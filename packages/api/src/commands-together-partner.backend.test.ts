// Spec 0201, REQ-010 (SH11-16): a partner taken in can be taken out again, with „Rückgängig“; her
// training made for it goes, her own training that was only linked stays and leaves the group.
import { addExercise, addSet, groupPartners, toggleSet } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import {
  addTrainingPartner,
  removeTrainingPartner,
  restoreTrainingPartner,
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
    const taken = removeTrainingPartner(mine.id, NADJA);
    expect(taken.deleted).toBeUndefined();
    expect(visible(herOwn.id)).toBeDefined();
    expect(visible(mine.id)!.groupId ?? null).toBeNull();
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', mine.id)).toMatchObject({ group_id: null });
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
