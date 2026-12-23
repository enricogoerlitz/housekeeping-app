// The one shopping list (spec 0006): Herkunft, + and −, "kauft gerade ein" and the store that
// "Einkaufen" starts with.
import { addDays, formatShortDate, startOfWeek, weekdayShort } from './dates';
import { listProgress, originLabel, summarizeItem } from './shopping';
import { runProgress } from './shopping-mode';
import type {
  ContributionSource,
  Id,
  ISODate,
  MealPlanEntry,
  Member,
  Recipe,
  ShoppingContribution,
  ShoppingItem,
  ShoppingRun,
  Store,
} from './types';

// ---------- Herkunft ----------

/**
 * The source of a contribution from a recipe. From a calendar entry the label carries the weekday,
 * "Mango-Curry (Sa)", or "(vorgemerkt)" for an entry without a day; directly from the recipe page
 * or "Rezept wählen …" (no entry) it is the title alone, "Mango-Curry". For a recipe contained in
 * a collection, `recipe` is the collection and the label names both, "Grillabend · Kartoffelsalat
 * (Sa)" (spec 0009, REQ-008).
 */
export function recipeSource(
  recipe: Pick<Recipe, 'id' | 'title'>,
  entry?: Pick<MealPlanEntry, 'id' | 'date'>,
  contained?: Pick<Recipe, 'title'>,
): Extract<ContributionSource, { kind: 'recipe' }> {
  const title = contained === undefined ? recipe.title : `${recipe.title} · ${contained.title}`;
  if (entry === undefined) return { kind: 'recipe', recipeId: recipe.id, label: title };
  const day = entryDayLabel(entry.date);
  return {
    kind: 'recipe',
    recipeId: recipe.id,
    entryId: entry.id,
    label: `${title} (${day})`,
  };
}

function entryDayLabel(date: ISODate | null): string {
  return date === null ? 'vorgemerkt' : weekdayShort(date);
}

/**
 * The label of a contribution whose plan entry moved to `date` (spec 0016, AC-017): the day at its
 * end follows, "Mango-Curry (Sa)" → "Mango-Curry (So)". A label without a day stays.
 */
export function relabelForDay(label: string, date: ISODate | null): string {
  return label.replace(/ \([^()]*\)$/, ` (${entryDayLabel(date)})`);
}

/**
 * Spec 0202, REQ-003 (L12-07): the stored label says only the weekday, "Chili (Di)"; for a plan
 * entry outside the week of `today` the shown label gets its date, "Chili (Di 29.12.)". Labels of
 * entries gone, without a day or without an entry stay; an item with nothing to change is returned
 * as it is.
 */
export function withOriginDates(
  item: ShoppingItem,
  dateOf: (entryId: Id) => ISODate | null | undefined,
  today: ISODate,
): ShoppingItem {
  let changed = false;
  const contributions = item.contributions.map((contribution) => {
    const { source } = contribution;
    if (source.kind !== 'recipe' || source.entryId === undefined) return contribution;
    const date = dateOf(source.entryId);
    // Spec 0215, REQ-018 (L14-10): the dish was taken off the plan and its share kept ("Nur
    // entfernen"): "Nudeln (Mo, entfernt)". A Termin of a series has no row of its own.
    const label =
      date === undefined && !source.entryId.includes(':')
        ? goneOriginLabel(source.label)
        : datedOriginLabel(source.label, date, today);
    if (label === source.label) return contribution;
    changed = true;
    return { ...contribution, source: { ...source, label } };
  });
  return changed ? { ...item, contributions } : item;
}

/** "Nudeln (Mo)" → "Nudeln (Mo, entfernt)"; without a day "Nudeln (entfernt)". */
function goneOriginLabel(label: string): string {
  return / \([^()]*\)$/.test(label) ? label.replace(/\)$/, ', entfernt)') : `${label} (entfernt)`;
}

/**
 * One dish's label as the list shows it (spec 0202, REQ-003): "Chili (Di)" this week, "Chili (Di
 * 29.12.)" on a `date` outside it; without a date as it is. Spec 0207, REQ-016 (L13-04): the pantry
 * check and the question on removing a dish say it the same way.
 */
export function datedOriginLabel(
  label: string,
  date: ISODate | null | undefined,
  today: ISODate,
): string {
  const from = startOfWeek(today);
  if (!date || (date >= from && date <= addDays(from, 6))) return label;
  return label.replace(/ \([^()]*\)$/, ` (${weekdayShort(date)} ${formatShortDate(date)})`);
}

