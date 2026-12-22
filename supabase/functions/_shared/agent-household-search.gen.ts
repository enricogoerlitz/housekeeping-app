// Generated from packages/core/src/agent-household-search.ts by `pnpm gen:edge` — do not edit.
import { z } from 'zod';

import {
  agentToolParts,
  type ToolData,
  type ToolRead,
  type ToolRow,
  type ToolStep,
} from './agent-tools.gen.ts';

// Spec 0078 "Semantische Suche im AI Agent": the tools `search_household` (by meaning and by words,
// ranked here) and `get_details`. The edge function brings the household's rows as the person (RLS)
// and the similarities of the database; the model's arguments are only compared (see agent-tools.ts).
// Copied into the edge functions by `pnpm gen:edge`.

const { schemas, lists, starsPerPerson, fitted, fold, str, num, strings, list, record } =
  agentToolParts;
const { oneLine, quoted } = agentToolParts;

export const AGENT_SEARCH_TOOLS = ['search_household', 'get_details'] as const;
export type AgentSearchTool = (typeof AGENT_SEARCH_TOOLS)[number];

const KINDS = ['recipe', 'collection', 'restaurant', 'activity'] as const;
export type SearchKind = (typeof KINDS)[number];
/** A collection is a row of `recipes`. */
type SearchSource = keyof typeof lists;
const sourceOf = (kind: SearchKind): SearchSource => (kind === 'collection' ? 'recipe' : kind);

const SORTS = ['relevance', 'longest_ago', 'best_rated', 'most_often'] as const;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;
const MAX_IDS = 10;
/**
 * A hit is at least this near, measured by the nearest one; sorted by something else the bar is
 * higher, because the order no longer says how well an entry fits. A few may be farther.
 */
const NEAR = 0.85;
const NEAR_SORTED = 0.9;
const FEW = 5;
const NEAR_FEW = 0.75;
const MAX_HITS = 60;
/** Rank fusion: how fast a rank loses its weight. */
const RANK = 10;

const SCHEMAS = {
  search_household: schemas({
    query: {
      type: 'string',
      max: 300,
      description:
        'Wonach gesucht wird, in deutschen Worten. Stimmungen und Umstände in Beispiele übersetzen: ' +
        '„was bei Regen“ = „Museum, Kino, Schwimmbad, drinnen“',
    },
    kinds: {
      type: 'enumArray',
      values: KINDS,
      description: 'Arten; null = alle. collection = Sammlung von Rezepten',
    },
    sort: {
      type: 'enum',
      values: SORTS,
      description:
        'Reihenfolge der passenden Treffer: relevance (Standard), longest_ago = am längsten her oder ' +
        'nie zuerst, best_rated, most_often',
    },
    limit: {
      type: 'integer',
      min: 1,
      max: MAX_LIMIT,
      description: `Treffer (Standard ${DEFAULT_LIMIT})`,
    },
    offset: {
      type: 'integer',
      min: 0,
      max: MAX_HITS,
      description:
        'ab Treffer (0 = Anfang); die nächste Seite: dieselbe query, dieselben Filter, offset = next_offset',
    },
    not_since: {
      type: 'date',
      description: 'zuletzt gekocht, besucht oder gemacht vor diesem Tag oder nie',
    },
    favorite: { type: 'boolean', description: 'Favorit von mindestens einem Mitglied' },
    course: {
      type: 'enumArray',
      values: agentToolParts.kindsOfCourse,
      description: 'nur Rezepte: Gang, einer davon',
    },
    diet: {
      type: 'enumArray',
      values: agentToolParts.kindsOfDiet,
      description:
        'nur Rezepte: Ernährung, eine davon; es genügt eine passende Variante (variant_diets); vegetarisch = vegan und vegetarian',
    },
    max_minutes: {
      type: 'integer',
      min: 1,
      max: 10_000,
      description: 'nur Rezepte: höchstens so viele Minuten',
    },
    cuisine: {
      type: 'string',
      description: 'nur Rezepte und Restaurants: genau diese Küche, z. B. Indisch',
    },
    max_price_level: {
      type: 'integer',
      min: 1,
      max: 4,
      description: 'nur Restaurants: Preisniveau höchstens (1 günstig … 4 teuer)',
    },
    remembered: { type: 'boolean', description: 'nur Aktivitäten: gemerkt („Merken“)' },
  }),
  get_details: schemas({
    ids: {
      type: 'stringArray',
      description: `IDs von Rezepten, Sammlungen, Restaurants oder Aktivitäten, 1 bis ${MAX_IDS}`,
    },
  }),
} satisfies Record<AgentSearchTool, unknown>;

