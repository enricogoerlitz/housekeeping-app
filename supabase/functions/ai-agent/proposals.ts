// Spec 0067, step B (REQ-009 – REQ-011): the agent's tools that propose instead of writing.
// `propose_actions` and `make_image` only become a card in the app (nothing runs here, nothing is
// written: applying is the app's, through its own commands); `show_images` asks Serper for Google
// images; `draft_recipe` runs the draft pipeline of ai-recipe-draft (same schema, same catalog,
// same link readers with their rules) and reads only, under the person's RLS. Every argument of
// the model is checked in core agent-proposals.ts first. Spec 0123: `propose_drafts` checks and
// resolves calendar entry drafts (core agent-drafts.ts); the app saves them in its own dialog.
import {
  DRAFTS_EXAMPLE,
  DRAFTS_TOOL,
  draftsFeedback,
  draftTargetKinds,
  formRowKinds,
  heldDrafts,
  heldForms,
  linkedDrafts,
  linkedIds,
  parseDrafts,
  resolveDrafts,
  resolveFormDrafts,
  type FormRowKind,
  type FormRows,
} from '../_shared/agent-drafts.gen.ts';
import {
  AGENT_PROPOSAL_LIMITS,
  DRAFT_ARGS_MISSING,
  deleteWished,
  draftOrderData,
  idCheckIds,
  draftRecipes,
  parseChangeArgs,
  parseChangeProposal,
  parseDraftArgs,
  parseEntitiesArgs,
  parseFillWeekArgs,
  parseImageArgs,
  parsePhotoArgs,
  parseProposalArgs,
  personLinks,
  resolveLines,
  slotRefusal,
  targetKinds,
  unknownIdProblems,
  withoutFieldProblems,
  type AgentEntityRef,
  type IdCheckedEntity,
  type AgentListSource,
  type TargetKind,
  type TargetRows,
} from '../_shared/agent-proposals.gen.ts';
import { planCollection, type CollectionBook } from '../_shared/agent-collections.gen.ts';
import { isAppText } from '../_shared/agent-shield.gen.ts';
import {
  answeredSurvey,
  isSurveyCall,
  ownSurveyText,
  surveyOfCall,
  type AgentSurvey,
} from '../_shared/agent-survey.gen.ts';
import {
  changeOutput,
  draftOutput,
  entitiesOutput,
  imagesOutput,
  photosOutput,
  proposalStep,
  weekFillOutput,
  type AgentExtra,
  type AgentImageHit,
  type AgentSendRequest,
  type AgentStep,
} from '../_shared/ai-agent.gen.ts';
import {
  RECIPE_DRAFT_LIMITS,
  RecipeDraftReplySchema,
  RecipeDraftRequestSchema,
  RecipeDraftSchema,
  type RecipeDraftReply,
} from '../_shared/contract.gen.ts';
import type { Deps, UserClient } from '../_shared/deps.ts';
import { HttpError } from '../_shared/errors.ts';
import { draftRecipe, readLinks } from '../_shared/recipe-draft.ts';
import { readRows as readPaged } from './tools.ts';
import { configuredProviders } from '../_shared/web-search.ts';

/** The tools that end with their card: no model run follows for them. */
export const CARD_TOOLS = new Set([
  'propose_actions',
  'propose_changes',
  DRAFTS_TOOL,
  'make_image',
  'show_images',
  'show_entities',
  'change_recipe',
  'fill_week',
]);

const ENTITY_TABLE = {
  recipe: 'recipes',
  collection: 'recipes',
  restaurant: 'restaurants',
  activity: 'activities',
} as const;

/**
 * show_entities (preview 28.11.): the household's own entries as cards. Only ids the chat's
 * household has (read as the person, RLS, `household_id` from the chat) are shown; the app draws
 * the cards from its own data.
 */
export async function runEntitiesTool(
  client: UserClient,
  householdId: string,
  call: { callId: string; args: string },
  emit: (extra: AgentExtra) => void,
  /** The hits of the list tools this answer ran, read for this household (spec 0069, AC-012). */
  matches: (source: AgentListSource) => readonly AgentEntityRef[] | undefined = () => undefined,
): Promise<string> {
  const { title, items, allFrom } = parseEntitiesArgs(call.args);
  const all = allFrom && matches(allFrom);
  if (allFrom && !all && items.length === 0)
    return json({ error: 'no_list', hint: `Ruf zuerst ${allFrom} in dieser Antwort auf.` });
  const shown = all
    ? all.slice(0, AGENT_PROPOSAL_LIMITS.entities)
    : await ownEntities(client, householdId, items);
  if (shown.length > 0)
    emit({ kind: 'entities', id: call.callId, ...(title ? { title } : {}), items: [...shown] });
  return entitiesOutput(title, shown, (all ?? items).length - shown.length);
}

async function ownEntities(
  client: UserClient,
  householdId: string,
  items: readonly AgentEntityRef[],
): Promise<AgentEntityRef[]> {
  const found = new Set<string>();
  for (const table of new Set(items.map((item) => ENTITY_TABLE[item.kind]))) {
    const ids = items.filter((item) => ENTITY_TABLE[item.kind] === table).map((item) => item.id);
    const { data, error } = await client
      .from(table)
      .select('id')
      .eq('household_id', householdId)
      .in('id', ids)
      .limit(AGENT_PROPOSAL_LIMITS.entities);
    if (error) {
      console.error('ai_agent_entities_failed');
      continue;
    }
    for (const row of Array.isArray(data) ? data : []) {
      const id = (row as { id?: unknown }).id;
      if (typeof id === 'string') found.add(id);
    }
  }
  return items.filter((item) => found.has(item.id));
}

