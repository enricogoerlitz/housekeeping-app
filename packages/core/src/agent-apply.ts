import { proposedLine } from './agent-card-rows';
import { resolveChange, type ChangeCommand } from './agent-change-apply';
import { isDeleteKind, type AgentAction, type AgentEntityRef } from './agent-proposals';
import { findTarget } from './agent-target';
import { parseSmartInput } from './amounts';
import { findArticleByName } from './articles';
import { formatShortDate, weekdayShort, weekdayLong } from './dates';
import { matchMealSlot } from './meal-slot-match';
import { summarizeItem } from './shopping';
import { normalizeText } from './text';
import { isUnfinishedRecipe } from './unfinished-recipes';
import type {
  Activity,
  ActivityKind,
  Area,
  Article,
  Chore,
  CollectionRecipe,
  Id,
  ISODate,
  MealPlanEntry,
  MealSlot,
  Recipe,
  RecurringItem,
  RecurringRule,
  Restaurant,
  ShoppingItem,
  Trip,
} from './types';

// Spec 0067, REQ-009: what a proposed change of the agent means in the household's own data. The
// app shows each entry with a line made from its data (never the model's words for what it does),
// knows the command it runs, and before applying reads again: an entry whose rows changed since
// the proposal (another device) is "stale" and deselected, one whose row is gone fails with the
// reason (AC-019). Each entry becomes exactly one of the app's commands (packages/api
// agent-actions.ts), nothing else.

/** The slices of the household's data a proposal is checked against. */
export interface ProposalData {
  today: ISODate;
  memberId: Id;
  mealSlots: readonly MealSlot[];
  articles: readonly Article[];
  items: readonly ShoppingItem[];
  chores: readonly Chore[];
  recipes: readonly Recipe[];
  restaurants: readonly Restaurant[];
  activities: readonly Activity[];
  planEntries: readonly MealPlanEntry[];
  recurringItems: readonly RecurringItem[];
  /** Spec 0069, REQ-006: what the values of a change are looked up in. */
  members: readonly { id: Id; name: string }[];
  areas: readonly Area[];
  activityKinds: readonly ActivityKind[];
  trips: readonly Trip[];
  /** Spec 0165: what each collection contains. */
  collectionRecipes: readonly CollectionRecipe[];
}

export type PlanTarget =
  | { kind: 'recipe'; recipeId: Id }
  | { kind: 'restaurant'; restaurantId: Id }
  | { kind: 'activity'; activityId: Id }
  | { kind: 'text'; text: string }
  | { kind: 'newRestaurant'; name: string; address?: string }
  | { kind: 'newActivity'; name: string; address?: string };

/** One of the app's commands, with the ids of the household's own rows. */
export type AgentCommand =
  | { type: 'addToList'; text: string }
  | { type: 'completeChore'; choreId: Id }
  | { type: 'logDone'; title: string }
  | {
      type: 'plan';
      date: ISODate | null;
      slotId: Id;
      target: PlanTarget;
      startsAt?: string;
      note?: string;
    }
  | { type: 'createRestaurant'; name: string; address?: string }
  | { type: 'createActivity'; name: string; address?: string }
  | { type: 'favoriteRestaurant'; restaurantId: Id }
  | { type: 'favoriteActivity'; activityId: Id }
  | { type: 'rememberActivity'; activityId: Id; remembered: boolean }
  /** REQ-013: no write — the card opens the recipe in "Mit KI ausarbeiten" (spec 0061). */
  | { type: 'workOut'; recipeId: Id }
  | { type: 'setServings'; recipeId: Id; servings: number }
  | { type: 'addRecurring'; text: string; rule: RecurringRule }
  | { type: 'removeItem'; itemId: Id }
  | { type: 'removePlanEntry'; entryId: Id }
  | { type: 'deleteRecurring'; recurringId: Id }
  /** Spec 0165, REQ-008: the collection goes, its recipes stay (deleteRecipe). */
  | { type: 'deleteCollection'; collectionId: Id }
  /** Spec 0069, REQ-006: any field of an entry, or a new one with its fields. */
  | ChangeCommand;

