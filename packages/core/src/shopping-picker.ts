// Step 1 of "Auf die Einkaufsliste" (spec 0006, REQ-008; spec 0025, REQ-001): which plan entries
// the window shows for seven days from a start day and which of them start out selected.
import {
  collectionContributions,
  collectionRecipeCountLabel,
  contentsInBook,
  type RecipeBook,
} from './collections';
import { dateRangeLabel } from './calendar';
import { addDays, isoWeekNumber, parseISODate, startOfWeek, weekdayShort } from './dates';
import { entriesForDay, orderSlotEntries } from './meal-plan';
import { contributionsFromEntry } from './shopping';
import type { Id, ISODate, MealPlanEntry, Recipe, ShoppingItem } from './types';

/**
 * True when the entry can bring something onto the list: a recipe entry whose recipe yields at
 * least one contribution. Restaurants, activities, free text and leftovers have nothing to buy;
 * a recipe without ingredients (or only "skip" ones) is left out like them (AC-061, Offene Frage 5),
 * and so is a collection without anything to buy in it or its recipes (spec 0009, REQ-008).
 */
export function canPutOnList(
  entry: MealPlanEntry,
  recipe: Recipe | undefined,
  book: RecipeBook,
): boolean {
  if (entry.kind !== 'recipe' || recipe === undefined) return false;
  // The pantry flag does not decide whether something is bought, so no articles are needed here.
  if (recipe.kind === 'collection') {
    return (
      collectionContributions(
        recipe,
        contentsInBook(recipe, book),
        {},
        { portions: entry.portions },
      ).length > 0
    );
  }
  return contributionsFromEntry(entry, recipe, {}, '').length > 0;
}

/**
 * The same rule for a recipe put on the list straight from its page with the portions and variants
 * shown there (AC-060): it needs at least one ingredient to buy.
 */
export function canPutRecipeOnList(
  recipe: Recipe,
  portions: number,
  variants: MealPlanEntry['variants'],
): boolean {
  const entry: MealPlanEntry = {
    id: '',
    date: null,
    slotId: '',
    kind: 'recipe',
    recipeId: recipe.id,
    eaterIds: [],
    guests: 0,
    portions,
    variants,
    sort: 0,
  };
  return contributionsFromEntry(entry, recipe, {}, '').length > 0;
}

/** The row of step 1: "Grillabend (2 Rezepte)" for a collection, "Sommerfest" without recipes. */
export function listPickerEntryLabel(recipe: Recipe, book: RecipeBook): string {
  if (recipe.kind !== 'collection') return recipe.title;
  const count = collectionRecipeCountLabel(contentsInBook(recipe, book).length);
  return count === '' ? recipe.title : `${recipe.title} (${count})`;
}

/** Plan entries with a contribution on one of the given items, open or checked (REQ-008). */
export function entryIdsOnList(items: readonly ShoppingItem[]): Set<Id> {
  const ids = new Set<Id>();
  for (const item of items) {
    for (const contribution of item.contributions) {
      if (contribution.source.kind === 'recipe' && contribution.source.entryId !== undefined) {
        ids.add(contribution.source.entryId);
      }
    }
  }
  return ids;
}

export interface ListPickerInput extends RecipeBook {
  entries: readonly MealPlanEntry[];
  /** All items of the list, open and checked. */
  items: readonly ShoppingItem[];
  today: ISODate;
  /** First day of the seven shown (listPickerStart, shiftListPickerStart); never before today. */
  start: ISODate;
  /** Meal slot ids in their order, for the order of entries within a day. */
  slotOrder: readonly Id[];
}

export interface ListPickerEntry {
  entry: MealPlanEntry;
  recipe: Recipe;
  /** listPickerEntryLabel: the title, for a collection with the number of its recipes. */
  label: string;
  /** "steht schon auf der Liste". */
  onList: boolean;
}

export interface ListPickerDay {
  date: ISODate;
  isToday: boolean;
  entries: ListPickerEntry[];
}

export interface ListPickerGroup {
  weekNumber: number;
  /**
   * "KW 48 · 23.–28. Nov": the week and the days of it that the page shows; "KW 48" when it is the
   * only week with something to show (spec 0187, REQ-009).
   */
  label: string;
  /** Only days with something to put on the list. */
  days: ListPickerDay[];
}

export interface ListPickerPage {
  start: ISODate;
  /** The last of the seven days. */
  end: ISODate;
  /** "22.–28. Nov", "29. Nov – 5. Dez". */
  title: string;
  /** Weeks with at least one day to show; empty when nothing is planned (AC-006). */
  groups: ListPickerGroup[];
  /** "Vorgemerkt": entries without a day, the same on every page. */
  parked: ListPickerEntry[];
  /** ‹ is possible: the page does not start today. */
  canGoBack: boolean;
}

