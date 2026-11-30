import type { ActivityListFilter } from './activities';
import {
  MIN_RATINGS,
  minRatingLabel,
  RECIPE_KINDS,
  TIME_LIMITS,
  timeLimitLabel,
  type CuisineFacet,
  type MinRating,
  type RecipeListFilter,
  type TimeLimit,
} from './recipe-list';
import { PRICE_LEVELS, type PriceLevel, type RestaurantListFilter } from './restaurant-list';
import { courseLabel } from './recipes';
import { priceLabel } from './restaurants';
import { normalizeText } from './text';
import type { ActivityKind, Course } from './types';

/** One value of a filter word, e.g. "deutsch" shown as "Deutsch". */
export interface FilterWordValue {
  value: string;
  label: string;
  /** How many entries have it, shown as "Küche: Italienisch (8)" (spec 0070, AC-052). */
  count?: number;
}

/** A filter word of the desktop search (spec 0070, AC-039): "küche" with its values. */
export interface FilterWord {
  /** What is typed before the colon, lower case: "küche". */
  word: string;
  /** Shown before a value: "Küche: Deutsch". */
  label: string;
  values: readonly FilterWordValue[];
}

export type FilterWordSuggestion =
  /** Completes a started word to "küche:"; `query` is the new text of the field. */
  | { kind: 'word'; label: string; hint: string; query: string }
  /** A value to set as filter; `query` is the text without the filter word. */
  | { kind: 'value'; word: string; value: string; label: string; query: string };

const MAX_WORDS = 8;
/** The panel scrolls (Preview 30.11.), so all cuisines of a household can show. */
const MAX_VALUES = 100;

/** The text before the last word and that last word ("Curry kü" → "Curry ", "kü"). */
function lastToken(query: string): { before: string; token: string } {
  const at = query.search(/\S+$/);
  return at < 0
    ? { before: query, token: '' }
    : { before: query.slice(0, at), token: query.slice(at) };
}

function findWord(words: readonly FilterWord[], typed: string): FilterWord | undefined {
  const key = normalizeText(typed);
  return words.find((word) => normalizeText(word.word) === key);
}

/**
 * What the search suggests under the field while typing (spec 0070, AC-004, AC-039): for a started
 * word of two letters or more the words that begin with it ("kü" → "küche:"); after a known word
 * and its colon its values that contain the rest ("küche:deu" → "Küche: Deutsch"). Only the last
 * word of the text counts; plain and unknown words suggest nothing.
 */
export function filterWordSuggestions(
  query: string,
  words: readonly FilterWord[],
): FilterWordSuggestion[] {
  const { before, token } = lastToken(query);
  const colon = token.indexOf(':');
  if (colon < 0) {
    if (token.length < 2) return [];
    const typed = normalizeText(token);
    return words
      .filter((word) => normalizeText(word.word).startsWith(typed))
      .slice(0, MAX_WORDS)
      .map((word) => ({
        kind: 'word',
        label: `${word.word}:`,
        hint: word.label,
        query: `${before}${word.word}:`,
      }));
  }
  const word = findWord(words, token.slice(0, colon));
  if (!word) return [];
  const typed = normalizeText(token.slice(colon + 1));
  const rest = before.trimEnd();
  return word.values
    .filter((value) => typed === '' || normalizeText(value.label).includes(typed))
    .slice(0, MAX_VALUES)
    .map((value) => ({
      kind: 'value',
      word: word.word,
      value: value.value,
      label: `${word.label}: ${value.label}${value.count === undefined ? '' : ` (${value.count})`}`,
      query: rest,
    }));
}

/** The text to search for: without filter words of known words, which are being typed (AC-039). */
export function searchTextOf(query: string, words: readonly FilterWord[]): string {
  return query
    .split(/\s+/)
    .filter((part) => {
      const colon = part.indexOf(':');
      return colon < 0 || findWord(words, part.slice(0, colon)) === undefined;
    })
    .join(' ')
    .trim();
}

// ---------- The words of each list of "Erleben" ----------

const RATING_WORD: FilterWord = {
  word: 'bewertung',
  label: 'Bewertung',
  values: MIN_RATINGS.map((stars) => ({ value: String(stars), label: minRatingLabel(stars) })),
};

const facetValues = (facets: readonly CuisineFacet[]): FilterWordValue[] =>
  facets.map((facet) => ({ value: facet.key, label: facet.label, count: facet.count }));

const addOnce = <T>(values: readonly T[], value: T): T[] =>
  values.includes(value) ? [...values] : [...values, value];

const COURSES: readonly Course[] = ['breakfast', 'main', 'side', 'dessert', 'snack', 'drink'];

