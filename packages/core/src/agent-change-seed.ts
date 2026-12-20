import type { ProposalData } from './agent-apply';
import {
  resolveChange,
  type ArticleChange,
  type ChangeCommand,
  type ChoreChange,
  type EntryChange,
  type PlaceChange,
  type RecipeChange,
  type RecurringChange,
  type TripChange,
} from './agent-change-apply';
import { CHANGE_FIELDS, type ChangeEntity } from './agent-changes';
import type { AgentAction } from './agent-proposals';
import {
  ingredientRowOf,
  placeIngredientRow,
  sectionDraft,
  type RecipeSectionDraft,
} from './recipe-editor';
import type {
  Activity,
  Article,
  Chore,
  Id,
  MealPlanEntry,
  Recipe,
  RecurringItem,
  Restaurant,
  Trip,
} from './types';

// Spec 0128, REQ-001: a change line of the agent as the prefill of the real edit dialog of its kind
// – the stored entry with the proposed values put in, the lines of what changes, the values that do
// not fit, and the fields no dialog has (heart, own stars, "nicht gemacht"), which stay in the card.
// The values come from resolveChange, the same resolution "n übernehmen" runs, so the dialog shows
// exactly what the card would write. Nothing is written here.

/** Fields of a change that no edit dialog shows: they stay a line of the card (REQ-004). */
const OUTSIDE: Partial<Record<ChangeEntity, readonly string[]>> = {
  recipe: ['favorite', 'my_stars'],
  restaurant: ['favorite', 'my_stars'],
  activity: ['favorite', 'my_stars'],
  calendar: ['not_done', 'my_stars'],
};

const outside = (action: AgentAction, field: string) =>
  action.entity !== undefined && (OUTSIDE[action.entity] ?? []).includes(field);

interface SeedBase {
  id: Id;
  /** "Adresse: Karl-Heine-Str. 93 statt …" – what the agent changes. */
  lines: string[];
  /** "Webseite: Ein Link mit https://" – what does not fit and keeps the stored value. */
  problems: string[];
  /** Empties a filled field or points a link elsewhere (security check G3). */
  destructive: boolean;
  /** The fields the dialog does not have, still a line of the card; undefined when none. */
  rest?: AgentAction;
}

export type ChangeSeed = SeedBase &
  (
    | { entity: 'restaurant'; row: Restaurant }
    | { entity: 'activity'; row: Activity }
    | { entity: 'calendar'; row: MealPlanEntry }
    | { entity: 'article'; row: Article }
    | { entity: 'recurring'; row: RecurringItem }
    | { entity: 'chore'; row: Chore }
    | { entity: 'trip'; row: Trip }
    /** A recipe has no dialog but its page: the sections that change, for its edit mode. */
    | { entity: 'recipe'; row: Recipe; sections: RecipeSectionDraft[] }
  );

/** True when a line changes a stored entry and has at least one field of its dialog. */
export function opensDialog(action: AgentAction): boolean {
  return (
    action.kind === 'change_entry' &&
    action.entity !== undefined &&
    // Spec 0165, REQ-007: a collection has no dialog; its line applies in the card.
    action.entity !== 'collection' &&
    (action.fields ?? []).some(({ field }) => !outside(action, field))
  );
}

/** "" empties an optional text: the entry has none then. */
const text = (value: string | undefined, before: string | undefined) =>
  value === undefined ? before : value || undefined;
const orNone = <T>(value: T | null | undefined, before: T | undefined): T | undefined =>
  value === undefined ? before : (value ?? undefined);

function placeRow<Row extends Restaurant | Activity>(row: Row, patch: PlaceChange): Row {
  const merged = {
    ...row,
    name: patch.name ?? row.name,
    address: text(patch.address, row.address),
    websiteUrl: text(patch.websiteUrl, row.websiteUrl),
    mapsUrl: text(patch.mapsUrl, row.mapsUrl),
    location: patch.dropLocation ? undefined : row.location,
  };
  if ('tags' in row) {
    const restaurant = merged as Restaurant;
    return {
      ...restaurant,
      cuisine: text(patch.cuisine, row.cuisine),
      priceLevel: orNone(patch.priceLevel, row.priceLevel),
      tags: patch.tags ?? row.tags,
      notes: text(patch.notes, row.notes),
    } as Row;
  }
  const activity = merged as Activity;
  return {
    ...activity,
    kindId: orNone(patch.kindId, (row as Activity).kindId),
    icon: orNone(patch.icon, (row as Activity).icon),
    placeName: text(patch.placeName, (row as Activity).placeName),
    description: text(patch.description, (row as Activity).description),
    remembered: patch.remembered ?? (row as Activity).remembered,
  } as Row;
}

