import { formatShortDate, weekdayShort } from './dates';
import type { Id, ISODate, Member, MealPlanEntry } from './types';

// Spec 0215 (Review 14, Alltag): what removing, planning and travelling do to the rest of the meal
// plan, said where it happens.

/** "Di 29.12." */
const dayLabel = (date: ISODate) => `${weekdayShort(date)} ${formatShortDate(date)}`;

function joinAnd(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} und ${parts[parts.length - 1] ?? ''}`;
}

/**
 * Spec 0215, REQ-014 (L14-05): the leftovers that go with a dish removed from the plan. A dish not
 * cooked yet (today, later, vorgemerkt) leaves no leftovers: all of its leftovers go. Of a dish of
 * an earlier day the leftovers were there and stay, unless they have no dish of their own (spec
 * 0021: they mean nothing without it), as `removePlanEntry` always did.
 */
export function leftoversGoingWith(
  entries: readonly MealPlanEntry[],
  entryId: Id,
  today: ISODate,
): MealPlanEntry[] {
  const dish = entries.find((entry) => entry.id === entryId);
  const cooked = dish?.date !== null && dish?.date !== undefined && dish.date < today;
  return entries.filter(
    (entry) =>
      entry.kind === 'leftovers' &&
      entry.leftoversOfEntryId === entryId &&
      (!entry.recipeId || !cooked),
  );
}

/** "Die Reste am Di 29.12. werden mit entfernt." for the question; undefined without leftovers. */
export function leftoversGoText(going: readonly MealPlanEntry[]): string | undefined {
  if (going.length === 0) return undefined;
  const days = [
    ...new Set(going.flatMap((entry) => (entry.date === null ? [] : [entry.date]))),
  ].sort();
  const when = days.length > 0 ? ` am ${joinAnd(days.map(dayLabel))}` : '';
  return `Die Reste${when} werden mit entfernt.`;
}

const DISH_KINDS: ReadonlySet<MealPlanEntry['kind']> = new Set(['recipe', 'text', 'leftovers']);

/**
 * Spec 0215, REQ-015 (L14-06): planning a restaurant on a meal that already has a dish (or a dish
 * on a meal at a restaurant) says so while the window is open: "Am Abend ist schon „Quinoa-Bowl“
 * geplant." Activities eat nothing; undefined when the meal is free or without a day.
 */
export function mealClashHint(input: {
  kind: MealPlanEntry['kind'];
  entries: readonly MealPlanEntry[];
  date: ISODate | null;
  slotId: Id;
  slotName: string;
  titleOf: (entry: MealPlanEntry) => string | undefined;
}): string | undefined {
  if (input.date === null || input.kind === 'activity') return undefined;
  const clashes = (other: MealPlanEntry['kind']) =>
    input.kind === 'restaurant' ? DISH_KINDS.has(other) : other === 'restaurant';
  const titles = input.entries
    .filter(
      (entry) => entry.date === input.date && entry.slotId === input.slotId && clashes(entry.kind),
    )
    .flatMap((entry) => input.titleOf(entry) ?? []);
  if (titles.length === 0) return undefined;
  return `Am ${input.slotName} ist schon ${joinAnd(titles.map((title) => `„${title}“`))} geplant.`;
}

/**
 * Spec 0215, REQ-016 (L14-07): the meal leftovers start in when added to a day as a whole: the
 * preferred one ("Abend") while nothing to eat stands there, else the latest free one before it
 * ("Mittag"), else the first free one after it; all taken: the preferred one as before.
 */
export function freeSlotFor(
  order: readonly Id[],
  taken: readonly Id[],
  preferred: Id,
  allowed: (slotId: Id) => boolean = () => true,
): Id {
  const free = (slotId: Id) => !taken.includes(slotId) && allowed(slotId);
  if (free(preferred)) return preferred;
  const at = order.indexOf(preferred);
  const before = order.slice(0, Math.max(at, 0)).reverse();
  const after = at < 0 ? [] : order.slice(at + 1);
  return [...before, ...after].find(free) ?? preferred;
}

/** The meals of a day something to eat stands in (spec 0215, REQ-016): dishes and restaurants. */
export function eatingSlotIds(entries: readonly MealPlanEntry[], date: ISODate | null): Id[] {
  if (date === null) return [];
  return entries
    .filter(
      (entry) => entry.date === date && (DISH_KINDS.has(entry.kind) || entry.kind === 'restaurant'),
    )
    .map((entry) => entry.slotId);
}

/**
 * Spec 0215, REQ-017 (L14-08): who cooks by the plan on a day of their own trip, for the hint after
 * saving it: "Enrico am Mi 30.12. und Do 31.12.", one line per cook, in the order of the days. A
 * draft changes nothing yet.
 */
export function tripCooks(
  entries: readonly MealPlanEntry[],
  trip: { from: ISODate; to: ISODate; memberIds: readonly Id[]; draft: boolean },
  members: readonly Member[],
): string[] {
  if (trip.draft) return [];
  const daysOf = new Map<Id, ISODate[]>();
  for (const entry of [...entries].sort((x, y) => (x.date ?? '').localeCompare(y.date ?? ''))) {
    const { date, cookId } = entry;
    if (date === null || cookId === undefined || date < trip.from || date > trip.to) continue;
    if (!trip.memberIds.includes(cookId)) continue;
    const days = daysOf.get(cookId) ?? [];
    if (!days.includes(date)) days.push(date);
    daysOf.set(cookId, days);
  }
  return [...daysOf].flatMap(([cookId, days]) => {
    const name = members.find((member) => member.id === cookId)?.name;
    return name ? [`${name} am ${joinAnd(days.map(dayLabel))}`] : [];
  });
}
