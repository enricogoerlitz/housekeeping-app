import { describe, expect, it } from 'vitest';

import {
  slotSideFor,
  addEntryChanged,
  addEntryDate,
  addEntryReducer,
  addEntryRequest,
  addEntryStepKey,
  duplicateEntryState,
  initialAddEntryState,
  parkedEntries,
  parkedMoveTarget,
  type AddEntryAction,
  type AddEntryState,
  type AddEntryTarget,
} from './add-entry';
import { articlesById, bolognese, enrico, mangoCurry, nadja } from './test-fixtures';
import type { Activity, MealPlanEntry, Restaurant } from './types';

const SLOT_LUNCH = 'slot-mittag';
const SLOT_DINNER = 'slot-abend';
const DAY = '2026-11-27';
const members = [enrico, nadja];
const context = { members, articlesById };
const everyone = [enrico.id, nadja.id];

const enzo: Restaurant = {
  id: 'rest-enzo',
  name: 'Trattoria Da Enzo',
  tags: [],
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-10-01T12:00:00.000Z',
};
const bouldern: Activity = {
  id: 'act-bouldern',
  name: 'Bouldern',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-10-01T12:00:00.000Z',
  remembered: true,
};
const lasagne: MealPlanEntry = {
  id: 'entry-lasagne',
  date: '2026-11-25',
  slotId: SLOT_DINNER,
  kind: 'recipe',
  recipeId: bolognese.id,
  eaterIds: everyone,
  guests: 0,
  portions: 2,
  variants: [],
  sort: 0,
};

const start = (target: AddEntryTarget = { date: DAY, slotId: SLOT_DINNER }) =>
  initialAddEntryState(target, { servings: 4 });
const run = (state: AddEntryState, ...actions: AddEntryAction[]) =>
  actions.reduce(addEntryReducer, state);

describe('addEntryReducer: the Tageszeit for breakfast (iPhone click-through, I-16)', () => {
  const SLOT_MORNING = 'slot-vormittag';
  const breakfast = {
    ...mangoCurry,
    id: 'r-brot',
    title: 'Avocado-Ei-Brot',
    course: 'breakfast' as const,
  };
  const choose = (recipe: typeof mangoCurry) => ({
    type: 'choose' as const,
    choice: { kind: 'recipe' as const, recipe },
    eaterIds: everyone,
    context,
    firstSlotId: SLOT_MORNING,
  });

  it('added to a day as a whole, a breakfast recipe starts in the first Tageszeit', () => {
    const state = run(
      start({ date: DAY, slotId: SLOT_DINNER, slotChosen: false }),
      choose(breakfast),
    );
    expect(state.slotId).toBe(SLOT_MORNING);
  });

  it('any other recipe keeps the last one ("Abend")', () => {
    const state = run(
      start({ date: DAY, slotId: SLOT_DINNER, slotChosen: false }),
      choose(mangoCurry),
    );
    expect(state.slotId).toBe(SLOT_DINNER);
  });

  it('a Tageszeit the user tapped ("+" in the Mittag row) stays, also for breakfast', () => {
    const state = run(start({ date: DAY, slotId: SLOT_LUNCH }), choose(breakfast));
    expect(state.slotId).toBe(SLOT_LUNCH);
  });
});

describe('slotSideFor (iPhone click-through, I-16)', () => {
  it('breakfast opens with the first Tageszeit, everything else with the last', () => {
    expect(slotSideFor('breakfast')).toBe('first');
    expect(slotSideFor('main')).toBe('last');
    expect(slotSideFor(undefined)).toBe('last');
  });
});

