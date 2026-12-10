import { buyableQty, formatAmount, formatQty, scaleAmount } from './amounts';
import { createdTime } from './dates';
import { defaultVariantId } from './recipe-variants';
import type {
  Area,
  Article,
  ContributionSource,
  Id,
  ISODate,
  MealPlanEntry,
  Recipe,
  ShoppingContribution,
  ShoppingItem,
  Store,
} from './types';

export interface PlannedContribution {
  articleId: Id;
  /** The article's name. */
  name: string;
  count?: number;
  qty?: number;
  unit?: string;
  /** Article is marked "Vorrat": unchecked by default in the pantry check. */
  isPantry: boolean;
  /** The ingredient's default shopping note ("Philadelphia"), carried onto the list. */
  note?: string;
  recipeId: Id;
  entryId: Id;
  /** e.g. "Mango-Curry (Mi)". */
  label: string;
  /**
   * The recipe's own amount, scaled, where the list takes a pack instead ("1× Milch" for
   * "500 ml"): the pantry check shows it beside the count (spec 0037, AC-020).
   */
  recipeAmount?: { qty: number; unit: string };
  /** Spec 0060: a Dauerposten chosen in "Aus Kalender …" for its day (recipeId, entryId empty). */
  recurring?: { recurringItemId: Id; on: ISODate };
}
/**
 * What a planned recipe needs from the shop: one contribution per ingredient, not merged.
 * Base ingredients scale with entry.portions / recipe.servings; variant ingredients with that
 * variant's portions / recipe.servings (entries without variant rows use the default variant).
 * Ingredients of variants nobody eats are omitted.
 * Shopping rule "skip" → omitted; "count" → count 1 (never scaled); "recipeAmount" → scaled qty
 * and unit, rounded up to a buyable value unless the factor is 1 (buyableQty: "0,75 Glas" → 1
 * Glas, "56,25 g" → 60 g);
 * count when the amount has no unit, rounded up; count 1 when it is not a number.
 * dayLabel is the short weekday used in the label, e.g. "Mi".
 */
export function contributionsFromEntry(
  entry: MealPlanEntry,
  recipe: Recipe,
  articlesById: Record<Id, Article>,
  dayLabel: string,
): PlannedContribution[] {
  const portionsByVariant = new Map<Id, number>();
  for (const row of entry.variants) {
    portionsByVariant.set(
      row.variantId,
      (portionsByVariant.get(row.variantId) ?? 0) + row.portions,
    );
  }
  const defaultId = defaultVariantId(recipe);
  if (entry.variants.length === 0 && defaultId !== undefined) {
    portionsByVariant.set(defaultId, entry.portions);
  }

  const label = `${recipe.title} (${dayLabel})`;
  const contributions: PlannedContribution[] = [];
  for (const ingredient of recipe.ingredients) {
    if (ingredient.shoppingRule === 'skip') continue;
    const portions =
      ingredient.variantId === undefined
        ? entry.portions
        : (portionsByVariant.get(ingredient.variantId) ?? 0);
    if (portions <= 0) continue;

    const article = articlesById[ingredient.articleId];
    // The Hinweis (prepNote) is for cooking only and never travels to the list (AC-011).
    const contribution: PlannedContribution = {
      articleId: ingredient.articleId,
      name: article?.name ?? '',
      isPantry: article?.isPantry ?? false,
      ...(ingredient.shoppingNote ? { note: ingredient.shoppingNote } : {}),
      recipeId: recipe.id,
      entryId: entry.id,
      label,
    };

    const amount = ingredient.amount;
    const factor = recipe.servings > 0 ? portions / recipe.servings : 1;
    if (ingredient.shoppingRule === 'count' || amount?.qty === undefined) {
      contribution.count = 1;
      if (amount?.qty !== undefined) {
        const scaled = scaleAmount(amount, factor);
        // Without a unit the recipe counts pieces ("2" Eier).
        contribution.recipeAmount = { qty: scaled.qty ?? amount.qty, unit: amount.unit ?? 'Stück' };
      }
    } else {
      if (amount.unit === undefined) {
        // The small tolerance keeps float noise (2.0000000000000004) from adding a whole piece.
        contribution.count = Math.max(1, Math.ceil(amount.qty * factor - 1e-9));
      } else {
        // Factor 1 keeps the recipe's value ("75 g" stays, AC-031).
        contribution.qty = factor === 1 ? amount.qty : buyableQty(amount.qty * factor, amount.unit);
        contribution.unit = amount.unit;
      }
    }
    contributions.push(contribution);
  }
  return contributions;
}

