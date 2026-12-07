import { describe, expect, it } from 'vitest';

import { recapItems } from './recap';
import { formatAverage } from './recipe-list';
import { enrico, makeRecipe, nadja } from './test-fixtures';
import type { Activity, Id, MealPlanEntry, Recipe, Restaurant } from './types';
import {
  averageRatings,
  canRateVisit,
  isPastVisit,
  notThereHint,
  ratingCount,
  lostStarsText,
  visitAverage,
  visitRatedMessage,
  visitHistory,
  withVisitRating,
} from './visit-ratings';

const today = '2026-12-03';
const me = enrico.id;
const her = nadja.id;

function visit(
  partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id' | 'date'>,
): MealPlanEntry {
  return {
    slotId: 'abend',
    kind: 'restaurant',
    restaurantId: 'mario',
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
    ...partial,
  };
}

const mario: Restaurant = {
  id: 'mario',
  name: 'Mario',
  tags: [],
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-01-01T12:00:00.000Z',
};
const bouldern: Activity = {
  id: 'bouldern',
  name: 'Bouldern',
  favoriteOf: [],
  ratings: {},
  createdAt: '2026-01-01T12:00:00.000Z',
  remembered: true,
};
const pizza = makeRecipe({ id: 'pizza', title: 'Pizza' });

const average = (item: Restaurant | Recipe | Activity, entries: MealPlanEntry[], on = today) => {
  const value = averageRatings([item], entries, on).get(item.id);
  return value === undefined ? undefined : formatAverage(value);
};

describe('spec 0079 REQ-002/REQ-003: the household average', () => {
  it('AC-003: the first rating of a visit also stands at the restaurant, the visit has it too', () => {
    const entry = visit({ id: 'v1', date: '2026-12-02' });
    const rated = withVisitRating(mario, entry, me, 4);
    expect(rated.item.ratings).toEqual({ [me]: 4 });
    expect(rated.item.ratedFrom).toEqual({ [me]: 'v1' });
    expect(rated.entry.ratings).toEqual({ [me]: 4 });
    expect(average(rated.item, [rated.entry])).toBe('4,0');
  });

  it('AC-004, AC-006: an own rating stays, the visit only adds its stars: 4,0 (5 and 3)', () => {
    const known = { ...mario, ratings: { [me]: 5 } };
    const rated = withVisitRating(known, visit({ id: 'v1', date: '2026-12-02' }), me, 3);
    expect(rated.item.ratings).toEqual({ [me]: 5 });
    expect(rated.item.ratedFrom).toBeUndefined();
    expect(rated.entry.ratings).toEqual({ [me]: 3 });
    expect(average(rated.item, [rated.entry])).toBe('4,0');
  });

  it('AC-005: the taken-over first rating counts once: 3,0 (4 and 2), not 3,3', () => {
    const first = withVisitRating(mario, visit({ id: 'v1', date: '2026-11-20' }), me, 4);
    const second = withVisitRating(first.item, visit({ id: 'v2', date: '2026-12-02' }), me, 2);
    expect(second.item.ratings).toEqual({ [me]: 4 });
    expect(average(second.item, [first.entry, second.entry])).toBe('3,0');
    expect(ratingCount(second.item, [first.entry, second.entry], today)).toBe(2);
  });

  it('REQ-003: every rating of every member counts the same', () => {
    const item = { ...mario, ratings: { [me]: 5, [her]: 2 } };
    const entries = [
      visit({ id: 'v1', date: '2026-11-01', ratings: { [me]: 4, [her]: 3 } }),
      visit({ id: 'v2', date: '2026-11-08', ratings: { [me]: 1 } }),
    ];
    expect(average(item, entries)).toBe('3,0');
  });

  it('REQ-003: the same rule for recipes and activities; other targets do not mix in', () => {
    const cooked = visit({
      id: 'r',
      date: '2026-12-01',
      kind: 'recipe',
      restaurantId: undefined,
      recipeId: 'pizza',
      ratings: { [me]: 2.5 },
    });
    const done = visit({
      id: 'a',
      date: '2026-12-01',
      kind: 'activity',
      restaurantId: undefined,
      activityId: 'bouldern',
      ratings: { [her]: 4.5 },
    });
    const averages = averageRatings([pizza, mario, bouldern], [cooked, done], today);
    expect([...averages]).toEqual([
      ['pizza', 2.5],
      ['bouldern', 4.5],
    ]);
  });

  it('AC-007: rated without a visit counts by itself', () => {
    expect(average({ ...mario, ratings: { [me]: 4.5 } }, [])).toBe('4,5');
    expect(average(mario, [])).toBeUndefined();
  });

  it('REQ-002: changing the visit changes the taken-over rating, taking it back removes it', () => {
    const first = withVisitRating(mario, visit({ id: 'v1', date: '2026-12-02' }), me, 4);
    const changed = withVisitRating(first.item, first.entry, me, 2);
    expect(changed.item.ratings).toEqual({ [me]: 2 });
    const gone = withVisitRating(changed.item, changed.entry, me, null);
    expect(gone.item.ratings).toEqual({});
    expect(gone.item.ratedFrom).toEqual({});
    expect(gone.entry.ratings).toEqual({});
  });

  it('REQ-002: taking back a visit leaves a rating by hand alone', () => {
    const known = { ...mario, ratings: { [me]: 5 } };
    const rated = withVisitRating(known, visit({ id: 'v1', date: '2026-12-02' }), me, 3);
    const gone = withVisitRating(rated.item, rated.entry, me, null);
    expect(gone.item.ratings).toEqual({ [me]: 5 });
  });

  it('spec 0098 AC-003: taking the stars back takes the own comment along, not others', () => {
    const commented = visit({
      id: 'v1',
      date: '2026-12-02',
      ratings: { [me]: 4, [her]: 3 },
      comments: { [me]: 'Etwas zu salzig', [her]: 'Lecker' },
    });
    const changed = withVisitRating(mario, commented, me, 5);
    expect(changed.entry.comments).toEqual({ [me]: 'Etwas zu salzig', [her]: 'Lecker' });
    const gone = withVisitRating(mario, commented, me, null);
    expect(gone.entry.comments).toEqual({ [her]: 'Lecker' });
  });
});