describe('addEntryReducer (spec 0031, REQ-023)', () => {
  it('AC-056: a restaurant chosen after a recipe carries no portions, time or Tageszeit of it', () => {
    const state = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'recipe', recipe: mangoCurry },
        eaterIds: everyone,
        context,
      },
      {
        type: 'setPortions',
        portions: { eaterIds: everyone, guests: 0, portions: 5, variants: [] },
      },
      { type: 'chooseSlot', slotId: SLOT_LUNCH },
      { type: 'setCook', cookId: nadja.id },
      { type: 'setGuests', guests: 2, context },
      { type: 'backToSearch' },
      {
        type: 'choose',
        choice: { kind: 'restaurant', restaurant: enzo },
        eaterIds: everyone,
        context,
      },
    );
    expect(state.choice).toEqual({ kind: 'restaurant', restaurant: enzo });
    expect(state.portions).toEqual({ eaterIds: everyone, guests: 0, portions: 2, variants: [] });
    expect(state.slotId).toBe(SLOT_DINNER);
    expect(state.cookId).toBeUndefined();
    expect(state.startsAt).toBeUndefined();
  });

  it('AC-056: a time set for a restaurant does not stay for the recipe chosen next', () => {
    const state = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'restaurant', restaurant: enzo },
        eaterIds: everyone,
        context,
      },
      { type: 'setStartsAt', startsAt: '19:30' },
      { type: 'backToSearch' },
      {
        type: 'choose',
        choice: { kind: 'recipe', recipe: mangoCurry },
        eaterIds: everyone,
        context,
      },
    );
    expect(state.startsAt).toBeUndefined();
    expect(state.portions.variants).toEqual([
      { variantId: 'v-tofu', portions: 1 },
      { variantId: 'v-haehnchen', portions: 1 },
    ]);
  });

  it('a day added as a whole keeps "without Tageszeit" until one is chosen', () => {
    const state = start({ date: DAY, slotId: SLOT_DINNER, slotChosen: false });
    expect(state.slotChosen).toBe(false);
    const chosen = run(
      state,
      { type: 'choose', choice: { kind: 'text' }, eaterIds: everyone, context },
      { type: 'chooseSlot', slotId: SLOT_LUNCH },
    );
    expect(chosen.slotChosen).toBe(true);
    expect(
      run(
        chosen,
        { type: 'backToSearch' },
        { type: 'choose', choice: { kind: 'text' }, eaterIds: everyone, context },
      ).slotChosen,
    ).toBe(false);
  });

  it('free text starts with what was searched for', () => {
    const state = run(
      start(),
      { type: 'setQuery', query: '  Essen bei Oma ' },
      { type: 'choose', choice: { kind: 'text' }, eaterIds: everyone, context },
    );
    expect(state.text).toBe('Essen bei Oma');
  });

  it('"Neu" starts with the searched name, a title typed before stays', () => {
    const state = run(
      start(),
      { type: 'setQuery', query: 'Paella ' },
      { type: 'startCreating', kind: 'recipe' },
    );
    expect(state.creating).toBe('recipe');
    expect(state.newTitle).toBe('Paella');
    const again = run(
      state,
      { type: 'stopCreating' },
      { type: 'setQuery', query: 'Pizza' },
      { type: 'startCreating', kind: 'collection' },
    );
    expect(again.newTitle).toBe('Paella');
  });

  it('"Ohne Tag vormerken" plans without a day and back', () => {
    const later = run(start(), { type: 'toggleLater' });
    expect(addEntryDate(later)).toBeNull();
    expect(addEntryDate(run(later, { type: 'toggleLater' }))).toBe(DAY);
    expect(start({ date: null, slotId: SLOT_DINNER }).later).toBe(true);
  });

  it('save with empty free text shows "Bitte etwas eintragen"', () => {
    const state = run(
      start(),
      { type: 'choose', choice: { kind: 'text' }, eaterIds: everyone, context },
      { type: 'save' },
    );
    expect(state.error).toBe('Bitte etwas eintragen');
    expect(addEntryRequest(state, everyone)).toBeUndefined();
    expect(run(state, { type: 'setText', text: 'Pizza' }).error).toBeUndefined();
  });

  it('a preset activity is chosen from the start', () => {
    const state = initialAddEntryState(
      { date: DAY, slotId: SLOT_DINNER },
      { servings: 4, activity: bouldern },
    );
    expect(state.choice).toEqual({ kind: 'activity', activity: bouldern });
  });
});