/** The JSON schema of a tool as foundry/agents/household-agent.yaml must carry it. */
export function agentSearchParameters(name: AgentSearchTool) {
  return SCHEMAS[name].json;
}

const LABEL: Record<AgentSearchTool, string> = {
  search_household: 'Sucht in euren Daten',
  get_details: 'Liest Einzelheiten',
};
const isSearchTool = (name: string): name is AgentSearchTool =>
  (AGENT_SEARCH_TOOLS as readonly string[]).includes(name);

/** The label of the step while it runs; undefined for other tools. */
export function searchToolLabel(name: string): string | undefined {
  return isSearchTool(name) ? LABEL[name] : undefined;
}

export interface SearchArgs {
  query: string;
  [argument: string]: unknown;
}
export type ParsedSearchCall =
  | { ok: true; name: 'search_household'; args: SearchArgs }
  | { ok: true; name: 'get_details'; ids: string[] }
  | { ok: false; name: string; error: 'invalid_arguments' };

/** The model's call, checked; nothing of a refused argument is kept. */
export function parseSearchCall(name: AgentSearchTool, rawArgs: string): ParsedSearchCall {
  const refused = { ok: false, name, error: 'invalid_arguments' } as const;
  let json: unknown;
  try {
    json = JSON.parse(rawArgs || '{}');
  } catch {
    return refused;
  }
  const parsed = SCHEMAS[name].zod.safeParse(json);
  if (!parsed.success) return refused;
  const args = Object.fromEntries(
    Object.entries(parsed.data).filter(
      ([, value]) =>
        value !== null &&
        value !== undefined &&
        value !== '' &&
        !(Array.isArray(value) && value.length === 0),
    ),
  );
  if (name === 'get_details') {
    const ids = z.array(z.guid()).min(1).max(MAX_IDS).safeParse(args.ids);
    return ids.success ? { ok: true, name, ids: [...new Set(ids.data)] } : refused;
  }
  const { query } = args;
  return typeof query === 'string' ? { ok: true, name, args: { ...args, query } } : refused;
}

/** The asked kinds; a filter of one kind alone means that kind. */
export function searchKinds(args: SearchArgs): SearchKind[] {
  const asked = KINDS.filter((kind) => strings(args.kinds).includes(kind));
  if (asked.length > 0) return asked;
  const recipe = ['course', 'diet', 'max_minutes'].some((key) => args[key] !== undefined);
  const meant: SearchKind[] = [
    ...(recipe || args.cuisine !== undefined ? (['recipe'] as const) : []),
    ...(args.max_price_level !== undefined || args.cuisine !== undefined
      ? (['restaurant'] as const)
      : []),
    ...(args.remembered !== undefined ? (['activity'] as const) : []),
  ];
  return meant.length > 0 ? meant : [...KINDS];
}

/** What the edge function read per source, with the household's members and day. */
export type SearchData = Partial<Record<SearchSource, ToolData>>;

/** The fixed reads of the asked kinds, those of the lists (agent-tools.ts). */
export function searchReads(
  kinds: readonly SearchKind[],
  today: string,
): Partial<Record<SearchSource, ToolRead[]>> {
  return Object.fromEntries(
    [...new Set(kinds.map(sourceOf))].map((source) => [source, lists[source].reads({}, today)]),
  );
}

interface Hit {
  id: string;
  kind: SearchKind;
  /** The list's item, whose filters apply. */
  item: ToolRow;
  last: string | null;
  count: number;
  output: Record<string, unknown>;
}

