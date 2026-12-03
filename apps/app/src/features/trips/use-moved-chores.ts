import { useChores, useMembers, useToday, useTrips } from '@housekeeping/api';
import { choresMovedBy, movedChoresText, type Trip } from '@housekeeping/core';

/**
 * The hint after saving an entry of "Urlaub & Reisen" when chores move with it (spec 0080,
 * Risiken): "1 Aufgabe verschiebt sich". `before` is undefined for a new entry.
 */
export function useMovedChoresText(): (
  before: Trip | undefined,
  after: Trip,
) => string | undefined {
  const chores = useChores();
  const members = useMembers();
  const trips = useTrips();
  const today = useToday();
  return (before, after) => {
    const others = trips.filter((trip) => trip.id !== before?.id);
    const moved = choresMovedBy(
      chores,
      today,
      { members, trips: before ? [...others, before] : others },
      { members, trips: [...others, after] },
    );
    return movedChoresText(moved.length);
  };
}