/** Recipes (AC-039): the quick filters under "ist", then the sections of the filter panel. */
export function recipeFilterWords(
  cuisines: readonly CuisineFacet[],
  tags: readonly CuisineFacet[],
): FilterWord[] {
  return [
    {
      word: 'ist',
      label: 'Ist',
      values: [
        { value: 'favorit', label: 'Favorit' },
        { value: 'auswahl', label: 'In der Auswahl' },
        { value: 'selten', label: 'Lange nicht gekocht' },
        { value: 'fuer-alle', label: 'Passt für alle' },
        { value: 'unfertig', label: 'Unfertig' },
      ],
    },
    { word: 'küche', label: 'Küche', values: facetValues(cuisines) },
    {
      word: 'gang',
      label: 'Gang',
      values: COURSES.map((course) => ({ value: course, label: courseLabel(course) })),
    },
    {
      word: 'zeit',
      label: 'Zeit',
      values: TIME_LIMITS.map((minutes) => ({
        value: String(minutes),
        label: timeLimitLabel(minutes),
      })),
    },
    {
      word: 'ernährung',
      label: 'Ernährung',
      values: [
        { value: 'vegetarian', label: 'Vegetarisch' },
        { value: 'vegan', label: 'Vegan' },
      ],
    },
    {
      word: 'art',
      label: 'Art',
      values: RECIPE_KINDS.map((kind) => ({ value: kind.value, label: kind.label })),
    },
    { word: 'schlagwort', label: 'Schlagwort', values: facetValues(tags) },
    RATING_WORD,
  ];
}

/** Sets the value a picked suggestion of recipeFilterWords names; anything unknown changes nothing. */
export function applyRecipeFilterWord(
  filter: RecipeListFilter,
  word: string,
  value: string,
): RecipeListFilter {
  switch (word) {
    case 'ist':
      if (value === 'favorit') return { ...filter, favorites: true };
      if (value === 'auswahl') return { ...filter, selection: true };
      if (value === 'selten') return { ...filter, rare: true };
      if (value === 'fuer-alle') return { ...filter, fitsAll: true };
      if (value === 'unfertig') return { ...filter, unfinished: true };
      return filter;
    case 'küche':
      return { ...filter, cuisines: addOnce(filter.cuisines, value) };
    case 'gang':
      return COURSES.includes(value as Course)
        ? { ...filter, courses: addOnce(filter.courses, value as Course) }
        : filter;
    case 'zeit': {
      const minutes = Number(value) as TimeLimit;
      return TIME_LIMITS.includes(minutes) ? { ...filter, maxMinutes: minutes } : filter;
    }
    case 'ernährung':
      return value === 'vegetarian' || value === 'vegan' ? { ...filter, diet: value } : filter;
    case 'art':
      return value === 'recipe' || value === 'collection' ? { ...filter, kind: value } : filter;
    case 'schlagwort':
      return { ...filter, tags: addOnce(filter.tags, value) };
    case 'bewertung':
      return withRating(filter, value);
    default:
      return filter;
  }
}

function withRating<F extends { minRating?: MinRating }>(filter: F, value: string): F {
  const stars = Number(value) as MinRating;
  return MIN_RATINGS.includes(stars) ? { ...filter, minRating: stars } : filter;
}

const COMMON_IS: FilterWord = {
  word: 'ist',
  label: 'Ist',
  values: [
    { value: 'favorit', label: 'Favorit' },
    { value: 'auswahl', label: 'In der Auswahl' },
  ],
};

/** Restaurants (AC-039). */
export function restaurantFilterWords(
  cuisines: readonly CuisineFacet[],
  tags: readonly CuisineFacet[],
): FilterWord[] {
  return [
    COMMON_IS,
    { word: 'küche', label: 'Küche', values: facetValues(cuisines) },
    {
      word: 'preis',
      label: 'Preis',
      values: PRICE_LEVELS.map((level) => ({ value: String(level), label: priceLabel(level) })),
    },
    { word: 'schlagwort', label: 'Schlagwort', values: facetValues(tags) },
    RATING_WORD,
  ];
}

export function applyRestaurantFilterWord(
  filter: RestaurantListFilter,
  word: string,
  value: string,
): RestaurantListFilter {
  switch (word) {
    case 'ist':
      if (value === 'favorit') return { ...filter, favorites: true };
      if (value === 'auswahl') return { ...filter, selection: true };
      return filter;
    case 'küche':
      return { ...filter, cuisines: addOnce(filter.cuisines, value) };
    case 'preis': {
      const level = Number(value) as PriceLevel;
      return PRICE_LEVELS.includes(level)
        ? { ...filter, priceLevels: addOnce(filter.priceLevels, level) }
        : filter;
    }
    case 'schlagwort':
      return { ...filter, tags: addOnce(filter.tags, value) };
    case 'bewertung':
      return withRating(filter, value);
    default:
      return filter;
  }
}

/**
 * Activities (AC-039): "art" with the household's kinds and "ohne Art", each with how many
 * activities have it (`counts` by kind id and "none", AC-052).
 */
export function activityFilterWords(
  kinds: readonly ActivityKind[],
  counts: Readonly<Record<string, number>> = {},
): FilterWord[] {
  return [
    COMMON_IS,
    {
      word: 'art',
      label: 'Art',
      values: [
        ...[...kinds]
          .sort((a, b) => a.name.localeCompare(b.name, 'de'))
          .map((kind) => ({ value: kind.id, label: kind.name, count: counts[kind.id] ?? 0 })),
        { value: 'none', label: 'ohne Art', count: counts.none ?? 0 },
      ],
    },
    RATING_WORD,
  ];
}

export function applyActivityFilterWord(
  filter: ActivityListFilter,
  word: string,
  value: string,
): ActivityListFilter {
  switch (word) {
    case 'ist':
      if (value === 'favorit') return { ...filter, favorites: true };
      if (value === 'auswahl') return { ...filter, selection: true };
      return filter;
    case 'art':
      return { ...filter, kind: value };
    case 'bewertung':
      return withRating(filter, value);
    default:
      return filter;
  }
}