function entryRow(row: MealPlanEntry, patch: EntryChange): MealPlanEntry {
  const [variant] = row.variants;
  return {
    ...row,
    date: patch.date === undefined ? row.date : patch.date,
    slotId: patch.slotId ?? row.slotId,
    startsAt: orNone(patch.startsAt, row.startsAt),
    text: patch.text ?? row.text,
    note: text(patch.note, row.note),
    notes: text(patch.notes, row.notes),
    guests: patch.guests ?? row.guests,
    eaterIds: patch.eaterIds ?? row.eaterIds,
    cookId: orNone(patch.cookId, row.cookId),
    ...(patch.portions === undefined
      ? {}
      : {
          portions: patch.portions,
          ...(variant ? { variants: [{ ...variant, portions: patch.portions }] } : {}),
        }),
  };
}

const articleRow = (row: Article, patch: ArticleChange): Article => ({
  ...row,
  name: patch.name ?? row.name,
  areaId: orNone(patch.areaId, row.areaId),
  diet: patch.diet ?? row.diet,
  synonyms: patch.synonyms ?? row.synonyms,
  isPantry: patch.isPantry ?? row.isPantry,
  defaultShoppingRule: orNone(patch.shoppingRule, row.defaultShoppingRule),
});

const recurringRow = (row: RecurringItem, patch: RecurringChange): RecurringItem => ({
  ...row,
  // As updateRecurringItem stores an amount: count, or quantity with unit.
  ...(patch.amount
    ? {
        count: patch.amount.count,
        qty: patch.amount.qty,
        unit: patch.amount.qty === undefined ? undefined : patch.amount.unit,
      }
    : {}),
  note: patch.note === undefined ? row.note : patch.note.trim() || undefined,
  rule: patch.rule ?? row.rule,
  paused: patch.paused ?? row.paused,
});

const choreRow = (row: Chore, patch: ChoreChange): Chore => ({
  ...row,
  title: patch.title ?? row.title,
  room: text(patch.room, row.room),
  recurrence: patch.recurrence ?? row.recurrence,
  assignment: patch.assignment ?? row.assignment,
  effort: patch.effort ?? row.effort,
  nextDueOn: patch.nextDueOn ?? row.nextDueOn,
  dueTime: orNone(patch.dueTime, row.dueTime),
  remindAtDueTime: patch.remind ?? row.remindAtDueTime,
  noticeDaysBefore: orNone(patch.noticeDays, row.noticeDaysBefore),
  activeMonths: patch.activeMonths ?? row.activeMonths,
});

function tripRow(row: Trip, patch: TripChange): Trip {
  const members = patch.memberIds?.map(
    (memberId) =>
      row.members.find((member) => member.memberId === memberId) ?? { id: memberId, memberId },
  );
  return {
    ...row,
    kind: patch.kind ?? row.kind,
    from: patch.from ?? row.from,
    to: patch.to ?? row.to,
    members: members ?? row.members,
    note: text(patch.note, row.note),
    draft: patch.draft ?? row.draft,
  };
}

/**
 * The sections of a recipe that a change touches, each with the change put in (spec 0128, decision
 * 5): the page's edit mode opens with them, and "n übernehmen" saves them (packages/api).
 */
