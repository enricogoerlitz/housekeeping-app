import { z } from 'zod';

import {
  EMPTY_ACTIVITY_LIST_FILTER,
  type ActivityListFilter,
  type ActivitySort,
} from './activities';
import { parseISODate, toISODate } from './dates';
import type { CalendarView } from './calendar';
import {
  DEFAULT_RECIPE_SORT,
  EMPTY_RECIPE_LIST_FILTER,
  type DietFilter,
  type MinRating,
  type RecipeListFilter,
  type RecipeListSort,
  type TimeLimit,
} from './recipe-list';
import {
  DEFAULT_RESTAURANT_SORT,
  EMPTY_RESTAURANT_LIST_FILTER,
  type PriceLevel,
  type RestaurantListFilter,
  type RestaurantListSort,
} from './restaurant-list';
import { parseTripPeriods, tripPeriodsParam } from './trip-list';
import type { Course, Id, ISODate, RecipeKind } from './types';

// Spec 0019 "Zustand in der Adresse" (REQ-018): every parameter of every page, with its values,
// in one place. Pages read and write the address only through this list; a new window adds its
// `fenster=<name>` or its object parameter here (spec appendix). Names are German, lower case,
// without umlauts; defaults never appear in the address.

// ---------- Value schemas ----------

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const Day = z
  .string()
  .refine((value) => DAY.test(value) && toISODate(parseISODate(value)) === value);
const Uuid = z.uuid();
const Flag = z.literal('1');
const Text = z.string().max(200);
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const PositiveInt = z
  .string()
  .regex(/^[1-9]\d{0,2}$/)
  .transform(Number);
const oneOf = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values);

/** One parameter: a single value (the first of a repeated one counts) or a repeated list. */
interface OneParam<S extends z.ZodType> {
  kind: 'one';
  schema: S;
  /** The value that never appears in the address, e.g. `ansicht=woche` in the calendar. */
  fallback?: string;
}
interface ManyParam<S extends z.ZodType> {
  kind: 'many';
  schema: S;
}
type ParamSpec = OneParam<z.ZodType> | ManyParam<z.ZodType>;

const one = <S extends z.ZodType>(schema: S, fallback?: string): OneParam<S> => ({
  kind: 'one',
  schema,
  fallback,
});
const many = <S extends z.ZodType>(schema: S): ManyParam<S> => ({ kind: 'many', schema });

/** Where a detail page was opened from (REQ-006). */
export const ORIGINS = [
  'uebersicht',
  'essen',
  'kalender',
  'liste',
  'haushalt',
  'verwalten',
  'reisen',
  // Spec 0067: the agent, a tab in "KI zuerst".
  'agent',
  // Spec 0110, REQ-002: Sport, `/sport` and every address below it.
  'sport',
  // Spec 0111, REQ-002: „Trainings“ in Sport, its own tab.
  'trainings',
  // Spec 0152, REQ-003: „Übungen“ in Sport with the tabs „Übungen“ and „Geräte“, in the sidebar
  // (no tab of the phone's bar).
  'katalog',
  // Spec 0152, REQ-002: „Fortschritt“ in Sport with the tabs „Übungen“, „Körper“ and „Ziele“.
  'fortschritt',
  // Spec 0136, REQ-004: „Kalender“ in Sport, its own tab.
  'sportkalender',
] as const;
export type Origin = (typeof ORIGINS)[number];
const Von = one(oneOf(ORIGINS));

/** A notification hands over the household once; the page switches and removes it. */
const Haushalt = one(Uuid);

// ---------- Recipe list values ----------

const RECIPE_SORT_SLUGS = {
  recent: 'zuletzt',
  count: 'haeufig',
  rating: 'bewertung',
  new: 'neu',
  title: 'name',
  random: 'zufall',
} as const satisfies Record<RecipeListSort, string>;
const DIET_SLUGS = { vegetarian: 'vegetarisch', vegan: 'vegan' } as const satisfies Record<
  DietFilter,
  string
>;
const KIND_SLUGS = { recipe: 'rezepte', collection: 'sammlungen' } as const satisfies Record<
  RecipeKind,
  string
>;
const COURSE_SLUGS = {
  breakfast: 'fruehstueck',
  main: 'hauptgericht',
  side: 'beilage',
  dessert: 'dessert',
  snack: 'snack',
  drink: 'getraenk',
} as const satisfies Record<Course, string>;
const RESTAURANT_SORT_SLUGS = ['zuletzt', 'bewertung', 'neu', 'name', 'zufall'] as const;
const values = <T extends Record<string, string>>(slugs: T) =>
  Object.values(slugs) as [T[keyof T], ...T[keyof T][]];