/** How many days one page of "Was soll auf die Liste?" shows (spec 0025, REQ-001). */
export const LIST_PICKER_DAYS = 7;

/**
 * The first day of the window (Decision 2): from the calendar the Monday of the week shown there
 * when it lies after today, else today (AC-003, AC-004).
 */
export function listPickerStart(today: ISODate, calendarWeek?: ISODate): ISODate {
  if (calendarWeek === undefined) return today;
  const monday = startOfWeek(calendarWeek);
  return monday > today ? monday : today;
}

/** ‹ and › move by seven days; ‹ never goes before today (AC-002, AC-003). */
export function shiftListPickerStart(start: ISODate, today: ISODate, direction: 1 | -1): ISODate {
  const next = addDays(start, direction * LIST_PICKER_DAYS);
  return next < today ? today : next;
}

function pickerEntries(
  entries: MealPlanEntry[],
  book: RecipeBook,
  onList: ReadonlySet<Id>,
): ListPickerEntry[] {
  return entries.flatMap((entry) => {
    const recipe = entry.recipeId === undefined ? undefined : book.recipesById[entry.recipeId];
    return recipe !== undefined && canPutOnList(entry, recipe, book)
      ? [{ entry, recipe, label: listPickerEntryLabel(recipe, book), onList: onList.has(entry.id) }]
      : [];
  });
}

/**
 * What the window shows for seven days from `start`: the days with eligible recipe entries,
 * grouped by calendar week, then "Vorgemerkt" (REQ-001).
 */
export function listPickerPage(input: ListPickerInput): ListPickerPage {
  const onList = entryIdsOnList(input.items);
  const entries = [...input.entries];
  const dates = Array.from({ length: LIST_PICKER_DAYS }, (_, index) => addDays(input.start, index));
  const end = dates[dates.length - 1] ?? input.start;

  const groups: ListPickerGroup[] = [];
  for (const date of dates) {
    const weekNumber = isoWeekNumber(date);
    const weekDays = dates.filter((day) => startOfWeek(day) === startOfWeek(date));
    let group = groups.find((candidate) => candidate.weekNumber === weekNumber);
    if (!group) {
      const first = weekDays[0] ?? date;
      const last = weekDays[weekDays.length - 1] ?? date;
      group = { weekNumber, label: `KW ${weekNumber} · ${dateRangeLabel(first, last)}`, days: [] };
      groups.push(group);
    }
    const dayEntries = pickerEntries(
      entriesForDay(entries, date, [...input.slotOrder]),
      input,
      onList,
    );
    if (dayEntries.length > 0) {
      group.days.push({ date, isToday: date === input.today, entries: dayEntries });
    }
  }

  const slotPosition = (entry: MealPlanEntry): number => {
    const index = input.slotOrder.indexOf(entry.slotId);
    return index === -1 ? input.slotOrder.length : index;
  };
  // orderSlotEntries sets the order within a slot; the stable sort then groups by slot.
  const parked = orderSlotEntries(entries.filter((entry) => entry.date === null)).sort(
    (a, b) => slotPosition(a) - slotPosition(b),
  );

  // Spec 0187, REQ-009 (B10-11): a week standing alone names no days; its days ("22.–27. Dez")
  // would differ from the title ("22.–28. Dez") when the next week has nothing to show.
  const filled = groups.filter((group) => group.days.length > 0);
  const shownGroups =
    filled.length === 1
      ? filled.map((group) => ({ ...group, label: `KW ${group.weekNumber}` }))
      : filled;

  return {
    start: input.start,
    end,
    title: dateRangeLabel(input.start, end),
    groups: shownGroups,
    parked: pickerEntries(parked, input, onList),
    canGoBack: input.start > input.today,
  };
}

/**
 * Entry ids selected when the window opens (Decision 2): entries of the start page that are not
 * on the list yet. Other pages and "Vorgemerkt" start unselected.
 */
export function listPickerPreselection(input: ListPickerInput): Id[] {
  return listPickerPage(input).groups.flatMap((group) =>
    group.days.flatMap((day) =>
      day.entries.filter((row) => !row.onList).map((row) => row.entry.id),
    ),
  );
}

/**
 * A tap on a day (Offene Frage 4c): selects all its entries; when all are selected already,
 * deselects them. Returns a new set.
 */