export function recipeChangeSections(recipe: Recipe, patch: RecipeChange): RecipeSectionDraft[] {
  const { title, description, servings, totalMinutes, course, cuisine, tags, notes } = patch;
  const { leadTime, addLinks = [], ingredients = [] } = patch;
  const touched = (values: unknown[]) => values.some((value) => value !== undefined);
  const given = <T extends object>(fields: T): Partial<T> =>
    Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined),
    ) as Partial<T>;
  const sections: RecipeSectionDraft[] = [];
  if (touched([title, description, servings, totalMinutes]))
    sections.push({
      ...sectionDraft(recipe, 'head'),
      ...given({ title, description }),
      ...(servings === undefined ? {} : { servings: String(servings) }),
      ...(totalMinutes === undefined ? {} : { totalMinutes: String(totalMinutes ?? '') }),
    });
  if (touched([course, cuisine, tags]))
    sections.push({
      ...sectionDraft(recipe, 'classification'),
      ...given({ course, cuisine, tags }),
    });
  if (leadTime !== undefined)
    sections.push({
      ...sectionDraft(recipe, 'steps'),
      leadTimeText: leadTime?.text ?? '',
      leadTimeHours: leadTime ? String(leadTime.hoursBefore) : '',
    });
  if (notes !== undefined) sections.push({ ...sectionDraft(recipe, 'notes'), notes });
  if (addLinks.length > 0) {
    const draft = sectionDraft(recipe, 'links');
    sections.push({ ...draft, links: [...draft.links, ...addLinks.map((url) => ({ url }))] });
  }
  if (ingredients.length > 0) {
    let draft = sectionDraft(recipe, 'ingredients');
    for (const { ingredientId, ...change } of ingredients) {
      const row = ingredientRowOf(recipe, ingredientId);
      if (!row) throw new Error('Die Zutat gibt es nicht mehr');
      draft = placeIngredientRow(draft, { ...row, ...change });
    }
    sections.push(draft);
  }
  return sections;
}

const byId = <T extends { id: Id }>(rows: readonly T[], id: Id | undefined) =>
  rows.find((row) => row.id === id);

/**
 * The prefill of the edit dialog for a change line (REQ-001); undefined for a new entry, for a line
 * of only fields no dialog has, and for an id the household does not have (AC-005).
 */
export function changeSeed(action: AgentAction, data: ProposalData): ChangeSeed | undefined {
  const { entity } = action;
  if (!entity || !opensDialog(action)) return undefined;
  const fields = action.fields ?? [];
  const inDialog: AgentAction = {
    ...action,
    fields: fields.filter(({ field }) => !outside(action, field)),
  };
  const restFields = fields.filter(({ field }) => outside(action, field));
  const entry = resolveChange(inDialog, data);
  const command = entry.command as ChangeCommand | undefined;
  // The command names the entry resolveChange found (also by its name when the id is off by a
  // digit); without one, only an entry of the household with exactly this id.
  const id = command?.type === 'change' ? command.id : action.id;
  const labels = CHANGE_FIELDS[entity];
  const base = {
    lines: entry.changes ?? [],
    problems: (entry.fieldProblems ?? []).map(
      ({ field, problem }) => `${labels[field]?.label ?? field}: ${problem}`,
    ),
    destructive: entry.destructive,
    ...(restFields.length > 0 ? { rest: { ...action, fields: restFields } } : {}),
  };
  const patchOf = <E extends ChangeCommand['entity']>(of: E) =>
    command?.type === 'change' && command.entity === of
      ? (command.patch as Extract<ChangeCommand, { entity: E }>['patch'])
      : {};
  switch (entity) {
    case 'restaurant': {
      const row = byId(data.restaurants, id);
      return row && { ...base, id: row.id, entity, row: placeRow(row, patchOf('restaurant')) };
    }
    case 'activity': {
      const row = byId(data.activities, id);
      return row && { ...base, id: row.id, entity, row: placeRow(row, patchOf('activity')) };
    }
    case 'calendar': {
      const row = byId(data.planEntries, id);
      return row && { ...base, id: row.id, entity, row: entryRow(row, patchOf('calendar')) };
    }
    case 'article': {
      const row = byId(data.articles, id);
      return row && { ...base, id: row.id, entity, row: articleRow(row, patchOf('article')) };
    }
    case 'recurring': {
      const row = byId(data.recurringItems, id);
      return row && { ...base, id: row.id, entity, row: recurringRow(row, patchOf('recurring')) };
    }
    case 'chore': {
      const row = byId(data.chores, id);
      return row && { ...base, id: row.id, entity, row: choreRow(row, patchOf('chore')) };
    }
    case 'collection':
      return undefined;
    case 'trip': {
      const row = byId(data.trips, id);
      return row && { ...base, id: row.id, entity, row: tripRow(row, patchOf('trip')) };
    }
    case 'recipe': {
      const row = byId(data.recipes, id);
      return (
        row && {
          ...base,
          id: row.id,
          entity,
          row,
          sections: recipeChangeSections(row, patchOf('recipe')),
        }
      );
    }
  }
}