/**
 * Spec 0103, REQ-001: one field of a change that cannot run as it is, with why. `index` is its
 * place in the action's fields; -1 for a field a new entry needs and the agent left out.
 */
export interface FieldProblem {
  index: number;
  field: string;
  value: string;
  problem: string;
}

export interface ResolvedEntry {
  /** What it is about, from the household's data: "2 Milch", "Bad putzen", "Mango-Curry". */
  title: string;
  /** What happens: "Auf die Liste", "Erledigt · heute", "Mi 2.12. · Abendessen". */
  detail: string;
  /** Deletes are confirmed one by one (REQ-009). */
  destructive: boolean;
  /** Spec 0165: the line under a destructive entry when DESTRUCTIVE_HINT does not fit. */
  hint?: string;
  /** Set when it cannot be applied, with the reason (AC-019). */
  problem?: string;
  /**
   * Spec 0103: the fields left out or blocking, each to fix in the card. With a command beside
   * it the rest of the change runs without them (REQ-002).
   */
  fieldProblems?: FieldProblem[];
  /** Spec 0128: the lines of a change, one per field ("Adresse: … statt …"), for its dialog. */
  changes?: string[];
  command?: AgentCommand;
  /** The state of the rows it touches; another one later means "changed meanwhile". */
  seen: string;
}

const same = (a: string, b: string) => normalizeText(a) === normalizeText(b);

/** Spec 0113, REQ-002: the same rule the agent hears about before it answers (agent-target.ts). */
const byIdOrName = <T extends { id: Id }>(
  rows: readonly T[],
  action: AgentAction,
  name: (row: T) => string,
): T | undefined => findTarget(rows, action, name);

// Spec 0069, AC-089: every line of a card the same way ("Sa 5.12."), never "morgen" beside "So 6.12.".
function dayText(date: ISODate | null | undefined): string {
  return date ? `${weekdayShort(date)} ${formatShortDate(date)}` : 'vorgemerkt';
}

function slotOf(
  data: ProposalData,
  name: string | undefined,
  time: string | undefined,
): MealSlot | undefined {
  const slots = [...data.mealSlots].sort((a, b) => a.sort - b.sort);
  // Spec 0069, AC-085: "Mittagessen" means the household's "Mittag" when nothing else could.
  if (name) return matchMealSlot(slots, name);
  const last = slots.length - 1;
  // Without a Tageszeit the time decides (the household's slots have no hours): the morning
  // before 11, the middle of the day before 17, then the evening; without both the evening.
  const hour = time ? Number(time.slice(0, 2)) : 24;
  const index = hour < 11 ? 0 : hour < 17 ? Math.max(0, last - 1) : last;
  return slots[index];
}

const seenOf = (...rows: unknown[]) => JSON.stringify(rows);

function failed(title: string, detail: string, problem: string, destructive = false) {
  return { title, detail, destructive, problem, seen: '' };
}

