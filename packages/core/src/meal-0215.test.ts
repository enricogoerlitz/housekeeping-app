// Spec 0215 (Review 14: Alltag): what deleting, removing, planning and travelling say about the
// rest of the meal plan.
import { describe, expect, it } from 'vitest';

import { addEntryReducer, initialAddEntryState } from './add-entry';
import { tripSavedText } from './chore-reasons';
import type { ChoreAway } from './chore-schedule';
import {
  freeSlotFor,
  leftoversGoingWith,
  leftoversGoText,
  mealClashHint,
  tripCooks,
} from './plan-consequences';
import { tripStandIns } from './household-row';
import { recipeDeletionCounts, recipeDeletionQuestion } from './recipe-deletion';
import { originLine, withOriginDates } from './shopping-list';
import { enrico, nadja, trip } from './test-fixtures';
import type { Chore, MealPlanEntry, ShoppingItem } from './types';

const today = '2026-12-23';

function entry(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: today,
    slotId: 'abend',
    kind: 'recipe',
    recipeId: 'nudeln',
    eaterIds: [enrico.id, nadja.id],
    guests: 0,
    portions: 2,
    variants: [],
    cookId: enrico.id,
    sort: 1,
    ...partial,
  };
}

describe('L14-03: the question before deleting a recipe names what it does', () => {
  it('spec 0215, AC-020 (L14-03): entries that go, entries kept as text, stars and comments', () => {
    expect(recipeDeletionQuestion({ removed: 1, kept: 2, ratings: 1, comments: 1 })).toBe(
      '1 geplanter Eintrag entfällt. 2 Einträge bis heute bleiben als Text im Kalender. 1 Bewertung und 1 Kommentar werden gelöscht.',
    );
    expect(recipeDeletionQuestion({ removed: 2, kept: 1, ratings: 2, comments: 0 })).toBe(
      '2 geplante Einträge entfallen. 1 Eintrag bis heute bleibt als Text im Kalender. 2 Bewertungen werden gelöscht.',
    );
    expect(recipeDeletionQuestion({ removed: 0, kept: 0, ratings: 0, comments: 3 })).toBe(
      '3 Kommentare werden gelöscht.',
    );
    expect(recipeDeletionQuestion({ removed: 0, kept: 0, ratings: 1, comments: 0 })).toBe(
      '1 Bewertung wird gelöscht.',
    );
    expect(recipeDeletionQuestion({ removed: 0, kept: 0, ratings: 0, comments: 1 })).toBe(
      '1 Kommentar wird gelöscht.',
    );
  });

  it('spec 0215, AC-020: counted from the plan, the stars and the comments at the recipe', () => {
    const counts = recipeDeletionCounts({
      recipe: { id: 'nudeln', title: 'Nudeln', ratings: { [enrico.id]: 4 } },
      entries: [
        entry({ id: 'heute' }),
        entry({ id: 'mo', date: '2026-12-28' }),
        entry({ id: 'other', recipeId: 'curry' }),
      ],
      today,
      collectionRecipes: [],
      comments: [
        {
          id: 'c1',
          recipeId: 'nudeln',
          authorId: enrico.id,
          text: 'salzig',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'c2',
          recipeId: 'curry',
          authorId: enrico.id,
          text: 'gut',
          createdAt: '',
          updatedAt: '',
        },
      ],
    });
    expect(counts).toEqual({ removed: 1, kept: 1, ratings: 1, comments: 1 });
  });

  it('spec 0215, AC-020: a recipe never planned, rated or commented: no sentence', () => {
    expect(
      recipeDeletionQuestion({ removed: 0, kept: 0, ratings: 0, comments: 0 }),
    ).toBeUndefined();
  });
});

