import { formatShortDate, weekdayShort } from './dates';
import type { Id, ISODate, MealPlanEntry, SelectionItem } from './types';

function entryItemId(entry: MealPlanEntry, kind: SelectionItem['kind']): string | undefined {
  if (entry.kind !== kind) return undefined;
  if (kind === 'recipe') return entry.recipeId;
  return kind === 'restaurant' ? entry.restaurantId : entry.activityId;
}

/**
 * When a pick of the "Auswahl" is planned next (spec 0070, AC-031): "eingeplant Do 3.12." for the
 * first day from today on, "vorgemerkt" when it is planned only without a day, otherwise nothing.
 */
export function selectionPlannedLabel(
  entries: readonly MealPlanEntry[],
  item: Pick<SelectionItem, 'kind' | 'itemId'>,
  today: ISODate,
): string | undefined {
  let next: ISODate | undefined;
  let noted = false;
  for (const entry of entries) {
    if (entryItemId(entry, item.kind) !== item.itemId) continue;
    if (entry.date === null) noted = true;
    else if (entry.date >= today && (next === undefined || entry.date < next)) next = entry.date;
  }
  if (next) return `eingeplant ${weekdayShort(next)} ${formatShortDate(next)}`;
  return noted ? 'vorgemerkt' : undefined;
}

/** The ids of one kind in the "Auswahl", for the filter "Auswahl" of each list (spec 0070, AC-033). */
export function selectedIdsOf(
  items: readonly SelectionItem[],
  kind: SelectionItem['kind'],
): ReadonlySet<Id> {
  return new Set(items.filter((item) => item.kind === kind).map((item) => item.itemId));
}