export interface CardContext {
  /** The person's own message of this turn: only it can ask for a delete (AC-020). */
  message: string;
  /** False when the app is too old to show it. */
  emit: (extra: AgentExtra) => boolean;
  /**
   * One AI photo and one image row per answer (REQ-011, decision 8); one draft image made without a
   * tap (security check G3).
   */
  made: { image: boolean; images: boolean; draftImage: boolean };
  /** Spec 0069, AC-086: the household's Tageszeiten a plan line must name. */
  slots: readonly { id?: string; name: string; sort: number }[];
  /** Spec 0123, REQ-003: the household's members a draft's people and cook name. */
  members: readonly { id: string; name: string }[];
  /** Spec 0103: the app shows fields to fix; without it they are left out. */
  edits: boolean;
  /**
   * Spec 0113, REQ-002: the household's rows the lines of a card can name, read as the person in
   * the chat's household.
   */
  targets: (kinds: readonly TargetKind[]) => Promise<TargetRows>;
  /** Spec 0127, REQ-003: the rows the forms name (articles, Bereiche, …), read like `targets`. */
  forms: (kinds: readonly FormRowKind[]) => Promise<FormRows>;
  /** Spec 0165: the household's recipes and collection rows; undefined when the read failed. */
  collections: () => Promise<CollectionBook | undefined>;
  /**
   * Spec 0204, REQ-004: which of these ids the chat's household has, read as the person; undefined
   * when the read failed.
   */
  knownIds: (entity: IdCheckedEntity, ids: readonly string[]) => Promise<Set<string> | undefined>;
  /** Lines that held a card once in this answer: sent again unchanged they count as new. */
  accepted: Set<string>;
}

const json = (value: unknown) => JSON.stringify(value);

const NOTHING_CHANGED =
  'Nichts ist geändert: die Person übernimmt die Einträge selbst in der Karte.';

/** Spec 0103, AC-018: what the model hears about values the person corrects in the card. */
const TO_FIX =
  'Die Person korrigiert die Werte aus refused selbst in der Karte. Schlag sie nicht noch einmal vor, außer sie bittet darum.';

/** Spec 0113, REQ-001: nothing was shown; the problems say how each line fits. */
const RESEND =
  'Nichts gezeigt. Korrigier die Felder aus problems nach fix und schick die Karte noch einmal; frag die Person nur, wenn der fix eine Angabe von ihr braucht.';

/** Spec 0113, REQ-002: a card held back because a target is not clear yet. */
const HOLD =
  'Noch keine Karte gezeigt, weil ein Ziel nicht eindeutig ist (lines). ambiguous: nimm den gemeinten Namen aus candidates genau so, oder frag die Person mit show_survey und den Kandidaten. new mit similar: Ist einer davon gemeint (bei einem allgemeinen Eintrag meist ja), schick die Zeile mit genau diesem Namen; ist wirklich Neues gemeint, schick sie unverändert noch einmal. Immer die ganze Karte in einem Aufruf.';

const byLine = (a: { line?: number }, b: { line?: number }) => (a.line ?? 0) - (b.line ?? 0);

/** Spec 0103, AC-016: why a whole call gave nothing, and the way that works. */
const INVALID_CHANGE = {
  // Spec 0127, AC-006: new entries are drafts now.
  not_creatable:
    'propose_changes ändert nur Vorhandenes; neu anlegen geht hier nur bei entity collection. Neues schlägst du mit propose_drafts vor (form trip, chore, recurring, article, activity oder restaurant), einen Termin auch mit propose_drafts, ein Rezept mit draft_recipe.',
  unknown_entity: 'Diese Art gibt es nicht: nimm eine aus der Liste von entity.',
} as const;

const ID_TABLE: Record<IdCheckedEntity, 'meal_plan_entries' | 'trips' | 'recurring_items'> = {
  calendar: 'meal_plan_entries',
  trip: 'trips',
  recurring: 'recurring_items',
};

/** Spec 0204, REQ-004: the given ids that are rows of the household (RLS and the filter). */
export async function knownIds(
  client: UserClient,
  householdId: string,
  entity: IdCheckedEntity,
  ids: readonly string[],
): Promise<Set<string> | undefined> {
  const { data, error } = await client
    .from(ID_TABLE[entity])
    .select('id')
    .eq('household_id', householdId)
    .in('id', [...ids]);
  if (error || !Array.isArray(data)) {
    console.error('ai_agent_known_ids_failed');
    return undefined;
  }
  return new Set(
    (data as Record<string, unknown>[]).flatMap((row) =>
      typeof row.id === 'string' ? [row.id] : [],
    ),
  );
}

const TARGET_TABLE = {
  recipe: { table: 'recipes', name: 'title' },
  restaurant: { table: 'restaurants', name: 'name' },
  activity: { table: 'activities', name: 'name' },
  chore: { table: 'chores', name: 'title' },
} as const;

/**
 * Spec 0113, REQ-002: ids and names of the rows a card's lines can name – read as the person, in
 * the chat's household only (RLS and the filter), so no other household's name ever reaches the
 * model. A read that fails leaves its kind empty: every line of it is then "new".
 */
export async function targetRows(
  client: UserClient,
  householdId: string,
  kinds: readonly TargetKind[],
): Promise<TargetRows> {
  const rows: Record<TargetKind, { id: string; name: string }[]> = {
    recipe: [],
    restaurant: [],
    activity: [],
    chore: [],
  };
  await Promise.all(
    kinds.map(async (kind) => {
      const { table, name } = TARGET_TABLE[kind];
      const { data, error } = await client
        .from(table)
        .select(`id,${name}`)
        .eq('household_id', householdId)
        .limit(2000);
      if (error || !Array.isArray(data)) {
        console.error('ai_agent_targets_failed');
        return;
      }
      rows[kind] = (data as Record<string, unknown>[]).flatMap((row) =>
        typeof row.id === 'string' && typeof row[name] === 'string'
          ? [{ id: row.id, name: row[name] }]
          : [],
      );
    }),
  );
  return rows;
}

/** One read of `formRows`; a read that fails leaves it empty (every name is then new). */
async function readRows(
  client: UserClient,
  table: 'articles' | 'areas' | 'recurring_items',
  columns: string,
  householdId: string,
): Promise<Record<string, unknown>[]> {
  const { data, error } = await client
    .from(table)
    .select(columns)
    .eq('household_id', householdId)
    .limit(5000);
  if (error || !Array.isArray(data)) {
    console.error('ai_agent_form_rows_failed');
    return [];
  }
  return data as Record<string, unknown>[];
}

const named = (rows: readonly Record<string, unknown>[]) =>
  rows.flatMap((row) =>
    typeof row.id === 'string' && typeof row.name === 'string'
      ? [{ id: row.id, name: row.name }]
      : [],
  );