function resolvePlan(action: AgentAction, data: ProposalData): ResolvedEntry {
  const day = dayText(action.date);
  const slot = slotOf(data, action.slot, action.time);
  const where = slot ? `${day} · ${slot.name}` : day;
  if (!slot) return failed(action.name, where, 'Diese Tageszeit gibt es nicht');
  const date = action.date ?? null;
  // The meal it joins: another device planning the same meal is a change.
  const meal = data.planEntries.filter((entry) => entry.date === date && entry.slotId === slot.id);
  const base = {
    type: 'plan' as const,
    date,
    slotId: slot.id,
    ...(action.time ? { startsAt: action.time } : {}),
    ...(action.note ? { note: action.note } : {}),
  };
  const timed = action.time ? ` · ${action.time} Uhr` : '';
  switch (action.target) {
    case 'recipe': {
      const recipe = byIdOrName(data.recipes, action, (row) => row.title);
      if (!recipe) return failed(action.name, where, 'Das Rezept gibt es nicht');
      return {
        title: recipe.title,
        detail: where,
        destructive: false,
        command: { ...base, target: { kind: 'recipe', recipeId: recipe.id } },
        seen: seenOf(recipe.id, meal),
      };
    }
    case 'restaurant': {
      const restaurant = byIdOrName(data.restaurants, action, (row) => row.name);
      return {
        title: restaurant?.name ?? action.name,
        detail: `${where}${timed}${restaurant ? '' : ' · neu gemerkt'}`,
        destructive: false,
        command: {
          ...base,
          target: restaurant
            ? { kind: 'restaurant', restaurantId: restaurant.id }
            : {
                kind: 'newRestaurant',
                name: action.name,
                ...(action.address ? { address: action.address } : {}),
              },
        },
        seen: seenOf(restaurant?.id ?? null, meal),
      };
    }
    case 'activity': {
      const activity = byIdOrName(data.activities, action, (row) => row.name);
      return {
        title: activity?.name ?? action.name,
        detail: `${where}${timed}${activity ? '' : ' · neu gemerkt'}`,
        destructive: false,
        command: {
          ...base,
          target: activity
            ? { kind: 'activity', activityId: activity.id }
            : {
                kind: 'newActivity',
                name: action.name,
                ...(action.address ? { address: action.address } : {}),
              },
        },
        seen: seenOf(activity?.id ?? null, meal),
      };
    }
    default:
      return {
        title: action.name,
        detail: where,
        destructive: false,
        command: { ...base, target: { kind: 'text', text: action.name } },
        seen: seenOf(meal),
      };
  }
}

function articleOfText(text: string, data: ProposalData): Article | undefined {
  const parsed = parseSmartInput(text);
  return parsed ? findArticleByName(parsed.name, [...data.articles]) : undefined;
}

function openItemOf(action: AgentAction, data: ProposalData): ShoppingItem | undefined {
  if (action.id) {
    const hit = data.items.find((item) => item.id === action.id && !item.checked);
    if (hit) return hit;
  }
  const article = articleOfText(action.name, data);
  return article
    ? data.items.find((item) => item.articleId === article.id && !item.checked)
    : undefined;
}

/**
 * Spec 0193, REQ-007: an article open on the list already says so, with what it has
 * ("Auf die Liste · steht schon drauf (2×)"); the new amount is added to it.
 */
function listDetail(action: AgentAction, data: ProposalData): string {
  const open = openItemOf(action, data);
  if (!open) return 'Auf die Liste';
  const { amount } = summarizeItem(open);
  return `Auf die Liste · steht schon drauf${amount ? ` (${amount})` : ''}`;
}

/** "jeden Samstag", "alle 2 Wochen samstags". */
function ruleText(rule: RecurringRule): string {
  if (rule.type !== 'weekly') return 'monatlich';
  const day = weekdayLong(weekdayDate(rule.weekdays[0] ?? 6));
  return rule.every === 1 ? `jeden ${day}` : `alle ${rule.every} Wochen ${day.toLowerCase()}s`;
}

/** A Monday-based week whose day `weekday` (1–7) names the weekday. */
const weekdayDate = (weekday: number): ISODate =>
  `2026-11-${String(22 + Math.min(7, Math.max(1, weekday))).padStart(2, '0')}`;

