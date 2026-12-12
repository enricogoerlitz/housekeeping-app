import {
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useHousehold,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
} from '@housekeeping/api';
import {
  entriesForDay,
  seriesPlanEntries,
  type ISODate,
  type MealPlanEntry,
} from '@housekeeping/core';
import { useMemo } from 'react';

import { entryTitle } from '@/features/meal-plan/labels';

// The day's entries and their names for the Termin of a training (spec 0158). A module of their own,
// so `plan-choice` and `workout-calendar` do not import each other.

/** The entries and Termine of a day, as the calendar orders them. */
export function useDayEntries(date: ISODate): MealPlanEntry[] {
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const household = useHousehold();
  return useMemo(
    () =>
      entriesForDay(
        [
          ...entries.filter((entry) => entry.date === date),
          ...seriesPlanEntries(series, exceptions, date, date),
        ],
        date,
        household.mealSlots.map((slot) => slot.id),
      ),
    [entries, series, exceptions, household.mealSlots, date],
  );
}

/** „McFit“: what an entry is called (with its Zusatz). */
export function useEntryName(): (entry: MealPlanEntry) => string {
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  const entries = usePlanEntries();
  return (entry) => entryTitle(entry, recipesById, entries, restaurantsById, activitiesById);
}
