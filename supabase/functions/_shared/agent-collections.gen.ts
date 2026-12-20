// Generated from packages/core/src/agent-collections.ts by `pnpm gen:edge` — do not edit.
import { CHANGE_FIELDS, changePair } from './agent-changes.gen.ts';
import { normalizeText } from './text.gen.ts';

// Spec 0165: a proposed change of a collection (`propose_changes`, entity `collection`) in the
// household's recipes – which recipes it means, what it changes, and why not. The edge function
// runs it before a card shows (decision 4: the person cannot fix these fields in the card), the app
// again before applying (agent-change-apply.ts). Fields run in their order on the contents as they
// stand: "add Fondue at place 1, then move Raclette to 1" means exactly that. Copied into the edge
// functions by `pnpm gen:edge`, so it imports nothing but other copies and defines its own shapes.

/** The limits of the collection page (core collections.ts COLLECTION_LIMITS, E15). */
export const AGENT_COLLECTION_LIMITS = { recipes: 50, removeAtOnce: 20 } as const;

export interface CollectionBookRecipe {
  id: string;
  kind: 'recipe' | 'collection';
  title: string;
  servings: number;
  variants: readonly { id: string; name: string }[];
}

export interface CollectionBookRow {
  id: string;
  collectionId: string;
  recipeId: string;
  servings?: number;
  variantId?: string;
  sort: number;
}

/** The household's recipes and what each collection contains. */
export interface CollectionBook {
  recipes: readonly CollectionBookRecipe[];
  collectionRecipes: readonly CollectionBookRow[];
}

/** A line of `propose_changes` for a collection (an AgentAction of entity `collection`). */
export interface CollectionEntry {
  kind: 'change_entry' | 'create_entry';
  id?: string;
  name: string;
  fields?: readonly { field: string; value: string; problem?: string }[];
}

/** One recipe the collection contains afterwards. */
export interface CollectionContent {
  recipeId: string;
  /** Undefined = the portions of the collection. */
  servings?: number;
  /** Undefined = the recipe's default variant. */
  variantId?: string;
}

/** What applying writes; `contents` is the whole contents afterwards, in order. */
export interface CollectionChange {
  title?: string;
  servings?: number;
  contents?: CollectionContent[];
}

/** A field that cannot run, in the card's words and with the way that works for the agent. */
export interface CollectionProblem {
  index: number;
  field: string;
  value: string;
  problem: string;
  fix: string;
}

export interface CollectionPlan {
  /** The stored collection; undefined for a new one or when none was found. */
  collection?: CollectionBookRecipe;
  /** The card's title: the collection's, or the new one's. */
  title: string;
  /** "+ Raclette-Waffeln", "– Fondue", "neu sortiert", "Titel: … statt …". */
  lines: string[];
  /** "Fondue ist schon drin": skipped, said beside the lines (decision 5). */
  notes: string[];
  problems: CollectionProblem[];
  /** Why the whole line cannot run: no such collection, one of that name exists, nothing changes. */
  problem?: string;
  problemFix?: string;
  /** Undefined when there is nothing to write (or a problem). */
  change?: CollectionChange;
  /** The collection and its contents now; another one before applying is "changed meanwhile". */
  seen: string;
  /** How many stored recipes the line takes out: such a line is never ticked at first. */
  removes: number;
}

/** The line under a card entry that takes recipes out of a collection (security check 0165). */
export const REMOVES_HINT = 'Nimmt Rezepte aus der Sammlung – prüf es';

const same = (a: string, b: string) => normalizeText(a) === normalizeText(b);

interface Slot extends CollectionContent {
  /** The stored row, for the order the person had. */
  rowId?: string;
}

interface BookIndex {
  byId: Map<string, CollectionBookRecipe>;
  byTitle: Map<string, CollectionBookRecipe[]>;
}
const indexes = new WeakMap<CollectionBook, BookIndex>();