/** The entry in the household's terms, with its command, or the reason it cannot run. */
export function resolveAction(action: AgentAction, data: ProposalData): ResolvedEntry {
  switch (action.kind) {
    case 'change_entry':
    case 'create_entry':
      return resolveChange(action, data);
    case 'add_to_list': {
      if (!parseSmartInput(action.name)) return failed(action.name, 'Auf die Liste', 'Leer');
      return {
        title: action.name,
        detail: listDetail(action, data),
        destructive: false,
        command: { type: 'addToList', text: action.name },
        seen: '',
      };
    }
    case 'chore_done': {
      const chore = byIdOrName(data.chores, action, (row) => row.title);
      if (!chore) {
        return {
          title: action.name,
          detail: 'Erledigt · heute · neue Aufgabe „bei Bedarf“',
          destructive: false,
          command: { type: 'logDone', title: action.name },
          seen: seenOf(null),
        };
      }
      return {
        title: chore.title,
        detail: 'Erledigt · heute',
        destructive: false,
        command: { type: 'completeChore', choreId: chore.id },
        seen: seenOf(chore),
      };
    }
    case 'plan':
      return resolvePlan(action, data);
    case 'create_restaurant': {
      const known = data.restaurants.find((row) => same(row.name, action.name));
      if (known) return failed(known.name, 'Restaurant merken', 'Habt ihr schon');
      return {
        title: action.name,
        detail: action.address ? `Restaurant merken · ${action.address}` : 'Restaurant merken',
        destructive: false,
        command: {
          type: 'createRestaurant',
          name: action.name,
          ...(action.address ? { address: action.address } : {}),
        },
        seen: '',
      };
    }
    case 'create_activity': {
      const known = data.activities.find((row) => same(row.name, action.name));
      if (known) return failed(known.name, 'Aktivität merken', 'Habt ihr schon');
      return {
        title: action.name,
        detail: action.address ? `Aktivität merken · ${action.address}` : 'Aktivität merken',
        destructive: false,
        command: {
          type: 'createActivity',
          name: action.name,
          ...(action.address ? { address: action.address } : {}),
        },
        seen: '',
      };
    }
    case 'set_remembered': {
      // Spec 0041 (#150): "Merken" is the household's bookmark, the heart is the person's.
      const remembered = action.favorite ?? true;
      const detail = remembered ? 'Merken' : 'Nicht mehr merken';
      const activity = byIdOrName(data.activities, action, (row) => row.name);
      if (!activity) return failed(action.name, detail, 'Die Aktivität gibt es nicht');
      if (activity.remembered === remembered)
        return failed(
          activity.name,
          detail,
          remembered ? 'Ist schon gemerkt' : 'Ist nicht gemerkt',
        );
      return {
        title: activity.name,
        detail,
        destructive: false,
        command: { type: 'rememberActivity', activityId: activity.id, remembered },
        seen: seenOf(activity),
      };
    }
    case 'work_out': {
      const detail = 'Mit KI ausarbeiten';
      const recipe = byIdOrName(data.recipes, action, (row) => row.title);
      if (!recipe) return failed(action.name, detail, 'Das Rezept gibt es nicht');
      if (!isUnfinishedRecipe(recipe))
        return failed(recipe.title, detail, 'Ist schon ausgearbeitet');
      return {
        title: recipe.title,
        detail,
        destructive: false,
        command: { type: 'workOut', recipeId: recipe.id },
        seen: seenOf(recipe),
      };
    }
    case 'set_favorite': {
      const favorite = action.favorite ?? true;
      const detail = favorite ? 'Als Favorit' : 'Kein Favorit mehr';
      if (action.target === 'activity') {
        const activity = byIdOrName(data.activities, action, (row) => row.name);
        if (!activity) return failed(action.name, detail, 'Die Aktivität gibt es nicht');
        if (activity.favoriteOf.includes(data.memberId) === favorite)
          return failed(activity.name, detail, favorite ? 'Ist schon Favorit' : 'Ist kein Favorit');
        return {
          title: activity.name,
          detail,
          destructive: false,
          command: { type: 'favoriteActivity', activityId: activity.id },
          seen: seenOf(activity),
        };
      }
      const restaurant = byIdOrName(data.restaurants, action, (row) => row.name);
      if (!restaurant) return failed(action.name, detail, 'Das Restaurant gibt es nicht');
      if (restaurant.favoriteOf.includes(data.memberId) === favorite)
        return failed(restaurant.name, detail, favorite ? 'Ist schon Favorit' : 'Ist kein Favorit');
      return {
        title: restaurant.name,
        detail,
        destructive: false,
        command: { type: 'favoriteRestaurant', restaurantId: restaurant.id },
        seen: seenOf(restaurant),
      };
    }
    case 'set_servings': {
      const recipe = byIdOrName(data.recipes, action, (row) => row.title);
      const servings = action.servings ?? 0;
      const detail = `${servings} Portionen`;
      if (!recipe) return failed(action.name, detail, 'Das Rezept gibt es nicht');
      return {
        title: recipe.title,
        detail: `${servings} statt ${recipe.servings} Portionen`,
        destructive: false,
        command: { type: 'setServings', recipeId: recipe.id, servings },
        seen: seenOf(recipe),
      };
    }
    case 'add_recurring': {
      const rule: RecurringRule = {
        type: 'weekly',
        every: action.everyWeeks ?? 1,
        weekdays: [action.weekday ?? 6],
      };
      const detail = `Dauerposten · ${ruleText(rule)}`;
      const article = articleOfText(action.name, data);
      const known = article
        ? data.recurringItems.find((item) => item.articleId === article.id)
        : undefined;
      if (known) return failed(action.name, detail, 'Dafür gibt es schon einen Dauerposten');
      return {
        title: action.name,
        detail,
        destructive: false,
        command: { type: 'addRecurring', text: action.name, rule },
        seen: '',
      };
    }
    case 'remove_from_list': {
      const item = openItemOf(action, data);
      const article = item ? data.articles.find((row) => row.id === item.articleId) : undefined;
      const title = article?.name ?? action.name;
      if (!item) return failed(title, 'Von der Liste nehmen', 'Steht nicht auf der Liste', true);
      return {
        title,
        detail: 'Von der Liste nehmen',
        destructive: true,
        command: { type: 'removeItem', itemId: item.id },
        seen: seenOf(item),
      };
    }
    case 'remove_plan_entry': {
      const entry = data.planEntries.find(
        (candidate) =>
          (action.id ? candidate.id === action.id : true) &&
          candidate.date === action.date &&
          same(entryTitle(candidate, data), action.name),
      );
      const detail = `${dayText(action.date)} · aus dem Kalender nehmen`;
      if (!entry) return failed(action.name, detail, 'Steht nicht im Kalender', true);
      return {
        title: entryTitle(entry, data),
        detail,
        destructive: true,
        command: { type: 'removePlanEntry', entryId: entry.id },
        seen: seenOf(entry),
      };
    }
    case 'delete_recurring': {
      const article = articleOfText(action.name, data);
      const item =
        data.recurringItems.find((row) => row.id === action.id) ??
        (article ? data.recurringItems.find((row) => row.articleId === article.id) : undefined);
      const name = data.articles.find((row) => row.id === item?.articleId)?.name ?? action.name;
      if (!item)
        return failed(name, 'Dauerposten löschen', 'Diesen Dauerposten gibt es nicht', true);
      return {
        title: name,
        detail: 'Dauerposten löschen',
        destructive: true,
        command: { type: 'deleteRecurring', recurringId: item.id },
        seen: seenOf(item),
      };
    }
    case 'delete_collection': {
      const detail = 'Sammlung löschen · Rezepte bleiben';
      const collections = data.recipes.filter((recipe) => recipe.kind === 'collection');
      const collection = byIdOrName(collections, action, (row) => row.title);
      if (!collection) return failed(action.name, detail, 'Diese Sammlung gibt es nicht', true);
      return {
        title: collection.title,
        detail,
        destructive: true,
        command: { type: 'deleteCollection', collectionId: collection.id },
        seen: seenOf(collection),
      };
    }
  }
}