const invert = <K extends string, V extends string>(slugs: Record<K, V>): Record<V, K> =>
  Object.fromEntries(Object.entries(slugs).map(([key, value]) => [value, key])) as Record<V, K>;

const CALENDAR_VIEW_SLUGS = {
  week: 'woche',
  month: 'monat',
  year: 'jahr',
} as const satisfies Record<CalendarView, string>;

// ---------- The list ----------

/**
 * The window of a "Geplant" row over the page of its recipe, restaurant or activity (spec 0125,
 * REQ-001): an entry, or a Termin of a series as in the calendar.
 */
const PLANNED_WINDOW = {
  eintrag: one(Uuid),
  serie: one(Uuid),
  termin: one(Day),
} as const;

/**
 * Every page with the parameters it reads (spec appendix). `id` is the route segment of a detail
 * page; an id that is not a uuid shows "nicht gefunden" (AC-053).
 */
export const PAGE_PARAMS = {
  uebersicht: {
    tag: one(Day),
    // The menu "Neu" on phones and its windows (spec 0076, REQ-001).
    fenster: one(
      oneOf([
        'neu-eintrag',
        'erledigt',
        'neu',
        'neu-rezept',
        'neu-restaurant',
        'neu-aktivitaet',
        'rezeptzutaten',
        'aus-kalender',
        'neu-dauerposten',
        'neu-reise',
        'neu-reisetasche',
        'neu-artikel',
        // Spec 0171, AC-024: "Aufgabe" of "Neu".
        'neu-aufgabe',
      ]),
    ),
    reise: one(Uuid),
    haushalt: Haushalt,
  },
  kalender: {
    ansicht: one(oneOf(values(CALENDAR_VIEW_SLUGS)), 'woche'),
    tag: one(Day),
    fenster: one(oneOf(['tag', 'neu-eintrag', 'neu-reise', 'aus-kalender', 'auswahl'])),
    eintrag: one(Uuid),
    /** A Termin of a series: the series and the day the rule gives it (spec 0041, REQ-003). */
    serie: one(Uuid),
    termin: one(Day),
    zeit: one(Time),
    reise: one(Uuid),
    /** The chore window of a chore in the calendar (spec 0021, REQ-016). */
    aufgabe: one(Uuid),
    haushalt: Haushalt,
    /** Spec 0136, AC-019: Sport's calendar opens „Training starten“ for the entry or Termin. */
    starten: one(Flag),
  },
  rezepte: {
    // Spec 0070, REQ-001: "Erleben" with four views.
    ansicht: one(oneOf(['rezepte', 'restaurants', 'aktivitaeten', 'auswahl']), 'rezepte'),
    suche: one(Text),
    art: one(oneOf(values(KIND_SLUGS))),
    favoriten: one(Flag),
    ernaehrung: one(oneOf(values(DIET_SLUGS))),
    dauer: one(oneOf(['15', '30', '60', '120'])),
    'fuer-alle': one(Flag),
    selten: one(Flag),
    /** Only unfinished recipes (spec 0061, REQ-002). */
    unfertig: one(Flag),
    /** Only what is in the "Auswahl" (spec 0070, AC-033), in every view of "Erleben". */
    auswahl: one(Flag),
    /** The kind of the view "Aktivitäten": its id, or "ohne" (spec 0070, AC-034). */
    aktivitaetsart: one(z.union([Uuid, z.literal('ohne')])),
    gang: many(oneOf(values(COURSE_SLUGS))),
    kueche: many(Text),
    /** Tag keys, all of them must fit (spec 0037, REQ-006). */
    schlagwort: many(Text),
    bewertung: one(oneOf(['4', '4.5'])),
    preis: many(oneOf(['1', '2', '3', '4'])),
    sortierung: one(oneOf([...values(RECIPE_SORT_SLUGS), ...RESTAURANT_SORT_SLUGS])),
    // "bearbeiten" and "einplanen" for the restaurant chosen next to the list (spec 0024);
    // "einplanen", "sammlung" and "vorratscheck" for the recipe there (spec 0038).
    // "neu-aktivitaet" and "arten" of the view "Aktivitäten" (spec 0070, REQ-001; spec 0041).
    fenster: one(
      oneOf([
        'neu',
        'neu-restaurant',
        'neu-aktivitaet',
        'arten',
        'bearbeiten',
        'einplanen',
        'sammlung',
        'vorratscheck',
        // Spec 0070, AC-036: the selection, from its floating button.
        'auswahl',
      ]),
    ),
    restaurant: one(Uuid),
    /** The activity beside the list (spec 0038), in the view "Aktivitäten". */
    aktivitaet: one(Uuid),
    /** The recipe in the quick view beside the list, with its page's portions and variant. */
    rezept: one(Uuid),
    ...PLANNED_WINDOW,
    portionen: one(PositiveInt),
    variante: one(Uuid),
    link: one(z.string().max(2000)),
    name: one(Text),
    von: Von,
  },
  rezept: {
    id: one(Uuid),
    von: Von,
    portionen: one(PositiveInt),
    variante: one(Uuid),
    fenster: one(oneOf(['einplanen', 'sammlung', 'vorratscheck', 'auswahl'])),
    ...PLANNED_WINDOW,
  },
  kochen: {
    id: one(Uuid),
    // The recipe's origin, so the highlight stays there while cooking (spec 0057, AC-015).
    von: Von,
    schritt: one(PositiveInt),
    variante: one(Uuid),
    portionen: one(PositiveInt),
  },
  restaurant: {
    id: one(Uuid),
    von: Von,
    fenster: one(oneOf(['einplanen', 'route', 'bearbeiten', 'auswahl'])),
    ...PLANNED_WINDOW,
  },
  aktivitaeten: {
    suche: one(Text),
    favoriten: one(Flag),
    sortierung: one(oneOf(['name', 'bewertung', 'zuletzt']), 'name'),
    aktivitaet: one(Uuid),
    // "arten": the kinds under "Verwalten" (spec 0041, REQ-001).
    fenster: one(oneOf(['neu-aktivitaet', 'einplanen', 'bearbeiten', 'arten'])),
    von: Von,
  },
  aktivitaet: {
    id: one(Uuid),
    von: Von,
    fenster: one(oneOf(['einplanen', 'bearbeiten', 'auswahl'])),
    ...PLANNED_WINDOW,
  },
  liste: {
    posten: one(Uuid),
    // "neu-posten": "Neu → Listeneintrag" of the Übersicht, the cursor in "Was fehlt?" (spec 0076).
    fenster: one(oneOf(['vorratscheck', 'aus-kalender', 'neu-posten'])),
    tag: one(Day),
  },
  einkaufen: {},
  haushalt: {
    ansicht: one(oneOf(['anstehend', 'alle', 'verlauf']), 'anstehend'),
    aufgabe: one(Uuid),
    verlauf: one(Uuid),
    person: one(Uuid),
    'nur-aufgabe': one(Uuid),
    fenster: one(oneOf(['neu-aufgabe', 'erledigt'])),
    haushalt: Haushalt,
  },
  artikel: {
    filter: one(
      oneOf([
        'ohne-bereich',
        'vorrat',
        'neu-aus-rezepten',
        'aehnliche-namen',
        'unbenutzt',
        'ernaehrung-unbekannt',
      ]),
    ),
    bereich: one(Uuid),
    suche: one(Text),
    sortierung: one(oneOf(['name', 'neu']), 'name'),
    artikel: one(Uuid),
    fenster: one(oneOf(['neu-artikel'])),
    von: Von,
  },
  maerkte: {
    ansicht: one(oneOf(['maerkte', 'bereiche']), 'maerkte'),
    markt: one(Uuid),
    fenster: one(oneOf(['neu-markt', 'neu-bereich'])),
    von: Von,
  },
  markt: {
    id: one(Uuid),
    von: Von,
  },
  reisetaschen: {
    tasche: one(Uuid),
    reise: one(Uuid),
    von: Von,
  },
  reisetasche: {
    id: one(Uuid),
    von: Von,
  },
  reisen: {
    reise: one(Uuid),
    fenster: one(oneOf(['neu-reise'])),
    // Spec 0100, REQ-001: the filter "Zeitraum", years and months of the start ("2025,2026-03");
    // invalid parts are dropped, nothing valid is no filter.
    zeitraum: one(
      Text.transform((value) => tripPeriodsParam(parseTripPeriods(value))).pipe(z.string()),
    ),
    von: Von,
  },
  verwalten: {},
  // Spec 0060: "Dauerposten" under "Verwalten", also from the list's ⋯.
  dauerposten: { von: Von },
  // Spec 0066: the KI-Agent, from "Restaurants" (von=essen) or "Aktivitäten"; the chat shown and
  // the windows "Verlauf", "In der Nähe von" and, from its floating button, the "Auswahl" (spec
  // 0075, AC-079).
  'ki-agent': {
    von: Von,
    chat: one(Uuid),
    fenster: one(oneOf(['verlauf', 'ort', 'auswahl'])),
    // Spec 0067: ✨ of "Restaurants" and "Aktivitäten" opens a new chat with the badge "Ausgehen";
    // `aus=aktivitaeten` names the page "Zurück" leads to.
    badge: one(oneOf(['rezepte', 'ausgehen', 'planen', 'einkaufen', 'haushalt'])),
    aus: one(oneOf(['aktivitaeten'])),
  },
  einstellungen: {
    // Spec 0152, REQ-006: „Erinnerung“ only in Sport's settings.
    abschnitt: one(oneOf(['profil', 'darstellung', 'ki', 'erinnerung'])),
    fenster: one(oneOf(['profil'])),
  },
  mitglieder: {
    fenster: one(oneOf(['umbenennen'])),
    von: Von,
  },
  // Spec 0114, REQ-007: the history of one chore as a page over the one its window was open on.
  'aufgabe-verlauf': {
    aufgabe: one(Uuid),
    verlauf: one(Uuid),
    von: Von,
  },
  feedback: {
    filter: one(oneOf(['neu', 'angenommen', 'abgelehnt', 'erledigt'])),
    feedback: one(Uuid),
    von: Von,
  },
  // Spec 0148, AC-009: the address of the former Trainingsmodus leads to the training's page.
  training: {
    id: one(Uuid),
  },
  /** Spec 0148, REQ-008: „Im Studio“, a training's page dark on the whole screen. */
  studio: {
    id: one(Uuid),
  },
  /** Spec 0132, REQ-012: one training's page, `/sport/trainings/<id>`. */
  trainingseinheit: {
    id: one(Uuid),
    /** Spec 0136, REQ-008: „Im Kalender eintragen?“ after „Fertig“. */
    eintragen: one(Flag),
  },
  /** Spec 0142, Entscheidung 15: one Vorlage's page, `/sport/trainings/vorlagen/<id>`. */
  trainingsvorlage: {
    id: one(Uuid),
  },
  /** Spec 0152, REQ-002: the tabs of „Fortschritt“, `/sport/fortschritt`. */
  fortschritt: {
    reiter: one(oneOf(['uebungen', 'koerper', 'ziele']), 'uebungen'),
    // Spec 0233, REQ-001: the Sportart shown; without one the Überblick over all.
    sportart: one(z.string().regex(/^[a-z_]{1,40}$/)),
  },
  /** Spec 0152, REQ-003: the tabs of „Übungen“, `/sport/uebungen`. */
  uebungen: {
    reiter: one(oneOf(['uebungen', 'geraete']), 'uebungen'),
    // Phones open it from „Fortschritt“ or a training; „Zurück“ leads there.
    von: Von,
  },
  /** Spec 0152, REQ-005: one exercise's page with its history, `/sport/uebungen/<id>`. */
  uebung: {
    id: one(Uuid),
    von: Von,
  },
  /** Spec 0136, REQ-009: an activity in Sport, `/sport/kalender/aktivitaet/<id>`. */
  'sport-aktivitaet': {
    id: one(Uuid),
  },
  /** The Web Share target keeps the names the manifest gives it. */
  teilen: {
    url: one(z.string()),
    text: one(z.string()),
  },
} as const satisfies Record<string, Record<string, ParamSpec>>;

