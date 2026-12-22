import {
  useTrips,
  useActivitiesById,
  useActivityKindsById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useSeriesNotes,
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
  useCurrentMemberId,
  useSportColors,
  useSportTypes,
  useWorkouts,
  type WorkoutListItem,
} from '@housekeeping/api';
import {
  calendarTrainingLine,
  togetherRows,
  trainingIndex,
  type TogetherRow,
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
  type ISODate,
  type KindRole,
  type MealPlanEntry,
  type Member,
  shownActivityIcon,
  type ShownActivityIcon,
} from '@housekeeping/core';
import { useMemo } from 'react';

import { entryEndTime, entryTime, entryTitle } from '@/features/meal-plan/labels';
import { firstName } from '@/features/sport/sport-labels';

/** Spec 0158, REQ-003: one line of trainings under an entry, a group as one. */
export interface CalendarTraining {
  row: TogetherRow<WorkoutListItem>;
  /** „Enrico · Push“, „Enrico + Nadja · Push“. */
  label: string;
  /** The person colours, a ring while the training is planned. */
  dots: { id: string; color: string | undefined; planned: boolean }[];
}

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
  // Spec 0162: each Termin with its own Notiz (the symbol and tooltip of the calendar).
  const seriesNotes = useSeriesNotes();
  const workouts = useWorkouts();
  const me = useCurrentMemberId();
  const sportColors = useSportColors();
  const sportTypes = useSportTypes();

  const slots = household.mealSlots;
  const slotOrder = useMemo(() => slots.map((slot) => slot.id), [slots]);
  const stripes = useMemo(() => tripStripes(trips, members), [trips, members]);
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
    seriesList.length === 0
      ? []
      : seriesPlanEntries(seriesList, exceptions, date, date, seriesNotes);
  // Spec 0158, REQ-003: the trainings of each entry, grouped by link once per render.
  const trainingsAt = useMemo(
    () => trainingIndex(workouts, { series: seriesList, exceptions }),
    [workouts, seriesList, exceptions],
  );
  const firstNames = useMemo(
    () =>
      Object.fromEntries(
        Object.values(membersById).map((member) => [member.id, firstName(member.name)]),
      ),
    [membersById],
  );
  const allMemberIds = useMemo(() => members.map((member) => member.id), [members]);
  const dayEntries = (date: ISODate) =>
    entriesForDay([...(byDate.get(date) ?? []), ...seriesOn(date)], date, slotOrder);

  return {
    today,
    household,
    entries,
    /** For the kind role of an entry: a collection is "Sammlung" (spec 0009, E8). */
    recipesById,
    members,
    membersById,
    trips,
    chores,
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
      plannedDays(entries, seriesList, exceptions, from, to),
    /** Spec 0041: the symbol of an activity entry (AC-005); undefined for other kinds. */
    activityIconOf: (entry: MealPlanEntry): ShownActivityIcon | undefined => {
      if (entry.kind !== 'activity' || entry.activityId === undefined) return undefined;
      const activity = activitiesById[entry.activityId];
      // Spec 0201, REQ-016: a sport activity shows the symbol of its Sportart.
      return activity ? shownActivityIcon(activity, kindsById) : undefined;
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
    /**
     * Spec 0158, REQ-003: the trainings at an entry or Termin, one line per group, everyone's (no
     * person filter); empty for an entry without any.
     */
    trainingsOf: (entry: MealPlanEntry): CalendarTraining[] => {
      const at = trainingsAt(entry);
      if (at.length === 0) return [];
      return togetherRows(at, workouts, me, allMemberIds).map((row) => ({
        row,
        label: calendarTrainingLine(row, firstNames, sportTypes),
        dots: row.members.map((workout) => ({
          id: workout.id,
          color: workout.memberId === null ? undefined : sportColors[workout.memberId],
          planned: workout.status === 'planned',
        })),
      }));
    },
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
      householdRow({ chores, events, members, trips, from, to, today }),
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