/**
 * Spec 0127, REQ-003: the rows the forms of a call name – read as the person, in the chat's
 * household only (RLS and the filter), like `targetRows`.
 */
export async function formRows(
  client: UserClient,
  householdId: string,
  kinds: readonly FormRowKind[],
): Promise<FormRows> {
  const wants = new Set(kinds);
  const [chores, articles, areas, recurring] = await Promise.all([
    wants.has('chores')
      ? targetRows(client, householdId, ['chore']).then((rows) => rows.chore)
      : [],
    wants.has('articles') ? readRows(client, 'articles', 'id,name,synonyms', householdId) : [],
    wants.has('areas') ? readRows(client, 'areas', 'id,name', householdId) : [],
    wants.has('recurring') ? readRows(client, 'recurring_items', 'article_id', householdId) : [],
  ]);
  return {
    chores,
    articles: articles.flatMap((row) => {
      const [article] = named([row]);
      if (!article) return [];
      const synonyms = Array.isArray(row.synonyms)
        ? row.synonyms.filter((name): name is string => typeof name === 'string')
        : [];
      return [{ ...article, synonyms }];
    }),
    areas: named(areas),
    recurring: recurring.flatMap((row) =>
      typeof row.article_id === 'string' ? [row.article_id] : [],
    ),
  };
}

/**
 * Spec 0165, REQ-006: the household's recipes with what each collection contains – read as the
 * person, in the chat's household only (RLS and the filter), so an id of another household is no
 * collection. Undefined when a read failed: then no card shows, rather than one checked against
 * nothing.
 */
export async function collectionBook(
  client: UserClient,
  householdId: string,
): Promise<CollectionBook | undefined> {
  // Paged like the read tools (security check 0165): PostgREST caps one answer at max_rows.
  let recipes: Record<string, unknown>[];
  let rows: Record<string, unknown>[];
  try {
    [recipes, rows] = await Promise.all([
      readPaged(client, householdId, {
        table: 'recipes',
        columns: 'id,kind,title,servings,variants',
        filters: [],
      }),
      readPaged(client, householdId, {
        table: 'collection_recipes',
        columns: 'id,collection_id,recipe_id,servings,variant_id,sort',
        filters: [],
      }),
    ]);
  } catch {
    console.error('ai_agent_collections_failed');
    return undefined;
  }
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  const count = (value: unknown) => (typeof value === 'number' ? value : undefined);
  return {
    recipes: recipes.flatMap((row) => {
      const id = text(row.id);
      const title = text(row.title);
      if (!id || title === undefined) return [];
      const variants = Array.isArray(row.variants)
        ? (row.variants as Record<string, unknown>[]).flatMap((variant) => {
            const name = text(variant?.name);
            const variantId = text(variant?.id);
            return name && variantId ? [{ id: variantId, name }] : [];
          })
        : [];
      return [
        {
          id,
          kind: row.kind === 'collection' ? ('collection' as const) : ('recipe' as const),
          title,
          servings: count(row.servings) ?? 2,
          variants,
        },
      ];
    }),
    collectionRecipes: rows.flatMap((row) => {
      const id = text(row.id);
      const collectionId = text(row.collection_id);
      const recipeId = text(row.recipe_id);
      if (!id || !collectionId || !recipeId) return [];
      const servings = count(row.servings);
      const variantId = text(row.variant_id);
      return [
        {
          id,
          collectionId,
          recipeId,
          sort: count(row.sort) ?? 0,
          ...(servings === undefined ? {} : { servings }),
          ...(variantId === undefined ? {} : { variantId }),
        },
      ];
    }),
  };
}

const DELETES_REFUSED =
  'Löschen schlägst du nur vor, wenn die Person es selbst in ihrer Nachricht wünscht. In einem langen Text zählt nur ihr Satz am Anfang oder Ende: bitte sie um eine kurze Nachricht.';

/**
 * propose_actions (spec 0113): checked line by line, each target resolved in the household before
 * anything is shown. The model hears per line what it is linked to or that it is new, and per
 * dropped line the field, the problem and the fix – never a bare `shown: false`.
 */
async function runActionsTool(
  call: { callId: string; args: string },
  context: CardContext,
): Promise<string> {
  const parsed = parseProposalArgs(call.args, {
    id: call.callId,
    deletesAllowed: deleteWished(context.message),
    // Spec 0123, AC-007: appointments are drafts now.
    allowPlan: false,
  });
  const refusal = slotRefusal(parsed.proposal.actions, context.slots);
  if (refusal) return json(refusal);
  const kinds = targetKinds(parsed.proposal.actions);
  const rows: TargetRows =
    kinds.length > 0
      ? await context.targets(kinds)
      : { recipe: [], restaurant: [], activity: [], chore: [] };
  const resolved = resolveLines(parsed.proposal.actions, rows, context.accepted, parsed.lines);
  const problems = [...parsed.problems, ...resolved.problems].sort(byLine);
  const deletes =
    parsed.deletesDropped > 0
      ? { deletes_refused: parsed.deletesDropped, deletes_hint: DELETES_REFUSED }
      : {};
  const feedback = {
    ...(resolved.lines.length > 0 ? { lines: resolved.lines } : {}),
    ...(problems.length > 0 ? { problems } : {}),
    ...deletes,
  };
  if (resolved.hold) {
    for (const key of resolved.held) context.accepted.add(key);
    return json({ shown: false, entries: 0, ...feedback, hint: HOLD });
  }
  const { more: _more, ...card } = parsed.proposal;
  const actions = resolved.actions;
  // Security check 0165: an app that cannot show the lines (no `collections`) shows nothing.
  if (
    actions.length > 0 &&
    !context.emit({
      kind: 'proposal',
      proposal: { ...card, actions, ...(parsed.proposal.more ? { more: true as const } : {}) },
    })
  )
    return json({ error: 'app_too_old', hint: 'Die Person muss die App neu laden.' });
  return json({
    shown: actions.length > 0,
    entries: actions.length,
    ...feedback,
    ...(actions.length > 0
      ? { note: NOTHING_CHANGED }
      : {
          hint:
            problems.length > 0 ? RESEND : 'Die Karte war leer: schick mindestens einen Eintrag.',
        }),
  });
}