describe('spec 0079 REQ-006: a visit that did not happen', () => {
  const rated = withVisitRating(mario, visit({ id: 'v1', date: '2026-12-02' }), me, 4);

  it('AC-010/AC-011: deleted, the taken-over rating stays as an own one', () => {
    expect(average(rated.item, [])).toBe('4,0');
    expect(ratingCount(rated.item, [], today)).toBe(1);
  });

  it('REQ-006: "Nicht gemacht" hides the stars of the visit; taking it back shows them', () => {
    const known = { ...mario, ratings: { [me]: 5 } };
    const third = visit({ id: 'v1', date: '2026-12-02', ratings: { [me]: 3 } });
    expect(average(known, [{ ...third, notDone: true }])).toBe('5,0');
    expect(average(known, [third])).toBe('4,0');
    expect(average(rated.item, [{ ...rated.entry, notDone: true }])).toBe('4,0');
  });

  it('REQ-006: moved to a later day or without its person, the stars do not count', () => {
    const entry = visit({ id: 'v1', date: '2026-12-04', ratings: { [me]: 3 } });
    expect(average(mario, [entry])).toBeUndefined();
    expect(average(mario, [entry], '2026-12-04')).toBe('3,0');
    expect(average(mario, [{ ...entry, date: '2026-12-01', eaterIds: [her] }])).toBeUndefined();
    expect(average(mario, [{ ...entry, date: null }])).toBeUndefined();
  });
});

describe('spec 0079 REQ-005: the history', () => {
  it('AC-008: the visits newest first; rating an open one changes the average at once', () => {
    const entries = [
      visit({ id: 'old', date: '2026-10-01' }),
      visit({ id: 'new', date: '2026-12-03' }),
      visit({ id: 'mid', date: '2026-11-01', ratings: { [me]: 3 } }),
      visit({ id: 'later', date: '2026-12-04' }),
      visit({ id: 'noted', date: null }),
      visit({ id: 'off', date: '2026-11-02', notDone: true }),
      visit({ id: 'other', date: '2026-11-02', restaurantId: 'enzo' }),
    ];
    expect(visitHistory('restaurant', 'mario', entries, [], today).map((e) => e.id)).toEqual([
      'new',
      'mid',
      'old',
    ]);
    expect(average(mario, entries)).toBe('3,0');
    const rated = entries.map((entry) =>
      entry.id === 'old' ? withVisitRating(mario, entry, me, 5).entry : entry,
    );
    expect(average(mario, rated)).toBe('4,0');
  });

  it('REQ-005: "Gekocht" also lists the days the recipe was in a planned collection', () => {
    const entries = [
      visit({ id: 'own', date: '2026-11-01', kind: 'recipe', recipeId: 'pizza' }),
      visit({ id: 'party', date: '2026-11-02', kind: 'recipe', recipeId: 'grillabend' }),
      visit({ id: 'rest', date: '2026-11-03', kind: 'leftovers', recipeId: 'pizza' }),
    ];
    const contents = [{ id: 'c', collectionId: 'grillabend', recipeId: 'pizza', sort: 0 }];
    expect(visitHistory('recipe', 'pizza', entries, contents, today).map((e) => e.id)).toEqual([
      'party',
      'own',
    ]);
  });

  it('AC-009: only who was there can rate a visit, and not before its day', () => {
    const entry = visit({ id: 'v', date: '2026-12-02', eaterIds: [her] });
    expect(canRateVisit(entry, me, today)).toBe(false);
    expect(canRateVisit(entry, her, today)).toBe(true);
    expect(canRateVisit({ ...entry, eaterIds: [] }, me, today)).toBe(true);
    expect(canRateVisit({ ...entry, date: '2026-12-04' }, her, today)).toBe(false);
    expect(canRateVisit({ ...entry, date: null }, her, today)).toBe(false);
    expect(canRateVisit({ ...entry, notDone: true }, her, today)).toBe(false);
    expect(canRateVisit({ ...entry, kind: 'text', text: 'Mario' }, her, today)).toBe(false);
  });
});