function entryTitle(entry: MealPlanEntry, data: ProposalData): string {
  if (entry.kind === 'recipe')
    return data.recipes.find((recipe) => recipe.id === entry.recipeId)?.title ?? '';
  if (entry.kind === 'restaurant')
    return data.restaurants.find((row) => row.id === entry.restaurantId)?.name ?? '';
  if (entry.kind === 'activity')
    return data.activities.find((row) => row.id === entry.activityId)?.name ?? '';
  return entry.text ?? '';
}

export type RecheckResult = 'ok' | 'stale' | 'failed';

/**
 * Before applying (REQ-009): the entry again with the data now. Its rows changed since `seen` →
 * "stale" (deselected, with a hint); it cannot run any more → "failed" with the reason.
 */
export function recheckAction(
  action: AgentAction,
  seen: string,
  data: ProposalData,
): { result: RecheckResult; entry: ResolvedEntry } {
  const entry = resolveAction(action, data);
  if (entry.problem) return { result: 'failed', entry };
  return { result: entry.seen === seen ? 'ok' : 'stale', entry };
}

/** REQ-013: an entry that opens "Mit KI ausarbeiten" instead of writing. */
export const isWorkOut = (
  command: AgentCommand,
): command is Extract<AgentCommand, { type: 'workOut' }> => command.type === 'workOut';