/**
 * What the field "Von Hand" starts with (spec 0025, AC-010): the summed manual share as typed,
 * "500 g", "2" for a count; empty without one.
 */
export function manualAmountText(item: ShoppingItem): string {
  const manual = item.contributions.filter((contribution) => contribution.source.kind === 'manual');
  if (manual.length === 0) return '';
  const { amount } = summarizeItem({ ...item, contributions: manual });
  return amount.replace(/^(\d+(?:,\d+)?)×$/, '$1');
}

export interface OriginRow {
  /** "Lasagne (Mo)". */
  label: string;
  /** Its summed amount, "1×", "" when it brings none. */
  amount: string;
  contributionIds: Id[];
}

/**
 * The origins from recipes in "Posten bearbeiten", each with ✕ (spec 0025, AC-010): grouped by
 * label in the order they came. "von Hand" is the field, not a row.
 */
export function originRows(item: ShoppingItem): OriginRow[] {
  const byLabel = new Map<string, ShoppingContribution[]>();
  for (const contribution of item.contributions) {
    if (contribution.source.kind === 'manual') continue;
    const label = originLabel(contribution.source);
    byLabel.set(label, [...(byLabel.get(label) ?? []), contribution]);
  }
  return [...byLabel].map(([label, contributions]) => ({
    label,
    amount: summarizeItem({ ...item, contributions }).amount,
    contributionIds: contributions.map((contribution) => contribution.id),
  }));
}

/**
 * The muted line under an item in "Einkaufen" (spec 0107, REQ-001): the origins of `originRows`,
 * "Lasagne (Mo) · Pancakes (Di)"; undefined for an item only "von Hand".
 */
export function originLine(item: ShoppingItem): string | undefined {
  const labels = originRows(item).map((row) => row.label);
  return labels.length > 0 ? labels.join(' · ') : undefined;
}

/**
 * The hint under "Zusatz" when the change replaces what a recipe brought (spec 0025, AC-015,
 * AC-016): "Ersetzt den Zusatz „Fior di Latte“ aus Lasagne (Mo)", "Entfernt den Zusatz …" when it
 * is cleared. Undefined when no recipe Zusatz changes.
 */
export function noteChangeHint(item: ShoppingItem, note: string): string | undefined {
  const next = note.trim();
  const replaced = item.contributions.filter(
    (contribution) =>
      contribution.source.kind === 'recipe' &&
      contribution.note !== undefined &&
      contribution.note !== '' &&
      contribution.note !== next,
  );
  const first = replaced[0];
  if (!first) return undefined;
  const from = [...new Set(replaced.map((contribution) => originLabel(contribution.source)))];
  return `${next === '' ? 'Entfernt' : 'Ersetzt'} den Zusatz „${first.note}“ aus ${from.join(', ')}`;
}

/** A dish (recipe or collection) the open items come from (spec 0025, AC-017). */
export interface ListDish {
  recipeId: Id;
  title: string;
  /** Open items with a contribution from it. */
  items: number;
  /** "Do", "Sa 2.1.": the days of its contributions as their labels say (spec 0207, REQ-017). */
  days: string[];
  /** Its earliest planned date, for the order; undefined without one. */
  first?: ISODate;
}

export interface ListHeadline {
  open: number;
  /** In the order they were added, each once. */
  dishes: ListDish[];
  /** "14 offen · aus 4 Gerichten", "3 offen · aus 1 Gericht"; "3 offen" without dishes. */
  label: string;
}

/** A stored label without the day and the contained recipe: "Grillabend · Salat (Sa)" → "Grillabend". */
function dishTitleFromLabel(label: string): string {
  return label.replace(/ \([^()]*\)$/, '').split(' · ')[0] ?? label;
}

/**
 * The line under "Einkaufsliste" (spec 0025, REQ-005): open items and the dishes they come from,
 * counted by recipe or collection ("Gerichte", Decision 7). A dish that no longer exists is named
 * by the label stored with its contribution.
 */
