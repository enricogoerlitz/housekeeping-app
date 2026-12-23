import { describe, expect, it } from 'vitest';

import { addEntryRequest, addEntrySeriesInput } from './add-entry';
import {
  CALENDAR_FORM_FIELDS,
  SERIES_FORM_FIELDS,
  calendarDraftSeed,
  draftDayDetail,
  draftEntryWrite,
  draftPlaceChoice,
  draftProblemLine,
  draftRow,
  resolveCardDrafts,
  type DraftSeedData,
} from './agent-draft-seed';
import { CalendarEntryDraftSchema, parseDrafts } from './agent-drafts';
import { articlesById, enrico, mangoCurry, nadja } from './test-fixtures';
import type { Activity } from './types';

const db: Activity = {
  id: 'act-db',
  name: 'DB Fahrt',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-10-01T12:00:00.000Z',
  remembered: true,
};
const bouldern: Activity = { ...db, id: 'act-bouldern', name: 'Bouldern' };
const data: DraftSeedData = {
  recipes: [mangoCurry],
  restaurants: [],
  activities: [db, bouldern],
  members: [enrico, nadja],
  slots: [
    { id: 'slot-morgen', name: 'Morgens', sort: 0 },
    { id: 'slot-mittag', name: 'Mittag', sort: 1 },
    { id: 'slot-abend', name: 'Abend', sort: 2 },
  ],
  context: { members: [enrico, nadja], articlesById },
  atHome: [enrico.id, nadja.id],
  servings: 4,
};

const entry = (fields: Record<string, unknown>) => ({
  form: 'calendar_entry',
  ref: null,
  activity: null,
  restaurant: null,
  calendar_entry: {
    target: { kind: 'activity', name: 'DB Fahrt', id: null, ref: null },
    date: '2026-12-11',
    slot: null,
    starts_at: '07:10',
    ends_at: '11:40',
    note: null,
    notes: null,
    people: [],
    guests: null,
    cook: null,
    repeat: null,
    ...fields,
  },
});
const drafts = (...items: unknown[]) =>
  parseDrafts(JSON.stringify({ title: null, drafts: items })).drafts;
const one = (...items: unknown[]) => resolveCardDrafts(drafts(...items), data)[0]!;

