// Spec 0191: who did what, said the same way everywhere (REQ-007, Z11-08), and the hint for the
// second of two people who planned the same dish in the same meal (REQ-005, Z11-06).
import { formatShortDate, weekdayShort } from './dates';
import type { Id, MealPlanEntry } from './types';

/** "von Nadja" for what someone else did; nothing for oneself or someone no longer known. */
export function doneByLabel(
  by: Id | undefined,
  me: Id,
  members: readonly { id: Id; name: string }[],
): string | undefined {
  if (by === undefined || by === me) return undefined;
  const member = members.find((candidate) => candidate.id === by);
  return member ? `von ${member.name}` : undefined;
}

/** A newly planned own entry counts this long for the hint (Entscheidung 6). */
const RECENT_MS = 2 * 60_000;

function dish(entry: MealPlanEntry): string | undefined {
  if (entry.kind === 'recipe') return entry.recipeId && `recipe:${entry.recipeId}`;
  if (entry.kind === 'restaurant') return entry.restaurantId && `restaurant:${entry.restaurantId}`;
  if (entry.kind === 'activity') return entry.activityId && `activity:${entry.activityId}`;
  return undefined;
}

const before = (a: MealPlanEntry, b: MealPlanEntry) => {
  const at = Date.parse(a.createdAt ?? '');
  const bt = Date.parse(b.createdAt ?? '');
  return at < bt || (at === bt && a.id < b.id);
};

/**
 * The own entries planned in the last 2 minutes (server time) that someone else had planned
 * before in the same meal of the same day (AC-017 to AC-020): "„Suppe“ hat Nadja schon am Do
 * 24.12., Abend geplant" (spec 0202, REQ-013). Only for whoever planned second, once per entry
 * (`seen`); both entries stay.
 */
export function duplicatePlanHints(input: {
  entries: readonly MealPlanEntry[];
  me: Id;
  now: string;
  members: readonly { id: Id; name: string }[];
  slots: readonly { id: Id; name: string }[];
  seen: ReadonlySet<Id>;
  titleOf: (entry: MealPlanEntry) => string;
}): { entryId: Id; message: string }[] {
  const now = Date.parse(input.now);
  const hints: { entryId: Id; message: string }[] = [];
  for (const mine of input.entries) {
    const key = dish(mine);
    const created = Date.parse(mine.createdAt ?? '');
    if (
      key === undefined ||
      mine.date === null ||
      mine.series !== undefined ||
      mine.updatedBy !== input.me ||
      input.seen.has(mine.id) ||
      Number.isNaN(created) ||
      now - created > RECENT_MS
    ) {
      continue;
    }
    const first = input.entries.find(
      (other) =>
        other.id !== mine.id &&
        other.updatedBy !== input.me &&
        other.date === mine.date &&
        other.slotId === mine.slotId &&
        other.series === undefined &&
        dish(other) === key &&
        before(other, mine),
    );
    if (!first || mine.date === null) continue;
    const slot = input.slots.find((candidate) => candidate.id === mine.slotId)?.name ?? '';
    // Spec 0202, REQ-013 (Z12-09): the person without brackets ("Nadja (Test)" has its own).
    const by =
      first.updatedBy === input.me
        ? undefined
        : input.members.find((member) => member.id === first.updatedBy)?.name;
    const day = `${weekdayShort(mine.date)} ${formatShortDate(mine.date)}`;
    const title = input.titleOf(mine);
    hints.push({
      entryId: mine.id,
      message: by
        ? `„${title}“ hat ${by} schon am ${day}, ${slot} geplant`
        : `„${title}“ steht schon am ${day}, ${slot}`,
    });
  }
  return hints;
}