describe('spec 0079 REQ-001: "Wie war\'s?" asks per entry', () => {
  const byId = <T extends { id: Id }>(items: T[]): Record<Id, T> =>
    Object.fromEntries(items.map((item) => [item.id, item]));
  const ask = (
    entries: MealPlanEntry[],
    options: { memberId?: Id; place?: Restaurant; recipe?: Recipe } = {},
  ) =>
    recapItems({
      entries,
      recipesById: byId([options.recipe ?? pizza]),
      restaurantsById: byId([options.place ?? mario]),
      activitiesById: byId([bouldern]),
      memberId: options.memberId ?? me,
      today,
      slotOrder: ['abend'],
    });

  it('AC-001: Enrico rated the visit, Nadja is still asked', () => {
    const rated = withVisitRating(mario, visit({ id: 'v1', date: '2026-12-02' }), me, 4);
    expect(ask([rated.entry], { place: rated.item })).toEqual([]);
    const hers = ask([rated.entry], { place: rated.item, memberId: her });
    expect(hers.map((item) => item.entry.id)).toEqual(['v1']);
  });

  it('AC-002: pizza on two days is asked twice, also once one of them is rated', () => {
    const cooked = (id: string, date: string) =>
      visit({ id, date, kind: 'recipe', restaurantId: undefined, recipeId: 'pizza' });
    const entries = [cooked('vorgestern', '2026-12-01'), cooked('gestern', '2026-12-02')];
    expect(ask(entries).map((item) => item.entry.id)).toEqual(['gestern', 'vorgestern']);
    const rated = withVisitRating(pizza, cooked('gestern', '2026-12-02'), me, 3);
    const recipe = { ...rated.item, ratedAt: { [me]: '2026-12-03T08:00:00' } };
    expect(
      ask([cooked('vorgestern', '2026-12-01'), rated.entry], { recipe }).map((i) => i.entry.id),
    ).toEqual(['vorgestern']);
  });

  it('spec 0094 AC-003: rated by hand (also by the old app) on that day or later is still asked', () => {
    const place = {
      ...mario,
      ratings: { [me]: 4 },
      ratedAt: { [me]: '2026-12-02T21:00:00' },
    };
    const items = ask([visit({ id: 'v1', date: '2026-12-02' })], { place });
    expect(items.map((item) => item.entry.id)).toEqual(['v1']);
    expect(items[0]?.stars).toBe(4);
  });

  it('REQ-001: "Letztes Mal" is the own rating of the visit before, else the one at the entry', () => {
    const earlier = visit({ id: 'v0', date: '2026-11-01', ratings: { [me]: 2 } });
    const now = visit({ id: 'v1', date: '2026-12-02' });
    const place = { ...mario, ratings: { [me]: 5 } };
    expect(ask([earlier, now], { place })[0]?.stars).toBe(2);
    expect(ask([now], { place })[0]?.stars).toBe(5);
    // Taken over from a later visit: that was not "last time".
    const later = visit({ id: 'v2', date: '2026-12-02', ratings: { [me]: 3 } });
    const copied = { ...mario, ratings: { [me]: 3 }, ratedFrom: { [me]: 'v2' } };
    const open = visit({ id: 'v1', date: '2026-12-01' });
    expect(ask([open, later], { place: copied })[0]?.stars).toBeUndefined();
  });
});