describe('the dialog with the draft (spec 0123, REQ-005)', () => {
  it('AC-019: the draft fills the second step; "Einplanen" adds exactly this entry', () => {
    const resolved = one(
      entry({ notes: 'Wagen 12, Platz 15', people: ['Nadja'], note: 'ICE 845' }),
    );
    const seed = calendarDraftSeed(resolved, data);
    expect(seed.state.choice).toEqual({ kind: 'activity', activity: db });
    expect(seed.problems).toEqual([]);
    expect(addEntryRequest(seed.state, data.atHome)?.input).toEqual({
      date: '2026-12-11',
      // Without a Tageszeit the time decides: before 11 the first.
      slotId: 'slot-morgen',
      kind: 'activity',
      activityId: 'act-db',
      eaterIds: [nadja.id],
      guests: 0,
      note: 'ICE 845',
      notes: 'Wagen 12, Platz 15',
      startsAt: '07:10',
      endsAt: '11:40',
    });
  });

  it('AC-020: a new activity starts with "Neu" and its name and address; then the values come in', () => {
    const resolved = one(
      {
        form: 'activity',
        ref: 'a1',
        calendar_entry: null,
        restaurant: null,
        activity: { name: 'Zugfahrt Köln', address: 'Köln Hbf', description: null },
      },
      entry({ target: { kind: 'activity', name: null, id: null, ref: 'a1' }, notes: 'Gleis 7' }),
    );
    const seed = calendarDraftSeed(resolved, data);
    expect(seed.state.choice).toBeUndefined();
    expect(seed.create).toEqual({ kind: 'activity', name: 'Zugfahrt Köln', address: 'Köln Hbf' });
    expect(seed.state.creating).toBe('activity');
    // Once created and chosen, the values of the draft go into the second step.
    const created = draftPlaceChoice('activity', 'act-new', seed.create!);
    const write = draftEntryWrite(calendarDraftSeed(resolved, data, created), data.atHome);
    expect(write).toMatchObject({
      kind: 'entry',
      input: { activityId: 'act-new', startsAt: '07:10', endsAt: '11:40', notes: 'Gleis 7' },
    });
  });

  it('AC-021: "jeden Di 18–20 Uhr ab 15.12." is weekly on Tuesday; the series keeps the Notiz', () => {
    const resolved = one(
      entry({
        target: { kind: 'activity', name: 'Bouldern', id: null, ref: null },
        date: '2026-12-15',
        starts_at: '18:00',
        ends_at: '20:00',
        notes: 'Kletterschuhe mitnehmen',
        repeat: { kind: 'weekly', every: null, weekdays: [], until: null },
      }),
    );
    const seed = calendarDraftSeed(resolved, data);
    expect(seed.repeat).toMatchObject({ kind: 'weekly', every: 1, weekdays: [2] });
    expect(draftEntryWrite(seed, data.atHome)).toEqual({
      kind: 'series',
      title: 'Bouldern',
      input: {
        activityId: 'act-bouldern',
        rule: { type: 'weekly', every: 1, weekdays: [2] },
        startsOn: '2026-12-15',
        slotId: 'slot-abend',
        startsAt: '18:00',
        endsAt: '20:00',
        note: '',
        notes: 'Kletterschuhe mitnehmen',
        eaterIds: [enrico.id, nadja.id],
        guests: 0,
      },
    });
  });

  it('an open recipe or several candidates open the search with the name; the problems come along', () => {
    const resolved = one(
      entry({ target: { kind: 'recipe', name: 'Curry', id: null, ref: null }, starts_at: null }),
    );
    const seed = calendarDraftSeed(resolved, data);
    expect(seed.state.choice).toBeUndefined();
    expect(seed.state.query).toBe('Curry');
    expect(draftEntryWrite(seed, data.atHome)).toBeUndefined();
    // A chip of the card picks the candidate (AC-017).
    const picked = resolveCardDrafts(
      drafts(entry({ target: { kind: 'recipe', name: 'Curry', id: null, ref: null } })),
      data,
      {
        1: 'Mango-Curry',
      },
    )[0]!;
    expect(picked.target).toMatchObject({ status: 'linked', name: 'Mango-Curry' });
    expect(calendarDraftSeed(picked, data).state.choice).toEqual({
      kind: 'recipe',
      recipe: mangoCurry,
    });
  });

  it('a free text is planned with everyone at home and the person who cooks only for recipes', () => {
    const resolved = one(
      entry({
        target: { kind: 'text', name: 'Kino', id: null, ref: null },
        date: null,
        starts_at: null,
        ends_at: null,
        slot: 'Abend',
      }),
    );
    expect(draftEntryWrite(calendarDraftSeed(resolved, data), data.atHome)).toEqual({
      kind: 'entry',
      title: 'Kino',
      input: {
        date: null,
        slotId: 'slot-abend',
        kind: 'text',
        text: 'Kino',
        eaterIds: data.atHome,
        note: '',
      },
    });
    const curry = one(
      entry({
        target: { kind: 'recipe', name: 'Mango-Curry', id: null, ref: null },
        starts_at: null,
        ends_at: null,
        cook: 'Nadja',
        guests: 2,
      }),
    );
    const write = draftEntryWrite(calendarDraftSeed(curry, data), data.atHome);
    expect(write).toMatchObject({
      kind: 'entry',
      input: { recipeId: mangoCurry.id, cookId: nadja.id, guests: 2, eaterIds: data.atHome },
    });
  });
});