/** Spec 0123, AC-006: nothing of the call was usable; the problems say how each draft fits. */
const DRAFTS_RESEND =
  'Nichts gezeigt: kein Entwurf war brauchbar. Korrigier die Entwürfe aus problems nach fix und schick alle noch einmal in einem Aufruf, aufgebaut wie example; frag die Person nur, wenn der fix eine Angabe von ihr braucht.';

/** Spec 0123, REQ-003: held back once because a target is not clear yet. */
const DRAFTS_HOLD =
  'Noch keine Karte gezeigt, weil ein Ziel nicht eindeutig ist (drafts). ambiguous: nimm den gemeinten Namen aus candidates genau so in target.name, oder frag die Person mit show_survey und den Kandidaten. new mit similar: Ist einer davon gemeint (bei einem allgemeinen Eintrag meist ja), nimm genau diesen Namen in target.name, ohne activity- oder restaurant-Entwurf; ist wirklich Neues gemeint, schick den Aufruf unverändert noch einmal. Ein Rezept, das es nicht gibt: erst draft_recipe, oder target.kind text. Ein Entwurf chore, recurring, article, activity oder restaurant mit similar (bei recurring unter article): ist einer davon gemeint, nimm genau diesen Namen; ist wirklich Neues gemeint, schick ihn unverändert noch einmal. Immer alle Entwürfe in einem Aufruf.';

/** Spec 0123, REQ-004: nothing is saved; the person checks each draft in the app's dialog. */
const DRAFTS_SHOWN =
  'Nichts ist eingetragen: die Person prüft die Entwürfe in der Karte und trägt sie im Dialog der App ein. Sag nach der Karte in einem Satz nur, was du angenommen hast (assumed) und was offen ist (open, problems); wiederhol weder die Einträge noch deinen Satz vor der Karte.';

/**
 * Spec 0210, REQ-002 (K13-02): nothing assumed or open – the model said „Personen und Portionen
 * sind noch offen“ for what the dialog fills in, and repeated its sentence after the card.
 */
const DRAFTS_SHOWN_QUIET =
  'Nichts ist eingetragen: die Person prüft die Entwürfe in der Karte und trägt sie im Dialog der App ein; Personen und Portionen sind dort vorbelegt. Nichts ist angenommen oder offen: schreib nach der Karte nichts.';

/** Whether a draft's feedback names something to tell: an assumption, a gap or a problem. */
const tellsMore = (feedback: readonly Record<string, unknown>[]) =>
  feedback.some((draft) =>
    ['assumed', 'open', 'problems', 'similar', 'candidates'].some(
      (key) => Array.isArray(draft[key]) && (draft[key] as unknown[]).length > 0,
    ),
  );

/**
 * propose_drafts (spec 0123): each draft checked on its own, target, people, cook and Tageszeit
 * resolved in the chat's household (read as the person) before anything is shown. A draft with
 * problems is shown all the same; the card keeps only ids the check linked (AC-012).
 */
async function runDraftsTool(
  call: { callId: string; args: string },
  context: CardContext,
): Promise<string> {
  const parsed = parseDrafts(call.args);
  const problems = parsed.problems.length > 0 ? { problems: parsed.problems } : {};
  if (parsed.drafts.length === 0)
    return json({
      shown: false,
      entries: 0,
      ...problems,
      hint: DRAFTS_RESEND,
      example: DRAFTS_EXAMPLE,
    });
  const kinds = draftTargetKinds(parsed.drafts);
  const rows =
    kinds.length > 0
      ? await context.targets(kinds)
      : { recipe: [], restaurant: [], activity: [], chore: [] };
  const household = {
    rows: { recipe: rows.recipe, restaurant: rows.restaurant, activity: rows.activity },
    members: context.members,
    slots: context.slots,
  };
  const resolved = resolveDrafts(parsed.drafts, household);
  // Spec 0127, REQ-003: trips, chores, Dauerposten, articles and places on their own.
  const formKinds = formRowKinds(parsed.drafts);
  const forms = resolveFormDrafts(parsed.drafts, {
    ...household,
    ...(formKinds.length > 0
      ? await context.forms(formKinds)
      : { chores: [], articles: [], areas: [], recurring: [] }),
  });
  const drafts = draftsFeedback(parsed.drafts, resolved, forms);
  const held = [
    ...heldDrafts(resolved, context.accepted),
    ...heldForms(forms, context.accepted),
  ].filter((key, index, all) => all.indexOf(key) === index);
  if (held.length > 0) {
    for (const key of held) context.accepted.add(key);
    return json({ shown: false, entries: 0, drafts, ...problems, hint: DRAFTS_HOLD });
  }
  const shown = context.emit({
    kind: 'drafts',
    id: call.callId,
    ...(parsed.title ? { title: parsed.title } : {}),
    drafts: linkedDrafts(parsed.drafts, linkedIds(resolved)),
  });
  if (!shown)
    return json({
      shown: false,
      entries: 0,
      drafts,
      hint: 'Diese App zeigt die Entwürfe nicht: nenne die Einträge im Text, die Person trägt sie selbst ein.',
    });
  return json({
    shown: true,
    entries: resolved.length + forms.length,
    drafts,
    ...problems,
    note: parsed.problems.length > 0 || tellsMore(drafts) ? DRAFTS_SHOWN : DRAFTS_SHOWN_QUIET,
  });
}

/**
 * Spec 0165, REQ-006, decision 4: a collection line shows only when it runs as it is – its fields
 * cannot be fixed in the card. Each line is checked in the chat's household (core
 * agent-collections.ts, the same rules the app applies with); the model hears per line what it
 * changes and what it skips, or per field the problem and the fix.
 */
