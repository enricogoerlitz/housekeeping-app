import { seriesPlanEntries } from './activity-series';
import { addDays } from './dates';
import type {
  ActivitySeries,
  ActivitySeriesException,
  CollectionRecipe,
  Id,
  ISODate,
  MealPlanEntry,
} from './types';
import { ratedTargetId, type RatableKind } from './visit-ratings';

// Spec 0122 "Geplant": the coming times of a recipe, restaurant or activity, above its visits.

/** One coming time: a single plan entry, or the next Termin of a series (with its series). */
export interface PlannedVisit {
  entry: MealPlanEntry;
  series?: ActivitySeries;
}

// As far as "Serie bearbeiten" looks for a Termin: a yearly one and "alle 52 Wochen" (Entscheidung 5).
const SEARCH_DAYS = 800;

/**
 * Every single entry from tomorrow on (today's are visits, Entscheidung 1) and the next Termin of
 * every series from today on, never more than one per series (REQ-002); by day, then time. A recipe
 * also counts the collections it is in, as "Gekocht" does. Entries without a day are left out.
 */
export function plannedVisits(
  kind: RatableKind,
  id: Id,
  entries: readonly MealPlanEntry[],
  collectionRecipes: readonly CollectionRecipe[],
  seriesList: readonly ActivitySeries[],
  exceptions: readonly ActivitySeriesException[],
  today: ISODate,
): PlannedVisit[] {
  const targets = new Set([id]);
  if (kind === 'recipe') {
    for (const row of collectionRecipes) if (row.recipeId === id) targets.add(row.collectionId);
  }
  const plans = (entry: MealPlanEntry) => {
    const target = entry.kind === kind ? ratedTargetId(entry) : undefined;
    return target !== undefined && targets.has(target);
  };
  const singles: PlannedVisit[] = entries
    .filter((entry) => entry.date !== null && entry.date > today && plans(entry))
    .map((entry) => ({ entry }));
  const termine = seriesList.flatMap((series): PlannedVisit[] => {
    const next = seriesPlanEntries([series], exceptions, today, addDays(today, SEARCH_DAYS))[0];
    return next && plans(next) ? [{ entry: next, series }] : [];
  });
  return [...singles, ...termine].sort(
    (a, b) =>
      (a.entry.date ?? '').localeCompare(b.entry.date ?? '') ||
      (a.entry.startsAt ?? '').localeCompare(b.entry.startsAt ?? '') ||
      (a.entry.id < b.entry.id ? -1 : 1),
  );
}