/** "3 übernehmen", "1 übernehmen". */
export function applyLabel(count: number): string {
  return `${count} übernehmen`;
}

/**
 * Security check G3, finding 1: ticked from the start is only a row on screen that neither
 * deletes nor empties or redirects anything; "Alle zeigen" ticks the rows it brings in.
 */
export const preselected = (action: AgentAction, entry: ResolvedEntry, onScreen: boolean) =>
  onScreen && !isDeleteKind(action.kind) && !entry.destructive;

/** The line at a row that empties a field or changes a link to another address. */
export const DESTRUCTIVE_HINT = 'Leert ein Feld oder ändert einen Link – prüf es';

/** The hint at an entry that changed meanwhile (REQ-009). */
export const STALE_HINT = 'Inzwischen geändert – prüf es und wähl es neu';

/**
 * Spec 0067 (preview feedback 28.11.): a **bold** name of an answer that is exactly one of the
 * household's recipes, restaurants or activities opens it in the app; anything else stays text.
 */
export function namedEntity(
  name: string,
  data: Pick<ProposalData, 'recipes' | 'restaurants' | 'activities'>,
): Exclude<ImageTarget, { kind: 'draft' }> | undefined {
  const recipe = data.recipes.find((row) => same(row.title, name));
  if (recipe) return { kind: 'recipe', id: recipe.id, title: recipe.title };
  for (const kind of ['restaurant', 'activity'] as const) {
    const rows: readonly { id: Id; name: string }[] =
      kind === 'restaurant' ? data.restaurants : data.activities;
    const row = rows.find((candidate) => same(candidate.name, name));
    if (row) return { kind, id: row.id, title: row.name };
  }
  return undefined;
}

/** Spec 0216 (K15-01): the change of this entry is what the household has now. */
export const standsSo = (entry: ResolvedEntry): boolean => entry.problem === 'Ist schon so';

/**
 * Spec 0216 (K15-01): the line of a card from "Verlauf". It is read against today's data and the
 * card does not know whether it was applied: a change that stands so says that, anything else
 * says what was proposed – never „Keine Änderung“.
 */
export function loadedEntryDetail(entry: ResolvedEntry): string {
  if (standsSo(entry)) return 'Steht so in der App';
  return proposedLine(entry.detail);
}

/** Entities a change of these kinds makes or changes, shown as its tile (agent-actions runChange). */
const TILE_ENTITIES = new Set(['recipe', 'restaurant', 'activity', 'collection']);