// Larger unit → the unit quantities are added in.
const BASE_UNITS: Record<string, { unit: string; factor: number }> = {
  kg: { unit: 'g', factor: 1000 },
  l: { unit: 'ml', factor: 1000 },
};
// Base unit → the larger unit it is shown in from 1000 up.
const LARGER_UNITS: Record<string, string> = { g: 'kg', ml: 'l' };

function formatSum(qty: number, unit: string): string {
  const larger = LARGER_UNITS[unit];
  return larger !== undefined && qty >= 1000
    ? formatAmount(qty / 1000, larger)
    : formatAmount(qty, unit);
}

/**
 * "Zutat tauschen" in the pantry check (spec 0025, REQ-016): the contributions now buy `article`
 * instead. Amount, unit and Herkunft stay (articles have no unit of their own, so any amount
 * fits); the recipe's Zusatz goes, because it describes the old article ("Violife").
 */
export function swapPlannedArticle(
  contributions: readonly PlannedContribution[],
  article: Pick<Article, 'id' | 'name' | 'isPantry'>,
): PlannedContribution[] {
  return contributions.map(({ note: _note, ...contribution }) => ({
    ...contribution,
    articleId: article.id,
    name: article.name,
    isPantry: article.isPantry,
  }));
}

/**
 * One addition per article, in the order the articles first appear: two pantry-check rows that
 * end on the same article after a swap become one item (spec 0025, AC-062).
 */
export function mergeByArticle<C>(
  rows: readonly { articleId: Id; contributions: readonly C[] }[],
): { articleId: Id; contributions: C[] }[] {
  const merged = new Map<Id, C[]>();
  for (const row of rows) {
    merged.set(row.articleId, [...(merged.get(row.articleId) ?? []), ...row.contributions]);
  }
  return [...merged].map(([articleId, contributions]) => ({ articleId, contributions }));
}

/** The Herkunft of one contribution: the stored recipe label, "von Hand" or "regelmäßig". */
export function originLabel(source: ContributionSource): string {
  if (source.kind === 'manual') return 'von Hand';
  // Spec 0060: RECURRING_LABEL in recurring-items.ts (which imports this module).
  if (source.kind === 'recurring') return 'regelmäßig';
  return source.label;
}

function distinct(values: string[]): string[] {
  return [...new Set(values)];
}

export interface ItemSummary {
  /** "2×", "500 g", "2× · 500 g", "" when nothing is known. g→kg and ml→l from 1000 up. */
  amount: string;
  /** Distinct notes of all contributions, in order. */
  notes: string[];
  /** Human readable origins: "Lasagne (Mo)", "von Hand". */
  sources: string[];
}
/**
 * Sums counts and same-unit quantities of all contributions of an item; kg and g, l and ml are
 * added together. Counts come first, then one part per unit in order of first appearance.
 * A contribution without count and quantity adds nothing to the amount.
 */
export function summarizeItem(item: ShoppingItem): ItemSummary {
  let count: number | undefined;
  const qtyByUnit = new Map<string, number>();
  for (const contribution of item.contributions) {
    if (contribution.count !== undefined) count = (count ?? 0) + contribution.count;
    if (contribution.qty === undefined) continue;
    if (contribution.unit === undefined || contribution.unit === '') {
      // A quantity without a unit is a number of pieces.
      count = (count ?? 0) + contribution.qty;
      continue;
    }
    const base = BASE_UNITS[contribution.unit] ?? { unit: contribution.unit, factor: 1 };
    qtyByUnit.set(base.unit, (qtyByUnit.get(base.unit) ?? 0) + contribution.qty * base.factor);
  }

  const parts = count === undefined ? [] : [`${formatQty(count)}×`];
  for (const [unit, qty] of qtyByUnit) parts.push(formatSum(qty, unit));

  return {
    amount: parts.join(' · '),
    notes: distinct(
      item.contributions.flatMap((contribution) =>
        contribution.note === undefined || contribution.note === '' ? [] : [contribution.note],
      ),
    ),
    sources: distinct(item.contributions.map((contribution) => originLabel(contribution.source))),
  };
}