const filled = (value: unknown) =>
  value !== null &&
  value !== undefined &&
  value !== '' &&
  !(Array.isArray(value) && value.length === 0) &&
  !(typeof value === 'object' && !Array.isArray(value) && Object.keys(record(value)).length === 0);
const compact = (value: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => filled(entry)));

const CORE: Record<SearchSource, readonly string[]> = {
  recipe: ['course', 'cuisine', 'tags', 'diet', 'variant_diets', 'total_minutes'],
  restaurant: ['cuisine', 'price_level', 'tags', 'address'],
  activity: ['place_name', 'address', 'remembered'],
};

function hitsOf(source: SearchSource, data: ToolData): Hit[] {
  const stars = starsPerPerson(data, source);
  return lists[source].items(data, { kind: 'all' }).map((item): Hit => {
    const id = String(item.id);
    const kind: SearchKind = source !== 'recipe' || item.kind !== 'collection' ? source : item.kind;
    const last = str(source === 'recipe' ? item.last_cooked_on : item.last_visit) ?? null;
    const count = num(source === 'recipe' ? item.cooked_count : item.visits) ?? 0;
    return {
      id,
      kind,
      item,
      last,
      count,
      output: {
        id,
        kind,
        title: item.title ?? item.name,
        ...compact({
          ...(source === 'activity' ? { activity_kind: item.kind } : {}),
          ...Object.fromEntries(CORE[source].map((field) => [field, item[field]])),
          stars: stars(id),
          rating: item.rating,
          favorite_of: item.favorite_of,
        }),
        last,
        count,
      },
    };
  });
}

function matches(hit: Hit, args: SearchArgs): boolean {
  const source = sourceOf(hit.kind);
  const data: ToolData = { rows: {}, today: '', members: [], mealSlots: [] };
  const own = {
    recipe: {
      kind: 'all',
      course: args.course,
      diet: args.diet,
      max_minutes: args.max_minutes,
      cuisine: args.cuisine,
    },
    restaurant: { max_price_level: args.max_price_level, cuisine: args.cuisine },
    activity: { remembered: args.remembered },
  }[source];
  return (
    lists[source].matches(hit.item, own, data) &&
    (typeof args.favorite !== 'boolean' ||
      strings(hit.item.favorite_of).length > 0 === args.favorite) &&
    (typeof args.not_since !== 'string' || hit.last === null || hit.last < args.not_since)
  );
}

// ---------- Words ----------

/** Words of a question that name nothing. */
const FILLERS = new Set(
  (
    'aber alle allem als am an auch auf aus bei beim bin bitte da das dem den der des die dir doch ' +
    'du ein eine einem einen einer eines er es etwas euch fuer gern gerne gib haben hast hat heute ' +
    'ich ihr im in irgendwas ist ja kann kannst koennen koennten lust mal man mehr mein mich mir mit ' +
    'morgen nach nicht noch nur ob oder ohne schon sein sie sind so und uns unser von vom vor war was ' +
    'welche welches wie wir wo wollen zu zum zur abend mittag essen gehen kochen machen gericht ' +
    'gerichte rezept rezepte restaurant restaurants aktivitaet aktivitaeten suche such finde zeig'
  ).split(' '),
);
const wordsOf = (text: string) => fold(text).split(/[^a-z0-9]+/);
/** "Salate" and "Salat", "frisches" and "frisch" are the same word. */
const stem = (word: string) => (word.length > 4 ? word.replace(/(?:e[nmrs]?|s|n)$/, '') : word);

/** How much of the question's words an entry has, 0 to 1; a word counts half outside the title. */
function wordScore(tokens: readonly string[], title: string, rest: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const has = (text: readonly string[], token: string) =>
    text.some((word) => stem(word) === stem(token) || (token.length >= 5 && word.includes(token)));
  const titleWords = wordsOf(title);
  const score = tokens.reduce(
    (sum, token) => sum + (has(titleWords, token) ? 1 : has(rest, token) ? 0.5 : 0),
    0,
  );
  return score / tokens.length;
}