export function toggleDaySelection(selected: ReadonlySet<Id>, dayEntryIds: readonly Id[]): Set<Id> {
  const next = new Set(selected);
  const allSelected = dayEntryIds.every((id) => selected.has(id));
  for (const id of dayEntryIds) {
    if (allSelected) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** The head of a day in the window: "So 22 · heute", "Mo 23". */
export function listPickerDayLabel(day: Pick<ListPickerDay, 'date' | 'isToday'>): string {
  const label = `${weekdayShort(day.date)} ${parseISODate(day.date).getDate()}`;
  return day.isToday ? `${label} · heute` : label;
}

/**
 * Spec 0207, REQ-018 (L13-08): the dishes chosen on another page of step 1 count in "Weiter: 4
 * Gerichte" too; the line under the buttons says how many, "Davon 2 Gerichte außerhalb 27. Nov –
 * 3. Dez". "Vorgemerkt" stands on every page. Undefined when every chosen dish is on the page.
 */
export function listPickerElsewhere(
  page: ListPickerPage,
  chosen: readonly Id[],
): string | undefined {
  const shown = new Set(
    [
      ...page.groups.flatMap((group) => group.days.flatMap((day) => day.entries)),
      ...page.parked,
    ].map((row) => row.entry.id),
  );
  const elsewhere = chosen.filter((id) => !shown.has(id)).length;
  if (elsewhere === 0) return undefined;
  return `Davon ${elsewhere} ${elsewhere === 1 ? 'Gericht' : 'Gerichte'} außerhalb ${page.title}`;
}

/** The button of step 1: "Weiter: 3 Gerichte", "Weiter: 1 Gericht", "Weiter" when none is chosen. */
export function listPickerContinueLabel(dishes: number, recurring = 0): string {
  const parts = [
    dishes > 0 ? `${dishes} ${dishes === 1 ? 'Gericht' : 'Gerichte'}` : '',
    // Spec 0060, AC-024: Dauerposten chosen under "Regelmäßig".
    recurring > 0 ? `${recurring} Dauerposten` : '',
  ].filter(Boolean);
  return parts.length === 0 ? 'Weiter' : `Weiter: ${parts.join(' · ')}`;
}

/**
 * Spec 0180, REQ-001 (E8-01): whether step 1 of "Auf die Einkaufsliste" holds a choice of the
 * person: a dish selected or deselected against what it opened with, a recipe or a Dauerposten
 * chosen. Only then closing asks first.
 */
export function listPickEdited(input: {
  selected: ReadonlySet<Id>;
  preselected: readonly Id[];
  /** Recipes chosen with "Rezept wählen …". */
  chosen: number;
  /** Dauerposten chosen. */
  recurring: number;
}): boolean {
  const { selected, preselected } = input;
  return (
    input.chosen > 0 ||
    input.recurring > 0 ||
    selected.size !== new Set(preselected).size ||
    preselected.some((id) => !selected.has(id))
  );
}

/**
 * Spec 0180, REQ-001 (E8-01): what the pantry check of step 2 is made from, as one key. "Zurück"
 * (or a drag down) and "Weiter" with the same key keep the amounts, swaps and ticks set there.
 */
export function listPickKey(input: {
  entryIds: readonly Id[];
  recipes: readonly { recipeId: Id; portions: number; variants?: unknown }[];
  recurringIds: readonly Id[];
}): string {
  const sorted = (values: readonly string[]) => [...values].sort();
  return JSON.stringify([
    sorted(input.entryIds),
    sorted(input.recipes.map((recipe) => JSON.stringify(recipe))),
    sorted(input.recurringIds),
  ]);
}

/** What step 2 of "Auf die Einkaufsliste" shows that the person can change (spec 0183). */
export interface PantryCheckState {
  /** Each row by its key with the amount it shows, swaps included. */
  rows: readonly { key: string; amount: string }[];
  /** The keys of the rows that go on the list. */
  kept: Iterable<string>;
  /** "Für N Personen" of a single recipe. */
  people?: number;
  /** The portions per variant of a single recipe. */
  split?: unknown;
}

/** A value as text with its keys in order, so two equal states read alike. */
function stableText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableText).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${stableText(inner)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

function pantryCheckText(state: PantryCheckState): string {
  return stableText({
    rows: state.rows.map((row) => `${row.key}\u0000${row.amount}`).sort(),
    kept: [...state.kept].sort(),
    people: state.people,
    split: state.split,
  });
}

/**
 * Spec 0183, REQ-004 (E9-08): whether step 2 of the pantry check differs from how it opened, so
 * closing asks first. A tapped amount left as it was or "Zutat tauschen" left with "Zurück" is no
 * change, as spec 0180 (E8-01) meant: measured against the start, not against taps.
 */
export function pantryCheckEdited(
  opened: PantryCheckState | undefined,
  now: PantryCheckState,
): boolean {
  return opened !== undefined && pantryCheckText(opened) !== pantryCheckText(now);
}