/**
 * Adds a contribution for an article to the household's shopping list, returning a new items
 * array.
 * - An open item for that article exists → the contribution is appended.
 * - Only a checked item exists → it is reopened with just the new contribution.
 * - Otherwise a new item is created with the given newItemId.
 */
export function addContribution(
  items: ShoppingItem[],
  articleId: Id,
  contribution: ShoppingContribution,
  newItemId: Id,
  now: string,
): ShoppingItem[] {
  const isTarget = (item: ShoppingItem): boolean => item.articleId === articleId;

  const open = items.find((item) => isTarget(item) && !item.checked);
  if (open) {
    return items.map((item) =>
      item === open ? { ...item, contributions: [...item.contributions, contribution] } : item,
    );
  }

  const checked = items.find(isTarget);
  if (checked) {
    // The old contributions were bought and "nicht da" belonged to that trip; neither carries
    // over to the new need.
    const { checkedAt, checkedBy, notAvailable, checkedOnList, ...kept } = checked;
    const reopened: ShoppingItem = { ...kept, checked: false, contributions: [contribution] };
    return items.map((item) => (item === checked ? reopened : item));
  }

  return [
    ...items,
    {
      id: newItemId,
      articleId,
      contributions: [contribution],
      checked: false,
      createdAt: now,
    },
  ];
}

export interface ItemGroup {
  /** "area:<id>", "none" (no area) or "elsewhere" (area hidden in this store). */
  key: string;
  title: string;
  area?: Area;
  items: ShoppingItem[];
}

/**
 * Groups items by area. With a store: areas in the store's walking order, then remaining areas by
 * their default sort, then "Ohne Bereich"; items whose area is hidden in the store go to a final
 * group "Woanders kaufen". Without a store: areas by default sort, then "Ohne Bereich".
 * Items without an article or with an unknown area count as "Ohne Bereich".
 * Empty groups are omitted. Inside a group items keep their creation order, then their id.
 */
export function groupItems(
  items: ShoppingItem[],
  articlesById: Record<Id, Article>,
  areas: Area[],
  store?: Store,
): ItemGroup[] {
  const areasById = new Map(areas.map((area) => [area.id, area]));
  const hiddenAreaIds = new Set(store?.hiddenAreaIds ?? []);

  const itemsByKey = new Map<string, ShoppingItem[]>();
  // Items added in one call share their created_at; the id keeps them in place when the cache
  // moves a changed one (spec 0120, AC-005).
  const byCreation = [...items].sort(
    (a, b) => createdTime(a) - createdTime(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  for (const item of byCreation) {
    const areaId = articlesById[item.articleId]?.areaId;
    const area = areaId === undefined ? undefined : areasById.get(areaId);
    const key = !area ? 'none' : hiddenAreaIds.has(area.id) ? 'elsewhere' : `area:${area.id}`;
    itemsByKey.set(key, [...(itemsByKey.get(key) ?? []), item]);
  }

  const bySort = [...areas].sort((a, b) => a.sort - b.sort);
  const walkingOrder = (store?.areaOrder ?? []).flatMap((areaId) => {
    const area = areasById.get(areaId);
    return area ? [area] : [];
  });
  // The set drops the areas already placed by the walking order, and any id listed twice.
  const orderedAreas = [...new Set([...walkingOrder, ...bySort])];

  const groups: ItemGroup[] = orderedAreas.map((area) => ({
    key: `area:${area.id}`,
    title: area.name,
    area,
    items: itemsByKey.get(`area:${area.id}`) ?? [],
  }));
  groups.push({ key: 'none', title: 'Ohne Bereich', items: itemsByKey.get('none') ?? [] });
  groups.push({
    key: 'elsewhere',
    title: 'Woanders kaufen',
    items: itemsByKey.get('elsewhere') ?? [],
  });
  return groups.filter((group) => group.items.length > 0);
}
/** Checked items out of all items of a list. */
export function listProgress(items: readonly ShoppingItem[]): { done: number; total: number } {
  return { done: items.filter((item) => item.checked).length, total: items.length };
}