/**
 * Both rankings in one (decision 5): an entry's place by meaning and its place by words. Every word
 * found weighs as much as the first place by meaning, so exact names stay on top; half of them
 * weigh a quarter.
 */
function ranked(hits: Hit[], args: SearchArgs, similarity?: ReadonlyMap<string, number>): Hit[] {
  const tokens = [
    ...new Set(wordsOf(args.query).filter((word) => word.length > 2 && !FILLERS.has(word))),
  ];
  const words = new Map(
    hits.map((hit) => {
      const texts = lists[sourceOf(hit.kind)].search(hit.item).filter((text) => text !== undefined);
      return [hit.id, wordScore(tokens, texts[0] ?? '', texts.slice(1).flatMap(wordsOf))];
    }),
  );
  const word = (hit: Hit) => words.get(hit.id) ?? 0;
  const near = (hit: Hit) => similarity?.get(hit.id) ?? 0;
  const byName = (a: Hit, b: Hit) =>
    String(a.output.title).localeCompare(String(b.output.title), 'de');
  const byMeaning = [...hits].sort((a, b) => near(b) - near(a) || byName(a, b));
  // By words alone every hit counts, beside the meaning only a good one.
  const enough = similarity ? 0.5 : 0.1;
  const nearest = near(byMeaning[0] ?? hits[0]!);
  const bar = args.sort === undefined || args.sort === 'relevance' ? NEAR : NEAR_SORTED;
  const fits = (hit: Hit, index: number) =>
    near(hit) > 0 && near(hit) >= nearest * (index < FEW ? NEAR_FEW : bar);
  const score = new Map(
    byMeaning.map((hit, index) => [
      hit.id,
      (near(hit) > 0 ? 1 / (RANK + index) : 0) + word(hit) ** 2 / RANK,
    ]),
  );
  return byMeaning
    .filter((hit, index) => fits(hit, index) || word(hit) >= enough)
    .sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0) || byName(a, b))
    .slice(0, MAX_HITS);
}

function sorted(hits: Hit[], sort: unknown): Hit[] {
  switch (sort) {
    case 'longest_ago':
      return [...hits].sort((a, b) => (a.last ?? '').localeCompare(b.last ?? ''));
    case 'best_rated':
      return [...hits].sort((a, b) => (num(b.item.rating) ?? 0) - (num(a.item.rating) ?? 0));
    case 'most_often':
      return [...hits].sort((a, b) => b.count - a.count);
    default:
      return hits;
  }
}

const KIND_LABEL: Record<SearchKind, string> = {
  recipe: 'Rezepte',
  collection: 'Sammlungen',
  restaurant: 'Restaurants',
  activity: 'Aktivitäten',
};
const SORT_LABEL: Record<string, string> = {
  longest_ago: 'am längsten her zuerst',
  best_rated: 'beste zuerst',
  most_often: 'häufigste zuerst',
};

/**
 * REQ-006: a later page counts what it brought of all ("10 weitere von 25"), so two searches with
 * the same question read apart; the first page reads as before.
 */
function searchStep(
  args: SearchArgs,
  stepId: string,
  found: { total: number; semantic: boolean; offset: number; shown: number },
): ToolStep {
  const kinds = searchKinds(args);
  const own = (source: SearchSource, keys: string[]) =>
    lists[source].labels(Object.fromEntries(keys.map((key) => [key, args[key]])));
  const filters = [
    ...own('recipe', ['course', 'diet', 'max_minutes', 'cuisine']),
    ...own('restaurant', ['max_price_level']),
    ...own('activity', ['remembered', 'favorite']),
  ].map((label) => label.long);
  if (typeof args.not_since === 'string') filters.push(`nicht seit ${args.not_since}`);
  return {
    id: stepId,
    kind: 'tool',
    label: LABEL.search_household,
    detail: [
      quoted(args.query),
      ...(kinds.length < KINDS.length ? [kinds.map((kind) => KIND_LABEL[kind]).join(', ')] : []),
    ].join(' · '),
    details: [
      found.semantic ? 'Nach Bedeutung und Wörtern gesucht' : 'Nur nach Wörtern gesucht',
      ...(filters.length > 0 ? [`Filter: ${filters.join(', ')}`] : []),
      ...(SORT_LABEL[String(args.sort)] ? [`Sortiert: ${SORT_LABEL[String(args.sort)]}`] : []),
      ...(found.shown > 0 && (found.offset > 0 || found.shown < found.total)
        ? [`Treffer ${found.offset + 1}–${found.offset + found.shown} von ${found.total}`]
        : []),
    ],
    ...(found.offset > 0
      ? { count: found.shown, countLabel: `weitere von ${found.total}` }
      : { count: found.total, countLabel: 'Treffer' }),
    status: 'done',
  };
}