describe('removing a rated entry asks with the stars (spec 0079, REQ-006)', () => {
  const entry = (ratings?: Record<Id, number>) => visit({ id: 'v', date: '2026-12-02', ratings });

  it('REQ-006: names nothing without stars', () => {
    expect(lostStarsText(entry())).toBeUndefined();
    expect(lostStarsText(entry({}))).toBeUndefined();
  });

  it('REQ-006: says that the stars go too, with the number of people from two on', () => {
    expect(lostStarsText(entry({ [me]: 4 }))).toBe('Die Sterne für dieses Mal gehen mit verloren.');
    expect(lostStarsText(entry({ [me]: 4, [her]: 5 }))).toBe(
      'Die Sterne von 2 Personen für dieses Mal gehen mit verloren.',
    );
  });
});

describe('spec 0079 REQ-007: the stars of one visit in the calendar', () => {
  it('AC-012: the entry shows the average of everyone who rated this time', () => {
    const both = visit({ id: 'v1', date: '2026-12-02', ratings: { [me]: 4, [her]: 5 } });
    expect(visitAverage(both, today)).toBe(4.5);
    expect(visitAverage(visit({ id: 'v2', date: today, ratings: { [me]: 4 } }), today)).toBe(4);
  });

  it('AC-012: nothing unrated, later, "Nicht gemacht" or from someone who was not there', () => {
    expect(visitAverage(visit({ id: 'v1', date: '2026-12-02' }), today)).toBeUndefined();
    expect(
      visitAverage(visit({ id: 'v2', date: '2026-12-04', ratings: { [me]: 4 } }), today),
    ).toBeUndefined();
    expect(
      visitAverage(
        visit({ id: 'v3', date: '2026-12-02', notDone: true, ratings: { [me]: 4 } }),
        today,
      ),
    ).toBeUndefined();
    const onlyHer = visit({
      id: 'v4',
      date: '2026-12-02',
      eaterIds: [her],
      ratings: { [me]: 1, [her]: 5 },
    });
    expect(visitAverage(onlyHer, today)).toBe(5);
  });
});

describe('spec 0079 REQ-007: the hint after rating a Termin in its window', () => {
  it('AC-015: names the stars and the place, half stars with a comma', () => {
    expect(visitRatedMessage(4, 'Mario')).toBe('★ 4 für Mario');
    expect(visitRatedMessage(4.5, 'Tierpark')).toBe('★ 4,5 für Tierpark');
  });
});

describe('spec 0079 REQ-008: the calendar shows "Wie war’s?" at every past time', () => {
  it('AC-017: recipes, restaurants and activities up to today, also when she was not there', () => {
    const notThere = { eaterIds: [her] };
    expect(isPastVisit(visit({ id: 'v1', date: '2026-12-02', ...notThere }), today)).toBe(true);
    expect(
      isPastVisit(visit({ id: 'v2', date: today, kind: 'recipe', recipeId: 'pizza' }), today),
    ).toBe(true);
    expect(
      isPastVisit(
        visit({ id: 'v3', date: today, kind: 'activity', activityId: 'bouldern' }),
        today,
      ),
    ).toBe(true);
    expect(canRateVisit(visit({ id: 'v1', date: '2026-12-02', ...notThere }), me, today)).toBe(
      false,
    );
  });

  it('AC-017: not later, without a day, "Nicht gemacht", leftovers or free text', () => {
    expect(isPastVisit(visit({ id: 'v1', date: '2026-12-04' }), today)).toBe(false);
    expect(isPastVisit(visit({ id: 'v2', date: null }), today)).toBe(false);
    expect(isPastVisit(visit({ id: 'v3', date: today, notDone: true }), today)).toBe(false);
    expect(
      isPastVisit(
        visit({ id: 'v4', date: today, kind: 'leftovers', restaurantId: undefined }),
        today,
      ),
    ).toBe(false);
    expect(
      isPastVisit(visit({ id: 'v5', date: today, kind: 'text', restaurantId: undefined }), today),
    ).toBe(false);
  });

  it('AC-017: the hint names why she cannot rate', () => {
    expect(notThereHint(visit({ id: 'v1', date: today, eaterIds: [her] }))).toBe(
      'Bewerten kann, wer dabei war – trag dich unter „Wer isst mit?“ ein.',
    );
    expect(
      notThereHint(
        visit({ id: 'v2', date: today, kind: 'activity', activityId: 'b', eaterIds: [her] }),
      ),
    ).toBe('Bewerten kann, wer dabei war – trag dich unter „Wer ist dabei?“ ein.');
  });
});
