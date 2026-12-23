import {
  useActivitiesById,
  useActivitySeries,
  useActivitySeriesExceptions,
  useChoreEvents,
  useChores,
  useMembers,
  usePlanEntries,
  useRecipesById,
  useRestaurantsById,
  useSeriesNotes,
  useToday,
  useTrips,
} from '@housekeeping/api';
import {
  choresMovedBy,
  seriesPlanEntries,
  tripCooks,
  tripSavedText,
  tripStandIns,
  type Trip,
} from '@housekeeping/core';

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
  const events = useChoreEvents();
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
    const was = { members, trips: before ? [...others, before] : others };
    const now = { members, trips: [...others, after] };
    const moved = choresMovedBy(chores, today, was, now);
    // Spec 0215, REQ-017 (L14-08): who takes over, and who still cooks by the plan while away.
    // Spec 0218, REQ-006 (L15-05): every time on the trip days, with its day.
    const standIns = tripStandIns({ chores, events, today, before: was, after: now });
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
    const cooks =
      after.kind === 'holiday' || household
        ? []
        : tripCooks(
            entries,
            {
              from: after.from,
              to: after.to,
              memberIds: after.members.map((person) => person.memberId),
              draft: after.draft === true,
            },
            members,
          );
    return tripSavedText({ moved: moved.map((chore) => chore.title), planned, standIns, cooks });
  };
}