async function runCollectionTool(
  parsed: ReturnType<typeof parseChangeProposal>,
  context: CardContext,
): Promise<string> {
  const book = await context.collections();
  if (!book)
    return json({
      shown: false,
      error: 'read_failed',
      hint: 'Die Sammlungen ließen sich gerade nicht lesen. Versuch es gleich noch einmal.',
    });
  const problems = [...parsed.problems];
  const collections = parsed.proposal.actions.map((action, index) => {
    const line = index + 1;
    const create = action.kind === 'create_entry';
    const plan = planCollection(
      {
        kind: create ? 'create_entry' : 'change_entry',
        ...(action.id ? { id: action.id } : {}),
        name: action.name,
        // A value the parse refused is already among `parsed.problems`.
        fields: (action.fields ?? []).filter((field) => !field.problem),
      },
      book,
    );
    const at = { line, name: action.name };
    if (plan.problem === 'Ist schon so')
      problems.push({
        ...at,
        field: 'fields',
        problem: 'ändert nichts, ist schon so',
        fix: 'Lass diese Zeile weg und sag der Person, dass es schon so ist.',
      });
    else if (plan.problem)
      problems.push({
        ...at,
        field: create ? 'name' : 'id',
        value: create ? action.name : (action.id ?? ''),
        problem: plan.problem,
        fix: plan.problemFix ?? '',
      });
    for (const problem of plan.problems)
      problems.push({
        ...at,
        field: problem.field,
        ...(problem.value ? { value: problem.value } : {}),
        problem: problem.problem,
        fix: problem.fix,
      });
    return {
      line,
      name: plan.title,
      changes: plan.lines,
      ...(plan.notes.length > 0 ? { notes: plan.notes } : {}),
    };
  });
  if (problems.length > 0)
    return json({ shown: false, entries: 0, collections, problems, hint: RESEND });
  const { proposal } = parsed;
  if (!context.emit({ kind: 'proposal', proposal }))
    return json({ error: 'app_too_old', hint: 'Die Person muss die App neu laden.' });
  return json({
    shown: true,
    entries: proposal.actions.length,
    collections,
    note: NOTHING_CHANGED,
  });
}

/** Spec 0204, REQ-004: the lines naming a calendar entry, trip or Dauerposten that is not there. */
async function unknownIds(
  actions: Parameters<typeof idCheckIds>[0],
  context: CardContext,
): Promise<ReturnType<typeof unknownIdProblems>> {
  const wanted = Object.entries(idCheckIds(actions)) as [IdCheckedEntity, string[]][];
  if (wanted.length === 0) return [];
  const found = await Promise.all(
    wanted.map(async ([entity, ids]) => [entity, await context.knownIds(entity, ids)] as const),
  );
  return unknownIdProblems(
    actions,
    Object.fromEntries(found.filter(([, ids]) => ids !== undefined)),
  );
}

/**
 * propose_actions, propose_changes, propose_drafts, fill_week and make_image: the card and what the
 * model hears.
 */
export async function runCardTool(
  call: { name: string; callId: string; args: string },
  context: CardContext,
): Promise<string> {
  if (call.name === 'propose_actions') return await runActionsTool(call, context);
  if (call.name === DRAFTS_TOOL) return await runDraftsTool(call, context);
  if (call.name === 'propose_changes') {
    const parsed = parseChangeProposal(call.args, call.callId, { allowCreate: false });
    if (parsed.invalid)
      return json({ shown: false, error: parsed.invalid, hint: INVALID_CHANGE[parsed.invalid] });
    if (parsed.proposal.actions.some((action) => action.entity === 'collection'))
      return await runCollectionTool(parsed, context);
    // Spec 0204, AC-008 (Z12-06): an id the household lacks would be a card that cannot run.
    const unknown = await unknownIds(parsed.proposal.actions, context);
    if (unknown.length > 0)
      return json({
        shown: false,
        entries: 0,
        problems: [...parsed.problems, ...unknown],
        hint: RESEND,
      });
    // Spec 0103, AC-006: an app that cannot fix values gets the card without them.
    let proposal = context.edits ? parsed.proposal : withoutFieldProblems(parsed.proposal);
    // Spec 0113, AC-009: a place or chore to create is resolved like a line of propose_actions.
    const kinds = proposal ? targetKinds(proposal.actions) : [];
    const resolved =
      proposal && kinds.length > 0
        ? resolveLines(proposal.actions, await context.targets(kinds), context.accepted)
        : undefined;
    const problems = [...parsed.problems, ...(resolved?.problems ?? [])];
    const lines = resolved && resolved.lines.length > 0 ? { lines: resolved.lines } : {};
    if (resolved?.hold) {
      for (const key of resolved.held) context.accepted.add(key);
      return json({
        shown: false,
        entries: 0,
        ...lines,
        ...(problems.length > 0 ? { problems } : {}),
        hint: HOLD,
      });
    }
    if (proposal && resolved)
      proposal =
        resolved.actions.length > 0 ? { ...proposal, actions: resolved.actions } : undefined;
    if (!proposal)
      return json({
        shown: false,
        entries: 0,
        ...lines,
        ...(problems.length > 0 ? { problems } : {}),
        hint: problems.length > 0 ? RESEND : 'Die Karte war leer: schick mindestens einen Eintrag.',
      });
    if (!context.emit({ kind: 'proposal', proposal }))
      return json({ error: 'app_too_old', hint: 'Die Person muss die App neu laden.' });
    const toFix = proposal.actions.reduce(
      (sum, action) => sum + (action.fields ?? []).filter((field) => field.problem).length,
      0,
    );
    return json({
      shown: true,
      entries: proposal.actions.length,
      ...lines,
      ...(problems.length > 0 ? { problems } : {}),
      ...(toFix > 0 ? { to_fix: toFix, hint: TO_FIX } : {}),
      note: NOTHING_CHANGED,
    });
  }
  if (call.name === 'fill_week') {
    // REQ-014: the dishes, free evenings and trips are the app's (core week-fill.ts).
    const wishes = parseFillWeekArgs(call.args);
    if (!wishes) return json({ error: 'invalid_arguments' });
    const refusal = slotRefusal([{ kind: 'plan', slot: wishes.slot }], context.slots);
    if (refusal) return json(refusal);
    context.emit({ kind: 'week_fill', id: call.callId, wishes });
    return weekFillOutput();
  }
  // make_image
  const image = parseImageArgs(call.args, AGENT_PROPOSAL_LIMITS.prompt);
  if (!image) return json({ error: 'invalid_arguments' });
  if (context.made.image) return json({ error: 'one_image_per_answer' });
  context.made.image = true;
  context.emit({
    kind: 'image',
    id: call.callId,
    prompt: image.text,
    for: image.for,
    ...(image.name ? { name: image.name } : {}),
  });
  return json({ shown: true, note: 'Die App erzeugt genau ein Foto; nichts ist gespeichert.' });
}