describe('the problems in the card and the window (spec 0123, REQ-004)', () => {
  it('AC-014: a row shows the target, day and times and whether it is linked', () => {
    // Spec 0204, AC-009 (K12-05): a found target needs no word; „verknüpft“ was technical.
    expect(draftRow(one(entry({})))).toEqual({
      title: 'DB Fahrt',
      detail: 'Fr 11.12. · 07:10–11:40',
      status: '',
      creates: false,
    });
    const weekly = one(
      entry({
        target: { kind: 'activity', name: 'Yoga', id: null, ref: null },
        date: '2026-12-15',
        starts_at: null,
        ends_at: null,
        repeat: { kind: 'weekly', every: null, weekdays: [], until: null },
      }),
    );
    expect(draftRow(weekly)).toEqual({
      title: 'Yoga',
      detail: 'Di 15.12. · Abend · wöchentlich Di',
      status: 'neu',
      creates: true,
    });
  });

  it('AC-026: a row names what "übernehmen" saves beyond day and time: Zusatz, Notiz, new address', () => {
    expect(draftRow(one(entry({ note: 'ICE 600', notes: 'Wagen 3,\nReihe 12' }))).saves).toBe(
      'Zusatz „ICE 600“ · Notiz „Wagen 3, Reihe 12“',
    );
    const long = draftRow(one(entry({ notes: 'x'.repeat(200) }))).saves ?? '';
    expect(long).toBe(`Notiz „${'x'.repeat(79)}…“`);
    const created = draftRow(
      one(
        {
          form: 'activity',
          ref: 'a1',
          calendar_entry: null,
          restaurant: null,
          activity: { name: 'Zugfahrt Köln', address: 'Köln Hbf', description: 'Mit dem RE' },
        },
        entry({ target: { kind: 'activity', name: null, id: null, ref: 'a1' } }),
      ),
    );
    expect(created.saves).toBe('Adresse „Köln Hbf“ · Beschreibung „Mit dem RE“');
    expect(draftRow(one(entry({}))).saves).toBeUndefined();
  });

  it('AC-016: a too long Zusatz reads "Zusatz zu lang: 330 Zeichen, höchstens 120"', () => {
    const resolved = one(entry({ note: 'x'.repeat(330), people: ['Paula'] }));
    expect(resolved.ready).toBe(false);
    expect(resolved.problems.map(draftProblemLine)).toEqual([
      'Zusatz zu lang: 330 Zeichen, höchstens 120',
      'Personen „Paula“: kein Mitglied heißt so',
    ]);
  });
});

describe('the model of the dialog (spec 0123, AC-004)', () => {
  it('AC-004: every field of "Einplanen" and of a series is in the draft or left out with a reason', () => {
    const shape = Object.keys(CalendarEntryDraftSchema.shape);
    for (const map of [CALENDAR_FORM_FIELDS, SERIES_FORM_FIELDS])
      for (const [field, draft] of Object.entries(map)) {
        if (typeof draft === 'string') expect(shape, field).toContain(draft);
        else expect(draft.omitted.length, field).toBeGreaterThan(10);
      }
  });

  it('a series without a target or rule is no series', () => {
    expect(
      addEntrySeriesInput(
        {
          title: 'Kino',
          input: { date: '2026-12-15', slotId: 's', kind: 'text', note: '', eaterIds: [] },
        },
        { type: 'yearly' },
        '2026-12-15',
        undefined,
      ),
    ).toBeUndefined();
  });
});

describe('a row names people, guests and cook (spec 0127, Risiken)', () => {
  it('AC-026: people and guests are in the saves line', () => {
    expect(draftRow(one(entry({ people: ['Nadja'], guests: 6 }))).saves).toBe(
      'Personen: Nadja · 6 Gäste',
    );
  });
  it('AC-026: the cook of a recipe is in the saves line', () => {
    const curry = entry({
      target: { kind: 'recipe', name: 'Mango-Curry', id: null, ref: null },
      cook: 'Nadja',
    });
    expect(draftRow(one(curry)).saves).toBe('Wer kocht: Nadja');
  });
});

describe('the row after the dialog saved it (spec 0193, REQ-009)', () => {
  it('AC-016: the day it was saved on, as the card names a day', () => {
    expect(draftDayDetail({ date: '2026-12-25', slotName: 'Abend' })).toBe('Fr 25.12. · Abend');
    expect(draftDayDetail({ date: '2026-12-25', startsAt: '18:00', endsAt: '20:00' })).toBe(
      'Fr 25.12. · 18:00–20:00',
    );
    expect(draftDayDetail({ date: null, slotName: 'Abend' })).toBe('vorgemerkt · Abend');
  });
});