export type PageKey = keyof typeof PAGE_PARAMS;

type ValueOf<P> =
  P extends OneParam<infer S> ? z.output<S> : P extends ManyParam<infer S> ? z.output<S>[] : never;

/** The parameters of a page as read from or written to the address; all optional. */
export type PageParams<K extends PageKey> = {
  -readonly [N in keyof (typeof PAGE_PARAMS)[K]]?: ValueOf<(typeof PAGE_PARAMS)[K][N]>;
};

/** Raw route parameters as the router hands them over. */
export type RawParams = Readonly<Record<string, string | readonly string[] | undefined>>;

export interface ReadParams<K extends PageKey> {
  values: PageParams<K>;
  /**
   * Parameters of this page that are in the address but should not be: invalid values (ignored,
   * AC-034, AC-039) or a default. The page removes them, so the address shows what it shows.
   */
  invalid: string[];
}

function specsOf(page: PageKey): Readonly<Record<string, ParamSpec>> {
  return PAGE_PARAMS[page];
}

/** Reads the page's parameters; anything invalid is ignored and reported (REQ-017, REQ-018). */
export function readPageParams<K extends PageKey>(page: K, raw: RawParams): ReadParams<K> {
  const result: Record<string, unknown> = {};
  const invalid: string[] = [];
  for (const [name, spec] of Object.entries(specsOf(page))) {
    const value = raw[name];
    if (value === undefined) continue;
    const list: readonly string[] = typeof value === 'string' ? [value] : value;
    if (spec.kind === 'one') {
      const first = list[0];
      const parsed = first === undefined ? undefined : spec.schema.safeParse(first);
      if (parsed?.success) {
        result[name] = parsed.data;
        if (first === spec.fallback) invalid.push(name);
      } else invalid.push(name);
    } else {
      const parsed = list.flatMap((entry) => {
        const item = spec.schema.safeParse(entry);
        return item.success ? [item.data] : [];
      });
      if (parsed.length > 0) result[name] = parsed;
      if (parsed.length !== list.length) invalid.push(name);
    }
  }
  return { values: result as PageParams<K>, invalid };
}