const hostOf = (url: string) =>
  (/^https:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url)?.[1] ?? '').toLowerCase().replace(/^www\./, '');

/** show_images: Google images through Serper (REQ-011); shown only, never stored. */
export async function runImagesTool(
  deps: Deps,
  call: { callId: string; args: string },
  context: CardContext,
  stepId: string,
): Promise<{ output: string; step: AgentStep; shown: boolean }> {
  const query = parseImageArgs(call.args, AGENT_PROPOSAL_LIMITS.query);
  const failed = (error: string, detail: string) => ({
    shown: false,
    output: json({ error }),
    step: {
      id: stepId,
      kind: 'tool' as const,
      label: 'Sucht Bilder',
      detail,
      details: [],
      status: 'done' as const,
    },
  });
  if (!query) return failed('invalid_arguments', 'Anfrage ungültig');
  if (context.made.images) return failed('one_row_per_answer', 'übersprungen');
  context.made.images = true;
  const serper = configuredProviders(deps).find((provider) => provider.name === 'serper');
  let images: AgentImageHit[] = [];
  try {
    images = ((await serper?.images?.(query.text)) ?? [])
      .slice(0, AGENT_PROPOSAL_LIMITS.images)
      .map((hit) => ({
        imageUrl: hit.imageUrl,
        ...(hit.thumbnailUrl ? { thumbnailUrl: hit.thumbnailUrl } : {}),
        pageUrl: hit.pageUrl,
        host: hostOf(hit.pageUrl).slice(0, 200),
        ...(hit.title ? { title: hit.title } : {}),
      }));
  } catch {
    console.error('ai_agent_images_failed');
    return failed('images_unavailable', 'gerade nicht erreichbar');
  }
  if (images.length > 0)
    context.emit({
      kind: 'images',
      id: call.callId,
      query: query.text,
      images,
      for: query.for,
      ...(query.name ? { name: query.name } : {}),
    });
  const output = imagesOutput(images);
  return {
    output,
    step: proposalStep('show_images', call.args, output, stepId)!,
    shown: images.length > 0,
  };
}

/** The newest draft among conversation items (newest first), of that title when there is one. */
export function lastDraft(items: readonly unknown[], title?: string): RecipeDraftReply | undefined {
  const drafts = draftsOf(items);
  return draftTitled(drafts, title) ?? drafts[0];
}

/** Spec 0075, REQ-017: "beim Schnitzel …" of ten drafts means that one. */
export const draftTitled = (drafts: readonly RecipeDraftReply[], title: string | undefined) =>
  title === undefined ? undefined : drafts.find((reply) => fold(reply.draft.title) === fold(title));

function draftsOf(items: readonly unknown[]): RecipeDraftReply[] {
  const drafts: RecipeDraftReply[] = [];
  for (const raw of items) {
    const item = raw as { type?: unknown; output?: unknown };
    if (item.type !== 'function_call_output' || typeof item.output !== 'string') continue;
    if (!item.output.includes('"draft"')) continue;
    try {
      const value = JSON.parse(item.output) as Record<string, unknown>;
      const reply = RecipeDraftReplySchema.safeParse({
        draft: value.draft,
        sources: value.sources,
        ...(value.webPhotoUrl ? { webPhotoUrl: value.webPhotoUrl } : {}),
      });
      if (reply.success) drafts.push(reply.data);
    } catch {
      // Not ours.
    }
  }
  return drafts;
}

/**
 * The texts the person wrote among conversation items (newest first), without the app's context
 * block and notes, and without the options of the agent's survey she ticked (security check G3).
 */
export function personMessages(items: readonly unknown[]): string[] {
  const texts: string[] = [];
  let survey: AgentSurvey | undefined;
  for (const raw of [...items].reverse()) {
    if (isSurveyCall(raw)) survey = surveyOfCall(raw);
    const item = raw as { type?: unknown; role?: unknown; content?: unknown };
    if (item.type !== 'message' || item.role !== 'user' || !Array.isArray(item.content)) continue;
    for (const part of item.content as ({ type?: unknown; text?: unknown } | null)[])
      if (part?.type === 'input_text' && typeof part.text === 'string' && !isAppText(part.text))
        texts.push(ownSurveyText(survey, part.text));
    survey = undefined;
  }
  return texts;
}

/**
 * Security check G3: the person's message of this turn; of an answer to the agent's survey only
 * what she typed herself (read only when it has the answer's "- " lines).
 */
export async function ownMessage(
  message: string,
  newestItems: () => Promise<unknown[]>,
): Promise<string> {
  if (!/^- /m.test(message)) return message;
  return ownSurveyText(answeredSurvey(await newestItems(), message), message);
}

const fold = (value: string) =>
  value
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Preview 28.11. (decision 25): recipes of the household with the draft's title or one of its
 * source links — read as the person, the chat's household only. The agent says so and offers to
 * change the existing one or to create a new one anyway.
 */
async function existingRecipes(
  client: UserClient,
  householdId: string,
  reply: RecipeDraftReply,
): Promise<{ id: string; title: string }[]> {
  const { data, error } = await client
    .from('recipes')
    .select('id,title,links')
    .eq('household_id', householdId)
    .limit(1000);
  if (error || !Array.isArray(data)) return [];
  const title = fold(reply.draft.title);
  const urls = new Set(reply.sources.flatMap((source) => [source.url, source.resolvedUrl ?? '']));
  return data
    .flatMap((raw) => {
      const row = raw as { id?: unknown; title?: unknown; links?: unknown };
      if (typeof row.id !== 'string' || typeof row.title !== 'string') return [];
      const links = Array.isArray(row.links) ? row.links : [];
      const sameLink = links.some(
        (link) =>
          typeof link === 'object' &&
          link !== null &&
          urls.has(String((link as { url?: unknown }).url)),
      );
      return sameLink || fold(row.title) === title ? [{ id: row.id, title: row.title }] : [];
    })
    .slice(0, 3);
}

const UNREADABLE_HINT =
  'Lies die Seite mit deiner Websuche und ruf draft_recipe noch einmal mit dem Rezepttext als page_text und page_url auf. Geht das auch nicht, sag es ehrlich und bitte um den Text oder Screenshots – erfinde keine Mengen.';