/** `similarity`: of every embedded entry to the question; undefined when it could not be asked. */
export function searchOutput(
  args: SearchArgs,
  data: SearchData,
  similarity: ReadonlyMap<string, number> | undefined,
  stepId: string,
): { output: string; step: ToolStep } {
  const kinds = searchKinds(args);
  const hits = [...new Set(kinds.map(sourceOf))]
    .flatMap((source) => (data[source] ? hitsOf(source, data[source]) : []))
    .filter((hit) => kinds.includes(hit.kind) && matches(hit, args));
  const found = hits.length > 0 ? ranked(hits, args, similarity) : [];
  const semantic = similarity !== undefined;
  // REQ-006: the same question ranks the same, so the next offset brings the next hits.
  const offset = num(args.offset) ?? 0;
  const page = sorted(found, args.sort)
    .slice(offset, offset + (num(args.limit) ?? DEFAULT_LIMIT))
    .map((hit) => hit.output);
  const fit = fitted({ total: found.length, semantic, offset }, page);
  return {
    output: fit.text,
    step: searchStep(args, stepId, { total: found.length, semantic, offset, shown: fit.shown }),
  };
}

// ---------- Details ----------

/** Every field of an entry; the edge function filters by the ids and the household. */
export function detailReads(): ToolRead[] {
  return [
    {
      table: 'recipes',
      columns:
        'id,kind,title,description,course,cuisine,tags,servings,total_minutes,variants,ingredients,steps,lead_time,notes,links',
      filters: [],
    },
    {
      table: 'restaurants',
      columns: 'id,name,cuisine,address,price_level,tags,notes,website_url,maps_url',
      filters: [],
    },
    {
      table: 'activities',
      columns: 'id,name,description,place_name,address,website_url,maps_url',
      filters: [],
    },
  ];
}

type DetailRows = Partial<Record<string, readonly ToolRow[]>>;

/** The sources some of the rows belong to, whose lists carry stars, favourites and dates. */
export function detailSources(rows: DetailRows): SearchSource[] {
  return (
    [
      ['recipe', rows.recipes],
      ['restaurant', rows.restaurants],
      ['activity', rows.activities],
    ] as const
  ).flatMap(([source, entries]) => (entries && entries.length > 0 ? [source] : []));
}