export function listHeadline(
  items: readonly ShoppingItem[],
  recipesById: Readonly<Record<Id, Recipe>>,
  options: {
    /** `false` while the Einkaufsgang's banner counts (spec 0202, REQ-004): dishes only. */
    count?: boolean;
    /** The date of a plan entry, for the order of the dishes (spec 0207, REQ-017). */
    dateOf?: (entryId: Id) => ISODate | null | undefined;
  } = {},
): ListHeadline {
  const openItems = items
    .filter((item) => !item.checked)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const dishes = new Map<Id, ListDish>();
  for (const item of openItems) {
    const seen = new Set<Id>();
    for (const { source } of item.contributions) {
      if (source.kind !== 'recipe') continue;
      const dish = dishes.get(source.recipeId) ?? {
        recipeId: source.recipeId,
        title: recipesById[source.recipeId]?.title ?? dishTitleFromLabel(source.label),
        items: 0,
        days: [],
      };
      const day = / \(([^()]*)\)$/.exec(source.label)?.[1];
      const date = source.entryId ? (options.dateOf?.(source.entryId) ?? undefined) : undefined;
      dishes.set(source.recipeId, {
        ...dish,
        items: dish.items + (seen.has(source.recipeId) ? 0 : 1),
        days: day && !dish.days.includes(day) ? [...dish.days, day] : dish.days,
        ...(date && (!dish.first || date < dish.first) ? { first: date } : {}),
      });
      seen.add(source.recipeId);
    }
  }
  // Spec 0207, REQ-017 (L13-04): by date like the calendar; dishes without one keep the order they
  // were added in, after them.
  const list = [...dishes.values()].sort((a, b) =>
    a.first && b.first ? a.first.localeCompare(b.first) : a.first ? -1 : b.first ? 1 : 0,
  );
  const parts = [
    options.count === false ? '' : `${openItems.length} offen`,
    list.length === 0 ? '' : `aus ${list.length} ${list.length === 1 ? 'Gericht' : 'Gerichten'}`,
  ];
  const label = parts.filter(Boolean).join(' · ');
  return { open: openItems.length, dishes: list, label };
}

/**
 * The banner of the running Einkaufsgang on the list (spec 0202, REQ-004, L12-08): the glossary's
 * "Im Wagen" and what the gang still has open, so both numbers add up.
 */
/**
 * The hint when an item went from the list while its window was open (spec 0025, AC-027). Spec
 * 0207, REQ-014 (Z13-04): a typed Zusatz or amount went with it; the hint names it so it can be
 * typed again.
 */
export function itemGoneMessage(name: string, typed: string | undefined): string {
  const gone = `${name} steht nicht mehr auf der Liste`;
  const kept = typed?.trim();
  return kept ? `${gone}. Nicht gespeichert: „${kept}“` : gone;
}

export function runBannerText(progress: { done: number; total: number }): string {
  return `Einkauf läuft · ${progress.done} im Wagen, ${progress.total - progress.done} offen`;
}

/**
 * The line under a pantry-check row (spec 0196, REQ-003): what the recipes ask for in total and,
 * when every dish brings 1× (Einkaufsregel "Anzahl"), that the count is one per dish. Several
 * sources stand with commas, so "Grillabend · Nudelsalat (Sa)" stays one.
 */
export function pantrySourceLine(row: {
  recipeAmount?: string;
  sources: readonly string[];
  /** Every contribution is 1× from a dish. */
  perDish: boolean;
}): string {
  const sources = row.sources.join(', ');
  if (row.sources.length <= 1) {
    return row.recipeAmount ? `${row.recipeAmount} für ${sources}` : sources;
  }
  const list = row.perDish ? `1× je Gericht: ${sources}` : sources;
  return row.recipeAmount ? `Rezepte: ${row.recipeAmount} · ${list}` : list;
}

/** A row of "Aus diesen Gerichten": "Grillabend (Sa 2.1.) · 6 Posten" (spec 0207, REQ-017). */
export function dishLabel(dish: ListDish): string {
  const days = dish.days.length > 0 ? ` (${dish.days.join(', ')})` : '';
  return `${dish.title}${days} · ${dish.items} Posten`;
}

/**
 * The question of "Liste leeren …" (spec 0025, AC-019): open and checked items named apart,
 * "14 offene und 3 erledigte Posten werden entfernt, auch die aus dem Kalender."
 */
export function clearListQuestion(open: number, done: number): string {
  const total = open + done;
  const parts = [
    open > 0 ? `${open} ${open === 1 ? 'offener' : 'offene'}` : '',
    done > 0 ? `${done} ${done === 1 ? 'erledigter' : 'erledigte'}` : '',
  ].filter(Boolean);
  const verb = total === 1 ? 'wird entfernt' : 'werden entfernt';
  const calendar =
    open === 0
      ? ''
      : total === 1
        ? ', auch wenn er aus dem Kalender kommt'
        : ', auch die aus dem Kalender';
  return `${parts.join(' und ')} Posten ${verb}${calendar}.`;
}

// ---------- + and − ----------

/** Upper bound of the count shown on a row; + stops there. */
export const MAX_ITEM_COUNT = 99;

/**
 * The count of an item that consists of pure counts ("2×"), the only kind with + and −
 * (Offene Frage 4b). Undefined when a contribution has a quantity ("500 g") or nothing is counted.
 */