const PHOTOS_IN_CHAT_HINT =
  'Lies die Fotos selbst: schreib Titel, alle Zutaten mit Mengen und die Schritte daraus als page_text (page_url null) und ruf draft_recipe noch einmal ohne photos auf.';
const NO_PHOTO_HINT =
  'Dieses Foto gibt es in der Nachricht nicht: zähl nur die Fotos ab 1, in ihrer Reihenfolge.';
const FOREIGN_LINK_HINT =
  'Gelesen werden nur Links, die die Person selbst geschickt hat. Lies die Seite mit deiner Websuche und ruf draft_recipe mit dem Rezepttext als page_text und page_url auf, oder bitte die Person um den Link.';

/**
 * draft_recipe (REQ-010): the draft pipeline of ai-recipe-draft. A link that cannot be read gives
 * no draft but the honest way on (AC-022): the agent reads the page itself or asks for text.
 */
export async function runDraftTool(
  deps: Deps,
  client: UserClient,
  input: AgentSendRequest,
  call: { callId: string; args: string },
  context: {
    emit: (extra: AgentExtra) => void;
    previous: (title?: string) => Promise<RecipeDraftReply | undefined>;
    /** The texts of the person's earlier messages in this chat (read only when needed). */
    earlierMessages: () => Promise<string[]>;
    made: CardContext['made'];
    /**
     * Spec 0124, REQ-002: the output of `get_details` for these ids, read as the person in the
     * chat's household (search.ts).
     */
    details: (ids: string[]) => Promise<string>;
  },
  stepId: string,
): Promise<{ output: string; step: AgentStep; reply?: RecipeDraftReply }> {
  const args = parseDraftArgs(call.args);
  const done = (output: string, reply?: RecipeDraftReply) => ({
    output,
    step: proposalStep('draft_recipe', call.args, output, stepId)!,
    ...(reply ? { reply } : {}),
  });
  if (!args) return done(json({ error: 'invalid_arguments', problems: DRAFT_ARGS_MISSING }));
  const current = args.refine ? await context.previous(args.refineTitle) : undefined;
  if (args.refine && !current) return done(json({ error: 'no_draft_to_change' }));
  // A page the agent read itself stands in for the same link (one source, not two).
  const asked = args.links.filter((link) => link !== args.page?.url);
  // Only links the person sent are fetched (security check 28.11.): the server's GET would carry
  // whatever an injected link holds to its host, without a tap.
  const sent = [input.message, ...(current?.sources ?? []).map((source) => source.url)];
  let { allowed: links, dropped } = personLinks(asked, sent);
  if (dropped.length > 0)
    ({ allowed: links, dropped } = personLinks(asked, [
      ...sent,
      ...(await context.earlierMessages()),
    ]));
  const sentPhotos = input.attachments.flatMap((attachment) =>
    attachment.kind === 'image' ? [attachment.dataUrl] : [],
  );
  // Spec 0075, REQ-017: exactly the photos of this recipe, never those of another one.
  if (sentPhotos.length > 0 && args.photos.some((photo) => photo > sentPhotos.length))
    return done(json({ error: 'no_such_photo', photos: sentPhotos.length, hint: NO_PHOTO_HINT }));
  const named = args.photos.flatMap((photo) => sentPhotos[photo - 1] ?? []);
  const photos = (args.usePhotos && args.photos.length === 0 ? sentPhotos : named).slice(
    0,
    RECIPE_DRAFT_LIMITS.photos,
  );
  // Spec 0075, REQ-013: photos of an earlier message or of a question asked again are only in the
  // chat, where the agent sees them; the draft model would invent a recipe without them.
  if (
    args.usePhotos &&
    photos.length === 0 &&
    links.length === 0 &&
    !args.page &&
    !args.ownText &&
    !current
  )
    return done(json({ error: 'photos_only_in_chat', hint: PHOTOS_IN_CHAT_HINT }));
  if (dropped.length > 0 && links.length === 0 && !args.page && photos.length === 0)
    return done(json({ error: 'link_not_from_person', urls: dropped, hint: FOREIGN_LINK_HINT }));
  const read = await readLinks(links, deps);
  const unread = read.filter((link) => !link.source.read);
  if (unread.length > 0 && unread.length === read.length && !args.page && photos.length === 0)
    return done(
      json({
        error: 'link_unreadable',
        urls: unread.map((link) => link.source.url),
        hint: UNREADABLE_HINT,
      }),
    );
  const { order } = args;
  // Spec 0124, REQ-002: the household's recipes of the order, read like get_details (RLS, the
  // chat's household); a failed read drafts without them and says so (AC-007).
  const wanted = order?.useRecipes ?? [];
  const details = wanted.length > 0 ? await context.details(wanted).catch(() => '') : '';
  const recipesUnread = wanted.length > 0 && !/"items"/.test(details);
  const recipes = draftRecipes(wanted, details);
  const text =
    order?.dish ||
    args.wish ||
    order?.components.map((part) => part.name).join(', ') ||
    (args.ownText ? 'Rezept aus dem abgeschriebenen Text' : '');
  const request = RecipeDraftRequestSchema.safeParse({
    householdId: input.householdId,
    text: text.slice(0, RECIPE_DRAFT_LIMITS.text),
    links: links.slice(0, RECIPE_DRAFT_LIMITS.links - (args.page ? 1 : 0)),
    photos,
    imagePrompt: true,
    ...(current ? { current: RecipeDraftSchema.parse(current.draft) } : {}),
  });
  if (!request.success) return done(json({ error: 'invalid_arguments' }));
  try {
    const made = await draftRecipe(deps, client, request.data, {
      read: read.slice(0, request.data.links.length),
      ...(args.page ? { pages: [args.page] } : {}),
      ...(order || args.ownText
        ? {
            agent: {
              ...(order ? { auftrag: draftOrderData(order) } : {}),
              recipes: recipes.recipes,
              ...(args.ownText ? { ownText: args.ownText } : {}),
            },
          }
        : {}),
    });
    const reply = RecipeDraftReplySchema.parse({
      draft: made.draft,
      // A refined draft keeps the links of the one it changes.
      sources: made.sources.length > 0 ? made.sources : (current?.sources ?? []),
      ...(made.webPhotoUrl ? { webPhotoUrl: made.webPhotoUrl } : {}),
    });
    // Security check G3: the app makes the image of a draft that brings `image` at once; of the
    // other drafts of this answer only on a tap (the image wish is in the conversation for "Verlauf").
    const image = args.image !== undefined && !context.made.draftImage ? args.image : undefined;
    if (image !== undefined) context.made.draftImage = true;
    context.emit({
      kind: 'recipe_draft',
      id: call.callId,
      reply,
      ...(image !== undefined ? { image } : {}),
    });
    const existing = args.checkExisting
      ? await existingRecipes(client, input.householdId, reply)
      : [];
    if (existing.length > 0)
      context.emit({
        kind: 'entities',
        id: `${call.callId}-existing`,
        title: 'Habt ihr schon',
        items: existing.map((recipe) => ({ kind: 'recipe' as const, id: recipe.id })),
      });
    const findings = made.findings && {
      assumptions: made.findings.assumptions,
      unverified: [
        ...made.findings.unverified,
        ...(recipesUnread
          ? [`Rezepte des Haushalts nicht gelesen: ${recipes.notFound.join(', ')}`]
          : []),
      ],
      usedRecipes: recipes.used,
      notFound: recipes.notFound,
      problems: args.problems ?? [],
    };
    return done(draftOutput(reply, existing, findings), reply);
  } catch (error) {
    if (!(error instanceof HttpError)) console.error('ai_agent_draft_failed');
    return done(json({ error: 'draft_failed' }));
  }
}