/** The value as it stands in the address, or undefined when it is left out. */
function written(spec: ParamSpec, value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const list = (Array.isArray(value) ? value : [value]).map(String).filter((v) => v.trim() !== '');
  if (list.length === 0) return undefined;
  if (spec.kind === 'one') {
    const [first] = list;
    return first === undefined || first === spec.fallback ? undefined : [first];
  }
  return list;
}

/**
 * The page's values as query parameters, in the order of the list; defaults and empty values
 * are left out. Undefined clears a parameter.
 */
export function pageQuery<K extends PageKey>(
  page: K,
  values: PageParams<K>,
): Record<string, string | string[] | undefined> {
  const query: Record<string, string | string[] | undefined> = {};
  const given = values as Record<string, unknown>;
  for (const [name, spec] of Object.entries(specsOf(page))) {
    if (!(name in given)) continue;
    const list = written(spec, given[name]);
    query[name] = list === undefined ? undefined : spec.kind === 'one' ? list[0] : list;
  }
  return query;
}

/**
 * Every parameter of the page as it was in `values`, the others cleared: what going back to the
 * entry below a window restores (spec 0019, REQ-013). A window can change parameters it did not
 * open with (new article → that article), and those must not survive the way back.
 */
export function pageParamsBefore<K extends PageKey>(page: K, values: PageParams<K>): PageParams<K> {
  const given = values as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(specsOf(page)).map((name) => [name, given[name]]),
  ) as PageParams<K>;
}