describe('L14-05: removing a dish takes its leftovers from today on with it', () => {
  const dish = entry({ id: 'mo', date: '2026-12-28' });
  const rest = entry({
    id: 'rest',
    date: '2026-12-29',
    kind: 'leftovers',
    leftoversOfEntryId: 'mo',
  });
  const textRest = entry({
    id: 'rest-text',
    date: '2026-12-30',
    kind: 'leftovers',
    recipeId: undefined,
    leftoversOfEntryId: 'mo',
  });
  const pastDish = entry({ id: 'past', date: '2026-12-21' });
  const pastRest = entry({
    id: 'past-rest',
    date: '2026-12-22',
    kind: 'leftovers',
    leftoversOfEntryId: 'past',
  });

  it('spec 0215, AC-022 (L14-05): leftovers of a dish not cooked yet, with a recipe or without, go with it', () => {
    const going = leftoversGoingWith([dish, rest, textRest, pastDish, pastRest], 'mo', today);
    expect(going.map((one) => one.id)).toEqual(['rest', 'rest-text']);
    expect(leftoversGoText(going)).toBe(
      'Die Reste am Di 29.12. und Mi 30.12. werden mit entfernt.',
    );
    expect(leftoversGoText(going.slice(0, 1))).toBe('Die Reste am Di 29.12. werden mit entfernt.');
  });

  it('spec 0215, AC-022: leftovers of a dish cooked on an earlier day stay; none: no sentence', () => {
    const laterRest = { ...pastRest, id: 'later-rest', date: '2026-12-24' };
    const pastText = { ...pastRest, id: 'past-text', recipeId: undefined };
    expect(
      leftoversGoingWith([pastDish, pastRest, laterRest, pastText], 'past', today).map(
        (one) => one.id,
      ),
    ).toEqual(['past-text']);
    expect(leftoversGoText([])).toBeUndefined();
  });
});

describe('L14-06: a restaurant on an evening that has a dish says so', () => {
  const bowl = entry({ id: 'bowl', date: '2027-01-02', recipeId: 'bowl' });
  const trattoria = entry({
    id: 'tratt',
    date: '2027-01-02',
    kind: 'restaurant',
    recipeId: undefined,
    restaurantId: 'trattoria',
  });
  const titleOf = (one: MealPlanEntry) => (one.id === 'bowl' ? 'Quinoa-Bowl' : 'Trattoria');

  it('spec 0215, AC-024 (L14-06): planning a restaurant names the dish of that meal', () => {
    expect(
      mealClashHint({
        kind: 'restaurant',
        entries: [bowl],
        date: '2027-01-02',
        slotId: 'abend',
        slotName: 'Abend',
        titleOf,
      }),
    ).toBe('Am Abend ist schon „Quinoa-Bowl“ geplant.');
  });

  it('spec 0215, AC-024: planning a dish names the restaurant; another meal or day: nothing', () => {
    const hint = (kind: MealPlanEntry['kind'], slotId: string, date = '2027-01-02') =>
      mealClashHint({ kind, entries: [bowl, trattoria], date, slotId, slotName: 'Abend', titleOf });
    expect(hint('recipe', 'abend')).toBe('Am Abend ist schon „Trattoria“ geplant.');
    expect(hint('restaurant', 'mittag')).toBeUndefined();
    expect(hint('restaurant', 'abend', '2027-01-03')).toBeUndefined();
    expect(hint('activity', 'abend')).toBeUndefined();
  });
});

describe('L14-07: leftovers for a whole day start in a free meal', () => {
  const order = ['vormittag', 'mittag', 'abend'];

  it('spec 0215, AC-026 (L14-07): the evening taken: lunch; the evening free: the evening', () => {
    expect(freeSlotFor(order, ['abend'], 'abend')).toBe('mittag');
    expect(freeSlotFor(order, ['abend', 'mittag'], 'abend')).toBe('vormittag');
    expect(freeSlotFor(order, [], 'abend')).toBe('abend');
  });

  it('spec 0215, AC-026: choosing leftovers for a whole day takes the free meal the window found', () => {
    const start = initialAddEntryState(
      { date: '2026-12-29', slotId: 'abend', slotChosen: false },
      { servings: 2 },
    );
    const source = entry({ id: 'mo', date: '2026-12-28' });
    const choose = (freeSlotId?: string) =>
      addEntryReducer(start, {
        type: 'choose',
        choice: { kind: 'leftovers', source, title: 'Reste von Nudeln' },
        eaterIds: [enrico.id],
        context: { members: [enrico], articlesById: {} },
        freeSlotId,
      }).slotId;
    expect(choose('mittag')).toBe('mittag');
    expect(choose()).toBe('abend');
    // A Tageszeit chosen with the window stays whatever is free.
    const chosen = initialAddEntryState({ date: '2026-12-29', slotId: 'abend' }, { servings: 2 });
    expect(
      addEntryReducer(chosen, {
        type: 'choose',
        choice: { kind: 'leftovers', source, title: 'Reste von Nudeln' },
        eaterIds: [enrico.id],
        context: { members: [enrico], articlesById: {} },
        freeSlotId: 'mittag',
      }).slotId,
    ).toBe('abend');
  });

  it('spec 0215, AC-026: every meal taken or not allowed: the evening as before', () => {
    expect(freeSlotFor(order, order, 'abend')).toBe('abend');
    expect(freeSlotFor(order, ['abend'], 'abend', (slot) => slot === 'abend')).toBe('abend');
    // Only later meals free: the first of them.
    expect(freeSlotFor(['a', 'b', 'c'], ['a', 'b'], 'a')).toBe('c');
  });
});