function recipeDetails(row: ToolRow, data: ToolData, rows: DetailRows): Record<string, unknown> {
  const names = new Map((data.rows.articles ?? []).map((entry) => [entry.id, entry.name]));
  const titles = new Map((data.rows.recipes ?? []).map((entry) => [entry.id, entry.title]));
  const variants = list(row.variants).map(record);
  const only = (entry: ToolRow) => {
    const variant = variants.find((candidate) => candidate.id === entry.variantId);
    return entry.variantId !== undefined && variant ? ` [${String(variant.name)}]` : '';
  };
  const ingredients: Record<string, string[]> = {};
  for (const entry of list(row.ingredients).map(record)) {
    const note = str(entry.prepNote);
    const line = [str(record(entry.amount).text), String(names.get(entry.articleId) ?? '?')]
      .filter(Boolean)
      .join(' ');
    (ingredients[str(entry.group) ?? 'ohne Gruppe'] ??= []).push(
      `${line}${note ? ` (${note})` : ''}${only(entry)}`,
    );
  }
  return {
    description: row.description,
    servings: row.kind === 'collection' ? null : row.servings,
    variants: variants.map(
      (variant) => `${String(variant.name)}${variant.isDefault === true ? ' (Standard)' : ''}`,
    ),
    ingredients,
    steps: list(row.steps)
      .map(record)
      .map((step) => {
        const minutes = num(step.timerMinutes);
        return `${String(step.text ?? '')}${minutes ? ` (${minutes} Min.)` : ''}${only(step)}`;
      }),
    lead_time: row.lead_time,
    notes: row.notes,
    links: list(row.links).flatMap((link) => str(record(link).url) ?? []),
    recipes: (rows.collection_recipes ?? [])
      .filter((entry) => entry.collection_id === row.id)
      .map((entry) => ({ id: entry.recipe_id, title: titles.get(entry.recipe_id) ?? null })),
  };
}

const detailsStep = (stepId: string, titles: readonly string[]): ToolStep => ({
  id: stepId,
  kind: 'tool',
  label: LABEL.get_details,
  ...(titles.length > 0 ? { detail: titles.join(', ') } : {}),
  details: [],
  ...(titles.length > 0
    ? { count: titles.length, countLabel: titles.length === 1 ? 'Eintrag' : 'Einträge' }
    : {}),
  status: 'done',
});

/** `rows` are the entries of `detailReads` with these ids; `data` the lists of their sources. */
export function detailsOutput(
  ids: readonly string[],
  data: SearchData,
  rows: DetailRows,
  stepId: string,
): { output: string; step: ToolStep } {
  const hits = new Map(
    detailSources(rows)
      .flatMap((source) => (data[source] ? hitsOf(source, data[source]) : []))
      .map((hit) => [hit.id, hit]),
  );
  const entries = [
    ...(rows.recipes ?? []),
    ...(rows.restaurants ?? []),
    ...(rows.activities ?? []),
  ];
  const items = ids.flatMap((id) => {
    const row = entries.find((entry) => entry.id === id);
    const hit = hits.get(id);
    if (!row || !hit) return [];
    const recipe = data.recipe;
    const more =
      sourceOf(hit.kind) === 'recipe' && recipe
        ? recipeDetails(row, recipe, rows)
        : {
            description: row.description,
            notes: row.notes,
            website: row.website_url,
            maps_url: row.maps_url,
          };
    return [{ ...hit.output, ...compact(more) }];
  });
  const missing = ids.filter((id) => !items.some((item) => item.id === id));
  return {
    output: fitted(missing.length > 0 ? { not_found: missing } : {}, items).text,
    step: detailsStep(
      stepId,
      items.map((item) => oneLine(String(item.title))),
    ),
  };
}

/** The step of a refused or failed call. */
export function failedSearchStep(name: AgentSearchTool, stepId: string, detail: string): ToolStep {
  return { id: stepId, kind: 'tool', label: LABEL[name], detail, details: [], status: 'done' };
}

/** The step of a call in a stored conversation; undefined for a tool of agent-tools.ts. */
export function storedSearchStep(
  name: string,
  rawArgs: string,
  rawOutput: string,
  stepId: string,
): ToolStep | undefined {
  if (!isSearchTool(name)) return undefined;
  const call = parseSearchCall(name, rawArgs);
  if (!call.ok) return failedSearchStep(name, stepId, 'Anfrage ungültig');
  let output: Record<string, unknown> = {};
  try {
    output = record(JSON.parse(rawOutput));
  } catch {
    // An interrupted call: no output.
  }
  if (call.name === 'get_details')
    return detailsStep(
      stepId,
      list(output.items).map((item) => oneLine(String(record(item).title))),
    );
  return searchStep(call.args, stepId, {
    total: num(output.total) ?? 0,
    semantic: output.semantic !== false,
    offset: num(output.offset) ?? 0,
    shown: list(output.items).length,
  });
}
