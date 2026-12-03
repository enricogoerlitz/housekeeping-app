// Spec 0069, REQ-006: a proposed change of any field, or a new entry with its fields, through the
// commands the pages use (session, RLS, the commands' checks). What it changes was resolved and
// checked in core agent-change-apply.ts; hearts and stars are the person's own.
import {
  ingredientRowOf,
  placeIngredientRow,
  sectionDraft,
  type AgentEntityRef,
  type ChangeCommand,
  type Id,
} from '@housekeeping/core';

import {
  createActivity,
  rateActivity,
  toggleActivityFavorite,
  updateActivity,
} from './commands-activities';
import { createArticle, resolveArticle, updateArticle } from './commands-articles';
import { createChore, updateChore } from './commands-chores';
import { movePlanEntry, saveEntry, updatePlanEntry } from './commands-plan';
import { applySection, rateRecipe, toggleFavorite } from './commands-recipes';
import { createRecurringItem, updateRecurringItem } from './commands-recurring';
import {
  createRestaurant,
  rateRestaurant,
  toggleRestaurantFavorite,
  updateRestaurant,
} from './commands-restaurants';
import { createTrip, updateTrip } from './commands-trips';
import { rateVisit } from './commands-visits';
import { commit, getData, getState } from './store';

type Change<Entity extends ChangeCommand['entity']> = Extract<ChangeCommand, { entity: Entity }>;
type Own = { favorite?: boolean; stars?: number };

/** Only what is given; "" is "not set" for the text fields. */
const given = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

/** The heart toggles, so only when it is not so already; the stars are set. */
function setOwn(
  id: Id,
  own: Own,
  row: { favoriteOf: Id[] } | undefined,
  commands: { toggle: (id: Id) => void; rate: (id: Id, stars: number) => void },
): void {
  const now = row?.favoriteOf.includes(getState().currentMemberId) ?? false;
  if (own.favorite !== undefined && own.favorite !== now) commands.toggle(id);
  if (own.stars !== undefined) commands.rate(id, own.stars);
}

function changeRecipe({ id, patch }: Change<'recipe'>): void {
  const recipe = () => {
    const row = getData().recipes.find((candidate) => candidate.id === id);
    if (!row) throw new Error('Das Rezept gibt es nicht mehr');
    return row;
  };
  const { favorite, stars, ingredients = [], addLinks = [], leadTime, ...fields } = patch;
  const { title, description, servings, totalMinutes, course, cuisine, tags, notes } = fields;
  const touched = (values: unknown[]) => values.some((value) => value !== undefined);
  commit({ path: 'diff' }, () => {
    if (touched([title, description, servings, totalMinutes]))
      applySection(id, {
        ...sectionDraft(recipe(), 'head'),
        ...given({ title, description }),
        ...(servings === undefined ? {} : { servings: String(servings) }),
        ...(totalMinutes === undefined ? {} : { totalMinutes: String(totalMinutes ?? '') }),
      });
    if (touched([course, cuisine, tags]))
      applySection(id, {
        ...sectionDraft(recipe(), 'classification'),
        ...given({ course, cuisine, tags }),
      });
    if (leadTime !== undefined)
      applySection(id, {
        ...sectionDraft(recipe(), 'steps'),
        leadTimeText: leadTime?.text ?? '',
        leadTimeHours: leadTime ? String(leadTime.hoursBefore) : '',
      });
    if (notes !== undefined) applySection(id, { ...sectionDraft(recipe(), 'notes'), notes });
    if (addLinks.length > 0) {
      const draft = sectionDraft(recipe(), 'links');
      applySection(id, { ...draft, links: [...draft.links, ...addLinks.map((url) => ({ url }))] });
    }
    if (ingredients.length > 0) {
      let draft = sectionDraft(recipe(), 'ingredients');
      for (const { ingredientId, ...change } of ingredients) {
        const row = ingredientRowOf(recipe(), ingredientId);
        if (!row) throw new Error('Die Zutat gibt es nicht mehr');
        draft = placeIngredientRow(draft, { ...row, ...change });
      }
      applySection(id, draft);
    }
  });
  setOwn(id, { favorite, stars }, recipe(), { toggle: toggleFavorite, rate: rateRecipe });
}

function changePlace(command: Change<'restaurant' | 'activity'>): AgentEntityRef {
  const { favorite, stars, dropLocation, priceLevel, kindId, icon, ...rest } = command.patch;
  const patch = {
    ...given(rest),
    ...(dropLocation ? { location: undefined } : {}),
    ...(priceLevel === undefined ? {} : { priceLevel: priceLevel ?? undefined }),
    ...(kindId === undefined ? {} : { kindId: kindId ?? undefined }),
    ...(icon === undefined ? {} : { icon: icon ?? undefined }),
  };
  const name = command.patch.name ?? '';
  const { entity } = command;
  let { id } = command;
  if (entity === 'restaurant') {
    if (id === undefined) id = createRestaurant({ ...patch, name });
    else if (Object.keys(patch).length > 0) updateRestaurant(id, patch);
  } else if (id === undefined) id = createActivity({ ...patch, name });
  else if (Object.keys(patch).length > 0) updateActivity(id, patch);
  const rows = entity === 'restaurant' ? getData().restaurants : getData().activities;
  setOwn(
    id,
    { favorite, stars },
    rows.find((row) => row.id === id),
    entity === 'restaurant'
      ? { toggle: toggleRestaurantFavorite, rate: rateRestaurant }
      : { toggle: toggleActivityFavorite, rate: rateActivity },
  );
  return { kind: entity, id };
}