describe('L14-08: a trip of one person names what it changes', () => {
  const ostsee = trip('ostsee', [enrico.id], '2026-12-30', '2026-12-31');
  const members = [enrico, nadja];
  const away = (...trips: ReturnType<typeof trip>[]): ChoreAway => ({ members, trips });
  const muell: Chore = {
    id: 'muell',
    title: 'Müll rausbringen',
    recurrence: { type: 'weekly', every: 1, weekdays: [3] },
    assignment: { type: 'rotating', memberIds: [enrico.id, nadja.id] },
    effort: 1,
    nextDueOn: '2026-12-30',
    nextAssigneeId: enrico.id,
  };
  const fixed: Chore = {
    ...muell,
    id: 'kueche',
    title: 'Küche wischen',
    assignment: { type: 'fixed', memberId: nadja.id },
  };

  it('spec 0215, AC-028 (L14-08): the chores somebody else takes over on the trip days', () => {
    // Spec 0218, REQ-006: with the day of each time.
    const standIns = tripStandIns({
      chores: [muell, fixed],
      events: [],
      today,
      before: away(),
      after: away(ostsee),
    });
    expect(standIns).toEqual([{ title: 'Müll rausbringen (Mi 30.12.)', name: 'Nadja' }]);
    expect(
      tripStandIns({
        chores: [muell],
        events: [],
        today,
        before: away(ostsee),
        after: away(ostsee),
      }),
    ).toEqual([]);
  });

  it('spec 0215, AC-028: the meals the traveller cooks on the trip days', () => {
    const cooked = entry({ id: 'mi', date: '2026-12-30' });
    const nadjaCooks = entry({ id: 'do', date: '2026-12-31', cookId: nadja.id });
    const later = entry({ id: 'fr', date: '2027-01-01' });
    expect(
      tripCooks(
        [cooked, nadjaCooks, later],
        { from: ostsee.from, to: ostsee.to, memberIds: [enrico.id], draft: false },
        members,
      ),
    ).toEqual(['Enrico am Mi 30.12.']);
    expect(
      tripCooks(
        [cooked],
        { from: ostsee.from, to: ostsee.to, memberIds: [enrico.id], draft: true },
        members,
      ),
    ).toEqual([]);
  });

  it('spec 0215, AC-028: one line per cook, the days joined', () => {
    const days = [
      entry({ id: 'mi', date: '2026-12-30' }),
      entry({ id: 'mi2', date: '2026-12-30', slotId: 'mittag' }),
      entry({ id: 'do', date: '2026-12-31' }),
      entry({ id: 'do-n', date: '2026-12-31', cookId: nadja.id }),
    ];
    expect(
      tripCooks(
        days,
        { from: ostsee.from, to: ostsee.to, memberIds: [enrico.id, nadja.id], draft: false },
        members,
      ),
    ).toEqual(['Enrico am Mi 30.12. und Do 31.12.', 'Nadja am Do 31.12.']);
  });

  it('spec 0215, AC-028: the hint names stand-ins and cooks after the moved chores', () => {
    expect(
      tripSavedText({
        moved: ['Bad putzen'],
        planned: [],
        standIns: [{ title: 'Müll rausbringen', name: 'Nadja' }],
        cooks: ['Enrico am Mi 30.12.'],
      }),
    ).toBe(
      '1 Aufgabe verschiebt sich: Bad putzen · Nadja vertritt: Müll rausbringen · Laut Plan kocht Enrico am Mi 30.12.',
    );
  });
});

describe('L14-10: the Herkunft of a removed dish says so', () => {
  const basil: ShoppingItem = {
    id: 'basil',
    articleId: 'basilikum',
    checked: false,
    contributions: [
      { id: 'h', source: { kind: 'manual' }, count: 1 },
      {
        id: 'r',
        source: { kind: 'recipe', recipeId: 'nudeln', entryId: 'gone', label: 'Nudeln (Mo)' },
        count: 1,
      },
      {
        id: 's',
        source: {
          kind: 'recipe',
          recipeId: 'chili',
          entryId: 'series-1:2026-12-29',
          label: 'Chili (Di)',
        },
        count: 1,
      },
    ],
  } as ShoppingItem;

  it('spec 0215, AC-030 (L14-10): an entry gone: „(Mo, entfernt)“; a series Termin stays as stored', () => {
    expect(originLine(withOriginDates(basil, () => undefined, today))).toBe(
      'Nudeln (Mo, entfernt) · Chili (Di)',
    );
  });
});