describe('addEntryRequest (spec 0031, REQ-023)', () => {
  it('a recipe goes with eaters, guests, cook, portions and the Zusatz in its title', () => {
    const state = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'recipe', recipe: mangoCurry },
        eaterIds: everyone,
        context,
      },
      { type: 'setCook', cookId: enrico.id },
      { type: 'setNote', note: 'doppelte Menge' },
    );
    expect(addEntryRequest(state, everyone)).toEqual({
      title: 'Mango-Curry (doppelte Menge)',
      input: {
        date: DAY,
        slotId: SLOT_DINNER,
        kind: 'recipe',
        recipeId: mangoCurry.id,
        eaterIds: everyone,
        guests: 0,
        cookId: enrico.id,
        portions: 2,
        variants: [
          { variantId: 'v-tofu', portions: 1 },
          { variantId: 'v-haehnchen', portions: 1 },
        ],
        note: 'doppelte Menge',
      },
    });
  });

  it('a restaurant takes its time, an activity who is "dabei" (spec 0041, AC-014)', () => {
    const restaurant = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'restaurant', restaurant: enzo },
        eaterIds: [enrico.id],
        context,
      },
      { type: 'setStartsAt', startsAt: '19:30' },
    );
    expect(addEntryRequest(restaurant, everyone)?.input).toMatchObject({
      kind: 'restaurant',
      restaurantId: enzo.id,
      eaterIds: [enrico.id],
      startsAt: '19:30',
    });
    const activity = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'activity', activity: bouldern },
        eaterIds: everyone,
        context,
      },
      { type: 'setEaters', eaterIds: [enrico.id], context },
      { type: 'setGuests', guests: 2, context },
    );
    expect(addEntryRequest(activity, everyone)?.input).toMatchObject({
      kind: 'activity',
      activityId: bouldern.id,
      eaterIds: [enrico.id],
      guests: 2,
    });
  });

  it('a time is only sent for restaurants and activities', () => {
    const state = run(
      start(),
      { type: 'choose', choice: { kind: 'text' }, eaterIds: everyone, context },
      { type: 'setStartsAt', startsAt: '12:00' },
      { type: 'setText', text: ' Essen bei Oma ' },
    );
    const request = addEntryRequest(state, everyone);
    expect(request?.input).not.toHaveProperty('startsAt');
    expect(request).toMatchObject({ title: 'Essen bei Oma', input: { text: 'Essen bei Oma' } });
  });

  it('spec 0071 AC-007: the Notiz goes along, not into the title; an empty one is left out', () => {
    const chosen = run(start(), {
      type: 'choose',
      choice: { kind: 'activity', activity: bouldern },
      eaterIds: everyone,
      context,
    });
    const state = run(chosen, { type: 'setNotes', notes: 'Schuhe leihen' });
    const request = addEntryRequest(state, everyone);
    expect(request?.title).toBe('Bouldern');
    expect(request?.input.notes).toBe('Schuhe leihen');
    expect(addEntryRequest(chosen, everyone)?.input).not.toHaveProperty('notes');
  });

  it('leftovers go on the day with a portion per person, titled without Zusatz', () => {
    const state = run(start(), {
      type: 'choose',
      choice: { kind: 'leftovers', source: lasagne, title: 'Reste von Lasagne (Mi)' },
      eaterIds: everyone,
      context,
    });
    expect(addEntryRequest(state, everyone)).toEqual({
      title: 'Reste von Lasagne (Mi)',
      input: {
        date: DAY,
        slotId: SLOT_DINNER,
        kind: 'leftovers',
        recipeId: bolognese.id,
        leftoversOfEntryId: lasagne.id,
        eaterIds: everyone,
        portions: 2,
        variants: [],
        note: '',
      },
    });
  });

  it('nothing to send without a choice', () => {
    expect(addEntryRequest(start(), everyone)).toBeUndefined();
  });
});

