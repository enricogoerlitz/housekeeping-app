import { describe, expect, it } from 'vitest';

import type { MealPlanEntry } from '../types';
import type { Workout } from '../workouts';
import { terminOnlyFor } from './calendar-link';
import { followSetSheet, setCellView, setSheetLastReference } from './set-cells';
import { togetherAtEntryLabel, togetherRows } from './together';
import { nextTimeSummary } from './start';
import { workoutDeleteMessage } from './training';

// Spec 0201 „Sport: Pläne, Gemeinsam, Offline und Zahlen“: the pure parts of REQ-006 to REQ-008.

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ENRICO = uuid(2);
const NADJA = uuid(3);
const ENTRY = uuid(30);

const entry = (values: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  id: ENTRY,
  date: '2026-12-23',
  slotId: uuid(40),
  kind: 'activity',
  activityId: uuid(10),
  eaterIds: [ENRICO],
  guests: 0,
  portions: 1,
  variants: [],
  sort: 0,
  ...values,
});

const workout = (n: number, values: Partial<Workout> = {}): Workout => ({
  id: uuid(100 + n),
  householdId: uuid(1),
  memberId: ENRICO,
  sportKey: 'strength',
  name: null,
  date: '2026-12-23',
  status: 'planned',
  durationS: null,
  note: null,
  capture: null,
  exercises: [],
  editedAt: '2026-12-22T19:00:00.000Z',
  planEntryId: ENTRY,
  seriesId: null,
  occurrenceDate: null,
  ...values,
});

describe('terminOnlyFor (spec 0201, REQ-006)', () => {
  it('AC-015: a single activity Termin with only this training and its person goes with it', () => {
    const mine = workout(1);
    expect(terminOnlyFor(entry(), [mine], [mine])).toBe(true);
    expect(terminOnlyFor(entry({ eaterIds: [] }), [mine], [mine])).toBe(true);
    expect(terminOnlyFor(entry({ startsAt: '17:30' }), [mine], [mine])).toBe(true);
  });

  it('AC-016: another training at the Termin keeps it', () => {
    const mine = workout(1);
    const hers = workout(2, { memberId: NADJA });
    expect(terminOnlyFor(entry({ eaterIds: [ENRICO, NADJA] }), [mine], [mine, hers])).toBe(false);
    expect(terminOnlyFor(entry(), [mine], [mine, hers])).toBe(false);
  });

  it('AC-017: a Termin of a series, with a note, Zusatz, reminder, stars, comments, guests or a second person stays', () => {
    const mine = workout(1);
    const keeps: Partial<MealPlanEntry>[] = [
      { series: { seriesId: uuid(20), on: '2026-12-23' } },
      { notes: 'Schuhe mitnehmen' },
      { note: 'Halle 2' },
      { reminder: { offsetDays: 0, at: '16:00' } },
      { ratings: { [ENRICO]: 4 } },
      { comments: { [ENRICO]: 'gut' } },
      { guests: 1 },
      { eaterIds: [ENRICO, NADJA] },
      { eaterIds: [NADJA] },
      { kind: 'text', activityId: undefined, text: 'Kraft' },
    ];
    for (const values of keeps) expect(terminOnlyFor(entry(values), [mine], [mine])).toBe(false);
  });

  it('AC-017: empty stars and comments count as none', () => {
    const mine = workout(1);
    expect(terminOnlyFor(entry({ ratings: {}, comments: {} }), [mine], [mine])).toBe(true);
  });

  it('AC-017: a former member’s training never takes a Termin with someone dabei', () => {
    const gone = workout(1, { memberId: null });
    expect(terminOnlyFor(entry(), [gone], [gone])).toBe(false);
    expect(terminOnlyFor(entry({ eaterIds: [] }), [gone], [gone])).toBe(true);
  });
});

describe('the delete question (spec 0201, REQ-006)', () => {
  it('AC-018: names the Termin that goes along, with its day', () => {
    expect(
      workoutDeleteMessage({
        content: 'exercises',
        others: [],
        terminGoes: { name: 'Krafttraining', day: 'Mi 23.12.' },
      }),
    ).toBe(
      'Mit allen Übungen, Sätzen und Notizen. Der Termin „Krafttraining“ am Mi 23.12. wird mit entfernt.',
    );
  });

  it('AC-019: offline the Termin stays as before', () => {
    expect(
      workoutDeleteMessage({ content: 'exercises', others: [], termin: 'Krafttraining' }),
    ).toBe('Mit allen Übungen, Sätzen und Notizen. Der Termin „Krafttraining“ bleibt im Kalender.');
  });
});

describe('the summary of „Nächstes Mal planen“ (spec 0201, REQ-007)', () => {
  it('AC-021: alone it says what comes, as before', () => {
    expect(nextTimeSummary([{ name: 'Enrico', exercises: 4 }])).toBe(
      '4 Übungen · dieselben Werte, offen zum Abhaken',
    );
    expect(nextTimeSummary([{ name: 'Enrico', exercises: 1 }])).toBe(
      '1 Übung · dieselben Werte, offen zum Abhaken',
    );
    expect(nextTimeSummary([{ name: 'Enrico', exercises: 0 }])).toBe('Ohne Übungen');
  });

  it('AC-020: together it names the people and their own values', () => {
    expect(
      nextTimeSummary([
        { name: 'Enrico', exercises: 4 },
        { name: 'Nadja', exercises: 4 },
      ]),
    ).toBe('Für Enrico und Nadja · je 4 Übungen, eigene Werte');
    expect(
      nextTimeSummary([
        { name: 'Enrico', exercises: 4 },
        { name: 'Nadja', exercises: 3 },
      ]),
    ).toBe('Für Enrico (4 Übungen) und Nadja (3 Übungen) · eigene Werte');
    expect(
      nextTimeSummary([
        { name: 'Enrico', exercises: 0 },
        { name: 'Nadja', exercises: 0 },
      ]),
    ).toBe('Für Enrico und Nadja · ohne Übungen');
  });
});