export function itemCount(item: ShoppingItem): number | undefined {
  if (item.contributions.some((contribution) => contribution.qty !== undefined)) return undefined;
  const counted = item.contributions.filter((contribution) => contribution.count !== undefined);
  if (counted.length === 0) return undefined;
  return counted.reduce((sum, contribution) => sum + (contribution.count ?? 0), 0);
}

export type ContributionChange =
  | { type: 'insert'; contribution: ShoppingContribution }
  | { type: 'update'; contributionId: Id; count: number }
  | { type: 'delete'; contributionId: Id };

export interface CountAdjustment {
  /** What the control shows afterwards: the item's count. */
  count: number;
  /** Empty when the item is removed: its contributions go with it. */
  changes: ContributionChange[];
  /** − on the last piece removes the whole item (with "Rückgängig", AC-015). */
  removesItem: boolean;
}

/**
 * + and − on an item (the row on "Liste" and "Posten bearbeiten", Offene Frage 4b): only for pure
 * counts; + raises the manual share (or adds one), − lowers the manual share first, then the most
 * recent other contribution (Offene Frage 4a), and on 1× removes the item.
 * Returns null when the step is not possible (quantities, nothing counted, MAX_ITEM_COUNT reached).
 */
export function adjustItemCount(
  item: ShoppingItem,
  delta: 1 | -1,
  newContributionId: Id,
): CountAdjustment | null {
  if (itemCount(item) === undefined) return null;
  const counted = item.contributions.filter(
    (contribution) => contribution.count !== undefined && contribution.count > 0,
  );
  const total = counted.reduce((sum, contribution) => sum + (contribution.count ?? 0), 0);
  const manual = counted.filter((contribution) => contribution.source.kind === 'manual').at(-1);

  if (delta === 1) {
    if (total >= MAX_ITEM_COUNT) return null;
    const change: ContributionChange = manual
      ? { type: 'update', contributionId: manual.id, count: (manual.count ?? 0) + 1 }
      : {
          type: 'insert',
          contribution: { id: newContributionId, source: { kind: 'manual' }, count: 1 },
        };
    return { count: total + 1, changes: [change], removesItem: false };
  }

  if (total <= 1) return { count: 0, changes: [], removesItem: true };
  // Contributions are kept in the order they were added, so the last one is the most recent.
  const target = manual ?? counted.at(-1);
  if (target === undefined) return null;
  const targetCount = target.count ?? 0;
  const change: ContributionChange =
    targetCount > 1
      ? { type: 'update', contributionId: target.id, count: targetCount - 1 }
      : { type: 'delete', contributionId: target.id };
  return { count: total - 1, changes: [change], removesItem: false };
}

/** The item with the changes applied; inserts go to the end. Returns a new item. */
export function applyContributionChanges(
  item: ShoppingItem,
  changes: readonly ContributionChange[],
): ShoppingItem {
  let contributions = [...item.contributions];
  for (const change of changes) {
    if (change.type === 'insert') contributions = [...contributions, change.contribution];
    else if (change.type === 'delete') {
      contributions = contributions.filter(
        (contribution) => contribution.id !== change.contributionId,
      );
    } else {
      contributions = contributions.map((contribution) =>
        contribution.id === change.contributionId
          ? { ...contribution, count: change.count }
          : contribution,
      );
    }
  }
  return { ...item, contributions };
}

// ---------- "kauft gerade ein" ----------

/** How long after the last check another member still counts as shopping (Offene Frage 1 A). */
export const SHOPPER_ACTIVE_MINUTES = 15;

export interface ActiveShopper {
  member: Member;
  done: number;
  total: number;
  /** "Nadja kauft gerade ein · 7 von 14". */
  label: string;
}

/**
 * Another member who checked an item in "Einkaufen" within the last SHOPPER_ACTIVE_MINUTES,
 * derived from checkedAt/checkedBy alone (no presence, no store); a check made on "Liste" does not
 * count (spec 0025, AC-025). The most recent one wins. While an Einkaufsgang runs, the progress is
 * that of the Einkaufsgang, the same as beside it in "Einkaufen" (spec 0108, AC-018: one number,
 * one meaning); without one, that of the whole list. "Fertig" removes the checked items, so the
 * hint goes with them.
 */
