// Spec 0200: Sport findings of review 11 that are domain logic (start sheet, picker, hints).
import { describe, expect, it } from 'vitest';

import type { Exercise } from '../sport-catalog';
import type { Activity, MealPlanEntry } from '../types';
import type { Workout } from '../workouts';
import { entryChoiceDefault, NEW_ENTRY } from './calendar-link';
import { exercisePickerView } from './exercise-choices';
import { readSetForm } from './set-form';
import { readSetSheet } from './set-cells';
import { holdDefault, lastSportKey, sportQuickDays } from './start';
import { trackTimeError } from './track';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUSEHOLD = uuid(1);
const ENRICO = uuid(2);
const NADJA = uuid(3);
const TODAY = '2026-12-22';

describe('REQ-004 (SH11-01): the hits stand right under the search field', () => {
  const DIPS = uuid(501);
  const BENCH = uuid(502);
  const SQUAT = uuid(503);
  const BENCH_DIPS = uuid(504);
  const catalog: Exercise[] = [
    { id: DIPS, name: 'Dips', aliases: [], bodyParts: ['chest'], logType: 'reps' },
    { id: BENCH_DIPS, name: 'Bankdips', aliases: [], bodyParts: ['chest'], logType: 'reps' },
    { id: BENCH, name: 'Bankdrücken', aliases: [], bodyParts: ['chest'], logType: 'weight_reps' },
    { id: SQUAT, name: 'Kniebeuge', aliases: [], bodyParts: ['legs'], logType: 'weight_reps' },
  ];

  it('AC-006: „Treffer“ first, „Ausgewählt“ after them', () => {
    const view = exercisePickerView({
      exercises: catalog,
      recent: [],
      query: 'dips',
      selected: [BENCH, SQUAT],
    });
    expect(view.sections.map((section) => section.key)).toEqual(['hits', 'chosen']);
    expect(view.sections[0]!.rows.map((row) => row.choice.name)).toContain('Dips');
    expect(view.sections[1]!.rows.map((row) => row.key)).toEqual([BENCH, SQUAT]);
  });
});

const workout = (n: number, values: Partial<Workout>): Workout => ({
  id: uuid(100 + n),
  householdId: HOUSEHOLD,
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date: TODAY,
  status: 'done',
  durationS: null,
  note: null,
  capture: null,
  exercises: [],
  editedAt: `${TODAY}T18:00:00.000Z`,
  planEntryId: null,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

describe('REQ-010 (SH11-02): the Sportart the chosen person did last', () => {
  // Newest first, as the cache lists them.
  const workouts = [
    workout(1, { memberId: NADJA, sportKey: 'bouldering' }),
    workout(2, { memberId: ENRICO, sportKey: 'running', status: 'planned' }),
    workout(3, { memberId: ENRICO, sportKey: 'strength', date: '2026-12-20' }),
  ];

  it('AC-014: mine is Krafttraining, Nadja’s Bouldern; a plan does not count', () => {
    expect(lastSportKey(workouts, ENRICO)).toBe('strength');
    expect(lastSportKey(workouts, NADJA)).toBe('bouldering');
  });

  it('nobody’s training yet: none', () => {
    expect(lastSportKey([], ENRICO)).toBeUndefined();
    expect(lastSportKey(workouts, undefined)).toBeUndefined();
  });
});

describe('REQ-011 (SH11-11): a default stays while the choice it came from stays', () => {
  it('AC-015: a new plan of the same day does not replace what is shown', () => {
    type Source = { kind: 'empty' } | { kind: 'plan'; id: string };
    const first = holdDefault<Source>(undefined, 'me|2026-12-22|strength', { kind: 'empty' });
    const later = holdDefault<Source>(first, 'me|2026-12-22|strength', { kind: 'plan', id: 'p' });
    expect(later.value).toEqual({ kind: 'empty' });
    expect(later).toBe(first);
  });

  it('another person, day or Sportart takes the new default', () => {
    const first = holdDefault(undefined, 'me|2026-12-22|strength', 'a');
    expect(holdDefault(first, 'me|2026-12-23|strength', 'b').value).toBe('b');
  });
});

describe('REQ-012 (SA11-05): a Termin chosen, or the reason in sight', () => {
  const activity = (id: string, name: string, sportKeys: string[]): Activity =>
    ({ id, name, createdAt: '2026-12-01T00:00:00.000Z', remembered: true, sportKeys }) as Activity;
  const ICE = activity(uuid(10), 'Eislaufen', ['ice_skating']);
  const GYM = activity(uuid(11), 'McFit', ['strength']);
  const GYM2 = activity(uuid(12), 'John Reed', ['strength']);
  const entry = (id: number, activityId: string): MealPlanEntry => ({
    id: uuid(id),
    date: TODAY,
    slotId: uuid(40),
    kind: 'activity',
    activityId,
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
  });
  const byId = Object.fromEntries([ICE, GYM, GYM2].map((item) => [item.id, item]));

  it('AC-016: two Termine of other sports: online „Neuer Termin“', () => {
    expect(
      entryChoiceDefault({
        candidates: [entry(30, ICE.id), entry(31, GYM.id)],
        seriesId: null,
        sportKey: 'running',
        activitiesById: byId,
        online: true,
      }),
    ).toBe(NEW_ENTRY);
  });

  it('AC-017: two fitting Termine: none chosen; offline none fitting: „Ohne Termin“ (spec 0229)', () => {
    expect(
      entryChoiceDefault({
        candidates: [entry(30, GYM.id), entry(31, GYM2.id)],
        seriesId: null,
        sportKey: 'strength',
        activitiesById: byId,
        online: true,
      }),
    ).toBeUndefined();
    expect(
      entryChoiceDefault({
        candidates: [entry(30, ICE.id), entry(31, GYM.id)],
        seriesId: null,
        sportKey: 'running',
        activitiesById: byId,
        online: false,
      }),
    ).toBe('none');
  });
});

describe('REQ-014 (SA11-17): the same day chips in every sheet', () => {
  const labels = (days: readonly { label: string }[]) => days.map((day) => day.label);

  it('entering today or before: „Heute · Morgen · Gestern“', () => {
    expect(labels(sportQuickDays(TODAY, { past: true }))).toEqual(['Heute', 'Morgen', 'Gestern']);
  });

  it('AC-019: planning a later day: no „Gestern“, the day as its own chip', () => {
    expect(labels(sportQuickDays(TODAY, { past: false, suggested: '2026-12-29' }))).toEqual([
      'Heute',
      'Morgen',
      'Di 29.12.',
    ]);
  });

  it('AC-020: a suggested day that is a named one is not doubled', () => {
    expect(labels(sportQuickDays(TODAY, { past: false, suggested: '2026-12-23' }))).toEqual([
      'Heute',
      'Morgen',
    ]);
  });
});

describe('REQ-016 (SA11-14): times as the number pad writes them', () => {
  it('AC-022: the time of a Strecke', () => {
    expect(trackTimeError('1,5,99,7')).toBe('Zeit wie 28,30 oder 1,28,30');
  });

  it('the time of a set, in the sheet and the form', () => {
    const exercise = { logType: 'time' as const, sets: [] };
    expect(readSetSheet({ durationS: 'x' }, exercise).errors.durationS).toBe(
      'Zeit wie 1,30 oder 1,28,30, bis 24 h',
    );
    expect(readSetForm({ durationS: 'x' }, 'time').errors.durationS).toBe(
      'Zeit wie 1,30 oder 1,28,30, bis 24 h',
    );
  });
});