// ---------- Recipe list ----------

export interface RecipeListAddressState {
  query: string;
  filter: RecipeListFilter;
  sort: RecipeListSort;
}

const RECIPE_SORT_OF = invert(RECIPE_SORT_SLUGS);
const DIET_OF = invert(DIET_SLUGS);
const KIND_OF = invert(KIND_SLUGS);
const COURSE_OF = invert(COURSE_SLUGS);

/**
 * Search, filter and sort of "Essen → Rezepte" from the address (AC-032, AC-034). Without a sort
 * in the address the one stored on the device applies (spec 0036, REQ-002).
 */
export function recipeListFromParams(
  values: PageParams<'rezepte'>,
  storedSort: RecipeListSort = DEFAULT_RECIPE_SORT,
): RecipeListAddressState {
  const sortSlug = values.sortierung;
  const sort: RecipeListSort =
    sortSlug !== undefined && sortSlug in RECIPE_SORT_OF
      ? RECIPE_SORT_OF[sortSlug as keyof typeof RECIPE_SORT_OF]
      : storedSort;
  const filter: RecipeListFilter = {
    ...EMPTY_RECIPE_LIST_FILTER,
    favorites: values.favoriten === '1',
    fitsAll: values['fuer-alle'] === '1',
    rare: values.selten === '1',
    unfinished: values.unfertig === '1',
    selection: values.auswahl === '1',
    courses: (values.gang ?? []).map((slug) => COURSE_OF[slug]),
    cuisines: values.kueche ?? [],
    tags: values.schlagwort ?? [],
  };
  if (values.art) filter.kind = KIND_OF[values.art];
  if (values.ernaehrung) filter.diet = DIET_OF[values.ernaehrung];
  if (values.dauer) filter.maxMinutes = Number(values.dauer) as TimeLimit;
  if (values.bewertung) filter.minRating = Number(values.bewertung) as MinRating;
  return { query: values.suche ?? '', filter, sort };
}

