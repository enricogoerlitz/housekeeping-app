import {
  useTrips,
  useActivitiesById,
  useActivityKindsById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useChoreEvents,
  useChores,
  useHousehold,
  useMembers,
  useMembersById,
  usePackingListBags,
  usePlanEntries,
  useRecipeBook,
  useRecipesById,
  useRestaurantsById,
  useToday,
} from '@housekeeping/api';
import {
  addDays,
  activityIconOf,
  peopleLabel,
  plannedDays,
  seriesPlanEntries,
  tripStripes,
  dayA11yLabel,
  entryCountRole,
  type CountRole,
  entriesForDay,
  entryKindRole,
  entryLineLabel,
  householdRow,
  stripeHasPackingList,
  travellersOn,
  withTime,
  type TripStripe,
  type HouseholdRowItem,
  type Id,
  type ActivityIcon,
  type ISODate,
  type KindRole,
  type MealPlanEntry,
  type Member,
} from '@housekeeping/core';
import { useMemo } from 'react';

import { entryEndTime, entryTime, entryTitle } from '@/features/meal-plan/labels';

import { useSportCalendar } from './calendar-mode';

const NO_STRIPES: TripStripe[] = [];

/** Everything the three views read, resolved once per render of the calendar (spec 0010). */
export function useCalendarData() {
  const today = useToday();
  const household = useHousehold();
  const entries = usePlanEntries();
  const recipesById = useRecipesById();
  const book = useRecipeBook();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const members = useMembers();
  const membersById = useMembersById();
  const trips = useTrips();
  const chores = useChores();
  const events = useChoreEvents();
  const listBags = usePackingListBags();
  const kindsById = useActivityKindsById();
  const seriesList = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  // Spec 0136: in Sport only the entries the mode lets through, no trips, no household row.
  const sport = useSportCalendar();

  const slots = household.mealSlots;
  const slotOrder = useMemo(() => slots.map((slot) => slot.id), [slots]);
  const allStripes = useMemo(() => tripStripes(trips, members), [trips, members]);
  const stripes = sport ? NO_STRIPES : allStripes;
  const byDate = useMemo(() => {
    const map = new Map<ISODate, MealPlanEntry[]>();
    for (const entry of entries) {
      if (entry.date === null) continue;
      const list = map.get(entry.date) ?? [];
      list.push(entry);
      map.set(entry.date, list);
    }
    return map;
  }, [entries]);
  // Spec 0041, Entscheidung 3: the Termine of the series, computed for each shown day (a few
  // date checks per series and day).
  const seriesOn = (date: ISODate): MealPlanEntry[] =>
    seriesList.length === 0 ? [] : seriesPlanEntries(seriesList, exceptions, date, date);
  const dayEntries = (date: ISODate) => {
    const all = entriesForDay([...(byDate.get(date) ?? []), ...seriesOn(date)], date, slotOrder);
    return sport ? all.filter(sport.shows) : all;
  };
  /** Sport: the days with a shown entry, one by one (a year is 366 small look-ups). */
  const sportPlannedDays = (from: ISODate, to: ISODate) => {
    const days = new Set<ISODate>();
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (dayEntries(date).length > 0) days.add(date);
    }
    return days;
  };

  return {
    today,
    household,
    entries,
    /** For the kind role of an entry: a collection is "Sammlung" (spec 0009, E8). */
    recipesById,
    members,
    membersById,
    trips,
    chores: sport ? [] : chores,
    events,
    slots,
    slotOrder,
    stripes,
    /**
     * The entries of a day, by Tageszeit and kind (spec 0004, AC-002), with the Termine of the
     * series on that day (spec 0041, REQ-003).
     */
    dayEntries,
    /** The days from…to with an entry or a Termin of a series: the dots of the year (spec 0084). */
    plannedDays: (from: ISODate, to: ISODate) =>
      sport ? sportPlannedDays(from, to) : plannedDays(entries, seriesList, exceptions, from, to),
    /** Spec 0136: the calendar is Sport's, reading only (REQ-004). */
    sport: sport !== undefined,
    /** Spec 0136, AC-014: an entry with a training carries the dumbbell (only in Sport). */
    hasTraining: (entry: MealPlanEntry): boolean =>
      sport ? sport.trainingsAt(entry).length > 0 : false,
    /** Spec 0041: the symbol of an activity entry (AC-005); undefined for other kinds. */
    activityIconOf: (entry: MealPlanEntry): ActivityIcon | undefined => {
      if (entry.kind !== 'activity' || entry.activityId === undefined) return undefined;
      const activity = activitiesById[entry.activityId];
      return activity ? activityIconOf(activity, kindsById) : undefined;
    },
    /**
     * "Enrico + 2" for an activity (spec 0041, AC-014), a recipe, collection or restaurant (spec
     * 0095, REQ-003); "" for free text and leftovers.
     */
    peopleOf: (entry: MealPlanEntry): string =>
      entry.kind === 'text' || entry.kind === 'leftovers'
        ? ''
        : peopleLabel(entry.eaterIds, entry.guests, membersById),
    /**
     * The text of an entry's row: a collection with the number of its recipes (spec 0009,
     * AC-022), a restaurant or activity with its time, "Trattoria Da Enzo (Tisch für 6) · 19:30" (spec 0021).
     */
    lineTitleOf: (entry: MealPlanEntry) =>
      withTime(
        entryLineLabel(
          entry,
          entryTitle(entry, recipesById, entries, restaurantsById, activitiesById),
          book,
        ),
        entryTime(entry),
        entryEndTime(entry),
      ),
    /** The stripe carries the bag icon: its trip has a packing list (spec 0012, AC-046). */
    hasPackingList: (stripe: TripStripe) => stripeHasPackingList(stripe, listBags),
    /** Names of the members away on that day, for the day's screen-reader text (spec 0016). */
    travellerNames: (date: ISODate): string[] =>
      travellersOn(
        members.map((member) => member.id),
        date,
        trips,
      ).map((id) => membersById[id]?.name ?? 'Jemand'),
    /** The household row from…to (both inclusive), by date. */
    householdRow: (from: ISODate, to: ISODate): Record<ISODate, HouseholdRowItem[]> =>
      sport ? {} : householdRow({ chores, events, members, trips, from, to, today }),
  };
}