export function activeShopper(
  items: readonly ShoppingItem[],
  members: readonly Member[],
  currentMemberId: Id,
  now: string,
  run?: ShoppingRun,
): ActiveShopper | undefined {
  const nowTime = Date.parse(now);
  if (Number.isNaN(nowTime)) return undefined;
  const since = nowTime - SHOPPER_ACTIVE_MINUTES * 60_000;

  let latest: { member: Member; time: number } | undefined;
  for (const item of items) {
    if (
      !item.checked ||
      item.checkedOnList === true ||
      item.checkedBy === undefined ||
      item.checkedBy === currentMemberId
    ) {
      continue;
    }
    const time = item.checkedAt === undefined ? Number.NaN : Date.parse(item.checkedAt);
    if (Number.isNaN(time) || time <= since) continue;
    const member = members.find((candidate) => candidate.id === item.checkedBy);
    if (member && (latest === undefined || time > latest.time)) latest = { member, time };
  }
  // Spec 0191, AC-026: starting the gang counts like a check, so the name stands from the start.
  const starter =
    run?.startedBy !== undefined && run.startedBy !== currentMemberId
      ? members.find((candidate) => candidate.id === run.startedBy)
      : undefined;
  const started = run ? Date.parse(run.startedAt) : Number.NaN;
  if (starter && started > since && (latest === undefined || started > latest.time)) {
    latest = { member: starter, time: started };
  }
  if (latest === undefined) return undefined;

  const { done, total } = run ? runProgress(run, items) : listProgress([...items]);
  return {
    member: latest.member,
    done,
    total,
    // Spec 0207, REQ-012 (A13-05): "7 von 14" stays on one line (no-break spaces).
    label: `${latest.member.name} kauft gerade ein · ${done}\u00a0von\u00a0${total}`,
  };
}

// ---------- Store in "Einkaufen" ----------

/**
 * The store "Einkaufen" starts with (D26): the one last chosen on this device, else the
 * household's default store. `deviceChoice` is undefined when nothing was chosen on this device
 * and null for "Ohne Markt – nach Bereichen". A store that no longer exists counts as not chosen.
 * With neither, a household's only store (spec 0220, REQ-001). Undefined means without store.
 */
export function resolveShoppingStore(
  stores: readonly Store[],
  deviceChoice: Id | null | undefined,
  defaultStoreId: Id | undefined,
): Store | undefined {
  if (deviceChoice === null) return undefined;
  const chosen = stores.find((store) => store.id === deviceChoice);
  // Spec 0220, REQ-001 (L15-10): the only store of the household needs no choosing.
  const only = stores.length === 1 ? stores[0] : undefined;
  return chosen ?? stores.find((store) => store.id === defaultStoreId) ?? only;
}

/**
 * Spec 0215, REQ-022 (Z14-04): the articles of `cleared` that stand on the list again under a new
 * item (`now`, added meanwhile, e.g. by the partner after „Liste leeren“). „Rückgängig“ joins them
 * with the item it brings back (spec 0036, AC-037), so their amounts add up.
 */
export function rejoinedOnRestore(
  cleared: readonly Pick<ShoppingItem, 'id' | 'articleId'>[],
  now: readonly Pick<ShoppingItem, 'id' | 'articleId'>[],
): Id[] {
  const clearedIds = new Set(cleared.map((item) => item.id));
  const added = new Set(
    now.filter((item) => !clearedIds.has(item.id)).map((item) => item.articleId),
  );
  return [...new Set(cleared.map((item) => item.articleId))].filter((id) => added.has(id));
}

/** The toast after such a „Rückgängig“ (spec 0215, REQ-022); undefined when nothing joined. */
export function rejoinedNotice(names: readonly string[]): string | undefined {
  const tail = 'wieder auf der Liste – die Mengen sind zusammengezählt';
  if (names.length === 0) return undefined;
  if (names.length === 1) return `„${names[0]}“ stand schon ${tail}`;
  if (names.length === 2) return `„${names[0]}“ und „${names[1]}“ standen schon ${tail}`;
  return `${names.length} Posten standen schon ${tail}`;
}

/**
 * Spec 0220, REQ-011 (C15-06): „Rückgängig“ after „Liste leeren“ in its order. The newcomers are
 * taken before `restore` joins them with the items it brings back (spec 0215, REQ-022); the
 * notice comes only when the restore was not refused. `now` reads the list at that moment.
 */
export function undoClearedList(
  cleared: readonly Pick<ShoppingItem, 'id' | 'articleId'>[],
  now: () => readonly Pick<ShoppingItem, 'id' | 'articleId'>[],
  restore: () => boolean,
  nameOf: (articleId: Id) => string,
): string | undefined {
  const joined = rejoinedOnRestore(cleared, now());
  if (!restore()) return undefined;
  return rejoinedNotice(joined.map(nameOf));
}
