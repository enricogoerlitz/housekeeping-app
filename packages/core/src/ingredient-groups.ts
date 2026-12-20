// Groups of ingredients ("Béchamel", spec 0023, REQ-004, E-05): on the recipe page, the chosen
// variant, the own ingredients of a collection and the cooking mode; the edit mode and the
// Änderungsansicht split by variant too (ingredientSections, Nachklick 27.11., N-01).

import type { Id } from './types';

// Spec 0077: a group's name is a path, „/“ separates up to three levels ("Desserts/Waffeln").

/** Characters of the whole path (recipes_ingredients_group_valid). */
export const MAX_GROUP_LENGTH = 60;
export const MAX_GROUP_LEVELS = 3;

export interface IngredientGroup<T> {
  /** The whole path ("Desserts/Waffeln"); undefined for the ingredients without group. */
  group?: string;
  /** The group's own ingredients, without those of its subgroups. */
  items: T[];
  /** Only when there are some. */
  subgroups?: IngredientGroup<T>[];
}

/** The levels of a stored or typed group: spaces around „/“ do not count, empty parts fall away. */
function groupParts(group: string | undefined): string[] {
  return (group ?? '')
    .split('/')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** The levels as shown: what is stored deeper than three stays in one piece on the third. */
function shownParts(group: string | undefined): string[] {
  const parts = groupParts(group);
  const top = MAX_GROUP_LEVELS - 1;
  return parts.length <= MAX_GROUP_LEVELS
    ? parts
    : [...parts.slice(0, top), parts.slice(top).join('/')];
}

/** A group as stored: "Desserts/Waffeln"; '' without any name. */
export function groupPath(group: string | undefined): string {
  return groupParts(group).join('/');
}

/** The group's own name, without the groups above it. */
export function groupName(group: string): string {
  return shownParts(group).at(-1) ?? '';
}

/** Case and spaces do not count: "Béchamel" and "béchamel " are one group; '' is no group. */
export function groupKey(group: string | undefined): string {
  return groupPath(group).toLocaleLowerCase('de');
}

/** True for the group itself and everything in its subgroups. */
export function isInGroup(group: string | undefined, parent: string): boolean {
  const key = groupKey(group);
  const parentKey = groupKey(parent);
  return parentKey !== '' && (key === parentKey || key.startsWith(`${parentKey}/`));
}

/**
 * The ingredients without group first, then each group in the order of its first ingredient,
 * named as written there, with its subgroups in it (spec 0077, AC-001). Parts without
 * ingredients are left out.
 */
export function groupIngredients<T extends { group?: string }>(
  ingredients: readonly T[],
): IngredientGroup<T>[] {
  const ungrouped: T[] = [];
  const top: IngredientGroup<T>[] = [];
  const known = new Map<string, IngredientGroup<T>>();
  for (const ingredient of ingredients) {
    let parent: IngredientGroup<T> | undefined;
    for (const name of shownParts(ingredient.group)) {
      const path: string = parent?.group === undefined ? name : `${parent.group}/${name}`;
      const key = groupKey(path);
      let level = known.get(key);
      if (!level) {
        level = { group: path, items: [] };
        known.set(key, level);
        if (parent) (parent.subgroups ??= []).push(level);
        else top.push(level);
      }
      parent = level;
    }
    (parent?.items ?? ungrouped).push(ingredient);
  }
  return ungrouped.length > 0 ? [{ items: ungrouped }, ...top] : top;
}

/**
 * A group after renaming `from` to `to` (spec 0074, AC-010; spec 0077, AC-006): the group and its
 * subgroups take the new name, every other group stays; an emptied name dissolves the group into
 * the one above. Paths as stored; also for the groups of Packstücke (spec 0163, AC-009).
 */
export function renamedGroupPath(group: string | undefined, from: string, to: string): string {
  if (!isInGroup(group, from)) return groupPath(group);
  const levels = groupParts(from).length;
  return groupPath([to, ...groupParts(group).slice(levels)].join('/'));
}

/** The ingredients of a group and all its subgroups (AC-004). */
export function groupCount(group: IngredientGroup<unknown>): number {
  return (group.subgroups ?? []).reduce(
    (sum, subgroup) => sum + groupCount(subgroup),
    group.items.length,
  );
}

/** Each group and subgroup in the order shown, a group before its subgroups. */
export function flatGroups<T>(groups: readonly IngredientGroup<T>[]): IngredientGroup<T>[] {
  return groups.flatMap((group) => [group, ...flatGroups(group.subgroups ?? [])]);
}

/** The recipe's groups as suggestions in "Zutat bearbeiten" (AC-006). */
export function groupSuggestions(ingredients: readonly { group?: string }[]): string[] {
  return flatGroups(groupIngredients(ingredients)).flatMap((part) => part.group ?? []);
}

const length = (text: string) => Array.from(text).length;

/** Why a group cannot be saved: too long (recipes_ingredients_group_valid) or too deep. */
export function groupProblem(group: string): string | undefined {
  if (groupParts(group).length > MAX_GROUP_LEVELS) {
    return 'Höchstens drei Ebenen, getrennt mit „/“';
  }
  return length(groupPath(group)) > MAX_GROUP_LENGTH
    ? `Höchstens ${MAX_GROUP_LENGTH} Zeichen`
    : undefined;
}

/** "Lange Na…": cut to `max` characters with "…" in them. */
function shorten(text: string, max: number): string {
  const characters = Array.from(text);
  return characters.length <= max
    ? text
    : `${characters
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

/** At most three levels: the lowest are joined to one, "b – c". */
function joinedParts(parts: readonly string[]): string[] {
  const top = MAX_GROUP_LEVELS - 1;
  return parts.length <= MAX_GROUP_LEVELS
    ? [...parts]
    : [...parts.slice(0, top), parts.slice(top).join(' – ')];
}

/** A group from outside (the AI's draft) within the limits, so it can always be saved. */
export function fitGroupPath(group: string): string {
  return shorten(joinedParts(groupParts(group)).join('/'), MAX_GROUP_LENGTH);
}

/** What a long recipe name keeps at least; a longer group below it is cut instead. */
const MIN_COPIED_TITLE = 20;
/** What a variant's name behind it may take, so both fit. */
const MAX_COPIED_VARIANT = 20;

/** A name as one level of a path: „/“ becomes „–“. */
export function asOneLevel(name: string): string {
  return name.trim().replaceAll('/', '–');
}

/**
 * "Aus Rezept übernehmen" (spec 0077, REQ-004): the recipe's name on top, the source's groups
 * below. „/“ in the name becomes „–“; what is too deep is joined, a name too long is cut — the
 * same for every row, so the copy stays one group. `variant` (another than the default) stands
 * behind the name, "Lasagne (Vegetarisch)", and stays when the name is cut.
 */
export function copiedGroupPaths(
  title: string,
  groups: readonly (string | undefined)[],
  variant?: string,
): string[] {
  const rests = groups.map((group) =>
    joinedParts([title, ...groupParts(group)])
      .slice(1)
      .join('/'),
  );
  const longest = Math.max(0, ...rests.map((rest) => (rest === '' ? 0 : length(rest) + 1)));
  const suffix = variant ? ` (${shorten(asOneLevel(variant), MAX_COPIED_VARIANT)})` : '';
  const name =
    shorten(
      asOneLevel(title),
      Math.max(MIN_COPIED_TITLE, MAX_GROUP_LENGTH - longest - length(suffix)),
    ) + suffix;
  return rests.map((rest) => (rest === '' ? name : shorten(`${name}/${rest}`, MAX_GROUP_LENGTH)));
}

/** The folded groups per recipe, on this device only (AC-004); everything else is open. */
export type FoldedGroups = Record<Id, string[]>;

/** Stored values are untrusted: anything unknown means "open". */
export function parseFoldedGroups(value: unknown): FoldedGroups {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([recipeId, keys]): [Id, string[]][] => {
      const known = Array.isArray(keys)
        ? keys.filter((key): key is string => typeof key === 'string')
        : [];
      return known.length > 0 ? [[recipeId, known]] : [];
    }),
  );
}

export function isGroupFolded(folded: FoldedGroups, recipeId: Id, group: string): boolean {
  return folded[recipeId]?.includes(groupKey(group)) ?? false;
}

export function toggleFoldedGroup(folded: FoldedGroups, recipeId: Id, group: string): FoldedGroups {
  const key = groupKey(group);
  const { [recipeId]: before = [], ...others } = folded;
  const next = before.includes(key) ? before.filter((known) => known !== key) : [...before, key];
  return next.length > 0 ? { ...others, [recipeId]: next } : others;
}

/** Heading of the ingredients every variant has (recipe edit mode, Änderungsansicht). */
export const ALL_VARIANTS_LABEL = 'Alle Varianten';

/** A variant's name as a heading; a blank one reads „Ohne Namen“ as in the variant list. */
export function variantLabel(name: string): string {
  return name.trim() || 'Ohne Namen';
}

export interface IngredientSection<T> {
  /** Undefined for the ingredients every variant has. */
  variantId?: string;
  /** „Alle Varianten“ or the variant's name; none for a recipe without variants. */
  title?: string;
  groups: IngredientGroup<T>[];
}

/**
 * The ingredients split as the recipe page shows them (Nachklick 27.11., N-01): without variants
 * one part, split by group; with variants first „Alle Varianten“, then each variant in its order,
 * each split by group. A row of a variant that is gone counts for all. Parts without rows are left
 * out.
 */
export function ingredientSections<T extends { group?: string; variantId?: string }>(
  rows: readonly T[],
  variants: readonly { id: string; name: string }[],
): IngredientSection<T>[] {
  if (variants.length === 0) return [{ groups: groupIngredients(rows) }];
  const known = new Set(variants.map((variant) => variant.id));
  const base = rows.filter((row) => row.variantId === undefined || !known.has(row.variantId));
  const sections: IngredientSection<T>[] =
    base.length > 0 ? [{ title: ALL_VARIANTS_LABEL, groups: groupIngredients(base) }] : [];
  for (const variant of variants) {
    const own = rows.filter((row) => row.variantId === variant.id);
    if (own.length === 0) continue;
    sections.push({
      variantId: variant.id,
      title: variantLabel(variant.name),
      groups: groupIngredients(own),
    });
  }
  return sections;
}