/** Lookups by id and title, built once per household read (security check 0165: CPU cost). */
function indexOf(book: CollectionBook): BookIndex {
  const known = indexes.get(book);
  if (known) return known;
  const index: BookIndex = { byId: new Map(), byTitle: new Map() };
  for (const recipe of book.recipes) {
    index.byId.set(recipe.id, recipe);
    const key = normalizeText(recipe.title);
    index.byTitle.set(key, [...(index.byTitle.get(key) ?? []), recipe]);
  }
  indexes.set(book, index);
  return index;
}

/** The recipe a value names: its id, else the title of exactly one recipe. */
function recipeNamed(
  ref: string,
  book: CollectionBook,
): { recipe: CollectionBookRecipe } | { problem: string; fix: string } {
  const index = indexOf(book);
  const byId = index.byId.get(ref);
  const hits = byId ? [byId] : (index.byTitle.get(normalizeText(ref)) ?? []);
  const plain = hits.filter((recipe) => recipe.kind === 'recipe');
  if (plain.length === 1) return { recipe: plain[0]! };
  if (plain.length > 1)
    return {
      problem: `„${plain[0]!.title}“ gibt es mehrmals`,
      fix: 'Nimm die id aus list_recipes oder search_household.',
    };
  if (hits.length > 0)
    return {
      problem: `„${hits[0]!.title}“ ist eine Sammlung – eine Sammlung enthält nur Rezepte`,
      fix: 'Nur Rezepte; Sammlungen in Sammlungen gibt es nicht.',
    };
  const words = normalizeText(ref)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2);
  const near = book.recipes
    .filter(
      (recipe) =>
        recipe.kind === 'recipe' &&
        words.some((word) => normalizeText(recipe.title).includes(word)),
    )
    .map((recipe) => recipe.title)
    .sort((a, b) => a.localeCompare(b, 'de'))
    .slice(0, 5);
  return {
    problem: `Rezept „${ref}“ gibt es nicht`,
    fix:
      near.length > 0
        ? `Gemeint ist vielleicht: ${near.join(', ')}. Nimm genau diesen Titel oder die id; frag sonst die Person.`
        : 'Titel genau wie in list_recipes oder search_household, oder die id; ein neues Rezept zuerst mit draft_recipe.',
  };
}

/** The collection a change line names: its id, else the only collection of exactly this name. */
function collectionOf(
  entry: CollectionEntry,
  book: CollectionBook,
): CollectionBookRecipe | undefined {
  const collections = book.recipes.filter((recipe) => recipe.kind === 'collection');
  const byId = collections.find((recipe) => recipe.id === entry.id);
  if (byId) return byId;
  // The model copies long ids and now and then misses a digit (as agent-change-apply.ts byId).
  const named = collections.filter((recipe) => same(recipe.title, entry.name));
  return named.length === 1 ? named[0] : undefined;
}

const NOT_FOUND_FIX =
  'die id einer Sammlung aus list_recipes (kind collection) oder search_household; eine neue mit mode create';

const seenOf = (
  collection: CollectionBookRecipe | undefined,
  rows: readonly CollectionBookRow[],
) =>
  collection
    ? JSON.stringify([
        collection.title,
        collection.servings,
        rows.map((row) => [row.id, row.recipeId, row.servings ?? null, row.variantId ?? null]),
      ])
    : '';

const sameContents = (a: readonly Slot[], b: readonly Slot[]) =>
  a.length === b.length &&
  a.every(
    (slot, index) =>
      slot.recipeId === b[index]?.recipeId &&
      slot.servings === b[index]?.servings &&
      slot.variantId === b[index]?.variantId,
  );

