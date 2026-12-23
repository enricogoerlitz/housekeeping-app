// Spec 0218 (Review 15, Kalender und Aufgaben). Today is Wednesday 23.12.2026.
import { describe, expect, it } from 'vitest';

import { choreNextLabel, choreTurnLabel, dueLoadLabel, type ChoreAway } from './chore-schedule';
import { tripStandIns } from './household-row';
import { placeDeletionCounts } from './place-deletion';
import { recipeDeletionCounts, recipeDeletionQuestion } from './recipe-deletion';
import { enrico, nadja, trip } from './test-fixtures';
import type { Chore, MealPlanEntry, Trip } from './types';

const today = '2026-12-23';
const members = [enrico, nadja];
const away = (...trips: Trip[]): ChoreAway => ({ members, trips });

function entry(partial: Partial<MealPlanEntry> & Pick<MealPlanEntry, 'id'>): MealPlanEntry {
  return {
    date: today,
    slotId: 'abend',
    kind: 'recipe',
    eaterIds: [enrico.id, nadja.id],
    guests: 0,
    portions: 2,
    variants: [],
    sort: 1,
    ...partial,
  };
}

const chore = (partial: Partial<Chore> & Pick<Chore, 'id' | 'title'>): Chore => ({
  recurrence: { type: 'weekly', every: 1, weekdays: [3] },
  assignment: { type: 'fixed', memberId: nadja.id },
  effort: 1,
  nextDueOn: today,
  nextAssigneeId: nadja.id,
  ...partial,
});

describe('spec 0218, REQ-003/REQ-004 (L15-03, L15-07): deletion questions name what goes', () => {
  it('AC-007: a restaurant planned on Mo 28.12.: „1 geplanter Eintrag entfällt.“', () => {
    const trattoria = { id: 'trattoria', name: 'Trattoria', ratings: {} };
    const counts = placeDeletionCounts({
      kind: 'restaurant',
      place: trattoria,
      entries: [
        entry({ id: 'mo', date: '2026-12-28', kind: 'restaurant', restaurantId: 'trattoria' }),
      ],
      today,
      comments: [],
    });
    expect(recipeDeletionQuestion(counts)).toBe('1 geplanter Eintrag entfällt.');
  });

  it('AC-007: past visits stay as text, their stars, comments and the item comments go', () => {
    const counts = placeDeletionCounts({
      kind: 'activity',
      place: { id: 'kino', name: 'Kino', ratings: { [enrico.id]: 4 } },
      entries: [
        entry({
          id: 'di',
          date: '2026-12-22',
          kind: 'activity',
          activityId: 'kino',
          ratings: { [enrico.id]: 4 },
          comments: { [enrico.id]: 'Laut' },
        }),
        entry({ id: 'other', date: '2026-12-22', kind: 'activity', activityId: 'bad' }),
      ],
      today,
      comments: [
        {
          id: 'c1',
          activityId: 'kino',
          authorId: nadja.id,
          text: 'Gut',
          createdAt: '',
          updatedAt: '',
        },
      ],
    });
    expect(counts).toEqual({ removed: 0, kept: 1, ratings: 1, comments: 2 });
  });

  it('AC-010: a recipe with one rating and the comment „Etwas zu salzig“ of a visit', () => {
    const counts = recipeDeletionCounts({
      recipe: { id: 'nudeln', title: 'Nudeln', ratings: { [enrico.id]: 4 } },
      entries: [
        entry({
          id: 'di',
          date: '2026-12-22',
          recipeId: 'nudeln',
          ratings: { [enrico.id]: 4 },
          comments: { [enrico.id]: 'Etwas zu salzig' },
        }),
      ],
      today,
      collectionRecipes: [],
      comments: [],
    });
    expect(recipeDeletionQuestion(counts)).toBe(
      '1 Eintrag bis heute bleibt als Text im Kalender. 1 Bewertung und 1 Kommentar werden gelöscht.',
    );
  });
});

describe('spec 0218, REQ-006 (L15-05): every stand-in on the trip days', () => {
  const muell = chore({
    id: 'muell',
    title: 'Müll',
    recurrence: { type: 'weekly', every: 1, weekdays: [4] },
    assignment: { type: 'rotating', memberIds: [enrico.id, nadja.id] },
    nextDueOn: '2026-12-24',
    nextAssigneeId: enrico.id,
  });

  it('AC-013: Enrico away Mi 6.1. to Do 7.1.: „Nadja vertritt: Müll (Do 7.1.)“', () => {
    const januar = trip('januar', [enrico.id], '2027-01-06', '2027-01-07');
    expect(
      tripStandIns({ chores: [muell], events: [], today, before: away(), after: away(januar) }),
    ).toEqual([{ title: 'Müll (Do 7.1.2027)', name: 'Nadja' }]);
  });

  it('AC-013: a trip on the next time still names it (spec 0215, AC-028)', () => {
    const heiligabend = trip('h', [enrico.id], '2026-12-24', '2026-12-24');
    expect(
      tripStandIns({
        chores: [muell],
        events: [],
        today,
        before: away(),
        after: away(heiligabend),
      }),
    ).toEqual([{ title: 'Müll (Do 24.12.)', name: 'Nadja' }]);
  });

  it('AC-014: a trip that lets nobody stand in names none; an unchanged trip neither', () => {
    const nadjas = trip('n', [nadja.id], '2027-01-06', '2027-01-07');
    expect(
      tripStandIns({ chores: [muell], events: [], today, before: away(), after: away(nadjas) }),
    ).toEqual([]);
    const januar = trip('januar', [enrico.id], '2027-01-06', '2027-01-07');
    expect(
      tripStandIns({
        chores: [muell],
        events: [],
        today,
        before: away(januar),
        after: away(januar),
      }),
    ).toEqual([]);
  });
});

describe('spec 0218, REQ-007/REQ-008 (L15-08, L15-09): numbers and words of today', () => {
  const kueche = chore({ id: 'k', title: 'Küche wischen' });
  const bad = chore({ id: 'b', title: 'Bad', nextDueOn: '2026-12-22', effort: 2 });
  const wäsche = chore({
    id: 'w',
    title: 'Bettwäsche',
    recurrence: { type: 'flexible', everyDays: 14 },
    nextDueOn: '2026-12-25',
  });

  it('AC-015: 2 with a day and 1 flexible: „2 Aufgaben, 1 flexibel · mittlerer Aufwand“', () => {
    expect(dueLoadLabel([kueche, bad, wäsche], today, away())).toBe(
      '2 Aufgaben, 1 flexibel · mittlerer Aufwand',
    );
    expect(dueLoadLabel([wäsche], today, away())).toBe('1 flexibel · wenig Aufwand');
  });

  it('AC-016: only chores with a day: as before', () => {
    expect(dueLoadLabel([kueche, bad], today, away())).toBe('2 Aufgaben · wenig Aufwand');
  });

  it('AC-017: due today: „Fällig heute“', () => {
    expect(choreNextLabel(kueche, today, away())).toBe('Fällig heute');
  });
});

describe('spec 0218, REQ-010 (Y15-05): who does it, also fixed and together', () => {
  it('AC-019: fixed: the name', () => {
    expect(choreTurnLabel(chore({ id: 'k', title: 'Küche' }), today, away())).toBe('Nadja');
  });

  it('AC-020: together: everyone', () => {
    const matratze = chore({ id: 'm', title: 'Matratze', assignment: { type: 'together' } });
    expect(choreTurnLabel(matratze, today, away())).toBe('Enrico und Nadja');
  });
});