/**
 * change_recipe (spec 0067, step C): a change of one of the household's recipes ("vegetarische
 * Variante zur Lasagne"). The recipe is found here, as the person and in the chat's household
 * only, by its id or its title; the app opens it with "Mit KI ändern" and the wish, where the
 * person sees the Änderungsansicht and takes it over with "Rückgängig". Nothing is written here.
 */
export async function runChangeTool(
  client: UserClient,
  householdId: string,
  call: { callId: string; args: string },
  emit: (extra: AgentExtra) => void,
): Promise<string> {
  const args = parseChangeArgs(call.args);
  if (!args) return json({ error: 'invalid_arguments' });
  const { data, error } = await client
    .from('recipes')
    .select('id,kind,title,ingredients,steps')
    .eq('household_id', householdId)
    .limit(1000);
  if (error || !Array.isArray(data)) {
    console.error('ai_agent_change_failed');
    return json({ error: 'recipe_not_found' });
  }
  const rows = data as {
    id?: unknown;
    kind?: unknown;
    title?: unknown;
    ingredients?: unknown;
    steps?: unknown;
  }[];
  const recipe =
    rows.find((row) => args.id !== undefined && row.id === args.id) ??
    rows.find((row) => typeof row.title === 'string' && fold(row.title) === fold(args.name));
  if (!recipe || typeof recipe.id !== 'string' || typeof recipe.title !== 'string')
    return json({ error: 'recipe_not_found' });
  if (recipe.kind === 'collection')
    return json({ error: 'collection', hint: 'Eine Sammlung hat keine Varianten.' });
  const empty = (value: unknown) => !Array.isArray(value) || value.length === 0;
  if (empty(recipe.ingredients) && empty(recipe.steps))
    return json({
      error: 'unfinished',
      hint: 'Das Rezept ist nur ein Titel: schlag mit propose_actions work_out vor (Mit KI ausarbeiten).',
    });
  const title = recipe.title.slice(0, 200);
  emit({ kind: 'recipe_change', id: call.callId, recipeId: recipe.id, title, wish: args.wish });
  return changeOutput({ id: recipe.id, title }, args.wish);
}

const PHOTO_TABLES = {
  recipe: { table: 'recipes', title: 'title' },
  restaurant: { table: 'restaurants', title: 'name' },
  activity: { table: 'activities', title: 'name' },
} as const;
/** A stored photo is a JPEG of preparePhoto (1280 px); anything far bigger is not ours. */
const MAX_PHOTO_BYTES = 3_000_000;

function imageType(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'image/png';
  return undefined;
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

/**
 * look_at_photos (REQ-013: photos only on request, each one costs): the household's own photos
 * of up to six entries, read as the person (RLS on the rows and on the bucket), go to the model's
 * next run as images. Entries of another household, without a photo or whose photo cannot be
 * loaded are left out and counted.
 */
export async function runPhotosTool(
  client: UserClient,
  householdId: string,
  call: { callId: string; args: string },
  stepId: string,
): Promise<{ output: string | unknown[]; step: AgentStep }> {
  const args = parsePhotoArgs(call.args);
  const step = (text: string) => proposalStep('look_at_photos', call.args, text, stepId)!;
  if (!args) {
    const output = json({ error: 'invalid_arguments' });
    return { output, step: step(output) };
  }
  const { table, title } = PHOTO_TABLES[args.kind];
  const { data, error } = await client
    .from(table)
    .select(`id,${title},photo_path`)
    .eq('household_id', householdId)
    .in('id', args.ids)
    .limit(AGENT_PROPOSAL_LIMITS.photos);
  const rows = (error || !Array.isArray(data) ? [] : data) as Record<string, unknown>[];
  const withPhoto = rows.filter(
    (row) => typeof row.photo_path === 'string' && row.photo_path.startsWith(`${householdId}/`),
  );
  const seen: { id: string; title: string }[] = [];
  const images: unknown[] = [];
  for (const row of withPhoto) {
    const loaded = await client.storage.download('household-media', String(row.photo_path));
    const type = loaded.data ? imageType(loaded.data) : undefined;
    if (!loaded.data || !type || loaded.data.length > MAX_PHOTO_BYTES) {
      console.error('ai_agent_photo_unreadable');
      continue;
    }
    seen.push({ id: String(row.id), title: String(row[title] ?? '').slice(0, 200) });
    images.push({
      type: 'input_image',
      image_url: `data:${type};base64,${base64(loaded.data)}`,
      detail: 'low',
    });
  }
  const text = photosOutput(seen, rows.length - withPhoto.length);
  return { output: [{ type: 'input_text', text }, ...images], step: step(text) };
}