describe('a training together at its Termin (spec 0201, REQ-008)', () => {
  const names = { [ENRICO]: 'Enrico', [NADJA]: 'Nadja' };
  const today = '2026-12-23';

  it('AC-022: both people in one row, mine first', () => {
    const hers = workout(2, { memberId: NADJA, name: 'Push', status: 'done' });
    const mine = workout(1, { name: 'Push', status: 'done', groupId: hers.id });
    const rows = togetherRows([hers, mine], [hers, mine], ENRICO, [ENRICO, NADJA]);
    expect(rows).toHaveLength(1);
    expect(togetherAtEntryLabel(rows[0]!, names, [], today, true)).toBe(
      'Enrico + Nadja · Push · heute',
    );
  });

  it('AC-023: a training alone keeps its line, with „gemeinsam“ when its partner is elsewhere', () => {
    const hers = workout(2, { memberId: NADJA, name: 'Push', status: 'planned' });
    const [row] = togetherRows([hers], [hers], ENRICO, [ENRICO, NADJA]);
    expect(togetherAtEntryLabel(row!, names, [], today, false)).toBe('Nadja · Push · heute');
    expect(togetherAtEntryLabel(row!, names, [], today, true)).toBe(
      'Nadja · Push · heute · gemeinsam',
    );
  });
});

describe('„Zuletzt“ beside the plan (spec 0201, REQ-011)', () => {
  const planned = { id: 's1', reps: 8, weightKg: 60 };
  const last = { id: 'l1', reps: 8, weightKg: 65, doneAt: '2026-12-22T18:00:00.000Z' };

  it('AC-027: a plan cell shows the plan and „Zuletzt 8 × 65“', () => {
    const view = setCellView(planned, 'weight_reps', { mode: 'training', before: last });
    expect(view).toMatchObject({ value: '8 × 60', caption: 'Plan', hint: 'Zuletzt 8 × 65' });
    expect(view.spoken).toBe('offen, Plan 8 × 60 kg, zuletzt 8 × 65 kg');
    expect(setCellView(planned, 'weight_reps', { mode: 'plan', before: last }).hint).toBe(
      'Zuletzt 8 × 65',
    );
  });

  it('AC-028: a tap takes the plan, not the last values', () => {
    const view = setCellView(planned, 'weight_reps', { mode: 'training', before: last });
    expect(view.tap).toBe('take');
    expect(view.takes).toBeUndefined();
  });

  it('AC-029: the same values as last time stand once', () => {
    const same = { ...last, weightKg: 60 };
    expect(setCellView(planned, 'weight_reps', { mode: 'training', before: same }).hint).toBe(
      undefined,
    );
    expect(setCellView(planned, 'weight_reps', { mode: 'training' }).hint).toBeUndefined();
  });

  it('AC-027: the sheet offers „Zuletzt … übernehmen“ beside the plan', () => {
    const exercise = { sets: [planned] };
    expect(setSheetLastReference(exercise, planned, 'weight_reps', last)).toEqual({
      label: 'Zuletzt',
      values: { reps: 8, weightKg: 65 },
      text: '8 × 65 kg',
    });
    expect(
      setSheetLastReference(exercise, planned, 'weight_reps', { ...last, weightKg: 60 }),
    ).toBeUndefined();
    // Without a plan the first line is „Zuletzt“ already.
    expect(setSheetLastReference(exercise, { id: 's2' }, 'weight_reps', last)).toBeUndefined();
  });
});

describe('REQ-005: the open set sheet follows the partner (SA11-12)', () => {
  const opened = { reps: '', weightKg: '' };
  it('AC-013: untouched fields show what Nadja saved, no hint', () => {
    expect(
      followSetSheet({ base: opened, typed: opened, incoming: { reps: '10', weightKg: '25' } }),
    ).toEqual({ texts: { reps: '10', weightKg: '25' }, clash: false });
  });

  it('AC-014: a typed field stays mine and says that hers came in', () => {
    expect(
      followSetSheet({
        base: opened,
        typed: { reps: '12', weightKg: '' },
        incoming: { reps: '10', weightKg: '25' },
      }),
    ).toEqual({ texts: { reps: '12', weightKg: '25' }, clash: true });
  });

  it('AC-014: typed what she saved: no clash', () => {
    expect(
      followSetSheet({
        base: opened,
        typed: { reps: '10', weightKg: '' },
        incoming: { reps: '10', weightKg: '25' },
      }),
    ).toEqual({ texts: { reps: '10', weightKg: '25' }, clash: false });
  });

  it('nothing changed on the server: the typed texts stay as they are', () => {
    const typed = { reps: '12', weightKg: '' };
    expect(followSetSheet({ base: opened, typed, incoming: opened })).toEqual({
      texts: typed,
      clash: false,
    });
  });
});
