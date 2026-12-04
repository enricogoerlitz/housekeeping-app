import { describe, expect, it } from 'vitest';

import {
  ACTIVITY_SORTS,
  activityMatches,
  activityFilterChips,
  activityFilterCount,
  EMPTY_ACTIVITY_LIST_FILTER,
  filterActivities,
  findDuplicateActivity,
  removeActivityFilterChip,
  type ActivityListFilter,
  sortActivities,
} from './activities';
import type { Activity, MealPlanEntry } from './types';
import { averageRatings } from './visit-ratings';

function activity(partial: Partial<Activity> & Pick<Activity, 'id' | 'name'>): Activity {
  return {
    favoriteOf: [],
    ratings: {},
    createdAt: '2026-11-01T12:00:00.000Z',
    ...partial,
    remembered: partial.remembered ?? true,
  };
}

describe('findDuplicateActivity', () => {
  const bouldern = activity({ id: 'act-bouldern', name: 'Bouldern' });
  const eislaufen = activity({ id: 'act-eislaufen', name: 'Eislaufen' });

  it('AC-008: "bouldern" finds the existing "Bouldern"', () => {
    expect(findDuplicateActivity('bouldern', [eislaufen, bouldern])).toBe(bouldern);
  });

  it('AC-008: compares like the database key — spaces, case and umlauts do not matter', () => {
    const muehle = activity({ id: 'act-muehle', name: 'Mühle besuchen' });
    expect(findDuplicateActivity('  MUEHLE   besuchen ', [muehle])).toBe(muehle);
  });

  it('returns undefined for a new name, an empty name or no activities', () => {
    expect(findDuplicateActivity('Bouldern im Wald', [eislaufen, bouldern])).toBeUndefined();
    expect(findDuplicateActivity('   ', [eislaufen, bouldern])).toBeUndefined();
    expect(findDuplicateActivity('Bouldern', [])).toBeUndefined();
  });
});

describe('activity search and sort (spec 0031, REQ-021)', () => {
  const me = 'member-enrico';
  const today = '2026-11-20';
  const done = (id: string, activityId: string, date: string): MealPlanEntry => ({
    id,
    date,
    slotId: 'slot-abend',
    kind: 'activity',
    activityId,
    eaterIds: [],
    guests: 0,
    portions: 0,
    variants: [],
    sort: 0,
  });
  const bouldern = activity({
    id: 'act-bouldern',
    name: 'Bouldern',
    placeName: 'Ostbloc',
    address: 'Hauptstraße 3, Berlin-Friedrichshain',
    ratings: { [me]: 4 },
  });
  const eislaufen = activity({
    id: 'act-eislaufen',
    name: 'Eislaufen',
    description: 'Mit Glühwein danach',
    ratings: { [me]: 5 },
  });
  const kino = activity({ id: 'act-kino', name: 'Kino' });
  const angeln = activity({ id: 'act-angeln', name: 'Angeln' });
  const entries = [
    done('e1', 'act-bouldern', '2026-11-18'),
    done('e2', 'act-eislaufen', '2026-11-10'),
    done('e3', 'act-kino', '2026-11-18'),
  ];
  const context = {
    averages: averageRatings([bouldern, eislaufen, kino, angeln], entries, today),
    entries,
    today,
    shuffle: [] as string[],
  };
  const names = (list: readonly Activity[]) => list.map((entry) => entry.name);

  it('AC-052: finds an activity by name, place, address or description', () => {
    expect(activityMatches('ostbloc', bouldern)).toBe(true);
    expect(activityMatches('Friedrichshain', bouldern)).toBe(true);
    expect(activityMatches('Glühwein', eislaufen)).toBe(true);
    expect(activityMatches('', kino)).toBe(true);
    expect(activityMatches('Pizza', kino)).toBe(false);
  });

  it('AC-053: "Zuletzt besucht" puts the newest first, never done last, ties by name', () => {
    const sorted = sortActivities([angeln, eislaufen, kino, bouldern], 'recent', context);
    expect(names(sorted)).toEqual(['Bouldern', 'Kino', 'Eislaufen', 'Angeln']);
  });

  it('spec 0079 Entscheidung 4: "Bewertung" puts the best average first, ties and unrated by name', () => {
    const sorted = sortActivities([kino, bouldern, angeln, eislaufen], 'rating', context);
    expect(names(sorted)).toEqual(['Eislaufen', 'Bouldern', 'Angeln', 'Kino']);
  });

  it('AC-053: "A–Z" sorts by name and leaves the input alone', () => {
    const input = [kino, bouldern, angeln, eislaufen];
    expect(names(sortActivities(input, 'name', context))).toEqual([
      'Angeln',
      'Bouldern',
      'Eislaufen',
      'Kino',
    ]);
    expect(names(input)).toEqual(['Kino', 'Bouldern', 'Angeln', 'Eislaufen']);
  });

  it('REQ-021: the sort menu uses the words of restaurants, with "Neu" and "Zufall" (spec 0070)', () => {
    expect(ACTIVITY_SORTS.map((sort) => sort.label)).toEqual([
      'Zuletzt besucht',
      'Bewertung',
      'Neu',
      'A–Z',
      'Zufall',
    ]);
  });

  it('AC-032: "Zufall" follows the shuffle, new ones at the end', () => {
    const sorted = sortActivities([angeln, eislaufen, kino, bouldern], 'random', {
      ...context,
      shuffle: ['act-kino', 'act-angeln', 'act-bouldern'],
    });
    expect(names(sorted)).toEqual(['Kino', 'Angeln', 'Bouldern', 'Eislaufen']);
  });

  it('AC-032: "Neu" puts the last created first', () => {
    const fresh = activity({ id: 'act-neu', name: 'Zoo', createdAt: '2026-11-19T12:00:00.000Z' });
    expect(names(sortActivities([kino, fresh, angeln], 'new', context))).toEqual([
      'Zoo',
      'Angeln',
      'Kino',
    ]);
  });
});