export type CalendarData = ReturnType<typeof useCalendarData>;

/** One kind role per item of the day, `choreCount` chores included (dots and screen readers). */
export function dayRoles(data: CalendarData, date: ISODate, choreCount = 0): KindRole[] {
  const roles = data.dayEntries(date).map((entry) => entryKindRole(entry, data.recipesById));
  return choreCount > 0 ? [...roles, ...Array<KindRole>(choreCount).fill('chore')] : roles;
}

/**
 * "Freitag, 27. November: 1 Aktivität, 1 Rezept, 2 Essen, Nadja unterwegs" (spec 0016, platforms;
 * spec 0021, AC-013: free text and leftovers are "Essen").
 */
export function dayLabel(data: CalendarData, date: ISODate, choreCount = 0): string {
  const roles: CountRole[] = data
    .dayEntries(date)
    .map((entry) => entryCountRole(entry, data.recipesById));
  if (choreCount > 0) roles.push(...Array<CountRole>(choreCount).fill('chore'));
  return dayA11yLabel(date, roles, data.travellerNames(date));
}

/** "Enrico", "Enrico und Nadja", "Ganzer Haushalt": who a stripe stands for. */
export function stripeWho(stripe: TripStripe, membersById: Record<Id, Member>): string {
  if (stripe.household) return 'Ganzer Haushalt';
  const names = stripe.memberIds.map((id) => membersById[id]?.name ?? 'Jemand');
  if (names.length <= 1) return names[0] ?? 'Jemand';
  return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1] ?? ''}`;
}
