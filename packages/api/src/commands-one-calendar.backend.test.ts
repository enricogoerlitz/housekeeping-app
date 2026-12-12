// Spec 0158 „Ein Kalender“: every new training hangs at a Termin of its day. A new Termin (and a new
// activity) is written online first; the training is created and linked only once the server has
// the entry, so save_workout finds it. Moving a training sets its day and Termin together.
import { describe, expect, it } from 'vitest';

import { withBackend } from './backend-test-helpers';
import { copyTraining } from './commands-together';
import {
  addTrainingEntry,
  addTrainingToEntry,
  moveTraining,
  planTraining,
} from './commands-training';
import { getData, getState } from './store';

const fx = withBackend();

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SPORT = uuid(1);
const ENRICO = uuid(21);
const NADJA = uuid(22);
const MCFIT = uuid(30);
const EVENING = uuid(40);
const KINO = uuid(31);

async function start() {
  fx.server.addProfile({ id: ENRICO, name: 'Enrico', email: 'enrico@sport.example' });
  fx.server.addProfile({ id: NADJA, name: 'Nadja', email: 'nadja@sport.example' });
  fx.server.addHousehold(
    { id: SPORT, name: 'Sport', meal_slots: [{ id: EVENING, name: 'Abend', sort: 0 }] },
    [ENRICO, NADJA],
  );
  fx.server.insertRows(SPORT, {
    activities: [
      { id: MCFIT, name: 'McFit', name_key: 'mcfit', sport_keys: ['strength'], remembered: true },
      { id: KINO, name: 'Kino', name_key: 'kino', remembered: true },
    ],
  });
  return fx.startAs(ENRICO);
}

const today = () => getState().today;

describe('a new Termin in the start sheet (REQ-006)', () => {
  it('AC-017: a new activity „John Reed“ with its Sportart, an entry today with me, the training at it', async () => {
    await start();
    const { link, entryId } = await addTrainingEntry({
      date: today(),
      newActivity: { name: 'John Reed', sportKeys: ['strength'] },
      startsAt: '18:00',
      eaterIds: [ENRICO],
    });
    const created = planTraining({
      sportKey: 'strength',
      name: null,
      date: today(),
      memberId: ENRICO,
      link,
    });
    await fx.settle();
    const activity = getData().activities.find((candidate) => candidate.name === 'John Reed');
    expect(activity?.sportKeys).toEqual(['strength']);
    expect(getData().planEntries.find((entry) => entry.id === entryId)).toMatchObject({
      date: today(),
      kind: 'activity',
      activityId: activity?.id,
      startsAt: '18:00',
      eaterIds: [ENRICO],
    });
    expect(fx.server.row(SPORT, 'workouts', created.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('AC-018: an entry with both people at an existing activity', async () => {
    await start();
    const { entryId } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO, NADJA],
    });
    expect(getData().planEntries.find((entry) => entry.id === entryId)).toMatchObject({
      activityId: MCFIT,
      eaterIds: [ENRICO, NADJA],
      slotId: EVENING,
    });
  });

  it('AC-019: a name that exists already is refused before anything is written', async () => {
    await start();
    await expect(
      addTrainingEntry({
        date: today(),
        newActivity: { name: 'McFit', sportKeys: ['strength'] },
        eaterIds: [ENRICO],
      }),
    ).rejects.toThrow('Gibt es schon: McFit');
    expect(getData().planEntries).toHaveLength(0);
  });

  it('AC-020, AC-022: offline the new Termin is refused and nothing is written', async () => {
    await start();
    fx.environment.setOnline(false);
    await expect(
      addTrainingEntry({ date: today(), activityId: MCFIT, eaterIds: [ENRICO] }),
    ).rejects.toThrow();
    expect(getData().planEntries).toHaveLength(0);
  });
});

describe('„Termin ändern“ (REQ-009)', () => {
  it('AC-026: day and Termin change together, offline too', async () => {
    await start();
    const { link: first } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO],
    });
    const training = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: today(),
      memberId: ENRICO,
      link: first,
    });
    const { link: second, entryId } = await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      eaterIds: [ENRICO],
    });
    await fx.settle();
    fx.environment.setOnline(false);
    moveTraining(training.id, today(), second);
    expect(getData().workouts.find((w) => w.id === training.id)?.planEntryId).toBe(entryId);
    fx.environment.setOnline(true);
    await fx.settle();
    expect(fx.server.row(SPORT, 'workouts', training.id)).toMatchObject({ plan_entry_id: entryId });
  });

  it('REQ-008: a copy onto another day hangs at the Termin given for it', async () => {
    await start();
    const { link } = await addTrainingEntry({ date: today(), activityId: MCFIT, eaterIds: [] });
    const source = planTraining({
      sportKey: 'strength',
      name: 'Push',
      date: today(),
      memberId: NADJA,
    });
    const copy = copyTraining(source.id, { date: today(), start: false, link });
    expect(copy.planEntryId).toBe(link.planEntryId);
  });
});

describe('any activity in the start sheet and „Training hinzufügen“ (spec 0160)', () => {
  const sportKeysOf = (id: string) =>
    getData().activities.find((activity) => activity.id === id)?.sportKeys;

  it('AC-160-004: a Termin at an activity without Sportart gives it the training’s Sportart', async () => {
    await start();
    await addTrainingEntry({
      date: today(),
      activityId: KINO,
      sportKey: 'cardio',
      eaterIds: [ENRICO],
    });
    expect(sportKeysOf(KINO)).toEqual(['cardio']);
  });

  it('AC-160-004: an activity with a Sportart keeps its own', async () => {
    await start();
    await addTrainingEntry({
      date: today(),
      activityId: MCFIT,
      sportKey: 'cardio',
      eaterIds: [ENRICO],
    });
    expect(sportKeysOf(MCFIT)).toEqual(['strength']);
  });

  it('AC-160-007: a training is added to an existing entry, linked, with the Vorlage’s exercises', async () => {
    await start();
    const { entryId } = await addTrainingEntry({
      date: today(),
      activityId: KINO,
      eaterIds: [ENRICO],
    });
    const entry = getData().planEntries.find((candidate) => candidate.id === entryId)!;
    const created = addTrainingToEntry({
      entry,
      sportKey: 'strength',
      name: 'Push',
      memberId: ENRICO,
    });
    await fx.settle();
    expect(created).toMatchObject({ planEntryId: entryId, status: 'planned', name: 'Push' });
    expect(fx.server.row(SPORT, 'workouts', created.id)).toMatchObject({ plan_entry_id: entryId });
    expect(sportKeysOf(KINO)).toEqual(['strength']);
  });
});