/**
 * Spec 0216 (K15-01): the tiles under a card from "Verlauf" – what applying it made or changed,
 * as the live card shows them; a moved calendar entry or a chore is no tile of a recipe.
 */
export function loadedEntityRefs(
  actions: readonly AgentAction[],
  data: ProposalData,
): AgentEntityRef[] {
  const refs = actions.flatMap((action): AgentEntityRef[] => {
    if (isDeleteKind(action.kind) || action.kind === 'add_to_list' || action.kind === 'chore_done')
      return [];
    const entry = action.kind === 'change_entry' || action.kind === 'create_entry';
    if (entry && !TILE_ENTITIES.has(action.entity ?? '')) return [];
    if (action.entity === 'collection') {
      // Spec 0165: a collection line shows the collection (by id, else by its title).
      const collection =
        data.recipes.find((row) => row.kind === 'collection' && row.id === action.id) ??
        data.recipes.find((row) => row.kind === 'collection' && row.title === action.name);
      return collection ? [{ kind: 'collection', id: collection.id }] : [];
    }
    const target = namedEntity(action.name, data);
    return target ? [{ kind: target.kind, id: target.id }] : [];
  });
  return refs.filter((ref, index) => refs.findIndex((other) => other.id === ref.id) === index);
}

/** What "Als Foto nehmen" of an agent image goes to (REQ-011). */
export type ImageTarget =
  | { kind: 'draft' }
  | { kind: 'recipe'; id: Id; title: string }
  | { kind: 'restaurant'; id: Id; title: string }
  | { kind: 'activity'; id: Id; title: string };

const wordsOf = (name: string) => normalizeText(name).match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when one name is the other with words added at its end ("Botanischer Garten (Berlin)"). */
function continues(a: string, b: string): boolean {
  const [short, long] = [wordsOf(a), wordsOf(b)].sort((one, two) => one.length - two.length);
  return !!short?.length && !!long && short.every((word, index) => long[index] === word);
}

/**
 * By its name, else the only one whose name goes on or stops earlier (spec 0069, AC-013): the
 * agent wrote "Botanischer Garten (Berlin)" for "Botanischer Garten", and "Als Foto nehmen" stayed
 * locked. The card names the entry, so nobody saves to another one unseen.
 */
function byPhotoName<T>(rows: readonly T[], nameOf: (row: T) => string, name: string) {
  const exact = rows.find((row) => same(nameOf(row), name));
  if (exact) return exact;
  const close = rows.filter((row) => continues(nameOf(row), name));
  return close.length === 1 ? close[0] : undefined;
}

/** The entry an image is for, by its name in the household's data; undefined when unknown. */
export function imageTarget(
  subject: 'recipe' | 'restaurant' | 'activity' | 'draft',
  name: string | undefined,
  data: Pick<ProposalData, 'recipes' | 'restaurants' | 'activities'>,
): ImageTarget | undefined {
  if (subject === 'draft') return { kind: 'draft' };
  if (!name) return undefined;
  if (subject === 'recipe') {
    const recipe = byPhotoName(data.recipes, (row) => row.title, name);
    return recipe ? { kind: 'recipe', id: recipe.id, title: recipe.title } : undefined;
  }
  const rows: readonly { id: Id; name: string }[] =
    subject === 'restaurant' ? data.restaurants : data.activities;
  const row = byPhotoName(rows, (candidate) => candidate.name, name);
  return row ? { kind: subject, id: row.id, title: row.name } : undefined;
}

/**
 * "Alle zurücknehmen" of an agent card (spec 0204, AC-005, C12-01): `onUndone` changes the card
 * only when the undo took something back; when someone changed a row meanwhile the undo says so
 * itself and the card stays. An error of the undo passes on with the card unchanged.
 */
export function undoAll(restore: (() => boolean) | undefined, onUndone: () => void): boolean {
  if (!restore || !restore()) return false;
  onUndone();
  return true;
}
