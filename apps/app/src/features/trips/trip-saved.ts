/**
 * What is planned on the days of a trip of the whole household (spec 0205, REQ-015, L12-10), for
 * the hint after saving it: each title once, in the order of the days. A trip of some members, or
 * a draft, leaves the plan as it is: nothing to name.
 */
export function plannedOnTripDays<Entry extends { date?: string | null }>(
  entries: readonly Entry[],
  trip: { from: string; to: string; household: boolean; draft: boolean },
  title: (entry: Entry) => string | undefined,
): string[] {
  if (!trip.household || trip.draft) return [];
  const onTrip = entries
    .filter((entry) => entry.date && trip.from <= entry.date && entry.date <= trip.to)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const titles = onTrip.flatMap((entry) => title(entry) ?? []);
  return [...new Set(titles)];
}
