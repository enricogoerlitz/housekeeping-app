// Spec 0201, REQ-007 (SH11-04): „Nächstes Mal planen“ in a training gone through together plans for
// every person of the group, each with her own values, on one day at one Termin, as one group.
import { addDays, addExercise, addSet, groupPartners, toggleSet } from '@housekeeping/core';
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import { addTrainingPartner, planNextTimeTogether } from './commands-together';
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
const now = () => new Date().toISOString();

/** Today's Push of Enrico with Bankdrücken 8 × 60 ticked; Nadja's part with her 10 × 30 ticked. */
function pushTogether() {
  const mine = planTraining({
    sportKey: 'strength',
    name: 'Push',
    date: today(),
    memberId: ENRICO,
  });
  changeTraining(mine.id, (workout) =>
    toggleSet(
      addSet(
        addExercise(workout, { name: 'Bankdrücken', logType: 'weight_reps' }, uuid(5001)),
        uuid(5001),
        uuid(5002),
        { reps: 8, weightKg: 60 },
      ),
      uuid(5001),
      uuid(5002),
      now(),
    ),
  );
  const hers = addTrainingPartner(mine.id, NADJA);
  const herExercise = hers.exercises[0]!;
  changeTraining(hers.id, (workout) =>
    toggleSet(
      {
        ...workout,
        exercises: [
          {
            ...herExercise,
            sets: herExercise.sets.map((set) => ({ ...set, reps: 10, weightKg: 30 })),
          },
        ],
      },
      herExercise.id,
      herExercise.sets[0]!.id,
      now(),
    ),
  );
  return { mine: mine.id, hers: hers.id };
}

const values = (id: string) =>
  getData()
    .workouts.find((workout) => workout.id === id)!
    .exercises.flatMap((exercise) =>
      exercise.sets.map((set) => [set.reps, set.weightKg, set.doneAt]),
    );

describe('„Nächstes Mal planen“ together (spec 0201, REQ-007)', () => {
  it('AC-020: one plan per person with her own values, on the same day, as one group', async () => {
    await start();
    const { mine, hers } = pushTogether();
    const day = addDays(today(), 7);
    const link = { planEntryId: null, seriesId: null, occurrenceDate: null };
    const plans = planNextTimeTogether([mine, hers], { date: day, link });
    expect(plans.map((plan) => plan.memberId)).toEqual([ENRICO, NADJA]);
    expect(plans.every((plan) => plan.date === day && plan.status === 'planned')).toBe(true);
    expect(values(plans[0]!.id)).toEqual([[8, 60, undefined]]);
    expect(values(plans[1]!.id)).toEqual([[10, 30, undefined]]);
    expect(groupPartners(plans[0]!, getData().workouts).map((partner) => partner.id)).toEqual([
      plans[1]!.id,
    ]);
    expect(plans[1]!.copiedFromId ?? null).toBeNull();
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', plans[1]!.id)).toMatchObject({
      member_id: NADJA,
      group_id: plans[0]!.id,
    });
  });

  it('AC-021: a training alone plans only mine, not in a group', async () => {
    await start();
    const mine = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: today(),
      memberId: ENRICO,
    });
    const plans = planNextTimeTogether([mine.id], { date: addDays(today(), 7) });
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ memberId: ENRICO, name: 'Push' });
    expect(plans[0]!.groupId ?? null).toBeNull();
  });

  it('AC-020: a day out of range is refused before any plan is queued', async () => {
    await start();
    const { mine, hers } = pushTogether();
    const before = getData().workouts.length;
    expect(() => planNextTimeTogether([mine, hers], { date: addDays(today(), 400) })).toThrow();
    expect(getData().workouts).toHaveLength(before);
  });
});
