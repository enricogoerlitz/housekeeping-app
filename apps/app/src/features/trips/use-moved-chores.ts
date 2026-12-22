import {
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useChores,
  useMembers,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
  useSeriesNotes,
  useToday,
  useTrips,
} from '@housekeeping/api';
import { choresMovedBy, seriesPlanEntries, tripSavedText, type Trip } from '@housekeeping/core';

import { plannedTitle } from '@/features/today/planned-title';

import { plannedOnTripDays } from './trip-saved';

/**
 * The hint after saving an entry of "Urlaub & Reisen" (spec 0080, Risiken; spec 0205, REQ-015,
 * L12-10): "2 Aufgaben verschieben sich: Staubsaugen, Bad putzen · An den Reisetagen geplant:
 * Bouldern". `before` is undefined for a new entry.
 */
export function useMovedChoresText(): (
  before: Trip | undefined,
  after: Trip,
) => string | undefined {
  const chores = useChores();
  const members = useMembers();
  const trips = useTrips();
  const today = useToday();
  const entries = usePlanEntries();
  const series = useActivitySeries();
  const exceptions = useActivitySeriesExceptions();
  const notes = useSeriesNotes();
  const recipesById = useRecipesById();
  const restaurantsById = useRestaurantsById();
  const activitiesById = useActivitiesById();
  return (before, after) => {
    const others = trips.filter((trip) => trip.id !== before?.id);
    const moved = choresMovedBy(
      chores,
      today,
      { members, trips: before ? [...others, before] : others },
      { members, trips: [...others, after] },
    );
    const plan = [
      ...entries,
      ...seriesPlanEntries(series, exceptions, after.from, after.to, notes),
    ];
    // Only a Reise makes people away (core `tripsAway`); an Urlaub at home leaves the plan as is.
    const household =
      after.kind !== 'holiday' &&
      members.length > 0 &&
      members.every((member) => after.members.some((person) => person.memberId === member.id));
    const planned = plannedOnTripDays(
      plan,
      { from: after.from, to: after.to, household, draft: after.draft === true },
      (entry) => plannedTitle(entry, recipesById, plan, restaurantsById, activitiesById),
    );
    return tripSavedText({ moved: moved.map((chore) => chore.title), planned });
  };
}