describe('spec 0096: "bis" and "Duplizieren"', () => {
  it('AC-001: "bis" goes along with the time for an activity, never for a recipe', () => {
    const activity = run(
      start(),
      {
        type: 'choose',
        choice: { kind: 'activity', activity: bouldern },
        eaterIds: everyone,
        context,
      },
      { type: 'setStartsAt', startsAt: '10:00' },
      { type: 'setEndsAt', endsAt: '12:00' },
    );
    expect(addEntryRequest(activity, everyone)?.input).toMatchObject({
      startsAt: '10:00',
      endsAt: '12:00',
    });
    const recipe = run(activity, {
      type: 'choose',
      choice: { kind: 'recipe', recipe: bolognese },
      eaterIds: everyone,
      context,
    });
    expect(recipe.endsAt).toBeUndefined();
    expect(addEntryRequest({ ...recipe, endsAt: '12:00' }, everyone)?.input.endsAt).toBeUndefined();
  });

  it('AC-011: "Duplizieren" opens with the entry\'s day, Tageszeit, times, texts, people and cook', () => {
    const entry: MealPlanEntry = {
      id: 'entry-bouldern',
      date: '2026-11-25',
      slotId: SLOT_LUNCH,
      kind: 'activity',
      activityId: bouldern.id,
      note: 'Halle Nord',
      notes: '**Kreide** mitnehmen',
      startsAt: '10:00',
      endsAt: '12:00',
      eaterIds: [enrico.id],
      guests: 2,
      portions: 0,
      variants: [],
      cookId: nadja.id,
      sort: 0,
    };
    const state = duplicateEntryState(
      entry,
      { kind: 'activity', activity: bouldern },
      {
        servings: 4,
        portions: { eaterIds: [enrico.id], guests: 2, portions: 0, variants: [] },
      },
    );
    expect(state).toMatchObject({
      choice: { kind: 'activity', activity: bouldern },
      day: '2026-11-25',
      slotId: SLOT_LUNCH,
      slotChosen: true,
      later: false,
      note: 'Halle Nord',
      notes: '**Kreide** mitnehmen',
      startsAt: '10:00',
      endsAt: '12:00',
      cookId: nadja.id,
      portions: { eaterIds: [enrico.id], guests: 2 },
    });
    expect(addEntryRequest(state, everyone)?.input).toMatchObject({
      date: '2026-11-25',
      slotId: SLOT_LUNCH,
      kind: 'activity',
      activityId: bouldern.id,
      startsAt: '10:00',
      endsAt: '12:00',
      notes: '**Kreide** mitnehmen',
      eaterIds: [enrico.id],
      guests: 2,
    });
  });

  it('AC-012: in the duplicate another day is chosen; free text keeps its text, "vorgemerkt" stays so', () => {
    const text: MealPlanEntry = {
      ...lasagne,
      kind: 'text',
      recipeId: undefined,
      text: 'Essen bei Oma',
      date: null,
    };
    const state = duplicateEntryState(
      text,
      { kind: 'text' },
      {
        servings: 4,
        portions: { eaterIds: everyone, guests: 0, portions: 2, variants: [] },
      },
    );
    expect(state).toMatchObject({ text: 'Essen bei Oma', later: true, day: null });
    const moved = run(
      duplicateEntryState(
        lasagne,
        { kind: 'recipe', recipe: bolognese },
        {
          servings: 4,
          portions: { eaterIds: everyone, guests: 0, portions: 2, variants: [] },
        },
      ),
      { type: 'setDay', day: '2026-11-27' },
    );
    expect(addEntryRequest(moved, everyone)?.input).toMatchObject({
      date: '2026-11-27',
      kind: 'recipe',
      recipeId: bolognese.id,
      portions: 2,
    });
  });
});