/** The address values of the recipe list; undefined clears the parameter. */
export function recipeListToParams(state: RecipeListAddressState): PageParams<'rezepte'> {
  const { filter } = state;
  return {
    suche: state.query.trim() === '' ? undefined : state.query,
    art: filter.kind ? KIND_SLUGS[filter.kind] : undefined,
    favoriten: filter.favorites ? '1' : undefined,
    ernaehrung: filter.diet ? DIET_SLUGS[filter.diet] : undefined,
    dauer: filter.maxMinutes
      ? (String(filter.maxMinutes) as '15' | '30' | '60' | '120')
      : undefined,
    'fuer-alle': filter.fitsAll ? '1' : undefined,
    selten: filter.rare ? '1' : undefined,
    unfertig: filter.unfinished ? '1' : undefined,
    auswahl: filter.selection ? '1' : undefined,
    gang: filter.courses.map((course) => COURSE_SLUGS[course]),
    kueche: [...filter.cuisines],
    schlagwort: [...filter.tags],
    bewertung: filter.minRating ? (String(filter.minRating) as '4' | '4.5') : undefined,
    sortierung: state.sort === DEFAULT_RECIPE_SORT ? undefined : RECIPE_SORT_SLUGS[state.sort],
  };
}

// ---------- Restaurant list ----------

export interface RestaurantListAddressState {
  query: string;
  filter: RestaurantListFilter;
  sort: RestaurantListSort;
}

const RESTAURANT_SORT_OF: Record<string, RestaurantListSort> = {
  zuletzt: 'lastVisit',
  bewertung: 'rating',
  neu: 'new',
  name: 'title',
  zufall: 'random',
};
const RESTAURANT_SORT_SLUG: Record<RestaurantListSort, (typeof RESTAURANT_SORT_SLUGS)[number]> = {
  lastVisit: 'zuletzt',
  rating: 'bewertung',
  new: 'neu',
  title: 'name',
  random: 'zufall',
};

/** Search, filter and sort of "Essen → Restaurants" from the address (AC-043). */
export function restaurantListFromParams(
  values: PageParams<'rezepte'>,
  storedSort: RestaurantListSort = DEFAULT_RESTAURANT_SORT,
): RestaurantListAddressState {
  const filter: RestaurantListFilter = {
    ...EMPTY_RESTAURANT_LIST_FILTER,
    favorites: values.favoriten === '1',
    selection: values.auswahl === '1',
    cuisines: values.kueche ?? [],
    tags: values.schlagwort ?? [],
    priceLevels: (values.preis ?? []).map((level) => Number(level) as PriceLevel),
  };
  if (values.bewertung) filter.minRating = Number(values.bewertung) as MinRating;
  return {
    query: values.suche ?? '',
    filter,
    sort:
      values.sortierung === undefined
        ? storedSort
        : (RESTAURANT_SORT_OF[values.sortierung] ?? DEFAULT_RESTAURANT_SORT),
  };
}

/** The address values of the restaurant list; undefined clears the parameter. */
export function restaurantListToParams(state: RestaurantListAddressState): PageParams<'rezepte'> {
  const { filter } = state;
  return {
    suche: state.query.trim() === '' ? undefined : state.query,
    favoriten: filter.favorites ? '1' : undefined,
    auswahl: filter.selection ? '1' : undefined,
    kueche: [...filter.cuisines],
    schlagwort: [...filter.tags],
    bewertung: filter.minRating ? (String(filter.minRating) as '4' | '4.5') : undefined,
    preis: filter.priceLevels.map((level) => String(level) as '1' | '2' | '3' | '4'),
    sortierung:
      state.sort === DEFAULT_RESTAURANT_SORT ? undefined : RESTAURANT_SORT_SLUG[state.sort],
  };
}

// ---------- Activity list ----------

export interface ActivityListAddressState {
  query: string;
  filter: ActivityListFilter;
  sort: ActivitySort;
}

const ACTIVITY_SORT_OF: Record<string, ActivitySort> = {
  zuletzt: 'recent',
  bewertung: 'rating',
  neu: 'new',
  name: 'name',
  zufall: 'random',
};
const ACTIVITY_SORT_SLUG = {
  recent: 'zuletzt',
  rating: 'bewertung',
  new: 'neu',
  name: 'name',
  random: 'zufall',
} as const satisfies Record<ActivitySort, (typeof RESTAURANT_SORT_SLUGS)[number]>;
const DEFAULT_ACTIVITY_SORT: ActivitySort = 'name';

/**
 * Search, filter and sort of "Erleben → Aktivitäten" from the address, the same parameters as
 * restaurants (spec 0070, REQ-009) plus "aktivitaetsart" (AC-034).
 */