async function changeEntry({ id, patch }: Change<'calendar'>): Promise<void> {
  const entry = () => {
    const row = getData().planEntries.find((candidate) => candidate.id === id);
    if (!row) throw new Error('Den Eintrag gibt es nicht mehr');
    return row;
  };
  const { date, slotId, cookId, notDone, stars, portions, ...fields } = patch;
  if (date !== undefined || slotId !== undefined)
    movePlanEntry(id, date === undefined ? entry().date : date, slotId);
  if (cookId !== undefined || notDone !== undefined)
    updatePlanEntry(id, {
      ...(cookId === undefined ? {} : { cookId: cookId ?? undefined }),
      ...given({ notDone }),
    });
  const [variant] = entry().variants;
  const saved = saveEntry(id, {
    ...given(fields),
    ...(portions === undefined
      ? {}
      : { portions, ...(variant ? { variants: [{ ...variant, portions }] } : {}) }),
  });
  if (stars !== undefined) rateVisit(entry(), stars);
  await saved;
}

function changeArticle({ id, patch }: Change<'article'>): void {
  const { areaId, shoppingRule, ...fields } = patch;
  if (id !== undefined) {
    updateArticle(id, {
      ...given(fields),
      ...(areaId === undefined ? {} : { areaId }),
      ...(shoppingRule === undefined ? {} : { defaultShoppingRule: shoppingRule }),
    });
    return;
  }
  createArticle({
    ...given(fields),
    name: patch.name ?? '',
    ...(areaId ? { areaId } : {}),
    ...(shoppingRule ? { defaultShoppingRule: shoppingRule } : {}),
  });
}

function changeRecurring({ id, name, patch }: Change<'recurring'>): void {
  const { today } = getState();
  if (id !== undefined) {
    updateRecurringItem(id, given(patch), today);
    return;
  }
  const { rule } = patch;
  if (!rule) throw new Error('Rhythmus ungültig.');
  // A new article is part of the same change, as with "Was fehlt?" (resolveArticle).
  commit({ path: 'diff' }, () => {
    const { article } = resolveArticle(name);
    createRecurringItem(
      { ...patch, articleId: article.id, amount: patch.amount ?? {}, rule },
      today,
    );
  });
}

function changeChore({ id, patch }: Change<'chore'>): void {
  const { remind, noticeDays, dueTime, ...fields } = patch;
  const more = {
    ...given({ remindAtDueTime: remind, noticeDaysBefore: noticeDays, dueTime }),
    ...given(fields),
  };
  if (id === undefined) {
    createChore({
      title: '',
      recurrence: { type: 'asNeeded' },
      assignment: { type: 'anyone' },
      ...more,
    });
    return;
  }
  const chore = getData().chores.find((candidate) => candidate.id === id);
  if (!chore) throw new Error('Die Aufgabe gibt es nicht mehr');
  const { title, room, recurrence, assignment, effort, activeMonths, nextDueOn } = chore;
  updateChore(id, {
    ...{ title, room, recurrence, assignment, effort, activeMonths, nextDueOn },
    ...more,
  });
}

function changeTrip({ id, patch }: Change<'trip'>): void {
  if (id !== undefined) {
    updateTrip(id, patch);
    return;
  }
  const { from, to, memberIds, ...rest } = patch;
  if (!from || !to || !memberIds) throw new Error('Zeitraum und Personen fehlen');
  createTrip({ ...given(rest), from, to, memberIds });
}

/** Runs the change; a recipe, restaurant or activity comes back for its card in the chat. */
export function runChange(command: ChangeCommand): AgentEntityRef | Promise<undefined> | undefined {
  switch (command.entity) {
    case 'recipe': {
      changeRecipe(command);
      const collection = getData().recipes.find((row) => row.id === command.id)?.kind;
      return { kind: collection === 'collection' ? 'collection' : 'recipe', id: command.id };
    }
    case 'restaurant':
    case 'activity':
      return changePlace(command);
    case 'calendar':
      return changeEntry(command).then(() => undefined);
    case 'article':
      changeArticle(command);
      return undefined;
    case 'recurring':
      changeRecurring(command);
      return undefined;
    case 'chore':
      changeChore(command);
      return undefined;
    case 'trip':
      changeTrip(command);
      return undefined;
  }
}