describe('spec 0076 REQ-015: "Vorgemerkt" in "Hinzufügen"', () => {
  const parked = (id: string, kind: MealPlanEntry['kind'], sort: number): MealPlanEntry => ({
    ...lasagne,
    id,
    kind,
    date: null,
    sort,
  });

  it('AC-054: lists the entries without a day in the order of the calendar\'s "Vorgemerkt"', () => {
    const dish = parked('later-dish', 'recipe', 0);
    const trip = { ...parked('later-trip', 'activity', 1), activityId: bouldern.id };
    expect(parkedEntries([lasagne, dish, trip]).map((entry) => entry.id)).toEqual([
      'later-trip',
      'later-dish',
    ]);
  });

  it('AC-054: a tap moves it to the day and Tageszeit of the window', () => {
    expect(parkedMoveTarget({ date: DAY, slotId: SLOT_LUNCH })).toEqual({
      kind: 'slot',
      date: DAY,
      slotId: SLOT_LUNCH,
    });
  });

  it('AC-054: added to a whole day, it keeps its own Tageszeit like dragging onto a day', () => {
    expect(parkedMoveTarget({ date: DAY, slotId: SLOT_DINNER, slotChosen: false })).toEqual({
      kind: 'day',
      date: DAY,
    });
  });

  it('AC-055: nothing to offer while the window itself plans "Vormerken"', () => {
    expect(parkedMoveTarget({ date: null, slotId: SLOT_DINNER })).toBeUndefined();
  });
});

describe('addEntryChanged (spec 0174, REQ-001)', () => {
  const opened = initialAddEntryState({ date: DAY, slotId: SLOT_DINNER }, { servings: 4 });
  const chosen = addEntryReducer(opened, {
    type: 'choose',
    choice: { kind: 'recipe', recipe: mangoCurry },
    eaterIds: everyone,
    context,
  });

  it('AC-011: only searched or only chosen, nothing counts', () => {
    expect(addEntryChanged({ ...opened, query: 'Curry' }, opened)).toBe(false);
    expect(addEntryChanged(chosen, opened)).toBe(false);
  });

  it('AC-011: a guest counts', () => {
    const guest = addEntryReducer(chosen, { type: 'setGuests', guests: 1, context });
    expect(addEntryChanged(guest, opened)).toBe(true);
  });

  it('AC-006: a typed Zusatz, a note, free text or a time counts', () => {
    expect(addEntryChanged({ ...chosen, note: 'R6b Halle' }, opened)).toBe(true);
    expect(addEntryChanged({ ...chosen, notes: 'Schirm mit' }, opened)).toBe(true);
    expect(addEntryChanged({ ...opened, text: 'Pizza' }, opened)).toBe(true);
    expect(addEntryChanged({ ...opened, newTitle: 'Neues Curry' }, opened)).toBe(true);
    expect(addEntryChanged({ ...chosen, startsAt: '18:00' }, opened)).toBe(true);
  });

  it('AC-011: a duplicated entry counts only what changed since it opened', () => {
    const copy = { ...chosen, note: 'Geburtstag' };
    expect(addEntryChanged(copy, copy)).toBe(false);
    expect(addEntryChanged({ ...copy, note: 'Feier' }, copy)).toBe(true);
  });
});

describe('addEntryStepKey (spec 0180, REQ-008)', () => {
  it('AC-014: "Anlegen" of a new activity leads to another step, which starts at the top (E8-10)', () => {
    const creating = run(start(), { type: 'startCreating', kind: 'activity' });
    const planned = {
      ...creating,
      creating: undefined,
      choice: { kind: 'activity' as const, activity: { id: 'a1' } as Activity },
    };
    expect(addEntryStepKey(start())).toBe('search');
    expect(addEntryStepKey(creating)).toBe('create:activity');
    expect(addEntryStepKey(planned)).toBe('activity:a1');
    expect(new Set([start(), creating, planned].map(addEntryStepKey)).size).toBe(3);
  });

  it('AC-014: typing in the same step keeps its place', () => {
    const planned = {
      ...start(),
      choice: { kind: 'activity' as const, activity: { id: 'a1' } as Activity },
    };
    expect(addEntryStepKey({ ...planned, note: 'R8b Halle' })).toBe(addEntryStepKey(planned));
    expect(addEntryStepKey({ ...planned, choice: { kind: 'text' } })).toBe('text');
  });
});