export function activityListFromParams(
  values: PageParams<'rezepte'>,
  storedSort: ActivitySort = DEFAULT_ACTIVITY_SORT,
): ActivityListAddressState {
  const filter: ActivityListFilter = {
    ...EMPTY_ACTIVITY_LIST_FILTER,
    favorites: values.favoriten === '1',
    selection: values.auswahl === '1',
  };
  if (values.aktivitaetsart) {
    filter.kind = values.aktivitaetsart === 'ohne' ? 'none' : values.aktivitaetsart;
  }
  if (values.bewertung) filter.minRating = Number(values.bewertung) as MinRating;
  return {
    query: values.suche ?? '',
    filter,
    sort:
      values.sortierung === undefined
        ? storedSort
        : (ACTIVITY_SORT_OF[values.sortierung] ?? DEFAULT_ACTIVITY_SORT),
  };
}

/** The address values of the activity list; undefined clears the parameter. */
export function activityListToParams(state: ActivityListAddressState): PageParams<'rezepte'> {
  const { filter } = state;
  return {
    suche: state.query.trim() === '' ? undefined : state.query,
    favoriten: filter.favorites ? '1' : undefined,
    auswahl: filter.selection ? '1' : undefined,
    aktivitaetsart: filter.kind === 'none' ? 'ohne' : filter.kind,
    bewertung: filter.minRating ? (String(filter.minRating) as '4' | '4.5') : undefined,
    sortierung: state.sort === DEFAULT_ACTIVITY_SORT ? undefined : ACTIVITY_SORT_SLUG[state.sort],
  };
}

/** Every list parameter of "Essen", cleared: switching the view starts from these. */
export const FOOD_LIST_CLEARED: PageParams<'rezepte'> = {
  suche: undefined,
  art: undefined,
  favoriten: undefined,
  ernaehrung: undefined,
  dauer: undefined,
  'fuer-alle': undefined,
  selten: undefined,
  unfertig: undefined,
  auswahl: undefined,
  aktivitaetsart: undefined,
  gang: undefined,
  kueche: undefined,
  schlagwort: undefined,
  bewertung: undefined,
  preis: undefined,
  sortierung: undefined,
};

// ---------- Calendar ----------

const CALENDAR_VIEW_OF = invert(CALENDAR_VIEW_SLUGS);

/** View and chosen day of the calendar; without them the week of today (AC-039). */
export function calendarFromParams(
  values: PageParams<'kalender'>,
  today: ISODate,
): { view: CalendarView; day: ISODate } {
  return {
    view: values.ansicht ? CALENDAR_VIEW_OF[values.ansicht] : 'week',
    day: values.tag ?? today,
  };
}

export function calendarViewSlug(view: CalendarView): PageParams<'kalender'>['ansicht'] {
  return CALENDAR_VIEW_SLUGS[view];
}

// ---------- Cooking mode ----------

/** The step index for `schritt` (1-based) of `count` steps; too far gives the last (AC-046). */
export function cookingStepFromParam(step: number | undefined, count: number): number {
  if (count <= 0 || step === undefined) return 0;
  return Math.min(step, count) - 1;
}

// ---------- Navigation ----------

/**
 * The section a detail page belongs to: its origin from `von`, or its own section when `von` is
 * missing or unknown (REQ-006, AC-018).
 */
export function sectionOfOrigin(von: string | undefined, own: Origin): Origin {
  return (ORIGINS as readonly string[]).includes(von ?? '') ? (von as Origin) : own;
}

/** The start page of each section (REQ-005). */
export const SECTION_START: Record<Origin, string> = {
  uebersicht: '/',
  essen: '/erleben',
  kalender: '/kalender',
  liste: '/liste',
  haushalt: '/haushalt',
  verwalten: '/verwalten',
  reisen: '/reisen',
  agent: '/ki-agent',
  sport: '/sport',
  trainings: '/sport/trainings',
  katalog: '/sport/uebungen',
  fortschritt: '/sport/fortschritt',
  sportkalender: '/sport/kalender',
};

export function sectionOfStartPath(pathname: string): Origin | undefined {
  return ORIGINS.find((origin) => SECTION_START[origin] === pathname);
}