describe('activity filters (spec 0070, AC-033, AC-034; REQ-009)', () => {
  const me = 'member-enrico';
  const kultur = activity({
    id: 'a1',
    name: 'Museum',
    kindId: 'kind-kultur',
    ratings: { [me]: 5 },
  });
  const sport = activity({ id: 'a2', name: 'Bouldern', kindId: 'kind-sport', favoriteOf: [me] });
  const none = activity({ id: 'a3', name: 'Spieleabend', ratings: { [me]: 3 } });
  const all = [kultur, sport, none];
  const ids = (list: readonly Activity[]) => list.map((entry) => entry.id);
  const run = (filter: Partial<ActivityListFilter>, selected: string[] = []) =>
    ids(
      filterActivities(
        all,
        { ...EMPTY_ACTIVITY_LIST_FILTER, ...filter },
        me,
        new Set(selected),
        averageRatings(all, [], '2026-11-20'),
      ),
    );
  const kinds = [
    { id: 'kind-kultur', name: 'Kultur', icon: 'landmark' as const },
    { id: 'kind-sport', name: 'Sport', icon: 'dumbbell' as const },
  ];

  it('AC-034: "Ohne Art" keeps the activities without a kind, a kind keeps its own', () => {
    expect(run({ kind: 'none' })).toEqual(['a3']);
    expect(run({ kind: 'kind-sport' })).toEqual(['a2']);
    expect(run({})).toEqual(['a1', 'a2', 'a3']);
  });

  it('AC-033: "Auswahl" keeps only picked activities', () => {
    expect(run({ selection: true }, ['a2'])).toEqual(['a2']);
  });

  it('REQ-009: "Favoriten" and "Bewertung" work as for restaurants', () => {
    expect(run({ favorites: true })).toEqual(['a2']);
    expect(run({ minRating: 4 })).toEqual(['a1']);
  });

  it('REQ-009: kind and rating show as chips with ✕; every value counts', () => {
    const filter = {
      ...EMPTY_ACTIVITY_LIST_FILTER,
      favorites: true,
      selection: true,
      kind: 'kind-kultur',
      minRating: 4.5 as const,
    };
    const chips = activityFilterChips(filter, kinds);
    expect(chips.map((chip) => chip.label)).toEqual(['Kultur', 'ab 4,5 ★']);
    expect(activityFilterCount(filter)).toBe(4);
    let rest: ActivityListFilter = filter;
    for (const chip of chips) rest = removeActivityFilterChip(rest, chip);
    expect(rest).toEqual({ ...EMPTY_ACTIVITY_LIST_FILTER, favorites: true, selection: true });
    expect(
      activityFilterChips({ ...EMPTY_ACTIVITY_LIST_FILTER, kind: 'none' }, kinds)[0]?.label,
    ).toBe('Ohne Art');
  });
});
