import { moveInOrder } from './areas';
import {
  flatGroups,
  groupIngredients,
  groupKey,
  groupPath,
  groupProblem,
  groupSuggestions,
  isInGroup,
  renamedGroupPath,
  type IngredientGroup,
} from './ingredient-groups';
import type { Id, PackingBagItem } from './types';

// Groups of Packstücke (spec 0163): the path rules, grouping and suggestions of ingredient groups
// (spec 0077, ingredient-groups.ts) applied to the Packstücke of one Reisetasche.

function inOrder<T extends { id: Id; sort: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The groups of the Packstücke as suggestions in their window, in the order shown (AC-002). */
export function packingGroupSuggestions(
  items: readonly { id: Id; sort: number; group?: string }[],
): string[] {
  return groupSuggestions(inOrder(items));
}

/** "Gruppe löschen" (AC-012): the Packstücke of the group and its subgroups, in their order. */
export function bagGroupItems<T extends { id: Id; sort: number; group?: string }>(
  items: readonly T[],
  group: string,
): T[] {
  return inOrder(items).filter((item) => isInGroup(item.group, group));
}

/**
 * "Umbenennen" of a group of one Reisetasche (AC-009, AC-010): the new group of each Packstück of
 * it and its subgroups. A name another group already has joins them, written as there.
 */
export function renameBagGroup(
  items: readonly PackingBagItem[],
  from: string,
  to: string,
): { id: Id; group: string }[] {
  const moved = bagGroupItems(items, from);
  const movedIds = new Set(moved.map((item) => item.id));
  const known = new Map(
    packingGroupSuggestions(items.filter((item) => !movedIds.has(item.id))).map((path) => [
      groupKey(path),
      path,
    ]),
  );
  return moved.map((item) => {
    const path = renamedGroupPath(item.group, from, to);
    return { id: item.id, group: known.get(groupKey(path)) ?? path };
  });
}

/** Why the group cannot take the name `to` (AC-003): empty, too deep or too long, also below. */
export function renameBagGroupProblem(
  items: readonly PackingBagItem[],
  from: string,
  to: string,
): string | undefined {
  if (groupPath(to) === '') return 'Name fehlt';
  const own = groupProblem(to);
  if (own) return own;
  const below = renameBagGroup(items, from, to)
    .map((change) => groupProblem(change.group))
    .find(Boolean);
  return below && `Mit den Untergruppen: ${below}`;
}

/**
 * Moving a Packstück within its group to `toIndex` (AC-015): every Packstück of the bag gets the
 * place it is shown at, so the groups keep their order; the rows whose `sort` changes. Without
 * groups this is the plain move of spec 0012, AC-006.
 */
export function bagItemGroupSortChanges(
  items: readonly PackingBagItem[],
  itemId: Id,
  toIndex: number,
): { id: Id; sort: number }[] {
  const parts = flatGroups(groupIngredients(inOrder(items)));
  const part = parts.find((candidate) => candidate.items.some((item) => item.id === itemId));
  if (!part) return [];
  const ids = part.items.map((item) => item.id);
  const moved = moveInOrder(ids, itemId, toIndex);
  if (moved.every((id, index) => id === ids[index])) return [];
  const sortOf = new Map(items.map((item) => [item.id, item.sort]));
  return parts
    .flatMap((candidate) => (candidate === part ? moved : candidate.items.map((item) => item.id)))
    .flatMap((id, index) => (sortOf.get(id) === index ? [] : [{ id, sort: index }]));
}

function keepShown<T>(
  group: IngredientGroup<T>,
  shown: (item: T) => boolean,
): IngredientGroup<T>[] {
  const items = group.items.filter(shown);
  const subgroups = (group.subgroups ?? []).flatMap((subgroup) => keepShown(subgroup, shown));
  if (items.length === 0 && subgroups.length === 0) return [];
  return [subgroups.length > 0 ? { ...group, items, subgroups } : { group: group.group, items }];
}

/**
 * The open Packstücke of a bag of the packing list in groups (REQ-007): the groups in the order
 * of all its Packstücke (the Reisetasche's), so a group stays in place when its first one is
 * packed; groups with nothing `shown` are left out (AC-022).
 */
export function shownGroups<T extends { group?: string }>(
  all: readonly T[],
  shown: (item: T) => boolean,
): IngredientGroup<T>[] {
  return groupIngredients(all).flatMap((group) => keepShown(group, shown));
}