const OWN_SECTION: readonly [prefix: string, section: Origin][] = [
  ['/erleben', 'essen'],
  // The old addresses forward to /erleben (spec 0070, REQ-011).
  ['/rezepte', 'essen'],
  ['/aktivitaeten', 'essen'],
  ['/rezept/', 'essen'],
  ['/restaurant/', 'essen'],
  ['/aktivitaet/', 'essen'],
  ['/kalender', 'kalender'],
  ['/liste', 'liste'],
  ['/einkaufen', 'liste'],
  ['/haushalt', 'haushalt'],
  ['/reisen', 'reisen'],
  // Only below `/sport/` (its start page is exact above): `/sportverein` is no Sport page.
  ['/sport/trainings/', 'trainings'],
  ['/sport/uebungen/', 'katalog'],
  ['/sport/fortschritt/', 'fortschritt'],
  ['/sport/kalender/', 'sportkalender'],
  // Spec 0152, AC-003: Sport's settings highlight no tab, like Zuhause's (below "Verwalten").
  ['/sport/einstellungen', 'verwalten'],
  // Spec 0156, AC-010 (R-24): the circuit timer and „Im Studio“ are no part of „Heute“.
  ['/sport/timer', 'verwalten'],
  ['/sport/studio', 'verwalten'],
  ['/sport/', 'sport'],
];

/**
 * The section a page highlights in the tab bar and the sidebar: always the section of the page
 * itself, a start page its own, a detail page the section it lives in (spec 0035, REQ-002; `von`
 * only names the target of "Zurück", spec 0019 REQ-006). Pages under "Verwalten" (activities,
 * articles, stores, bags, members, feedback, settings) belong to "Verwalten".
 */
export function sectionOfPath(pathname: string): Origin {
  return (
    sectionOfStartPath(pathname) ??
    OWN_SECTION.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix))?.[1] ??
    'verwalten'
  );
}

/**
 * Parameters that show an object or open a window (spec appendix). A section's start page drops
 * them when the section is chosen again (REQ-005), so it shows no window and no detail.
 */
export const OBJECT_PARAMS = [
  'eintrag',
  'aufgabe',
  'verlauf',
  'posten',
  'artikel',
  'restaurant',
  'rezept',
  'aktivitaet',
  'markt',
  'tasche',
  'reise',
  'feedback',
] as const;
const OPENING_PARAMS = new Set<string>([
  ...OBJECT_PARAMS,
  'fenster',
  // A Termin of a series, like `eintrag` (spec 0125, Entscheidung 5).
  'serie',
  'termin',
  'zeit',
  // What the recipe in the quick view shows (spec 0038).
  'portionen',
  'variante',
  'link',
  'name',
  'haushalt',
  // Chosen again, a section is its own origin (spec 0057, AC-017).
  'von',
]);

/** The address of a start page as left, without what opens a window or a detail (AC-012, AC-013). */
export function startPageHref(href: string): string {
  const at = href.indexOf('?');
  if (at < 0) return href;
  const path = href.slice(0, at);
  try {
    const kept = href
      .slice(at + 1)
      .split('&')
      .filter((pair) => {
        if (pair === '') return false;
        const name = decodeURIComponent(pair.split('=')[0] ?? '');
        decodeURIComponent(pair.split('=')[1] ?? '');
        return !OPENING_PARAMS.has(name);
      });
    return kept.length > 0 ? `${path}?${kept.join('&')}` : path;
  } catch {
    return path;
  }
}

// ---------- Sign-in ----------

const CONTROL = /[\u0000-\u001f\u007f]/;
const RETURN_PATH = /^\/[A-Za-z0-9\-._~%!$&'()*+,;=:@/?]*$/;

/**
 * The address to return to after signing in (REQ-016, Decision 8): only a path of this app,
 * beginning with exactly one `/`, without a scheme, a host, a backslash or control characters;
 * the root gives nothing, the app opens the overview anyway (AC-047, AC-048).
 */
export function safeReturnPath(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2000) return undefined;
  if (!RETURN_PATH.test(value) || value.startsWith('//')) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return undefined;
  }
  if (decoded.startsWith('//') || decoded.includes('\\') || CONTROL.test(decoded)) {
    return undefined;
  }
  return value === '/' ? undefined : value;
}

// ---------- Ids from the address ----------

export type AddressedId =
  /** In the active household. */
  | { status: 'shown' }
  /** In another own household: the app switches there and says so (AC-051). */
  | { status: 'switch'; householdId: Id }
  /** In no own household, or deleted: "nicht gefunden", nothing of the object (AC-050). */
  | { status: 'missing' };

/**
 * Where an id from the address lives, given the own households whose local data hold it. Only
 * own households count, so an address never shows a foreign household's data (REQ-017).
 */
export function resolveAddressedId(activeHouseholdId: Id, owners: readonly Id[]): AddressedId {
  if (owners.includes(activeHouseholdId)) return { status: 'shown' };
  const [other] = owners;
  return other === undefined ? { status: 'missing' } : { status: 'switch', householdId: other };
}