/** The change of one line in the household, field by field in their order. */
export function planCollection(entry: CollectionEntry, book: CollectionBook): CollectionPlan {
  const create = entry.kind === 'create_entry';
  const collection = create ? undefined : collectionOf(entry, book);
  const rows = collection
    ? book.collectionRecipes
        .filter((row) => row.collectionId === collection.id)
        .sort((a, b) => a.sort - b.sort || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    : [];
  const seen = seenOf(collection, rows);
  const base = { lines: [] as string[], notes: [] as string[], problems: [], seen, removes: 0 };
  if (!create && !collection)
    return {
      ...base,
      title: entry.name,
      problem: 'Die Sammlung gibt es nicht',
      problemFix: NOT_FOUND_FIX,
    };
  if (create) {
    const known = book.recipes.find(
      (recipe) => recipe.kind === 'collection' && same(recipe.title, entry.name),
    );
    if (known)
      return {
        ...base,
        title: entry.name,
        problem: `Eine Sammlung „${known.title}“ habt ihr schon`,
        problemFix: `Nicht neu anlegen: ändere „${known.title}“ (id ${known.id}) mit mode change.`,
      };
  }

  const before: Slot[] = rows.map((row) => ({
    rowId: row.id,
    recipeId: row.recipeId,
    ...(row.servings === undefined ? {} : { servings: row.servings }),
    ...(row.variantId === undefined ? {} : { variantId: row.variantId }),
  }));
  let slots: Slot[] = [...before];
  const lines: string[] = [];
  const notes: string[] = [];
  const problems: CollectionProblem[] = [];
  const change: CollectionChange = create ? { title: entry.name } : {};
  const titleOf = (recipeId: string) => indexOf(book).byId.get(recipeId)?.title ?? recipeId;
  const labels = CHANGE_FIELDS.collection;
  let sortedAt: number | undefined;

  (entry.fields ?? []).forEach(({ field, value, problem: refused }, index) => {
    const fail = (problem: string, fix: string) =>
      problems.push({ index, field, value, problem, fix });
    if (refused) return fail(refused, labels[field]?.hint ?? refused);
    /** A recipe the collection contains, by id or title. */
    const contained = (ref: string) => {
      const at = slots.findIndex(
        (slot) => slot.recipeId === ref || same(titleOf(slot.recipeId), ref),
      );
      if (at < 0)
        fail(`„${ref}“ ist nicht in der Sammlung`, 'nur Rezepte aus contents der Sammlung');
      return at;
    };
    const pair = changePair(value);
    switch (field) {
      case 'title': {
        if (create) {
          change.title = value;
          return;
        }
        if (value === collection!.title) return;
        change.title = value;
        lines.push(`${labels.title!.label}: ${value} statt ${collection!.title}`);
        return;
      }
      case 'servings': {
        const servings = Number(value);
        if (!create && servings === collection!.servings) return;
        change.servings = servings;
        lines.push(
          `${labels.servings!.label}: ${servings}${create ? '' : ` statt ${collection!.servings}`}`,
        );
        return;
      }
      case 'add_recipe': {
        const ref = pair?.name ?? value;
        const found = recipeNamed(ref, book);
        if ('problem' in found) return fail(found.problem, found.fix);
        const { recipe } = found;
        if (recipe.id === collection?.id)
          return fail(
            `„${recipe.title}“ ist eine Sammlung – eine Sammlung enthält nur Rezepte`,
            'Nur Rezepte; Sammlungen in Sammlungen gibt es nicht.',
          );
        if (slots.some((slot) => slot.recipeId === recipe.id)) {
          notes.push(`${recipe.title} ist schon drin`);
          return;
        }
        const place = pair ? Number(pair.value) : undefined;
        const at = place === undefined ? slots.length : Math.min(place - 1, slots.length);
        slots = [...slots.slice(0, at), { recipeId: recipe.id }, ...slots.slice(at)];
        lines.push(`+ ${recipe.title}${place === undefined ? '' : ` (Platz ${place})`}`);
        return;
      }
      case 'remove_recipe': {
        const at = contained(value);
        if (at < 0) return;
        lines.push(`– ${titleOf(slots[at]!.recipeId)}`);
        slots = slots.filter((_, other) => other !== at);
        return;
      }
      case 'move_recipe': {
        if (!pair) return;
        const at = contained(pair.name);
        if (at < 0) return;
        const moving = slots[at]!;
        const rest = slots.filter((_, other) => other !== at);
        const to = Math.min(Number(pair.value) - 1, rest.length);
        slots = [...rest.slice(0, to), moving, ...rest.slice(to)];
        sortedAt ??= lines.length;
        return;
      }
      case 'recipe_servings': {
        if (!pair) return;
        const at = contained(pair.name);
        if (at < 0) return;
        const slot = slots[at]!;
        const servings = pair.value === '' ? undefined : Number(pair.value);
        if (slot.servings === servings) return;
        const { servings: _old, ...rest } = slot;
        slots[at] = servings === undefined ? rest : { ...rest, servings };
        lines.push(
          `${titleOf(slot.recipeId)}: ${
            servings === undefined ? 'Portionen wie die Sammlung' : `${servings} Portionen`
          }`,
        );
        return;
      }
      case 'recipe_variant': {
        if (!pair) return;
        const at = contained(pair.name);
        if (at < 0) return;
        const slot = slots[at]!;
        const recipe = indexOf(book).byId.get(slot.recipeId);
        const variant =
          pair.value === ''
            ? undefined
            : recipe?.variants.find((candidate) => same(candidate.name, pair.value));
        if (pair.value !== '' && !variant)
          return fail(
            `„${titleOf(slot.recipeId)}“ hat keine Variante „${pair.value}“`,
            recipe && recipe.variants.length > 0
              ? `Varianten: ${recipe.variants.map((candidate) => candidate.name).join(', ')}; leer nach = ist Standard`
              : 'Das Rezept hat keine Varianten.',
          );
        if (slot.variantId === variant?.id) return;
        const { variantId: _old, ...rest } = slot;
        slots[at] = variant ? { ...rest, variantId: variant.id } : rest;
        lines.push(
          `${titleOf(slot.recipeId)}: ${variant ? `Variante ${variant.name}` : 'Standard-Variante'}`,
        );
        return;
      }
    }
  });

  // "neu sortiert" only when the moves give another order than the same line without them.
  if (sortedAt !== undefined) {
    const unmoved = planCollection(
      { ...entry, fields: (entry.fields ?? []).filter(({ field }) => field !== 'move_recipe') },
      book,
    );
    const plain = (unmoved.change?.contents ?? before).map((slot) => slot.recipeId);
    if (slots.some((slot, index) => plain[index] !== slot.recipeId))
      lines.splice(sortedAt, 0, 'neu sortiert');
  }
  const kept = new Set(slots.map((slot) => slot.rowId));

  const fieldIndex = (name: string) =>
    Math.max(
      0,
      (entry.fields ?? []).findIndex(({ field }) => field === name),
    );
  if (slots.length > AGENT_COLLECTION_LIMITS.recipes) {
    const room = Math.max(0, AGENT_COLLECTION_LIMITS.recipes - before.length);
    problems.push({
      index: fieldIndex('add_recipe'),
      field: 'add_recipe',
      value: '',
      problem: `Höchstens ${AGENT_COLLECTION_LIMITS.recipes} Rezepte je Sammlung`,
      fix: `Sie hat schon ${before.length} Rezepte: höchstens ${room} dazu, oder erst welche entfernen.`,
    });
  }
  const removed = before.filter((slot) => !kept.has(slot.rowId)).length;
  if (removed > AGENT_COLLECTION_LIMITS.removeAtOnce)
    problems.push({
      index: fieldIndex('remove_recipe'),
      field: 'remove_recipe',
      value: '',
      problem: `Höchstens ${AGENT_COLLECTION_LIMITS.removeAtOnce} Rezepte auf einmal entfernen`,
      fix: `Höchstens ${AGENT_COLLECTION_LIMITS.removeAtOnce} remove_recipe je Eintrag; den Rest schlägst du nach dem Übernehmen in einer zweiten Karte vor.`,
    });

  const title = change.title ?? collection?.title ?? entry.name;
  const result = {
    title,
    lines,
    notes,
    problems,
    seen,
    removes: removed,
    ...(collection ? { collection } : {}),
  };
  if (problems.length > 0) return result;
  if (!sameContents(slots, before) || (create && slots.length > 0))
    change.contents = slots.map(({ rowId: _row, ...content }) => content);
  if (!create && Object.keys(change).length === 0) return { ...result, problem: 'Ist schon so' };
  return { ...result, change };
}
